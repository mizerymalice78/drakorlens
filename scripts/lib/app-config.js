function normalizeBaseUrl(value) {
  return String(value || "").trim().replace(/\/$/, "");
}

function getRuntimeConfig(env = process.env, options = {}) {
  const localFallback = options.localFallback ? "http://127.0.0.1:8787" : "";

  return {
    apiBaseUrl: normalizeBaseUrl(env.PUBLIC_API_BASE_URL || localFallback),
    siteUrl: normalizeBaseUrl(env.PUBLIC_SITE_URL),
    adsLoaderUrl: String(env.PUBLIC_ADS_LOADER_URL || "").trim()
  };
}

function renderRuntimeConfigScript(env = process.env, options = {}) {
  const payload = JSON.stringify(getRuntimeConfig(env, options), null, 2);
  return `window.__APP_CONFIG__ = Object.assign({}, window.__APP_CONFIG__ || {}, ${payload});\n`;
}

module.exports = {
  getRuntimeConfig,
  renderRuntimeConfigScript
};
