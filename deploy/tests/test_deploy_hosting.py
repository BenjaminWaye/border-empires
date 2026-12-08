"""deploy/bin/deploy and the hosting service (deploy/compose.yml profile "hosting").

The service runs only where host.conf sets HOSTING_ENABLED=1, and never in
production yet. Runs the real script against stub `docker` and `curl`.
"""
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "bin/deploy"
SHA = "d" * 40

FAKE_DOCKER = """#!/usr/bin/env bash
[ "$1" = compose ] && [ "$2" = ps ] && { echo cid; exit 0; }
[ "$1" = inspect ] && { echo 2020-01-01T00:00:00Z; exit 0; }
exit 0
"""

# Records every URL it is asked for; /health answers ok.
FAKE_CURL = """#!/usr/bin/env bash
for last; do :; done
echo "$last" >> "$CURL_LOG"
case "$last" in */health) echo '{"ok":true}'; exit 0 ;; esac
out=""
while [ $# -gt 0 ]; do [ "$1" = -o ] && { out="$2"; shift; }; shift; done
[ -n "$out" ] && : > "$out"
exit 0
"""


class DeployHostingTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        root = Path(self.directory.name)
        self.root = root
        self.app = root / "app"
        state = root / "state"
        bin_dir = root / "bin"
        for path in (self.app, bin_dir, state / "client/releases/one"):
            path.mkdir(parents=True)
        (state / "client/current").symlink_to("releases/one")
        for name, body in (("docker", FAKE_DOCKER), ("curl", FAKE_CURL)):
            (bin_dir / name).write_text(body)
            (bin_dir / name).chmod(0o755)
        self.curl_log = root / "curl.log"
        self.env = {
            **os.environ,
            "PATH": f"{bin_dir}:{os.environ['PATH']}",
            "APP_DIR": str(self.app),
            "STATE_DIR": str(state),
            "CURL_LOG": str(self.curl_log),
            "HEALTH_TIMEOUT_SECONDS": "1",
            "SETTLE_MIN_UPTIME_SECONDS": "0",
            "SETTLE_STREAK": "1",
        }

    def deploy(self, host_conf: str):
        conf = self.root / "host.conf"
        conf.write_text(host_conf + "BE_HOSTNAME=localhost\nGITHUB_REPO=example/game\nIMAGE_REPO=example/image\n")
        return subprocess.run(["bash", str(SCRIPT), SHA], env={**self.env, "HOST_CONF": str(conf)}, capture_output=True, text=True)

    def fetched(self):
        return self.curl_log.read_text() if self.curl_log.exists() else ""

    @unittest.skipIf(os.geteuid() == 0, "root reads any file")
    def test_unreadable_hosting_secrets_stop_the_deploy_before_it_starts(self):
        secrets = self.root / "hosting-secrets.env"
        secrets.write_text("STRIPE_SECRET_KEY=sk_test_x\n")
        secrets.chmod(0)
        self.env["HOSTING_SECRETS_FILE"] = str(secrets)
        result = self.deploy("BE_ENV=staging\nHOSTING_ENABLED=1\n")
        self.assertEqual(result.returncode, 1)
        self.assertIn("is not readable", result.stderr)
        self.assertEqual(self.fetched(), "")

    @unittest.skipIf(os.geteuid() == 0, "root reads any file")
    def test_unreadable_hosting_secrets_do_not_block_client_publishing(self):
        secrets = self.root / "hosting-secrets.env"
        secrets.write_text("STRIPE_SECRET_KEY=sk_test_x\n")
        secrets.chmod(0)
        self.env["HOSTING_SECRETS_FILE"] = str(secrets)
        (self.app / "publish-client").write_text("import sys\nprint(sys.argv[1])\n")
        conf = self.root / "host.conf"
        conf.write_text("BE_ENV=staging\nHOSTING_ENABLED=1\nBE_HOSTNAME=localhost\nGITHUB_REPO=example/game\nIMAGE_REPO=example/image\n")
        result = subprocess.run(["bash", str(SCRIPT), "client-rollback"], env={**self.env, "HOST_CONF": str(conf)}, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.strip(), "rollback")

    def test_off_by_default(self):
        result = self.deploy("BE_ENV=staging\n")
        self.assertEqual(result.returncode, 0, result.stderr)
        dotenv = (self.app / ".env").read_text()
        self.assertNotIn("COMPOSE_PROFILES", dotenv)
        self.assertNotIn("BE_HOSTING_UPSTREAM", dotenv)
        self.assertNotIn("hosting.env", self.fetched())

    def test_on_for_staging_with_the_flag(self):
        result = self.deploy("BE_ENV=staging\nHOSTING_ENABLED=1\n")
        self.assertEqual(result.returncode, 0, result.stderr)
        dotenv = (self.app / ".env").read_text()
        self.assertIn("COMPOSE_PROFILES=hosting\n", dotenv)
        self.assertIn("BE_HOSTING_UPSTREAM=hosting:3201\n", dotenv)
        self.assertIn(f"/{SHA}/deploy/env/staging-hosting.env", self.fetched())
        self.assertTrue((self.app / "env/staging-hosting.env").exists())

    def test_refused_in_production(self):
        result = self.deploy("BE_ENV=production\nHOSTING_ENABLED=1\n")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("not allowed in production", result.stderr)
        self.assertFalse((self.app / ".env").exists())
        self.assertEqual(self.fetched(), "")


class ComposeAndEnvTest(unittest.TestCase):
    def test_hosting_service_is_behind_a_profile_and_staging_has_its_env(self):
        compose = (ROOT / "compose.yml").read_text()
        self.assertIn('profiles: ["hosting"]', compose)
        self.assertTrue((ROOT / "env/staging-hosting.env").exists())
        self.assertFalse((ROOT / "env/production-hosting.env").exists())
        staging = (ROOT / "env/staging-hosting.env").read_text()
        self.assertIn("HOSTING_PAYMENT_PROVIDER=stripe-test", staging)
        # No secret values in the committed file.
        for name in ("STRIPE_SECRET_KEY=", "STRIPE_WEBHOOK_SECRET=", "HETZNER_API_TOKEN=", "HOSTING_TICKET_PRIVATE_KEY=", "HOSTING_SECTOR_ADMIN_SECRET="):
            self.assertNotIn(f"\n{name}", staging)


if __name__ == "__main__":
    unittest.main()
