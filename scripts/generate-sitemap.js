const fs = require("node:fs/promises");
const path = require("node:path");
const { loadEnv } = require("./lib/load-env");

async function fetchAllDramas(apiBase) {
  const items = [];
  let page = 1;
  let totalPages = 1;

  do {
    const response = await fetch(
      `${apiBase}/api/dramas?page=${page}&limit=50&summary=1`
    );
    if (!response.ok) {
      throw new Error(`Gagal mengambil data drama: ${response.status}`);
    }

    const payload = await response.json();
    const pageItems = Array.isArray(payload.items) ? payload.items : [];
    items.push(...pageItems);
    totalPages = Number(payload.totalPages) || 1;
    page += 1;
  } while (page <= totalPages);

  return items;
}

function buildSitemapXml(publicBase, dramas) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${publicBase}/</loc></url>
  <url><loc>${publicBase}/about-us</loc></url>
  <url><loc>${publicBase}/contact</loc></url>
  <url><loc>${publicBase}/disclaimer</loc></url>
  <url><loc>${publicBase}/privacy-policy</loc></url>
${dramas.map((drama) => `  <url><loc>${publicBase}/drama/${drama.slug}</loc></url>`).join("\n")}
</urlset>`;
}

async function generateSitemap(options = {}) {
  const apiBase = (options.apiBase || process.env.PUBLIC_API_BASE_URL || "").replace(/\/$/, "");
  const publicBase = (options.publicBase || process.env.PUBLIC_SITE_URL || "https://example.com").replace(/\/$/, "");
  const destination =
    options.destination ||
    path.join(process.cwd(), "apps", "web", "public", "sitemap.xml");

  if (!apiBase) {
    throw new Error("PUBLIC_API_BASE_URL belum di-set untuk generate sitemap.");
  }

  const dramas = await fetchAllDramas(apiBase);
  const xml = buildSitemapXml(publicBase, dramas);
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, xml, "utf8");

  console.log(`Sitemap generated at ${destination}`);
}

async function main() {
  loadEnv();
  await generateSitemap();
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = {
  buildSitemapXml,
  fetchAllDramas,
  generateSitemap
};
