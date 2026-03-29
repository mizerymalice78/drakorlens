const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { loadEnv } = require("./lib/load-env");
const { renderRuntimeConfigScript } = require("./lib/app-config");

loadEnv();

const rootArg = process.argv[2] || "apps/web";
const port = Number(process.argv[3] || 3000);
const rootDir = path.resolve(process.cwd(), rootArg);

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8"
};

function getContentType(filePath) {
  return contentTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream";
}

async function resolveFilePath(requestPath) {
  const normalizedPath = requestPath === "/" ? "/index.html" : requestPath;
  const safePath = path.normalize(normalizedPath).replace(/^(\.\.[/\\])+/, "");
  const candidatePath = path.join(rootDir, safePath);

  try {
    const stat = await fs.stat(candidatePath);
    if (stat.isFile()) {
      return candidatePath;
    }
  } catch {}

  return path.join(rootDir, "index.html");
}

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host}`);

    if (url.pathname === "/config.js") {
      response.writeHead(200, { "content-type": "application/javascript; charset=utf-8" });
      response.end(renderRuntimeConfigScript(process.env, { localFallback: true }));
      return;
    }

    const filePath = await resolveFilePath(url.pathname);
    const body = await fs.readFile(filePath);

    response.writeHead(200, { "content-type": getContentType(filePath) });
    response.end(body);
  } catch (error) {
    response.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
    response.end(error.message);
  }
});

server.listen(port, () => {
  console.log(`Static dev server running at http://127.0.0.1:${port}`);
});
