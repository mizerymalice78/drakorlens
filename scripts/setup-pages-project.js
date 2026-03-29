const { loadEnv, requireEnv } = require("./lib/load-env");
const { runWrangler } = require("./lib/run-wrangler");

function main() {
  loadEnv();
  requireEnv(["CLOUDFLARE_PAGES_PROJECT_NAME"]);

  const productionBranch = process.env.CLOUDFLARE_PAGES_PRODUCTION_BRANCH || "main";

  runWrangler([
    "pages",
    "project",
    "create",
    process.env.CLOUDFLARE_PAGES_PROJECT_NAME,
    "--production-branch",
    productionBranch
  ]);
}

main();
