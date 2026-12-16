/* حدائق — المحرك الرئيسي لشاشة الطفل (أوفلاين أولاً، حماية مزدوجة للتبويبات، صفر إعدادات مخفية) */
(function () {
  "use strict";

  const LS_DEVICE = "hadaiq_kid_device_v1";
  const LS_TOKEN = "hadaiq_kid_token_v1";
  const LS_CONFIG = "hadaiq_kid_config_v1";
  const LS_OUTBOX = "hadaiq_kid_outbox_v1";
  const LS_DISMISSED_MSGS = "hadaiq_kid_dismissed_msgs_v1";
  const LS_VIDEO_POS = "hadaiq_kid_video_pos_v1";
  const LS_MEDIA_META = "hadaiq_kid_media_meta_v1";

  const OFFLINE_MEDIA_CACHE = "hadaiq-offline-media-v1";
  const MAX_MEDIA_CACHE_BYTES = 120 * 1024 * 1024; // 120 ميجابايت حد آمن
  const MAX_AUTO_ASSET_BYTES = 25 * 1024 * 1024; // 25 ميجابايت حد أقصى لكل كتاب PDF أو غلاف تلقائي

  const ARABIC_DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

  const ROOM_ORDER = ["watch", "stories", "games", "seeds"];
  const NAV_ORDER = ["home", "watch", "stories", "games", "seeds", "settings"];

  function svgStroke(paths, size) {
    const s = size || 24;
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

  const ICONS = {
    garden: svgStroke('<path d="M12 21v-8"/><path d="M12 13c-4.5 0-7-3.2-7-6.5 3.6 0 6.2 2.2 7 6.5Z"/><path d="M12 15c4.5 0 7-3.2 7-6.5-3.6 0-6.2 2.2-7 6.5Z"/><path d="M4 21h16"/>', 26),
    watch: svgStroke('<rect x="3" y="5" width="18" height="13" rx="3"/><polygon points="10 9 16 11.5 10 14 10 9"/><path d="M8 21h8"/>', 26),
    stories: svgStroke('<path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H12v17H4.5A2.5 2.5 0 0 0 2 22Z"/><path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H12v17h7.5A2.5 2.5 0 0 1 22 22Z"/>', 26),
    games: svgStroke('<rect x="3" y="6" width="18" height="12" rx="4"/><path d="M7 12h4"/><path d="M9 10v4"/><circle cx="15.5" cy="11" r="1"/><circle cx="17.5" cy="13" r="1"/>', 26),
    seeds: svgStroke('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m8.5 12 2.5 2.5 5-5"/>', 26),
    play: svgStroke('<polygon points="7 4 19 12 7 20 7 4"/>', 22),
    pause: svgStroke('<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>', 22),
    download: svgStroke('<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 19h16"/>', 20),
    check: svgStroke('<path d="M20 6 9 17l-5-5"/>', 18),
    bookSm: svgStroke('<path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H12v17H4.5A2.5 2.5 0 0 0 2 22Z"/><path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H12v17h7.5A2.5 2.5 0 0 1 22 22Z"/>', 18),
    speaker: svgStroke('<polygon points="11 5 6 9 3 9 3 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a9 9 0 0 1 0 12"/>', 20),
    stop: svgStroke('<rect x="6" y="6" width="12" height="12" rx="2"/>', 20),
    clock: svgStroke('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 18),
    star: svgStroke('<polygon points="12 3 14.9 8.9 21.4 9.8 16.7 14.4 17.8 20.9 12 17.8 6.2 20.9 7.3 14.4 2.6 9.8 9.1 8.9 12 3"/>', 16),
    moon: svgStroke('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>', 20),
    sun: svgStroke('<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>', 20)
  };

  function phIcon(name, size) {
    if (typeof window.hadaiqIcon === "function") {
      return window.hadaiqIcon(name, size || 26);
    }
    return ICONS.star || "";
  }

  function getKidPrefs() {
    const cid = (state.config && state.config.id) || (state.config && state.config.child && state.config.child.id) || "default";
    const def = { mode: "light", accent: "classic", sound: true, speechRate: "normal", fontSize: "normal" };
    const saved = readJsonLS("hadaiq_kid_prefs_" + cid, def);
    return {
      mode: saved && saved.mode === "dark" ? "dark" : "light",
      accent: saved && ["classic", "blue", "emerald", "neutral"].indexOf(saved.accent) !== -1 ? saved.accent : "classic",
      sound: saved && typeof saved.sound === "boolean" ? saved.sound : true,
      speechRate: saved && ["slow", "normal", "fast"].indexOf(saved.speechRate) !== -1 ? saved.speechRate : "normal",
      fontSize: saved && ["normal", "medium", "large"].indexOf(saved.fontSize) !== -1 ? saved.fontSize : "normal"
    };
  }

  function saveKidPrefs(nextPrefs) {
    const cid = (state.config && state.config.id) || (state.config && state.config.child && state.config.child.id) || "default";
    const merged = Object.assign(getKidPrefs(), nextPrefs || {});
    writeJsonLS("hadaiq_kid_prefs_" + cid, merged);
    applyKidAppearance(merged);
    return merged;
  }

  function applyKidAppearance(prefsObj) {
    const p = prefsObj || getKidPrefs();
    const themeAttr = p.mode === "dark" ? "evening" : "daylight";
    document.documentElement.setAttribute("data-mode", p.mode);
    document.documentElement.setAttribute("data-accent", p.accent);
    document.documentElement.setAttribute("data-font-size", p.fontSize || "normal");
    document.documentElement.setAttribute("data-theme", themeAttr);
    const shell = document.getElementById("app-shell");
    if (shell) {
      shell.setAttribute("data-mode", p.mode);
      shell.setAttribute("data-accent", p.accent);
      shell.setAttribute("data-font-size", p.fontSize || "normal");
      shell.setAttribute("data-theme", themeAttr);
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", p.mode === "dark" ? "#181310" : "#F5EFE5");
    }
    const railThemeBtn = document.getElementById("btn-rail-theme");
    const railThemeIcon = document.getElementById("rail-theme-icon");
    if (railThemeBtn) {
      railThemeBtn.setAttribute(
        "aria-label",
        p.mode === "dark" ? "التبديل إلى نهار الواحة" : "التبديل إلى سهرة دافئة"
      );
      railThemeBtn.setAttribute(
        "title",
        p.mode === "dark" ? "نهار الواحة" : "سهرة دافئة"
      );
    }
    if (railThemeIcon) {
      railThemeIcon.innerHTML = p.mode === "dark" ? ICONS.sun : ICONS.moon;
    }
  }

  let sharedAudioCtx = null;
  function playQuestChime() {
    if (!getKidPrefs().sound) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
        sharedAudioCtx = new AC();
      }
      if (sharedAudioCtx.state === "suspended" && typeof sharedAudioCtx.resume === "function") {
        sharedAudioCtx.resume().catch(function () {});
      }
      const ctx = sharedAudioCtx;
      const notes = [523.25, 659.25, 783.99];
      notes.forEach(function (freq, idx) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        const t = ctx.currentTime + idx * 0.075;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.09, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.3);
      });
    } catch (_err) {
      // ignore audio restrictions
    }
  }

  const TAB_META = {
    home: { icon: ICONS.garden, label: "الرئيسية" },
    watch: { icon: phIcon("television", 26), label: "المسرح" },
    stories: { icon: phIcon("books", 26), label: "المكتبة" },
    games: { icon: phIcon("game-controller", 26), label: "الألعاب" },
    seeds: { icon: ICONS.seeds, label: "المهام" },
    settings: { icon: phIcon("gear-six", 26), label: "الإعدادات" }
  };

  const BOTANICAL_STAGES = [
    "بذرة هادئة مستعدة للنمو",
    "نبتة خضراء ناشئة",
    "أوراق متجددة في الواحة",
    "براعم متفتحة بانتظام",
    "غصن مزدهر وحيوي",
    "زهرة الواحة الكاملة"
  ];

  function computeBotanicalStage(completedCount, totalCount) {
    if (!totalCount || totalCount <= 0 || completedCount <= 0) return 0;
    if (completedCount >= totalCount) return 5;
    const scaled = Math.round((completedCount / totalCount) * 5);
    return Math.max(1, Math.min(4, scaled));
  }

  function renderTerrariumPlant(stage, uid, sizePx) {
    const s = Math.max(0, Math.min(5, Number(stage) || 0));
    const size = sizePx || 104;
    const gPot = "tPotG_" + uid;
    const gRim = "tRimG_" + uid;
    let rays = "";
    let foliage = "";

    if (s >= 2) {
      rays += '<circle cx="60" cy="36" r="' + (18 + s * 4) + '" fill="#F5CB76" opacity="' + (0.09 + s * 0.03).toFixed(2) + '"/>';
    }
    if (s >= 4) {
      rays += '<path d="M60 6V14M28 18L34 23M92 18L86 23" stroke="#F4C46D" stroke-width="2.4" stroke-linecap="round" opacity="0.72"/>';
    }
    if (s === 0) {
      foliage =
        '<ellipse cx="60" cy="76" rx="8" ry="5" fill="#7ED4A3"/>' +
        '<path d="M60 76V67" stroke="#459870" stroke-width="3" stroke-linecap="round"/>';
    }
    if (s >= 1) {
      foliage +=
        '<path d="M60 78V54" stroke="#3B8762" stroke-width="4" stroke-linecap="round"/>' +
        '<path d="M60 67C60 58 69 52 79 52C79 61 70 67 60 67Z" fill="#5BB588"/>' +
        '<path d="M60 70C60 62 51 56 41 56C41 65 50 70 60 70Z" fill="#459870"/>';
    }
    if (s >= 2) {
      foliage +=
        '<path d="M60 56V41" stroke="#459870" stroke-width="3.6" stroke-linecap="round"/>' +
        '<path d="M60 54C60 44 71 36 83 36C83 47 72 54 60 54Z" fill="#78CE9F"/>' +
        '<path d="M60 56C60 46 49 39 37 39C37 49 48 56 60 56Z" fill="#59B386"/>';
    }
    if (s >= 3) {
      foliage +=
        '<path d="M60 43V28" stroke="#5BB588" stroke-width="3.4" stroke-linecap="round"/>' +
        '<path d="M60 40C60 31 69 24 80 24C80 34 71 40 60 40Z" fill="#98E0B3"/>' +
        '<path d="M60 42C60 33 51 26 40 26C40 36 49 42 60 42Z" fill="#6FC799"/>' +
        '<circle cx="60" cy="25" r="5.5" fill="#F4C46D"/>';
    }
    if (s >= 4) {
      foliage +=
        '<path d="M60 28C54 20 54 13 60 9C66 13 66 20 60 28Z" fill="#F8D486"/>' +
        '<path d="M60 27C67 22 73 23 76 28C71 31 65 31 60 27Z" fill="#EA9B5A"/>' +
        '<path d="M60 27C53 22 47 23 44 28C49 31 55 31 60 27Z" fill="#EA9B5A"/>';
    }
    if (s >= 5) {
      foliage +=
        '<circle cx="60" cy="22" r="4.5" fill="#FFFDF9"/>' +
        '<polygon points="24,25 26.5,29.5 31,32 26.5,34.5 24,39 21.5,34.5 17,32 21.5,29.5" fill="#F5CB76"/>' +
        '<polygon points="95,21 97,24.5 100.5,26.5 97,28.5 95,32 93,28.5 89.5,26.5 93,24.5" fill="#7ED4A3"/>';
    }

    return (
      '<svg width="' + size + '" height="' + size + '" viewBox="0 0 120 116" aria-hidden="true">' +
      "<defs>" +
      '<linearGradient id="' + gPot + '" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="#EE9B70"/>' +
      '<stop offset="100%" stop-color="#BA5C31"/>' +
      "</linearGradient>" +
      '<linearGradient id="' + gRim + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#F6B48F"/>' +
      '<stop offset="100%" stop-color="#D97A4B"/>' +
      "</linearGradient>" +
      "</defs>" +
      rays +
      foliage +
      '<ellipse cx="60" cy="79" rx="22" ry="5.5" fill="#5A4032"/>' +
      '<path d="M36 81H84L78.5 104C77.8 107 75.2 109 72.2 109H47.8C44.8 109 42.2 107 41.5 104L36 81Z" fill="url(#' + gPot + ')"/>' +
      '<rect x="31" y="74" width="58" height="9.5" rx="4.75" fill="url(#' + gRim + ')"/>' +
      '<path d="M44 93H76" stroke="#FFFDF9" stroke-width="2" stroke-linecap="round" opacity="0.30"/>' +
      "</svg>"
    );
  }

  const PORTAL_MEDALLIONS = {
    watch:
      '<svg width="52" height="52" viewBox="0 0 56 56" aria-hidden="true">' +
      '<defs><linearGradient id="pTheaterG" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#F2A479"/><stop offset="100%" stop-color="#C05F32"/></linearGradient></defs>' +
      '<rect x="6" y="10" width="44" height="36" rx="13" fill="url(#pTheaterG)"/>' +
      '<rect x="10" y="13" width="36" height="6" rx="3" fill="#FFFDF9" opacity="0.28"/>' +
      '<circle cx="28" cy="28" r="11" fill="#FFFDF9" opacity="0.18"/>' +
      '<path d="M24.5 22.2L35.5 28L24.5 33.8V22.2Z" fill="#FFFDF9"/>' +
      "</svg>",
    stories:
      '<svg width="52" height="52" viewBox="0 0 56 56" aria-hidden="true">' +
      '<defs><linearGradient id="pLibG" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#60B6D6"/><stop offset="100%" stop-color="#256D8B"/></linearGradient></defs>' +
      '<path d="M7 15C7 12.2 9.2 10 12 10H27V45H12C9.2 45 7 42.8 7 40V15Z" fill="url(#pLibG)"/>' +
      '<path d="M49 15C49 12.2 46.8 10 44 10H29V45H44C46.8 45 49 42.8 49 40V15Z" fill="url(#pLibG)" opacity="0.86"/>' +
      '<rect x="12.5" y="17" width="9.5" height="2.6" rx="1.3" fill="#FFFDF9" opacity="0.78"/>' +
      '<rect x="12.5" y="23" width="9.5" height="2.6" rx="1.3" fill="#FFFDF9" opacity="0.52"/>' +
      '<rect x="34" y="17" width="9.5" height="2.6" rx="1.3" fill="#FFFDF9" opacity="0.78"/>' +
      '<rect x="34" y="23" width="9.5" height="2.6" rx="1.3" fill="#FFFDF9" opacity="0.52"/>' +
      '<path d="M35 10H40.5V22.5L37.75 20L35 22.5V10Z" fill="#F5CB76"/>' +
      "</svg>",
    games:
      '<svg width="52" height="52" viewBox="0 0 56 56" aria-hidden="true">' +
      '<defs>' +
      '<linearGradient id="pGameTopG" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#9A8AE6"/><stop offset="100%" stop-color="#5B48B0"/></linearGradient>' +
      '<linearGradient id="pGameRightG" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#F7CF82"/><stop offset="100%" stop-color="#D49232"/></linearGradient>' +
      "</defs>" +
      '<polygon points="28,7 47,18 28,29 9,18" fill="url(#pGameTopG)"/>' +
      '<polygon points="9,21 27,31.5 27,48 9,37.5" fill="#6856BE"/>' +
      '<polygon points="47,21 29,31.5 29,48 47,37.5" fill="url(#pGameRightG)"/>' +
      '<polygon points="28,12 39,18 28,24 17,18" fill="#FFFDF9" opacity="0.22"/>' +
      "</svg>",
    seeds:
      '<svg width="52" height="52" viewBox="0 0 56 56" aria-hidden="true">' +
      '<defs><linearGradient id="pQuestLeafG" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#6FC79B"/><stop offset="100%" stop-color="#317B56"/></linearGradient></defs>' +
      '<circle cx="28" cy="28" r="20" fill="#459870" opacity="0.18"/>' +
      '<circle cx="28" cy="28" r="16" fill="none" stroke="#459870" stroke-width="2.4" stroke-dasharray="78 24" stroke-linecap="round"/>' +
      '<path d="M28 40V22" stroke="#317B56" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M28 28C28 19.5 34.5 14 42 14C42 22.5 35.5 28 28 28Z" fill="url(#pQuestLeafG)"/>' +
      '<path d="M28 32C28 25 22 20 15 20C15 27 21 32 28 32Z" fill="#6FC79B"/>' +
      "</svg>"
  };

  const TASK_QUEST_META = {
    pray: { icon: "moon-stars", tone: "q-emerald" },
    bed: { icon: "bed", tone: "q-amber" },
    book: { icon: "book-open-text", tone: "q-indigo" },
    tidy: { icon: "broom", tone: "q-teal" },
    help: { icon: "hand-heart", tone: "q-rose" },
    water: { icon: "drop", tone: "q-sky" },
    care: { icon: "sparkle", tone: "q-violet" },
    sport: { icon: "lightning", tone: "q-terra" },
    art: { icon: "palette", tone: "q-violet" },
    study: { icon: "graduation-cap", tone: "q-indigo" }
  };

  function resolveTaskQuestMeta(task) {
    const rawIcon = task && typeof task.icon === "string" ? task.icon.trim() : "";
    const title = String((task && task.title) || "");
    if (rawIcon && TASK_QUEST_META[rawIcon] && rawIcon !== "tidy") {
      return TASK_QUEST_META[rawIcon];
    }
    if (/صلاة|صلوات|وضوء|أذكار|مسجد|فجر|ظهر|عصر|مغرب|عشاء|قرآن|سورة|تلاوة|آية/.test(title)) {
      return /قرآن|سورة|تلاوة|آية/.test(title) ? TASK_QUEST_META.book : TASK_QUEST_META.pray;
    }
    if (/قراءة|كتاب|قصة|مطالعة|مكتبة|حفظ/.test(title)) return TASK_QUEST_META.book;
    if (/مذاكرة|واجب|مدرسة|درس|رياضيات|علوم|إملاء|دراسة/.test(title)) return TASK_QUEST_META.study;
    if (/رياضة|مشي|جري|كرة|سباحة|تمارين|تمرين|دراجة/.test(title)) return TASK_QUEST_META.sport;
    if (/رسم|تلوين|خط|أشغال|تشكيل|لوحة/.test(title)) return TASK_QUEST_META.art;
    if (/سرير|نوم|استيقاظ|فراش|غرفة النوم/.test(title)) return TASK_QUEST_META.bed;
    if (/ماء|سقي|نبتة|زرع|حديقة|شرب/.test(title)) return TASK_QUEST_META.water;
    if (/مساعدة|أمي|أبي|والدي|أسرة|إخوتي|تعاون|بر/.test(title)) return TASK_QUEST_META.help;
    if (/أسنان|نظافة|استحمام|صحة|عناية|شعر|وضوء/.test(title)) return TASK_QUEST_META.care;
    if (/ترتيب|تنظيف|ألعاب|مكتب|غرفة/.test(title)) return TASK_QUEST_META.tidy;
    if (rawIcon && TASK_QUEST_META[rawIcon]) return TASK_QUEST_META[rawIcon];
    return TASK_QUEST_META.care;
  }

  const WEEKDAY_NAMES_AR = {
    sat: "السبت",
    sun: "الأحد",
    mon: "الإثنين",
    tue: "الثلاثاء",
    wed: "الأربعاء",
    thu: "الخميس",
    fri: "الجمعة"
  };

  const VALID_TASK_ICONS = {
    bed: true,
    book: true,
    help: true,
    care: true,
    tidy: true,
    pray: true,
    water: true
  };

  const SPROUT_STAGE_LABELS = [
    "بذرة في التراب",
    "برعم أخضر",
    "نبتة مورقة",
    "نبتة مزهرة"
  ];

  const state = {
    deviceId: "",
    token: "",
    isPreview: false,
    config: null,
    activeTab: null,
    selectedChannel: "ALL",
    pairCode: "",
    pairPollTimer: null,
    syncTimer: null,
    clockTimer: null,
    flushingOutbox: false,
    cachedMediaMap: {},
    cachingVideoIds: {},
    prefetchedUrls: {},
    prefetchRunning: false,
    // مشغّل الفيديو
    activeVideo: null,
    videoTickTimer: null,
    videoPendingSec: 0,
    previewAnimTimer: null,
    lastResumeSaveMs: 0,
    // قارئ الحكايات
    activeStory: null,
    storyPageIdx: 0,
    isNarrating: false,
    // مسرح الألعاب
    activeGame: null,
    activeGameCleanup: null,
    gameOpenedAtMs: 0,
    toastTimer: null
  };

  /* ============================================================================
   * أدوات الأرقام الشرقية والتوقيت والألوان والهويات الآمنة
   * ============================================================================ */
  function toAr(val) {
    return String(val == null ? "" : val);
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isSafeAppOrHttpsUrl(url) {
    if (typeof url !== "string") return false;
    if (/[\u0000-\u001f\u007f-\u009f]/.test(url)) return false;
    const s = url.trim();
    if (!s) return false;
    if (s.startsWith("/")) {
      if (s.startsWith("//") || s.indexOf("\\") !== -1) return false;
      try {
        const origin =
          typeof window !== "undefined" &&
          window.location &&
          window.location.origin &&
          window.location.origin !== "null"
            ? window.location.origin
            : "https://hadaiq.local";
        const resolved = new URL(s, origin);
        return resolved.origin === origin && resolved.pathname.startsWith("/");
      } catch (_e) {
        return false;
      }
    }
    if (!/^https:\/\//i.test(s)) return false;
    const afterProto = s.slice(8);
    const authEnd = afterProto.search(/[/?#]/);
    const authority = authEnd === -1 ? afterProto : afterProto.slice(0, authEnd);
    if (!authority || authority.indexOf("\\") !== -1 || authority.indexOf("@") !== -1) {
      return false;
    }
    try {
      const parsed = new URL(s);
      return (
        parsed.protocol === "https:" &&
        !parsed.username &&
        !parsed.password &&
        Boolean(parsed.hostname)
      );
    } catch (_e) {
      return false;
    }
  }

  function safeAssetUrl(url, fallback) {
    return isSafeAppOrHttpsUrl(url) ? String(url).trim() : fallback;
  }

  function applyChildAccent(hexColor) {
    const clean = /^#[0-9A-Fa-f]{6}$/.test(String(hexColor || "").trim())
      ? String(hexColor).trim()
      : "#FF9A3C";
    const r = parseInt(clean.slice(1, 3), 16);
    const g = parseInt(clean.slice(3, 5), 16);
    const b = parseInt(clean.slice(5, 7), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const ink = lum > 0.45 ? "#1D130B" : "#FFF4E6";

    const rootStyle = document.documentElement.style;
    rootStyle.setProperty("--accent", clean);
    rootStyle.setProperty("--accent-ink", ink);
    rootStyle.setProperty("--accent-soft", "rgba(" + r + "," + g + "," + b + ",0.16)");
    rootStyle.setProperty("--accent-border", "rgba(" + r + "," + g + "," + b + ",0.55)");
  }

  function randomHex(len) {
    const chars = "0123456789abcdef";
    let out = "";
    if (window.crypto && window.crypto.getRandomValues) {
      const bytes = new Uint8Array(len);
      window.crypto.getRandomValues(bytes);
      for (let i = 0; i < len; i++) {
        out += chars[bytes[i] % 16];
      }
      return out;
    }
    for (let i = 0; i < len; i++) {
      out += chars[Math.floor(Math.random() * 16)];
    }
    return out;
  }

  function getOrCreateDeviceId() {
    try {
      const saved = localStorage.getItem(LS_DEVICE);
      if (saved && /^[A-Za-z0-9_-]{8,64}$/.test(saved)) {
        return saved;
      }
    } catch (_e) {}
    const created = "dev_" + randomHex(24);
    try {
      localStorage.setItem(LS_DEVICE, created);
    } catch (_e) {}
    return created;
  }

  function makeEventId() {
    return "ev_" + Date.now() + "_" + randomHex(8);
  }

  function readJsonLS(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_e) {
      return fallback;
    }
  }

  function writeJsonLS(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_e) {}
  }

  function localWeekdayKey(d) {
    const keys = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
    return keys[d.getDay()] || "sat";
  }

  function getRiyadhTimeParts(dateObj) {
    const d = dateObj || new Date();
    try {
      const fmt = new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Riyadh",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      });
      if (fmt.formatToParts) {
        const parts = fmt.formatToParts(d);
        const map = {};
        for (let i = 0; i < parts.length; i++) {
          map[parts[i].type] = parts[i].value;
        }
        const wd = String(map.weekday || "").toLowerCase().slice(0, 3);
        const hr = Number(map.hour || 0) % 24;
        const mn = Number(map.minute || 0);
        return {
          dateStr: map.year + "-" + map.month + "-" + map.day,
          weekday: WEEKDAY_NAMES_AR[wd] ? wd : localWeekdayKey(d),
          hour24: hr,
          minute: mn
        };
      }
    } catch (_e) {}

    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return {
      dateStr: y + "-" + m + "-" + day,
      weekday: localWeekdayKey(d),
      hour24: d.getHours(),
      minute: d.getMinutes()
    };
  }

  function formatClock12Ar(hour24, minute) {
    const period = hour24 >= 12 ? "مساءً" : "صباحاً";
    const h12 = hour24 % 12 || 12;
    const mm = String(minute).padStart(2, "0");
    return toAr(h12) + ":" + toAr(mm) + " " + period;
  }

  function formatHHMMTo12Ar(hhmm) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || "").trim());
    if (!m) return toAr(hhmm || "");
    return formatClock12Ar(Number(m[1]), Number(m[2]));
  }

  function formatDurationAr(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return toAr(String(mins).padStart(2, "0")) + ":" + toAr(String(rem).padStart(2, "0"));
  }

  function formatPairingCodeAr(code) {
    const clean = String(code || "").replace(/\s+/g, "");
    if (clean.length === 6) {
      return toAr(clean.slice(0, 3)) + " " + toAr(clean.slice(3));
    }
    return toAr(clean || "--- ---");
  }

  function showToast(msg) {
    const el = document.getElementById("calm-toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      el.hidden = true;
    }, 3200);
  }

  function speakArabicNote(text) {
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      showToast("القراءة الصوتية غير متوفرة على هذا الجهاز");
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "ar-SA";
      const spPref = getKidPrefs().speechRate;
      utter.rate = spPref === "slow" ? 0.78 : spPref === "fast" ? 1.12 : 0.94;
      utter.pitch = 1.0;
      const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      for (let i = 0; i < voices.length; i++) {
        if (voices[i].lang && voices[i].lang.toLowerCase().indexOf("ar") === 0) {
          utter.voice = voices[i];
          break;
        }
      }
      window.speechSynthesis.speak(utter);
    } catch (_e) {
      showToast("تعذر تشغيل القارئ الصوتي");
    }
  }

  /* ============================================================================
   * حديقة المعاينة التجريبية أوفلاين (تُتاح حصراً عند وجود ?preview=1)
   * ============================================================================ */
  function buildOfflinePreviewConfig() {
    const nowParts = getRiyadhTimeParts();
    const confirmedMap = {};
    confirmedMap[nowParts.dateStr] = ["pray"];

    return {
      v: 1,
      id: "cpreview",
      name: "نور",
      color: "#FF9A3C",
      updated: new Date().toISOString(),
      paired: true,
      devices: [state.deviceId],
      places: {
        watch: true,
        stories: true,
        games: true,
        seeds: true,
        channels: true
      },
      rules: {
        quota_min: { day: 60, week: 360 },
        windows: {},
        quiet_mode: false
      },
      messages: [
        {
          id: "msg_welcome_preview",
          text: "يومك مبارك وموفق، استمتع بوقتك ولا تنسَ إنجاز مهامك اليومية.",
          at: new Date().toISOString(),
          until: null
        }
      ],
      tasks: [
        { id: "pray", title: "الصلاة والأذكار", icon: "pray", days: ["sat", "sun", "mon", "tue", "wed", "thu", "fri"] },
        { id: "bed", title: "ترتيب السرير", icon: "bed", days: ["sat", "sun", "mon", "tue", "wed", "thu", "fri"] },
        { id: "book", title: "قراءة صفحة من حكاية", icon: "book", days: ["sat", "sun", "mon", "tue", "wed", "thu", "fri"] },
        { id: "water", title: "سقي النبات والعناية", icon: "water", days: ["sat", "sun", "mon", "tue", "wed", "thu", "fri"] },
        { id: "help", title: "مساعدة الأهل بلطف", icon: "help", days: ["sat", "sun", "mon", "tue", "wed", "thu", "fri"] }
      ],
      confirmed: confirmedMap,
      packs: [],
      catalog: {
        videos: [
          {
            id: "vid_sea_calm",
            title: "تأملات أمواج البحر الهادئة",
            channelTitle: "عجائب الطبيعة والبحار",
            category: "طبيعة وبحار",
            coverUrl: "/assets/art/sea.jpg",
            streamUrl: "/assets/art/sea.jpg#visual-clip-sea",
            durationSec: 180
          },
          {
            id: "vid_space_night",
            title: "رحلة الهلال والنجوم في السماء",
            channelTitle: "تأملات السماء والفضاء",
            category: "فلك وتأمل",
            coverUrl: "/assets/art/space.jpg",
            streamUrl: "/assets/art/space.jpg#visual-clip-space",
            durationSec: 210
          },
          {
            id: "vid_science_seed",
            title: "كيف تنبت البذرة تحت قطرات المطر",
            channelTitle: "المكتشف الصغير والعلوم",
            category: "علوم واكتشاف",
            coverUrl: "/assets/art/science.jpg",
            streamUrl: "/assets/art/science.jpg#visual-clip-science",
            durationSec: 150
          }
        ],
        stories: getBuiltinStoriesCatalog(),
        games: [
          {
            id: "game_memory_orchard",
            slug: "memory-orchard",
            title: "بستان الذاكرة",
            subtitle: "مطابقة النباتات والفوانيس والنجوم بهدوء",
            category: "تركيز وذاكرة",
            ageRange: "4–9 سنوات",
            coverUrl: "/assets/art/garden.jpg",
            config: {}
          },
          {
            id: "game_calm_canvas",
            slug: "calm-canvas",
            title: "مرسم الألوان والزخارف",
            subtitle: "رسم حر وأختام زخارف هندسية ونباتية مع معرض لوحاتك",
            category: "رسم وإبداع",
            ageRange: "3–11 سنة",
            coverUrl: "/assets/art/drawing.jpg",
            config: {}
          },
          {
            id: "game_arabic_garden",
            slug: "arabic-garden",
            title: "حديقة الحروف والكلمات",
            subtitle: "تكوين كلمات الطبيعة العربية المشكولة لتزهر النبتة",
            category: "لغة عربية",
            ageRange: "5–10 سنوات",
            coverUrl: "/assets/art/stories.jpg",
            config: {}
          },
          {
            id: "game_lantern_tangram",
            slug: "lantern-tangram",
            title: "تركيب الأشكال الهندسية",
            subtitle: "فسيفساء البيت والقارب والفانوس والشجرة والجسر",
            category: "منطق وهندسة",
            ageRange: "5–11 سنة",
            coverUrl: "/assets/art/science.jpg",
            config: {}
          }
        ]
      }
    };
  }

  function getBuiltinStoriesCatalog() {
    return [
      {
        id: "story_seed_journey",
        title: "رحلة البذرة",
        subtitle: "مِنْ حَبَّةٍ صَغِيرَةٍ فِي التُّرَابِ إِلَى شَجَرَةٍ مُثْمِرَة",
        category: "طبيعة وتأمل",
        coverUrl: "/assets/stories/seed-journey/p6.png",
        pages: [
          { img: "/assets/stories/seed-journey/p1.png", text: "بذرةٌ صغيرةٌ نامتْ في التراب." },
          { img: "/assets/stories/seed-journey/p2.png", text: "جاءَ المطرُ فشربتِ البذرةُ الماء." },
          { img: "/assets/stories/seed-journey/p3.png", text: "طلعتْ ورقتانِ خضراوانِ نحو الشمس." },
          { img: "/assets/stories/seed-journey/p4.png", text: "كبرتِ النبتةُ يومًا بعد يوم." },
          { img: "/assets/stories/seed-journey/p5.png", text: "صارتْ شجرةً لها أغصانٌ كثيرة." },
          { img: "/assets/stories/seed-journey/p6.png", text: "وفي الشجرةِ ثمرٌ وظلٌّ للجميع." }
        ]
      },
      {
        id: "story_night_lantern",
        title: "فانوسُ اللَّيْلِ الهَادِئ",
        subtitle: "سَكِينَةُ المَسَاءِ وَذِكْرُ اللَّهِ وَالشُّكْرُ قَبْلَ النَّوْم",
        category: "قيم وسكينة",
        coverUrl: "/assets/art/night.jpg",
        pages: [
          { img: "/assets/art/night.jpg", text: "حِينَ يَهْدَأُ المَسَاءُ، يُضِيءُ فَانُوسٌ دَافِئٌ بِجِوَارِ النَّافِذَةِ وَتَسْكُنُ الأَصْوَاتُ فِي البَيْتِ." },
          { img: "/assets/art/prayer.jpg", text: "عَلَى سَجَّادَةِ الصَّلَاةِ نَسْجُدُ فِي طُمَأْنِينَةٍ، وَنَحْمَدُ اللَّهَ عَلَى نِعَمِ اليَوْمِ كُلِّهَا." },
          { img: "/assets/art/space.jpg", text: "فِي السَّمَاءِ نُجُومٌ بَعِيدَةٌ وَهِلَالٌ مُنِيرٌ يَدُلُّنَا عَلَى عَظَمَةِ الخَالِقِ وَإِتْقَانِهِ." },
          { img: "/assets/art/garden.jpg", text: "تَسْتَرِيحُ الأَشْجَارُ وَالأَزْهَارُ فِي البُسْتَانِ تَحْتَ نَسِيمِ اللَّيْلِ العَلِيلِ بِسَلَامٍ." },
          { img: "/assets/art/hero.jpg", text: "نَقْرَأُ أَذْكَارَ المَسَاءِ بِقَلْبٍ شَاكِرٍ، وَنَسْتَعِدُّ لِفَجْرٍ جَدِيدٍ مَلِيءٍ بِالخَيْرِ وَالعَمَلِ." }
        ]
      },
      {
        id: "story_rain_valley",
        title: "قَطْرَةُ المَطَرِ وَالوَادِي",
        subtitle: "رِحْلَةُ المَاءِ مِنَ البَحْرِ وَالسَّحَابِ إِلَى الأَرْضِ الخَضْرَاء",
        category: "علوم وبيئة",
        coverUrl: "/assets/art/nature.jpg",
        pages: [
          { img: "/assets/art/sea.jpg", text: "أَشْرَقَتِ الشَّمْسُ عَلَى مِيَاهِ البَحْرِ الوَاسِعِ، فَارْتَفَعَ بُخَارٌ خَفِيفٌ نَحْوَ الأَعَالِي." },
          { img: "/assets/art/nature.jpg", text: "تَجَمَّعَ البُخَارُ فِي غُيُومٍ بَيْضَاءَ سَارَتْ بِهَا الرِّيَاحُ فَوْقَ الجِبَالِ وَالوِدْيَانِ." },
          { img: "/assets/art/science.jpg", text: "بَرَدَتِ الغُيُومُ فَنَزَلَتْ قَطَرَاتُ المَطَرِ الصَّافِيَةُ تَرْوِي التُّرْبَةَ العَطْشَى قَطْرَةً بَعْدَ قَطْرَةٍ." },
          { img: "/assets/art/garden.jpg", text: "اخْضَرَّ الوَادِي وَأَثْمَرَتِ البَسَاتِينُ، وَجَرَى الجَدْوَلُ الرَّقْرَاقُ يَسْقِي الزَّرْعَ وَالشَّجَرَ." },
          { img: "/assets/art/quota.jpg", text: "المَاءُ أَمَانَةٌ غَالِيَةٌ؛ نَسْتَعْمِلُهُ بِاعْتِدَالٍ وَلَا نُسْرِفُ، لِتَبْقَى أَرْضُنَا حَيَّةً جَمِيلَةً." }
        ]
      },
      {
        id: "story_star_compass",
        title: "رِحْلَةُ البُوصَلَةِ وَالنُّجُوم",
        subtitle: "كَيْفَ اهْتَدَى الرَّحَّالَةُ بِالكَوَاكِبِ وَالرِّيَاحِ عَبْرَ البِحَارِ وَالصَّحَارِي",
        category: "فلك واكتشاف",
        coverUrl: "/assets/art/space.jpg",
        pages: [
          { img: "/assets/art/space.jpg", text: "فِي اللَّيَالِي الصَّافِيَةِ، تَتَلَأْلَأُ النُّجُومُ فِي السَّمَاءِ كَمَصَابِيحَ ثَابِتَةٍ تَرْسُمُ دُرُوبَ السَّفَرِ." },
          { img: "/assets/art/sea.jpg", text: "عَبْرَ البِحَارِ الوَاسِعَةِ، رَاقَبَ المَلَّاحُونَ نَجْمَ الشَّمَالِ لِيَعْرِفُوا اتِّجَاهَ سُفُنِهِمْ بِدِقَّةٍ." },
          { img: "/assets/art/science.jpg", text: "طَوَّرَ العُلَمَاءُ البُوصَلَةَ وَالإِسْطُرْلَابَ لِقِيَاسِ ارْتِفَاعِ الكَوَاكِبِ وَتَحْدِيدِ المَوَاقِيتِ وَالقِبْلَةِ." },
          { img: "/assets/art/hero.jpg", text: "العِلْمُ وَالتَّأَمُّلُ فِي مَلَكُوتِ السَّمَاوَاتِ وَالأَرْضِ يَفْتَحَانِ لَنَا آفَاقَ المَعْرِفَةِ وَالإِتْقَانِ." }
        ]
      }
    ];
  }

  /* ============================================================================
   * طبقة الاتصال والمزامنة وصندوق الأحداث المحلي (Offline Outbox + /rpc)
   * ============================================================================ */
  async function callRpc(payload) {
    const res = await fetch("/rpc", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    return data;
  }

  function queueEvent(eventPayload) {
    if (state.isPreview) {
      return;
    }
    const ev = Object.assign(
      {
        id: makeEventId(),
        t: Date.now()
      },
      eventPayload
    );
    const outbox = readJsonLS(LS_OUTBOX, []);
    outbox.push(ev);
    if (outbox.length > 2000) {
      outbox.splice(0, outbox.length - 2000);
    }
    writeJsonLS(LS_OUTBOX, outbox);
    flushOutbox();
  }

  async function flushOutbox() {
    if (state.isPreview || !state.token || state.flushingOutbox) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;

    const outbox = readJsonLS(LS_OUTBOX, []);
    if (!Array.isArray(outbox) || outbox.length === 0) return;

    state.flushingOutbox = true;
    try {
      const batch = outbox.slice(0, 100);
      const res = await callRpc({
        action: "events",
        token: state.token,
        events: batch
      });

      if (res && (res.error === "unpaired" || res.paired === false)) {
        handleUnpairedReset();
        return;
      }

      if (res && res.ok) {
        const ackSet = {};
        if (Array.isArray(res.ack)) {
          for (let i = 0; i < res.ack.length; i++) {
            ackSet[res.ack[i]] = true;
          }
        } else {
          for (let i = 0; i < batch.length; i++) {
            ackSet[batch[i].id] = true;
          }
        }
        const currentOutbox = readJsonLS(LS_OUTBOX, []);
        const remaining = currentOutbox.filter(function (item) {
          return !ackSet[item.id];
        });
        writeJsonLS(LS_OUTBOX, remaining);
        if (remaining.length > 0) {
          setTimeout(flushOutbox, 400);
        }
      }
    } catch (_err) {
      // سيعاد الإرسال تلقائياً فور عودة الاتصال بالإنترنت
    } finally {
      state.flushingOutbox = false;
    }
  }

  async function syncChildConfig() {
    if (state.isPreview || !state.token) return false;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return false;

    try {
      const res = await callRpc({
        action: "child_config",
        token: state.token,
        device: state.deviceId
      });

      if (!res || res.error === "unpaired" || (res.config && res.config.paired === false)) {
        if (res && (res.error === "unpaired" || (res.config && res.config.paired === false))) {
          handleUnpairedReset();
        }
        return false;
      }

      if (res.ok && res.config) {
        applyIncomingConfig(res.config, res.today_completed_tasks, res.today_watched_sec);
        return true;
      }
    } catch (_err) {
      // يستمر العمل بالنسخة المحفوظة محلياً في وضع عدم الاتصال
    }
    return false;
  }

  function isQuietMode() {
    return Boolean(state.config && state.config.rules && state.config.rules.quiet_mode === true);
  }

  function applyIncomingConfig(cfg, serverCompletedTasks, serverWatchedSec) {
    state.config = cfg;
    if (!state.isPreview) {
      writeJsonLS(LS_CONFIG, cfg);
      scheduleOfflineCatalogPrefetch(cfg);
    }

    applyChildAccent(cfg && cfg.color ? cfg.color : "#FF9A3C");

    const nowParts = getRiyadhTimeParts();
    const childId = cfg.id || "default";

    if (typeof serverWatchedSec === "number" && serverWatchedSec > 0) {
      const localSec = getWatchedTodaySec();
      if (serverWatchedSec > localSec) {
        setWatchedTodaySec(serverWatchedSec);
      }
    }

    if (Array.isArray(serverCompletedTasks)) {
      const doneKey = "hadaiq_kid_done_" + childId + "_" + nowParts.dateStr;
      const doneMap = readJsonLS(doneKey, {});
      const pendingOutbox = readJsonLS(LS_OUTBOX, []);
      const pendingTaskState = {};
      for (let i = 0; i < pendingOutbox.length; i++) {
        const ev = pendingOutbox[i];
        if (ev.type === "task_done" && ev.task) pendingTaskState[ev.task] = true;
        if (ev.type === "task_undone" && ev.task) pendingTaskState[ev.task] = false;
      }
      for (let i = 0; i < serverCompletedTasks.length; i++) {
        const tid = serverCompletedTasks[i];
        if (pendingTaskState[tid] !== false) {
          doneMap[tid] = true;
          ensureSproutAtLeast(childId, tid, 1);
        }
      }
      writeJsonLS(doneKey, doneMap);
    }

    const confirmedToday =
      cfg.confirmed && Array.isArray(cfg.confirmed[nowParts.dateStr])
        ? cfg.confirmed[nowParts.dateStr]
        : [];
    for (let i = 0; i < confirmedToday.length; i++) {
      ensureSproutAtLeast(childId, confirmedToday[i], 3);
    }

    renderShellChrome();
    renderNav();

    // إغلاق أي نافذة مفتوحة فوراً إذا أغلق ولي الأمر تبويبها أو فعّل وضع السكينة عن بُعد
    if ((!isPlaceEnabled("watch") || isQuietMode() || !checkWatchPermissionStatus().allowed) && state.activeVideo) {
      closeVideoModal();
    }
    if (!isPlaceEnabled("stories") && state.activeStory) {
      closeStoryModal();
    }
    if ((!isPlaceEnabled("games") || isQuietMode()) && state.activeGame) {
      closeGameModal();
    }

    const appShellEl = document.getElementById("app-shell");
    if ((state.token || state.isPreview) && appShellEl && appShellEl.hidden) {
      enterAppShell();
    }

    if (!state.activeTab || !isPlaceEnabled(state.activeTab)) {
      const firstAllowed = getInitialLandingTab();
      if (firstAllowed) {
        openTab(firstAllowed);
      } else {
        state.activeTab = null;
        renderAllDisabledRest();
      }
    } else {
      renderActiveTabView();
    }
  }

  /* ============================================================================
   * شاشة الاقتران برمز 6 أرقام (بدون أي إعدادات لولي الأمر على جهاز الطفل)
   * ============================================================================ */
  function stopPairingPoll() {
    if (state.pairPollTimer) {
      clearInterval(state.pairPollTimer);
      state.pairPollTimer = null;
    }
  }

  function handleUnpairedReset() {
    stopPairingPoll();
    state.token = "";
    state.isPreview = false;
    state.config = null;
    state.activeTab = null;
    state.videoPendingSec = 0;
    state.gameOpenedAtMs = 0;
    applyChildAccent("#FF9A3C");
    try {
      localStorage.removeItem(LS_TOKEN);
      localStorage.removeItem(LS_CONFIG);
      localStorage.removeItem(LS_OUTBOX);
    } catch (_e) {}
    stopAllOverlays();
    showPairingScreen();
  }

  function showPairingScreen() {
    document.getElementById("app-shell").hidden = true;
    const pairingScreen = document.getElementById("pairing-screen");
    pairingScreen.hidden = false;

    const previewBtn = document.getElementById("btn-preview-offline");
    const params = new URLSearchParams(window.location.search);
    previewBtn.hidden = params.get("preview") !== "1";

    startNewPairingCode();
  }

  async function startNewPairingCode() {
    stopPairingPoll();
    const codeText = document.getElementById("pairing-code-text");
    const statusText = document.getElementById("pairing-status-text");

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      codeText.textContent = "--- ---";
      statusText.textContent = "الجهاز غير متصل بالإنترنت حالياً. صل الشبكة لإصدار رمز الاقتران الأول.";
      return;
    }

    codeText.textContent = "000 000";
    statusText.textContent = "جاري إصدار رمز اقتران جديد...";

    try {
      const res = await callRpc({
        action: "pair_start",
        device: state.deviceId
      });

      if (res && res.ok && res.code) {
        state.pairCode = String(res.code).trim();
        codeText.textContent = formatPairingCodeAr(state.pairCode);
        statusText.textContent =
          "بانتظار إدخال الرمز لدى الشخص الذي يدير أسرتك...";
        state.pairPollTimer = setInterval(pollPairingStatus, 5000);
      } else {
        codeText.textContent = "--- ---";
        statusText.textContent =
          (res && res.message) || "تعذر إصدار الرمز الآن، اضغط «إصدار رمز جديد» للمحاولة.";
      }
    } catch (_err) {
      codeText.textContent = "--- ---";
      statusText.textContent = "تعذر الاتصال بالخادم، تحقق من الشبكة ثم اضغط «إصدار رمز جديد».";
    }
  }

  async function pollPairingStatus() {
    if (!state.pairCode || state.token || state.isPreview) {
      stopPairingPoll();
      return;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return;
    }

    const statusText = document.getElementById("pairing-status-text");
    try {
      const res = await callRpc({
        action: "pair_poll",
        device: state.deviceId,
        code: state.pairCode
      });

      if (!res) return;

      if (res.ok && (res.status === "linked" || res.paired === true) && res.token) {
        stopPairingPoll();
        state.token = res.token;
        try {
          localStorage.setItem(LS_TOKEN, res.token);
        } catch (_e) {}
        statusText.textContent = "تم تجهيز حديقتك! جاري فتحها الآن...";
        const ok = await syncChildConfig();
        if (ok) {
          enterAppShell();
        } else {
          statusText.textContent = "تم تجهيز حديقتك! سنفتحها تلقائياً فور استقرار الاتصال...";
        }
        return;
      }

      if (!res.ok && (res.error === "expired" || res.error === "used" || res.error === "bad_code")) {
        stopPairingPoll();
        statusText.textContent = "انتهت صلاحية الرمز، نُصدر رمزاً جديداً الآن...";
        setTimeout(startNewPairingCode, 1200);
      }
    } catch (_err) {
      // يستمر الفحص الهادئ كل 5 ثوانٍ
    }
  }

  function enterPreviewMode() {
    stopPairingPoll();
    state.isPreview = true;
    const sample = buildOfflinePreviewConfig();
    applyIncomingConfig(sample, ["pray"], 0);
    enterAppShell();
  }

  function enterAppShell() {
    document.getElementById("pairing-screen").hidden = true;
    document.getElementById("app-shell").hidden = false;
    renderShellChrome();
    renderNav();
    const initialTab =
      state.activeTab && isPlaceEnabled(state.activeTab)
        ? state.activeTab
        : getInitialLandingTab();
    if (initialTab) {
      openTab(initialTab);
    } else {
      renderAllDisabledRest();
    }
  }

  /* ============================================================================
   * الحماية المزدوجة للتبويبات (Two-Layer Tab Enforcement)
   * ============================================================================ */
  function isRoomEnabled(roomKey) {
    return Boolean(
      state.config &&
        state.config.places &&
        state.config.places[roomKey] === true
    );
  }

  function getEnabledRooms() {
    return ROOM_ORDER.filter(isRoomEnabled);
  }

  function isPlaceEnabled(tabKey) {
    if (tabKey === "settings") {
      return true;
    }
    if (tabKey === "home") {
      return getEnabledRooms().length > 0;
    }
    return isRoomEnabled(tabKey);
  }

  function getInitialLandingTab() {
    const rooms = getEnabledRooms();
    return rooms.length > 0 ? "home" : null;
  }

  // الطبقة الأولى (UI): شريط التنقل يرسم فقط الأركان المسموحة، وتختفي المعطّلة تماماً دون أقفال
  function renderNav() {
    const nav = document.getElementById("kid-nav");
    const rail = document.getElementById("kid-rail");
    if (!nav) return;
    if (rail) rail.hidden = false;

    const allowedTabs = NAV_ORDER.filter(isPlaceEnabled);
    nav.hidden = false;
    let html = "";
    allowedTabs.forEach(function (tabKey) {
      const meta = TAB_META[tabKey];
      const activeCls = state.activeTab === tabKey ? "is-active" : "";
      const extraCls = tabKey === "settings" ? " is-settings-tab" : "";
      html +=
        '<button type="button" class="kid-nav-btn ' +
        activeCls +
        extraCls +
        '" data-tab="' +
        tabKey +
        '" aria-current="' +
        (state.activeTab === tabKey ? "page" : "false") +
        '">' +
        '<span class="nav-ic" aria-hidden="true">' +
        meta.icon +
        "</span>" +
        '<span class="nav-lbl">' +
        meta.label +
        "</span>" +
        "</button>";
    });
    nav.innerHTML = html;

    const btns = nav.querySelectorAll("[data-tab]");
    for (let i = 0; i < btns.length; i++) {
      btns[i].addEventListener("click", function () {
        openTab(this.getAttribute("data-tab"));
      });
    }
  }

  // الطبقة الثانية (Router): openTab تعيد التحقق وترفض تركيب أي ركن غير مفعّل
  function openTab(tabKey) {
    if (!TAB_META[tabKey] || !isPlaceEnabled(tabKey)) {
      return false;
    }
    state.activeTab = tabKey;
    renderNav();
    renderActiveTabView();
    const stage = document.getElementById("main-stage");
    if (stage) {
      stage.scrollTop = 0;
    }
    return true;
  }

  function renderActiveTabView() {
    applyKidAppearance(getKidPrefs());
    const shell = document.getElementById("app-shell");
    if (shell) {
      shell.setAttribute("data-room", state.activeTab || "home");
    }
    if (!state.activeTab || !isPlaceEnabled(state.activeTab)) {
      renderAllDisabledRest();
      return;
    }
    if (state.activeTab === "home") {
      renderHomeTab();
    } else if (state.activeTab === "watch") {
      renderWatchTab();
    } else if (state.activeTab === "stories") {
      renderStoriesTab();
    } else if (state.activeTab === "games") {
      renderGamesTab();
    } else if (state.activeTab === "seeds") {
      renderSeedsTab();
    } else if (state.activeTab === "settings") {
      renderSettingsTab();
    }
  }

  function getTodayTaskSummary() {
    const cfg = state.config || {};
    const childId = cfg.id || "default";
    const nowParts = getRiyadhTimeParts();
    const tasks = getTodaysTasks();
    const doneKey = "hadaiq_kid_done_" + childId + "_" + nowParts.dateStr;
    const doneMap = readJsonLS(doneKey, {});
    const confirmedToday =
      cfg.confirmed && Array.isArray(cfg.confirmed[nowParts.dateStr])
        ? cfg.confirmed[nowParts.dateStr]
        : [];
    let completedCount = 0;
    tasks.forEach(function (t) {
      if (doneMap[t.id] || confirmedToday.indexOf(t.id) !== -1) {
        completedCount++;
      }
    });
    const pct = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;
    const stage = computeBotanicalStage(completedCount, tasks.length);
    return {
      tasks: tasks,
      doneMap: doneMap,
      confirmedToday: confirmedToday,
      completedCount: completedCount,
      totalCount: tasks.length,
      pct: pct,
      stage: stage,
      weekdayAr: WEEKDAY_NAMES_AR[nowParts.weekday] || "اليوم",
      nowParts: nowParts
    };
  }

  function renderHomeTab() {
    const stage = document.getElementById("main-stage");
    const cfg = state.config || {};
    const childName = String(cfg.name || (cfg.child && cfg.child.name) || "صديقنا").trim();
    const summary = getTodayTaskSummary();
    const greetingPrefix = summary.nowParts.hour24 >= 12 ? "مساء الخير" : "صباح الخير";
    const perm = checkWatchPermissionStatus();
    const catalog = cfg.catalog || {};
    const allVideos = Array.isArray(catalog.videos) ? catalog.videos : [];
    const allStories = getInstalledStories();
    const allGames = Array.isArray(catalog.games) ? catalog.games : [];
    const seedsEnabled = isRoomEnabled("seeds");

    // Find best quick-resume video (only if watch is enabled, allowed & not in quiet mode)
    let resumeVideo = null;
    let resumeSec = 0;
    if (isRoomEnabled("watch") && perm.allowed && !isQuietMode() && allVideos.length > 0) {
      const posMap = readJsonLS(LS_VIDEO_POS, {});
      for (let i = 0; i < allVideos.length; i++) {
        const v = allVideos[i];
        const savedPos = Number(posMap[v.id] || 0);
        if (savedPos > 10 && (!v.durationSec || savedPos < v.durationSec - 15)) {
          resumeVideo = v;
          resumeSec = savedPos;
          break;
        }
      }
      if (!resumeVideo) {
        resumeVideo = allVideos[0];
      }
    }

    const enabledRooms = getEnabledRooms();
    const portalsMeta = {
      watch: {
        title: "المسرح",
        well: "terra",
        sub: allVideos.length > 0 ? toAr(allVideos.length) + " مقاطع متاحة" : "المشاهدة الهادئة"
      },
      stories: {
        title: "المكتبة",
        well: "teal",
        sub: allStories.length > 0 ? toAr(allStories.length) + " قصص وكتب" : "قصص وحكايات"
      },
      games: {
        title: "الألعاب",
        well: "plum",
        sub: allGames.length > 0 ? toAr(allGames.length) + " ألعاب هادئة" : "ألعاب ذكية"
      },
      seeds: {
        title: "المهام",
        well: "sage",
        sub: summary.totalCount > 0 ? toAr(summary.completedCount) + "/" + toAr(summary.totalCount) + " مكتملة" : "مهام اليوم"
      }
    };

    const primaryCtaTab = isRoomEnabled("seeds")
      ? "seeds"
      : enabledRooms[0] || "settings";
    const primaryCtaLabel = isRoomEnabled("seeds")
      ? (summary.totalCount > 0 && summary.completedCount === summary.totalCount ? "استعرض إنجازاتك" : "افتح مهام اليوم")
      : "استكشف حديقتك";

    let portalsHtml = "";
    enabledRooms.forEach(function (roomKey) {
      const pm = portalsMeta[roomKey];
      if (!pm) return;
      portalsHtml +=
        '<button type="button" class="portal-card" data-jump-tab="' + roomKey + '">' +
        '<div class="portal-well ' + pm.well + '">' + (PORTAL_MEDALLIONS[roomKey] || "") + "</div>" +
        '<span class="portal-title">' + pm.title + "</span>" +
        '<span class="portal-sub">' + pm.sub + "</span>" +
        "</button>";
    });

    let resumeHtml = "";
    if (resumeVideo && isRoomEnabled("watch") && perm.allowed && !isQuietMode()) {
      const thumbUrl = safeAssetUrl(resumeVideo.coverUrl, "/assets/art/nature.jpg");
      const hasPos = resumeSec > 10;
      const resumeMeta = hasPos
        ? "توقفت عند " + formatDurationAr(resumeSec) + (resumeVideo.durationSec ? " من " + formatDurationAr(resumeVideo.durationSec) : "")
        : (resumeVideo.durationSec ? "المدة " + formatDurationAr(resumeVideo.durationSec) : "مقطع مختار لك");
      resumeHtml =
        '<section class="quick-resume-card" aria-label="متابعة سريعة">' +
        '<div class="quick-resume-thumb-wrap">' +
        '<img class="quick-resume-thumb" src="' + escapeHtml(thumbUrl) + '" alt="' + escapeHtml(resumeVideo.title) + '">' +
        "</div>" +
        '<div class="quick-resume-copy">' +
        '<span class="quick-resume-kicker">' + (hasPos ? "أكمل من حيث توقفت" : "مقترح للمشاهدة") + "</span>" +
        '<h2 class="quick-resume-title">' + escapeHtml(resumeVideo.title) + "</h2>" +
        '<p class="quick-resume-meta">' + resumeMeta + "</p>" +
        "</div>" +
        '<button type="button" class="kid-btn kid-btn-brand quick-resume-btn" id="btn-home-resume-video">' +
        ICONS.play +
        "<span>" + (hasPos ? "متابعة" : "مشاهدة") + "</span>" +
        "</button>" +
        "</section>";
    } else if (allStories.length > 0 && isRoomEnabled("stories")) {
      const st = allStories[0];
      resumeHtml =
        '<section class="quick-resume-card" aria-label="قصة مقترحة">' +
        '<div class="quick-resume-thumb-wrap">' +
        '<img class="quick-resume-thumb" src="' + escapeHtml(safeAssetUrl(st.coverUrl, "/assets/art/stories.jpg")) + '" alt="' + escapeHtml(st.title) + '">' +
        "</div>" +
        '<div class="quick-resume-copy">' +
        '<span class="quick-resume-kicker">قصة هادئة للقراءة</span>' +
        '<h2 class="quick-resume-title">' + escapeHtml(st.title) + "</h2>" +
        '<p class="quick-resume-meta">' + (st.category ? escapeHtml(st.category) : "مكتبة حدائق") + "</p>" +
        "</div>" +
        '<button type="button" class="kid-btn kid-btn-brand quick-resume-btn" id="btn-home-resume-story">' +
        ICONS.bookSm +
        "<span>اقرأ الآن</span>" +
        "</button>" +
        "</section>";
    }

    let quotaLabel = "";
    if (isRoomEnabled("watch")) {
      if (isQuietMode() || perm.reason === "quiet_mode") {
        quotaLabel = "وقت سكينة هادئ";
      } else if (perm.allowed) {
        quotaLabel = "المشاهدة المتبقية: " + toAr(perm.remainingMin || 0) + " د";
      } else if (perm.reason === "outside_window") {
        quotaLabel = "خارج وقت المشاهدة";
      } else {
        quotaLabel = "انتهت حصة اليوم";
      }
    }
    const quotaChip = quotaLabel
      ? '<span class="home-status-pill">' + ICONS.clock + "<span>" + quotaLabel + "</span></span>"
      : "";

    const heroStage = seedsEnabled ? summary.stage : 3;
    const heroKicker = seedsEnabled ? "نبتة حديقتك اليوم" : "واحتك الهادئة";
    const heroTitle = seedsEnabled
      ? (summary.totalCount > 0 && summary.completedCount === summary.totalCount
          ? "أزهرت واحتك بالكامل اليوم"
          : summary.totalCount > 0
            ? "أنجزت " + toAr(summary.completedCount) + " من " + toAr(summary.totalCount) + " مهام"
            : "واحتك هادئة ومستعدة ليومك")
      : "مرحباً بك في حديقتك الآمنة";
    const heroSub = seedsEnabled
      ? BOTANICAL_STAGES[summary.stage]
      : "اختر ركنك المفضل أدناه للاستمتاع بوقت هادئ ومفيد.";
    const heroProgressHtml = seedsEnabled
      ? '<div class="terrarium-progress-well" role="progressbar" aria-valuenow="' + summary.pct + '" aria-valuemin="0" aria-valuemax="100">' +
        '<div class="terrarium-progress-fill" style="width:' + summary.pct + '%"></div>' +
        "</div>"
      : "";
    const heroPctHtml = seedsEnabled
      ? '<span class="terrarium-pct-badge">' + toAr(summary.pct) + "%</span>"
      : "";

    const html =
      '<div class="room-container oasis-home">' +
      '<header class="home-header">' +
      '<div class="home-greeting-block">' +
      '<span class="home-date-kicker">' + summary.weekdayAr + " · " + greetingPrefix + "</span>" +
      '<h1 class="home-greeting-title">أهلاً يا ' + escapeHtml(childName) + "</h1>" +
      "</div>" +
      '<div class="home-header-pills">' + quotaChip + "</div>" +
      "</header>" +

      '<section class="terrarium-hero" aria-label="واحتك اليوم">' +
      '<div class="terrarium-copy">' +
      '<span class="terrarium-kicker">' + heroKicker + "</span>" +
      '<h2 class="terrarium-title">' + heroTitle + "</h2>" +
      '<p class="terrarium-sub">' + heroSub + "</p>" +
      heroProgressHtml +
      '<div class="terrarium-actions">' +
      '<button type="button" class="terrarium-cta-btn" data-jump-tab="' + primaryCtaTab + '">' +
      "<span>" + primaryCtaLabel + "</span>" +
      "</button>" +
      heroPctHtml +
      "</div>" +
      "</div>" +
      '<div class="terrarium-arch" aria-hidden="true">' +
      renderTerrariumPlant(heroStage, "home", 112) +
      "</div>" +
      "</section>" +

      resumeHtml +

      '<div class="home-section-head">' +
      '<h2 class="home-section-title">أركان حديقتك</h2>' +
      "</div>" +
      '<div class="portal-grid">' + portalsHtml + "</div>" +
      "</div>";

    stage.innerHTML = html;
    bindJumpTabHandlers(stage);

    const resumeVidBtn = document.getElementById("btn-home-resume-video");
    if (resumeVidBtn && resumeVideo) {
      resumeVidBtn.addEventListener("click", function () {
        const curPerm = checkWatchPermissionStatus();
        if (!curPerm.allowed) {
          openTab("watch");
          return;
        }
        openVideoModal(resumeVideo);
      });
    }
    const resumeStoryBtn = document.getElementById("btn-home-resume-story");
    if (resumeStoryBtn && allStories.length > 0) {
      resumeStoryBtn.addEventListener("click", function () {
        openStoryModal(allStories[0]);
      });
    }
  }

  function renderSettingsTab() {
    const stage = document.getElementById("main-stage");
    const prefs = getKidPrefs();
    const cfg = state.config || {};
    const childName = (cfg.child && cfg.child.name) || cfg.name || "المستخدم";
    const perm = checkWatchPermissionStatus();
    const cachedCount = Object.keys(state.cachedMediaMap || {}).length;

    const modeOptions = [
      { id: "light", title: "نهار الواحة", sub: "خزف رملي دافئ ومريح للقراءة والاستخدام النهاري" },
      { id: "dark", title: "سهرة دافئة", sub: "إضاءة مسائية هادئة ومريحة للعين قبل النوم" }
    ];

    const fontOptions = [
      { id: "normal", title: "عادي" },
      { id: "medium", title: "متوسط" },
      { id: "large", title: "كبير" }
    ];

    const accentOptions = [
      { id: "classic", title: "كلاسيكي دافئ" },
      { id: "blue", title: "أزرق احترافي" },
      { id: "emerald", title: "أخضر متوازن" },
      { id: "neutral", title: "رمادي محايد" }
    ];

    const rateOptions = [
      { id: "slow", title: "هادئة" },
      { id: "normal", title: "طبيعية" },
      { id: "fast", title: "سريعة" }
    ];

    let html =
      '<div class="room-container settings-page">' +
      '<header class="pro-section-header">' +
      '<div>' +
      '<h1 class="pro-page-title">الإعدادات والتفضيلات</h1>' +
      '<p class="pro-page-sub">خصّص مظهر المنصة وإعدادات الصوت والقراءة والتخزين المحلي على جهازك</p>' +
      "</div>" +
      "</header>" +

      '<div class="settings-grid">' +
      // Card 1: Appearance Mode & Text Color Scheme
      '<section class="settings-card">' +
      '<h2 class="settings-card-title">المظهر ونمط العرض</h2>' +
      '<div class="settings-field">' +
      '<span class="settings-label">نمط الإضاءة</span>' +
      '<div class="settings-text-choices cols-2">' +
      modeOptions.map(function (m) {
        const act = prefs.mode === m.id;
        return (
          '<button type="button" class="settings-choice-btn' + (act ? " is-selected" : "") + '" data-pref-mode="' + m.id + '" aria-pressed="' + (act ? "true" : "false") + '">' +
          '<span class="choice-main">' + m.title + "</span>" +
          '<span class="choice-sub">' + m.sub + "</span>" +
          "</button>"
        );
      }).join("") +
      "</div>" +
      "</div>" +

      '<div class="settings-field">' +
      '<span class="settings-label">نسق الألوان</span>' +
      '<div class="settings-text-choices cols-4">' +
      accentOptions.map(function (a) {
        const act = prefs.accent === a.id;
        return (
          '<button type="button" class="settings-choice-btn is-compact' + (act ? " is-selected" : "") + '" data-pref-accent="' + a.id + '" aria-pressed="' + (act ? "true" : "false") + '">' +
          '<span class="choice-main">' + a.title + "</span>" +
          "</button>"
        );
      }).join("") +
      "</div>" +
      "</div>" +

      '<div class="settings-field">' +
      '<span class="settings-label">حجم الخط</span>' +
      '<div class="settings-text-choices cols-3">' +
      fontOptions.map(function (f) {
        const act = (prefs.fontSize || "normal") === f.id;
        return (
          '<button type="button" class="settings-choice-btn is-compact' + (act ? " is-selected" : "") + '" data-pref-font="' + f.id + '" aria-pressed="' + (act ? "true" : "false") + '">' +
          '<span class="choice-main">' + f.title + "</span>" +
          "</button>"
        );
      }).join("") +
      "</div>" +
      "</div>" +
      "</section>" +

      // Card 2: Audio & Reading Preferences
      '<section class="settings-card">' +
      '<h2 class="settings-card-title">الصوت والقراءة الرقمية</h2>' +
      '<div class="settings-field">' +
      '<span class="settings-label">المؤثرات الصوتية في المهام</span>' +
      '<div class="settings-text-choices cols-2">' +
      '<button type="button" class="settings-choice-btn is-compact' + (prefs.sound ? " is-selected" : "") + '" data-pref-sound="on" aria-pressed="' + (prefs.sound ? "true" : "false") + '"><span class="choice-main">مفعّلة</span></button>' +
      '<button type="button" class="settings-choice-btn is-compact' + (!prefs.sound ? " is-selected" : "") + '" data-pref-sound="off" aria-pressed="' + (!prefs.sound ? "true" : "false") + '"><span class="choice-main">صامتة</span></button>' +
      "</div>" +
      "</div>" +

      '<div class="settings-field">' +
      '<span class="settings-label">سرعة القراءة الصوتية للكتب</span>' +
      '<div class="settings-text-choices cols-3">' +
      rateOptions.map(function (r) {
        const act = prefs.speechRate === r.id;
        return (
          '<button type="button" class="settings-choice-btn is-compact' + (act ? " is-selected" : "") + '" data-pref-rate="' + r.id + '" aria-pressed="' + (act ? "true" : "false") + '">' +
          '<span class="choice-main">' + r.title + "</span>" +
          "</button>"
        );
      }).join("") +
      "</div>" +
      "</div>" +
      '<div class="settings-actions-row">' +
      '<button type="button" class="kid-btn kid-btn-surface" id="btn-test-speech">' + ICONS.speaker + "<span>تجربة صوت القراءة</span></button>" +
      "</div>" +
      "</section>" +

      // Card 3: Account, Quota & Offline Storage
      '<section class="settings-card settings-card-wide">' +
      '<h2 class="settings-card-title">الحساب والتخزين بلا إنترنت</h2>' +
      '<div class="settings-info-strip">' +
      '<div class="settings-stat-item"><span class="stat-lbl">الملف الشخصي</span><strong class="stat-val">' + escapeHtml(childName) + "</strong></div>" +
      (isRoomEnabled("watch")
        ? '<div class="settings-stat-item"><span class="stat-lbl">حصة المشاهدة اليوم</span><strong class="stat-val">' +
          (perm.allowed
            ? toAr(perm.remainingMin || 0) + " دقيقة متبقية"
            : perm.reason === "outside_window"
              ? "خارج وقت المشاهدة"
              : perm.reason === "quiet_mode"
                ? "وقت سكينة هادئ"
                : "انتهت حصة اليوم") +
          "</strong></div>"
        : "") +
      '<div class="settings-stat-item"><span class="stat-lbl">المقاطع المحفوظة على الجهاز</span><strong class="stat-val">' + toAr(cachedCount) + " مقاطع</strong></div>" +
      "</div>" +
      '<div class="settings-actions-row">' +
      '<button type="button" class="kid-btn kid-btn-brand" id="btn-settings-sync">' + phIcon("arrows-clockwise", 20) + "<span>مزامنة المحتوى الآن</span></button>" +
      (cachedCount > 0
        ? '<button type="button" class="kid-btn kid-btn-surface" id="btn-settings-clear-cache"><span>تفريغ المقاطع المحفوظة</span></button>'
        : "") +
      "</div>" +
      "</section>" +
      "</div>" +
      "</div>";

    stage.innerHTML = html;

    const modeBtns = stage.querySelectorAll("[data-pref-mode]");
    for (let i = 0; i < modeBtns.length; i++) {
      modeBtns[i].addEventListener("click", function () {
        saveKidPrefs({ mode: this.getAttribute("data-pref-mode") });
        renderSettingsTab();
      });
    }
    const accBtns = stage.querySelectorAll("[data-pref-accent]");
    for (let i = 0; i < accBtns.length; i++) {
      accBtns[i].addEventListener("click", function () {
        saveKidPrefs({ accent: this.getAttribute("data-pref-accent") });
        renderSettingsTab();
      });
    }
    const sndBtns = stage.querySelectorAll("[data-pref-sound]");
    for (let i = 0; i < sndBtns.length; i++) {
      sndBtns[i].addEventListener("click", function () {
        saveKidPrefs({ sound: this.getAttribute("data-pref-sound") === "on" });
        renderSettingsTab();
      });
    }
    const fontBtns = stage.querySelectorAll("[data-pref-font]");
    for (let i = 0; i < fontBtns.length; i++) {
      fontBtns[i].addEventListener("click", function () {
        saveKidPrefs({ fontSize: this.getAttribute("data-pref-font") });
        renderSettingsTab();
      });
    }
    const rateBtns = stage.querySelectorAll("[data-pref-rate]");
    for (let i = 0; i < rateBtns.length; i++) {
      rateBtns[i].addEventListener("click", function () {
        saveKidPrefs({ speechRate: this.getAttribute("data-pref-rate") });
        renderSettingsTab();
      });
    }
    const testSpeechBtn = document.getElementById("btn-test-speech");
    if (testSpeechBtn) {
      testSpeechBtn.addEventListener("click", function () {
        speakArabicNote("أهلاً بك في واحة حدائق الهادئة. هذه تجربة لسرعة القراءة الصوتية.");
      });
    }
    const syncBtn = document.getElementById("btn-settings-sync");
    if (syncBtn) {
      syncBtn.addEventListener("click", async function () {
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          showToast("الجهاز غير متصل بالإنترنت حالياً؛ تعمل النسخة المحفوظة محلياً.");
          return;
        }
        const ok = await syncChildConfig();
        if (ok) {
          showToast("تم تحديث البيانات والمزامنة.");
        } else {
          showToast("تعذر الاتصال بالخادم الآن؛ تستمر النسخة المحفوظة محلياً.");
        }
      });
    }
    const clearBtn = document.getElementById("btn-settings-clear-cache");
    if (clearBtn) {
      clearBtn.addEventListener("click", async function () {
        try {
          if ("caches" in window) await caches.delete(OFFLINE_MEDIA_CACHE);
        } catch (_e) {}
        state.cachedMediaMap = {};
        state.prefetchedUrls = {};
        writeJsonLS(LS_MEDIA_META, {});
        showToast("تم تفريغ المقاطع المحفوظة من الجهاز.");
        renderSettingsTab();
      });
    }
  }

  function renderAllDisabledRest() {
    const stage = document.getElementById("main-stage");
    stage.innerHTML =
      '<div class="room-container">' +
      '<div class="sunset-rest-card">' +
      '<img class="sunset-rest-img" src="/assets/art/night.jpg" alt="مشهد سكينة المساء">' +
      '<div class="sunset-rest-body">' +
      '<h2 class="sunset-rest-title">الحديقة في وقت راحة هادئ</h2>' +
      '<p class="sunset-rest-desc">حفظك الله! هذا وقت راحة بعيداً عن الشاشة للجلوس مع الأهل أو اللعب في البيت.</p>' +
      "</div>" +
      "</div>" +
      "</div>";
  }

  function getActiveParentMessages() {
    if (!state.config || !Array.isArray(state.config.messages)) return [];
    const dismissed = readJsonLS(LS_DISMISSED_MSGS, {});
    const nowMs = Date.now();
    return state.config.messages.filter(function (m) {
      if (!m || !m.id || !m.text || dismissed[m.id]) return false;
      if (m.until) {
        const untilMs = Date.parse(m.until);
        if (Number.isFinite(untilMs) && untilMs <= nowMs) return false;
      }
      return true;
    });
  }

  function dismissParentMessage(msgId) {
    if (!msgId) return;
    const dismissed = readJsonLS(LS_DISMISSED_MSGS, {});
    dismissed[msgId] = Date.now();
    writeJsonLS(LS_DISMISSED_MSGS, dismissed);
    showToast("وصلت رسالتك");
    renderShellChrome();
  }

  function renderShellChrome() {
    if (!state.config) return;
    const name = String(state.config.name || "ح").trim() || "ح";
    const monogram = document.getElementById("child-monogram");
    const offlinePill = document.getElementById("offline-indicator");
    const tickerText = document.getElementById("ticker-text");
    const dismissBtn = document.getElementById("btn-dismiss-ticker");

    if (monogram) {
      monogram.textContent = name.charAt(0);
      monogram.setAttribute("aria-label", "حديقة " + name);
    }
    if (offlinePill) {
      const hasLocalCopy = Boolean(
        state.isPreview ||
          readJsonLS(LS_CONFIG, null) ||
          Object.keys(state.cachedMediaMap || {}).length > 0
      );
      const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
      offlinePill.hidden = !(hasLocalCopy || isOffline);
      offlinePill.classList.toggle("is-offline", isOffline);
      offlinePill.classList.toggle("is-ready", !isOffline && hasLocalCopy);
      const pillText = document.getElementById("offline-indicator-text");
      if (pillText) {
        pillText.textContent = isOffline ? "وضع عدم الاتصال" : "جاهز بلا إنترنت";
      }
    }

    const activeMsgs = getActiveParentMessages();
    if (tickerText) {
      if (activeMsgs.length > 0) {
        tickerText.textContent = activeMsgs[0].text;
        if (dismissBtn) {
          dismissBtn.hidden = false;
          dismissBtn.setAttribute("data-msg-id", activeMsgs[0].id);
        }
      } else {
        tickerText.textContent = "أهلاً بك في حديقة " + name + " · أتمنى لك وقتاً هادئاً وممتعاً.";
        if (dismissBtn) {
          dismissBtn.hidden = true;
          dismissBtn.removeAttribute("data-msg-id");
        }
      }
    }

    updateClockPill();
  }

  function updateClockPill() {
    const clockEl = document.getElementById("clock-pill");
    if (!clockEl) return;
    const parts = getRiyadhTimeParts();
    clockEl.textContent = formatClock12Ar(parts.hour24, parts.minute);
  }

  /* ============================================================================
   * 0. خريطة الحديقة التفاعلية («الحديقة» — المكان هو القائمة)
   * ============================================================================ */
  function getBestGardenSproutStage() {
    const cfg = state.config;
    if (!cfg) return 0;
    const childId = cfg.id || "default";
    const tasks = getTodaysTasks();
    if (tasks.length === 0) return 1;
    let maxStage = 0;
    tasks.forEach(function (t) {
      const s = getSproutStage(childId, t.id);
      if (s > maxStage) maxStage = s;
    });
    return maxStage;
  }

  function renderGardenHub() {
    const stage = document.getElementById("main-stage");
    const cfg = state.config;
    const childName = escapeHtml((cfg && cfg.name) || "الطفل");
    const storiesCount = getInstalledStories().length;
    const gamesCount =
      cfg && cfg.catalog && Array.isArray(cfg.catalog.games) ? cfg.catalog.games.length : 0;
    const tasks = getTodaysTasks();
    const nowParts = getRiyadhTimeParts();
    const childId = (cfg && cfg.id) || "default";
    const doneMap = readJsonLS("hadaiq_kid_done_" + childId + "_" + nowParts.dateStr, {});
    const confirmedToday =
      cfg && cfg.confirmed && Array.isArray(cfg.confirmed[nowParts.dateStr])
        ? cfg.confirmed[nowParts.dateStr]
        : [];
    let completedTasks = 0;
    tasks.forEach(function (t) {
      if (doneMap[t.id] || confirmedToday.indexOf(t.id) !== -1) completedTasks++;
    });

    const perm = checkWatchPermissionStatus();
    const quiet = isQuietMode();
    const sproutStage = getBestGardenSproutStage();

    let hotspotsHtml = "";

    if (isPlaceEnabled("stories")) {
      hotspotsHtml +=
        '<button type="button" class="garden-hotspot hotspot-stories" data-open-room="stories" aria-label="شجرة الحكايات">' +
        '<div class="hotspot-sign">' +
        '<span class="hotspot-sign-icon" aria-hidden="true">' + ICONS.stories + "</span>" +
        '<span class="hotspot-sign-text">' +
        '<span class="hotspot-title">شجرة الحكايات</span>' +
        '<span class="hotspot-meta">' + toAr(storiesCount) + " حكايات</span>" +
        "</span>" +
        "</div>" +
        "</button>";
    }

    if (isPlaceEnabled("watch")) {
      const watchMeta = quiet
        ? "وقت سكينة"
        : perm.allowed
        ? "متبقي " + toAr(perm.remainingMin) + " د"
        : "وقت راحة";
      hotspotsHtml +=
        '<button type="button" class="garden-hotspot hotspot-watch" data-open-room="watch" aria-label="مسرح الحديقة">' +
        '<div class="hotspot-sign">' +
        '<span class="hotspot-sign-icon" aria-hidden="true">' + ICONS.watch + "</span>" +
        '<span class="hotspot-sign-text">' +
        '<span class="hotspot-title">المسرح</span>' +
        '<span class="hotspot-meta">' + watchMeta + "</span>" +
        "</span>" +
        "</div>" +
        "</button>";
    }

    if (isPlaceEnabled("seeds")) {
      hotspotsHtml +=
        '<button type="button" class="garden-hotspot hotspot-seeds" data-open-room="seeds" aria-label="أحواض بذوري">' +
        '<div class="hotspot-sign">' +
        '<img class="hotspot-sprout-badge" src="/assets/sprouts/' + sproutStage + '.png" alt="">' +
        '<span class="hotspot-sign-text">' +
        '<span class="hotspot-title">أحواض بذوري</span>' +
        '<span class="hotspot-meta">' + toAr(completedTasks) + " من " + toAr(tasks.length) + "</span>" +
        "</span>" +
        "</div>" +
        "</button>";
    }

    if (isPlaceEnabled("games")) {
      const gamesMeta = quiet ? "وقت سكينة" : toAr(gamesCount) + " ألعاب";
      hotspotsHtml +=
        '<button type="button" class="garden-hotspot hotspot-games" data-open-room="games" aria-label="ركن الألعاب">' +
        '<div class="hotspot-sign">' +
        '<span class="hotspot-sign-icon" aria-hidden="true">' + ICONS.games + "</span>" +
        '<span class="hotspot-sign-text">' +
        '<span class="hotspot-title">ركن الألعاب</span>' +
        '<span class="hotspot-meta">' + gamesMeta + "</span>" +
        "</span>" +
        "</div>" +
        "</button>";
    }

    stage.innerHTML =
      '<div class="garden-hub-stage">' +
      '<div class="garden-map-frame">' +
      '<picture class="garden-map-picture">' +
      '<source media="(min-aspect-ratio: 1/1)" srcset="/assets/world/bg_land.png">' +
      '<img class="garden-map-img" src="/assets/world/bg_port.png" alt="خريطة حديقة حدائق المصوّرة">' +
      "</picture>" +
      '<div class="garden-map-vignette" aria-hidden="true"></div>' +
      '<div class="garden-welcome-plaque">' +
      '<span class="garden-welcome-dot" aria-hidden="true"></span>' +
      "<span>حديقة " + childName + "</span>" +
      "</div>" +
      hotspotsHtml +
      "</div>" +
      "</div>";

    const roomBtns = stage.querySelectorAll("[data-open-room]");
    for (let i = 0; i < roomBtns.length; i++) {
      roomBtns[i].addEventListener("click", function () {
        openTab(this.getAttribute("data-open-room"));
      });
    }
  }

  /* ============================================================================
   * 1. تبويب «المسرح والمشاهدة» + الحصة اليومية + الحفظ بلا إنترنت (120 ميجابايت)
   * ============================================================================ */
  function getWatchedTodayKey() {
    const childId = (state.config && state.config.id) || "default";
    const dateStr = getRiyadhTimeParts().dateStr;
    return "hadaiq_kid_watch_sec_" + childId + "_" + dateStr;
  }

  function getWatchedTodaySec() {
    try {
      return Math.max(0, Number(localStorage.getItem(getWatchedTodayKey()) || "0") || 0);
    } catch (_e) {
      return 0;
    }
  }

  function setWatchedTodaySec(sec) {
    try {
      localStorage.setItem(getWatchedTodayKey(), String(Math.max(0, Math.floor(sec))));
    } catch (_e) {}
  }

  function checkWatchPermissionStatus() {
    const cfg = state.config;
    if (!cfg || !cfg.rules) return { allowed: true, remainingMin: 90 };

    if (cfg.rules.quiet_mode === true) {
      return { allowed: false, reason: "quiet_mode", remainingMin: 0 };
    }

    const parts = getRiyadhTimeParts();
    const windowsMap = cfg.rules.windows || {};
    const todayWindows = windowsMap[parts.weekday];

    if (Array.isArray(todayWindows) && todayWindows.length > 0) {
      const nowMinutes = parts.hour24 * 60 + parts.minute;
      let insideWindow = false;
      for (let i = 0; i < todayWindows.length; i++) {
        const pair = todayWindows[i];
        if (!Array.isArray(pair) || pair.length < 2) continue;
        const sMatch = /^(\d{1,2}):(\d{2})$/.exec(String(pair[0]));
        const eMatch = /^(\d{1,2}):(\d{2})$/.exec(String(pair[1]));
        if (!sMatch || !eMatch) continue;
        const startMin = Number(sMatch[1]) * 60 + Number(sMatch[2]);
        const endMin = Number(eMatch[1]) * 60 + Number(eMatch[2]);
        if (nowMinutes >= startMin && nowMinutes <= endMin) {
          insideWindow = true;
          break;
        }
      }
      if (!insideWindow) {
        const firstWin = todayWindows[0];
        return {
          allowed: false,
          reason: "outside_window",
          windowText:
            Array.isArray(firstWin) && firstWin.length >= 2
              ? "من " + formatHHMMTo12Ar(firstWin[0]) + " إلى " + formatHHMMTo12Ar(firstWin[1])
              : ""
        };
      }
    }

    const dayQuotaMin =
      cfg.rules.quota_min && typeof cfg.rules.quota_min.day === "number"
        ? cfg.rules.quota_min.day
        : 90;
    if (dayQuotaMin <= 0) {
      return { allowed: false, reason: "quota_ended", remainingMin: 0 };
    }

    const quotaSec = dayQuotaMin * 60;
    const watchedSec = getWatchedTodaySec();
    if (watchedSec >= quotaSec) {
      return { allowed: false, reason: "quota_ended", remainingMin: 0 };
    }

    const remainingMin = Math.max(1, Math.ceil((quotaSec - watchedSec) / 60));
    return { allowed: true, remainingMin: remainingMin };
  }

  async function refreshCachedMediaIndex() {
    const meta = readJsonLS(LS_MEDIA_META, {});
    if (!("caches" in window)) {
      state.cachedMediaMap = {};
      return;
    }
    try {
      const cache = await caches.open(OFFLINE_MEDIA_CACHE);
      const reqs = await cache.keys();
      const liveUrls = {};
      for (let i = 0; i < reqs.length; i++) {
        liveUrls[reqs[i].url] = true;
      }
      const cleaned = {};
      Object.keys(meta).forEach(function (vidId) {
        const entry = meta[vidId];
        if (entry && entry.absUrl && liveUrls[entry.absUrl]) {
          cleaned[vidId] = entry;
        }
      });
      state.cachedMediaMap = cleaned;
      writeJsonLS(LS_MEDIA_META, cleaned);
    } catch (_e) {
      state.cachedMediaMap = meta;
    }
  }

  function getTotalCachedMediaBytes() {
    let sum = 0;
    Object.keys(state.cachedMediaMap).forEach(function (k) {
      sum += Number(state.cachedMediaMap[k].bytes || 0);
    });
    return sum;
  }

  async function toggleOfflineCacheForVideo(video) {
    if (!video || !video.streamUrl || !("caches" in window)) {
      showToast("الحفظ بلا إنترنت غير مدعوم على هذا المتصفح");
      return;
    }
    if (!state.cachingVideoIds) state.cachingVideoIds = {};
    if (state.cachingVideoIds[video.id]) {
      showToast("جاري حفظ المقطع بالفعل، انتظر لحظات...");
      return;
    }
    const cleanUrl = String(video.streamUrl || "").split("#")[0].trim();
    if (!isSafeAppOrHttpsUrl(cleanUrl)) {
      showToast("رابط هذا المقطع غير صالح للحفظ");
      return;
    }
    const absUrl = new URL(cleanUrl, window.location.origin).href;
    const cache = await caches.open(OFFLINE_MEDIA_CACHE);

    if (state.cachedMediaMap[video.id]) {
      await cache.delete(absUrl);
      delete state.cachedMediaMap[video.id];
      writeJsonLS(LS_MEDIA_META, state.cachedMediaMap);
      showToast("أُزيلت النسخة المحفوظة وتوفرت المساحة");
      updateModalCacheBtn();
      if (state.activeTab === "watch") renderWatchTab();
      return;
    }

    state.cachingVideoIds[video.id] = true;
    showToast("جاري حفظ المقطع للمشاهدة بلا إنترنت...");
    try {
      const res = await fetch(absUrl, { credentials: "same-origin" });
      if (!res || !res.ok || res.status !== 200) {
        showToast("تعذر تحميل المقطع الآن، تحقق من الاتصال");
        return;
      }
      const blob = await res.blob();
      const byteLen = blob.size;
      const usedBytes = getTotalCachedMediaBytes();

      if (usedBytes + byteLen > MAX_MEDIA_CACHE_BYTES) {
        showToast("المساحة المخصصة للمحفوظات (120 ميجابايت) ممتلئة، احذف مقطعاً قديماً أولاً");
        return;
      }

      const storedRes = new Response(blob, {
        status: 200,
        headers: {
          "Content-Type": blob.type || "video/mp4",
          "Content-Length": String(byteLen)
        }
      });
      await cache.put(absUrl, storedRes);
      state.cachedMediaMap[video.id] = {
        absUrl: absUrl,
        bytes: byteLen,
        savedAt: Date.now()
      };
      writeJsonLS(LS_MEDIA_META, state.cachedMediaMap);
      const mbAr = toAr(Math.max(1, Math.round((byteLen / (1024 * 1024)) * 10) / 10));
      showToast("حُفظ المقطع للمشاهدة بلا إنترنت (" + mbAr + " ميجابايت)");
      updateModalCacheBtn();
      if (state.activeTab === "watch") renderWatchTab();
    } catch (_err) {
      showToast("تعذر حفظ المقطع أثناء عدم الاتصال");
    } finally {
      delete state.cachingVideoIds[video.id];
    }
  }

  function isAutoCacheableOfflineAsset(rawUrl) {
    const clean = String(rawUrl || "").split("#")[0].trim();
    if (!clean || !isSafeAppOrHttpsUrl(clean)) return false;
    try {
      const parsed = new URL(clean, window.location.origin);
      if (parsed.origin !== window.location.origin) return false;
      return (
        parsed.pathname.indexOf("/api/media/") === 0 ||
        parsed.pathname.indexOf("/drive/") === 0
      );
    } catch (_e) {
      return false;
    }
  }

  async function cacheUrlInOfflineMedia(rawUrl, maxBytes) {
    if (!("caches" in window)) return false;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
    if (!isAutoCacheableOfflineAsset(rawUrl)) return false;

    const cleanUrl = String(rawUrl || "").split("#")[0].trim();
    const absUrl = new URL(cleanUrl, window.location.origin).href;
    const cap = Number(maxBytes) > 0 ? Number(maxBytes) : MAX_AUTO_ASSET_BYTES;

    try {
      const cache = await caches.open(OFFLINE_MEDIA_CACHE);
      const existing = await cache.match(absUrl, { ignoreSearch: false });
      if (existing) {
        state.prefetchedUrls[absUrl] = true;
        return true;
      }

      // طلب كامل بدون Range حتى يعود الخادم بـ 200 OK (Cache API يرفض 206 Partial Content)
      const res = await fetch(absUrl, { credentials: "same-origin" });
      if (!res || !res.ok || res.status !== 200) {
        return false;
      }

      const contentLen = Number(res.headers.get("content-length") || "0");
      if (contentLen > 0) {
        if (contentLen > cap) return false;
        await cache.put(absUrl, res.clone());
        state.prefetchedUrls[absUrl] = true;
        return true;
      }

      const blob = await res.blob();
      if (blob.size <= 0 || blob.size > cap) return false;
      const storedRes = new Response(blob, {
        status: 200,
        headers: {
          "Content-Type": res.headers.get("Content-Type") || blob.type || "application/octet-stream",
          "Content-Length": String(blob.size)
        }
      });
      await cache.put(absUrl, storedRes);
      state.prefetchedUrls[absUrl] = true;
      return true;
    } catch (_err) {
      return false;
    }
  }

  function collectCatalogOfflineAssetUrls(cfg) {
    const out = [];
    const seen = {};
    const addUrl = function (u) {
      const clean = String(u || "").split("#")[0].trim();
      if (!clean || !isAutoCacheableOfflineAsset(clean)) return;
      const abs = new URL(clean, window.location.origin).href;
      if (seen[abs] || state.prefetchedUrls[abs]) return;
      seen[abs] = true;
      out.push(abs);
    };

    const cat = cfg && cfg.catalog ? cfg.catalog : {};
    const videos = Array.isArray(cat.videos) ? cat.videos : [];
    const stories = Array.isArray(cat.stories) ? cat.stories : [];
    const games = Array.isArray(cat.games) ? cat.games : [];

    stories.forEach(function (st) {
      if (!st) return;
      addUrl(st.coverUrl);
      addUrl(st.pdfUrl);
      if (Array.isArray(st.pages)) {
        st.pages.forEach(function (p) {
          if (p && p.img) addUrl(p.img);
        });
      }
    });
    videos.forEach(function (v) {
      if (v && v.coverUrl) addUrl(v.coverUrl);
    });
    games.forEach(function (g) {
      if (g && g.coverUrl) addUrl(g.coverUrl);
    });
    return out;
  }

  function scheduleOfflineCatalogPrefetch(cfg) {
    if (!cfg || state.isPreview || !("caches" in window)) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    if (state.prefetchRunning) return;

    const urls = collectCatalogOfflineAssetUrls(cfg);
    if (urls.length === 0) return;

    state.prefetchRunning = true;
    setTimeout(async function () {
      try {
        for (let i = 0; i < urls.length; i++) {
          if (typeof navigator !== "undefined" && navigator.onLine === false) break;
          await cacheUrlInOfflineMedia(urls[i], MAX_AUTO_ASSET_BYTES);
        }
      } finally {
        state.prefetchRunning = false;
      }
    }, 600);
  }

  function buildCalmShortcutsHtml(allowGames) {
    let shortcuts = "";
    if (isPlaceEnabled("stories")) {
      shortcuts +=
        '<button type="button" class="kid-btn kid-btn-brand" data-jump-tab="stories">' +
        ICONS.stories +
        "<span>قراءة حكاية</span></button>";
    }
    if (isPlaceEnabled("seeds")) {
      shortcuts +=
        '<button type="button" class="kid-btn kid-btn-done" data-jump-tab="seeds">' +
        ICONS.seeds +
        "<span>تفقد بذوري</span></button>";
    }
    if (allowGames && isPlaceEnabled("games") && !isQuietMode()) {
      shortcuts +=
        '<button type="button" class="kid-btn kid-btn-surface" data-jump-tab="games">' +
        ICONS.games +
        "<span>الألعاب الهادئة</span></button>";
    }
    return shortcuts;
  }

  function bindJumpTabHandlers(stage) {
    const jumpBtns = stage.querySelectorAll("[data-jump-tab]");
    for (let i = 0; i < jumpBtns.length; i++) {
      jumpBtns[i].addEventListener("click", function () {
        openTab(this.getAttribute("data-jump-tab"));
      });
    }
  }

  function renderQuietOrRestCard(options) {
    const stage = document.getElementById("main-stage");
    stage.innerHTML =
      '<div class="room-container">' +
      '<div class="sunset-rest-card">' +
      '<img class="sunset-rest-img" src="' + escapeHtml(options.img) + '" alt="' + escapeHtml(options.alt) + '">' +
      '<div class="sunset-rest-body">' +
      '<h2 class="sunset-rest-title">' + escapeHtml(options.title) + "</h2>" +
      '<p class="sunset-rest-desc">' + escapeHtml(options.desc) + "</p>" +
      '<div class="sunset-shortcuts">' + buildCalmShortcutsHtml(options.allowGames) + "</div>" +
      "</div>" +
      "</div>" +
      "</div>";
    bindJumpTabHandlers(stage);
  }

  function getArabicMonogram(label) {
    const raw = String(label || "").trim();
    const stripped = raw.replace(/^ال/, "");
    return stripped.charAt(0) || raw.charAt(0) || "ق";
  }

  function renderWatchTab() {
    const stage = document.getElementById("main-stage");
    const cfg = state.config;
    const perm = checkWatchPermissionStatus();

    if (!perm.allowed) {
      if (perm.reason === "quiet_mode") {
        renderQuietOrRestCard({
          img: "/assets/art/night.jpg",
          alt: "مشهد سكينة المساء الهادئ",
          title: "مسرح الحديقة في وقت سكينة",
          desc: "فعّل أهلك وضع السكينة الهادئ الآن. يمكنك الاستمتاع بحكاية مصورة مشكولة أو تفقد بذورك اليومية.",
          allowGames: false
        });
        return;
      }

      const restText =
        perm.reason === "outside_window"
          ? "وقت المشاهدة المخصص اليوم هو " +
            (perm.windowText || "في الفترة المحددة من أهلك") +
            ". يمكنك الاستمتاع بالحكايات أو الألعاب الهادئة أو رعاية بذورك."
          : "انتهت حصة المشاهدة اليومية بهدوء. استرح قليلاً أو انتقل إلى الحكايات المصورة وبذورك اليومية.";

      renderQuietOrRestCard({
        img: "/assets/art/quota.jpg",
        alt: "مشهد غروب هادئ",
        title: "حان وقت الراحة الهادئة",
        desc: restText,
        allowGames: true
      });
      return;
    }

    const videos =
      cfg.catalog && Array.isArray(cfg.catalog.videos) ? cfg.catalog.videos : [];
    const cachedCount = Object.keys(state.cachedMediaMap || {}).length;
    const savedPositions = readJsonLS(LS_VIDEO_POS, {});

    // اختيار المقطع المميّز للمسرح الخشبي
    const filteredVideos =
      state.selectedChannel === "ALL" || cfg.places.channels === false
        ? videos
        : videos.filter(function (v) {
            return (v.channelTitle || "قنوات حدائق").trim() === state.selectedChannel;
          });

    const featured = filteredVideos[0] || videos[0] || null;
    const featuredResume = featured ? Number(savedPositions[featured.id] || 0) : 0;
    const featuredCached = featured ? Boolean(state.cachedMediaMap[featured.id]) : false;

    let html = '<div class="room-container yt-platform">';

    // 1. شريط القنوات والاشتراكات العلوي بنمط YouTube + عداد الوقت المتبقي
    const channelsMap = {};
    const channelNames = [];
    videos.forEach(function (v) {
      const ch = (v.channelTitle || "قنوات حدائق").trim();
      if (!channelsMap[ch]) {
        channelsMap[ch] = true;
        channelNames.push(ch);
      }
    });

    html += '<header class="yt-topbar">';
    html += '<div class="yt-chips-scroll" role="tablist" aria-label="القنوات">';
    html +=
      '<button type="button" class="yt-chip ' +
      (state.selectedChannel === "ALL" ? "is-active" : "") +
      '" data-channel="ALL">الكل (' + toAr(videos.length) + ")</button>";
    if (cfg.places.channels !== false) {
      channelNames.forEach(function (ch) {
        const chInitial = getArabicMonogram(ch);
        html +=
          '<button type="button" class="yt-chip ' +
          (state.selectedChannel === ch ? "is-active" : "") +
          '" data-channel="' + escapeHtml(ch) + '">' +
          '<span class="yt-chip-avatar" aria-hidden="true">' + escapeHtml(chInitial) + "</span>" +
          '<span>' + escapeHtml(ch) + "</span>" +
          "</button>";
      });
    }
    html += "</div>";
    html +=
      '<div class="yt-quota-pill">' +
      ICONS.clock +
      "<span>المتبقي: " + toAr(perm.remainingMin) + " د</span>" +
      "</div>";
    html += "</header>";

    // 2. بطاقة العرض الرئيسي العريضة (Featured Stream) بنمط منصات الفيديو الاحترافية
    if (featured) {
      const fDur = Number(featured.durationSec || 0);
      const fCh = featured.channelTitle || "قنوات حدائق";
      html +=
        '<section class="yt-hero-banner">' +
        '<button type="button" class="yt-hero-thumb-wrap" data-play-vid="' + escapeHtml(featured.id) + '" aria-label="تشغيل ' + escapeHtml(featured.title) + '">' +
        '<img class="yt-hero-thumb" src="' + escapeHtml(safeAssetUrl(featured.coverUrl, "/assets/art/sea.jpg")) + '" alt="">' +
        '<span class="yt-play-overlay" aria-hidden="true">' + ICONS.play + "</span>" +
        (fDur > 0 ? '<span class="yt-duration-badge">' + formatDurationAr(fDur) + "</span>" : "") +
        "</button>" +
        '<div class="yt-hero-details">' +
        '<div class="yt-channel-row">' +
        '<span class="yt-avatar-circle" aria-hidden="true">' + escapeHtml(getArabicMonogram(fCh)) + "</span>" +
        '<div class="yt-channel-meta">' +
        '<span class="yt-channel-name">' + escapeHtml(fCh) + "</span>" +
        '<span class="yt-cat-sub">' + escapeHtml(featured.category || "محتوى مختار") + " · محفوظ على الجهاز: " + toAr(cachedCount) + "</span>" +
        "</div>" +
        "</div>" +
        '<h1 class="yt-hero-title">' + escapeHtml(featured.title) + "</h1>" +
        '<div class="yt-hero-actions">' +
        '<button type="button" class="kid-btn kid-btn-brand" data-play-vid="' + escapeHtml(featured.id) + '">' +
        ICONS.play + "<span>" + (featuredResume > 5 ? "متابعة المشاهدة" : "تشغيل الآن") + "</span>" +
        "</button>" +
        '<button type="button" class="kid-btn ' + (featuredCached ? "kid-btn-done" : "kid-btn-surface") + '" data-cache-vid="' + escapeHtml(featured.id) + '">' +
        (featuredCached ? ICONS.check : ICONS.download) +
        "<span>" + (featuredCached ? "محفوظ على الجهاز" : "حفظ للجهاز") + "</span>" +
        "</button>" +
        "</div>" +
        "</div>" +
        "</section>";
    }

    // 3. شبكة المقاطع بنمط YouTube الأصيل (صورة 16:9 + شارة المدة + صورة القناة الدائرية + العنوان + زر التنزيل)
    if (filteredVideos.length === 0) {
      html +=
        '<div class="empty-garden-box">' +
        "<h3>لا توجد مقاطع في هذه القناة بعد</h3>" +
        "<p>ستظهر المقاطع المضافة من القنوات المختارة هنا تلقائياً.</p>" +
        "</div>";
    } else {
      html += '<div class="yt-feed-grid">';
      filteredVideos.forEach(function (v) {
        const isCached = Boolean(state.cachedMediaMap[v.id]);
        const resumeSec = Number(savedPositions[v.id] || 0);
        const totalSec = Number(v.durationSec || 0);
        const pct = totalSec > 0 && resumeSec > 0 ? Math.min(100, Math.round((resumeSec / totalSec) * 100)) : 0;
        const chTitle = v.channelTitle || "قنوات حدائق";

        html +=
          '<article class="yt-video-card">' +
          '<button type="button" class="yt-thumb-box" data-play-vid="' + escapeHtml(v.id) + '" aria-label="تشغيل ' + escapeHtml(v.title) + '">' +
          '<img class="yt-thumb-img" src="' + escapeHtml(safeAssetUrl(v.coverUrl, "/assets/art/nature.jpg")) + '" alt="' + escapeHtml(v.title) + '">' +
          (totalSec > 0 ? '<span class="yt-duration-badge">' + formatDurationAr(totalSec) + "</span>" : "") +
          (pct > 0 ? '<div class="yt-resume-bar" aria-hidden="true"><i style="width:' + pct + '%"></i></div>' : "") +
          "</button>" +
          '<div class="yt-meta-row">' +
          '<span class="yt-avatar-circle" aria-hidden="true">' + escapeHtml(getArabicMonogram(chTitle)) + "</span>" +
          '<div class="yt-meta-copy">' +
          '<h3 class="yt-video-title">' + escapeHtml(v.title) + "</h3>" +
          '<p class="yt-video-sub">' + escapeHtml(chTitle) + " · " + escapeHtml(v.category || "عام") + "</p>" +
          "</div>" +
          '<button type="button" class="yt-save-btn' + (isCached ? " is-saved" : "") + '" data-cache-vid="' + escapeHtml(v.id) + '" aria-label="' + (isCached ? "محفوظ على الجهاز" : "حفظ للجهاز") + '" title="' + (isCached ? "محفوظ على الجهاز" : "حفظ للجهاز") + '">' +
          (isCached ? ICONS.check : ICONS.download) +
          "</button>" +
          "</div>" +
          "</article>";
      });
      html += "</div>";
    }

    html += "</div>";
    stage.innerHTML = html;

    const chBtns = stage.querySelectorAll("[data-channel]");
    for (let i = 0; i < chBtns.length; i++) {
      chBtns[i].addEventListener("click", function () {
        state.selectedChannel = this.getAttribute("data-channel");
        renderWatchTab();
      });
    }

    const playBtns = stage.querySelectorAll("[data-play-vid]");
    for (let i = 0; i < playBtns.length; i++) {
      playBtns[i].addEventListener("click", function () {
        const vidId = this.getAttribute("data-play-vid");
        const found = videos.find(function (item) {
          return item.id === vidId;
        });
        if (found) openVideoModal(found);
      });
    }

    const cacheBtns = stage.querySelectorAll("[data-cache-vid]");
    for (let i = 0; i < cacheBtns.length; i++) {
      cacheBtns[i].addEventListener("click", function () {
        const vidId = this.getAttribute("data-cache-vid");
        const found = videos.find(function (item) {
          return item.id === vidId;
        });
        if (found) toggleOfflineCacheForVideo(found);
      });
    }
  }

  function setVideoPlayButtonUi(isPlaying, isEnded) {
    const playIcon = document.getElementById("btn-video-play-icon");
    const playLabel = document.getElementById("btn-video-play-label");
    if (playIcon) {
      playIcon.innerHTML = isPlaying ? ICONS.pause : ICONS.play;
    }
    if (playLabel) {
      playLabel.textContent = isPlaying ? "إيقاف مؤقت" : isEnded ? "إعادة التشغيل" : "تشغيل";
    }
  }

  /* مشغّل الفيديو المدمج مع حفظ موضع التوقف وحساب الثواني للحصة اليومية */
  function openVideoModal(video) {
    const perm = checkWatchPermissionStatus();
    if (!perm.allowed) {
      renderWatchTab();
      return;
    }

    state.activeVideo = video;
    state.videoPendingSec = 0;

    const modal = document.getElementById("video-modal");
    const titleEl = document.getElementById("video-modal-title");
    const videoEl = document.getElementById("kid-video-el");
    const driveFrame = document.getElementById("kid-drive-frame");
    const controlsBar = document.getElementById("video-controls-bar");
    const slider = document.getElementById("video-seek-slider");
    const curTimeEl = document.getElementById("video-time-current");
    const totTimeEl = document.getElementById("video-time-total");

    titleEl.textContent = video.title;
    updateModalCacheBtn();
    modal.hidden = false;

    const savedPositions = readJsonLS(LS_VIDEO_POS, {});
    const resumeAt = Number(savedPositions[video.id] || 0);
    const isPreviewVisualClip = String(video.streamUrl || "").indexOf("#visual-") !== -1;

    if (isPreviewVisualClip) {
      driveFrame.hidden = true;
      videoEl.hidden = false;
      controlsBar.hidden = false;
      videoEl.removeAttribute("src");
      videoEl.poster = safeAssetUrl(video.coverUrl, "/assets/art/sea.jpg");

      let simCurrent = resumeAt > 0 && resumeAt < (video.durationSec || 180) ? resumeAt : 0;
      const simTotal = video.durationSec || 180;

      curTimeEl.textContent = formatDurationAr(simCurrent);
      totTimeEl.textContent = formatDurationAr(simTotal);
      slider.value = String(Math.round((simCurrent / simTotal) * 1000));
      setVideoPlayButtonUi(true, false);

      videoEl.dataset.simMode = "1";
      videoEl.dataset.simPlaying = "1";
      videoEl.dataset.simCurrent = String(simCurrent);
      videoEl.dataset.simTotal = String(simTotal);

      if (state.previewAnimTimer) clearInterval(state.previewAnimTimer);
      state.previewAnimTimer = setInterval(function () {
        if (videoEl.dataset.simPlaying !== "1") return;
        simCurrent = Math.min(simTotal, Number(videoEl.dataset.simCurrent || 0) + 1);
        videoEl.dataset.simCurrent = String(simCurrent);
        curTimeEl.textContent = formatDurationAr(simCurrent);
        slider.value = String(Math.round((simCurrent / simTotal) * 1000));
        saveVideoResumePosition(video.id, simCurrent, false);
        recordWatchedSecond(video.id);
        if (simCurrent >= simTotal) {
          videoEl.dataset.simPlaying = "0";
          setVideoPlayButtonUi(false, true);
        }
      }, 1000);
      return;
    }

    videoEl.dataset.simMode = "0";
    const rawStreamUrl = typeof video.streamUrl === "string" ? video.streamUrl.trim() : "";
    const safeStreamUrl = isSafeAppOrHttpsUrl(rawStreamUrl) ? rawStreamUrl : "";
    const isEmbedPreviewOnly =
      /^https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]+\/preview(?:\?.*)?$/i.test(safeStreamUrl);

    if (isEmbedPreviewOnly) {
      videoEl.hidden = true;
      controlsBar.hidden = true;
      driveFrame.hidden = false;
      driveFrame.src = safeStreamUrl;
      startVideoQuotaTicker(video.id, function () {
        return true;
      });
      return;
    }

    driveFrame.hidden = true;
    driveFrame.removeAttribute("src");
    if (!safeStreamUrl) {
      videoEl.hidden = true;
      controlsBar.hidden = true;
      videoEl.removeAttribute("src");
      showToast("تعذر تشغيل المقطع · الرابط غير صالح للتشغيل الآمن");
      return;
    }
    videoEl.hidden = false;
    controlsBar.hidden = false;

    videoEl.src = safeStreamUrl;
    totTimeEl.textContent = formatDurationAr(video.durationSec || 0);
    curTimeEl.textContent = formatDurationAr(resumeAt);

    videoEl.onloadedmetadata = function () {
      const dur = videoEl.duration && Number.isFinite(videoEl.duration) ? videoEl.duration : video.durationSec || 0;
      totTimeEl.textContent = formatDurationAr(dur);
      if (resumeAt > 2 && dur > resumeAt + 3) {
        try {
          videoEl.currentTime = resumeAt;
        } catch (_e) {}
      }
      const playPromise = videoEl.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(function () {
          setVideoPlayButtonUi(false, false);
        });
      }
    };

    videoEl.onplay = function () {
      setVideoPlayButtonUi(true, false);
    };

    videoEl.onpause = function () {
      setVideoPlayButtonUi(false, false);
      saveVideoResumePosition(video.id, videoEl.currentTime || 0, true);
      flushPendingWatchedEvent();
    };

    videoEl.onerror = function () {
      setVideoPlayButtonUi(false, false);
      showToast("تعذر تشغيل المقطع حالياً · تأكد من الاتصال أو احفظه مسبقاً للمشاهدة بلا إنترنت");
    };

    videoEl.ontimeupdate = function () {
      const cur = videoEl.currentTime || 0;
      const dur =
        videoEl.duration && Number.isFinite(videoEl.duration)
          ? videoEl.duration
          : video.durationSec || 1;
      curTimeEl.textContent = formatDurationAr(cur);
      totTimeEl.textContent = formatDurationAr(dur);
      slider.value = String(Math.min(1000, Math.round((cur / Math.max(1, dur)) * 1000)));
      saveVideoResumePosition(video.id, cur, false);
    };

    videoEl.onended = function () {
      setVideoPlayButtonUi(false, true);
      saveVideoResumePosition(video.id, 0, true);
      flushPendingWatchedEvent();
    };

    startVideoQuotaTicker(video.id, function () {
      return !videoEl.paused && !videoEl.ended;
    });
  }

  function updateModalCacheBtn() {
    const btn = document.getElementById("btn-cache-video-modal");
    if (!btn || !state.activeVideo) return;
    const isCached = Boolean(state.cachedMediaMap[state.activeVideo.id]);
    btn.innerHTML =
      (isCached ? ICONS.check : ICONS.download) +
      "<span>" +
      (isCached ? "محفوظ على الجهاز" : "حفظ للجهاز") +
      "</span>";
    btn.className = "kid-btn " + (isCached ? "kid-btn-done" : "kid-btn-secondary");
  }

  function saveVideoResumePosition(videoId, sec, forceImmediate) {
    const nowMs = Date.now();
    if (!forceImmediate && state.lastResumeSaveMs && nowMs - state.lastResumeSaveMs < 5000) {
      return;
    }
    state.lastResumeSaveMs = nowMs;
    const pos = readJsonLS(LS_VIDEO_POS, {});
    pos[videoId] = Math.floor(sec);
    writeJsonLS(LS_VIDEO_POS, pos);
  }

  function startVideoQuotaTicker(videoId, isPlayingFn) {
    if (state.videoTickTimer) clearInterval(state.videoTickTimer);
    state.videoTickTimer = setInterval(function () {
      if (!isPlayingFn()) return;
      recordWatchedSecond(videoId);
    }, 1000);
  }

  function recordWatchedSecond(videoId) {
    const updatedToday = getWatchedTodaySec() + 1;
    setWatchedTodaySec(updatedToday);
    state.videoPendingSec += 1;

    if (state.videoPendingSec >= 30) {
      flushPendingWatchedEvent();
    }

    const perm = checkWatchPermissionStatus();
    if (!perm.allowed) {
      closeVideoModal();
      openTab("watch");
    }
  }

  function flushPendingWatchedEvent() {
    if (state.activeVideo && state.videoPendingSec > 0) {
      const secToReport = state.videoPendingSec;
      state.videoPendingSec = 0;
      queueEvent({
        type: "watched",
        item: state.activeVideo.id,
        sec: secToReport
      });
    }
  }

  function closeVideoModal() {
    flushPendingWatchedEvent();
    if (state.videoTickTimer) {
      clearInterval(state.videoTickTimer);
      state.videoTickTimer = null;
    }
    if (state.previewAnimTimer) {
      clearInterval(state.previewAnimTimer);
      state.previewAnimTimer = null;
    }
    const videoEl = document.getElementById("kid-video-el");
    const driveFrame = document.getElementById("kid-drive-frame");
    try {
      videoEl.pause();
      videoEl.removeAttribute("src");
      videoEl.load();
    } catch (_e) {}
    driveFrame.removeAttribute("src");
    state.activeVideo = null;
    document.getElementById("video-modal").hidden = true;
    if (state.activeTab === "watch") {
      renderWatchTab();
    } else if (state.activeTab === "home") {
      renderHomeTab();
    }
  }

  /* ============================================================================
   * 2. تبويب «شجرة الحكايات المصورة» + قارئ الكتاب المفتوح وأزرار 96×96 + القارئ الصوتي
   * ============================================================================ */
  function getInstalledStories() {
    const raw =
      state.config && state.config.catalog && Array.isArray(state.config.catalog.stories)
        ? state.config.catalog.stories
        : [];
    const builtinsById = {};
    getBuiltinStoriesCatalog().forEach(function (b) {
      builtinsById[b.id] = b;
    });
    return raw.map(function (story) {
      if ((!story.pages || story.pages.length === 0) && builtinsById[story.id]) {
        return Object.assign({}, builtinsById[story.id], story, {
          pages: builtinsById[story.id].pages
        });
      }
      return story;
    });
  }

  const BOOK_JACKET_THEMES = ["emerald", "indigo", "ochre", "burgundy"];

  function pickBookJacketTheme(story) {
    const seed =
      String((story && story.id) || "") + "::" + String((story && story.title) || "hadaiq");
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return BOOK_JACKET_THEMES[(hash >>> 0) % BOOK_JACKET_THEMES.length];
  }

  function hasCustomPdfCover(story) {
    if (!story || !story.coverUrl) return false;
    const resolved = safeAssetUrl(story.coverUrl, "");
    return Boolean(resolved) && resolved !== "/assets/art/stories.jpg";
  }

  function ensureStoryPdfStatusEl() {
    let statusEl = document.getElementById("story-pdf-status");
    if (statusEl) return statusEl;
    const modal = document.getElementById("story-modal");
    const topbar = modal ? modal.querySelector(".overlay-topbar") : null;
    if (!topbar) return null;
    statusEl = document.createElement("div");
    statusEl.id = "story-pdf-status";
    statusEl.className = "story-pdf-status-pill";
    statusEl.hidden = true;
    topbar.appendChild(statusEl);
    return statusEl;
  }

  function renderStoriesTab() {
    const stage = document.getElementById("main-stage");
    const stories = getInstalledStories();

    let html =
      '<div class="room-container digital-library-page">' +
      '<header class="pro-section-header">' +
      '<div>' +
      '<h1 class="pro-page-title">المكتبة الرقمية</h1>' +
      '<p class="pro-page-sub">رفوف الكتب والقصص المصورة المضبوطة بالشكل مع القراءة الصوتية · ' + toAr(stories.length) + " عناوين</p>" +
      "</div>" +
      "</header>";

    if (stories.length === 0) {
      html +=
        '<div class="empty-garden-box">' +
        "<h3>لا توجد كتب مفعّلة في المكتبة حالياً</h3>" +
        "<p>تظهر هنا الكتب والملفات الرقمية المضافة من المكتبة المشتركة أو جوجل درايف.</p>" +
        "</div>";
    } else {
      // تقسيم الكتب إلى رفوف مكتبية احترافية (4 كتب تقف مباشرة فوق لوح الرف، والعناوين أسفل الرف بوضوح)
      const shelfSize = 4;
      for (let i = 0; i < stories.length; i += shelfSize) {
        const chunk = stories.slice(i, i + shelfSize);
        html += '<section class="bookshelf-unit" aria-label="رف الكتب">';
        html += '<div class="bookshelf-volumes-row">';
        chunk.forEach(function (st) {
          const pageCount = Array.isArray(st.pages) ? st.pages.length : 0;
          const isPdfBook = Boolean(st.pdfUrl && isSafeAppOrHttpsUrl(st.pdfUrl));
          const usePdfJacket = isPdfBook && !hasCustomPdfCover(st);
          const countLabel = isPdfBook && pageCount === 0 ? "كتاب" : toAr(pageCount) + " ص";
          const catLabel = st.category || st.subtitle || "مكتبة الأسرة";
          let coverBodyHtml = "";

          if (usePdfJacket) {
            const theme = pickBookJacketTheme(st);
            coverBodyHtml =
              '<div class="book-cover-face book-cover-jacket book-jacket-' + theme + '">' +
              '<div class="book-jacket-frame">' +
              '<div class="book-jacket-top-row">' +
              '<span class="book-pdf-corner-badge">كتاب</span>' +
              "</div>" +
              '<div class="book-jacket-center">' +
              '<div class="book-jacket-ornament" aria-hidden="true">' +
              '<span class="book-jacket-rule"></span>' +
              '<span class="book-jacket-diamond"></span>' +
              '<span class="book-jacket-rule"></span>' +
              "</div>" +
              '<span class="book-jacket-title">' + escapeHtml(st.title || "كتاب رقمي") + "</span>" +
              '<span class="book-jacket-cat">' + escapeHtml(catLabel) + "</span>" +
              "</div>" +
              '<div class="book-jacket-ornament book-jacket-ornament-bottom" aria-hidden="true">' +
              '<span class="book-jacket-rule"></span>' +
              '<span class="book-jacket-diamond"></span>' +
              '<span class="book-jacket-rule"></span>' +
              "</div>" +
              "</div>" +
              '<span class="book-spine-crease" aria-hidden="true"></span>' +
              "</div>";
          } else {
            coverBodyHtml =
              '<div class="book-cover-face">' +
              '<img class="book-cover-img" src="' + escapeHtml(safeAssetUrl(st.coverUrl, "/assets/art/stories.jpg")) + '" alt="' + escapeHtml(st.title) + '">' +
              '<span class="book-spine-crease" aria-hidden="true"></span>' +
              '<span class="book-pages-badge">' + countLabel + "</span>" +
              "</div>";
          }

          html +=
            '<button type="button" class="book-volume-btn" data-open-story="' + escapeHtml(st.id) + '" aria-label="فتح كتاب ' + escapeHtml(st.title) + '">' +
            '<div class="book-3d-wrap">' +
            coverBodyHtml +
            '<span class="book-paper-edge" aria-hidden="true"></span>' +
            "</div>" +
            "</button>";
        });
        html += "</div>";
        html += '<div class="bookshelf-plank" aria-hidden="true"></div>';
        html += '<div class="bookshelf-captions-row">';
        chunk.forEach(function (st) {
          const catLabel = st.category || "قراءة عامة";
          html +=
            '<button type="button" class="book-caption-btn" data-open-story="' + escapeHtml(st.id) + '">' +
            '<strong class="book-caption-title">' + escapeHtml(st.title) + "</strong>" +
            '<span class="book-caption-cat">' + escapeHtml(catLabel) + "</span>" +
            "</button>";
        });
        html += "</div>";
        html += "</section>";
      }
    }

    html += "</div>";
    stage.innerHTML = html;

    const storyBtns = stage.querySelectorAll("[data-open-story]");
    for (let i = 0; i < storyBtns.length; i++) {
      storyBtns[i].addEventListener("click", function () {
        const sid = this.getAttribute("data-open-story");
        const found = stories.find(function (s) {
          return s.id === sid;
        });
        if (found) openStoryModal(found);
      });
    }
  }

  function setNarrateButtonUi(active) {
    const iconEl = document.getElementById("btn-narrate-icon");
    const lbl = document.getElementById("btn-narrate-label");
    if (iconEl) iconEl.innerHTML = active ? ICONS.stop : ICONS.speaker;
    if (lbl) lbl.textContent = active ? "إيقاف الاستماع" : "استمع للقصة";
  }

  function stopNarration() {
    state.isNarrating = false;
    try {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    } catch (_e) {}
    setNarrateButtonUi(false);
  }

  function toggleStoryNarration() {
    if (!state.activeStory) return;
    if (state.isNarrating) {
      stopNarration();
      return;
    }

    const pages = Array.isArray(state.activeStory.pages) ? state.activeStory.pages : [];
    const currentPage = pages[state.storyPageIdx];
    const textToRead = currentPage ? currentPage.text : state.activeStory.title;

    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      showToast("القراءة الصوتية غير متوفرة على هذا الجهاز");
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const prefs = getKidPrefs();
      const utter = new SpeechSynthesisUtterance(textToRead);
      utter.lang = "ar-SA";
      utter.rate = prefs.speechRate === "slow" ? 0.78 : prefs.speechRate === "fast" ? 1.08 : 0.9;
      utter.pitch = 1.0;

      const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      for (let i = 0; i < voices.length; i++) {
        if (voices[i].lang && voices[i].lang.toLowerCase().indexOf("ar") === 0) {
          utter.voice = voices[i];
          break;
        }
      }

      utter.onend = function () {
        state.isNarrating = false;
        setNarrateButtonUi(false);
      };
      utter.onerror = function () {
        state.isNarrating = false;
        setNarrateButtonUi(false);
      };

      state.isNarrating = true;
      setNarrateButtonUi(true);
      window.speechSynthesis.speak(utter);
    } catch (_err) {
      showToast("تعذر تشغيل القارئ الصوتي");
    }
  }

  function openStoryModal(story) {
    stopNarration();
    state.activeStory = story;
    state.storyPageIdx = 0;
    const titleEl = document.getElementById("story-modal-title");
    if (titleEl) titleEl.textContent = (story && story.title) || "الحكاية";
    document.getElementById("story-modal").hidden = false;
    renderCurrentStoryPage();
  }

  function renderCurrentStoryPage() {
    const story = state.activeStory;
    if (!story) return;

    stopNarration();

    const modalEl = document.getElementById("story-modal");
    const titleEl = document.getElementById("story-modal-title");
    const pages = Array.isArray(story.pages) ? story.pages : [];
    const visualFrame = document.getElementById("story-visual-frame");
    const prosePanel = document.querySelector(".story-prose-panel");
    const imgEl = document.getElementById("story-page-img");
    const pdfFrame = document.getElementById("story-pdf-frame");
    const textEl = document.getElementById("story-page-text");
    const counterEl = document.getElementById("story-page-counter");
    const prevBtn = document.getElementById("btn-story-prev");
    const nextLabel = document.getElementById("btn-story-next-label");
    const narrateBtn = document.getElementById("btn-narrate-story");
    const pdfStatusEl = ensureStoryPdfStatusEl();

    const cleanTitle = (story.title && String(story.title).trim()) || "كتاب";
    if (titleEl) titleEl.textContent = cleanTitle;

    if (story.pdfUrl && isSafeAppOrHttpsUrl(story.pdfUrl) && pages.length === 0) {
      if (modalEl) modalEl.classList.add("is-pdf-mode");
      visualFrame.hidden = true;
      if (prosePanel) prosePanel.hidden = true;
      textEl.hidden = true;
      narrateBtn.hidden = true;
      if (pdfStatusEl) {
        pdfStatusEl.textContent = "كتاب · القراءة الحرة";
        pdfStatusEl.hidden = false;
      }
      pdfFrame.hidden = false;
      pdfFrame.title = cleanTitle + " · كتاب";
      pdfFrame.src = String(story.pdfUrl).trim();
      cacheUrlInOfflineMedia(story.pdfUrl, MAX_AUTO_ASSET_BYTES);
      counterEl.textContent = "كتاب · القراءة الحرة";
      prevBtn.disabled = true;
      prevBtn.hidden = true;
      nextLabel.textContent = "إتمام";
      return;
    }

    if (modalEl) modalEl.classList.remove("is-pdf-mode");
    if (pdfStatusEl) pdfStatusEl.hidden = true;
    pdfFrame.hidden = true;
    pdfFrame.removeAttribute("src");
    visualFrame.hidden = false;
    if (prosePanel) prosePanel.hidden = false;
    textEl.hidden = false;
    narrateBtn.hidden = false;
    prevBtn.hidden = false;

    const total = Math.max(1, pages.length);
    const idx = Math.min(Math.max(0, state.storyPageIdx), total - 1);
    const page = pages[idx] || { img: story.coverUrl || "/assets/art/stories.jpg", text: story.subtitle || "" };

    imgEl.src = safeAssetUrl(page.img || story.coverUrl, "/assets/art/stories.jpg");
    imgEl.alt = cleanTitle + " · صفحة " + toAr(idx + 1);
    textEl.textContent = page.text || "";
    counterEl.textContent = "صفحة " + toAr(idx + 1) + " من " + toAr(total);

    prevBtn.disabled = idx === 0;
    nextLabel.textContent = idx >= total - 1 ? "إتمام" : "التالي";
  }

  function finishCurrentStory() {
    if (!state.activeStory) return;
    const finishedTitle = state.activeStory.title;
    queueEvent({
      type: "story_read",
      story: state.activeStory.id
    });
    closeStoryModal();
    showToast("أحسنت القراءة! أتممت حكاية «" + finishedTitle + "»");
  }

  function closeStoryModal() {
    stopNarration();
    const modalEl = document.getElementById("story-modal");
    if (modalEl) modalEl.classList.remove("is-pdf-mode");
    const pdfStatusEl = document.getElementById("story-pdf-status");
    if (pdfStatusEl) pdfStatusEl.hidden = true;
    const pdfFrame = document.getElementById("story-pdf-frame");
    if (pdfFrame) pdfFrame.removeAttribute("src");
    state.activeStory = null;
    if (modalEl) modalEl.hidden = true;
  }

  /* ============================================================================
   * 3. تبويب «ركن الألعاب الهادئة» (تُعرض فقط الألعاب المفعّلة وتُوقف في وضع السكينة)
   * ============================================================================ */
  function renderGamesTab() {
    const stage = document.getElementById("main-stage");

    if (isQuietMode()) {
      renderQuietOrRestCard({
        img: "/assets/art/night.jpg",
        alt: "مشهد سكينة المساء الهادئ",
        title: "ركن الألعاب في وقت سكينة",
        desc: "الحديقة في وقت السكينة الهادئ الآن. استمتع بقراءة حكاية جميلة أو تفقد بذورك اليومية.",
        allowGames: false
      });
      return;
    }

    const enabledGames =
      state.config && state.config.catalog && Array.isArray(state.config.catalog.games)
        ? state.config.catalog.games
        : [];

    let html = '<div class="room-container console-launcher">';

    if (enabledGames.length === 0) {
      html +=
        '<div class="empty-garden-box">' +
        "<h3>لا توجد ألعاب مثبتة حالياً</h3>" +
        "<p>تظهر الألعاب المفعّلة في مكتبتك الرقمية هنا فور إضافتها.</p>" +
        "</div>";
    } else {
      const heroIdx = state.selectedGameHeroIdx && enabledGames[state.selectedGameHeroIdx] ? state.selectedGameHeroIdx : 0;
      const spotlight = enabledGames[heroIdx] || enabledGames[0];

      // 1. بانر المنصة السينمائي العريض بنمط PlayStation / Steam Deck
      html +=
        '<section class="console-hero-banner">' +
        '<img class="console-hero-bg" src="' + escapeHtml(safeAssetUrl(spotlight.coverUrl, "/assets/art/garden.jpg")) + '" alt="">' +
        '<div class="console-hero-scrim" aria-hidden="true"></div>' +
        '<div class="console-hero-content">' +
        '<div class="console-meta-tags">' +
        '<span class="console-tag is-live">مثبّتة · جاهزة للتشغيل</span>' +
        '<span class="console-tag">' + escapeHtml(spotlight.category || "ذكاء ومنطق") + "</span>" +
        '<span class="console-tag">' + escapeHtml(toAr(spotlight.ageRange || "4–16 سنة")) + "</span>" +
        "</div>" +
        '<h1 class="console-hero-title">' + escapeHtml(spotlight.title) + "</h1>" +
        '<p class="console-hero-desc">' + escapeHtml(spotlight.subtitle || "تجربة تفاعلية كاملة تعمل محلياً بدون إعلانات أو انقطاع.") + "</p>" +
        '<div class="console-hero-actions">' +
        '<button type="button" class="kid-btn console-launch-btn" data-open-game="' + escapeHtml(spotlight.id) + '">' +
        ICONS.play + "<span>تشغيل اللعبة</span>" +
        "</button>" +
        "</div>" +
        "</div>" +
        "</section>";

      // 2. مكتبة الألعاب ببلاطات الأغلفة العمودية (3:4 Console Storefront Grid)
      html +=
        '<div class="console-section-bar">' +
        '<h2 class="console-section-title">مكتبة الألعاب (' + toAr(enabledGames.length) + ")</h2>" +
        '<span class="console-section-hint">اضغط على أي غلاف للتشغيل المباشر</span>' +
        "</div>";

      html += '<div class="console-library-grid">';
      enabledGames.forEach(function (g, idx) {
        const catLabel = g.category || "لعبة تفاعلية";
        const isHero = idx === heroIdx;
        html +=
          '<button type="button" class="console-game-tile' + (isHero ? " is-featured" : "") + '" data-open-game="' + escapeHtml(g.id) + '">' +
          '<img class="console-tile-img" src="' + escapeHtml(safeAssetUrl(g.coverUrl, "/assets/art/garden.jpg")) + '" alt="' + escapeHtml(g.title) + '">' +
          '<div class="console-tile-scrim" aria-hidden="true"></div>' +
          '<span class="console-tile-genre">' + escapeHtml(catLabel) + "</span>" +
          '<div class="console-tile-footer">' +
          '<strong class="console-tile-title">' + escapeHtml(g.title) + "</strong>" +
          '<span class="console-tile-play">' + ICONS.play + "<span>تشغيل</span></span>" +
          "</div>" +
          "</button>";
      });
      html += "</div>";
    }

    html += "</div>";
    stage.innerHTML = html;

    const gameBtns = stage.querySelectorAll("[data-open-game]");
    for (let i = 0; i < gameBtns.length; i++) {
      gameBtns[i].addEventListener("click", function () {
        const gid = this.getAttribute("data-open-game");
        const found = enabledGames.find(function (item) {
          return item.id === gid;
        });
        if (found) openGameModal(found);
      });
    }
  }

  function openGameModal(gameItem) {
    if (isQuietMode()) {
      renderGamesTab();
      return;
    }
    closeGameModal();
    const slug =
      window.HadaiqGames && window.HadaiqGames.resolveGameSlug
        ? window.HadaiqGames.resolveGameSlug(gameItem)
        : null;

    state.activeGame = gameItem;
    state.gameOpenedAtMs = Date.now();

    document.getElementById("game-modal-title").textContent = gameItem.title;
    const mountEl = document.getElementById("game-mount");
    mountEl.innerHTML = "";
    document.getElementById("game-modal").hidden = false;

    if (slug && window.HadaiqGames) {
      state.activeGameCleanup = window.HadaiqGames.mountGame(slug, mountEl, {
        onRoundComplete: function () {
          const elapsedSec = Math.max(5, Math.round((Date.now() - state.gameOpenedAtMs) / 1000));
          state.gameOpenedAtMs = Date.now();
          queueEvent({
            type: "game_played",
            game: gameItem.id || slug,
            sec: elapsedSec
          });
        }
      });
    } else if (
      gameItem.config &&
      (typeof gameItem.config.htmlUrl === "string" || typeof gameItem.config.gameUrl === "string")
    ) {
      const rawGameUrl = String(gameItem.config.htmlUrl || gameItem.config.gameUrl || "").trim();
      if (isSafeAppOrHttpsUrl(rawGameUrl)) {
        mountEl.innerHTML =
          '<iframe src="' +
          escapeHtml(rawGameUrl) +
          '" title="' +
          escapeHtml(gameItem.title) +
          '" style="width:100%;height:72vh;border:2px solid var(--border);border-radius:18px;background:#17120F" sandbox="allow-scripts allow-same-origin"></iframe>';
      } else {
        mountEl.innerHTML =
          '<div class="empty-garden-box"><p>رابط هذه اللعبة غير متاح للتشغيل الآمن.</p></div>';
      }
    } else {
      mountEl.innerHTML =
        '<div class="empty-garden-box"><p>هذه اللعبة قيد التحضير في الحديقة.</p></div>';
    }
  }

  function closeGameModal() {
    if (typeof state.activeGameCleanup === "function") {
      try {
        state.activeGameCleanup();
      } catch (_e) {}
      state.activeGameCleanup = null;
    }
    if (state.activeGame && state.gameOpenedAtMs > 0) {
      const playedSec = Math.round((Date.now() - state.gameOpenedAtMs) / 1000);
      if (playedSec >= 10) {
        queueEvent({
          type: "game_played",
          game: state.activeGame.id || state.activeGame.slug || "game",
          sec: playedSec
        });
      }
    }
    state.activeGame = null;
    state.gameOpenedAtMs = 0;
    const mountEl = document.getElementById("game-mount");
    if (mountEl) mountEl.innerHTML = "";
    document.getElementById("game-modal").hidden = true;
  }

  /* ============================================================================
   * 4. تبويب «أحواض بذوري» (استجابة 0 ملي ثانية + نمو دائم لا يذبل أبداً!)
   * ============================================================================ */
  function getSproutMapKey(childId) {
    return "hadaiq_kid_sprouts_" + childId;
  }

  function getSproutStage(childId, taskId) {
    const map = readJsonLS(getSproutMapKey(childId), {});
    const val = Number(map[taskId] || 0);
    if (!Number.isFinite(val) || val < 0) return 0;
    return Math.min(3, Math.floor(val));
  }

  function ensureSproutAtLeast(childId, taskId, minStage) {
    const map = readJsonLS(getSproutMapKey(childId), {});
    const cur = Number(map[taskId] || 0);
    const next = Math.min(3, Math.max(cur, minStage));
    if (next !== cur) {
      map[taskId] = next;
      writeJsonLS(getSproutMapKey(childId), map);
    }
    return next;
  }

  function growSproutStageOnce(childId, taskId) {
    const map = readJsonLS(getSproutMapKey(childId), {});
    const cur = Math.max(0, Number(map[taskId] || 0));
    const next = Math.min(3, cur + 1);
    map[taskId] = next;
    writeJsonLS(getSproutMapKey(childId), map);
    return next;
  }

  function getTodaysTasks() {
    const allTasks =
      state.config && Array.isArray(state.config.tasks) ? state.config.tasks : [];
    const todayWd = getRiyadhTimeParts().weekday;
    return allTasks.filter(function (t) {
      if (!t || !t.id) return false;
      if (!Array.isArray(t.days) || t.days.length === 0) return true;
      return t.days.indexOf(todayWd) !== -1;
    });
  }

  function toggleSeedTask(taskId) {
    if (!state.config) return;
    const childId = state.config.id || "default";
    const nowParts = getRiyadhTimeParts();
    const confirmedToday =
      state.config.confirmed && Array.isArray(state.config.confirmed[nowParts.dateStr])
        ? state.config.confirmed[nowParts.dateStr]
        : [];

    if (confirmedToday.indexOf(taskId) !== -1) {
      showToast("هذه المهمة مباركة وأكّدها أهلك اليوم!");
      return;
    }

    const doneKey = "hadaiq_kid_done_" + childId + "_" + nowParts.dateStr;
    const doneMap = readJsonLS(doneKey, {});
    const grownKey = "hadaiq_kid_grown_" + childId + "_" + nowParts.dateStr;
    const grownTodayMap = readJsonLS(grownKey, {});

    if (!doneMap[taskId]) {
      doneMap[taskId] = true;
      writeJsonLS(doneKey, doneMap);

      if (!grownTodayMap[taskId]) {
        growSproutStageOnce(childId, taskId);
        grownTodayMap[taskId] = true;
        writeJsonLS(grownKey, grownTodayMap);
      } else {
        ensureSproutAtLeast(childId, taskId, 1);
      }

      queueEvent({
        type: "task_done",
        task: taskId
      });
      showToast("أحسنت إنجازك");
    } else {
      delete doneMap[taskId];
      writeJsonLS(doneKey, doneMap);
      queueEvent({
        type: "task_undone",
        task: taskId
      });
    }

    renderSeedsTab();
  }

  function renderSeedsTab() {
    const stage = document.getElementById("main-stage");
    const summary = getTodayTaskSummary();
    const tasks = summary.tasks;
    const doneMap = summary.doneMap;
    const confirmedToday = summary.confirmedToday;
    const completedCount = summary.completedCount;
    const pct = summary.pct;
    const weekdayAr = summary.weekdayAr;
    const allDone = tasks.length > 0 && completedCount === tasks.length;

    const statusBadgeText = allDone
      ? "أزهرت واحتك اليوم"
      : pct >= 60
        ? "نبتتك تكبر بانتظام"
        : completedCount > 0
          ? "بداية هادئة وجميلة"
          : "بذرة مستعدة للنمو";

    let nodesHtml = "";
    let nextMarked = false;
    tasks.forEach(function (task, idx) {
      const isConfirmed = confirmedToday.indexOf(task.id) !== -1;
      const isDone = Boolean(doneMap[task.id]) || isConfirmed;
      const isNext = !isDone && !nextMarked;
      if (isNext) nextMarked = true;
      nodesHtml +=
        '<div class="quest-step ' +
        (isDone ? "is-done" : isNext ? "is-next" : "") +
        '" title="' + escapeHtml(task.title) + '">' +
        '<span class="quest-step-node">' +
        (isDone ? phIcon("check-circle", 20) : toAr(idx + 1)) +
        "</span>" +
        "</div>";
    });
    if (tasks.length > 0) {
      nodesHtml +=
        '<div class="quest-step quest-step-bloom ' + (allDone ? "is-done" : "") + '" title="ازدهار الواحة">' +
        '<span class="quest-step-node">' + ICONS.garden + "</span>" +
        "</div>";
    }

    let html =
      '<div class="room-container">' +
      '<section class="quest-hero-board ' + (allDone ? "is-complete" : "") + '">' +
      '<div class="quest-hero-top">' +
      '<div class="quest-hero-copy">' +
      '<div class="quest-rank-row">' +
      '<span class="quest-rank-badge">' + ICONS.garden + "<span>" + statusBadgeText + "</span></span>" +
      '<span class="quest-progress-chip"><span>' + toAr(completedCount) + " / " + toAr(tasks.length) + " مهام</span></span>" +
      "</div>" +
      '<h1 class="room-hero-title">مهام اليوم · ' + weekdayAr + "</h1>" +
      '<p class="room-hero-sub">' +
      (allDone
        ? "أتممت جميع مهامك اليوم بهدوء وإتقان. استمتع بوقتك في الواحة."
        : BOTANICAL_STAGES[summary.stage] + " · كل مهمة تنجزها تساعد نبتتك على النمو دون استعجال.") +
      "</p>" +
      "</div>" +
      '<div class="quest-terrarium-orb ' + (allDone ? "is-lit" : "") + '" aria-hidden="true">' +
      renderTerrariumPlant(summary.stage, "seeds", 92) +
      '<span class="quest-orb-pct">' + toAr(pct) + "%</span>" +
      "</div>" +
      "</div>" +
      (tasks.length > 0 ? '<div class="quest-trail" aria-label="مسار نمو اليوم">' + nodesHtml + "</div>" : "") +
      "</section>";

    if (tasks.length === 0) {
      html +=
        '<div class="empty-garden-box">' +
        "<h3>لا توجد مهام مجدولة لهذا اليوم</h3>" +
        "<p>استمتع بوقتك، وستظهر مهامك القادمة هنا في موعدها.</p>" +
        "</div>";
    } else {
      html += '<div class="seeds-beds-list">';
      tasks.forEach(function (task) {
        const isConfirmed = confirmedToday.indexOf(task.id) !== -1;
        const isDone = Boolean(doneMap[task.id]) || isConfirmed;
        const qMeta = resolveTaskQuestMeta(task);
        const statusLabel = isConfirmed
          ? "مؤكدة من الأهل"
          : isDone
            ? "أُنجزت بنجاح"
            : "اضغط عند الإنجاز";

        html +=
          '<button type="button" class="seed-bed-card ' +
          qMeta.tone +
          (isDone ? " is-done" : "") +
          (isConfirmed ? " is-confirmed" : "") +
          '" data-seed-task="' +
          escapeHtml(task.id) +
          '" aria-pressed="' +
          (isDone ? "true" : "false") +
          '">' +
          '<div class="seed-task-icon-box" aria-hidden="true">' +
          phIcon(qMeta.icon, 28) +
          "</div>" +
          '<div class="seed-bed-info">' +
          '<span class="seed-bed-title">' +
          escapeHtml(task.title) +
          "</span>" +
          '<span class="' +
          (isConfirmed ? "parent-confirmed-note" : isDone ? "seed-bed-status" : "seed-stage-label") +
          '">' +
          (isConfirmed ? phIcon("seal-check", 16) : isDone ? phIcon("check-circle", 16) : "") +
          "<span>" +
          statusLabel +
          "</span>" +
          "</span>" +
          "</div>" +
          '<span class="quest-reward-pill ' +
          (isDone ? "is-earned" : "") +
          '">' +
          (isDone ? phIcon("check-circle", 20) + "<span>مكتملة</span>" : "<span>إنجاز</span>") +
          "</span>" +
          "</button>";
      });
      html += "</div>";
    }

    html += "</div>";
    stage.innerHTML = html;

    const bedBtns = stage.querySelectorAll("[data-seed-task]");
    for (let i = 0; i < bedBtns.length; i++) {
      bedBtns[i].addEventListener("click", function () {
        const wasDone = this.classList.contains("is-done");
        if (!wasDone) playQuestChime();
        toggleSeedTask(this.getAttribute("data-seed-task"));
      });
    }
  }

  /* ============================================================================
   * ربط أزرار النوافذ والأحداث العامة والإقلاع الفوري أوفلاين
   * ============================================================================ */
  function stopAllOverlays() {
    if (state.activeVideo) closeVideoModal();
    if (state.activeStory) closeStoryModal();
    if (state.activeGame) closeGameModal();
  }

  function bindGlobalUiControls() {
    const monogramBtn = document.getElementById("child-monogram");
    if (monogramBtn) {
      monogramBtn.addEventListener("click", function () {
        if (!state.config) return;
        if (isPlaceEnabled("home")) {
          openTab("home");
        } else {
          state.activeTab = null;
          renderNav();
          renderAllDisabledRest();
        }
      });
    }
    const railThemeBtn = document.getElementById("btn-rail-theme");
    if (railThemeBtn) {
      railThemeBtn.addEventListener("click", function () {
        const cur = getKidPrefs();
        const nextMode = cur.mode === "dark" ? "light" : "dark";
        saveKidPrefs({ mode: nextMode });
        showToast(nextMode === "dark" ? "تم التبديل إلى سهرة دافئة" : "تم التبديل إلى نهار الواحة");
        if (state.activeTab === "settings") {
          renderSettingsTab();
        }
      });
    }
    const pairThemeBtn = document.getElementById("btn-pairing-theme");
    if (pairThemeBtn) {
      pairThemeBtn.addEventListener("click", function () {
        const cur = getKidPrefs();
        const nextMode = cur.mode === "dark" ? "light" : "dark";
        saveKidPrefs({ mode: nextMode });
        pairThemeBtn.innerHTML = nextMode === "dark" ? ICONS.sun : ICONS.moon;
      });
    }
    document.getElementById("btn-refresh-pair").addEventListener("click", function () {
      startNewPairingCode();
    });
    document.getElementById("btn-preview-offline").addEventListener("click", function () {
      enterPreviewMode();
    });

    // شريط رسائل الأسرة
    document.getElementById("btn-speak-ticker").addEventListener("click", function () {
      const txtEl = document.getElementById("ticker-text");
      if (txtEl && txtEl.textContent) {
        speakArabicNote(txtEl.textContent);
      }
    });
    document.getElementById("btn-dismiss-ticker").addEventListener("click", function () {
      const id = this.getAttribute("data-msg-id");
      if (id) dismissParentMessage(id);
    });

    // أزرار مشغّل الفيديو
    document.getElementById("btn-close-video").addEventListener("click", closeVideoModal);
    document.getElementById("btn-cache-video-modal").addEventListener("click", function () {
      if (state.activeVideo) toggleOfflineCacheForVideo(state.activeVideo);
    });
    document.getElementById("btn-video-play").addEventListener("click", function () {
      const videoEl = document.getElementById("kid-video-el");
      if (videoEl.dataset.simMode === "1") {
        const playing = videoEl.dataset.simPlaying === "1";
        if (playing) {
          videoEl.dataset.simPlaying = "0";
          setVideoPlayButtonUi(false, false);
        } else {
          if (Number(videoEl.dataset.simCurrent || 0) >= Number(videoEl.dataset.simTotal || 180)) {
            videoEl.dataset.simCurrent = "0";
          }
          videoEl.dataset.simPlaying = "1";
          setVideoPlayButtonUi(true, false);
        }
        return;
      }
      if (videoEl.paused || videoEl.ended) {
        videoEl.play().catch(function () {});
      } else {
        videoEl.pause();
      }
    });
    document.getElementById("btn-video-rw").addEventListener("click", function () {
      const videoEl = document.getElementById("kid-video-el");
      if (videoEl.dataset.simMode === "1") {
        const tot = Number(videoEl.dataset.simTotal || 180);
        const cur = Math.max(0, Number(videoEl.dataset.simCurrent || 0) - 10);
        videoEl.dataset.simCurrent = String(cur);
        document.getElementById("video-time-current").textContent = formatDurationAr(cur);
        document.getElementById("video-seek-slider").value = String(Math.round((cur / Math.max(1, tot)) * 1000));
        return;
      }
      videoEl.currentTime = Math.max(0, (videoEl.currentTime || 0) - 10);
    });
    document.getElementById("btn-video-ff").addEventListener("click", function () {
      const videoEl = document.getElementById("kid-video-el");
      if (videoEl.dataset.simMode === "1") {
        const tot = Number(videoEl.dataset.simTotal || 180);
        const cur = Math.min(tot, Number(videoEl.dataset.simCurrent || 0) + 10);
        videoEl.dataset.simCurrent = String(cur);
        document.getElementById("video-time-current").textContent = formatDurationAr(cur);
        document.getElementById("video-seek-slider").value = String(Math.round((cur / Math.max(1, tot)) * 1000));
        return;
      }
      const dur = Number.isFinite(videoEl.duration) ? videoEl.duration : (state.activeVideo && state.activeVideo.durationSec) || 0;
      if (dur > 0) {
        videoEl.currentTime = Math.min(dur, (videoEl.currentTime || 0) + 10);
      }
    });
    document.getElementById("video-seek-slider").addEventListener("input", function () {
      const ratio = Number(this.value || 0) / 1000;
      const videoEl = document.getElementById("kid-video-el");
      if (videoEl.dataset.simMode === "1") {
        const tot = Number(videoEl.dataset.simTotal || 180);
        const target = Math.round(ratio * tot);
        videoEl.dataset.simCurrent = String(target);
        document.getElementById("video-time-current").textContent = formatDurationAr(target);
        return;
      }
      const dur = Number.isFinite(videoEl.duration) ? videoEl.duration : (state.activeVideo && state.activeVideo.durationSec) || 0;
      if (dur > 0) {
        videoEl.currentTime = ratio * dur;
      }
    });

    // أزرار قارئ الحكايات (96×96 بكسل)
    document.getElementById("btn-close-story").addEventListener("click", closeStoryModal);
    document.getElementById("btn-narrate-story").addEventListener("click", toggleStoryNarration);
    document.getElementById("btn-story-prev").addEventListener("click", function () {
      if (!state.activeStory) return;
      if (state.storyPageIdx > 0) {
        state.storyPageIdx -= 1;
        renderCurrentStoryPage();
      }
    });
    document.getElementById("btn-story-next").addEventListener("click", function () {
      if (!state.activeStory) return;
      const pages = Array.isArray(state.activeStory.pages) ? state.activeStory.pages : [];
      if (state.activeStory.pdfUrl && pages.length === 0) {
        finishCurrentStory();
        return;
      }
      if (state.storyPageIdx < pages.length - 1) {
        state.storyPageIdx += 1;
        renderCurrentStoryPage();
      } else {
        finishCurrentStory();
      }
    });

    // زر إغلاق مسرح الألعاب
    document.getElementById("btn-close-game").addEventListener("click", closeGameModal);

    // مراقبة حالة الشبكة وعودة الجهاز من السكون
    window.addEventListener("online", async function () {
      renderShellChrome();
      if (state.token && !state.isPreview) {
        await flushOutbox();
        await syncChildConfig();
      } else if (!state.token && !state.isPreview) {
        startNewPairingCode();
      }
    });

    window.addEventListener("offline", function () {
      renderShellChrome();
    });

    window.addEventListener("pagehide", function () {
      flushPendingWatchedEvent();
    });

    document.addEventListener("visibilitychange", async function () {
      if (document.visibilityState === "hidden") {
        flushPendingWatchedEvent();
      } else if (document.visibilityState === "visible" && state.token && !state.isPreview) {
        await flushOutbox();
        await syncChildConfig();
      }
    });
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      let swRefreshing = false;
      navigator.serviceWorker.addEventListener("controllerchange", function () {
        if (swRefreshing) return;
        swRefreshing = true;
        window.location.reload();
      });
      window.addEventListener("load", function () {
        navigator.serviceWorker
          .register("/sw.js", { scope: "/" })
          .then(function (reg) {
            if (reg && typeof reg.update === "function") {
              reg.update().catch(function () {});
            }
          })
          .catch(function () {});
      });
    }
  }

  async function boot() {
    registerServiceWorker();
    state.deviceId = getOrCreateDeviceId();
    try {
      state.token = localStorage.getItem(LS_TOKEN) || "";
    } catch (_e) {
      state.token = "";
    }

    bindGlobalUiControls();
    await refreshCachedMediaIndex();

    try {
      const params = new URLSearchParams(window.location.search || "");
      if (params.get("preview") === "1") {
        state.clockTimer = setInterval(updateClockPill, 15000);
        enterPreviewMode();
        return;
      }
    } catch (_e) {}

    state.clockTimer = setInterval(updateClockPill, 15000);
    state.syncTimer = setInterval(async function () {
      if (state.token && !state.isPreview) {
        await flushOutbox();
        await syncChildConfig();
      }
    }, 60000);

    // إذا كان مقترناً ولديه نسخة محفوظة محلياً، يقلع فوراً في 0 ملي ثانية حتى في وضع الطيران
    if (state.token) {
      const cachedCfg = readJsonLS(LS_CONFIG, null);
      if (cachedCfg && cachedCfg.paired !== false) {
        applyIncomingConfig(cachedCfg, null, null);
        enterAppShell();
        await flushOutbox();
        await syncChildConfig();
        return;
      }
      await flushOutbox();
      const ok = await syncChildConfig();
      if (ok && state.config) {
        enterAppShell();
        return;
      }
      if (state.token) {
        document.getElementById("pairing-screen").hidden = true;
        document.getElementById("app-shell").hidden = false;
        const stage = document.getElementById("main-stage");
        if (stage) {
          stage.innerHTML =
            '<div class="room-container"><div class="empty-garden-box">' +
            "<h3>بانتظار الاتصال الأول بالحديقة</h3>" +
            "<p>جهازك مرتبط بالفعل، وسيتم تحميل محتوى حديقتك تلقائياً فور توفر الإنترنت.</p>" +
            '<button type="button" class="kid-btn kid-btn-brand" id="btn-retry-initial-sync"><span>إعادة المحاولة الآن</span></button>' +
            "</div></div>";
          const retryBtn = document.getElementById("btn-retry-initial-sync");
          if (retryBtn) {
            retryBtn.addEventListener("click", async function () {
              const synced = await syncChildConfig();
              if (synced && state.config) {
                enterAppShell();
              } else {
                showToast("لا يزال الاتصال غير متوفر حالياً.");
              }
            });
          }
        }
        return;
      }
    }

    showPairingScreen();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
