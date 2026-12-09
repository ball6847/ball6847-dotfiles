# Wayland Dictation + keyd + Modifier Swap (Linux/GNOME)

> TL;DR — the config that actually works on this machine:
> **no keyd** (disabled), remap done in **XKB**, dictation hotkey handled by
> **GNOME/mutter**, and text insertion rescued by a **`/dev/uinput` Right-Ctrl shim**
> bound to `<Super>v`.

Related app notes: HyperWhisper, Spokenly.
Last verified: 2026-12-08, GNOME on Wayland, Ubuntu, xkeyboard-config 2.46.

---

## Problem

Symptoms that look like "the dictation app is broken":

1. Transcription succeeds, text lands in the clipboard, but nothing is typed into the focused window.
2. The global hotkey (PTT / toggle) never fires, even though the key reaches the OS.
3. After `usermod -aG <group>` + logout/login, the app still reports missing permissions.
4. Once the modifier swap is active, pasting opens the notification tray instead of pasting.

All four are separate problems. Fixing one does not fix the others.

---

## Architecture that works

```
physical key
  └─ keyd?  NO  (keyd grabs every keyboard -> starves evdev listeners)
       └─ kernel evdev (/dev/input/eventN, uinput clones included)
            ├─ mutter/XKB  ── applies xkb-options to ALL keyboards, synthetic too
            │    └─ GNOME custom keybinding <Super>v ──> ~/.local/bin/paste-shim
            │                                            └─ uinput: RIGHTCTRL + V
            └─ app's own evdev reader (only if nobody grabbed the device)
```

Decision rule:

| Need | Use |
|---|---|
| Remap keys for humans, keep synthetic input working | **XKB options** (compositor-level, no grab) |
| Per-device remap | keyd / input-remapper — but they **grab**, so no evdev dictation app can coexist on that device |
| Global hotkey on Wayland | **GNOME keybinding** (mutter owns the keyboard) — most reliable |
| Inject a key into native Wayland apps | **`/dev/uinput`** — `xdotool` reaches XWayland only |

---

## Setup (repeatable)

### 1. Modifier swap in XKB, not keyd

```sh
sudo systemctl disable --now keyd
gsettings set org.gnome.desktop.input-sources xkb-options \
  "['caps:escape','ctrl:swap_lalt_lctl_lwin']"
```

`ctrl:swap_lalt_lctl_lwin` is the exact equivalent of this keyd block:

```ini
[main]
capslock    = esc          # -> caps:escape
leftcontrol = leftmeta     # -> ctrl:swap_lalt_lctl_lwin
leftalt     = leftcontrol  # -> ctrl:swap_lalt_lctl_lwin
leftmeta    = leftalt      # -> ctrl:swap_lalt_lctl_lwin
```

Verify the option exists before trusting it:

```sh
grep -n 'swap_lalt_lctl_lwin' /usr/share/X11/xkb/symbols/ctrl
grep -n 'swap_lalt_lctl_lwin' /usr/share/X11/xkb/rules/evdev   # rules, not just .xml
```

**mutter does not reload `xkb-options` live.** Force a keymap rebuild:

```sh
gsettings set org.gnome.desktop.input-sources current "uint32 1"; sleep 1.5
gsettings set org.gnome.desktop.input-sources current "uint32 0"
```

(Or press `Super+Space` twice.) Note `current` is a `uint32`, so `$(())` arithmetic on it fails.

### 2. Free `<Super>v` and bind the paste shim

```sh
gsettings set org.gnome.shell.keybindings toggle-message-tray "['<Super>m']"
P=/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/pastesuper/
gsettings set org.gnome.settings-daemon.plugins.media-keys custom-keybindings "['$P']"
gsettings set org.gnome.settings-daemon.plugins.media-keys.custom-keybinding:$P name 'Paste shim (Right Ctrl)'
gsettings set org.gnome.settings-daemon.plugins.media-keys.custom-keybinding:$P command "$HOME/.local/bin/paste-shim"
gsettings set org.gnome.settings-daemon.plugins.media-keys.custom-keybinding:$P binding '<Super>v'
```

Why this exists: the swap turns **Left Ctrl into Super**, so an app that injects
`ctrl+v` (Spokenly `SmartPaste`, HyperWhisper clipboard mode) arrives as `<Super>v`.
`ctrl:swap_lalt_lctl_lwin` only touches LCTL/LALT/LWIN — **Right Ctrl is still Control**,
so re-sending the chord with Right Ctrl lands as a real `Ctrl+V`.

Files live in this repo: `bin/paste-shim` (wrapper, logs to `/tmp/paste-shim.log`) and
`bin/paste-shim.py` (raw uinput injector, stdlib only). Link the wrapper where GNOME
expects it:

```sh
ln -sf "$HOME/.dotfiles/bin/paste-shim" "$HOME/.local/bin/paste-shim"
```

`$0` is resolved with `readlink -f`, so the symlink and the repo path both work.
Test either without touching the keyboard:

```sh
printf 'PASTE-ME' | wl-copy; ~/.local/bin/paste-shim; tail -2 /tmp/paste-shim.log
```

The uinput device must expose a full keyboard capability map so udev tags it
`ID_INPUT_KEYBOARD=1`; creating a device with only `RIGHTCTRL` and `V` makes
`paste-shim.py` return success while Mutter ignores the keystrokes. The
`uinput_setup` ABI is `struct input_id` followed by the name, not the reverse.

### 3. Audio input

Cheap signal check (no app involved):

```sh
pactl get-default-source
timeout 3 pw-record /tmp/m.wav && python3 -c "
import wave,struct,math
w=wave.open('/tmp/m.wav');r=w.readframes(w.getnframes());v=struct.unpack('<%dh'%(len(r)//2),r[:len(r)//2*2])
print('rms',round(math.sqrt(sum(x*x for x in v)/len(v))),'peak',max(abs(x) for x in v))"
```

- Silent mic device → app trims everything → provider rejects the request
  (`The provider rejected the transcription request`) or returns "No speech was detected".
- Internal mic clipping: `amixer -c 0 sset 'Capture' 20%` (was 100% = +30 dB here).

---

## Root causes / traps that cost hours

| Trap | Why it hurts | Do instead |
|---|---|---|
| `sg <group> -c app` or `newgrp` to "test" group access | Sets **primary gid only**; `Groups:` (supplementary) stays empty → apps that check membership still fail. Also makes the process **non-dumpable**, so `/proc/PID/fd` and `/environ` need root to read | Fix the real session (reboot), then launch normally |
| `usermod -aG` + logout/login, still no group | `systemd --user` keeps running if anything survives logout (tmux server, long-lived GUI session) → new session inherits the **old** manager and its old credentials | `reboot`, or kill tmux server **and** `systemctl --user exit` |
| Checking `id -nG` from an existing terminal/tmux pane | That shell inherited credentials from before the change | Check in a terminal opened **after** the new login |
| keyd `[ids] *` | Grabs **every** keyboard, including the virtual keyboards that dictation tools create for output → re-emits/mangles injected text; and grabs physical keyboards so evdev hotkey listeners go deaf | Drop keyd, or exclude with `-<vid>:<pid>` (ids from `keyd monitor`) |
| Two dictation apps running | Spokenly wants an **exclusive** evdev grab (`ResourceBusy` = someone else has it) and re-registers input devices, which **renumbers `/dev/input/eventN`** → other apps keep stale fds and hear nothing | Run one. After starting it, restart the other app |
| Trusting "app opened /dev/input/eventN" | Devices get renumbered under your feet; an app can sit on a dead node for hours | Re-check with `fuser /dev/input/eventN` and compare with `/proc/bus/input/devices` |
| `xdotool` for paste on Wayland | Reaches **XWayland** only. `xdotool getactivewindow` returns empty and `search --class chrome` finds nothing when apps are Wayland-native | Inject through `/dev/input`/uinput |
| `pkill -f 'spokenly'` / `pkill -f 'keycap.py'` from a script | The pattern appears in your own shell's cmdline → you kill your own session (exit 143) | Resolve PIDs first, kill by explicit PID, or anchor with `^/full/path` and keep that string out of the same command line |
| `paste-shim` logs `rc=0` but Chrome does not paste | Virtual keyboard lacks the `ID_INPUT_KEYBOARD` udev tag, or `uinput_setup` packs the name before `input_id` | Set the full key bitmap, pack `input_id` then name, and wait ~300 ms after `UI_DEV_CREATE` |
| Reading a credential file to "check the key" | The transcript/logs get the secret | Take it from the app's UI, or let a script read it at runtime and never echo it |

---

## App-specific facts worth keeping

### Spokenly (1.5.10, Tauri)

- Log: `~/.local/share/app.spokenly.linux/spokenly_linux.log`
- Settings: `~/.local/share/app.spokenly.linux/settings.json`
- `textTypingMode`: `SmartPaste` (clipboard + synthetic Ctrl+V) | `ClipboardPaste` | `SimulateKeystrokes`
  - `SimulateKeystrokes` types per character but **drops the first character** here → keep `SmartPaste` + the shim.
  - For clipboard-only dictation, set the active mode's `modeWindows` to `copyToClipboard` in `settings.json` (`modes.v2.envelope.items[].value.modeWindows`) and keep `autoCopyToClipboard=true`; restart Spokenly after editing.
- Spokenly's Wayland clipboard can be read by `wl-paste` but not by Chrome. Run `spokenly-clipboard-bridge.service` (files: `bin/spokenly-clipboard-bridge` and `systemd/user/spokenly-clipboard-bridge.service`) to re-own text through `wl-copy`; then Chrome's `Ctrl+V` works. The bridge polls the X11 CLIPBOARD selection with `xclip` because Spokenly offers `text/plain;charset=utf-8`, not exact `text/plain`, and polling `wl-paste` resets the Wayland caret blink. It writes a `ready` file only after `wl-copy` takes ownership; `paste-shim.py` waits 0.8 s for the new selection and until `ready` matches the clipboard before sending `RightCtrl+V`.
- Needs: read `/dev/input/event*` **and** write `/dev/uinput`; its own udev rule uses
  `TAG+="uaccess"`, which grants the session user access via **ACL** — check with
  `getfacl /dev/uinput` (`user:ball6847:rw-`). That ACL is why no group work is needed.
- Hotkey failure line to grep: `global evdev grab failed (… ResourceBusy …) Falling back to X11 listen, which only sees keystrokes while a Spokenly window is focused under Wayland.`
- Creates `Spokenly Virtual Keyboard` devices (id `0000:0000`) — visible in `keyd monitor`.

Install the clipboard bridge and enable it for future logins:

```sh
ln -sfn "$HOME/.dotfiles/bin/spokenly-clipboard-bridge" "$HOME/.local/bin/spokenly-clipboard-bridge"
mkdir -p "$HOME/.config/systemd/user"
ln -sfn "$HOME/.dotfiles/systemd/user/spokenly-clipboard-bridge.service" \
  "$HOME/.config/systemd/user/spokenly-clipboard-bridge.service"
systemctl --user daemon-reload
systemctl --user enable --now spokenly-clipboard-bridge.service
```

### HyperWhisper (1.15.0, .deb)

- Launcher `/usr/bin/hyperwhisper` → `/usr/lib/hyperwhisper/HyperWhisper`; config
  `~/.config/hyperwhisper/settings.json`; DB/state `~/.local/state/hyperwhisper/`;
  diagnostics log `~/.local/state/hyperwhisper/logs/diagnostics/diagnostics.log`
  (only Application/Audio/Transcription/Clipboard are logged — hotkey failures are silent).
- **Tray icon is a separate process**: `/usr/lib/hyperwhisper/DesktopCompanions/status-notifier.py`.
  Killing the main binary leaves the panel icon. Full stop:

  ```sh
  pkill -f 'lib/hyperwhisper/HyperWhisper'; pkill -f 'DesktopCompanions/status[-]notifier.py'
  rm -f /run/user/1000/hyperwhisper/instance.sock
  ```
- Global shortcuts on Wayland = raw **evdev** reader; it opened only the USB keyboard
  interfaces (`event7`, `event10`) and not the built-in `AT Translated Set 2 keyboard`,
  so pressing the hotkey on the laptop keyboard was silently ignored.
- `pushToTalkMode = Disabled` means no PTT key at all; the real defaults were
  `streamingShortcutKey = Space` + `streamingShortcutModifiers = Control, Shift`,
  `toggleShortcutModifiers = Control, Alt` (modifier-only — collides with input-source switching).
- **Local API** (enable `localApiEnabled`): port in `~/.local/share/hyperwhisper/local-api.json`.
  Endpoints: `/health` (no auth), `/recording/toggle`, `/recording/cancel`, `/transcribe`,
  `/recordings`, `/modes`, `/post-process`. Bearer token = `token` in that same json file
  (also `local-api-token`); `/health` works unauthenticated, everything else is `401`.

  ```sh
  tok=$(sed -n 's/.*"token":[ ]*"\([^"]*\)".*/\1/p' ~/.local/share/hyperwhisper/local-api.json)
  curl -sS -X POST -H "Authorization: Bearer $tok" http://127.0.0.1:51671/recording/toggle
  ```
  This is the escape hatch when the app's own hotkey cannot work: bind a **GNOME**
  keybinding to this curl call.
- Installs `/etc/udev/rules.d/70-hyperwhisper-input.rules` tagging keyboards and
  `/dev/uinput` to group `hyperwhisper-input` (0640/0660). Group `hyperwhisper-input`
  exists and the user is a member; harmless leftovers if the app is unused.

---

## Triage by symptom

| Symptom | First check |
|---|---|
| Hotkey does nothing | `fuser /dev/input/event7` — anything besides gnome-shell = grabbed. `timeout 3 keyd monitor` to list ids/owners. `tail /tmp/paste-shim.log` for GNOME bindings |
| Text not typed, only in clipboard | `getfacl /dev/uinput` (needs `user:$USER:rw-`), `grep -i 'Virtual Keyboard' /proc/bus/input/devices`, and whether the app was launched via `sg` |
| Wrong language output (Chinese/Arabic) | `language`/`streaming.language` = `auto` + weak audio → set explicit language, fix mic/gain |
| "provider rejected the transcription request" | Recording file size: `ls -l ~/.local/share/hyperwhisper/recordings` — ~684 bytes = VAD trimmed silence = wrong/quiet mic |
| Modifier remap "not applied" | mutter didn't reload → toggle `input-sources current`; then retest |
| Keys dead after starting another app | event nodes renumbered: compare `/proc/bus/input/devices` with the fds the app holds (`ls -l /proc/PID/fd`) |

---

## Inspecting an app instead of guessing

```sh
# what the binary actually does (ASCII + UTF-16 metadata for .NET)
strings -n 6 /usr/lib/hyperwhisper/HyperWhisper.Application.dll | grep -iE 'virtual|shortcut|evdev'
strings -el -n 6 /usr/lib/hyperwhisper/HyperWhisper.Application.dll | grep -E '^[a-z]+\.[a-zA-Z.]+$'
strings -n 4 /usr/bin/spokenly | grep -iE 'SmartPaste|textTypingMode'

# credentials: list names only, never cat
ls -l ~/.config/hyperwhisper/credentials/

# device identity and ownership
python3 - <<'EOF'
import re, os, stat
for b in open('/proc/bus/input/devices').read().split('\n\n'):
    m = re.search(r'Name="?(.*?)"?\n', b); h = re.search(r'Handlers=([^\n]*)', b)
    if not (m and h): continue
    ev = [x for x in h.group(1).split() if x.startswith('event')]
    if ev and os.path.exists('/dev/input/' + ev[0]):
        st = os.stat('/dev/input/' + ev[0])
        print(ev[0], oct(st.st_mode)[-3:], st.st_gid, m.group(1))
EOF
```
