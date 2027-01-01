# Strata: Qwen4-35B-A3B tuning (and the loop that was not the model)

Everything needed to set up **Qwen4-35B-A3B Compact** in [Strata](https://github.com/Niko1221/Strata)
on a 20 GB AMD card, and to replay it on a fresh install.

Applies to Strata **0.1.100** (Control 0.1.100, q4_lite engine 0.1.100, backend `hip`).
Tested on RX 7900 XT / gfx1100 / 20 GB / 31.9 GB RAM / Windows.

The single most important thing here: **the engine is stock. All tuning is one run-config JSON
plus the client's sampling block.** Nothing is compiled, patched, or hand-edited in the engine.

---

## The tuning, in one block

```json
"host":        "0.0.0.0"
"api_key_env": "LLAMA_API_KEY"
"sampling":    { "temperature": 0.6, "top_p": 0.95, "top_k": 20 }
"max_tokens":  4096
"args":        [ ..., "--max-context", "150000" ]
```

Apply it with `bin/strata-qwen4-tuning.py` (in this repo, see below). It is idempotent and finds
the config itself on Windows, Linux and macOS.

---

## Why no penalties (the loop)

Symptom: up to 256 tok/s, zero progress, never terminates. Turning thinking **off** did not help,
which is the clue. Thinking was never the cause.

The client was sending:

```json
"presence_penalty": 1.2,
"repetition_penalty": 1.1
```

On Qwen4 those do not gently discourage repetition. They push the model off the tokens it needs
(`def`, `return`, identifiers), so it **restarts itself mid-code**:

```
Actually let me just write proper final:
sorted(sorted?)]  -- keep it clean
Hmm — I should output clean code only. Let's finalize properly
```

Each restart is highly predictable, so the MTP drafter accepts ~95% of tokens. That reads as
speed. It is not speed. It is a loop.

Same task, three configs:

| sampling | merge_intervals result | tok/s |
|---|---|---|
| client's (penalties 1.2 / 1.1) | **code did not execute**, meta-commentary | 120 |
| model card (temp 1.0, p 0.95, k 20) | correct, no input mutation | 142 |
| **temp 0.6 + card, no penalties** | **correct, no input mutation** | **159–171** |

The model's own thinking card is `{"temperature": 1.0, "top_p": 0.95, "top_k": 20}`. It has **no
penalties at all**. It relies on temperature and entropy. Strata's `instruct` card does carry
`presence_penalty: 1.5`, but that is the non-thinking chat path.

**How to recognise a loop in the logs:** real text sits at 55–75% draft acceptance. A loop sits at
95%+, because predictable text is trivially easy to draft. *Fast + high acceptance + no progress
= loop.*

---

## Fresh install

### 1. Install and update

```powershell
irm -TimeoutSec 120 https://github.com/Niko1221/Strata/releases/latest/download/install.ps1 | iex
```

New terminal, then:

```sh
strata update
strata components engines        # q4_lite should read 0.1.100 "in use, newest"
```

### 2. Install the model (one time, ~46 GB)

```sh
strata install -- --family qwen4-35b-a3b --model Compact \
  --context 100000 --vision cpu --yes --no-start
```

- `--vision cpu` keeps the mmproj (0.9 GB) off the GPU. On a 20 GB card that is correct.
- Setup may pick the **PLE Q8_0** table (21.8 GB) when the machine has the RAM. Add `--ple q4`
  for the 11.5 GB table if you want less disk I/O.
- First run expands `Qwen4-35B-A3B-Compact.strata` (11.5 GB) into `main/compact/`
  (`Compact.gguf` + `pack/`) and writes `profile.bin`.

If `strata models list` later reports `missing_or_invalid`, that is the **run config**, not the
weights: `strata scan <model dir>` will say "ready to start". Re-run this step. It rewrites the
config and regenerates `profile.bin`.

### 3. Apply the tuning

```sh
python bin/strata-qwen4-tuning.py --verify     # see what it would do
python bin/strata-qwen4-tuning.py --dry-run    # same, explicit
python bin/strata-qwen4-tuning.py              # apply
```

The script sets exactly five things, prints each change, backs the file up to
`*.pre-tuning.bak`, and finds the config itself:

| platform | install folder it looks in |
|---|---|
| Windows | `%LOCALAPPDATA%\Strata\install` |
| Linux | `$XDG_DATA_HOME/strata/install`, else `~/.local/share/strata/install` |
| macOS | `~/Library/Application Support/strata/install` |
| any | `$STRATA_INSTALL_DIR`, `~/Documents/Strata/install` |

`--config PATH` overrides. `--context 200000` raises the ceiling.

### 4. API key from the environment, never a file

```powershell
setx LLAMA_API_KEY "<your key>"
```

New terminal afterwards. Strata fails closed: if `LLAMA_API_KEY` is unset or empty the server
**refuses to start** rather than running unauthenticated. Never put `api_key` in a run config or
a launch profile. That is what leaks. The script removes a literal `api_key` if it finds one and
warns you.

### 5. Firewall (LAN only)

The installer creates `Strata 8080` (inbound TCP, Domain+Private). If it is missing:

```powershell
New-NetFirewallRule -DisplayName "Strata 8080" -Direction Inbound -Protocol TCP `
  -LocalPort 8080 -Action Allow -Profile Domain,Private
```

### 6. Start and verify

Double-click `%LOCALAPPDATA%\Strata\install\run-qwen4-35b-a3b-compact.bat`
(elsewhere: `strata serve --profile <the config>`).

```sh
python bin/strata-qwen4-tuning.py --check-live          # default http://127.0.0.1:8080
```

Expect:

```
model  qwen4-35b-a3b-compact  status=loaded
limit  context=150000 output=4096
OK
```

`limit.context` = 150000 and `limit.output` = 4096 is the proof the tuning loaded. The engine's
own accounting lands in `%LOCALAPPDATA%\Strata\install\strata-qwen4-35b-a3b-compact.log`:

```
strata start: ... vram_free_mib=4524 slots=10240/10240/10240 reserve_mib=2560(auto)
              kv=int8/150000/vram experts_ram_gib=8.00 experts_ssd_gib=0.00
```

---

## Client settings

Your client must not send penalties. Remove the keys rather than setting them to 0, so the server
config applies:

```json
"samplingParams": {
  "temperature": 0.6,
  "top_p": 0.95,
  "top_k": 20,
  "min_p": 0.0,
  "max_tokens": 4096
}
```

A request's own sampling **always wins** over the run config. The server only fills gaps. So a
client that sends `temperature: 0` or `presence_penalty: 1.2` overrides the tuning entirely.

Gotchas that bite:

- `top_k` must be a JSON **integer**. `20.0` is a **400**. `20` is fine. Valid range 1..64.
- `temperature` must be a number, not the string `"0.6"`.
- `temperature: 0` means greedy. That is the highest-loop-risk setting there is.

---

## Numbers

| metric | value |
|---|---|
| Prefill @ 70.6K context | 2014 tok/s |
| Decode @ short context | 145–171 tok/s |
| Decode @ 58K, long task | ~53 tok/s |
| VRAM free with everything loaded | 4524 MiB of 20464 MiB |
| KV cost | 38.4 MiB per 1,000 tokens (int8) |

Context headroom on 20 GB:

| context | KV in VRAM | VRAM free |
|---|---|---|
| 100K | 3.81 GiB | 6443 MiB |
| **150K** (current) | **5.72 GiB** | **4524 MiB** |
| 200K (practical max) | 7.81 GiB | ~2600 MiB |
| 220K+ | none | below the 2560 MiB reserve |

Past 200K, `--kv-resident 32768` caps VRAM-resident KV and spills the rest to pinned RAM. That
works here because Qwen4 has a sparse lightning indexer, so cold pages are not read every step.
Untested above ~300K.

Benchmark honestly: the 2014 tok/s prefill figure is a fresh 70,626-token read against an old
engine's 1120–1321 tok/s on the same shape of work. Compare context lengths, or the comparison is
worthless.

---

## Do not

1. **No `presence_penalty` / `repetition_penalty` on Qwen4.** It self-corrects in a loop.
2. **`--delta-dry-run` is not a dry run.** It re-prepares the model and rewrites the config.
3. **No literal `api_key` in a config or a launch profile.** Use `api_key_env`.
4. **Do not test looping with a prompt that demands repetition.** That measures compliance, not
   looping, and it produces confident, wrong conclusions.
5. **`host` comes from the run config.** The run script passes no `--host`.
6. Strata's `cfg_paths.py` auto-repairs stale **component** paths after an update, but not a
   missing model `profile.bin`. That one needs the setup step re-run.
