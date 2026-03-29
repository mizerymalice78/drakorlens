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
    return json({ items: dramas });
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
