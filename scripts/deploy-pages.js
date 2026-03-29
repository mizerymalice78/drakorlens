const { loadEnv, requireEnv } = require("./lib/load-env");
const { runWrangler } = require("./lib/run-wrangler");

function main() {
  loadEnv();
  requireEnv(["CLOUDFLARE_PAGES_PROJECT_NAME"]);

  runWrangler([
    "pages",
    "deploy",
    "apps/web/dist",
    "--project-name",
    process.env.CLOUDFLARE_PAGES_PROJECT_NAME,
    "--commit-dirty",
    "true"
  ]);
}

main();
