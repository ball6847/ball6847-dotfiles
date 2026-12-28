# Forge tiling extension — install from GitHub release (NOT on EGO)

> TL;DR — the Forge installed on this machine is the **jcrussell/forge** fork
> ("maintained by Claude"), UUID `forge@jcrussell.github.io`. It is **not on
> extensions.gnome.org**, so the Extension Manager app and `gnome-extensions
> install` cannot find it. Install = download release zip → unzip into
> `~/.local/share/gnome-shell/extensions/` → compile schema → **log out/in**
> (Wayland) → `gnome-extensions enable`.

Last verified: 2026-12-20, GNOME Shell 50.1, Ubuntu, Wayland, forge v2026.12.0.

---

## Why this note exists

Two traps cost an hour on 2026-12-20:

1. **Wrong repo.** Searching "forge gnome" lands on `forge-ext/forge` (the
   original, EGO entry 4481, UUID `forge@jmmaranan.com`, "needs a new
   maintainer"). The actually-maintained fork is `jcrussell/forge`, which is
   600+ commits ahead. The extension UUID tells you which is which:
   `forge@jcrussell.github.io` → jcrussell fork.
2. **Wayland has no shell restart.** After dropping files into the extensions
   dir, the running shell never rescans. No Alt-F2-r, no `ReloadExtension`
   (deprecated, errors out). Only **logout/login** makes the new directory
   visible to `gnome-extensions`. Enabling before that fails with
   "Extension does not exist".

Also note: the fork is not in the EGO registry (`api/v1/extensions/?uuid=…`
returns count 0), so there is no registry install path at all — manual zip is
the only way.

---

## Install (from scratch)

```bash
# 1. Get latest release zip + checksum
cd /tmp
gh release download --repo jcrussell/forge -p 'forge@jcrussell.github.io.zip' -p SHA256SUMS -D /tmp
sha256sum -c SHA256SUMS

# 2. Install
EXT_DIR=~/.local/share/gnome-shell/extensions/forge@jcrussell.github.io
mkdir -p "$EXT_DIR"
unzip -oq 'forge@jcrussell.github.io.zip' -d "$EXT_DIR"

# 3. Compile the gsettings schema (else prefs break)
glib-compile-schemas "$EXT_DIR/schemas"

# 4. LOG OUT AND LOG BACK IN  (Wayland — no other way to make the shell see it)

# 5. Enable and verify
gnome-extensions enable forge@jcrussell.github.io
gnome-extensions info forge@jcrussell.github.io   # want: Enabled: Yes, State: ACTIVE
```

Verify with: `gnome-extensions list --user | grep forge` and
`gnome-extensions info forge@jcrussell.github.io | grep State` → `ACTIVE`.
If state is anything else: `journalctl --user -b | grep -i forge`.

## Update

```bash
cd /tmp
gh release download --repo jcrussell/forge -p 'forge@jcrussell.github.io.zip' -D /tmp
unzip -oq 'forge@jcrussell.github.io.zip' -d "$EXT_DIR"   # same EXT_DIR as above
glib-compile-schemas "$EXT_DIR/schemas"
gnome-extensions disable forge@jcrussell.github.io
gnome-extensions enable forge@jcrussell.github.io
```

Updates do NOT need a logout (directory already known to the shell).
Only the first install does.

## Uninstall

```bash
gnome-extensions disable forge@jcrussell.github.io
rm -rf ~/.local/share/gnome-shell/extensions/forge@jcrussell.github.io
```

## Quick facts

| Thing | Value |
|---|---|
| Repo | https://github.com/jcrussell/forge (fork of forge-ext/forge) |
| UUID | `forge@jcrussell.github.io` |
| On EGO? | No — manual install only |
| Supported shells | 45–51 (metadata.json) |
| Default tiling | Dwindle (BSP); also Master/Stack, Grid, Monocle |
| Default tile shortcut | `Super+Enter` (check: extension prefs / custom keybindings) |
| Original repo | https://github.com/forge-ext/forge (EGO 4481, UUID `forge@jmmaranan.com`) — stale, wants a maintainer |

## How the fork was found (if needed again)

`jcrussell/forge` doesn't surface in GitHub repo search for "forge gnome
claude" (0 results). Method that worked: list all forks of the parent and grep
each README:

```bash
gh api 'repos/forge-ext/forge/forks?per_page=100' --jq '.[].full_name' > /tmp/forks.txt
while read r; do
  curl -sL "https://raw.githubusercontent.com/$r/HEAD/README.md" | grep -qi claude && echo "$r"
done < /tmp/forks.txt
```

The "maintained by Claude" claim is in `jcrussell/forge` README + description;
its `metadata.json` carries the `forge@jcrussell.github.io` UUID.

---

## Auto-split off → new windows stack BELOW (fixed 2026-12-28)

Symptom: new windows always appeared BELOW the focused window instead of to the
right, even though the user believed auto-split was enabled.

Cause: `auto-split-enabled` had **no dconf user value** → default `false`
(`dconf dump /org/gnome/shell/extensions/forge/` shows all other customizations
saved, this key simply never persisted — possibly lost in an update/migration).
With auto-split off, Forge's default attach stacks windows vertically.

Fix (verified working, no logout needed — setting is read live):

```bash
gsettings --schemadir ~/.local/share/gnome-shell/extensions/forge@jcrussell.github.io/schemas \
  set org.gnome.shell.extensions.forge auto-split-enabled true
```

Behavior with auto-split ON: split direction follows the FOCUSED window's aspect
ratio (wide → right, tall → bottom), not a fixed preference. Manual overrides:
`Super+z` = force right split, `Super+v` = force bottom split, `Super+g` = flip
the focused container's split direction. If it recurs, check:
`dconf read /org/gnome/shell/extensions/forge/auto-split-enabled`.