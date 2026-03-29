const { loadEnv, requireEnv } = require("./lib/load-env");
const { runWrangler } = require("./lib/run-wrangler");
const { writeWorkerConfig } = require("./lib/worker-config");

async function main() {
  loadEnv();
  requireEnv(["CLOUDFLARE_KV_NAMESPACE_ID"]);

  const configPath = await writeWorkerConfig();
  runWrangler(["dev", "--config", configPath, "--port", "8787"]);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
