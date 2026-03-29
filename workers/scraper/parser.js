function stripTags(value = "") {
  return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function slugify(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function extractEpisode(title, path) {
  // Try to get episode from title first
  const titleMatch = title.match(/episode\s+(\d+(?:-\d+)?)/i) || title.match(/\bep\s*\.?\s*(\d+(?:-\d+)?)/i);
  if (titleMatch) return titleMatch[1];
  
  // Try from URL path e.g. /doctor-shin-episode-2/
  const pathMatch = path && path.match(/episode[s]?-(\d+(?:-\d+)?)/i);
  if (pathMatch) return pathMatch[1];
  
  // Check if title looks like a batch or complete
  if (/complete|full|batch/i.test(title)) return 'Full';
  
  return '1';
}

function extractGenre(articleClass) {
  // dramaday.me encodes genre in the article's class attribute
  // e.g. "category-movie", "category-k-drama", "category-ongoing", "category-completed"
  const genres = [];
  
  if (/category-movie/i.test(articleClass)) {
    genres.push('K-Movie');
  } else if (/category-k-drama|category-drama/i.test(articleClass)) {
    genres.push('K-Drama');
  } else if (/category-korean-drama/i.test(articleClass)) {
    genres.push('K-Drama');
  }
  
  return genres;
}

function extractStatus(articleClass, title) {
  if (/category-completed|tag-completed/i.test(articleClass)) return 'Completed';
  if (/complete|batch/i.test(title)) return 'Completed';
  return 'Ongoing';
}

function extractTitle(block) {
  const headingMatch =
    block.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i) ||
    block.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i) ||
    block.match(/title="([^"]+)"/i);

  return headingMatch ? stripTags(headingMatch[1]) : "";
}

function extractPoster(block) {
  const imageMatch = block.match(/<img[^>]+src="([^"]+)"/i);
  return imageMatch ? imageMatch[1] : "";
}

function extractPath(block) {
  const linkMatch = block.match(/<a[^>]+href="([^"]+)"/i);
  if (!linkMatch) return "/";

  try {
    const url = new URL(linkMatch[1], "https://dramaday.me");
    return url.pathname;
  } catch {
    return "/";
  }
}

function extractSynopsis(block) {
  const excerptMatch =
    block.match(/<p[^>]*>([\s\S]*?)<\/p>/i) ||
    block.match(/<div[^>]+class="[^"]*excerpt[^"]*"[^>]*>([\s\S]*?)<\/div>/i);

  return excerptMatch
    ? stripTags(excerptMatch[1]).slice(0, 220)
    : "Sinopsis akan diupdate otomatis dari hasil scraping terbaru.";
}

export function parseHTML(html) {
  const candidates = html
    .split(/<article/i)
    .slice(1)
    .map((block) => `<article${block}`)
    .filter((block) => /href=/i.test(block) && /img/i.test(block));

  const dramas = candidates
    .map((block) => {
      const title = extractTitle(block);
      const path = extractPath(block);

      if (!title || path === "/") return null;
      
      // Extract the article class from the opening tag
      const articleClassMatch = block.match(/<article[^>]+class="([^"]+)"/i);
      const articleClass = articleClassMatch ? articleClassMatch[1] : '';

      const genre = extractGenre(articleClass);
      const status = extractStatus(articleClass, title);
      const episode = extractEpisode(title, path);

      return {
        slug: slugify(title),
        title,
        synopsis: extractSynopsis(block),
        poster: extractPoster(block),
        episode,
        path,
        updatedAt: new Date().toISOString(),
        status,
        genre,
        tags: ["Sub Indo"]
      };
    })
    .filter(Boolean);

  const deduped = [];
  const seen = new Set();

  for (const drama of dramas) {
    if (seen.has(drama.slug)) continue;
    seen.add(drama.slug);
    deduped.push(drama);
  }

  return deduped.slice(0, 60);
}
