#!/usr/bin/env python3
import fcntl, os, struct, subprocess, sys, time

EV_SYN, EV_KEY = 0x00, 0x01
UI_DEV_CREATE, UI_DEV_DESTROY = 0x5501, 0x5502
UI_DEV_SETUP = 0x405C5503  # _IOW('U', 3, struct uinput_setup) — modern kernels
UI_SET_EVBIT, UI_SET_KEYBIT = 0x40045564, 0x40045565
KEY_RIGHTCTRL, KEY_LEFTCTRL, KEY_V = 97, 29, 47
NAME_SIZE = 80
LEGACY_FMT = "=Hhhh80s" + "i" * 256
SETUP_FMT = "=Hhhh80sI"


def ev(fd, etype, code, value):
    os.write(fd, struct.pack("llHHi", 0, 0, etype, code, value))


def syn(fd):
    ev(fd, EV_SYN, 0, 0)


def make_device(fd, name):
    try:
        payload = struct.pack(SETUP_FMT, 0, 0, 0, 0, name.encode()[:NAME_SIZE - 1], 0)
        fcntl.ioctl(fd, UI_DEV_SETUP, payload)
    except OSError:
        payload = struct.pack(LEGACY_FMT, 0, 0, 0, 0, name.encode()[:NAME_SIZE - 1],
                              *(0 for _ in range(256)))
        os.write(fd, payload)
    fcntl.ioctl(fd, UI_DEV_CREATE)


def tap(fd, code):
    ev(fd, EV_KEY, code, 1)
    syn(fd)
    time.sleep(0.02)
    ev(fd, EV_KEY, code, 0)
    syn(fd)


def enable_keyboard_capabilities(fd, codes):
    for c in set(range(1, 256)) | set(codes):
        fcntl.ioctl(fd, UI_SET_KEYBIT, c)


def wait_for_clipboard_bridge(timeout=3.0):
    # NOTE: polling wl-paste in a tight loop resets the Wayland caret blink
    # (visible flicker in text inputs). Check sparsely instead of every 50 ms.
    runtime = os.path.join(os.environ.get("XDG_RUNTIME_DIR", "/tmp"), "spokenly-clipboard-bridge")
    ready_path = os.path.join(runtime, "ready")
    if not os.path.isdir(runtime):
        return
    deadline = time.monotonic() + timeout
    for delay in (0.8, 0.8, 0.8, 0.6):
        if time.monotonic() > deadline:
            return
        time.sleep(delay)
        try:
            with open(ready_path, "rb") as f:
                bridged = f.read()
            current = subprocess.check_output(
                ["wl-paste", "--no-newline"],
                stderr=subprocess.DEVNULL,
                timeout=1,
            )
            if current == bridged:
                return
        except (OSError, subprocess.SubprocessError):
            pass


def chord(codes):
    if KEY_V in codes:
        wait_for_clipboard_bridge()
    fd = os.open("/dev/uinput", os.O_WRONLY)
    try:
        fcntl.ioctl(fd, UI_SET_EVBIT, EV_KEY)
        enable_keyboard_capabilities(fd, codes)
        make_device(fd, "paste-shim-keyboard")
        time.sleep(0.3)
        for c in codes:
            ev(fd, EV_KEY, c, 1)
            syn(fd)
            time.sleep(0.02)
        for c in reversed(codes):
            ev(fd, EV_KEY, c, 0)
            syn(fd)
            time.sleep(0.02)
        time.sleep(0.05)
    finally:
        fcntl.ioctl(fd, UI_DEV_DESTROY)
    os.close(fd)


if __name__ == "__main__":
    ctrl = {"right": KEY_RIGHTCTRL, "left": KEY_LEFTCTRL}.get(sys.argv[1], KEY_RIGHTCTRL)
    chord([ctrl, KEY_V])
    print("sent", "RIGHTCTRL+V" if ctrl == KEY_RIGHTCTRL else "LEFTCTRL+V")
