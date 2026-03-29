const fs = require("node:fs/promises");
const path = require("node:path");
const { requireEnv } = require("./load-env");

const GENERATED_WRANGLER_PATH = path.join(process.cwd(), ".wrangler", "generated.toml");

function escapeTomlString(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function buildWorkerConfig(env = process.env) {
  requireEnv(["CLOUDFLARE_KV_NAMESPACE_ID"]);

  const workerName = env.CLOUDFLARE_WORKER_NAME || "drakor-workers";
  const compatibilityDate = env.CLOUDFLARE_COMPATIBILITY_DATE || "2024-01-01";
  const publicSiteUrl = env.PUBLIC_SITE_URL || "https://example.com";
  const affiliateBaseUrl = env.AFFILIATE_BASE_URL || "https://dramaday.me";
  const affiliateRef = env.AFFILIATE_REF || "drakorindex";
  const workerEntry = path.join(process.cwd(), "workers", "index.js").replace(/\\/g, "/");

  return `name = "${escapeTomlString(workerName)}"
main = "${escapeTomlString(workerEntry)}"
compatibility_date = "${escapeTomlString(compatibilityDate)}"

[[kv_namespaces]]
binding = "DB"
id = "${escapeTomlString(env.CLOUDFLARE_KV_NAMESPACE_ID)}"

[vars]
PUBLIC_SITE_URL = "${escapeTomlString(publicSiteUrl)}"
AFFILIATE_BASE_URL = "${escapeTomlString(affiliateBaseUrl)}"
AFFILIATE_REF = "${escapeTomlString(affiliateRef)}"

[triggers]
crons = ["*/30 * * * *", "0 3 * * *"]
`;
}

async function writeWorkerConfig(env = process.env, targetPath = GENERATED_WRANGLER_PATH) {
  const config = buildWorkerConfig(env);
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, config, "utf8");
  return targetPath;
}

module.exports = {
  GENERATED_WRANGLER_PATH,
  writeWorkerConfig
};
