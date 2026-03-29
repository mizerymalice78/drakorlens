# PRD — Drakor Index & Affiliate Funnel Website

**Version:** 1.0  
**Status:** Ready for Development  
**Stack:** React + Vite · Cloudflare Pages · Cloudflare Workers · KV Storage

---

## 1. Overview

Platform **index + discovery drama Korea** yang berfungsi sebagai SEO funnel ke halaman download eksternal (Dramaday) via affiliate redirect.

**Tujuan utama:**
- Dapat traffic organik dari Google secara konsisten
- Monetisasi via affiliate link + display ads
- Konten auto-update tanpa manual posting

---

## 2. Goals

### Primary
- Halaman terindex cepat di Google
- Generate klik tinggi ke affiliate link
- Auto-update konten dari sumber eksternal

### Secondary
- Bounce rate rendah dengan UX yang clean
- CTR tinggi ke tombol download
- Scalable — mampu handle ratusan judul drama

---

## 3. Target User

Pecinta drakor Indonesia yang mencari:
- `"download drakor sub indo"`
- `"episode terbaru [judul drama]"`
- `"nonton drakor online gratis"`

---

## 4. Core Features

### 4.1 Drama Listing
- List drama terbaru yang ter-update otomatis
- Sorting by episode terbaru / tanggal update
- Pagination atau infinite scroll

### 4.2 Detail Page (per Drama)
- Judul, poster, sinopsis
- Info episode (nomor, tanggal rilis)
- Tombol download → redirect ke affiliate
- Schema markup untuk SEO

### 4.3 Auto-Update System
- Worker cron job scraping dari Dramaday setiap 1–3 jam
- Data disimpan ke KV
- Tidak real-time fetch saat user load halaman

### 4.4 Affiliate Redirect
- Semua klik download melalui endpoint internal `/go/:slug`
- Tracking klik per drama
- Redirect ke affiliate URL dengan parameter yang benar

### 4.5 SEO System
- Dynamic `<title>` dan `<meta description>` per halaman
- Sitemap XML otomatis dari database
- JSON-LD structured data (TVEpisode / TVSeries)
- Internal linking antar drama

---

## 5. System Architecture

### Stack

| Layer | Teknologi |
|---|---|
| Frontend | React + Vite (SPA) |
| Hosting | Cloudflare Pages |
| Backend | Cloudflare Workers |
| Storage | Cloudflare KV |
| Cron | Workers Scheduled Events |

### Data Flow

```
[Dramaday]
    ↓  (scraping via cron)
[Worker: Scraper]
    ↓  (simpan JSON)
[Cloudflare KV]
    ↓  (fetch saat user visit)
[Frontend Pages]
    ↓  (user klik download)
[Worker: Redirect /go/:slug]
    ↓  (302 redirect)
[Dramaday Affiliate URL]
```

---

## 6. Folder Structure

```
project-root/
│
├── apps/
│   └── web/                          # Frontend — Cloudflare Pages
│       ├── index.html
│       └── src/
│           ├── pages/
│           │   ├── index.jsx         # Homepage (drama listing)
│           │   ├── latest.jsx        # Halaman update terbaru
│           │   └── drama/[slug].jsx  # Detail page per drama
│           ├── components/
│           │   ├── DramaCard.jsx
│           │   ├── Header.jsx
│           │   └── Footer.jsx
│           ├── lib/
│           │   └── api.js            # Fetch helper ke KV/Worker
│           └── styles/
│               └── global.css
│
├── workers/
│   ├── scraper/                      # Cron job scraping
│   │   ├── index.js
│   │   └── parser.js
│   └── redirect/                     # Affiliate redirect handler
│       └── index.js
│
├── packages/
│   └── shared/
│       └── types.js                  # Shared type definitions
│
├── scripts/
│   └── generate-sitemap.js           # Sitemap generator
│
├── wrangler.toml
└── README.md
```

---

## 7. Worker: Scraper (Cron Job)

**Trigger:** Cloudflare Scheduled Event  
**Interval:** Setiap 1–3 jam  
**Storage:** Cloudflare KV (`env.DB`)

```js
// workers/scraper/index.js

export default {
  async scheduled(event, env, ctx) {
    const res = await fetch("https://dramaday.me");
    const html = await res.text();

    const dramas = parseHTML(html); // lihat parser.js

    for (const drama of dramas) {
      await env.DB.put(`drama:${drama.slug}`, JSON.stringify(drama));
    }

    // Update index list
    const slugs = dramas.map(d => d.slug);
    await env.DB.put("index:latest", JSON.stringify(slugs));
  }
};
```

**KV Key Convention:**
- `drama:{slug}` → data drama lengkap (JSON)
- `index:latest` → array slug terbaru (JSON)

---

## 8. Worker: Affiliate Redirect

**Endpoint:** `GET /go/:slug`  
**Logic:** Ambil URL asli dari KV → redirect ke affiliate link

```js
// workers/redirect/index.js

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const slug = url.pathname.split("/go/")[1];

    if (!slug) return new Response("Not found", { status: 404 });

    const raw = await env.DB.get(`drama:${slug}`);
    if (!raw) return new Response("Drama not found", { status: 404 });

    const drama = JSON.parse(raw);

    // Tracking (opsional — increment counter di KV)
    const countKey = `clicks:${slug}`;
    const prev = parseInt(await env.DB.get(countKey) || "0");
    await env.DB.put(countKey, String(prev + 1));

    const affiliateUrl = `https://dramaday.me${drama.path}?ref=drakorindex`;

    return Response.redirect(affiliateUrl, 302);
  }
};
```

---

## 9. Frontend: Komponen Utama

### DramaCard.jsx

```jsx
export default function DramaCard({ drama }) {
  return (
    <div className="drama-card">
      <img src={drama.poster} alt={drama.title} loading="lazy" />
      <div className="drama-card__info">
        <h2>{drama.title}</h2>
        <span>Episode {drama.episode}</span>
        <a href={`/drama/${drama.slug}`}>Lihat Detail →</a>
      </div>
    </div>
  );
}
```

### drama/[slug].jsx (Detail Page)

```jsx
export default function DramaDetail({ drama }) {
  return (
    <>
      {/* SEO */}
      <title>Download {drama.title} Episode {drama.episode} Sub Indo</title>
      <meta name="description"
        content={`Download ${drama.title} episode ${drama.episode} subtitle Indonesia kualitas HD.`} />

      {/* Schema */}
      <script type="application/ld+json">{JSON.stringify({
        "@context": "https://schema.org",
        "@type": "TVEpisode",
        "name": `${drama.title} Episode ${drama.episode}`,
        "episodeNumber": drama.episode,
        "partOfSeries": { "@type": "TVSeries", "name": drama.title }
      })}</script>

      {/* Content */}
      <h1>{drama.title}</h1>
      <p>Episode {drama.episode}</p>
      <p>{drama.synopsis}</p>

      <a href={`/go/${drama.slug}`} className="btn-download">
        ⬇ Download Episode {drama.episode}
      </a>
    </>
  );
}
```

---

## 10. SEO Strategy

### Meta Title Format
```
Download {Drama Title} Episode {X} Sub Indo Gratis
```

### Meta Description Format
```
Download drama {Drama Title} episode {X} subtitle Indonesia. Kualitas HD, update cepat.
```

### Schema Markup (JSON-LD)
```json
{
  "@context": "https://schema.org",
  "@type": "TVEpisode",
  "name": "Drama Title Episode 5",
  "episodeNumber": "5",
  "partOfSeries": {
    "@type": "TVSeries",
    "name": "Drama Title"
  }
}
```

### Sitemap
- Auto-generate dari KV index menggunakan `scripts/generate-sitemap.js`
- Output: `sitemap.xml` di root Cloudflare Pages
- Submit ke Google Search Console setelah deploy pertama

---

## 11. Data Schema (Drama Object)

```js
// packages/shared/types.js

/**
 * @typedef {Object} Drama
 * @property {string} slug        - URL-friendly ID, contoh: "my-demon-ep-12"
 * @property {string} title       - Judul drama
 * @property {string} synopsis    - Sinopsis singkat
 * @property {string} poster      - URL gambar poster
 * @property {number} episode     - Nomor episode terbaru
 * @property {string} path        - Path di Dramaday, contoh: "/drama/my-demon-ep-12"
 * @property {string} updatedAt   - ISO timestamp update terakhir
 */
```

---

## 12. wrangler.toml

```toml
name = "drakor-workers"
main = "workers/scraper/index.js"
compatibility_date = "2024-01-01"

[[kv_namespaces]]
binding = "DB"
id = "YOUR_KV_NAMESPACE_ID"

[[triggers.crons]]
cron = "0 */2 * * *"  # setiap 2 jam
```

---

## 13. Risks & Mitigation

| Risk | Mitigasi |
|---|---|
| Scraping diblokir Dramaday | Cache data di KV — tidak fetch langsung saat user visit |
| URL/struktur Dramaday berubah | Parser modular di `parser.js`, mudah diupdate |
| Cloudflare suspend karena mirror konten | Jangan embed/stream video — hanya metadata + redirect |
| KV quota habis | Limit ke 200–500 drama aktif, hapus data lama |

---

## 14. Monetization

| Channel | Implementasi |
|---|---|
| Affiliate redirect | `/go/:slug` → Dramaday dengan ref parameter |
| Display ads | Google AdSense di homepage + detail page |

---

## 15. Execution Plan

### Step 1 — Setup Project
- Init Vite + React
- Setup Cloudflare Pages + Wrangler
- Buat KV namespace

### Step 2 — Build Scraper Worker
- Buat `workers/scraper/index.js` + `parser.js`
- Setup cron trigger di `wrangler.toml`
- Test simpan data ke KV

### Step 3 — Build Frontend
- Homepage: listing drama dari KV
- Detail page: `/drama/:slug`
- Latest page: update terbaru

### Step 4 — Redirect Worker
- Endpoint `/go/:slug`
- Click tracking ke KV
- Integrasi affiliate URL

### Step 5 — SEO Setup
- Dynamic meta per halaman
- JSON-LD schema per detail page
- Generate sitemap dari KV index
- Submit ke Google Search Console

### Step 6 — Deploy
- Deploy frontend ke Cloudflare Pages
- Deploy workers via Wrangler
- Verifikasi cron berjalan

### Step 7 — Optimization
- Tambah internal linking antar drama
- A/B test copy tombol download
- Monitor CTR dan click tracking di KV

---

## 16. Multi-Account Deployment Setup

Project ini menggunakan **akun GitHub dan Cloudflare yang berbeda** dari akun utama developer. Ikuti setup di bawah sebelum mulai development.

> **Penting:** Jangan jalankan `wrangler login` di project ini — itu menyimpan credential secara global dan akan bentrok dengan akun utama. Gunakan token via env var.

---

### 16.1 GitHub: SSH Multi-Account

**1. Generate SSH key khusus untuk akun GitHub kedua:**
```bash
ssh-keygen -t ed25519 -C "akun2@email.com" -f ~/.ssh/id_ed25519_gh2
```

**2. Daftarkan public key ke akun GitHub kedua:**
```bash
cat ~/.ssh/id_ed25519_gh2.pub
# Copy output → GitHub Settings → SSH Keys → Add New
```

**3. Tambahkan alias di `~/.ssh/config`:**
```
# Akun GitHub utama (tidak diubah)
Host github.com
  HostName github.com
  User git
  IdentityFile ~/.ssh/id_ed25519

# Akun GitHub kedua — alias untuk project ini
Host github-akun2
  HostName github.com
  User git
  IdentityFile ~/.ssh/id_ed25519_gh2
```

**4. Set remote repo pakai alias, bukan `github.com`:**
```bash
# Waktu init repo baru
git remote add origin git@github-akun2:username2/drakor-index.git

# Atau update remote yang sudah ada
git remote set-url origin git@github-akun2:username2/drakor-index.git
```

**5. Set git identity per-repo (wajib, biar commit tidak pakai nama akun utama):**
```bash
# Jalankan di dalam folder project
git config user.name "Nama Akun 2"
git config user.email "akun2@email.com"
```

---

### 16.2 Cloudflare: Token-Based Auth

**1. Buat API Token di akun CF kedua:**

Dashboard CF → My Profile → API Tokens → Create Token  
→ Pakai template **"Edit Cloudflare Workers"**  
→ Tambahkan permission: `Cloudflare Pages: Edit` jika deploy Pages via Wrangler

**2. Simpan token di `.env` di root project:**
```bash
# .env  ← WAJIB masuk .gitignore, jangan pernah di-commit
CLOUDFLARE_API_TOKEN=your_cf_token_akun2
CLOUDFLARE_ACCOUNT_ID=your_cf_account_id_akun2
```

**3. Tambahkan `.env` ke `.gitignore`:**
```
.env
.env.local
```

**4. Install `dotenv-cli` sebagai dev dependency:**
```bash
npm install -D dotenv-cli
```

**5. Update `package.json` scripts:**
```json
{
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "deploy:worker": "dotenv -e .env -- wrangler deploy",
    "deploy:pages": "dotenv -e .env -- wrangler pages deploy ./dist",
    "deploy": "npm run build && npm run deploy:pages && npm run deploy:worker"
  }
}
```

Sekarang cukup jalankan `npm run deploy` — Wrangler otomatis baca token CF akun kedua dari `.env`.

---

### 16.3 Checklist Setup Awal (Jalankan Sekali)

```bash
# 1. Generate SSH key akun kedua (jika belum)
ssh-keygen -t ed25519 -C "akun2@email.com" -f ~/.ssh/id_ed25519_gh2

# 2. Tambah ke ssh-agent
ssh-add ~/.ssh/id_ed25519_gh2

# 3. Test koneksi SSH ke alias
ssh -T git@github-akun2
# Expected: "Hi username2! You've successfully authenticated..."

# 4. Clone atau init repo dengan alias yang benar
git clone git@github-akun2:username2/drakor-index.git
# atau
git remote set-url origin git@github-akun2:username2/drakor-index.git

# 5. Set identity lokal
git config user.name "Nama Akun 2"
git config user.email "akun2@email.com"

# 6. Buat .env dan isi token
cp .env.example .env
# → Edit .env, isi CLOUDFLARE_API_TOKEN dan CLOUDFLARE_ACCOUNT_ID

# 7. Test deploy
npm run deploy:worker
```

---

### 16.4 Ringkasan

| Kebutuhan | Solusi |
|---|---|
| GitHub multi-account | SSH key terpisah + alias di `~/.ssh/config` |
| Git commit identity | `git config user.email` per-repo (lokal, bukan global) |
| CF multi-account | API token di `.env` → dibaca Wrangler otomatis |
| Tidak konflik akun utama | Tidak ada `wrangler login`, tidak ada `git config --global` |
| Codex/CI-friendly | Semua config via env var, deploy via `npm run deploy` |

---

## 17. Success Metrics

| Metric | Target Awal |
|---|---|
| Indexed pages di Google | 50+ dalam 30 hari |
| Organic traffic | 1.000+ sesi/bulan dalam 60 hari |
| Affiliate CTR | >15% dari pengunjung detail page |
| Uptime cron scraper | >95% |

---

*PRD ini siap digunakan sebagai handoff ke Codex atau developer.*