#!/bin/sh
# Read-only health check for the Spokenly dictation pipeline on GNOME/Wayland.
# Reports the state of scripts, symlinks, services, keybindings, devices and
# clipboard sync. Exits non-zero if anything is FAIL.
# Usage: spokenly-doctor [--quiet]

REPO=$(CDPATH= cd -- "$(dirname -- "$(readlink -f -- "$0")")/.." && pwd)
LOCAL_BIN="$HOME/.local/bin"
USER_UNITS="$HOME/.config/systemd/user"
P=/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/pastesuper/

pass=0 fail=0 warn=0

ok()   { pass=$((pass + 1)); printf '[OK]   %s\n' "$1"; }
fail() { fail=$((fail + 1)); printf '[FAIL] %s\n' "$1"; }
warn() { warn=$((warn + 1)); printf '[WARN] %s\n' "$1"; }

check_file() { # path, label
    if [ -f "$1" ]; then ok "$2 ($1)"; else fail "$2 missing: $1"; fi
}
check_exec() {
    if [ -x "$1" ]; then ok "$2 executable"; else fail "$2 not executable: $1"; fi
}
check_link() { # link, target, label
    if [ -L "$1" ] && [ "$(readlink -f "$1")" = "$2" ]; then
        ok "$3 -> $2"
    else
        fail "$3 expected -> $2 (got: $(readlink "$1" 2>/dev/null || echo missing))"
    fi
}
check_service() { # unit, label
    enabled=$(systemctl --user is-enabled "$1" 2>/dev/null || echo unknown)
    active=$(systemctl --user is-active "$1" 2>/dev/null || echo unknown)
    if [ "$enabled" = enabled ] && [ "$active" = active ]; then
        ok "$2 (enabled+active)"
    else
        fail "$2 (enabled=$enabled active=$active)"
    fi
}

say() { printf '%s\n' "$*"; }

say "== spokenly-doctor: $REPO =="
say ""

say "-- scripts --"
for f in spokenly-clipboard-bridge paste-shim paste-shim.py spokenly-paste-listener.py; do
    check_exec "$REPO/bin/$f" "bin/$f"
done

say "-- symlinks --"
check_link "$LOCAL_BIN/spokenly-clipboard-bridge" "$REPO/bin/spokenly-clipboard-bridge" "~/.local/bin/spokenly-clipboard-bridge"
check_link "$LOCAL_BIN/paste-shim" "$REPO/bin/paste-shim" "~/.local/bin/paste-shim"
check_link "$LOCAL_BIN/spokenly-paste-listener.py" "$REPO/bin/spokenly-paste-listener.py" "~/.local/bin/spokenly-paste-listener.py"

say "-- systemd units --"
check_file "$USER_UNITS/spokenly-clipboard-bridge.service" "unit spokenly-clipboard-bridge.service"
check_file "$USER_UNITS/spokenly-paste-listener.service" "unit spokenly-paste-listener.service"
check_service spokenly-clipboard-bridge.service "service spokenly-clipboard-bridge"
check_service spokenly-paste-listener.service "service spokenly-paste-listener"

say "-- gnome settings --"
if ! command -v gsettings >/dev/null 2>&1; then
    warn "gsettings not available (not a GNOME session?)"
else
    xkb=$(gsettings get org.gnome.desktop.input-sources xkb-options)
    case "$xkb" in
        *ctrl:swap_lalt_lctl_lwin*) ok "xkb-options has ctrl:swap_lalt_lctl_lwin" ;;
        *) fail "xkb-options missing ctrl:swap_lalt_lctl_lwin (got: $xkb)" ;;
    esac
    case "$xkb" in
        *caps:escape*) ok "xkb-options has caps:escape" ;;
        *) warn "xkb-options missing caps:escape (got: $xkb)" ;;
    esac
    tray=$(gsettings get org.gnome.shell.keybindings toggle-message-tray)
    case "$tray" in
        *Super*v*) fail "toggle-message-tray still claims <Super>v ($tray)" ;;
        *) ok "toggle-message-tray does not conflict with <Super>v" ;;
    esac
    kb=$(gsettings get org.gnome.settings-daemon.plugins.media-keys custom-keybindings)
    case "$kb" in
        *"$P"*) fail "<Super>v paste-shim binding present - would double-inject with the listener; run spokenly-setup.sh" ;;
        *) ok "no <Super>v binding (listener is the single injector)" ;;
    esac
fi

say "-- devices and permissions --"
if [ -w /dev/uinput ]; then
    ok "/dev/uinput writable"
else
    fail "/dev/uinput not writable (is spokenly installed? its udev rule grants access)"
fi
if pgrep -x spokenly >/dev/null 2>&1; then
    ok "spokenly running"
    kbdev=""
    for d in /sys/class/input/event*; do
        name=$(cat "$d/device/name" 2>/dev/null || true)
        case "$name" in
            *Spokenly*Keyboard*)
                kbdev=${d##*/}
                if [ -r "/dev/input/$kbdev" ]; then
                    ok "spokenly virtual keyboard $kbdev readable"
                else
                    fail "spokenly virtual keyboard $kbdev not readable"
                fi
                ;;
        esac
    done
    [ -z "$kbdev" ] && warn "spokenly running but no virtual keyboard device found"
else
    warn "spokenly not running (start it to dictate)"
fi

listener_pid=$(pgrep -f spokenly-paste-listener.py | head -1 || true)
if [ -n "$listener_pid" ]; then
    if ls -l "/proc/$listener_pid/fd" 2>/dev/null | grep -q "/dev/input/event"; then
        ok "paste-listener watching a keyboard device"
    else
        warn "paste-listener running but not watching any keyboard yet (wait for spokenly)"
    fi
else
    fail "paste-listener not running"
fi

say "-- clipboard bridge (read-only sync check) --"
if command -v xclip >/dev/null 2>&1 && command -v wl-paste >/dev/null 2>&1; then
    x11=$(timeout 2 xclip -selection clipboard -o 2>/dev/null || true)
    wayland=$(timeout 2 wl-paste --no-newline 2>/dev/null || true)
    if [ "$x11" = "$wayland" ]; then
        ok "X11 and Wayland clipboards in sync"
    else
        warn "clipboards differ (x11='${x11%?*}' wayland='${wayland%?*}') - bridge may be down"
    fi
else
    warn "xclip/wl-paste not available, skipping sync check"
fi

say ""
say "== summary: $pass ok, $warn warn, $fail fail =="
[ "$fail" -eq 0 ]
