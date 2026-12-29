#!/usr/bin/env python3
"""Probe which thinking levels an OpenAI-compatible model actually honors.

Measures reasoning tokens per level. The API key is read from an env var only.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import statistics
import sys
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from typing import Any

PROMPT = (
    "Find the smallest positive integer N such that N has exactly 24 divisors "
    "and N is divisible by 1000. Show no work, output only N."
)
STANDARD_LEVELS = ("minimal", "low", "medium", "high", "xhigh", "max")
CONTROL_VALUE = "not-a-real-level"
OFF_VALUE = "none"
GRADED_SPREAD = 2.0
BORDERLINE_SPREAD = 1.5


class TransportError(Exception):
    """The HTTP request never produced a response."""


# --- input boundary -------------------------------------------------------


@dataclass(frozen=True)
class Endpoint:
    url: str
    model: str
    api_key: str
    max_tokens: int
    timeout_s: float
    prompt: str


@dataclass(frozen=True)
class ProbeConfig:
    endpoint: Endpoint
    reps: int
    thinking_format: str


def resolve_api_key(env_name: str) -> str:
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", env_name):
        raise ValueError("--api-key-env must be an env var name, not a key")
    key = os.environ.get(env_name, "")
    if not key:
        raise ValueError(f"env var {env_name} is unset or empty")
    return key


def chat_completions_url(base_url: str) -> str:
    if base_url.endswith("/chat/completions"):
        return base_url
    return base_url.rstrip("/") + "/chat/completions"


def parse_args(argv: list[str]) -> ProbeConfig:
    parser = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    parser.add_argument("--model", required=True, help="model id as the provider expects it")
    parser.add_argument("--base-url", required=True, help="API root (https://host/v1) or full /chat/completions URL")
    parser.add_argument("--api-key-env", required=True, help="name of the env var holding the key")
    parser.add_argument("--reps", type=int, default=3, help="runs per level")
    parser.add_argument("--max-tokens", type=int, default=8000, help="max_tokens per request")
    parser.add_argument("--timeout", type=float, default=300.0, help="seconds per request")
    parser.add_argument(
        "--thinking-format",
        choices=sorted(THINKING_FORMATS),
        default="reasoning-effort",
        help="request shape the provider expects",
    )
    prompt_group = parser.add_mutually_exclusive_group()
    prompt_group.add_argument("--prompt", help="inline prompt to send instead of the built-in one")
    prompt_group.add_argument("--prompt-file", help="file holding the prompt ('-' reads stdin)")
    args = parser.parse_args(argv)

    try:
        api_key = resolve_api_key(args.api_key_env)
    except ValueError as exc:
        parser.error(str(exc))

    endpoint = Endpoint(
        url=chat_completions_url(args.base_url),
        model=args.model,
        api_key=api_key,
        max_tokens=args.max_tokens,
        timeout_s=args.timeout,
        prompt=resolve_prompt(args),
    )
    return ProbeConfig(endpoint=endpoint, reps=args.reps, thinking_format=args.thinking_format)


def resolve_prompt(args: argparse.Namespace) -> str:
    if args.prompt:
        return args.prompt
    if args.prompt_file:
        if args.prompt_file == "-":
            return sys.stdin.read()
        with open(args.prompt_file, encoding="utf-8") as handle:
            return handle.read()
    return PROMPT


# --- transport ------------------------------------------------------------


def post_chat(endpoint: Endpoint, extra_fields: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    """Send one chat request. Return (http status, parsed body)."""
    payload = {
        "model": endpoint.model,
        "stream": False,
        "max_tokens": endpoint.max_tokens,
        "messages": [{"role": "user", "content": endpoint.prompt}],
        **extra_fields,
    }
    request = urllib.request.Request(
        endpoint.url,
        data=json.dumps(payload).encode(),
        headers={
            "Authorization": f"Bearer {endpoint.api_key}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=endpoint.timeout_s) as response:
            return response.status, json.loads(response.read())
    except urllib.error.HTTPError as exc:
        return exc.code, _decode_body(exc.read())
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise TransportError(str(exc)) from exc


def _decode_body(raw: bytes) -> dict[str, Any]:
    text = raw.decode("utf-8", "replace")
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError:
        return {"message": text}
    return parsed if isinstance(parsed, dict) else {"message": text}


# --- response parsing -----------------------------------------------------


def reasoning_tokens(body: dict[str, Any]) -> int | None:
    """Reasoning token count from a chat completion, or None when absent."""
    usage = body.get("usage") or {}
    details = usage.get("completion_tokens_details") or {}
    for candidate in (details.get("reasoning_tokens"), usage.get("reasoning_tokens")):
        if isinstance(candidate, int):
            return candidate
    return _reasoning_text_length(body)


def _reasoning_text_length(body: dict[str, Any]) -> int | None:
    choices = body.get("choices") or []
    if not choices:
        return None
    message = choices[0].get("message") or {}
    text = message.get("reasoning_content") or message.get("reasoning") or ""
    return len(text) if text else None


def provider_error(body: dict[str, Any]) -> str:
    error = body.get("error")
    if isinstance(error, dict):
        return str(error.get("message", "")).replace("\n", " ")
    return str(body.get("message", "")).replace("\n", " ")


def advertised_levels(error_text: str) -> list[str]:
    """Effort values a validation error lists, e.g. expected one of `low`, `high`."""
    found = re.findall(r"`([a-z_]+)`", error_text)
    return sorted(set(found) - {CONTROL_VALUE, OFF_VALUE})


# --- probing -------------------------------------------------------------


@dataclass
class LevelResult:
    label: str
    samples: list[int] = field(default_factory=list)
    status: str = "ok"
    error: str = ""

    @property
    def median(self) -> float | None:
        values = [s for s in self.samples if s is not None]
        return statistics.median(values) if values else None

    @property
    def thinks(self) -> bool:
        return (self.median or 0) > 0


THINKING_FORMATS = {
    "reasoning-effort": {
        "off": {"reasoning_effort": OFF_VALUE},
        "effort": lambda value: {"reasoning_effort": value},
    },
    "deepseek": {
        "off": {"thinking": {"type": "disabled"}},
        "effort": lambda value: {"thinking": {"type": "enabled"}, "reasoning_effort": value},
    },
}


def level_fields(label: str, thinking_format: str) -> dict[str, Any]:
    fields = THINKING_FORMATS[thinking_format]
    if label == "off-omitted":
        return {}
    if label == "off-none":
        return fields["off"]
    if label == "control-garbage":
        return fields["effort"](CONTROL_VALUE)
    return fields["effort"](label)


def probe_level(config: ProbeConfig, label: str) -> LevelResult:
    extra = level_fields(label, config.thinking_format)
    samples: list[int] = []
    for _ in range(config.reps):
        try:
            status, body = post_chat(config.endpoint, extra)
        except TransportError as exc:
            return LevelResult(label, samples=samples, status="curl-failed", error=str(exc))
        if status != 200:
            return LevelResult(label, samples=samples, status=f"http-{status}", error=provider_error(body))
        tokens = reasoning_tokens(body)
        if tokens is not None:
            samples.append(tokens)
    return LevelResult(label, samples=samples)


def probe_all(config: ProbeConfig) -> list[LevelResult]:
    control = probe_level(config, "control-garbage")
    levels = list(STANDARD_LEVELS)
    for name in advertised_levels(control.error):
        if name not in levels:
            levels.append(name)
    results = [control if label == "control-garbage" else probe_level(config, label)
               for label in ["off-omitted", "off-none", *levels, "control-garbage"]]
    return results


# --- verdict --------------------------------------------------------------


def median_spread(results: list[LevelResult], labels: list[str]) -> tuple[float, float, float] | None:
    """Lowest median, highest median, and their ratio over levels that think."""
    medians = [r.median for r in results if r.label in labels and r.status == "ok" and r.thinks]
    values = [m for m in medians if m is not None]
    if not values:
        return None
    lowest, highest = min(values), max(values)
    return lowest, highest, (highest / lowest if lowest > 0 else 0.0)


def judge(results: list[LevelResult]) -> list[str]:
    """Plain-English verdict lines for the probe results."""
    lines: list[str] = []
    control = _result(results, "control-garbage")
    baseline = _result(results, "off-omitted")
    discovered = [r.label for r in results if r.label not in {"off-omitted", "off-none", "control-garbage"}]

    if control.status != "ok":
        lines.append(f"provider validates reasoning_effort ({control.status}) - a level that errors is not supported.")
    elif control.thinks:
        lines.append(
            f"verdict: provider thinks even with a garbage reasoning_effort ({_fmt(control.median)} tokens) - "
            "it ignores the field, so levels cannot be steered."
        )
        return lines

    if not baseline.samples:
        lines.append("verdict: could not read reasoning tokens for the baseline request - check the note above.")
    elif baseline.thinks:
        lines.append(f'note: omitting the field still thinks ({_fmt(baseline.median)} tokens) - off needs an explicit value such as "{OFF_VALUE}".')

    lines.extend(_depth_verdict(results, discovered))
    return lines


def _depth_verdict(results: list[LevelResult], labels: list[str]) -> list[str]:
    spread = median_spread(results, labels)
    if spread is None:
        return ["verdict: no level produced reasoning tokens - the model does not think on this endpoint."]
    lowest, highest, ratio = spread
    thinkers = [r.label for r in results if r.label in labels and r.status == "ok" and r.thinks]
    silent = [r.label for r in results if r.label in labels and r.status == "ok" and not r.thinks]

    if ratio < GRADED_SPREAD:
        lines = [
            f"verdict: ON/OFF switch only - {' '.join(thinkers)} all think "
            f"({_fmt(lowest)}..{_fmt(highest)} tokens, spread {ratio:.2f}x = noise).",
            "         these are not distinct depths; hide the extras in thinkingLevelMap so /thinking stops pretending.",
        ]
        if ratio >= BORDERLINE_SPREAD:
            lines.append("         spread is borderline: rerun with --reps 5 before trusting it.")
    else:
        lines = [
            f"verdict: graded levels - {' '.join(thinkers)} tokens spread {ratio:.2f}x "
            f"(lowest {_fmt(lowest)}, highest {_fmt(highest)}).",
            "         keep the levels you want in thinkingLevelMap with the provider effort string.",
        ]
    if silent:
        lines.append(f"         accepted but never thought (treat as off): {' '.join(silent)}")
    return lines


def _result(results: list[LevelResult], label: str) -> LevelResult:
    for result in results:
        if result.label == label:
            return result
    return LevelResult(label)


# --- presentation ---------------------------------------------------------


def _fmt(value: float | None) -> str:
    if value is None:
        return "n/a"
    return str(int(value)) if value == int(value) else f"{value:g}"


def print_report(config: ProbeConfig, results: list[LevelResult]) -> None:
    endpoint = config.endpoint
    print(f"model: {endpoint.model}")
    print(f"url:   {endpoint.url}")
    print(f"reps:  {config.reps}")
    print(f"shape: {config.thinking_format}\n")
    print(f"{'LEVEL':<16} {'MEDIAN':<10} {'SAMPLES':<18} NOTE")
    for result in results:
        samples = " ".join(str(s) for s in result.samples) or "none"
        note = "" if result.status == "ok" else f"{result.status} {result.error[:90]}"
        print(f"{result.label:<16} {_fmt(result.median):<10} {samples:<18} {note}")
    print()
    for line in judge(results):
        print(line)


# --- entry point ----------------------------------------------------------


def main(argv: list[str] | None = None) -> int:
    config = parse_args(sys.argv[1:] if argv is None else argv)
    results = probe_all(config)
    print_report(config, results)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
