/* BAKER TERMINAL · Service Worker
   目标：断网可用、秒开、版本可回滚。
   策略：
   - 导航请求（HTML）→ 网络优先，失败回退缓存，再失败回退 index.html
   - 静态资源（js/css/png/webmanifest）→ 陈旧先给（cache-first + 后台更新）
   - 只处理同源 GET；跨源一律放行
*/
const VERSION = 'baker-v19.21.0';
const CACHE = 'baker-' + VERSION;

const PRECACHE = [
  './',
  './index.html',
  './app.html',
  './manifest.webmanifest',
  './pwa.js',
  './alerts-style.css',
  './style.css',
  './v3.css',
  './v5.css',
  './v8.css',
  './v9.css',
  './v10.css',
  './v11.css',
  './v12.css', './v14.css', './v14.js', './v15.css', './v15.js', './v16.css', './v16.js', './v16ops.js',
  './v17.css', './data17.js', './v17.js',
  './v18.css', './data18.js', './engine18.js', './ui18.js',
  './v182.css', './data182.js', './v182.js',
  './v18b.css', './data18b.js', './engine18b.js', './ui18b.js',
  './v18c.css', './data18c.js', './engine18c.js', './ui18c.js',
  './story.html', './data18n.js', './v18n.js', './v18n.css',
  './v18s.css', './data18s.js', './engine18s.js', './ui18s.js',
  './v18f.css', './data18f.js', './engine18f.js', './ui18f.js',
  './v18k.js', './ui18k.js',
  './v19.css', './data19.js', './engine19.js', './ui19.js',
  './engine19b.js', './ui19b.js',
  './v193.css', './v193k.js', './ui193k.js', './v193.js',
  './v195.css', './data195.js', './engine195.js', './ui195.js', './v196.css', './data196.js', './engine196.js', './ui196.js', './v197.css', './engine197.js', './ui197.js', './v198.css', './engine198.js', './ui198.js', './v199.css', './engine199.js', './ui199.js', './v1100.css', './engine1100.js', './ui1100.js', './v1911.css', './data1911.js', './ui1911.js', './v1912.css',
  './story2.css', './story2-art.css', './engine-story2.js', './data-story2.js', './data-story2-art.js', './ui-story2.js', './story2-bridge.js',
  './terminal-ui.css',
  './terminal-fx.js',
  './terminal-app.js', './data1912.js', './ui1912.js',
  /* v19.18 · 价格读数去闪动（fx-price.js 由 app.html 直接引用）/ 剧情板块锁（unlock.js 只在
     ?story2=1 时由 app.html 动态注入）。两者都进预缓存：首访断网也不会退回「全开 + 闪动」。 */
  './fx-price.js', './unlock.js',
  /* 剧情 2.0 · 15 张 CG（1600x900 WebP，合计约 1.66MB；离线剧情可玩） */
  './assets/story2/cg/act1-open.webp', './assets/story2/cg/act1-turn.webp', './assets/story2/cg/act1-close.webp',
  './assets/story2/cg/act2-open.webp', './assets/story2/cg/act2-turn.webp', './assets/story2/cg/act2-close.webp',
  './assets/story2/cg/act3-open.webp', './assets/story2/cg/act3-turn.webp', './assets/story2/cg/act3-close.webp',
  './assets/story2/cg/act4-open.webp', './assets/story2/cg/act4-turn.webp', './assets/story2/cg/act4-close.webp',
  './assets/story2/cg/act5-open.webp', './assets/story2/cg/act5-turn.webp', './assets/story2/cg/act5-close.webp',
  './ef-theme.css', './ef-theme2.css', './ef-theme.js',
  './data.js',
  './data9.js',
  './data11.js',
  './data12.js',
  './engine.js',
  './engine6.js',
  './engine8.js',
  './engine9.js',
  './engine11.js',
  './engine12.js',
  './save.js',
  './ui.js',
  './ui8.js',
  './ui9.js',
  './alerts.js',
  './v10.js',
  './ui11.js',
  './ui12.js', './data13.js', './data13x.js', './data13y.js', './data13z.js', './codex.js', './codex.css', './codex.html',
  './exp-kline.html', './exp-kline-engine.js', './exp-kline-engine.css', './exp-kline-selfcheck.html',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // 单个失败不阻塞整体安装
    await Promise.all(PRECACHE.map(async (u) => {
      try { await cache.add(new Request(u, { cache: 'reload' })); } catch (err) { /* 忽略 */ }
    }));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
  if (e.data === 'CLEAR_CACHE') {
    e.waitUntil(caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))));
  }
});

function isHTML(req) {
  return req.mode === 'navigate' ||
    (req.method === 'GET' && (req.headers.get('accept') || '').includes('text/html'));
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (isHTML(req)) {
    e.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(CACHE);
        cache.put(req, fresh.clone());
        return fresh;
      } catch (err) {
        const cached = await caches.match(req);
        if (cached) return cached;
        return (await caches.match('./index.html')) || Response.error();
      }
    })());
    return;
  }

  /* 剧情 2.0 美术资源：cache-first，命中直接给；未命中请求网络，只缓存 200。
   * 其余静态资源仍走下面的陈旧先给策略；这两个分支互不影响。 */
  if (url.pathname.indexOf('/assets/story2/') !== -1) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res && res.status === 200) cache.put(req, res.clone());
        return res;
      } catch (err) {
        return (await cache.match(req)) || Response.error();
      }
    })());
    return;
  }

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req);
    const network = fetch(req).then((res) => {
      if (res && res.status === 200) cache.put(req, res.clone());
      return res;
    }).catch(() => null);
    return hit || (await network) || Response.error();
  })());
});
