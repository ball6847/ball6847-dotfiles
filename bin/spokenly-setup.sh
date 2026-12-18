#!/bin/sh
# Idempotent installer for the Spokenly dictation pipeline on GNOME/Wayland.
#
# Brings the machine to the known-good state documented in
# kb/linux-wayland-dictation-keyd.md:
#   1. symlinks helper scripts into ~/.local/bin
#   2. symlinks + enables the two user systemd services
#   3. sets the GNOME XKB modifier swap and the <Super>v paste-shim binding
#
# Safe to run any number of times: every step converges to the same state.
# Spokenly's own package provides the udev rules for /dev/input and
# /dev/uinput access, so no udev setup is needed here.
set -eu

REPO=$(CDPATH= cd -- "$(dirname -- "$(readlink -f -- "$0")")/.." && pwd)
LOCAL_BIN="$HOME/.local/bin"
USER_UNITS="$HOME/.config/systemd/user"
P=/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/pastesuper/

say() { printf '%s\n' "$*"; }

say "== spokenly-setup: installing to $REPO =="

# 1. helper scripts
mkdir -p "$LOCAL_BIN"
for f in spokenly-clipboard-bridge paste-shim spokenly-paste-listener.py; do
    ln -sfn "$REPO/bin/$f" "$LOCAL_BIN/$f"
    say "linked $LOCAL_BIN/$f"
done

# 2. user systemd units
mkdir -p "$USER_UNITS"
for u in spokenly-clipboard-bridge.service spokenly-paste-listener.service; do
    ln -sfn "$REPO/systemd/user/$u" "$USER_UNITS/$u"
    say "linked $USER_UNITS/$u"
done
systemctl --user daemon-reload
systemctl --user enable --now spokenly-clipboard-bridge.service spokenly-paste-listener.service
say "services enabled and started"

# 3. GNOME settings
if ! command -v gsettings >/dev/null 2>&1; then
    say "WARNING: gsettings not found - skipping GNOME settings (not a GNOME session?)"
    exit 0
fi

gsettings set org.gnome.desktop.input-sources xkb-options \
    "['caps:escape', 'ctrl:swap_lalt_lctl_lwin']"
say "set xkb-options (caps:escape, ctrl:swap_lalt_lctl_lwin)"

# free <Super>v from the notification tray binding
gsettings set org.gnome.shell.keybindings toggle-message-tray "['<Super>m']"

# IMPORTANT: do NOT bind <Super>v to paste-shim here. spokenly-paste-listener
# already injects RIGHTCTRL+V for Spokenly's synthetic ctrl+v chord; a GNOME
# <Super>v binding as well would inject twice and duplicate the pasted text.
# Remove the binding if a previous setup left it behind.
current=$(gsettings get org.gnome.settings-daemon.plugins.media-keys custom-keybindings)
case "$current" in
    *"$P"*)
        # rebuild the list without the pastesuper entry (env-passed, no quoting issues)
        new=$(CURRENT="$current" ENTRY="$P" python3 -c '
import os
current = os.environ["CURRENT"].strip()
entry = os.environ["ENTRY"]
if current in ("@as []", "[]"):
    items = []
else:
    items = [i.strip() for i in current.strip("[]").split(",") if i.strip()]
items = [i for i in items if entry not in i]
print("@as []" if not items else "[" + ", ".join(items) + "]")
')
        gsettings set org.gnome.settings-daemon.plugins.media-keys custom-keybindings "$new"
        say "removed stale <Super>v paste-shim binding (listener handles injection)"
        ;;
    *) say "no <Super>v binding (correct - listener injects)" ;;
esac

# mutter does not reload xkb-options live; force a keymap rebuild when there
# is more than one input source, otherwise ask for a re-login.
sources=$(gsettings get org.gnome.desktop.input-sources sources)
count=$(printf '%s' "$sources" | grep -o "xkb" | wc -l)
if [ "$count" -gt 1 ]; then
    current_idx=$(gsettings get org.gnome.desktop.input-sources current | grep -o '[0-9]\+' | tail -1)
    other=$(( (current_idx + 1) % count ))
    gsettings set org.gnome.desktop.input-sources current "uint32 $other"
    sleep 1.5
    gsettings set org.gnome.desktop.input-sources current "uint32 $current_idx"
    say "reloaded GNOME keymap"
else
    say "NOTE: single input source - if dictation hotkeys misbehave, log out/in once"
fi

say "== done. Verify with: spokenly-doctor =="
