const fs = require("node:fs/promises");
const path = require("node:path");
const { loadEnv } = require("./lib/load-env");
const { renderRuntimeConfigScript } = require("./lib/app-config");
const { generateSitemap } = require("./generate-sitemap");

const sourceDir = path.join(process.cwd(), "apps", "web");
const distDir = path.join(sourceDir, "dist");
const publicDir = path.join(sourceDir, "public");

async function copyEntry(sourcePath, targetPath) {
  const stat = await fs.stat(sourcePath);

  if (stat.isDirectory()) {
    await fs.mkdir(targetPath, { recursive: true });
    const children = await fs.readdir(sourcePath);

    for (const child of children) {
      await copyEntry(path.join(sourcePath, child), path.join(targetPath, child));
    }

    return;
  }

  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.copyFile(sourcePath, targetPath);
}

async function copySourceTree() {
  const entries = await fs.readdir(sourceDir, { withFileTypes: true });

  for (const entry of entries) {
    if (entry.name === "dist" || entry.name === "public") {
      continue;
    }

    await copyEntry(path.join(sourceDir, entry.name), path.join(distDir, entry.name));
  }

  const publicEntries = await fs.readdir(publicDir, { withFileTypes: true }).catch(() => []);

  for (const entry of publicEntries) {
    await copyEntry(path.join(publicDir, entry.name), path.join(distDir, entry.name));
  }
}

async function writeRobotsFile() {
  const siteUrl = (process.env.PUBLIC_SITE_URL || "https://example.com").replace(/\/$/, "");
  const robots = `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`;
  await fs.writeFile(path.join(distDir, "robots.txt"), robots, "utf8");
}

async function main() {
  loadEnv();

  await fs.rm(distDir, { recursive: true, force: true });
  await fs.mkdir(distDir, { recursive: true });

  await copySourceTree();
  await writeRobotsFile();
  await generateSitemap({ destination: path.join(distDir, "sitemap.xml") });
  await fs.writeFile(path.join(distDir, "config.js"), renderRuntimeConfigScript(process.env), "utf8");

  console.log(`Static build generated at ${distDir}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
