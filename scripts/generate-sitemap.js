const fs = require("node:fs/promises");
const path = require("node:path");
const { loadEnv } = require("./lib/load-env");

async function main() {
  loadEnv();

  const apiBase = (process.env.PUBLIC_API_BASE_URL || "").replace(/\/$/, "");
  const publicBase = (process.env.PUBLIC_SITE_URL || "https://example.com").replace(/\/$/, "");

  if (!apiBase) {
    throw new Error("PUBLIC_API_BASE_URL belum di-set untuk generate sitemap.");
  }

  const response = await fetch(`${apiBase}/api/dramas`);
  if (!response.ok) {
    throw new Error(`Gagal mengambil data drama: ${response.status}`);
  }

  const payload = await response.json();
  const dramas = Array.isArray(payload.items) ? payload.items : [];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${publicBase}/</loc></url>
  <url><loc>${publicBase}/about-us</loc></url>
  <url><loc>${publicBase}/contact</loc></url>
  <url><loc>${publicBase}/disclaimer</loc></url>
  <url><loc>${publicBase}/privacy-policy</loc></url>
${dramas.map((drama) => `  <url><loc>${publicBase}/drama/${drama.slug}</loc></url>`).join("\n")}
</urlset>`;

  const destination = path.join(process.cwd(), "apps", "web", "public", "sitemap.xml");
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, xml, "utf8");

  console.log(`Sitemap generated at ${destination}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
