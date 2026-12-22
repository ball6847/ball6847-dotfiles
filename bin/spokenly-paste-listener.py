#!/usr/bin/env python3
"""Rescue Spokenly SmartPaste on GNOME/Wayland.

Spokenly writes the transcript to the clipboard, then injects ctrl+v through
its own uinput "Spokenly Virtual Keyboard". The XKB option
ctrl:swap_lalt_lctl_lwin turns that left ctrl into Super, so the chord
arrives as <Super>v. GNOME/mutter does not trigger global keybindings
(gsd-media-keys) for synthetic uinput events, so the <Super>v paste-shim
binding never fires and nothing is pasted.

This listener reads evdev events (without grabbing) from Spokenly's virtual
keyboard and, when it sees the LEFTCTRL+V chord, waits for the clipboard
bridge to publish the new selection and then injects RIGHTCTRL+V through its
own persistent uinput keyboard - that reaches native Wayland apps like
Chrome.

Design notes:
- The uinput keyboard is created once and reused, so every paste does NOT
  hotplug a new keyboard device (device churn makes IBus/input methods
  flicker).
- The bridge wait uses the ready file's mtime, never wl-paste: polling
  wl-paste resets the Wayland caret blink (visible input flicker).
- Physical keyboards are not matched (different device names), so manual
  Ctrl+V keeps working through the GNOME <Super>v paste-shim binding.
"""

import fcntl
import os
import select
import struct
import sys
import time

EV_SYN, EV_KEY = 0x00, 0x01
UI_DEV_CREATE = 0x5501
UI_DEV_SETUP = 0x405C5503
UI_SET_EVBIT, UI_SET_KEYBIT = 0x40045564, 0x40045565
KEY_LEFTCTRL = 29
KEY_RIGHTCTRL = 97
KEY_V = 47
EVENT_FMT = "@llHHi"  # native layout: 24 bytes on x86_64, 16 on 32-bit
EVENT_SIZE = struct.calcsize(EVENT_FMT)
SETUP_FMT = "=Hhhh80sI"
NAME_SIZE = 80

RUNTIME = os.path.join(os.environ.get("XDG_RUNTIME_DIR", "/tmp"), "spokenly-clipboard-bridge")
READY = os.path.join(RUNTIME, "ready")


def find_spokenly_keyboards():
    """Return {event_name: device_path} for keyboards spokenly created."""
    found = {}
    base = "/sys/class/input"
    try:
        entries = os.listdir(base)
    except OSError:
        return found
    for entry in entries:
        if not entry.startswith("event"):
            continue
        try:
            with open(os.path.join(base, entry, "device", "name")) as f:
                name = f.read().strip()
        except OSError:
            continue
        low = name.lower()
        if "spokenly" in low and "keyboard" in low:
            found[entry] = os.path.join("/dev/input", entry)
    return found


class UInputKeyboard:
    """Persistent virtual keyboard; reused for every injected chord."""

    def __init__(self, name="paste-shim-keyboard"):
        self.fd = os.open("/dev/uinput", os.O_WRONLY)
        fcntl.ioctl(self.fd, UI_SET_EVBIT, EV_KEY)
        for code in range(1, 256):
            fcntl.ioctl(self.fd, UI_SET_KEYBIT, code)
        payload = struct.pack(SETUP_FMT, 0, 0, 0, 0, name.encode()[: NAME_SIZE - 1], 0)
        fcntl.ioctl(self.fd, UI_DEV_SETUP, payload)
        fcntl.ioctl(self.fd, UI_DEV_CREATE)
        time.sleep(0.3)  # let udev/mutter enumerate the new device

    def _ev(self, etype, code, value):
        os.write(self.fd, struct.pack("llHHi", 0, 0, etype, code, value))

    def tap_chord(self, codes):
        for code in codes:
            self._ev(EV_KEY, code, 1)
            self._ev(EV_SYN, 0, 0)
            time.sleep(0.02)
        for code in reversed(codes):
            self._ev(EV_KEY, code, 0)
            self._ev(EV_SYN, 0, 0)
            time.sleep(0.02)


def wait_bridge_ready(since, timeout=3.0):
    """Wait until the bridge publishes a new clipboard selection.

    Uses only file mtime - no wl-paste calls, so the Wayland caret blink
    is not disturbed. `since` includes a 1 s grace for races where the
    bridge synced just before the chord was detected.
    """
    deadline = time.monotonic() + timeout
    threshold = since - 1.0
    while time.monotonic() < deadline:
        try:
            if os.path.getmtime(READY) > threshold:
                return True
        except OSError:
            pass
        time.sleep(0.1)
    return False


class KeyboardState:
    def __init__(self):
        self.ctrl_down = False
        self.triggered = False


def main():
    fds = {}  # fd -> (event_name, KeyboardState)
    keyboard = None
    last_scan = 0.0
    while True:
        if keyboard is None:
            try:
                keyboard = UInputKeyboard()
                print("persistent uinput keyboard ready", flush=True)
            except OSError as e:
                print(f"uinput unavailable ({e}), retrying", file=sys.stderr, flush=True)
                time.sleep(2.0)
                continue

        now = time.monotonic()
        if now - last_scan > 5.0 or not fds:
            last_scan = now
            wanted = find_spokenly_keyboards()
            for fd, (name, _st) in list(fds.items()):
                if name not in wanted:
                    os.close(fd)
                    del fds[fd]
            have = {name for name, _st in fds.values()}
            for name, path in wanted.items():
                if name in have:
                    continue
                try:
                    fd = os.open(path, os.O_RDONLY | os.O_NONBLOCK)
                except OSError:
                    continue
                fds[fd] = (name, KeyboardState())
                print(f"listening on {path} ({name})", flush=True)
        if not fds:
            time.sleep(1.0)
            continue
        try:
            readable, _, _ = select.select(list(fds), [], [], 1.0)
        except (OSError, ValueError):
            readable = []
        for fd in readable:
            name, state = fds[fd]
            try:
                data = os.read(fd, 64 * EVENT_SIZE)
            except OSError:
                os.close(fd)
                del fds[fd]
                continue
            for off in range(0, len(data) - EVENT_SIZE + 1, EVENT_SIZE):
                _sec, _usec, etype, code, value = struct.unpack_from(EVENT_FMT, data, off)
                if etype != EV_KEY:
                    continue
                if code == KEY_LEFTCTRL:
                    if value == 1:
                        state.ctrl_down = True
                    elif value == 0:
                        state.ctrl_down = False
                        state.triggered = False
                elif code == KEY_V and value == 1:
                    if state.ctrl_down and not state.triggered:
                        state.triggered = True
                        print("LEFTCTRL+V chord detected, injecting RIGHTCTRL+V", flush=True)
                        if not wait_bridge_ready(time.time()):
                            print("bridge ready timeout: no new selection published, injecting anyway", file=sys.stderr, flush=True)
                        try:
                            keyboard.tap_chord([KEY_RIGHTCTRL, KEY_V])
                            print("injected RIGHTCTRL+V", flush=True)
                        except OSError as e:
                            print(f"injection failed: {e}", file=sys.stderr, flush=True)


if __name__ == "__main__":
    main()
