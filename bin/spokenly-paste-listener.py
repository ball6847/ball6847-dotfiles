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
own persistent uinput keyboard, which reaches native Wayland apps like
Chrome.

Design notes:
- The uinput keyboard is created once and reused, so every paste does NOT
  hotplug a new keyboard device (device churn makes IBus/input methods
  flicker).
- The bridge wait uses the ready file's mtime, never wl-paste, because polling
  wl-paste resets the Wayland caret blink (visible input flicker).
- Physical keyboards are not matched (different device names), so manual
  Ctrl+V keeps working through the GNOME <Super>v paste-shim binding.
- The transcript is snapshotted at chord detection and re-asserted into both
  clipboards right before injection. Spokenly restores the previous clipboard
  content ~1 s after its own ctrl+v, so the delayed injection would
  otherwise paste that old content instead of the transcript.
"""

import fcntl
import glob
import os
import select
import struct
import subprocess
import sys
import threading
import time

try:
    import gi
    gi.require_version("Atspi", "2.0")
    from gi.repository import Atspi
    _ATSPI_OK = True
except Exception:
    Atspi = None
    _ATSPI_OK = False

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
MIN_INJECT_DELAY_SECS = 1.2

RUNTIME = os.path.join(os.environ.get("XDG_RUNTIME_DIR", "/tmp"), "spokenly-clipboard-bridge")
READY = os.path.join(RUNTIME, "ready")

# systemd user services don't inherit the graphical session environment.
os.environ.setdefault("DISPLAY", ":0")
os.environ.setdefault("WAYLAND_DISPLAY", "wayland-0")
os.environ.setdefault("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}")


def detect_xauthority():
    # Xwayland rotates the Xauthority file on session restart.
    # Re-detect the path like the bridge does.
    xauth = os.environ.get("XAUTHORITY")
    if xauth and os.path.isfile(xauth):
        return
    os.environ.pop("XAUTHORITY", None)
    candidates = sorted(glob.glob(os.path.join(os.environ["XDG_RUNTIME_DIR"], ".mutter-Xwaylandauth.*")))
    candidates += ["/var/lib/gdm/.Xauthority", os.path.expanduser("~/.Xauthority")]
    for path in candidates:
        if os.path.isfile(path):
            os.environ["XAUTHORITY"] = path
            return


def snapshot_clipboard():
    """Read the clipboard at chord detection, while it still holds the transcript.

    Spokenly restores the previous clipboard content about a second after its
    own (neutralized) ctrl+v, so this must happen now, not at injection time.
    """
    detect_xauthority()
    for cmd in (["xclip", "-selection", "clipboard", "-o"], ["wl-paste", "--no-newline"]):
        try:
            out = subprocess.check_output(cmd, stderr=subprocess.DEVNULL, timeout=2)
        except (OSError, subprocess.SubprocessError):
            continue
        if out:
            return out
    return None


def assert_clipboard(data):
    """Re-assert the transcript into both clipboards right before pasting.

    By injection time Spokenly has already restored the old clipboard content,
    so without this the paste inserts the old content instead of the transcript.
    """
    detect_xauthority()
    for cmd in (["wl-copy"], ["xclip", "-selection", "clipboard"]):
        try:
            subprocess.run(cmd, input=data, stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, timeout=5, check=False)
        except (OSError, subprocess.SubprocessError):
            pass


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


class FocusTracker:
    """Track the last non-Spokenly ACTIVE window via AT-SPI.

    Spokenly's Transcribing overlay takes keyboard focus before it injects
    ctrl+v. Mutter does not return focus to the previous window when the
    overlay hides. Without restoring focus, RIGHTCTRL+V lands in the
    overlay or desktop instead of the user's text field. Polling AT-SPI
    every 0.5 s records the last window the user was working in.
    restore_focus() re-activates it before injecting.
    """

    STATE_ACTIVE = 1
    POLL_INTERVAL_SECS = 0.5

    def __init__(self):
        self._lock = threading.Lock()
        self._last_target = None
        self._stop = False
        if _ATSPI_OK:
            threading.Thread(target=self._poll, daemon=True).start()

    def _frames(self):
        desktop = Atspi.get_desktop(0)
        for app_index in range(desktop.get_child_count()):
            app = desktop.get_child_at_index(app_index)
            if not app:
                continue
            app_name = app.get_name() or ""
            for window_index in range(app.get_child_count()):
                win = app.get_child_at_index(window_index)
                if win:
                    yield app_name, win.get_name() or "", win

    @staticmethod
    def _is_spokenly(app_name, win_name):
        return "spokenly" in app_name.lower() or "spokenly" in win_name.lower()

    def _poll(self):
        while not self._stop:
            try:
                for app_name, win_name, win in self._frames():
                    if self._is_spokenly(app_name, win_name):
                        continue
                    if win.get_state_set().contains(self.STATE_ACTIVE):
                        with self._lock:
                            self._last_target = (app_name, win_name)
            except Exception:
                pass
            time.sleep(self.POLL_INTERVAL_SECS)

    def _spokenly_active(self):
        for app_name, win_name, win in self._frames():
            if self._is_spokenly(app_name, win_name) and win.get_state_set().contains(self.STATE_ACTIVE):
                return True
        return False

    def restore_focus(self):
        if not _ATSPI_OK:
            return
        try:
            if not self._spokenly_active():
                return
            with self._lock:
                target = self._last_target
            if not target:
                print("focus restore skipped: no previous window recorded", flush=True)
                return
            for app_name, win_name, win in self._frames():
                if (app_name, win_name) == target:
                    if win.do_action(0):
                        print(f"restored focus to {app_name} / {win_name[:40]}", flush=True)
                        time.sleep(0.3)
                    return
            print(f"focus restore skipped: {target} no longer present", flush=True)
        except Exception as e:
            print(f"focus restore failed: {e}", file=sys.stderr, flush=True)


def wait_bridge_ready(since, timeout=3.0):
    """Wait until the bridge publishes a new clipboard selection.

    Uses only file mtime, no wl-paste calls, so the Wayland caret blink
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
    fds = {}
    keyboard = None
    focus_tracker = FocusTracker()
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
                        chord_at = time.monotonic()
                        print("LEFTCTRL+V chord detected, injecting RIGHTCTRL+V", flush=True)
                        transcript = snapshot_clipboard()
                        if not wait_bridge_ready(time.time()):
                            print("bridge ready timeout: no new selection published, injecting anyway", file=sys.stderr, flush=True)
                        # Spokenly's overlay hides about 1 s after the chord.
                        # Injecting earlier lands in the overlay.
                        remaining = MIN_INJECT_DELAY_SECS - (time.monotonic() - chord_at)
                        if remaining > 0:
                            time.sleep(remaining)
                        focus_tracker.restore_focus()
                        if transcript:
                            assert_clipboard(transcript)
                        try:
                            keyboard.tap_chord([KEY_RIGHTCTRL, KEY_V])
                            print("injected RIGHTCTRL+V", flush=True)
                        except OSError as e:
                            print(f"injection failed: {e}", file=sys.stderr, flush=True)


if __name__ == "__main__":
    main()
