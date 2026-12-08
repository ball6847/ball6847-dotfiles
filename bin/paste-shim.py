#!/usr/bin/env python3
"""Inject a keystroke combo through /dev/uinput so it reaches Wayland clients too.

xdotool only talks to XWayland; this machine's apps (Chrome etc.) are native Wayland,
so paste has to go in at the kernel input layer. We send RIGHT Ctrl (keycode 97)
because the active XKB swap (ctrl:swap_lalt_lctl_lwin) only remaps LCTL/LALT/LWIN,
so RIGHT Ctrl still means Control.
"""
import ctypes, fcntl, os, struct, sys, time

EV_SYN, EV_KEY = 0x00, 0x01
UI_DEV_CREATE, UI_DEV_DESTROY = 0x5501, 0x5502
UI_DEV_SETUP = 0x405C5503  # _IOW('U', 3, struct uinput_setup) — modern kernels
UI_SET_EVBIT, UI_SET_KEYBIT = 0x40045564, 0x40045565
KEY_RIGHTCTRL, KEY_LEFTCTRL, KEY_V = 97, 29, 47

NAME_SIZE = 80
LEGACY_FMT = f"={NAME_SIZE}sHhhhI" + "i" * 256  # uinput_user_dev: 80+8+4+4*64*4 = 1116
SETUP_FMT = f"={NAME_SIZE}sHhhhI"               # uinput_setup: 80+8+4 = 92


def ev(fd, etype, code, value):
    os.write(fd, struct.pack("llHHi", 0, 0, etype, code, value))


def syn(fd):
    ev(fd, EV_SYN, 0, 0)


def make_device(fd, name):
    try:
        payload = struct.pack(SETUP_FMT, name.encode()[:NAME_SIZE - 1], 0x16, 0, 0, 0, 0)
        fcntl.ioctl(fd, UI_DEV_SETUP, payload)
    except OSError:
        payload = struct.pack(LEGACY_FMT, name.encode()[:NAME_SIZE - 1], 0x16, 0, 0, 0, 0,
                              *(0 for _ in range(256)))
        os.write(fd, payload)
    fcntl.ioctl(fd, UI_DEV_CREATE)


def tap(fd, code):
    ev(fd, EV_KEY, code, 1)
    syn(fd)
    time.sleep(0.02)
    ev(fd, EV_KEY, code, 0)
    syn(fd)


def chord(codes):
    fd = os.open("/dev/uinput", os.O_WRONLY)
    try:
        fcntl.ioctl(fd, UI_SET_EVBIT, EV_KEY)
        for c in set(codes):
            fcntl.ioctl(fd, UI_SET_KEYBIT, c)
        make_device(fd, "paste-shim-keyboard")
        time.sleep(0.12)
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
    return fd


if __name__ == "__main__":
    ctrl = {"right": KEY_RIGHTCTRL, "left": KEY_LEFTCTRL}.get(sys.argv[1], KEY_RIGHTCTRL)
    chord([ctrl, KEY_V])
    print("sent", "RIGHTCTRL+V" if ctrl == KEY_RIGHTCTRL else "LEFTCTRL+V")
