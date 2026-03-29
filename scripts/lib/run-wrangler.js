const { spawnSync } = require("node:child_process");

function runWrangler(args, options = {}) {
  const env = { ...process.env, ...(options.env || {}) };
  const cwd = options.cwd || process.cwd();
  const isWindows = process.platform === "win32";
  const command = isWindows ? "cmd.exe" : "npx";
  const commandArgs = isWindows
    ? ["/d", "/s", "/c", `npx wrangler ${args.map(quoteWindowsArg).join(" ")}`]
    : ["wrangler", ...args];

  const result = spawnSync(command, commandArgs, {
    stdio: "inherit",
    env,
    cwd
  });

  if (result.error) {
    throw result.error;
  }

  if (typeof result.status === "number" && result.status !== 0) {
    process.exit(result.status);
  }
}

function quoteWindowsArg(value) {
  const stringValue = String(value);
  if (!/[\s"]/u.test(stringValue)) {
    return stringValue;
  }

  return `"${stringValue.replace(/"/g, '\\"')}"`;
}

module.exports = {
  runWrangler
};
