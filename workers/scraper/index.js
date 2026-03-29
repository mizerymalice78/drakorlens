import { parseHTML } from "./parser.js";

export async function runScraper(env, maxPages = 1) {
  let allDramas = [];
  const batchSize = 5;

  for (let i = 1; i <= maxPages; i += batchSize) {
    const promises = [];
    for (let j = 0; j < batchSize && (i + j) <= maxPages; j++) {
      const page = i + j;
      const url = page === 1 ? "https://dramaday.me/" : `https://dramaday.me/page/${page}/`;
      promises.push(
        fetch(url, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" } })
          .then(r => r.ok ? r.text() : "")
          .catch(() => "")
      );
    }
    const htmls = await Promise.all(promises);
    let foundPosts = false;
    for (const html of htmls) {
      if (html) {
        const dramas = parseHTML(html);
        if (dramas.length > 0) foundPosts = true;
        allDramas.push(...dramas);
      }
    }
    if (!foundPosts) break;
  }

  // Deduplicate by slug
  const uniqueDramas = [];
  const seen = new Set();
  for (const drama of allDramas) {
    if (!seen.has(drama.slug)) {
      seen.add(drama.slug);
      uniqueDramas.push(drama);
    }
  }

  // CRITICAL FIX: If doing incremental scrape (cron, 1-2 pages),
  // merge with existing data. If doing full backfill, replace entirely.
  let finalList = uniqueDramas;

  if (maxPages <= 2) {
    // Incremental: merge new dramas on top of existing
    const raw = await env.DB.get("all_dramas");
    const existing = raw ? JSON.parse(raw) : [];
    const existingSlugs = new Set(existing.map(d => d.slug));

    // Add only truly new dramas, prepend them
    const newOnes = uniqueDramas.filter(d => !existingSlugs.has(d.slug));
    finalList = [...newOnes, ...existing];
  }

  // Store as single blob - this is the KEY fix for performance
  // Max KV value is 25MB, typical drama list at 1000 items ~2MB
  await env.DB.put("all_dramas", JSON.stringify(finalList));

  return uniqueDramas.length;
}

export default {
  async scheduled(event, env, ctx) {
    // 3AM cron (0 3 * * *) = full backfill of 50 pages
    // Every 30-min cron (*/30 * * * *) = only scrape first 3 pages for latest episodes
    const isFullRun = event.cron === "0 3 * * *";
    ctx.waitUntil(runScraper(env, isFullRun ? 50 : 3));
  }
};

