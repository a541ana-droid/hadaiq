/* حدائق — محرك الألعاب الهادئة الأربعة (١٠٠٪ بلا إنترنت، بلا وجوه أو عيون، وبلا عدادات ضغط) */
(function () {
  "use strict";

  const ARABIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

  function toAr(val) {
    return String(val).replace(/\d/g, function (d) {
      return ARABIC_DIGITS[Number(d)];
    });
  }

  function shuffleArray(list) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function speakArabicCalm(text) {
    try {
      if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
        return false;
      }
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "ar-SA";
      u.rate = 0.86;
      u.pitch = 1.0;
      const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      for (let i = 0; i < voices.length; i++) {
        if (voices[i].lang && voices[i].lang.toLowerCase().indexOf("ar") === 0) {
          u.voice = voices[i];
          break;
        }
      }
      window.speechSynthesis.speak(u);
      return true;
    } catch (_e) {
      return false;
    }
  }

  function svgIcon(paths, size) {
    const s = size || 20;
    return (
      '<svg class="i-stroke" viewBox="0 0 24 24" width="' +
      s +
      '" height="' +
      s +
      '" aria-hidden="true">' +
      paths +
      "</svg>"
    );
  }

  const UI_ICONS = {
    refresh: svgIcon('<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>', 20),
    sprout: svgIcon('<path d="M12 21v-9"/><path d="M12 12c-4.5 0-7-3.2-7-6.5 3.6 0 6.2 2.2 7 6.5Z"/><path d="M12 14c4.5 0 7-3.2 7-6.5-3.6 0-6.2 2.2-7 6.5Z"/>', 20),
    spark: svgIcon('<path d="M12 3v4"/><path d="M12 17v4"/><path d="M3 12h4"/><path d="M17 12h4"/><path d="m6.3 6.3 2.8 2.8"/><path d="m14.9 14.9 2.8 2.8"/><path d="m17.7 6.3-2.8 2.8"/><path d="m9.1 14.9-2.8 2.8"/>', 20),
    speaker: svgIcon('<polygon points="11 5 6 9 3 9 3 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a9 9 0 0 1 0 12"/>', 20),
    broom: svgIcon('<path d="M5 19l6-6"/><path d="M14 4l6 6-7 7-6-6 7-7Z"/><path d="M3 21h8"/>', 20),
    save: svgIcon('<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/>', 20),
    chevronNext: svgIcon('<path d="M15 18l-6-6 6-6"/>', 20),
    star: svgIcon('<polygon points="12 3 14.9 8.9 21.4 9.8 16.7 14.4 17.8 20.9 12 17.8 6.2 20.9 7.3 14.4 2.6 9.8 9.1 8.9 12 3"/>', 20),
    stampRosette: svgIcon('<rect x="5" y="5" width="14" height="14"/><rect x="5" y="5" width="14" height="14" transform="rotate(45 12 12)"/>', 20),
    stampLeaf: svgIcon('<path d="M12 20c5-3 7-8 7-14-6 0-11 2-14 7 0 4 3 7 7 7Z"/><path d="M12 20V9"/>', 20),
    stampCrescent: svgIcon('<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5Z"/>', 20),
    stampArch: svgIcon('<path d="M5 20V11c0-4 3-7 7-8 4 1 7 4 7 8v9Z"/>', 20),
    stampWave: svgIcon('<path d="M3 10c2.5-3 5.5-3 8 0s5.5 3 8 0"/><path d="M3 16c2.5-3 5.5-3 8 0s5.5 3 8 0"/>', 20),
    stampFlower: svgIcon('<circle cx="12" cy="12" r="2.5"/><circle cx="12" cy="6" r="2.2"/><circle cx="17" cy="9.5" r="2.2"/><circle cx="17" cy="14.5" r="2.2"/><circle cx="12" cy="18" r="2.2"/><circle cx="7" cy="14.5" r="2.2"/><circle cx="7" cy="9.5" r="2.2"/>', 20)
  };

  /* ============================================================================
   * رسوم نباتية وهندسية خالية ١٠٠٪ من أي وجوه أو عيون أو شخصيات
   * ============================================================================ */
  const BOTANICAL_SVGS = {
    backPattern:
      '<svg viewBox="0 0 96 96" width="84" height="84" aria-hidden="true">' +
      '<rect x="6" y="6" width="84" height="84" rx="20" fill="#211A16" stroke="#665143" stroke-width="2.5"/>' +
      '<rect x="14" y="14" width="68" height="68" rx="14" fill="none" stroke="#4A3B31" stroke-width="1.5"/>' +
      '<polygon points="48,18 57,37 78,37 61,50 67,71 48,58 29,71 35,50 18,37 39,37" fill="none" stroke="#FF9A3C" stroke-width="2.5" stroke-linejoin="round"/>' +
      '<circle cx="48" cy="48" r="10" fill="#2A221D" stroke="#46D3B4" stroke-width="2.5"/>' +
      '<circle cx="48" cy="48" r="4" fill="#46D3B4"/>' +
      "</svg>",

    sprout:
      '<svg viewBox="0 0 96 96" width="66" height="66" aria-hidden="true">' +
      '<path d="M22 76 Q48 68 74 76" stroke="#8C6239" stroke-width="6" stroke-linecap="round" fill="none"/>' +
      '<path d="M48 73 L48 38" stroke="#46D3B4" stroke-width="5" stroke-linecap="round"/>' +
      '<path d="M48 54 C30 54 22 39 24 30 C36 30 46 41 48 54 Z" fill="#46D3B4"/>' +
      '<path d="M48 45 C66 45 74 30 72 21 C60 21 50 32 48 45 Z" fill="#7ED957"/>' +
      "</svg>",

    lantern:
      '<svg viewBox="0 0 96 96" width="66" height="66" aria-hidden="true">' +
      '<circle cx="48" cy="15" r="5" fill="none" stroke="#FF9A3C" stroke-width="3"/>' +
      '<polygon points="48,20 64,32 32,32" fill="#FF9A3C"/>' +
      '<polygon points="34,32 62,32 67,68 29,68" fill="#3A2818" stroke="#FF9A3C" stroke-width="3"/>' +
      '<circle cx="48" cy="50" r="10" fill="#FFC94A"/>' +
      '<rect x="28" y="68" width="40" height="8" rx="4" fill="#FF9A3C"/>' +
      "</svg>",

    book:
      '<svg viewBox="0 0 96 96" width="66" height="66" aria-hidden="true">' +
      '<path d="M16 26 Q32 20 48 28 L48 74 Q32 66 16 72 Z" fill="#5BB8FF" stroke="#FFF4E6" stroke-width="2.5"/>' +
      '<path d="M80 26 Q64 20 48 28 L48 74 Q64 66 80 72 Z" fill="#3B8ED0" stroke="#FFF4E6" stroke-width="2.5"/>' +
      '<line x1="24" y1="39" x2="41" y2="42" stroke="#FFF4E6" stroke-width="2.5" stroke-linecap="round"/>' +
      '<line x1="24" y1="50" x2="41" y2="53" stroke="#FFF4E6" stroke-width="2.5" stroke-linecap="round"/>' +
      '<line x1="55" y1="42" x2="72" y2="39" stroke="#FFF4E6" stroke-width="2.5" stroke-linecap="round"/>' +
      '<line x1="55" y1="53" x2="72" y2="50" stroke="#FFF4E6" stroke-width="2.5" stroke-linecap="round"/>' +
      "</svg>",

    raindrop:
      '<svg viewBox="0 0 96 96" width="66" height="66" aria-hidden="true">' +
      '<path d="M48 16 C48 16 24 46 24 62 A24 24 0 0 0 72 62 C72 46 48 16 48 16 Z" fill="#5BB8FF" stroke="#BCE3FF" stroke-width="2.5"/>' +
      '<path d="M37 56 A12 12 0 0 0 46 72" stroke="#FFF4E6" stroke-width="3" stroke-linecap="round" fill="none"/>' +
      "</svg>",

    crescent:
      '<svg viewBox="0 0 96 96" width="66" height="66" aria-hidden="true">' +
      '<path d="M58 18 A28 28 0 1 0 76 66 A22 22 0 1 1 58 18 Z" fill="#FFC94A"/>' +
      '<polygon points="68,26 71,34 79,34 73,39 75,47 68,42 61,47 63,39 57,34 65,34" fill="#FF9A3C"/>' +
      "</svg>",

    flower:
      '<svg viewBox="0 0 96 96" width="66" height="66" aria-hidden="true">' +
      '<line x1="48" y1="52" x2="48" y2="84" stroke="#46D3B4" stroke-width="5" stroke-linecap="round"/>' +
      '<circle cx="48" cy="26" r="12" fill="#FF7A9C"/>' +
      '<circle cx="65" cy="36" r="12" fill="#FF7A9C"/>' +
      '<circle cx="65" cy="54" r="12" fill="#FF7A9C"/>' +
      '<circle cx="48" cy="64" r="12" fill="#FF7A9C"/>' +
      '<circle cx="31" cy="54" r="12" fill="#FF7A9C"/>' +
      '<circle cx="31" cy="36" r="12" fill="#FF7A9C"/>' +
      '<circle cx="48" cy="45" r="11" fill="#FFC94A"/>' +
      "</svg>",

    tree:
      '<svg viewBox="0 0 96 96" width="84" height="84" aria-hidden="true">' +
      '<rect x="42" y="54" width="12" height="28" rx="4" fill="#9C6B43"/>' +
      '<circle cx="48" cy="34" r="20" fill="#46D3B4"/>' +
      '<circle cx="33" cy="46" r="15" fill="#38B599"/>' +
      '<circle cx="63" cy="46" r="15" fill="#38B599"/>' +
      '<circle cx="41" cy="31" r="4" fill="#FF9A3C"/>' +
      '<circle cx="56" cy="38" r="4" fill="#FF9A3C"/>' +
      '<circle cx="48" cy="48" r="4" fill="#FFC94A"/>' +
      "</svg>",

    palm:
      '<svg viewBox="0 0 96 96" width="84" height="84" aria-hidden="true">' +
      '<path d="M44 82 Q48 56 46 36 L53 36 Q55 56 52 82 Z" fill="#A67449"/>' +
      '<path d="M49 36 C34 22 18 28 14 38 C26 36 38 37 49 36 Z" fill="#46D3B4"/>' +
      '<path d="M49 36 C64 22 80 28 84 38 C72 36 60 37 49 36 Z" fill="#46D3B4"/>' +
      '<path d="M49 36 C36 14 22 14 18 22 C30 24 40 29 49 36 Z" fill="#7ED957"/>' +
      '<path d="M49 36 C62 14 76 14 80 22 C68 24 58 29 49 36 Z" fill="#7ED957"/>' +
      '<circle cx="43" cy="41" r="3.5" fill="#FF9A3C"/>' +
      '<circle cx="55" cy="41" r="3.5" fill="#FF9A3C"/>' +
      "</svg>",

    cloud:
      '<svg viewBox="0 0 96 96" width="84" height="84" aria-hidden="true">' +
      '<path d="M26 62 H70 A14 14 0 0 0 72 35 A19 19 0 0 0 36 31 A15 15 0 0 0 26 62 Z" fill="#BCE3FF"/>' +
      '<path d="M20 72 Q48 67 76 72" stroke="#5BB8FF" stroke-width="4" stroke-linecap="round" fill="none"/>' +
      "</svg>",

    rainScene:
      '<svg viewBox="0 0 96 96" width="84" height="84" aria-hidden="true">' +
      '<path d="M24 48 H70 A12 12 0 0 0 71 25 A17 17 0 0 0 37 22 A13 13 0 0 0 24 48 Z" fill="#8CCBFF"/>' +
      '<line x1="32" y1="56" x2="28" y2="72" stroke="#5BB8FF" stroke-width="4" stroke-linecap="round"/>' +
      '<line x1="48" y1="58" x2="44" y2="76" stroke="#46D3B4" stroke-width="4" stroke-linecap="round"/>' +
      '<line x1="64" y1="56" x2="60" y2="72" stroke="#5BB8FF" stroke-width="4" stroke-linecap="round"/>' +
      "</svg>"
  };

  /* ============================================================================
   * ١. لعبة «بستان الذاكرة» (memory-orchard)
   * ============================================================================ */
  function mountMemoryOrchard(container, callbacks) {
    const ALL_ITEMS = [
      { key: "sprout", label: "برعم", svg: BOTANICAL_SVGS.sprout },
      { key: "lantern", label: "فانوس", svg: BOTANICAL_SVGS.lantern },
      { key: "book", label: "كتاب", svg: BOTANICAL_SVGS.book },
      { key: "raindrop", label: "قطرة", svg: BOTANICAL_SVGS.raindrop },
      { key: "crescent", label: "هلال", svg: BOTANICAL_SVGS.crescent },
      { key: "flower", label: "زهرة", svg: BOTANICAL_SVGS.flower }
    ];

    let cardCount = 6;
    let deck = [];
    let firstIdx = null;
    let lockBoard = false;
    let compareTimer = null;
    let completedOnce = false;

    function buildDeck(count) {
      cardCount = count;
      firstIdx = null;
      lockBoard = false;
      completedOnce = false;
      if (compareTimer) {
        clearTimeout(compareTimer);
        compareTimer = null;
      }
      const pairCount = count === 12 ? 6 : 3;
      const chosen = shuffleArray(ALL_ITEMS).slice(0, pairCount);
      const doubled = [];
      chosen.forEach(function (item, idx) {
        doubled.push({ id: idx * 2, key: item.key, label: item.label, svg: item.svg, flipped: false, matched: false });
        doubled.push({ id: idx * 2 + 1, key: item.key, label: item.label, svg: item.svg, flipped: false, matched: false });
      });
      deck = shuffleArray(doubled);
      render();
    }

    function onCardTap(index) {
      if (lockBoard) return;
      const card = deck[index];
      if (!card || card.flipped || card.matched) return;

      card.flipped = true;
      if (firstIdx === null) {
        firstIdx = index;
        render();
        return;
      }

      const prevCard = deck[firstIdx];
      render();

      if (prevCard.key === card.key) {
        prevCard.matched = true;
        card.matched = true;
        firstIdx = null;
        const allMatched = deck.every(function (c) {
          return c.matched;
        });
        if (allMatched && !completedOnce) {
          completedOnce = true;
          if (callbacks && typeof callbacks.onRoundComplete === "function") {
            callbacks.onRoundComplete("memory-orchard");
          }
        }
        render();
      } else {
        lockBoard = true;
        const prevIndex = firstIdx;
        firstIdx = null;
        compareTimer = setTimeout(function () {
          deck[prevIndex].flipped = false;
          deck[index].flipped = false;
          lockBoard = false;
          render();
        }, 720);
      }
    }

    function render() {
      const matchedPairs = deck.filter(function (c) {
        return c.matched;
      }).length / 2;
      const totalPairs = deck.length / 2;
      const allDone = matchedPairs === totalPairs && totalPairs > 0;

      let html =
        '<div class="game-toolbar">' +
        '<div class="filter-pills-row" style="margin-bottom:0">' +
        '<button type="button" class="filter-pill ' + (cardCount === 6 ? "is-active" : "") + '" data-level="6">٦ بطاقات</button>' +
        '<button type="button" class="filter-pill ' + (cardCount === 12 ? "is-active" : "") + '" data-level="12">١٢ بطاقة</button>' +
        "</div>" +
        '<div style="display:flex;align-items:center;gap:0.85rem;flex-wrap:wrap">' +
        '<span class="game-counter-text">الأزواج المكتشفة: ' + toAr(matchedPairs) + " من " + toAr(totalPairs) + "</span>" +
        '<button type="button" class="kid-btn kid-btn-surface" data-action="restart">' +
        UI_ICONS.refresh +
        "<span>جولة جديدة</span></button>" +
        "</div>" +
        "</div>";

      if (allDone) {
        html +=
          '<div class="game-celebration-banner">' +
          '<span style="display:inline-flex;align-items:center;gap:0.5rem">' +
          UI_ICONS.stampFlower +
          "<span>ما شاء الله! تفتّحت جميع بطاقات بستان الذاكرة بهدوء.</span></span>" +
          '<button type="button" class="kid-btn kid-btn-done" data-action="restart">' +
          UI_ICONS.sprout +
          "<span>جولة جديدة</span></button>" +
          "</div>";
      }

      html += '<div class="memory-grid ' + (cardCount === 12 ? "cards-12" : "cards-6") + '">';
      deck.forEach(function (card, idx) {
        const revealed = card.flipped || card.matched;
        const stateCls = card.matched ? "is-matched" : card.flipped ? "is-flipped" : "";
        html +=
          '<button type="button" class="memory-card-btn ' +
          stateCls +
          '" data-idx="' +
          idx +
          '" aria-label="' +
          (revealed ? card.label : "بطاقة مغلقة رقم " + toAr(idx + 1)) +
          '">' +
          (revealed
            ? card.svg + '<span class="memory-card-label">' + card.label + "</span>"
            : BOTANICAL_SVGS.backPattern) +
          "</button>";
      });
      html += "</div>";

      container.innerHTML = html;

      const levelBtns = container.querySelectorAll("[data-level]");
      for (let i = 0; i < levelBtns.length; i++) {
        levelBtns[i].addEventListener("click", function () {
          buildDeck(Number(this.getAttribute("data-level")));
        });
      }

      const restartBtns = container.querySelectorAll('[data-action="restart"]');
      for (let i = 0; i < restartBtns.length; i++) {
        restartBtns[i].addEventListener("click", function () {
          buildDeck(cardCount);
        });
      }

      const cardBtns = container.querySelectorAll("[data-idx]");
      for (let i = 0; i < cardBtns.length; i++) {
        cardBtns[i].addEventListener("click", function () {
          onCardTap(Number(this.getAttribute("data-idx")));
        });
      }
    }

    buildDeck(6);

    return function cleanup() {
      if (compareTimer) clearTimeout(compareTimer);
    };
  }

  /* ============================================================================
   * ٢. لعبة «مرسم الألوان والزخارف» (calm-canvas) — مع حفظ حتى ١٢ لوحة أوفلاين
   * ============================================================================ */
  const DRAWINGS_DB_NAME = "hadaiq_drawings_db";
  const DRAWINGS_STORE = "drawings";
  const DRAWINGS_LS_KEY = "hadaiq_kid_drawings_v1";
  const MAX_SAVED_DRAWINGS = 12;

  function openDrawingsDB() {
    return new Promise(function (resolve, reject) {
      if (!("indexedDB" in window)) {
        reject(new Error("no_idb"));
        return;
      }
      const req = window.indexedDB.open(DRAWINGS_DB_NAME, 1);
      req.onupgradeneeded = function (e) {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(DRAWINGS_STORE)) {
          db.createObjectStore(DRAWINGS_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = function () {
        resolve(req.result);
      };
      req.onerror = function () {
        reject(req.error || new Error("idb_err"));
      };
    });
  }

  async function loadSavedDrawings() {
    try {
      const db = await openDrawingsDB();
      return await new Promise(function (resolve, reject) {
        const tx = db.transaction(DRAWINGS_STORE, "readonly");
        const store = tx.objectStore(DRAWINGS_STORE);
        const req = store.getAll();
        req.onsuccess = function () {
          const items = Array.isArray(req.result) ? req.result : [];
          items.sort(function (a, b) {
            return b.createdAt - a.createdAt;
          });
          db.close();
          resolve(items);
        };
        req.onerror = function () {
          db.close();
          reject(req.error);
        };
      });
    } catch (_err) {
      try {
        const raw = localStorage.getItem(DRAWINGS_LS_KEY);
        return raw ? JSON.parse(raw) : [];
      } catch (_e2) {
        return [];
      }
    }
  }

  async function saveDrawingEntry(dataUrl, labelAr) {
    const existing = await loadSavedDrawings();
    const entry = {
      id: "art_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      dataUrl: dataUrl,
      labelAr: labelAr,
      createdAt: Date.now()
    };
    const updated = [entry].concat(existing).slice(0, MAX_SAVED_DRAWINGS);

    try {
      const db = await openDrawingsDB();
      await new Promise(function (resolve, reject) {
        const tx = db.transaction(DRAWINGS_STORE, "readwrite");
        const store = tx.objectStore(DRAWINGS_STORE);
        store.clear();
        updated.forEach(function (item) {
          store.put(item);
        });
        tx.oncomplete = function () {
          db.close();
          resolve(true);
        };
        tx.onerror = function () {
          db.close();
          reject(tx.error);
        };
      });
      return updated;
    } catch (_err) {
      try {
        localStorage.setItem(DRAWINGS_LS_KEY, JSON.stringify(updated));
      } catch (_e2) {
        // تتجاهل في حال امتلاء التخزين المحلي
      }
      return updated;
    }
  }

  async function deleteDrawingEntry(id) {
    const existing = await loadSavedDrawings();
    const filtered = existing.filter(function (item) {
      return item.id !== id;
    });
    try {
      const db = await openDrawingsDB();
      await new Promise(function (resolve, reject) {
        const tx = db.transaction(DRAWINGS_STORE, "readwrite");
        const store = tx.objectStore(DRAWINGS_STORE);
        store.delete(id);
        tx.oncomplete = function () {
          db.close();
          resolve(true);
        };
        tx.onerror = function () {
          db.close();
          reject(tx.error);
        };
      });
    } catch (_err) {
      try {
        localStorage.setItem(DRAWINGS_LS_KEY, JSON.stringify(filtered));
      } catch (_e2) {
        // تتجاهل بأمان
      }
    }
    return filtered;
  }

  function drawGeometricStamp(ctx, stampKey, x, y, color, sizeRadius) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 3;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    const r = sizeRadius;

    if (stampKey === "rosette") {
      for (let rot = 0; rot < 2; rot++) {
        ctx.save();
        ctx.rotate((rot * Math.PI) / 4);
        ctx.strokeRect(-r * 0.68, -r * 0.68, r * 1.36, r * 1.36);
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
    } else if (stampKey === "leaf") {
      ctx.beginPath();
      ctx.moveTo(0, r);
      ctx.quadraticCurveTo(-r * 0.9, 0, 0, -r);
      ctx.quadraticCurveTo(r * 0.9, 0, 0, r);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, r);
      ctx.lineTo(0, -r * 0.85);
      ctx.moveTo(0, r * 0.25);
      ctx.lineTo(-r * 0.36, -r * 0.05);
      ctx.moveTo(0, -r * 0.15);
      ctx.lineTo(r * 0.36, -r * 0.42);
      ctx.stroke();
    } else if (stampKey === "crescent") {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.85, 0.35 * Math.PI, 1.85 * Math.PI, false);
      ctx.arc(r * 0.32, -r * 0.12, r * 0.68, 1.78 * Math.PI, 0.45 * Math.PI, true);
      ctx.closePath();
      ctx.fill();
    } else if (stampKey === "arch") {
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, r * 0.85);
      ctx.lineTo(-r * 0.72, -r * 0.05);
      ctx.quadraticCurveTo(-r * 0.72, -r * 0.78, 0, -r * 0.95);
      ctx.quadraticCurveTo(r * 0.72, -r * 0.78, r * 0.72, -r * 0.05);
      ctx.lineTo(r * 0.72, r * 0.85);
      ctx.closePath();
      ctx.stroke();
    } else if (stampKey === "wave") {
      for (let dy = -6; dy <= 6; dy += 12) {
        ctx.beginPath();
        ctx.moveTo(-r, dy);
        ctx.quadraticCurveTo(-r * 0.5, dy - r * 0.48, 0, dy);
        ctx.quadraticCurveTo(r * 0.5, dy + r * 0.48, r, dy);
        ctx.stroke();
      }
    } else if (stampKey === "flower") {
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI) / 3;
        const px = Math.cos(ang) * r * 0.52;
        const py = Math.sin(ang) * r * 0.52;
        ctx.beginPath();
        ctx.arc(px, py, r * 0.36, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function mountCalmCanvas(container, callbacks) {
    const COLORS = [
      { hex: "#FFF4E6", name: "حليبي دافئ" },
      { hex: "#FF9A3C", name: "عنبري مشرق" },
      { hex: "#FFC94A", name: "ذهبي شمسي" },
      { hex: "#46D3B4", name: "فيروزي الندى" },
      { hex: "#5BB8FF", name: "سماوي صافٍ" },
      { hex: "#FF7A9C", name: "وردي الزهر" },
      { hex: "#A682FF", name: "بنفسجي الخزامى" },
      { hex: "#7ED957", name: "أخضر البراعم" }
    ];

    const BRUSHES = [
      { id: "thin", size: 4, label: "قلم رفيع" },
      { id: "mid", size: 10, label: "ريشة متوسطة" },
      { id: "wide", size: 20, label: "ريشة عريضة" },
      { id: "eraser", size: 26, label: "ممحاة" }
    ];

    const STAMPS = [
      { id: "rosette", label: "نجمة ثمانية", icon: UI_ICONS.stampRosette },
      { id: "leaf", label: "ورقة شجر", icon: UI_ICONS.stampLeaf },
      { id: "crescent", label: "هلال", icon: UI_ICONS.stampCrescent },
      { id: "arch", label: "قوس معماري", icon: UI_ICONS.stampArch },
      { id: "wave", label: "موجة", icon: UI_ICONS.stampWave },
      { id: "flower", label: "زهرة", icon: UI_ICONS.stampFlower }
    ];

    const PAPER_BG = "#1E1713";
    let activeColor = COLORS[1].hex;
    let activeMode = "mid";
    let clearArmed = false;
    let clearTimer = null;
    let isDrawing = false;
    let lastPt = null;
    let savedList = [];

    const clearLabelHtml = UI_ICONS.broom + "<span>مسح اللوحة</span>";

    container.innerHTML =
      '<div class="canvas-studio-layout">' +
      '<div class="canvas-tools-panel">' +
      '<div class="palette-row" id="cc-palette-row"></div>' +
      '<div class="stamps-row" id="cc-tools-row"></div>' +
      "</div>" +
      '<div class="drawing-board-wrap">' +
      '<canvas id="cc-canvas" class="calm-drawing-canvas"></canvas>' +
      "</div>" +
      '<div class="game-toolbar">' +
      '<span id="cc-status" class="status-pill">اختر لوناً أو ختم زخرفة وارسم بهدوء</span>' +
      '<div style="display:flex;gap:0.6rem;flex-wrap:wrap">' +
      '<button type="button" id="cc-clear-btn" class="kid-btn kid-btn-secondary">' +
      clearLabelHtml +
      "</button>" +
      '<button type="button" id="cc-save-btn" class="kid-btn kid-btn-done">' +
      UI_ICONS.save +
      "<span>حفظ لوحتي</span></button>" +
      "</div>" +
      "</div>" +
      "<div>" +
      '<h3 style="margin:0.2rem 0 0.6rem;font-size:1.05rem;color:var(--text-2)">لوحاتي المحفوظة بلا إنترنت (حتى ١٢ لوحة)</h3>' +
      '<div id="cc-gallery" class="saved-gallery-strip"></div>' +
      "</div>" +
      "</div>";

    const canvas = container.querySelector("#cc-canvas");
    const ctx = canvas.getContext("2d");
    const paletteRow = container.querySelector("#cc-palette-row");
    const toolsRow = container.querySelector("#cc-tools-row");
    const statusEl = container.querySelector("#cc-status");
    const clearBtn = container.querySelector("#cc-clear-btn");
    const saveBtn = container.querySelector("#cc-save-btn");
    const galleryEl = container.querySelector("#cc-gallery");

    function initCanvasResolution() {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(300, Math.floor(rect.width));
      const h = Math.max(260, Math.floor(rect.height));
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = PAPER_BG;
      ctx.fillRect(0, 0, w, h);
    }

    function getCanvasCoords(evt) {
      const rect = canvas.getBoundingClientRect();
      let clientX = evt.clientX;
      let clientY = evt.clientY;
      if (evt.touches && evt.touches.length > 0) {
        clientX = evt.touches[0].clientX;
        clientY = evt.touches[0].clientY;
      } else if (evt.changedTouches && evt.changedTouches.length > 0) {
        clientX = evt.changedTouches[0].clientX;
        clientY = evt.changedTouches[0].clientY;
      }
      return {
        x: clientX - rect.left,
        y: clientY - rect.top
      };
    }

    function renderControls() {
      let pHtml = "";
      COLORS.forEach(function (c) {
        const sel = c.hex === activeColor ? "is-selected" : "";
        pHtml +=
          '<button type="button" class="color-swatch-btn ' +
          sel +
          '" style="background-color:' +
          c.hex +
          '" data-color="' +
          c.hex +
          '" aria-label="لون ' +
          c.name +
          '"></button>';
      });
      paletteRow.innerHTML = pHtml;

      let tHtml = "";
      BRUSHES.forEach(function (b) {
        const sel = activeMode === b.id ? "is-selected" : "";
        tHtml +=
          '<button type="button" class="tool-chip-btn ' +
          sel +
          '" data-mode="' +
          b.id +
          '">' +
          b.label +
          "</button>";
      });
      STAMPS.forEach(function (s) {
        const modeId = "stamp:" + s.id;
        const sel = activeMode === modeId ? "is-selected" : "";
        tHtml +=
          '<button type="button" class="tool-chip-btn ' +
          sel +
          '" data-mode="' +
          modeId +
          '">' +
          s.icon +
          "<span>" +
          s.label +
          "</span></button>";
      });
      toolsRow.innerHTML = tHtml;

      const colorBtns = paletteRow.querySelectorAll("[data-color]");
      for (let i = 0; i < colorBtns.length; i++) {
        colorBtns[i].addEventListener("click", function () {
          activeColor = this.getAttribute("data-color");
          if (activeMode === "eraser") {
            activeMode = "mid";
          }
          renderControls();
        });
      }

      const modeBtns = toolsRow.querySelectorAll("[data-mode]");
      for (let i = 0; i < modeBtns.length; i++) {
        modeBtns[i].addEventListener("click", function () {
          activeMode = this.getAttribute("data-mode");
          if (activeMode.indexOf("stamp:") === 0) {
            statusEl.textContent = "المس اللوحة لطباعة الزخرفة المختارة";
          } else if (activeMode === "eraser") {
            statusEl.textContent = "الممحاة نشطة لتعديل الرسم بلطف";
          } else {
            statusEl.textContent = "اسحب بإصبعك على اللوحة للرسم";
          }
          renderControls();
        });
      }
    }

    function renderGallery() {
      if (!savedList.length) {
        galleryEl.innerHTML =
          '<div class="status-pill" style="grid-column:1/-1;justify-content:center">لا توجد لوحات محفوظة بعد — ارسم لوحتك الأولى واضغط «حفظ لوحتي»</div>';
        return;
      }
      let gHtml = "";
      savedList.forEach(function (item, idx) {
        gHtml +=
          '<div class="saved-art-card">' +
          '<img class="saved-art-thumb" src="' +
          item.dataUrl +
          '" data-load-idx="' +
          idx +
          '" alt="لوحة محفوظة رقم ' +
          toAr(idx + 1) +
          '">' +
          '<div class="saved-art-bar">' +
          '<button type="button" class="saved-art-mini-btn" data-load-idx="' +
          idx +
          '">فتح</button>' +
          '<button type="button" class="saved-art-mini-btn" data-del-id="' +
          item.id +
          '">حذف</button>' +
          "</div>" +
          "</div>";
      });
      galleryEl.innerHTML = gHtml;

      const loadBtns = galleryEl.querySelectorAll("[data-load-idx]");
      for (let i = 0; i < loadBtns.length; i++) {
        loadBtns[i].addEventListener("click", function () {
          const item = savedList[Number(this.getAttribute("data-load-idx"))];
          if (!item) return;
          const img = new Image();
          img.onload = function () {
            const rect = canvas.getBoundingClientRect();
            ctx.fillStyle = PAPER_BG;
            ctx.fillRect(0, 0, rect.width, rect.height);
            ctx.drawImage(img, 0, 0, rect.width, rect.height);
            statusEl.textContent = "تم فتح اللوحة المحفوظة على المرسم";
          };
          img.src = item.dataUrl;
        });
      }

      const delBtns = galleryEl.querySelectorAll("[data-del-id]");
      for (let i = 0; i < delBtns.length; i++) {
        delBtns[i].addEventListener("click", async function () {
          const id = this.getAttribute("data-del-id");
          savedList = await deleteDrawingEntry(id);
          renderGallery();
          statusEl.textContent = "حُذفت اللوحة من المعرض";
        });
      }
    }

    function getBrushWidth() {
      for (let i = 0; i < BRUSHES.length; i++) {
        if (BRUSHES[i].id === activeMode) return BRUSHES[i].size;
      }
      return 10;
    }

    function handleStart(evt) {
      evt.preventDefault();
      const pt = getCanvasCoords(evt);
      if (activeMode.indexOf("stamp:") === 0) {
        const stampKey = activeMode.slice(6);
        drawGeometricStamp(ctx, stampKey, pt.x, pt.y, activeColor, 34);
        return;
      }
      isDrawing = true;
      lastPt = pt;
      ctx.beginPath();
      ctx.fillStyle = activeMode === "eraser" ? PAPER_BG : activeColor;
      ctx.arc(pt.x, pt.y, getBrushWidth() / 2, 0, Math.PI * 2);
      ctx.fill();
    }

    function handleMove(evt) {
      if (!isDrawing || !lastPt) return;
      evt.preventDefault();
      const pt = getCanvasCoords(evt);
      ctx.beginPath();
      ctx.moveTo(lastPt.x, lastPt.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.strokeStyle = activeMode === "eraser" ? PAPER_BG : activeColor;
      ctx.lineWidth = getBrushWidth();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();
      lastPt = pt;
    }

    function handleEnd() {
      isDrawing = false;
      lastPt = null;
    }

    if ("PointerEvent" in window) {
      canvas.addEventListener("pointerdown", handleStart);
      canvas.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleEnd);
      window.addEventListener("pointercancel", handleEnd);
    } else {
      canvas.addEventListener("touchstart", handleStart, { passive: false });
      canvas.addEventListener("touchmove", handleMove, { passive: false });
      window.addEventListener("touchend", handleEnd);
      canvas.addEventListener("mousedown", handleStart);
      canvas.addEventListener("mousemove", handleMove);
      window.addEventListener("mouseup", handleEnd);
    }

    clearBtn.addEventListener("click", function () {
      if (!clearArmed) {
        clearArmed = true;
        clearBtn.textContent = "تأكيد مسح اللوحة؟";
        clearTimer = setTimeout(function () {
          clearArmed = false;
          clearBtn.innerHTML = clearLabelHtml;
        }, 3500);
        return;
      }
      clearArmed = false;
      if (clearTimer) clearTimeout(clearTimer);
      clearBtn.innerHTML = clearLabelHtml;
      const rect = canvas.getBoundingClientRect();
      ctx.fillStyle = PAPER_BG;
      ctx.fillRect(0, 0, rect.width, rect.height);
      statusEl.textContent = "تم تنظيف اللوحة لبدء رسمة جديدة";
    });

    saveBtn.addEventListener("click", async function () {
      try {
        const dataUrl = canvas.toDataURL("image/png");
        const now = new Date();
        const labelAr = "لوحة " + toAr(now.getHours() % 12 || 12) + ":" + toAr(String(now.getMinutes()).padStart(2, "0"));
        savedList = await saveDrawingEntry(dataUrl, labelAr);
        renderGallery();
        statusEl.textContent = "حُفظت لوحتك في معرضك بلا إنترنت (" + toAr(savedList.length) + " من ١٢)";
        if (callbacks && typeof callbacks.onRoundComplete === "function") {
          callbacks.onRoundComplete("calm-canvas");
        }
      } catch (_err) {
        statusEl.textContent = "تعذر حفظ اللوحة في ذاكرة الجهاز";
      }
    });

    requestAnimationFrame(function () {
      initCanvasResolution();
    });
    renderControls();
    loadSavedDrawings().then(function (items) {
      savedList = items;
      renderGallery();
    });

    return function cleanup() {
      if (clearTimer) clearTimeout(clearTimer);
      if ("PointerEvent" in window) {
        window.removeEventListener("pointerup", handleEnd);
        window.removeEventListener("pointercancel", handleEnd);
      } else {
        window.removeEventListener("touchend", handleEnd);
        window.removeEventListener("mouseup", handleEnd);
      }
    };
  }

  /* ============================================================================
   * ٣. لعبة «حديقة الحروف والكلمات» (arabic-garden)
   * ============================================================================ */
  function mountArabicGarden(container, callbacks) {
    const WORDS = [
      {
        letters: ["ش", "ج", "ر", "ة"],
        vowelized: "شَجَرَةٌ",
        clue: "تَمنَحُنا الظِّلَّ والثَّمَرَ الطَّيِّبَ في البُستانِ.",
        svg: BOTANICAL_SVGS.tree
      },
      {
        letters: ["م", "ط", "ر"],
        vowelized: "مَطَرٌ",
        clue: "يَنزِلُ مِنَ السَّحابِ فَيَسقي الأَرضَ والزَّرعَ.",
        svg: BOTANICAL_SVGS.rainScene
      },
      {
        letters: ["ك", "ت", "ا", "ب"],
        vowelized: "كِتابٌ",
        clue: "نَقرَأُ فيهِ الحِكاياتِ المُمتِعَةَ والعُلومَ النّافِعَةَ.",
        svg: BOTANICAL_SVGS.book
      },
      {
        letters: ["ق", "م", "ر"],
        vowelized: "قَمَرٌ",
        clue: "يُنيرُ السَّماءَ بِضَوئِهِ الهادِئِ في اللَّيلِ.",
        svg: BOTANICAL_SVGS.crescent
      },
      {
        letters: ["ز", "ه", "ر", "ة"],
        vowelized: "زَهرَةٌ",
        clue: "تَتَفَتَّحُ في الرَّبيعِ بِأَلوانٍ زاهِيَةٍ وعِطرٍ جَميلٍ.",
        svg: BOTANICAL_SVGS.flower
      },
      {
        letters: ["ن", "خ", "ل", "ة"],
        vowelized: "نَخلَةٌ",
        clue: "شَجَرَةٌ عَرَبِيَّةٌ شامِخَةٌ تُعطينا التَّمرَ الحُلوَ.",
        svg: BOTANICAL_SVGS.palm
      },
      {
        letters: ["س", "ح", "ا", "ب"],
        vowelized: "سَحابٌ",
        clue: "يَسبَحُ عالِياً في السَّماءِ ويَحمِلُ قَطَراتِ الماءِ.",
        svg: BOTANICAL_SVGS.cloud
      },
      {
        letters: ["ف", "ا", "ن", "و", "س"],
        vowelized: "فانوسٌ",
        clue: "مِصباحٌ دافِئٌ يُنيرُ أُمسياتِ البَيتِ.",
        svg: BOTANICAL_SVGS.lantern
      }
    ];

    let wordIndex = 0;
    let scrambledTiles = [];
    let chosenTileIndices = [];
    let hintedTileIdx = -1;
    let gentleFeedback = "اضغط الحروف بالترتيب من اليمين إلى اليسار لتنمو النبتة";

    function loadWord(idx) {
      wordIndex = ((idx % WORDS.length) + WORDS.length) % WORDS.length;
      const w = WORDS[wordIndex];
      const base = w.letters.map(function (ch, i) {
        return { ch: ch, origIdx: i };
      });
      scrambledTiles = shuffleArray(base);
      if (
        scrambledTiles.every(function (t, i) {
          return t.ch === w.letters[i];
        }) &&
        scrambledTiles.length > 1
      ) {
        const first = scrambledTiles[0];
        scrambledTiles[0] = scrambledTiles[scrambledTiles.length - 1];
        scrambledTiles[scrambledTiles.length - 1] = first;
      }
      chosenTileIndices = [];
      hintedTileIdx = -1;
      gentleFeedback = "اضغط الحروف بالترتيب من اليمين إلى اليسار لتنمو النبتة";
      render();
    }

    function computeSproutStage(filledCount, totalCount) {
      if (filledCount === 0) return 0;
      if (filledCount >= totalCount) return 3;
      const ratio = filledCount / totalCount;
      return ratio >= 0.55 ? 2 : 1;
    }

    function onTileTap(tileIdx) {
      if (chosenTileIndices.indexOf(tileIdx) !== -1) return;
      const w = WORDS[wordIndex];
      const expectedLetter = w.letters[chosenTileIndices.length];
      const tappedLetter = scrambledTiles[tileIdx].ch;

      if (tappedLetter === expectedLetter) {
        chosenTileIndices.push(tileIdx);
        hintedTileIdx = -1;
        if (chosenTileIndices.length === w.letters.length) {
          gentleFeedback = "أحسنت! أزهرت كلمة «" + w.vowelized + "» في بستانك.";
          speakArabicCalm(w.vowelized);
          if (callbacks && typeof callbacks.onRoundComplete === "function") {
            callbacks.onRoundComplete("arabic-garden");
          }
        } else {
          gentleFeedback = "حرف صحيح! أكمل الحرف التالي بهدوء.";
        }
      } else {
        gentleFeedback = "جرّب حرفاً آخر يبدأ به الموضع الحالي، أو اطلب تلميحاً لطيفاً.";
      }
      render();
    }

    function onUndoLast() {
      if (chosenTileIndices.length === 0) return;
      const w = WORDS[wordIndex];
      if (chosenTileIndices.length === w.letters.length) return;
      chosenTileIndices.pop();
      hintedTileIdx = -1;
      gentleFeedback = "تم إرجاع الحرف الأخير لتختار براحتك.";
      render();
    }

    function onHint() {
      const w = WORDS[wordIndex];
      if (chosenTileIndices.length >= w.letters.length) return;
      const expectedLetter = w.letters[chosenTileIndices.length];
      for (let i = 0; i < scrambledTiles.length; i++) {
        if (chosenTileIndices.indexOf(i) === -1 && scrambledTiles[i].ch === expectedLetter) {
          hintedTileIdx = i;
          gentleFeedback = "أضاء الحرف المطلوب بلون البستان المميز.";
          render();
          break;
        }
      }
    }

    function render() {
      const w = WORDS[wordIndex];
      const isComplete = chosenTileIndices.length === w.letters.length;
      const stage = computeSproutStage(chosenTileIndices.length, w.letters.length);

      let html =
        '<div class="game-toolbar">' +
        '<span class="status-pill">الكلمة ' + toAr(wordIndex + 1) + " من " + toAr(WORDS.length) + "</span>" +
        '<div style="display:flex;gap:0.55rem;flex-wrap:wrap">' +
        '<button type="button" class="kid-btn kid-btn-secondary" id="ag-hint-btn">' +
        UI_ICONS.spark +
        "<span>تلميح لطيف</span></button>" +
        '<button type="button" class="kid-btn kid-btn-surface" id="ag-speak-btn">' +
        UI_ICONS.speaker +
        "<span>نطق الكلمة</span></button>" +
        '<button type="button" class="kid-btn kid-btn-secondary" id="ag-next-top">' +
        "<span>الكلمة التالية</span>" +
        UI_ICONS.chevronNext +
        "</button>" +
        "</div>" +
        "</div>";

      html +=
        '<div class="arabic-garden-card">' +
        '<div class="word-clue-stage">' +
        '<div class="word-art-box">' + w.svg + "</div>" +
        '<div class="word-clue-copy">' +
        '<p class="word-clue-text">' + w.clue + "</p>" +
        '<div class="word-sprout-row">' +
        '<img src="/assets/sprouts/' + stage + '.png" width="38" height="38" alt="نمو البذرة">' +
        '<span style="font-size:0.95rem;color:var(--text-2)">' + gentleFeedback + "</span>" +
        "</div>" +
        "</div>" +
        "</div>";

      html += '<div class="word-slots-row" aria-label="خانات الكلمة">';
      for (let i = 0; i < w.letters.length; i++) {
        const filled = i < chosenTileIndices.length;
        const ch = filled ? scrambledTiles[chosenTileIndices[i]].ch : "؟";
        html +=
          '<button type="button" class="letter-slot-btn ' +
          (filled ? "is-filled" : "") +
          '" data-slot="' +
          i +
          '" aria-label="خانة رقم ' +
          toAr(i + 1) +
          '">' +
          ch +
          "</button>";
      }
      html += "</div>";

      if (isComplete) {
        html +=
          '<div class="game-celebration-banner" style="width:100%;max-width:620px">' +
          '<span style="display:inline-flex;align-items:center;gap:0.5rem">' +
          UI_ICONS.stampFlower +
          "<span>الكلمة المكتملة: " + w.vowelized + "</span></span>" +
          '<button type="button" class="kid-btn kid-btn-done" id="ag-next-win">' +
          UI_ICONS.sprout +
          "<span>الكلمة التالية</span></button>" +
          "</div>";
      } else {
        html += '<div class="word-tiles-row" aria-label="حروف للاختيار">';
        scrambledTiles.forEach(function (tile, tIdx) {
          const used = chosenTileIndices.indexOf(tIdx) !== -1;
          const hinted = hintedTileIdx === tIdx;
          html +=
            '<button type="button" class="letter-tile-btn ' +
            (used ? "is-used " : "") +
            (hinted ? "is-hinted" : "") +
            '" data-tile="' +
            tIdx +
            '" ' +
            (used ? "disabled" : "") +
            ">" +
            tile.ch +
            "</button>";
        });
        html += "</div>";
      }

      html += "</div>";
      container.innerHTML = html;

      container.querySelector("#ag-hint-btn").addEventListener("click", onHint);
      container.querySelector("#ag-speak-btn").addEventListener("click", function () {
        speakArabicCalm(w.vowelized + " — " + w.clue);
      });
      container.querySelector("#ag-next-top").addEventListener("click", function () {
        loadWord(wordIndex + 1);
      });

      const winBtn = container.querySelector("#ag-next-win");
      if (winBtn) {
        winBtn.addEventListener("click", function () {
          loadWord(wordIndex + 1);
        });
      }

      const slotBtns = container.querySelectorAll("[data-slot]");
      for (let i = 0; i < slotBtns.length; i++) {
        slotBtns[i].addEventListener("click", onUndoLast);
      }

      const tileBtns = container.querySelectorAll("[data-tile]");
      for (let i = 0; i < tileBtns.length; i++) {
        tileBtns[i].addEventListener("click", function () {
          onTileTap(Number(this.getAttribute("data-tile")));
        });
      }
    }

    loadWord(0);
    return function cleanup() {};
  }

  /* ============================================================================
   * ٤. لعبة «تركيب الأشكال الهندسية» (lantern-tangram)
   *    ٥ لوحات فسيفساء: البيت، قارب الشراع، الفانوس، شجرة الصنوبر، جسر الوادي
   * ============================================================================ */
  function mountLanternTangram(container, callbacks) {
    const PUZZLES = [
      {
        id: "house",
        title: "البَيتُ الدّافِئ",
        pieces: [
          { id: "roof", name: "مثلث السقف", color: "#FF9A3C", points: "60,150 180,55 300,150", cx: 180, cy: 118, previewPoints: "10,64 45,14 80,64" },
          { id: "wall", name: "مربع الجدار", color: "#D9C8B4", points: "80,150 220,150 220,285 80,285", cx: 150, cy: 217, previewPoints: "18,18 72,18 72,72 18,72" },
          { id: "annex", name: "مستطيل الغرفة", color: "#5BB8FF", points: "220,150 285,150 285,285 220,285", cx: 252, cy: 217, previewPoints: "28,14 62,14 62,76 28,76" },
          { id: "door", name: "مستطيل الباب", color: "#46D3B4", points: "130,205 175,205 175,285 130,285", cx: 152, cy: 245, previewPoints: "30,16 60,16 60,74 30,74" },
          { id: "window", name: "معين النافذة", color: "#FFC94A", points: "252,180 274,205 252,230 230,205", cx: 252, cy: 205, previewPoints: "45,14 72,45 45,76 18,45" }
        ]
      },
      {
        id: "sailboat",
        title: "قارِبُ الشِّراع",
        pieces: [
          { id: "mainSail", name: "مثلث الشراع الكبير", color: "#FFF4E6", points: "175,55 175,215 75,215", cx: 142, cy: 162, previewPoints: "68,12 68,76 16,76" },
          { id: "frontSail", name: "مثلث الشراع الأمامي", color: "#FF9A3C", points: "190,90 275,215 190,215", cx: 218, cy: 173, previewPoints: "22,14 74,76 22,76" },
          { id: "flag", name: "راية السارية", color: "#FF7A9C", points: "175,34 215,46 175,58", cx: 188, cy: 46, previewPoints: "22,20 74,45 22,70" },
          { id: "hull", name: "شبه منحرف القارب", color: "#FFC94A", points: "60,228 300,228 260,280 100,280", cx: 180, cy: 254, previewPoints: "10,28 80,28 66,66 24,66" },
          { id: "sea", name: "شريط الموج", color: "#5BB8FF", points: "40,288 320,288 305,314 55,314", cx: 180, cy: 301, previewPoints: "10,34 80,34 74,58 16,58" }
        ]
      },
      {
        id: "lantern",
        title: "فانوسُ السَّهرَة",
        pieces: [
          { id: "dome", name: "قبة الفانوس", color: "#FF9A3C", points: "180,45 235,95 125,95", cx: 180, cy: 78, previewPoints: "45,16 78,68 12,68" },
          { id: "neck", name: "شريط التاج", color: "#D9C8B4", points: "115,95 245,95 232,122 128,122", cx: 180, cy: 108, previewPoints: "12,30 78,30 70,60 20,60" },
          { id: "glass", name: "زجاج الفانوس", color: "#5BB8FF", points: "128,122 232,122 252,248 108,248", cx: 180, cy: 185, previewPoints: "22,14 68,14 78,76 12,76" },
          { id: "flame", name: "جوهرة النور", color: "#FFC94A", points: "180,148 208,186 180,224 152,186", cx: 180, cy: 186, previewPoints: "45,12 72,45 45,78 18,45" },
          { id: "base", name: "قاعدة الفانوس", color: "#46D3B4", points: "108,248 252,248 272,292 88,292", cx: 180, cy: 270, previewPoints: "20,26 70,26 80,66 10,66" }
        ]
      },
      {
        id: "pinetree",
        title: "شَجَرَةُ الصَّنَوبَر",
        pieces: [
          { id: "topCrown", name: "قمة الشجرة", color: "#7ED957", points: "180,42 235,115 125,115", cx: 180, cy: 90, previewPoints: "45,14 78,72 12,72" },
          { id: "midCrown", name: "الأغصان الوسطى", color: "#46D3B4", points: "180,95 262,180 98,180", cx: 180, cy: 152, previewPoints: "45,16 82,72 8,72" },
          { id: "lowCrown", name: "الأغصان السفلى", color: "#2EAD90", points: "180,155 290,246 70,246", cx: 180, cy: 215, previewPoints: "45,18 84,72 6,72" },
          { id: "trunk", name: "جذع الصنوبر", color: "#FF9A3C", points: "156,246 204,246 204,302 156,302", cx: 180, cy: 274, previewPoints: "28,14 62,14 62,76 28,76" },
          { id: "hill", name: "تلة التراب", color: "#FFC94A", points: "92,302 268,302 292,326 68,326", cx: 180, cy: 314, previewPoints: "18,32 72,32 82,62 8,62" }
        ]
      },
      {
        id: "bridge",
        title: "جِسرُ الوادي",
        pieces: [
          { id: "centerSpan", name: "حجر وسط الجسر", color: "#FFC94A", points: "125,140 235,140 212,195 148,195", cx: 180, cy: 168, previewPoints: "12,24 78,24 66,68 24,68" },
          { id: "rightRamp", name: "منحدر الجسر الأيمن", color: "#FF9A3C", points: "235,140 322,195 235,195", cx: 264, cy: 176, previewPoints: "16,20 78,72 16,72" },
          { id: "leftRamp", name: "منحدر الجسر الأيسر", color: "#FF7A9C", points: "125,140 125,195 38,195", cx: 96, cy: 176, previewPoints: "74,20 74,72 12,72" },
          { id: "rightPillar", name: "الدعامة اليمنى", color: "#46D3B4", points: "225,195 278,195 278,295 225,295", cx: 251, cy: 245, previewPoints: "26,12 64,12 64,78 26,78" },
          { id: "leftPillar", name: "الدعامة اليسرى", color: "#5BB8FF", points: "82,195 135,195 135,295 82,295", cx: 108, cy: 245, previewPoints: "26,12 64,12 64,78 26,78" }
        ]
      }
    ];

    let puzzleIdx = 0;
    let placedIds = {};
    let selectedPieceId = null;
    let guideMsg = "اختر قطعة هندسية من الصندوق ثم المس مكانها المطابق في اللوحة";

    function selectFirstRemaining(puzzle) {
      for (let i = 0; i < puzzle.pieces.length; i++) {
        if (!placedIds[puzzle.pieces[i].id]) {
          return puzzle.pieces[i].id;
        }
      }
      return null;
    }

    function loadPuzzle(idx) {
      puzzleIdx = ((idx % PUZZLES.length) + PUZZLES.length) % PUZZLES.length;
      placedIds = {};
      selectedPieceId = PUZZLES[puzzleIdx].pieces[0].id;
      guideMsg = "اختر قطعة هندسية ثم المس مكانها المطابق في اللوحة";
      render();
    }

    function tryPlaceOnSlot(slotId) {
      const puzzle = PUZZLES[puzzleIdx];
      if (placedIds[slotId]) return;

      if (!selectedPieceId) {
        selectedPieceId = slotId;
      }

      if (selectedPieceId === slotId) {
        placedIds[slotId] = true;
        selectedPieceId = selectFirstRemaining(puzzle);
        const allPlaced = puzzle.pieces.every(function (p) {
          return Boolean(placedIds[p.id]);
        });
        if (allPlaced) {
          guideMsg = "اكتمل تركيب «" + puzzle.title + "» بنجاح!";
          if (callbacks && typeof callbacks.onRoundComplete === "function") {
            callbacks.onRoundComplete("lantern-tangram");
          }
        } else {
          guideMsg = "تركيب متقن! اختر القطعة التالية.";
        }
      } else {
        guideMsg = "لاحظ زوايا الشكل المختار وجرّب الموضع الذي يطابقه في اللوحة.";
      }
      render();
    }

    function render() {
      const puzzle = PUZZLES[puzzleIdx];
      const placedCount = Object.keys(placedIds).length;
      const totalCount = puzzle.pieces.length;
      const allDone = placedCount === totalCount;

      let html = '<div class="filter-pills-row" style="margin-bottom:0.4rem">';
      PUZZLES.forEach(function (pz, idx) {
        html +=
          '<button type="button" class="filter-pill ' +
          (idx === puzzleIdx ? "is-active" : "") +
          '" data-pz="' +
          idx +
          '">' +
          pz.title +
          "</button>";
      });
      html += "</div>";

      if (allDone) {
        html +=
          '<div class="game-celebration-banner">' +
          '<span style="display:inline-flex;align-items:center;gap:0.5rem">' +
          UI_ICONS.star +
          "<span>ما شاء الله! اكتملت فسيفساء «" + puzzle.title + "» الهندسية.</span></span>" +
          '<button type="button" class="kid-btn kid-btn-done" id="tg-next-btn">' +
          "<span>الشكل التالي</span>" +
          UI_ICONS.chevronNext +
          "</button>" +
          "</div>";
      }

      html += '<div class="tangram-layout">';

      html +=
        '<div class="tangram-board-card">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;width:100%;max-width:460px;gap:0.5rem;flex-wrap:wrap">' +
        '<span class="status-pill">' + guideMsg + "</span>" +
        '<span class="status-pill">' + toAr(placedCount) + " / " + toAr(totalCount) + "</span>" +
        "</div>" +
        '<svg id="tg-svg-board" class="tangram-svg-board" viewBox="0 0 360 360" role="img" aria-label="لوحة تركيب ' + puzzle.title + '">' +
        '<circle cx="50" cy="48" r="2.5" fill="#665143"/>' +
        '<circle cx="310" cy="60" r="2.5" fill="#665143"/>' +
        '<circle cx="80" cy="100" r="2" fill="#665143"/>' +
        '<circle cx="295" cy="115" r="2" fill="#665143"/>';

      puzzle.pieces.forEach(function (piece) {
        const isPlaced = Boolean(placedIds[piece.id]);
        html +=
          '<polygon class="tangram-slot" data-slot-id="' +
          piece.id +
          '" points="' +
          piece.points +
          '" fill="' +
          (isPlaced ? piece.color : "#271F1A") +
          '" stroke="' +
          (isPlaced ? "#FFF4E6" : "#806654") +
          '" stroke-width="' +
          (isPlaced ? "3" : "2.5") +
          '" ' +
          (isPlaced ? "" : 'stroke-dasharray="7 5"') +
          "/>";
      });

      html += "</svg></div>";

      html +=
        '<div class="tangram-tray-card">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem">' +
        '<strong style="font-size:1.05rem">القطع الهندسية</strong>' +
        '<button type="button" class="kid-btn kid-btn-secondary" id="tg-reset-btn">' +
        UI_ICONS.refresh +
        "<span>إعادة</span></button>" +
        "</div>" +
        '<div class="tangram-pieces-grid">';

      puzzle.pieces.forEach(function (piece) {
        const isPlaced = Boolean(placedIds[piece.id]);
        const isSelected = selectedPieceId === piece.id && !isPlaced;
        html +=
          '<button type="button" class="tangram-piece-btn ' +
          (isSelected ? "is-selected " : "") +
          (isPlaced ? "is-placed" : "") +
          '" data-piece-id="' +
          piece.id +
          '" ' +
          (isPlaced ? "disabled" : "") +
          ">" +
          '<svg viewBox="0 0 90 90" width="54" height="54" aria-hidden="true">' +
          '<polygon points="' +
          piece.previewPoints +
          '" fill="' +
          piece.color +
          '" stroke="#FFF4E6" stroke-width="2.5" stroke-linejoin="round"/>' +
          "</svg>" +
          "<span>" +
          piece.name +
          "</span>" +
          "</button>";
      });

      html += "</div></div></div>";
      container.innerHTML = html;

      const pzBtns = container.querySelectorAll("[data-pz]");
      for (let i = 0; i < pzBtns.length; i++) {
        pzBtns[i].addEventListener("click", function () {
          loadPuzzle(Number(this.getAttribute("data-pz")));
        });
      }

      const resetBtn = container.querySelector("#tg-reset-btn");
      if (resetBtn) {
        resetBtn.addEventListener("click", function () {
          loadPuzzle(puzzleIdx);
        });
      }

      const nextBtn = container.querySelector("#tg-next-btn");
      if (nextBtn) {
        nextBtn.addEventListener("click", function () {
          loadPuzzle(puzzleIdx + 1);
        });
      }

      const pieceBtns = container.querySelectorAll("[data-piece-id]");
      for (let i = 0; i < pieceBtns.length; i++) {
        pieceBtns[i].addEventListener("click", function () {
          const id = this.getAttribute("data-piece-id");
          if (placedIds[id]) return;
          selectedPieceId = id;
          guideMsg = "الآن المس المكان المطابق لهذه القطعة في اللوحة";
          render();
        });
      }

      const slots = container.querySelectorAll("[data-slot-id]");
      for (let i = 0; i < slots.length; i++) {
        slots[i].addEventListener("click", function () {
          tryPlaceOnSlot(this.getAttribute("data-slot-id"));
        });
      }

      const svgBoard = container.querySelector("#tg-svg-board");
      if (svgBoard) {
        svgBoard.addEventListener("click", function (evt) {
          if (evt.target && evt.target.getAttribute && evt.target.getAttribute("data-slot-id")) {
            return;
          }
          if (!selectedPieceId) return;
          const rect = svgBoard.getBoundingClientRect();
          const sx = ((evt.clientX - rect.left) / rect.width) * 360;
          const sy = ((evt.clientY - rect.top) / rect.height) * 360;
          const targetPiece = puzzle.pieces.find(function (p) {
            return p.id === selectedPieceId;
          });
          if (targetPiece) {
            const dist = Math.hypot(sx - targetPiece.cx, sy - targetPiece.cy);
            if (dist <= 65) {
              tryPlaceOnSlot(targetPiece.id);
            }
          }
        });
      }
    }

    loadPuzzle(0);
    return function cleanup() {};
  }

  /* ============================================================================
   * فهرس الألعاب الأربعة وتصدير المحرك العام لشاشة الطفل
   * ============================================================================ */
  const BUILTIN_GAMES_META = {
    "memory-orchard": {
      slug: "memory-orchard",
      title: "بستان الذاكرة",
      subtitle: "بطاقات نباتات وفوانيس ونجوم هادئة لتقوية الملاحظة",
      category: "تركيز وملاحظة",
      ageRange: "٤–١٠ سنوات",
      coverUrl: "/assets/art/garden.jpg",
      mount: mountMemoryOrchard
    },
    "calm-canvas": {
      slug: "calm-canvas",
      title: "مرسم الألوان والزخارف",
      subtitle: "لوحة رسم حر مع أختام هندسية ونباتية ومعرض محفوظات بلا إنترنت",
      category: "فن وإبداع",
      ageRange: "٤–١٢ سنة",
      coverUrl: "/assets/art/drawing.jpg",
      mount: mountCalmCanvas
    },
    "arabic-garden": {
      slug: "arabic-garden",
      title: "حديقة الحروف والكلمات",
      subtitle: "رتّب الحروف العربية لتزهر كلمات الطبيعة مع النطق الفصيح",
      category: "لغة عربية",
      ageRange: "٥–١٠ سنوات",
      coverUrl: "/assets/art/nature.jpg",
      mount: mountArabicGarden
    },
    "lantern-tangram": {
      slug: "lantern-tangram",
      title: "تركيب الأشكال الهندسية",
      subtitle: "فسيفساء الأشكال لبناء البيت والقارب والفانوس والشجرة والجسر",
      category: "هندسة وتفكير",
      ageRange: "٤–١١ سنة",
      coverUrl: "/assets/art/space.jpg",
      mount: mountLanternTangram
    }
  };

  function resolveGameSlug(gameItem) {
    if (!gameItem) return null;
    const raw = String(gameItem.slug || gameItem.id || "").toLowerCase();
    if (BUILTIN_GAMES_META[raw]) return raw;
    if (raw.indexOf("memory") !== -1) return "memory-orchard";
    if (raw.indexOf("canvas") !== -1 || raw.indexOf("draw") !== -1) return "calm-canvas";
    if (raw.indexOf("arabic") !== -1 || raw.indexOf("letter") !== -1 || raw.indexOf("word") !== -1) return "arabic-garden";
    if (raw.indexOf("tangram") !== -1 || raw.indexOf("lantern") !== -1 || raw.indexOf("shape") !== -1) return "lantern-tangram";
    return null;
  }

  window.HadaiqGames = {
    BUILTIN_GAMES_META: BUILTIN_GAMES_META,
    resolveGameSlug: resolveGameSlug,
    mountGame: function (slug, container, callbacks) {
      const meta = BUILTIN_GAMES_META[slug];
      if (!meta || !container) return null;
      return meta.mount(container, callbacks || {});
    }
  };
})();
