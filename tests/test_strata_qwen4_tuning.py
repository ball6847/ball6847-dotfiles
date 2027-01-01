import contextlib
import importlib.util
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parent.parent
SCRIPT = REPO / "bin" / "strata-qwen4-tuning.py"


def load_script():
    spec = importlib.util.spec_from_file_location("strata_qwen4_tuning", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


tuning = load_script()

FRESH = {
    "arch": "qwen4exp_q4_lite",
    "backend": "hip",
    "model_name": "qwen4-35b-a3b-compact",
    "args": ["--pack", "/models/pack", "--max-context", "100000"],
    "args_written": ["--pack", "/models/pack", "--max-context", "100000"],
}


def fresh():
    """A deep copy: apply() mutates the argv lists in place, so a shallow copy would leak between tests."""
    return json.loads(json.dumps(FRESH))


class PlanAndApplyTest(unittest.TestCase):
    def test_fresh_config_reports_every_change(self):
        notes = tuning.plan_changes(fresh(), 150000)
        joined = "\n".join(notes)
        for expected in ("api_key_env", "host", "sampling", "max_tokens", "args", "args_written"):
            self.assertIn(expected, joined)

    def test_plan_is_pure(self):
        cfg = fresh()
        before = json.dumps(cfg, sort_keys=True)
        tuning.plan_changes(cfg, 150000)
        self.assertEqual(before, json.dumps(cfg, sort_keys=True))

    def test_apply_sets_exactly_the_five_targets(self):
        cfg = fresh()
        tuning.apply(cfg, 150000)
        self.assertEqual(cfg["host"], "0.0.0.0")
        self.assertEqual(cfg["api_key_env"], "LLAMA_API_KEY")
        self.assertEqual(cfg["sampling"], {"temperature": 0.6, "top_p": 0.95, "top_k": 20})
        self.assertEqual(cfg["max_tokens"], 4096)
        for key in ("args", "args_written"):
            argv = cfg[key]
            self.assertEqual(argv[argv.index("--max-context") + 1], "150000")

    def test_apply_is_idempotent(self):
        cfg = fresh()
        tuning.apply(cfg, 150000)
        after_first = json.dumps(cfg, sort_keys=True)
        self.assertEqual(tuning.plan_changes(cfg, 150000), [])
        tuning.apply(cfg, 150000)
        self.assertEqual(after_first, json.dumps(cfg, sort_keys=True))

    def test_apply_removes_a_literal_key(self):
        cfg = fresh()
        cfg["api_key"] = "sk_live_not_allowed_in_a_file"
        tuning.apply(cfg, 150000)
        self.assertNotIn("api_key", cfg)
        self.assertEqual(cfg["api_key_env"], "LLAMA_API_KEY")

    def test_apply_adds_context_when_the_flag_is_absent(self):
        cfg = {"args": ["--pack", "/p"], "args_written": ["--pack", "/p"]}
        tuning.apply(cfg, 150000)
        for key in ("args", "args_written"):
            self.assertIn("--max-context", cfg[key])
            self.assertEqual(cfg[key][cfg[key].index("--max-context") + 1], "150000")

    def test_no_penalties_are_ever_written(self):
        cfg = fresh()
        tuning.apply(cfg, 150000)
        for forbidden in ("presence_penalty", "frequency_penalty", "repetition_penalty"):
            self.assertNotIn(forbidden, cfg["sampling"])

    def test_verify_never_prints_secret_values(self):
        cfg = fresh()
        tuning.apply(cfg, 150000)
        secrets = {"api_keys": "sk_live_apikeys", "telemetry_read_key": "tel_live"}
        cfg.update(secrets)
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            code = tuning.verify_config(cfg, Path("cfg.json"), 150000)
        self.assertEqual(code, 1)
        for value in secrets.values():
            self.assertNotIn(value, output.getvalue())


class DiscoveryTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def test_finds_config_via_strata_install_dir(self):
        install = self.root / "install"
        install.mkdir()
        target = install / tuning.CONFIG_NAME
        target.write_text("{}", encoding="utf-8")
        with mock.patch.dict(os.environ, {"STRATA_INSTALL_DIR": str(install)}, clear=False):
            found, _looked = tuning.find_config(None)
        self.assertEqual(found, target)

    def test_missing_config_returns_none_and_reports_where_it_looked(self):
        with mock.patch.dict(os.environ, {"STRATA_INSTALL_DIR": str(self.root / "nope")}, clear=False):
            found, looked = tuning.find_config(None)
        self.assertIsNone(found)
        self.assertTrue(looked)

    def test_explicit_path_is_respected(self):
        target = self.root / "my.json"
        target.write_text("{}", encoding="utf-8")
        found, _looked = tuning.find_config(str(target))
        self.assertEqual(found, target)

    def test_explicit_path_that_does_not_exist(self):
        found, _looked = tuning.find_config(str(self.root / "absent.json"))
        self.assertIsNone(found)


class FreshInstallSimulationTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.cfg = Path(self.tmp.name) / tuning.CONFIG_NAME
        self.cfg.write_text(json.dumps(fresh(), indent=1), encoding="utf-8")

    def run_cli(self, *args):
        env = dict(os.environ, PYTHONIOENCODING="utf-8")
        return subprocess.run(
            [sys.executable, str(SCRIPT), "--config", str(self.cfg), *args],
            capture_output=True, text=True, env=env, timeout=120,
        )

    def test_verify_fails_before_and_passes_after(self):
        self.assertEqual(self.run_cli("--verify").returncode, 1)
        self.assertEqual(self.run_cli().returncode, 0)
        self.assertEqual(self.run_cli("--verify").returncode, 0)

    def test_second_run_changes_nothing(self):
        self.run_cli()
        second = self.run_cli()
        self.assertEqual(second.returncode, 0)
        self.assertIn("nothing to change", second.stdout)

    def test_dry_run_writes_nothing(self):
        before = self.cfg.read_text(encoding="utf-8")
        result = self.run_cli("--dry-run")
        self.assertEqual(result.returncode, 0)
        self.assertEqual(before, self.cfg.read_text(encoding="utf-8"))

    def test_apply_leaves_a_backup(self):
        self.run_cli()
        self.assertTrue(Path(str(self.cfg) + ".pre-tuning.bak").is_file())

    def test_resulting_file_is_valid_json_with_the_targets(self):
        self.run_cli()
        cfg = json.loads(self.cfg.read_text(encoding="utf-8"))
        self.assertEqual(cfg["sampling"], {"temperature": 0.6, "top_p": 0.95, "top_k": 20})
        self.assertEqual(cfg["max_tokens"], 4096)
        self.assertNotIn("api_key", cfg)


if __name__ == "__main__":
    unittest.main()
