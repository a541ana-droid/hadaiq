/* حدائق — عامل الخدمة للعمل الكامل بلا إنترنت (Service Worker) */
"use strict";

const STATIC_CACHE = "hadaiq-static-v11";
const DYNAMIC_CACHE = "hadaiq-dynamic-v11";
const OFFLINE_MEDIA_CACHE = "hadaiq-offline-media-v1";

const PRECACHE_URLS = [
  "/",
  "/index.html",
  "/kid/",
  "/kid/index.html",
  "/kid/styles.css",
  "/kid/app.js",
  "/kid/games.js",
  "/kid/manifest.webmanifest",
  "/assets/icons/icon-192.png",
  "/assets/icons/icon-512.png",
  "/assets/icons/icon-512-maskable.png",
  "/assets/icons/apple-touch-icon-180.png",
  "/assets/fonts/ReadexPro-Regular.ttf",
  "/assets/fonts/ReadexPro-Medium.ttf",
  "/assets/fonts/ReadexPro-SemiBold.ttf",
  "/assets/icons/phosphor-bundle.js",
  "/assets/tasks/bed.png",
  "/assets/tasks/book.png",
  "/assets/tasks/care.png",
  "/assets/tasks/help.png",
  "/assets/tasks/pray.png",
  "/assets/tasks/tidy.png",
  "/assets/tasks/water.png",
  "/assets/sprouts/0.png",
  "/assets/sprouts/1.png",
  "/assets/sprouts/2.png",
  "/assets/sprouts/3.png",
  "/assets/stories/seed-journey/story.json",
  "/assets/stories/seed-journey/p1.png",
  "/assets/stories/seed-journey/p2.png",
  "/assets/stories/seed-journey/p3.png",
  "/assets/stories/seed-journey/p4.png",
  "/assets/stories/seed-journey/p5.png",
  "/assets/stories/seed-journey/p6.png",
  "/assets/art/app-icon.png",
  "/assets/art/drawing.jpg",
  "/assets/art/garden.jpg",
  "/assets/art/hero.jpg",
  "/assets/art/nature.jpg",
  "/assets/art/night.jpg",
  "/assets/art/prayer.jpg",
  "/assets/art/quota.jpg",
  "/assets/art/science.jpg",
  "/assets/art/sea.jpg",
  "/assets/art/space.jpg",
  "/assets/art/stories.jpg",
  "/assets/world/bg_land.png",
  "/assets/world/bg_port.png",
  "/assets/world/room_theater.png",
  "/assets/world/room_stories.png",
  "/assets/world/room_beds.png",
  "/assets/world/room_playroom.jpg",
  "/assets/world/story_book.png",
  "/assets/world/sign_wide.png",
  "/assets/world/sign_small.png",
  "/assets/world/next.png",
  "/assets/world/play.png",
  "/assets/world/pause.png",
  "/assets/world/close.png",
  "/assets/world/back.png",
  "/assets/world/confirm.png",
  "/assets/world/undo.png",
  "/assets/world/logo.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(async (cache) => {
      for (const url of PRECACHE_URLS) {
        try {
          const req = new Request(url, { cache: "reload" });
          const res = await fetch(req);
          if (res && res.ok) {
            await cache.put(url, res);
          }
        } catch (_err) {
          // يتجاوز أي ملف غير متاح مؤقتاً دون إبطاء تثبيت عامل الخدمة
        }
      }
      await self.skipWaiting();
    })
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then(async (keys) => {
      const keep = new Set([STATIC_CACHE, DYNAMIC_CACHE, OFFLINE_MEDIA_CACHE]);
      await Promise.all(
        keys.map((key) => {
          if (!keep.has(key)) {
            return caches.delete(key);
          }
          return Promise.resolve(false);
        })
      );
      await self.clients.claim();
    })
  );
});

/**
 * يدعم طلبات النطاق الجزئي (HTTP Range 206) لمقاطع الفيديو المحفوظة أوفلاين
 * حتى يعمل التقديم والترجيع في عنصر <video> على أجهزة أندرويد اللوحية بلا إنترنت.
 */
async function respondFromCachedMedia(request, cachedResponse) {
  const rangeHeader = request.headers.get("range");
  if (!rangeHeader || !cachedResponse.body) {
    return cachedResponse;
  }
  const match = /^bytes=(\d+)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) {
    return cachedResponse;
  }
  try {
    const blob = await cachedResponse.blob();
    const total = blob.size;
    const start = Number(match[1]);
    const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start >= total || start > end) {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": "bytes */" + total }
      });
    }
    const sliced = blob.slice(start, end + 1);
    const contentType = cachedResponse.headers.get("Content-Type") || blob.type || "video/mp4";
    return new Response(sliced, {
      status: 206,
      statusText: "Partial Content",
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(sliced.size),
        "Content-Range": "bytes " + start + "-" + end + "/" + total,
        "Accept-Ranges": "bytes"
      }
    });
  } catch (_err) {
    return cachedResponse;
  }
}

function isStaticAssetPath(pathname) {
  return (
    pathname === "/" ||
    pathname === "/index.html" ||
    pathname === "/kid" ||
    pathname === "/kid/" ||
    pathname.startsWith("/kid/") ||
    pathname.startsWith("/assets/")
  );
}

function isBypassApiPath(pathname) {
  return (
    pathname === "/rpc" ||
    pathname === "/api/health" ||
    pathname.startsWith("/api/parent/") ||
    pathname.startsWith("/api/admin/") ||
    pathname.startsWith("/api/drive/") ||
    pathname.startsWith("/tg/")
  );
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);

  // لا نتدخل في استدعاءات المزامنة أو لوحة ولي الأمر
  if (url.origin === self.location.origin && (isBypassApiPath(url.pathname) || url.pathname.startsWith("/parent"))) {
    return;
  }

  // 1. فحص مقاطع الفيديو المحفوظة للمشاهدة بلا إنترنت أولاً
  event.respondWith(
    (async () => {
      const mediaCache = await caches.open(OFFLINE_MEDIA_CACHE);
      const cachedMedia = await mediaCache.match(request.url, { ignoreSearch: false });
      if (cachedMedia) {
        return respondFromCachedMedia(request, cachedMedia);
      }

      // 2. صفحات شاشة الطفل والملفات الثابتة (Cache-First لإقلاع فوري في وضع الطيران)
      if (url.origin === self.location.origin && isStaticAssetPath(url.pathname)) {
        const staticCache = await caches.open(STATIC_CACHE);
        let lookupUrl = url.pathname;
        if (lookupUrl === "/kid") {
          lookupUrl = "/kid/";
        }
        const cachedStatic =
          (await staticCache.match(lookupUrl, { ignoreSearch: true })) ||
          (lookupUrl === "/kid/" ? await staticCache.match("/kid/index.html", { ignoreSearch: true }) : null) ||
          (lookupUrl === "/" ? await staticCache.match("/index.html", { ignoreSearch: true }) : null);

        if (cachedStatic) {
          return cachedStatic;
        }

        try {
          const fresh = await fetch(request);
          if (fresh && fresh.ok && fresh.status === 200) {
            staticCache.put(lookupUrl, fresh.clone());
          }
          return fresh;
        } catch (_err) {
          if (request.mode === "navigate" && url.pathname.startsWith("/kid")) {
            const fallbackKid = await staticCache.match("/kid/index.html", { ignoreSearch: true });
            if (fallbackKid) return fallbackKid;
          }
          throw _err;
        }
      }

      // 3. الوسائط والقصص الإضافية (Network-First مع الرجوع إلى الكاش عند انقطاع الشبكة)
      const dynamicCache = await caches.open(DYNAMIC_CACHE);
      try {
        const networkRes = await fetch(request);
        if (networkRes && networkRes.ok && networkRes.status === 200) {
          const contentLength = Number(networkRes.headers.get("content-length") || "0");
          const cacheControl = (networkRes.headers.get("cache-control") || "").toLowerCase();
          // نخزن تلقائياً الصور والملفات الخفيفة أقل من 8 ميجابايت في الكاش الديناميكي
          if (!cacheControl.includes("no-store") && (!contentLength || contentLength < 8 * 1024 * 1024)) {
            dynamicCache.put(request, networkRes.clone());
          }
        }
        return networkRes;
      } catch (_err) {
        const cachedDyn = await dynamicCache.match(request, { ignoreSearch: false });
        if (cachedDyn) {
          return respondFromCachedMedia(request, cachedDyn);
        }
        const fallbackImg =
          request.destination === "image"
            ? await caches.match("/assets/art/nature.jpg")
            : null;
        if (fallbackImg) {
          return fallbackImg;
        }
        return new Response("الوضع بدون اتصال بالإنترنت نشط", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      }
    })()
  );
});
