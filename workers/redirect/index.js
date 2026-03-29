export async function handleRedirect(request, env) {
  const url = new URL(request.url);
  const slug = url.pathname.replace("/go/", "").trim();

  if (!slug) {
    return new Response("Not found", { status: 404 });
  }

  const raw = await env.DB.get(`drama:${slug}`);
  if (!raw) {
    return new Response("Drama not found", { status: 404 });
  }

  const drama = JSON.parse(raw);
  const countKey = `clicks:${slug}`;
  const previous = Number((await env.DB.get(countKey)) || "0");

  await env.DB.put(countKey, String(previous + 1));

  const affiliateBase = env.AFFILIATE_BASE_URL || "https://dramaday.me";
  const target = new URL(drama.path, affiliateBase);
  target.searchParams.set("ref", env.AFFILIATE_REF || "drakorindex");

  return Response.redirect(target.toString(), 302);
}

export default {
  async fetch(request, env) {
    return handleRedirect(request, env);
  }
};
