// Initialize Lucide Icons
lucide.createIcons();
document.getElementById('year').textContent = new Date().getFullYear();

// Constants & State
const APP_CONFIG = window.__APP_CONFIG__ || {};
const WORKER_URL = (APP_CONFIG.apiBaseUrl || (window.location.hostname === 'localhost' ? 'http://127.0.0.1:8787' : '')).replace(/\/$/, '');
const ADS_LOADER_URL = (APP_CONFIG.adsLoaderUrl || '').trim();
const PROXY_BASE = `${WORKER_URL}/api/proxy?url=`;
const CACHE_TTL = 1000 * 60 * 10;
const SIDEBAR_CACHE_KEY = 'drakorlens:sidebar:v1';
const DOWNLOAD_AD_TRIGGER_KEY = 'aff_triggered';
const ADS_CONFIG_CACHE_KEY = 'aff_config_cache_20260325-visit-tracking-1';
const ADS_STATS_URL = 'https://ads-stats-worker.derazelmiku.workers.dev';
let sidebarRendered = false;
const ITEMS_PER_PAGE = 10;
let currentPage = window.location.hash ? parseInt(window.location.hash.split('=')[1]) || 1 : 1;
let adsConfigPromise = null;

function loadAdsLoader() {
    if (!ADS_LOADER_URL) return;

    try {
        const scriptUrl = new URL(ADS_LOADER_URL, window.location.origin);
        if (!/^https?:$/.test(scriptUrl.protocol)) return;
        if (document.querySelector('script[data-ads-loader="true"]')) return;

        const script = document.createElement('script');
        script.src = scriptUrl.toString();
        script.async = true;
        script.dataset.adsLoader = 'true';
        document.head.appendChild(script);
    } catch (error) {
        console.warn('Invalid ads loader URL:', error);
    }
}

loadAdsLoader();

// Fetch helpers
async function fetchRemote(path) {
    try {
        const response = await fetch(`${WORKER_URL}${path}`);
        if (!response.ok) throw new Error('Network response was not ok');
        return await response.json();
    } catch (e) {
        return null;
    }
}

function readCache(key, ttl = CACHE_TTL) {
    try {
        const raw = sessionStorage.getItem(key);
        if (!raw) return null;

        const parsed = JSON.parse(raw);
        const age = Date.now() - Number(parsed.timestamp || 0);
        if (age > ttl) {
            sessionStorage.removeItem(key);
            return null;
        }

        return parsed.data;
    } catch (error) {
        sessionStorage.removeItem(key);
        return null;
    }
}

function writeCache(key, data) {
    try {
        sessionStorage.setItem(key, JSON.stringify({
            timestamp: Date.now(),
            data
        }));
    } catch (error) {
        // Ignore storage quota/private mode failures.
    }
}

function readPersistedAdsConfig() {
    try {
        const raw = localStorage.getItem(ADS_CONFIG_CACHE_KEY);
        if (!raw) return null;

        const parsed = JSON.parse(raw);
        return parsed && parsed.data ? parsed.data : null;
    } catch (error) {
        return null;
    }
}

function persistAdsConfig(data) {
    try {
        localStorage.setItem(ADS_CONFIG_CACHE_KEY, JSON.stringify({
            fetchedAt: Date.now(),
            data
        }));
    } catch (error) {
        // Ignore private mode/storage quota issues.
    }
}

async function loadAdsConfig() {
    const persisted = readPersistedAdsConfig();
    if (persisted) return persisted;

    if (!adsConfigPromise) {
        adsConfigPromise = fetch(`${ADS_STATS_URL}/config`, { cache: 'no-store' })
            .then((response) => {
                if (!response.ok) throw new Error('Ads config unavailable');
                return response.json();
            })
            .then((data) => {
                persistAdsConfig(data);
                return data;
            })
            .finally(() => {
                adsConfigPromise = null;
            });
    }

    return adsConfigPromise.catch(() => null);
}

function primeAdsConfig() {
    loadAdsConfig().catch(() => null);
}

function matchesAdTarget(target) {
    if (!target) return false;
    const host = (window.location.hostname || '').toLowerCase();
    const normalizedTarget = String(target).trim().toLowerCase();
    return host === normalizedTarget || host.endsWith(`.${normalizedTarget}`);
}

function passesAdSchedule(ad) {
    const schedule = ad?.schedule || {};
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (schedule.start_date && today < new Date(schedule.start_date)) return false;
    if (schedule.end_date && today > new Date(schedule.end_date)) return false;
    return true;
}

function chooseWeightedLink(links) {
    const validLinks = Array.isArray(links) ? links.filter((item) => item?.url) : [];
    if (validLinks.length === 0) return '';
    if (validLinks.length === 1) return validLinks[0].url;

    const totalWeight = validLinks.reduce((sum, item) => sum + (Number(item.weight) || 1), 0);
    let random = Math.random() * totalWeight;

    for (const item of validLinks) {
        const weight = Number(item.weight) || 1;
        if (random < weight) return item.url;
        random -= weight;
    }

    return validLinks[0].url;
}

function selectAffiliateAd(config) {
    const ads = Array.isArray(config?.ads) ? config.ads : [];
    const eligibleAds = ads.filter((ad) => {
        const status = ad?.status || (ad?.active ? 'active' : 'paused');
        if (status !== 'active') return false;

        const targets = Array.isArray(ad?.target_websites) ? ad.target_websites : [];
        if (targets.length > 0 && !targets.some(matchesAdTarget)) return false;

        return passesAdSchedule(ad);
    });

    if (eligibleAds.length === 0) return null;

    const ad = eligibleAds[Math.floor(Math.random() * eligibleAds.length)];
    const url = chooseWeightedLink(ad.links || (ad.link ? [{ url: ad.link, weight: 100 }] : []));
    if (!url) return null;

    return { adId: ad.id, url };
}

function trackAffiliateAdClick(adId) {
    if (!adId) return;

    const device = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '') ? 'mobile' : 'desktop';
    const region = (() => {
        try {
            return Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/\//g, '_');
        } catch (error) {
            return 'unknown';
        }
    })();

    fetch(`${ADS_STATS_URL}/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            adId,
            site: window.location.hostname,
            device,
            region
        }),
        keepalive: true,
        mode: 'cors'
    }).catch(() => null);
}

function openAffiliateAdIfNeeded() {
    if (sessionStorage.getItem(DOWNLOAD_AD_TRIGGER_KEY)) return;

    const config = readPersistedAdsConfig();
    const selection = selectAffiliateAd(config);
    if (!selection?.url) {
        primeAdsConfig();
        return;
    }

    sessionStorage.setItem(DOWNLOAD_AD_TRIGGER_KEY, 'true');
    trackAffiliateAdClick(selection.adId);
    window.open(selection.url, '_blank', 'noopener,noreferrer');
}

function handleDownloadLinkClick(event) {
    const link = event.target.closest('.dramaday-content a');
    if (!link || !link.href) return;

    const href = link.href;
    if (!/^https?:/i.test(href)) return;

    event.preventDefault();

    openAffiliateAdIfNeeded();
    window.location.assign(href);
}

function bindDownloadLinks(container) {
    if (!container || container.dataset.downloadAdsBound === 'true') return;
    container.dataset.downloadAdsBound = 'true';
    container.addEventListener('click', handleDownloadLinkClick);
}

function getPageFromHash() {
    const match = window.location.hash.match(/page=(\d+)/);
    const page = match ? Number(match[1]) : 1;
    return Number.isFinite(page) && page > 0 ? page : 1;
}

function buildListCacheKey({ page, genre, search }) {
    return `drakorlens:list:v2:${page}:${genre || ''}:${search || ''}`;
}

async function fetchListPage({ page, genre, search }) {
    const params = new URLSearchParams({
        page: String(page),
        limit: String(ITEMS_PER_PAGE),
        summary: '1'
    });

    if (genre) params.set('genre', genre);
    if (search) params.set('search', search);

    const cacheKey = buildListCacheKey({ page, genre, search });
    const cached = readCache(cacheKey);
    if (cached) return cached;

    const data = await fetchRemote(`/api/dramas?${params.toString()}`);
    if (data) {
        writeCache(cacheKey, data);
    }
    return data;
}

async function fetchSidebarData() {
    const cached = readCache(SIDEBAR_CACHE_KEY);
    if (cached) return cached;

    const data = await fetchRemote('/api/sidebar');
    if (data) {
        writeCache(SIDEBAR_CACHE_KEY, data);
    }
    return data;
}

async function fetchDramaDetail(slug) {
    const cacheKey = `drakorlens:detail:v1:${slug}`;
    const cached = readCache(cacheKey);
    if (cached) return cached;

    const data = await fetchRemote(`/api/dramas/${slug}`);
    if (data) {
        writeCache(cacheKey, data);
    }
    return data;
}

// Formatters
const createCard = (drama) => {
    const genreArr = drama.genre || [];
    const isMovie = genreArr.some(g => g.toLowerCase().includes('movie')) || drama.title.toLowerCase().includes('movie');
    const typeLabel = isMovie ? "MOVIE" : "DRAMA";
    const typeClass = isMovie ? "bg-purple-100 text-purple-700 border-purple-200" : "bg-blue-100 text-blue-700 border-blue-200";
    
    const isCompleted = drama.status?.toLowerCase() === 'completed';
    const statusLabel = isCompleted ? "COMPLETED" : "ONGOING";
    const statusClass = isCompleted ? "bg-emerald-100 text-emerald-700 border-emerald-200" : "bg-amber-100 text-amber-700 border-amber-200";

    const epLabel = drama.episode && drama.episode !== 'Full' && drama.episode !== '1' ? `EP ${drama.episode}` : null;

    const synopsis = drama.description || drama.synopsis || drama.excerpt || "";
    
    return `
    <a href="/drama/${drama.slug}" onmouseenter="window.prefetchDetail && window.prefetchDetail('${drama.path}')" class="group block bg-card rounded-xl border shadow-sm hover:shadow-md transition-all duration-300 overflow-hidden outline-none ring-primary focus-visible:ring-2 flex flex-col h-full" onclick="routeTo(event, '/drama/${drama.slug}')">
        <div class="relative w-full aspect-[3/4] bg-muted overflow-hidden shrink-0">
            <img src="${drama.poster}" alt="${drama.title}" class="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" loading="lazy" onerror="this.src='https://placehold.co/300x400?text=No+Poster'" />
        </div>
        <div class="p-3 sm:p-4 flex flex-col flex-1">
            <div class="flex items-center gap-1.5 mb-2 flex-wrap">
                <span class="text-[9px] font-bold px-1.5 py-0.5 rounded border tracking-wider ${typeClass}">${typeLabel}</span>
                ${isMovie ? '' : `<span class="text-[9px] font-bold px-1.5 py-0.5 rounded border tracking-wider ${statusClass}">${statusLabel}</span>`}
                ${!isMovie && epLabel ? `<span class="text-[9px] font-bold px-1.5 py-0.5 rounded border tracking-wider bg-slate-100 text-slate-700">${epLabel}</span>` : ''}
            </div>
            <h3 class="font-semibold text-[13px] sm:text-sm text-foreground leading-snug mb-1.5 line-clamp-2 transition-colors group-hover:text-primary">
                ${drama.title}
            </h3>
            ${synopsis ? `<p class="text-[11px] sm:text-xs text-muted-foreground line-clamp-2 leading-relaxed mt-auto pt-1.5">${synopsis}</p>` : ''}
        </div>
    </a>
    `;
};


// Renderers
async function renderSidebar() {
    const payload = await fetchSidebarData();
    const sidebarLatest = document.getElementById('sidebar-latest');
    const sidebarPopular = document.getElementById('sidebar-popular');
    const latestItems = payload?.latest || [];
    const popularItems = payload?.popular || [];

    if (!sidebarLatest || !sidebarPopular) return;
    
    const latestList = latestItems.map(dir => {
        const epLabel = dir.episode && dir.episode !== 'Full' && dir.episode !== '1' ? `<span class="bg-primary/10 text-primary text-[10px] px-1.5 py-0.5 rounded shadow-sm font-bold ml-2 shrink-0 whitespace-nowrap truncate ring-1 ring-primary/20">E${dir.episode}</span>` : '';
        return `
        <li class="mb-3 last:mb-0">
            <a href="/drama/${dir.slug}" class="group flex items-center hover:bg-slate-50 rounded-lg p-2 -mx-2 transition-all duration-300" onclick="routeTo(event, '/drama/${dir.slug}')">
                <div class="relative w-12 h-16 shrink-0 rounded overflow-hidden bg-muted shadow-sm border border-border/50 mr-3">
                    <img src="${dir.poster}" class="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" loading="lazy" />
                </div>
                <div class="flex flex-1 items-center justify-between min-w-0">
                    <p class="text-sm font-semibold text-slate-800 group-hover:text-primary line-clamp-2 leading-tight">${dir.title}</p>
                    ${epLabel}
                </div>
            </a>
        </li>
        `;
    }).join('');
    sidebarLatest.innerHTML = `<ul class="m-0 p-0">${latestList}</ul>`;

    const popList = popularItems.map(dir => `
        <a href="/drama/${dir.slug}" class="group block overflow-hidden rounded-xl border shadow-sm" onclick="routeTo(event, '/drama/${dir.slug}')">
            <div class="aspect-video w-full overflow-hidden">
                <img src="${dir.poster}" class="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" loading="lazy">
            </div>
            <div class="p-2.5 border-t bg-card">
                <p class="text-xs font-semibold text-slate-800 group-hover:text-primary leading-tight line-clamp-2">${dir.title}</p>
            </div>
        </a>
    `).join('');
    sidebarPopular.innerHTML = popList;
}

window.changePage = (dir) => { 
    currentPage += dir; 
    window.location.hash = `page=${currentPage}`;
    window.scrollTo({ top: 0, behavior: 'auto' });
    const params = new URLSearchParams(window.location.search);
    renderHome(params.get('genre'), params.get('search'));
}

async function renderHome(genre, search) {
    const contentInfo = document.getElementById('main-content');
    
    updateSeo("DRAKORLENS | Drakor Sub Indo", "Download drama Korea terbaru subtitle Indonesia dengan update setiap hari di DRAKORLENS.");

    const payload = await fetchListPage({ page: currentPage, genre, search });
    const dramas = payload?.items || [];
    const totalItems = payload?.totalItems || 0;
    const totalPages = payload?.totalPages || 1;
    currentPage = payload?.page || 1;

    const titleText = search ? `Search: "${search}"` : genre ? `Kategori: ${genre}` : "Update Terbaru";

    if (totalItems === 0) {
        contentInfo.innerHTML = `
            <div class="flex flex-col items-center justify-center py-24 text-center">
                <div class="w-20 h-20 bg-muted/50 rounded-full flex items-center justify-center mb-6">
                    <i data-lucide="inbox" class="w-10 h-10 text-muted-foreground"></i>
                </div>
                <h2 class="text-2xl font-bold mb-2 text-foreground tracking-tight">Data Tidak Ditemukan</h2>
                <p class="text-muted-foreground text-sm max-w-sm">Mungkin proxy diblokir oleh target site atau kata kunci pencarian anda salah.</p>
            </div>
        `;
        lucide.createIcons();
        return;
    }
    
    const grid = dramas.map(createCard).join('');

    let paginationHtml = '';
    if (totalPages > 1) {
        paginationHtml = `
            <div class="flex items-center justify-center gap-3 mt-12 pb-4">
                <button onclick="changePage(-1)" class="w-10 h-10 rounded-full border bg-card flex items-center justify-center hover:bg-muted hover:text-foreground text-muted-foreground transition-colors disabled:opacity-30 disabled:cursor-not-allowed shadow-sm" ${currentPage === 1 ? 'disabled' : ''}>
                    <i data-lucide="chevron-left" class="w-5 h-5"></i>
                </button>
                <div class="px-5 py-2 bg-card border rounded-full text-sm font-semibold shadow-sm text-foreground shadow-sm">
                    Halaman ${currentPage} / ${totalPages}
                </div>
                <button onclick="changePage(1)" class="w-10 h-10 rounded-full border bg-card flex items-center justify-center hover:bg-muted hover:text-foreground text-muted-foreground transition-colors disabled:opacity-30 disabled:cursor-not-allowed shadow-sm" ${currentPage === totalPages ? 'disabled' : ''}>
                    <i data-lucide="chevron-right" class="w-5 h-5"></i>
                </button>
            </div>
        `;
    }

    contentInfo.innerHTML = `
        <div class="flex items-center justify-between mb-6 pb-3 border-b border-border/60">
            <h2 class="text-xl sm:text-2xl font-bold tracking-tight text-foreground flex items-center gap-3">
                <div class="bg-primary/10 p-1.5 rounded-lg"><i data-lucide="sparkles" class="w-5 h-5 text-primary"></i></div> 
                ${titleText}
            </h2>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 text-foreground font-sans gap-4 sm:gap-5">
            ${grid}
        </div>
        ${paginationHtml}
    `;

    lucide.createIcons();
}

// AGGRESSIVE PREFETCHING
window.prefetchCache = new Map();
window.prefetchDetail = async function(path) {
    if (window.prefetchCache.has(path)) return;
    window.prefetchCache.set(path, 'loading');
    try {
        const proxyUrl = `${PROXY_BASE}${encodeURIComponent(`https://dramaday.me${path}`)}`;
        const res = await fetch(proxyUrl);
        if (res.ok) {
            const htmlText = await res.text();
            window.prefetchCache.set(path, htmlText);
        } else {
            window.prefetchCache.delete(path);
        }
    } catch (e) {
        window.prefetchCache.delete(path);
    }
};

async function renderDetail(slug) {
    const contentInfo = document.getElementById('main-content');

    const drama = await fetchDramaDetail(slug);


    if (!drama) {
        contentInfo.innerHTML = `
            <div class="p-10 text-center text-red-600 bg-red-50/50 border border-red-200 rounded-2xl flex flex-col items-center">
                <i data-lucide="alert-triangle" class="w-10 h-10 mb-4 opacity-80"></i>
                <h2 class="text-xl font-bold mb-2">Drama Tidak Ditemukan</h2>
                <button onclick="routeTo(event, '/')" class="mt-6 px-6 py-2.5 bg-red-600 text-white rounded-full font-semibold shadow-sm hover:bg-red-700 transition">Kembali ke Home</button>
            </div>
        `;
        lucide.createIcons();
        return;
    }

    // SEO update
    const title = `Download ${drama.title} Sub Indo`;
    const description = `Download Drakor ${drama.title} lengkap subtitle Indonesia gratis di DRAKORLENS. Tersedia K-Drama, K-Movie, resolusi 360p - 1080p, server stabil.`;
    const keywords = `download ${drama.title}, ${drama.title} sub indo, download drakor ${drama.title}, download k-drama sub indo, streaming drakor`;
    
    updateSeo(title, description, null);

    // Apply keywords manually if updateSeo doesn't handle it
    let metaKeywords = document.querySelector('meta[name="keywords"]');
    if (metaKeywords) metaKeywords.setAttribute('content', keywords);

    const genreArr = drama.genre || [];
    const isMovieDetail = genreArr.some(g => g.toLowerCase().includes('movie'));
    const isCompletedDetail = drama.status?.toLowerCase() === 'completed';
    const typeDetailLabel = isMovieDetail ? 'MOVIE' : 'DRAMA';
    const synopsis = drama.description || drama.synopsis || drama.excerpt || '';

    // ====================================================
    // PHASE 1: INSTANT — render everything from KV immediately
    // User sees this in <50ms, no waiting
    // ====================================================
    contentInfo.innerHTML = `
        <article class="bg-transparent text-foreground">
            <div class="flex items-center gap-2 mb-3">
                <span class="px-2 py-0.5 bg-primary/10 text-primary text-[10px] font-bold rounded uppercase tracking-wider">${typeDetailLabel}</span>
                ${!isMovieDetail ? `<span class="px-2 py-0.5 bg-slate-100 text-slate-600 border text-[10px] font-bold rounded uppercase tracking-wider">${isCompletedDetail ? 'COMPLETED' : 'ONGOING'}</span>` : ''}
            </div>
            <h1 class="text-xl sm:text-2xl md:text-3xl font-extrabold text-foreground mb-5 leading-tight">${drama.title}</h1>
            ${ drama.poster ? `
            <div class="flex flex-col sm:flex-row gap-5 mb-6">
                <div class="shrink-0 w-36 sm:w-44">
                    <img src="${drama.poster}" alt="${drama.title}" class="w-full aspect-[2/3] object-cover rounded-xl border shadow-md">
                </div>
                <div class="flex-1 text-sm">
                    ${synopsis ? `<p class="text-slate-700 leading-relaxed">${synopsis}</p>` : ''}
                </div>
            </div>` : (synopsis ? `<p class="mb-5 text-sm text-slate-700 leading-relaxed">${synopsis}</p>` : '') }
            <!-- Download links injected here after proxy loads -->
            <div id="dl-zone"></div>
        </article>
    `;
    lucide.createIcons();
    window.scrollTo({ top: 0 });

    // ====================================================
    // PHASE 2: BACKGROUND — fetch proxy, fill #dl-zone only
    // The top poster+title area never changes, no jarring shift
    // ====================================================
    try {
        const proxyUrl = `${PROXY_BASE}${encodeURIComponent(`https://dramaday.me${drama.path}`)}`;
        
        let htmlText = '';
        // Use prefetch cache if available to achieve 0ms Phase 2
        if (window.prefetchCache.has(drama.path) && window.prefetchCache.get(drama.path) !== 'loading') {
            htmlText = window.prefetchCache.get(drama.path);
        } else {
            const res = await fetch(proxyUrl);
            if (!res.ok) throw new Error('bad response');
            htmlText = await res.text();
            window.prefetchCache.set(drama.path, htmlText); // cache it for back button
        }

        const parser = new DOMParser();
        const doc = parser.parseFromString(htmlText, 'text/html');
        const entryContent = doc.querySelector('.entry-content');
        const dlZone = document.getElementById('dl-zone');
        if (!dlZone) return;
        if (!entryContent) {
            dlZone.innerHTML = '<p class="text-sm text-muted-foreground py-2">Konten tidak tersedia.</p>';
            return;
        }
        entryContent.querySelectorAll('script,style,iframe,.adsbygoogle').forEach(e => e.remove());
        entryContent.querySelectorAll('img').forEach(img => { const p = img.closest('p'); if (p) p.remove(); else img.remove(); });
        entryContent.querySelectorAll('a').forEach(a => {
            const href = a.getAttribute('href') || '';
            if (href.startsWith('/')) a.href = `https://dramaday.me${href}`;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
        });
        dlZone.innerHTML = `<div class="dramaday-content ${isMovieDetail ? 'is-movie' : ''}">${entryContent.innerHTML}</div>`;
        bindDownloadLinks(dlZone);
    } catch(e) {
        const dlZone = document.getElementById('dl-zone');
        if (dlZone) dlZone.innerHTML = `<p class="text-sm text-red-500 pt-2">Gagal memuat link download. <a href="https://dramaday.me${drama.path}" target="_blank" class="underline">Buka di Dramaday.me &rarr;</a></p>`;
    }
}

// Static Pages
function renderStaticPage(pageId) {
    const contentInfo = document.getElementById('main-content');
    let title = "";
    let html = "";
    let description = "";

    if (pageId === 'about-us') {
        title = "About Us | DRAKORLENS - Download Drakor Terlengkap";
        description = "Tentang DRAKORLENS: Platform terbaik untuk download drama korea sub indo, k-movie, dan variety show k-pop gratis.";
        html = `
            <div class="max-w-3xl mx-auto py-10 px-4 sm:px-0">
                <h1 class="text-3xl font-extrabold mb-6 text-foreground tracking-tight">About Us</h1>
                <div class="prose prose-slate max-w-none text-muted-foreground leading-relaxed">
                    <p>Selamat datang di <strong>DRAKORLENS</strong>, destinasi dan portal utama Anda untuk mengunduh serta memantau perkembangan industri hiburan Korea Selatan. Kami berdedikasi untuk memberikan akses tercepat dan terlengkap untuk <strong>Download Drakor Sub Indo</strong>, K-Movie, hingga K-Variety Show favorit Anda.</p>
                    
                    <h2 class="text-xl font-bold mt-8 mb-4 text-foreground">Visi & Misi Kami</h2>
                    <p>Berdiri dengan satu tujuan utama: mempermudah para penggemar K-Drama di seluruh Indonesia untuk menemukan tautan <em>download drama korea</em> yang aman, cepat, dan selalu up-to-date. Dari drama on-going yang tayang minggu ini hingga judul-judul klasik legendaris, kami berusaha menyajikannya ke layar kaca Anda dengan kualitas terbaik mulai dari 360p, 480p, 720p, hingga 1080p.</p>

                    <h2 class="text-xl font-bold mt-8 mb-4 text-foreground">Mengapa Memilih Kami?</h2>
                    <ul class="list-disc pl-5 mt-2 space-y-2">
                        <li><strong>Update Tercepat:</strong> Rilisan baru langsung diperbarui sesaat setelah subtitle Indonesia (Sub Indo) tersedia.</li>
                        <li><strong>Koleksi Terlengkap:</strong> Mulai dari Korean Drama, K-Movies, TV Shows, hingga film layar lebar.</li>
                        <li><strong>User-Friendly:</strong> Antarmuka minimalis, bersih dari tampilan membingungkan, dirancang penuh untuk perangkat seluler maupun desktop.</li>
                    </ul>

                    <p class="mt-8">Terima kasih telah menjadikan DRAKORLENS sahabat menonton drakor Anda. Dukung kami terus dengan membagikan situs tempat download drakor sub indo gratis ini ke sesama pecinta drama korea!</p>
                </div>
            </div>
        `;
    } else if (pageId === 'privacy-policy') {
        title = "Privacy Policy | DRAKORLENS";
        description = "Kebijakan privasi DRAKORLENS terkait pengelolaan data, cookie, dan informasi pengguna internet.";
        html = `
            <div class="max-w-3xl mx-auto py-10 px-4 sm:px-0">
                <h1 class="text-3xl font-extrabold mb-6 text-foreground tracking-tight">Privacy Policy</h1>
                <div class="prose prose-slate max-w-none text-muted-foreground leading-relaxed">
                    <p>Privasi Anda sebagai pengunjung setia <strong>DRAKORLENS</strong> adalah salah satu prioritas tertinggi kami. Dokumen Kebijakan Privasi ini menguraikan jenis informasi pribadi yang diterima dan dikumpulkan oleh sistem kami serta bagaimana informasi tersebut digunakan secara aman.</p>
                    
                    <h2 class="text-xl font-bold mt-8 mb-4 text-foreground">File Log (Log Files)</h2>
                    <p>Sama seperti kebanyakan situs web lainnya, DRAKORLENS beroperasi menggunakan file log analitik dasar. Informasi di dalam file log meliputi alamat IP protokol, jenis browser, penyedia layanan internet, stempel tanggal/waktu, dan navigasi klik. Informasi ini secara ketat hanya digunakan untuk menganalisis tren performa situs. Alamat IP dan data analitis lainnya <strong>sama sekali tidak terkait dengan informasi yang dapat mengidentifikasi Anda secara personal</strong>.</p>
                    
                    <h2 class="text-xl font-bold mt-8 mb-4 text-foreground">Penggunaan Cookies</h2>
                    <p>DRAKORLENS menggunakan <em>cookies</em> yang bertujuan untuk menyimpan preferensi sesi pengunjung, mempercepat pemuatan halaman, serta memberikan pengalaman browsing yang lebih cepat ketika Anda menelusuri artikel atau halaman download drama korea kami.</p>

                    <h2 class="text-xl font-bold mt-8 mb-4 text-foreground">Persetujuan Anda</h2>
                    <p>Dengan menggunakan situs web kami untuk mencari dan mengunduh tautan drakor (Drama Korea), Anda dengan ini secara sadar menyetujui Kebijakan Privasi kami serta menyetujui ketentuan-ketentuannya sepenuhnya.</p>
                </div>
            </div>
        `;
    } else if (pageId === 'disclaimer') {
        title = "Disclaimer | DRAKORLENS";
        description = "Sangkalan hukum DRAKORLENS. Ketentuan layanan dan penghapusan DMCA hak cipta.";
        html = `
            <div class="max-w-3xl mx-auto py-10 px-4 sm:px-0">
                <h1 class="text-3xl font-extrabold mb-6 text-foreground tracking-tight">Disclaimer</h1>
                <div class="prose prose-slate max-w-none text-muted-foreground leading-relaxed">
                    <p>Seluruh informasi dan konten di situs web ini kami terbitkan untuk tujuan pemberian informasi, ulasan sinopsis, serta pengindeksan direktori web publik semata. <strong>DRAKORLENS</strong> bertindak secara murni sebagai platform mesin penelusuran (search engine) tautan <em>download drama korea</em> yang bertujuan mempermudah pengguna menemukan sumber-sumber yang telah beredar di internet.</p>
                    
                    <h2 class="text-xl font-bold mt-8 mb-4 text-foreground">Penyimpanan Tautan Pihak Ketiga</h2>
                    <p>Catatan penting secara hukum: <strong>DRAKORLENS sama sekali tidak mengunggah maupun menyimpan file video, subtitle (.srt/.ass), atau berkas digital apa pun ke dalam server hosting kami sendiri</strong>. Segala macam konten video drakor, film, dan tautan (links) disediakan dan di-host oleh platform file sharing publik pihak ketiga (seperti Gofile, Mega, Google Drive, Uptobox, dan lainnya) yang sama sekali tidak berafiliasi maupun terikat kontrak secara hukum dengan kami.</p>

                    <p>Oleh karenanya, DRAKORLENS terlepas dari kontrol dan pertanggungjawaban hukum atas ketersediaan layanan tersebut, legalitas material, maupun integritas konten yang disediakan situs pihak ketiga. Pengunjung sepenuhnya bertanggung jawab atas tautan yang mereka akses.</p>
                    
                    <h2 class="text-xl font-bold mt-8 mb-4 text-foreground">Kepatuhan Hak Cipta & DMCA</h2>
                    <p>Kami menjunjung tinggi hak kekayaan intelektual kreator dan mematuhi Digital Millennium Copyright Act (DMCA). Bila Anda adalah pewakilan agensi atau pemilik hak siar atas suatu tayangan televisi yang ter-indeks pada database kami dan memohon penghapusan link atau halaman, silakan kirimkan permohonan tertulis beserta dokumen bukti hak milik Anda. Kami akan merespon dan mematikan tautan laman terkait dari indeks situs secepat mungkin.</p>
                </div>
            </div>
        `;
    } else if (pageId === 'contact') {
        title = "Contact Us | DRAKORLENS";
        description = "Hubungi DRAKORLENS untuk DMCA, kerja sama, dan pertanyaan layanan.";
        html = `
            <div class="max-w-2xl mx-auto py-8 text-center px-4 sm:px-0">
                <h1 class="text-3xl font-extrabold mb-6 text-foreground tracking-tight">Contact Us</h1>
                <div class="inline-flex bg-primary/10 border border-primary/20 p-8 rounded-2xl flex-col items-center shadow-sm w-full max-w-md">
                    <i data-lucide="mail" class="w-12 h-12 text-primary mb-4"></i>
                    <p class="text-lg font-medium text-slate-800 mb-2">Punya pertanyaan, keluhan, atau DMCA Take Down Request?</p>
                    <p class="text-sm text-muted-foreground mb-4">Kirimkan email Anda langsung ke tim administrasi kami melalui:</p>
                    <a href="mailto:admin@drakorlens.com" class="text-xl sm:text-2xl font-bold text-primary hover:underline tracking-tight">admin@drakorlens.com</a>
                </div>
            </div>
        `;
    }

    contentInfo.innerHTML = html;
    updateSeo(title, description || "Informasi legal dan kontak DRAKORLENS.", null);
    
    let metaKw = document.querySelector('meta[name="keywords"]');
    if (metaKw) metaKw.setAttribute('content', `drakorlens ${pageId}, informasi situs download drakor, drama korea sub indo`);

    lucide.createIcons();
    window.scrollTo({ top: 0 });
}

// Router
function handleRoute() {
    const path = window.location.pathname;
    currentPage = getPageFromHash();
    
    if (!sidebarRendered) {
        sidebarRendered = true;
        requestAnimationFrame(() => {
            renderSidebar().catch(() => {
                sidebarRendered = false;
            });
        });
    }

    if (path.startsWith('/drama/')) {
        const slug = path.split('/')[2];
        renderDetail(slug);
    } else if (path === '/about-us') {
        renderStaticPage('about-us');
    } else if (path === '/privacy-policy') {
        renderStaticPage('privacy-policy');
    } else if (path === '/disclaimer') {
        renderStaticPage('disclaimer');
    } else if (path === '/contact') {
        renderStaticPage('contact');
    } else {
        const params = new URLSearchParams(window.location.search);
        renderHome(params.get('genre'), params.get('search'));
    }
}

function routeTo(e, path) {
    if (e) e.preventDefault();
    window.history.pushState({}, '', path);
    handleRoute();
}

// Global search handling
document.getElementById('search-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const query = document.getElementById('search-input').value.trim();
    if (query) {
        routeTo(null, `/?search=${encodeURIComponent(query)}`);
    } else {
        routeTo(null, `/`);
    }
});

// Update SEO metas
function updateSeo(title, desc, schema) {
    document.title = title;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.content = desc;
}

// Listen to Back/Forward browser buttons
window.addEventListener('popstate', handleRoute);

async function initVisitorCounter() {
    const el = document.getElementById('visitor-count');
    if (!el || !WORKER_URL) return;

    try {
        const sessionHit = sessionStorage.getItem('v_hit');
        const action = sessionHit ? 'get' : 'up';

        const res = await fetch(`${WORKER_URL}/api/visitors?action=${action}`);
        if (!res.ok) throw new Error('Visitor API failed');

        const data = await res.json();
        const count = Number(data?.count);
        if (!Number.isFinite(count)) throw new Error('Invalid visitor count');

        if (!sessionHit) {
            sessionStorage.setItem('v_hit', '1');
        }

        el.textContent = new Intl.NumberFormat('id-ID').format(count);
    } catch(e) {
        el.textContent = '-';
    }
}

// Init
document.addEventListener('DOMContentLoaded', () => {
    primeAdsConfig();
    handleRoute();
    initVisitorCounter();
});
