#!/usr/bin/env python3
"""Apply the tuned Qwen4-35B-A3B settings to a Strata run config. Idempotent.

    python strata-qwen4-tuning.py --verify          # read-only: is it tuned?
    python strata-qwen4-tuning.py --dry-run         # show the diff, change nothing
    python strata-qwen4-tuning.py                   # apply
    python strata-qwen4-tuning.py --check-live      # also ask the running server

Sets exactly these five things and nothing else:

    host         0.0.0.0
    api_key_env  LLAMA_API_KEY        (never a literal key in a file)
    sampling     temperature 0.6 / top_p 0.95 / top_k 20   -- NO penalties
    max_tokens   4096
    --max-context 150000              in both `args` and `args_written`

WHY NO PENALTIES: on Qwen4 a presence_penalty plus repetition_penalty pair makes the model
restart itself mid-code ("Actually let me just write proper final:") and it looks fast while
making no progress. The model's own thinking card carries no penalties at all; it relies on
temperature and entropy. Do not add them back.

Runs on Python 3.9+ anywhere. Finds the config itself on Windows, Linux and macOS, or take
--config explicitly.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
import urllib.error
import urllib.request
from pathlib import Path

CONFIG_NAME = "strata-qwen4-35b-a3b-compact.json"

TARGET_HOST = "0.0.0.0"
TARGET_KEY_ENV = "LLAMA_API_KEY"
TARGET_SAMPLING = {"temperature": 0.6, "top_p": 0.95, "top_k": 20}
TARGET_MAX_TOKENS = 4096
DEFAULT_CONTEXT = 150000

# Fields we must never print: a run config can carry a literal key on a misconfigured install.
SECRET_KEYS = ("api_key", "api_keys", "telemetry_read_key")


# --------------------------------------------------------------------------- finding the config

def candidate_install_dirs() -> "list[tuple[Path, str]]":
    """Places Strata's install folder can live, best first.

    Mirrors Strata's own discovery order (strata_control/discovery.py):
    explicit STRATA_INSTALL_DIR, then the app's install folder per platform.
    """
    out: "list[tuple[Path, str]]" = []
    explicit = os.environ.get("STRATA_INSTALL_DIR")
    if explicit:
        out.append((Path(explicit), "STRATA_INSTALL_DIR"))

    home = Path.home()
    if os.name == "nt":
        local = os.environ.get("LOCALAPPDATA")
        if local:
            out.append((Path(local) / "Strata" / "install", "%LOCALAPPDATA%"))
    xdg = os.environ.get("XDG_DATA_HOME")
    if xdg:
        out.append((Path(xdg) / "strata" / "install", "$XDG_DATA_HOME"))
    out.append((home / ".local" / "share" / "strata" / "install", "~/.local/share"))
    if sys.platform == "darwin":
        out.append((home / "Library" / "Application Support" / "strata" / "install", "~/Library"))
    docs = os.environ.get("STRATA_DOCUMENTS_DIR")
    if docs:
        out.append((Path(docs) / "Strata" / "install", "$STRATA_DOCUMENTS_DIR"))
    out.append((home / "Documents" / "Strata" / "install", "~/Documents"))
    return out


def find_config(explicit: "str | None") -> "tuple[Path | None, list[str]]":
    """The run config, plus a list of where we looked (for a useful error)."""
    if explicit:
        p = Path(explicit).expanduser()
        return (p if p.is_file() else None), [str(p)]
    looked: "list[str]" = []
    dirs = candidate_install_dirs()
    # Strata semantics: STRATA_INSTALL_DIR is explicit, so it is the only place looked at.
    # Falling through would tune a config the caller did not mean.
    if os.environ.get("STRATA_INSTALL_DIR"):
        dirs = [(Path(os.environ["STRATA_INSTALL_DIR"]), "STRATA_INSTALL_DIR")]
    for folder, source in dirs:
        p = folder / CONFIG_NAME
        looked.append(f"{p}  ({source})")
        if p.is_file():
            return p, looked
    return None, looked


# --------------------------------------------------------------------------- the edit

def set_context(argv: list, ctx: int) -> "str | None":
    """Set --max-context in an argv list. Returns a note if it changed, else None."""
    if not isinstance(argv, list):
        return None
    if "--max-context" in argv:
        i = argv.index("--max-context")
        if i + 1 < len(argv):
            if argv[i + 1] == str(ctx):
                return None
            old = argv[i + 1]
            argv[i + 1] = str(ctx)
            return f"--max-context {old} -> {ctx}"
        argv.append(str(ctx))
        return f"--max-context (added) {ctx}"
    argv += ["--max-context", str(ctx)]
    return f"--max-context (added) {ctx}"


def plan_changes(cfg: dict, ctx: int) -> "list[str]":
    """What would change. Does not mutate cfg."""
    notes: "list[str]" = []
    if "api_key" in cfg:
        notes.append("remove literal api_key (auth must come from the environment)")
    if cfg.get("api_key_env") != TARGET_KEY_ENV:
        notes.append(f"api_key_env = {TARGET_KEY_ENV!r} (was {cfg.get('api_key_env')!r})")
    if cfg.get("host") != TARGET_HOST:
        notes.append(f"host = {TARGET_HOST!r} (was {cfg.get('host')!r})")
    if cfg.get("sampling") != TARGET_SAMPLING:
        notes.append(f"sampling -> {json.dumps(TARGET_SAMPLING)} (was {json.dumps(cfg.get('sampling'))})")
    if cfg.get("max_tokens") != TARGET_MAX_TOKENS:
        notes.append(f"max_tokens = {TARGET_MAX_TOKENS} (was {cfg.get('max_tokens')!r})")
    for key in ("args", "args_written"):
        argv = cfg.get(key)
        if isinstance(argv, list):
            if "--max-context" not in argv:
                notes.append(f"{key}: --max-context {ctx}")
            else:
                i = argv.index("--max-context")
                have = argv[i + 1] if i + 1 < len(argv) else None
                if have != str(ctx):
                    notes.append(f"{key}: --max-context {have} -> {ctx}")
    return notes


def apply(cfg: dict, ctx: int) -> "list[str]":
    notes = plan_changes(cfg, ctx)
    cfg.pop("api_key", None)
    cfg["api_key_env"] = TARGET_KEY_ENV
    cfg["host"] = TARGET_HOST
    cfg["sampling"] = dict(TARGET_SAMPLING)
    cfg["max_tokens"] = TARGET_MAX_TOKENS
    for key in ("args", "args_written"):
        if isinstance(cfg.get(key), list):
            set_context(cfg[key], ctx)
    return notes


# --------------------------------------------------------------------------- live check

def check_live(base_url: str) -> int:
    """Ask the running server what it actually loaded. Returns an exit code."""
    key = os.environ.get(TARGET_KEY_ENV, "")
    if not key:
        print(f"  {TARGET_KEY_ENV} is not set; cannot call the server")
        return 1
    req = urllib.request.Request(
        base_url.rstrip("/") + "/v1/models",
        headers={"Authorization": "Bearer " + key},
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read())
    except urllib.error.HTTPError as e:
        print(f"  HTTP {e.code} from {base_url} (is the key right? the server is up)")
        return 1
    except Exception as e:  # noqa: BLE001 - a dead server is a finding, not a crash
        print(f"  cannot reach {base_url}: {e}")
        return 1

    try:
        model = data["data"][0]
        limit = model.get("limit", {})
    except (KeyError, IndexError, TypeError):
        print(f"  unexpected /v1/models reply: {str(data)[:200]}")
        return 1

    ctx = limit.get("context")
    out = limit.get("output")
    status = (model.get("status") or {}).get("value")
    ok = ctx == DEFAULT_CONTEXT and out == TARGET_MAX_TOKENS
    print(f"  model  {model.get('id')}  status={status}")
    print(f"  limit  context={ctx} output={out}")
    print("  OK" if ok else f"  MISMATCH: expected context={DEFAULT_CONTEXT} output={TARGET_MAX_TOKENS}")
    return 0 if ok else 1


# --------------------------------------------------------------------------- main

def main() -> int:
    ap = argparse.ArgumentParser(description="Tune a Strata Qwen4-35B-A3B run config.")
    ap.add_argument("--config", help=f"path to {CONFIG_NAME} (default: find it)")
    ap.add_argument("--context", type=int, default=DEFAULT_CONTEXT,
                    help=f"max context (default {DEFAULT_CONTEXT})")
    ap.add_argument("--dry-run", action="store_true", help="show changes, write nothing")
    ap.add_argument("--verify", action="store_true", help="read-only: report whether it is tuned")
    ap.add_argument("--check-live", nargs="?", const="http://127.0.0.1:8080",
                    metavar="URL", help="also ask the running server (default http://127.0.0.1:8080)")
    a = ap.parse_args()

    if a.check_live:
        return check_live(a.check_live)

    path, looked = find_config(a.config)
    if path is None:
        print(f"Could not find {CONFIG_NAME}.", file=sys.stderr)
        print("\nLooked in:", file=sys.stderr)
        for line in looked:
            print("  " + line, file=sys.stderr)
        print("\nPass --config PATH, or run the Strata setup once first:", file=sys.stderr)
        print("  strata install -- --family qwen4-35b-a3b --model Compact \\", file=sys.stderr)
        print("    --context 100000 --vision cpu --yes --no-start", file=sys.stderr)
        return 2

    try:
        cfg = json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError) as e:
        print(f"Cannot read {path}: {e}", file=sys.stderr)
        return 2
    if not isinstance(cfg, dict):
        print(f"{path} is not a JSON object", file=sys.stderr)
        return 2

    notes = plan_changes(cfg, a.context)

    if a.verify:
        print(f"config: {path}")
        if notes:
            print("NOT tuned; would change:")
            for n in notes:
                print("  -", n)
            return 1
        print("tuned. settings:")
        print(f"  host        {cfg.get('host')}")
        print(f"  api_key_env {cfg.get('api_key_env')}")
        print(f"  sampling    {json.dumps(cfg.get('sampling'))}")
        print(f"  max_tokens  {cfg.get('max_tokens')}")
        for key in ("args", "args_written"):
            argv = cfg.get(key) or []
            if "--max-context" in argv:
                i = argv.index("--max-context")
                print(f"  {key:<13} --max-context {argv[i + 1] if i + 1 < len(argv) else '?'}")
        leaks = [k for k in SECRET_KEYS if cfg.get(k)]
        if leaks:
            print(f"\nWARNING: literal key material present under {leaks}; switch to api_key_env")
            return 1
        return 0

    if not notes:
        print(f"Already tuned, nothing to change.  ({path})")
        return 0

    print(f"config: {path}")
    print("Changes:")
    for n in notes:
        print("  +", n)

    if a.dry_run:
        print("\n--dry-run: nothing written")
        return 0

    apply(cfg, a.context)  # mutate now that we know we are writing
    backup = path.with_name(path.name + ".pre-tuning.bak")
    try:
        shutil.copy2(path, backup)
        path.write_text(json.dumps(cfg, indent=1), encoding="utf-8")
    except OSError as e:
        print(f"Could not write {path}: {e}", file=sys.stderr)
        return 2

    print(f"\nWrote {path}")
    print(f"Backup: {backup}")
    print("\nRestart the server for this to take effect:")
    print("  Windows  double-click %LOCALAPPDATA%\\Strata\\install\\run-qwen4-35b-a3b-compact.bat")
    print("  elsewhere  strata serve --profile <this config>")
    print("\nThen confirm:  python strata-qwen4-tuning.py --check-live")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
