# DrakorIndex

Project ini mengikuti PRD di `prd.md` dan sekarang disiapkan untuk jalur deploy yang paling ringan:

- frontend static di `apps/web`
- Cloudflare Worker untuk scraper, API, sitemap, dan affiliate redirect di `workers`
- build static ke `apps/web/dist`
- deploy lintas akun GitHub dan Cloudflare lewat API token

## Setup

Salin `.env.example` menjadi `.env`, lalu isi:

- `CLOUDFLARE_*` dari akun Cloudflare yang akan dipakai deploy
- `PUBLIC_SITE_URL` dengan domain utama site
- `PUBLIC_API_BASE_URL` dengan URL Worker, misalnya `https://drakor-workers.<subdomain>.workers.dev`
- `PUBLIC_ADS_LOADER_URL` jika nanti mau langsung inject loader ads dari script eksternal

## Menjalankan lokal

Frontend static:

```bash
npm install
npm run dev
```

Worker:

```bash
npm run dev:worker
```

## Sitemap

```bash
npm run generate:sitemap
```

## One-time setup Pages

Buat project Pages sekali saja dari akun Cloudflare target:

```bash
npm run setup:pages
```

## Deploy manual

```bash
npm run deploy
```

## Deploy via GitHub Actions

Repo GitHub boleh berada di akun yang berbeda dari Cloudflare. Untuk lokal, kamu bisa pakai `wrangler login`. Untuk CI, workflow membaca secrets dari akun Cloudflare target:

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_PAGES_PROJECT_NAME`
- `CLOUDFLARE_WORKER_NAME`
- `CLOUDFLARE_KV_NAMESPACE_ID`
- `PUBLIC_SITE_URL`
- `PUBLIC_API_BASE_URL`
- `PUBLIC_ADS_LOADER_URL`
- `AFFILIATE_BASE_URL`
- `AFFILIATE_REF`

## Catatan

- Frontend sekarang tidak lagi bergantung pada workspace React/Vite yang sudah tidak ada.
- Build static akan membuat `config.js` agar API base URL dan ads loader bisa diatur dari env.
- Worker tetap membaca data dari KV pada endpoint `/api/*` dan redirect `/go/:slug`.
