const fs = require("node:fs/promises");
const path = require("node:path");
const { loadEnv } = require("./lib/load-env");
const SITEMAP_CHUNK_SIZE = 500;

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

function toIsoDate(value) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString();
  }
  return date.toISOString();
}

function buildUrlEntry(loc, lastmod) {
  return `  <url><loc>${loc}</loc><lastmod>${toIsoDate(lastmod)}</lastmod></url>`;
}

function buildUrlSet(entries) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join("\n")}
</urlset>`;
}

function buildSitemapIndex(publicBase, files) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${files
  .map(
    (file) =>
      `  <sitemap><loc>${publicBase}/${file.name}</loc><lastmod>${toIsoDate(
        file.lastmod
      )}</lastmod></sitemap>`
  )
  .join("\n")}
</sitemapindex>`;
}

function chunkItems(items, size) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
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
  const destinationDir = path.dirname(destination);
  const files = [];
  const now = new Date().toISOString();

  await fs.mkdir(destinationDir, { recursive: true });

  const staticPages = [
    { path: "/", lastmod: now },
    { path: "/about-us", lastmod: now },
    { path: "/contact", lastmod: now },
    { path: "/disclaimer", lastmod: now },
    { path: "/privacy-policy", lastmod: now }
  ];
  const staticXml = buildUrlSet(
    staticPages.map((page) => buildUrlEntry(`${publicBase}${page.path}`, page.lastmod))
  );
  const staticFileName = "sitemap-pages.xml";
  await fs.writeFile(path.join(destinationDir, staticFileName), staticXml, "utf8");
  files.push({ name: staticFileName, lastmod: now });

  const dramaChunks = chunkItems(dramas, SITEMAP_CHUNK_SIZE);
  for (const [index, chunk] of dramaChunks.entries()) {
    const chunkFileName = `sitemap-dramas-${index + 1}.xml`;
    const chunkXml = buildUrlSet(
      chunk.map((drama) =>
        buildUrlEntry(`${publicBase}/drama/${drama.slug}`, drama.updatedAt || now)
      )
    );
    const chunkLastmod = chunk[0]?.updatedAt || now;
    await fs.writeFile(path.join(destinationDir, chunkFileName), chunkXml, "utf8");
    files.push({ name: chunkFileName, lastmod: chunkLastmod });
  }

  const xml = buildSitemapIndex(publicBase, files);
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
  buildSitemapIndex,
  buildUrlSet,
  fetchAllDramas,
  generateSitemap
};
