const CACHE_NAME = 'lavender-pwa-v58';
const CORE_ASSETS = ['./', './index.html', './manifest.json'];

// 1. 安装时逐个缓存核心文件，单个失败不影响整套离线能力
self.addEventListener('install', function(event) {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      return Promise.all(
        CORE_ASSETS.map(function(url) {
          return fetch(url, { cache: 'reload' }).then(function(resp) {
            if (resp && resp.ok) return cache.put(url, resp);
          }).catch(function() {});
        })
      );
    })
  );
});

// 2. 激活时清理旧版主缓存，保留离线 PDF 阅读器引擎缓存
self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        keys.map(function(k) {
          if (k !== CACHE_NAME && k.indexOf('lavender-pdfjs') !== 0) {
            return caches.delete(k);
          }
        })
      );
    }).then(function() {
      return self.clients.claim();
    })
  );
});

// 3. 拦截同源请求：一律「本地缓存优先秒开」，有网时后台静默拉取新版
self.addEventListener('fetch', function(event) {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // 只接管 GitHub 自身网页壳，不拦截 Google Apps Script / Drive 接口
  if (url.origin !== self.location.origin) return;

  // 打开 App 主页面：直接给本地缓存（断网 / MRT 假信号 0 秒秒开）
  if (req.mode === 'navigate') {
    const netPromise = caches.open(CACHE_NAME).then(function(cache) {
      return fetch(req).then(function(resp) {
        if (resp && resp.ok) {
          cache.put('./index.html', resp.clone());
          cache.put('./', resp.clone());
        }
        return resp;
      }).catch(function() { return null; });
    });

    event.waitUntil(netPromise);

    event.respondWith(
      caches.open(CACHE_NAME).then(function(cache) {
        return cache.match('./index.html').then(function(cached) {
          return cached || cache.match('./');
        });
      }).then(function(cached) {
        if (cached) return cached;
        return netPromise.then(function(resp) {
          return resp || new Response(
            '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div style="padding:48px 20px;text-align:center;font-family:sans-serif;color:#424ea3;"><h3>📡 尚未完成离线缓存</h3><p style="font-size:14px;color:#656b8a;margin-top:8px;">请联网打开一次并等待 3 秒，之后断网就能直接秒开。</p></div>',
            { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        });
      })
    );
    return;
  }

  // 同源静态资源（manifest、图标等）：缓存优先，后台静默更新
  const assetNetPromise = caches.open(CACHE_NAME).then(function(cache) {
    return fetch(req).then(function(resp) {
      if (resp && resp.ok) cache.put(req, resp.clone());
      return resp;
    }).catch(function() { return null; });
  });

  event.waitUntil(assetNetPromise);

  event.respondWith(
    caches.open(CACHE_NAME).then(function(cache) {
      return cache.match(req, { ignoreSearch: true });
    }).then(function(cached) {
      if (cached) return cached;
      return assetNetPromise.then(function(resp) {
        return resp || new Response('', { status: 504 });
      });
    })
  );
});
