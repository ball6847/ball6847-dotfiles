# Vibe CLI on Windows

Guide for running [Mistral Vibe](https://github.com/mistralai/mistral-vibe) (`vibe`) on Windows 11.

## Problem: vibe crashes at startup with PermissionError

**Symptom:** any `vibe` invocation (even `vibe --help` or `-p`) dies with a traceback ending in:

```
PermissionError: [WinError 5] Access is denied: 'C:\\Users\\ball6\\.dotfiles\\vibe\\skills\\<name>'
```

The traceback passes through `vibe/core/skills/manager.py` → `SkillManager._discover_skills_in_dir` → `pathlib.is_dir()`.

**Root cause:** one or more entries in the skills directory (`~/.dotfiles/vibe/skills/`) are **file symlinks (`<SYMLINK>`) pointing at directories**. Windows refuses to `stat()` through these; Python's `is_dir()` raises `WinError 5` and vibe crashes while scanning skills. A second failure mode is a symlink whose **target no longer exists** (`WinError 2`).

General background on Windows symlink permissions: see `windows-symlink-permissions.md`.

## Diagnosis

```powershell
# List the skills dir; look at the link type column in `dir` output
cmd /c dir %USERPROFILE%\.dotfiles\vibe\skills
```

Interpret the marker next to each entry:

| Marker | Meaning | Action |
|--------|---------|--------|
| `<SYMLINKD>` | Directory symlink | Fine, leave it |
| `<JUNCTION>` | Junction | Fine, leave it |
| `<SYMLINK>` pointing at a directory | **Corrupt on Windows** | Delete + recreate as junction |
| `<SYMLINK>` whose target is missing | Dead link | Delete it |

One-liner to find every broken entry (prints `BROKEN` per bad name):

```powershell
python -c "import os; d=os.path.expanduser(r'~\.dotfiles\vibe\skills'); [print(n,'BROKEN') for n in os.listdir(d) if not os.path.isdir(os.path.join(d,n))]"
```

Note: this uses `os.path.isdir` (follows the link), which is exactly what vibe does — if it prints `BROKEN`, vibe will crash on it.

## Fix

```powershell
# 1. Delete the broken link (del works for both file- and dir-symlinks)
del "%USERPROFILE%\.dotfiles\vibe\skills\agent-desktop"

# 2a. With Developer Mode ON: recreate as a directory symlink
cmd /c mklink /D "%USERPROFILE%\.dotfiles\vibe\skills\agent-desktop" "%USERPROFILE%\.agents\skills\agent-desktop"

# 2b. Without Developer Mode: junction works without any privileges
cmd /c mklink /J "%USERPROFILE%\.dotfiles\vibe\skills\agent-desktop" "%USERPROFILE%\.agents\skills\agent-desktop"

# 3. If the target directory does not exist at all, just delete the link — skip step 2

# 4. Verify
vibe -p "say hello" --max-turns 1
```

Note: `powershell New-Item -ItemType SymbolicLink` may demand admin elevation even with Developer Mode on — `cmd /c mklink /D` works non-elevated.

Real example (2026-01-01): `agent-desktop` was a file symlink → `~\.agents\skills\agent-desktop` (a directory) and `pretty-mermaid` was a dead file symlink. After deleting both, `agent-desktop` was recreated with `mklink /D` (Developer Mode was on) and `vibe -p "Say hello"` returned `Hello.`

## Using vibe non-interactively

```powershell
# Programmatic mode: send one prompt, auto-approve tools, print answer, exit
vibe -p "your prompt" --max-turns 1

# Bound the spend
vibe -p "refactor this file" --max-price 0.50

# JSON output for scripting
vibe -p "list files" --output json
```

Interactive session: just run `vibe` (or `vibe "initial prompt"`). Resume with `vibe -c` / `vibe --resume [SESSION_ID]`.

## Prevention

1. **Enable Developer Mode** so real symlinks work and tools stop hitting `WinError 5` (registry + UI steps in `windows-symlink-permissions.md`).
2. **Never hand-create file symlinks to directories** — use `mklink /J` (junction) or `mklink /D` (directory symlink) instead.
3. **When restoring dotfiles from git**, check `git config --global core.symlinks true` and re-run the broken-link one-liner above after checkout.
4. If vibe crashes again after a dotfiles sync, suspect the skills dir first — the diagnosis one-liner takes 2 seconds.

## Key Takeaways

1. Vibe's startup crash = skills scan, not a vibe bug — the skills dir contains an unlinkable entry.
2. `<SYMLINK>` (not `<SYMLINKD>`) pointing at a directory is always broken on Windows.
3. Junctions (`mklink /J`) fix directory links without admin rights.
4. Dead links (missing target) get deleted, not recreated.
5. Verify with `vibe -p "say hello" --max-turns 1`.

## See Also

- `windows-symlink-permissions.md` — general symlink permission errors, Developer Mode, git config
- `windows-reserved-device-names.md` — related Windows filesystem quirks