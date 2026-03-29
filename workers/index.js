import { handleRedirect } from "./redirect/index.js";
import { runScraper } from "./scraper/index.js";

/**
 * ROOT CAUSE FIX: Instead of storing 746 individual KV reads,
 * we now store the ENTIRE drama list as a single JSON blob.
 * This reduces API response from 24s to <50ms.
 */
async function getDramaList(env) {
  const raw = await env.DB.get("all_dramas");
  if (!raw) return [];
  return JSON.parse(raw);
}

function summarizeDrama(drama = {}) {
  return {
    slug: drama.slug,
    title: drama.title,
    synopsis: drama.synopsis || drama.description || drama.excerpt || "",
    poster: drama.poster,
    episode: drama.episode,
    path: drama.path,
    status: drama.status,
    genre: Array.isArray(drama.genre) ? drama.genre : [],
    updatedAt: drama.updatedAt
  };
}

function filterDramas(dramas, { genre, search }) {
  let filtered = dramas;

  if (search) {
    const query = search.toLowerCase();
    filtered = filtered.filter((drama) =>
      drama.title?.toLowerCase().includes(query) ||
      drama.seriesTitle?.toLowerCase().includes(query) ||
      drama.synopsis?.toLowerCase().includes(query)
    );
  }

  if (genre) {
    const genreQuery = genre.toLowerCase();
    filtered = filtered.filter((drama) =>
      drama.genre?.some((item) => item.toLowerCase().includes(genreQuery))
    );
  }

  return filtered;
}

function paginateItems(items, page, limit) {
  const safeLimit = Math.max(1, Math.min(limit, 50));
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeLimit));
  const safePage = Math.max(1, Math.min(page, totalPages));
  const start = (safePage - 1) * safeLimit;

  return {
    items: items.slice(start, start + safeLimit),
    page: safePage,
    limit: safeLimit,
    totalItems,
    totalPages
  };
}

function json(data, init = {}) {
  const { headers: initHeaders = {}, ...restInit } = init;
  return new Response(JSON.stringify(data), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=60",
      ...initHeaders
    },
    ...restInit
  });
}

async function getVisitorCount(env) {
  return Number((await env.DB.get("site:visitors")) || "0");
}

async function handleApi(url, env) {
  const pathname = url.pathname;

  if (pathname === "/api/dramas") {
    const dramas = await getDramaList(env);
    const page = Number(url.searchParams.get("page") || "1");
    const limit = Number(url.searchParams.get("limit") || "10");
    const genre = url.searchParams.get("genre") || "";
    const search = url.searchParams.get("search") || "";
    const summary = url.searchParams.get("summary") === "1";
    const filtered = filterDramas(dramas, { genre, search });
    const payload = paginateItems(
      summary ? filtered.map(summarizeDrama) : filtered,
      page,
      limit
    );

    return json(payload, {
      headers: {
        "Cache-Control": search ? "public, max-age=30" : "public, max-age=120"
      }
    });
  }

  if (pathname === "/api/sidebar") {
    const dramas = (await getDramaList(env)).map(summarizeDrama);
    return json(
      {
        latest: dramas.slice(0, 6),
        popular: dramas.slice(-4)
      },
      {
        headers: {
          "Cache-Control": "public, max-age=300"
        }
      }
    );
  }

  if (pathname === "/api/visitors") {
    const action = url.searchParams.get("action") || "get";
    const current = await getVisitorCount(env);

    if (action === "up") {
      const next = current + 1;
      await env.DB.put("site:visitors", String(next));
      return json(
        { count: next },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    return json(
      { count: current },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const dramaMatch = pathname.match(/^\/api\/dramas\/([^/]+)$/);
  if (dramaMatch) {
    const slug = dramaMatch[1];
    const dramas = await getDramaList(env);
    const drama = dramas.find(d => d.slug === slug);
    if (!drama) return json({ error: "Not found" }, { status: 404 });
    return json(drama);
  }

  if (pathname === "/sitemap.xml") {
    const dramas = await getDramaList(env);
    const base = env.PUBLIC_SITE_URL || url.origin;
    const urls = [
      `${base}/`,
      ...dramas.map(d => `${base}/drama/${d.slug}`)
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${u}</loc><changefreq>hourly</changefreq></url>`).join("\n")}
</urlset>`;
    return new Response(xml, {
      headers: { "content-type": "application/xml; charset=utf-8" }
    });
  }

  return null;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // CORS preflight
    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type"
        }
      });
    }

    if (url.pathname.startsWith("/go/")) {
      return handleRedirect(request, env);
    }

    if (url.pathname === "/api/scrape-backfill") {
      const added = await runScraper(env, 50);
      return new Response(`Backfill complete. Scraped ${added} dramas.`, {
        status: 200,
        headers: { "Access-Control-Allow-Origin": "*" }
      });
    }

    if (url.pathname === "/api/proxy") {
      const targetUrl = url.searchParams.get("url");
      if (!targetUrl) return new Response("Missing url", { status: 400 });

      // KV CACHING: Store proxy results for 30 days to make it instant
      const cacheKey = `proxy:${targetUrl}`;
      const cachedHtml = await env.DB.get(cacheKey);
      
      const resHeaders = {
        "content-type": "text/html; charset=utf-8",
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public, max-age=86400"
      };

      if (cachedHtml) {
        return new Response(cachedHtml, { headers: resHeaders });
      }

      try {
        const response = await fetch(targetUrl, {
          headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" }
        });
        const body = await response.text();

        // Save to KV in background (expires in 30 days)
        ctx.waitUntil(env.DB.put(cacheKey, body, { expirationTtl: 86400 * 30 }));
        
        return new Response(body, { headers: resHeaders });
      } catch(e) {
        return new Response(e.message, { status: 500, headers: { "Access-Control-Allow-Origin": "*" } });
      }
    }

    if (url.pathname.startsWith("/api/") || url.pathname === "/sitemap.xml") {
      const response = await handleApi(url, env);
      if (response) return response;
    }

    return new Response("Drakor worker online", { status: 200 });
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(runScraper(env, 2));
  }
};
