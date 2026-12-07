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
  const MAX_MEDIA_CACHE_BYTES = 120 * 1024 * 1024; // ١٢٠ ميجابايت حد آمن

  const ARABIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

  const ROOM_ORDER = ["watch", "stories", "games", "seeds"];
  const NAV_ORDER = ["watch", "stories", "games", "seeds"];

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
    moon: svgStroke('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>', 20)
  };

  function phIcon(name, size) {
    if (typeof window.hadaiqIcon === "function") {
      return window.hadaiqIcon(name, size || 26);
    }
    return ICONS.star || "";
  }

  function playQuestChime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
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
    watch: { icon: phIcon("television", 26), label: "المسرح" },
    stories: { icon: phIcon("book-open-text", 26), label: "القراءة" },
    games: { icon: phIcon("game-controller", 26), label: "الألعاب" },
    seeds: { icon: phIcon("trophy", 26), label: "المهام" }
  };

  const TASK_QUEST_META = {
    pray: { icon: "moon-stars", tone: "q-emerald" },
    bed: { icon: "bed", tone: "q-amber" },
    book: { icon: "book-open-text", tone: "q-indigo" },
    tidy: { icon: "broom", tone: "q-teal" },
    help: { icon: "hand-heart", tone: "q-rose" },
    water: { icon: "drop", tone: "q-sky" },
    care: { icon: "sparkle", tone: "q-violet" }
  };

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
    return String(val).replace(/\d/g, function (d) {
      return ARABIC_DIGITS[Number(d)];
    });
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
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
    const period = hour24 >= 12 ? "م" : "ص";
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
      utter.rate = 0.86;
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
            ageRange: "٤–٩ سنوات",
            coverUrl: "/assets/art/garden.jpg",
            config: {}
          },
          {
            id: "game_calm_canvas",
            slug: "calm-canvas",
            title: "مرسم الألوان والزخارف",
            subtitle: "رسم حر وأختام زخارف هندسية ونباتية مع معرض لوحاتك",
            category: "رسم وإبداع",
            ageRange: "٣–١١ سنة",
            coverUrl: "/assets/art/drawing.jpg",
            config: {}
          },
          {
            id: "game_arabic_garden",
            slug: "arabic-garden",
            title: "حديقة الحروف والكلمات",
            subtitle: "تكوين كلمات الطبيعة العربية المشكولة لتزهر النبتة",
            category: "لغة عربية",
            ageRange: "٥–١٠ سنوات",
            coverUrl: "/assets/art/stories.jpg",
            config: {}
          },
          {
            id: "game_lantern_tangram",
            slug: "lantern-tangram",
            title: "تركيب الأشكال الهندسية",
            subtitle: "فسيفساء البيت والقارب والفانوس والشجرة والجسر",
            category: "منطق وهندسة",
            ageRange: "٥–١١ سنة",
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
   * شاشة الاقتران برمز ٦ أرقام (بدون أي إعدادات لولي الأمر على جهاز الطفل)
   * ============================================================================ */
  function stopPairingPoll() {
    if (state.pairPollTimer) {
      clearInterval(state.pairPollTimer);
      state.pairPollTimer = null;
    }
  }

  function handleUnpairedReset() {
    stopAllOverlays();
    stopPairingPoll();
    state.token = "";
    state.isPreview = false;
    state.config = null;
    state.activeTab = null;
    applyChildAccent("#FF9A3C");
    try {
      localStorage.removeItem(LS_TOKEN);
      localStorage.removeItem(LS_CONFIG);
    } catch (_e) {}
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

    codeText.textContent = "٠٠٠ ٠٠٠";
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
          "بانتظار إدخال الرمز في جهاز أمّك أو أبيك...";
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
        statusText.textContent = "تم ربط الحديقة بنجاح! جاري فتح واحتك...";
        const ok = await syncChildConfig();
        if (ok) {
          enterAppShell();
        } else {
          statusText.textContent = "تم ربط الحديقة! سنفتحها تلقائياً فور استقرار الاتصال...";
        }
        return;
      }

      if (!res.ok && (res.error === "expired" || res.error === "used" || res.error === "bad_code")) {
        stopPairingPoll();
        statusText.textContent = "انتهت صلاحية الرمز، نُصدر رمزاً جديداً الآن...";
        setTimeout(startNewPairingCode, 1200);
      }
    } catch (_err) {
      // يستمر الفحص الهادئ كل ٥ ثوانٍ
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

  const CURATED_THEMES = [
    { id: "daylight", label: "نهاري", swatch: "#F5E9D6", accent: "#D97706" },
    { id: "oasis", label: "واحة", swatch: "#DCF2E8", accent: "#0F766E" },
    { id: "sky", label: "سماء", swatch: "#DFECFA", accent: "#2563EB" },
    { id: "evening", label: "مسائي", swatch: "#2B2420", accent: "#E59A4B" }
  ];

  function getSavedKidTheme() {
    const cid = (state.config && state.config.child && state.config.child.id) || "default";
    let saved = "daylight";
    try {
      saved = localStorage.getItem("hadaiq_kid_theme_" + cid) || "daylight";
    } catch (_err) {
      saved = "daylight";
    }
    const valid = CURATED_THEMES.some(function (t) { return t.id === saved; });
    return valid ? saved : "daylight";
  }

  function applyKidTheme(themeId) {
    const valid = CURATED_THEMES.some(function (t) { return t.id === themeId; });
    const chosen = valid ? themeId : "daylight";
    const cid = (state.config && state.config.child && state.config.child.id) || "default";
    try {
      localStorage.setItem("hadaiq_kid_theme_" + cid, chosen);
    } catch (_err) {
      // ignore storage quota errors
    }
    document.documentElement.setAttribute("data-theme", chosen);
    const shell = document.getElementById("app-shell");
    if (shell) shell.setAttribute("data-theme", chosen);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", chosen === "evening" ? "#1A1614" : "#FAF6F0");
    }
    const allBtns = document.querySelectorAll("[data-pick-theme]");
    for (let i = 0; i < allBtns.length; i++) {
      const active = allBtns[i].getAttribute("data-pick-theme") === chosen;
      allBtns[i].classList.toggle("is-active", active);
      allBtns[i].setAttribute("aria-checked", active ? "true" : "false");
    }
  }

  function renderThemeButtonsHtml(activeId) {
    return CURATED_THEMES.map(function (t) {
      const isAct = t.id === activeId;
      return (
        '<button type="button" class="theme-pill-btn' + (isAct ? " is-active" : "") + '" ' +
        'data-pick-theme="' + t.id + '" role="radio" aria-checked="' + (isAct ? "true" : "false") + '" ' +
        'aria-label="مظهر ' + t.label + '">' +
        '<span class="theme-swatch-dot" style="background:' + t.swatch + ';border-color:' + t.accent + '"></span>' +
        '<span class="theme-pill-lbl">' + t.label + "</span>" +
        "</button>"
      );
    }).join("");
  }

  function bindThemeButtons(root) {
    if (!root) return;
    const btns = root.querySelectorAll("[data-pick-theme]");
    for (let i = 0; i < btns.length; i++) {
      btns[i].addEventListener("click", function () {
        applyKidTheme(this.getAttribute("data-pick-theme"));
      });
    }
  }

  function isPlaceEnabled(tabKey) {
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

    const allowedTabs = NAV_ORDER.filter(isPlaceEnabled);
    if (allowedTabs.length === 0) {
      nav.hidden = true;
      nav.innerHTML = "";
      if (rail) rail.hidden = false;
      return;
    }

    nav.hidden = false;
    let html = "";
    allowedTabs.forEach(function (tabKey) {
      const meta = TAB_META[tabKey];
      const activeCls = state.activeTab === tabKey ? "is-active" : "";
      html +=
        '<button type="button" class="kid-nav-btn ' +
        activeCls +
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
    if (tabKey !== "home" && (!TAB_META[tabKey] || !isPlaceEnabled(tabKey))) {
      return false;
    }
    state.activeTab = tabKey;
    renderNav();
    renderActiveTabView();
    return true;
  }

  function renderActiveTabView() {
    const shell = document.getElementById("app-shell");
    const topbar = document.getElementById("room-topbar");
    const topbarTitle = document.getElementById("room-topbar-title");
    const roomThemeBar = document.getElementById("room-theme-bar");
    const ticker = document.getElementById("family-ticker");
    const activeTheme = getSavedKidTheme();
    applyKidTheme(activeTheme);

    if (!state.activeTab || !isPlaceEnabled(state.activeTab)) {
      if (shell) shell.setAttribute("data-view", "home");
      if (topbar) topbar.hidden = true;
      renderAllDisabledRest();
      return;
    }

    if (state.activeTab === "home") {
      if (shell) {
        shell.setAttribute("data-view", "home");
        shell.setAttribute("data-room", "home");
      }
      if (topbar) topbar.hidden = true;
      if (ticker) ticker.hidden = true;
      renderHomeDashboard();
      return;
    }

    if (shell) {
      shell.setAttribute("data-view", "room");
      shell.setAttribute("data-room", state.activeTab);
    }
    if (topbar) topbar.hidden = false;
    if (ticker) ticker.hidden = false;
    if (topbarTitle) {
      const meta = TAB_META[state.activeTab];
      topbarTitle.textContent = meta ? meta.label : "";
    }
    if (roomThemeBar) {
      roomThemeBar.innerHTML = renderThemeButtonsHtml(activeTheme);
      bindThemeButtons(roomThemeBar);
    }

    if (state.activeTab === "watch") {
      renderWatchTab();
    } else if (state.activeTab === "stories") {
      renderStoriesTab();
    } else if (state.activeTab === "games") {
      renderGamesTab();
    } else if (state.activeTab === "seeds") {
      renderSeedsTab();
    }
  }

  function renderHomeDashboard() {
    const stage = document.getElementById("main-stage");
    const cfg = state.config || {};
    const childName = (cfg.child && cfg.child.name) || "صديقي";
    const activeTheme = getSavedKidTheme();
    const enabledRooms = getEnabledRooms();
    const nowParts = getRiyadhTimeParts(new Date());
    const weekdayAr = WEEKDAY_NAMES_AR[nowParts.weekday] || "اليوم";
    const childId = (cfg.child && cfg.child.id) || "preview";

    // Today's tasks quick summary
    const allTasks = Array.isArray(cfg.tasks) ? cfg.tasks : [];
    const todayTasks = allTasks.filter(function (t) {
      return !Array.isArray(t.days) || t.days.length === 0 || t.days.indexOf(nowParts.weekday) !== -1;
    });
    const doneMap = readJsonLS("hadaiq_kid_done_" + childId + "_" + nowParts.dateStr, {});
    const confirmedToday = cfg.confirmed && Array.isArray(cfg.confirmed[nowParts.dateStr]) ? cfg.confirmed[nowParts.dateStr] : [];
    let doneCount = 0;
    todayTasks.forEach(function (t) {
      if (doneMap[t.id] || confirmedToday.indexOf(t.id) !== -1) doneCount++;
    });

    // Latest family message
    const msgs = Array.isArray(cfg.messages) ? cfg.messages : [];
    const latestMsg = msgs.length > 0 ? msgs[msgs.length - 1] : null;
    const msgText = (latestMsg && latestMsg.text) || "يومك مبارك وموفق، استمتع بوقتك ولا تنسَ إنجاز مهامك اليومية.";

    // Featured stories
    const stories = getInstalledStories();
    const featuredStory = stories.length > 0 ? stories[0] : null;

    // Videos & Games counts
    const videos = cfg.catalog && Array.isArray(cfg.catalog.videos) ? cfg.catalog.videos : [];
    const games = cfg.catalog && Array.isArray(cfg.catalog.games) ? cfg.catalog.games : [];

    const portalDefs = {
      watch: {
        title: "المسرح",
        sub: toAr(videos.length) + " مقاطع مختارة",
        icon: "television",
        tone: "p-amber"
      },
      stories: {
        title: "القراءة",
        sub: toAr(stories.length) + " كتب وحكايات",
        icon: "book-open-text",
        tone: "p-indigo"
      },
      games: {
        title: "بوابة الألعاب",
        sub: toAr(games.length) + " ألعاب ممتعة",
        icon: "game-controller",
        tone: "p-rose"
      },
      seeds: {
        title: "رحلة المهام",
        sub: toAr(doneCount) + " من " + toAr(todayTasks.length) + " اليوم",
        icon: "trophy",
        tone: "p-emerald"
      }
    };

    const portalsHtml = enabledRooms.map(function (key) {
      const p = portalDefs[key];
      return (
        '<button type="button" class="home-portal-card ' + p.tone + '" data-tab="' + key + '">' +
        '<span class="home-portal-icon" aria-hidden="true">' + phIcon(p.icon, 34) + "</span>" +
        '<span class="home-portal-title">' + p.title + "</span>" +
        '<span class="home-portal-sub">' + p.sub + "</span>" +
        "</button>"
      );
    }).join("");

    const tasksPreviewHtml = todayTasks.slice(0, 3).map(function (t) {
      const isDone = Boolean(doneMap[t.id]) || confirmedToday.indexOf(t.id) !== -1;
      const qm = TASK_QUEST_META[VALID_TASK_ICONS[t.icon] ? t.icon : "tidy"] || TASK_QUEST_META.tidy;
      return (
        '<div class="home-mini-task' + (isDone ? " is-done" : "") + '">' +
        '<span class="home-mini-task-ic">' + phIcon(qm.icon, 20) + "</span>" +
        '<span class="home-mini-task-txt">' + escapeHtml(t.title) + "</span>" +
        '<span class="home-mini-task-st">' + (isDone ? phIcon("check-circle", 18) : "١٠ ن") + "</span>" +
        "</div>"
      );
    }).join("");

    let html =
      '<div class="home-dashboard">' +
      '<header class="home-topbar">' +
      '<div class="home-greeting">' +
      '<div class="home-avatar" aria-hidden="true">' + escapeHtml(childName.charAt(0)) + "</div>" +
      '<div>' +
      '<h1 class="home-title">مرحباً يا ' + escapeHtml(childName) + "</h1>" +
      '<p class="home-date">' + weekdayAr + " · اختر وجهتك أو لوّن شاشتك كما تحب</p>" +
      "</div>" +
      "</div>" +
      '<div id="home-theme-bar" class="theme-pills-bar" role="radiogroup" aria-label="اختيار ألوان الشاشة">' +
      renderThemeButtonsHtml(activeTheme) +
      "</div>" +
      "</header>" +

      '<section class="home-portals-grid" aria-label="أقسام البرنامج">' +
      portalsHtml +
      "</section>" +

      '<section class="home-widgets-grid" aria-label="ملخص اليوم">' +
      // Widget 1: Family Message
      '<div class="home-widget-card home-widget-msg">' +
      '<div class="home-widget-head">' +
      '<span class="home-widget-ic tone-amber">' + phIcon("chat-circle-text", 22) + "</span>" +
      '<h2 class="home-widget-title">رسالة أهلك</h2>' +
      "</div>" +
      '<p class="home-msg-body">' + escapeHtml(msgText) + "</p>" +
      '<button type="button" class="kid-btn kid-btn-surface home-widget-btn" id="home-speak-msg">' +
      ICONS.speaker + "<span>استماع للرسالة</span>" +
      "</button>" +
      "</div>" +

      // Widget 2: Core Tasks
      '<div class="home-widget-card">' +
      '<div class="home-widget-head">' +
      '<span class="home-widget-ic tone-emerald">' + phIcon("trophy", 22) + "</span>" +
      '<h2 class="home-widget-title">مهام اليوم الأساسية</h2>' +
      '<span class="home-widget-pill">' + toAr(doneCount) + " / " + toAr(todayTasks.length) + "</span>" +
      "</div>" +
      '<div class="home-mini-tasks-list">' +
      (tasksPreviewHtml || '<p class="home-empty-note">لا توجد مهام مجدولة اليوم</p>') +
      "</div>" +
      (isRoomEnabled("seeds")
        ? '<button type="button" class="kid-btn kid-btn-surface home-widget-btn" data-tab="seeds"><span>فتح رحلة المهام</span></button>'
        : "") +
      "</div>" +

      // Widget 3: Featured Book / Reading
      '<div class="home-widget-card">' +
      '<div class="home-widget-head">' +
      '<span class="home-widget-ic tone-indigo">' + phIcon("book-open-text", 22) + "</span>" +
      '<h2 class="home-widget-title">كتاب اليوم</h2>' +
      "</div>" +
      (featuredStory
        ? '<div class="home-book-preview">' +
          '<img class="home-book-cover" src="' + escapeHtml(featuredStory.coverUrl || "/assets/art/stories.jpg") + '" alt="' + escapeHtml(featuredStory.title) + '">' +
          '<div class="home-book-meta">' +
          '<strong>' + escapeHtml(featuredStory.title) + "</strong>" +
          '<span>' + escapeHtml(featuredStory.category || "قراءة مصورة") + "</span>" +
          "</div>" +
          "</div>" +
          '<button type="button" class="kid-btn kid-btn-brand home-widget-btn" id="home-open-featured-story"><span>اقرأ الآن</span></button>'
        : '<p class="home-empty-note">تصفح مكتبة القراءة والكتب المصورة</p>') +
      "</div>" +
      "</section>" +
      "</div>";

    stage.innerHTML = html;

    bindThemeButtons(document.getElementById("home-theme-bar"));
    const tabBtns = stage.querySelectorAll("[data-tab]");
    for (let i = 0; i < tabBtns.length; i++) {
      tabBtns[i].addEventListener("click", function () {
        openTab(this.getAttribute("data-tab"));
      });
    }
    const speakBtn = document.getElementById("home-speak-msg");
    if (speakBtn) {
      speakBtn.addEventListener("click", function () {
        speakArabicNote(msgText);
      });
    }
    const readFeaturedBtn = document.getElementById("home-open-featured-story");
    if (readFeaturedBtn && featuredStory) {
      readFeaturedBtn.addEventListener("click", function () {
        openStoryReader(featuredStory);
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
      offlinePill.hidden = typeof navigator !== "undefined" ? navigator.onLine !== false : true;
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
   * ٠. خريطة الحديقة التفاعلية («الحديقة» — المكان هو القائمة)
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
    const childName = escapeHtml((cfg && cfg.name) || "بطل");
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
   * ١. تبويب «المسرح والمشاهدة» + الحصة اليومية + الحفظ بلا إنترنت (١٢٠ ميجابايت)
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
    const cleanUrl = video.streamUrl.split("#")[0];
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
      const res = await fetch(absUrl);
      if (!res || !res.ok) {
        showToast("تعذر تحميل المقطع الآن، تحقق من الاتصال");
        return;
      }
      const blob = await res.blob();
      const byteLen = blob.size;
      const usedBytes = getTotalCachedMediaBytes();

      if (usedBytes + byteLen > MAX_MEDIA_CACHE_BYTES) {
        showToast("المساحة المخصصة للمحفوظات (١٢٠ ميجابايت) ممتلئة، احذف مقطعاً قديماً أولاً");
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

    let html = '<div class="room-container">';

    // منصة المسرح الخشبية (room_theater.png بفتحة شفافة في الوسط)
    html +=
      '<section class="theater-hero-card">' +
      '<div class="theater-stage-wrap" ' +
      (featured
        ? 'data-play-vid="' + escapeHtml(featured.id) + '" role="button" tabindex="0" aria-label="تشغيل ' + escapeHtml(featured.title) + '"'
        : "") +
      ">" +
      '<div class="theater-screen-layer">' +
      '<img class="theater-screen-img" src="' +
      escapeHtml((featured && featured.coverUrl) || "/assets/art/hero.jpg") +
      '" alt="">' +
      '<div class="theater-screen-scrim">' +
      (featured ? '<span class="theater-play-medallion" aria-hidden="true">' + ICONS.play + "</span>" : "") +
      "</div>" +
      "</div>" +
      '<img class="theater-proscenium-img" src="/assets/world/room_theater.png" alt="مسرح الحديقة الخشبي">' +
      "</div>" +
      '<div class="theater-hero-copy">' +
      '<h1 class="room-hero-title">' +
      escapeHtml(featured ? featured.title : "أهلاً بك في مسرحك يا " + (cfg.name || "بطل")) +
      "</h1>" +
      '<p class="room-hero-sub">' +
      escapeHtml(
        featured
          ? (featured.channelTitle || "قنوات حدائق") + " · " + (featured.category || "مشاهدة هادئة")
          : "مقاطع نافعة وهادئة اختارها أهلك بعناية، تعمل بسلاسة ويمكن حفظها بلا إنترنت."
      ) +
      "</p>" +
      '<div class="meta-inline-row">' +
      '<span class="meta-inline-item">' + ICONS.clock + "<span>المتبقي اليوم: " + toAr(perm.remainingMin) + " دقيقة</span></span>" +
      '<span class="meta-inline-item">' + ICONS.download + "<span>محفوظ بلا إنترنت: " + toAr(cachedCount) + " مقاطع</span></span>" +
      "</div>";

    if (featured) {
      html +=
        '<div class="theater-hero-actions">' +
        '<button type="button" class="kid-btn kid-btn-brand kid-btn-hero" data-play-vid="' +
        escapeHtml(featured.id) +
        '">' +
        ICONS.play +
        "<span>" +
        (featuredResume > 5 ? "متابعة المشاهدة" : "شاهد الآن") +
        "</span></button>" +
        '<button type="button" class="kid-btn ' +
        (featuredCached ? "kid-btn-done" : "kid-btn-secondary") +
        '" data-cache-vid="' +
        escapeHtml(featured.id) +
        '">' +
        (featuredCached ? ICONS.check : ICONS.download) +
        "<span>" +
        (featuredCached ? "محفوظ بلا إنترنت" : "حفظ بلا إنترنت") +
        "</span></button>" +
        "</div>";
    }

    html += "</div></section>";

    // أزرار تصفية القنوات (تحترم config.places.channels)
    const channelsMap = {};
    const channelNames = [];
    videos.forEach(function (v) {
      const ch = (v.channelTitle || "قنوات حدائق").trim();
      if (!channelsMap[ch]) {
        channelsMap[ch] = true;
        channelNames.push(ch);
      }
    });

    if (cfg.places.channels !== false && channelNames.length > 0) {
      html += '<div class="filter-pills-row" role="tablist" aria-label="تصفية القنوات">';
      html +=
        '<button type="button" class="filter-pill ' +
        (state.selectedChannel === "ALL" ? "is-active" : "") +
        '" data-channel="ALL">كل القنوات (' +
        toAr(videos.length) +
        ")</button>";
      channelNames.forEach(function (ch) {
        html +=
          '<button type="button" class="filter-pill ' +
          (state.selectedChannel === ch ? "is-active" : "") +
          '" data-channel="' +
          escapeHtml(ch) +
          '">' +
          escapeHtml(ch) +
          "</button>";
      });
      html += "</div>";
    }

    if (filteredVideos.length === 0) {
      html +=
        '<div class="empty-garden-box">' +
        "<h3>لا توجد مقاطع مضافة في هذه القناة بعد</h3>" +
        "<p>عندما يضيف أهلك مقاطع جديدة من بوابة الأسرة ستظهر هنا تلقائياً.</p>" +
        "</div>";
    } else {
      html += '<div class="video-shelf-grid">';
      filteredVideos.forEach(function (v) {
        const isCached = Boolean(state.cachedMediaMap[v.id]);
        const resumeSec = Number(savedPositions[v.id] || 0);
        const totalSec = Number(v.durationSec || 0);
        const pct = totalSec > 0 && resumeSec > 0 ? Math.min(100, Math.round((resumeSec / totalSec) * 100)) : 0;

        html +=
          '<article class="shelf-video-card">' +
          '<button type="button" class="shelf-thumb-btn" data-play-vid="' +
          escapeHtml(v.id) +
          '" aria-label="تشغيل ' +
          escapeHtml(v.title) +
          '">' +
          '<img class="shelf-thumb-img" src="' +
          escapeHtml(v.coverUrl || "/assets/art/nature.jpg") +
          '" alt="' +
          escapeHtml(v.title) +
          '">' +
          '<div class="shelf-thumb-scrim" aria-hidden="true"></div>' +
          (pct > 0 ? '<div class="prog" aria-hidden="true"><i style="width:' + pct + '%"></i></div>' : "") +
          "</button>" +
          '<div class="shelf-card-meta">' +
          '<h3 class="shelf-card-title">' +
          escapeHtml(v.title) +
          "</h3>" +
          '<p class="shelf-card-channel">' +
          escapeHtml(v.channelTitle || "قنوات البيت") +
          (totalSec > 0 ? " · " + formatDurationAr(totalSec) : "") +
          "</p>" +
          "</div>" +
          '<div class="shelf-card-actions">' +
          '<button type="button" class="kid-btn ' +
          (isCached ? "kid-btn-done" : "kid-btn-secondary") +
          '" data-cache-vid="' +
          escapeHtml(v.id) +
          '">' +
          (isCached ? ICONS.check : ICONS.download) +
          "<span>" +
          (isCached ? "محفوظ بلا إنترنت" : "حفظ بلا إنترنت") +
          "</span></button>" +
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
      videoEl.poster = video.coverUrl || "/assets/art/sea.jpg";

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
    const isEmbedPreviewOnly =
      /drive\.google\.com\/file\/d\/[^/]+\/preview/i.test(video.streamUrl);

    if (isEmbedPreviewOnly) {
      videoEl.hidden = true;
      controlsBar.hidden = true;
      driveFrame.hidden = false;
      driveFrame.src = video.streamUrl;
      startVideoQuotaTicker(video.id, function () {
        return true;
      });
      return;
    }

    driveFrame.hidden = true;
    driveFrame.removeAttribute("src");
    videoEl.hidden = false;
    controlsBar.hidden = false;

    videoEl.src = video.streamUrl;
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
      (isCached ? "محفوظ بلا إنترنت" : "حفظ بلا إنترنت") +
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
      renderWatchTab();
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
    }
  }

  /* ============================================================================
   * ٢. تبويب «شجرة الحكايات المصورة» + قارئ الكتاب المفتوح وأزرار ٩٦×٩٦ + القارئ الصوتي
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

  function renderStoriesTab() {
    const stage = document.getElementById("main-stage");
    const stories = getInstalledStories();

    let html =
      '<div class="room-container">' +
      '<section class="room-split-header">' +
      '<div class="room-split-copy">' +
      '<h1 class="room-hero-title">مكتبة الحكايات المصورة</h1>' +
      '<p class="room-hero-sub">قصص عربية مشكولة بالحركات الواضحة مع قراءة صوتية هادئة · ' + toAr(stories.length) + " حكايات</p>" +
      "</div>" +
      '<div class="room-vignette-frame">' +
      '<img class="room-vignette-img" src="/assets/art/stories.jpg" alt="مكتبة القراءة والحكايات">' +
      "</div>" +
      "</section>";

    if (stories.length === 0) {
      html +=
        '<div class="empty-garden-box">' +
        "<h3>لا توجد حكايات مفعّلة حالياً</h3>" +
        "<p>يمكن لأهلك إضافة الحكايات المصورة أو ملفات القصص من متجر حدائق.</p>" +
        "</div>";
    } else {
      html += '<div class="cards-grid">';
      stories.forEach(function (st) {
        const pageCount = Array.isArray(st.pages) ? st.pages.length : 0;
        const countLabel = st.pdfUrl && pageCount === 0 ? "ملف مصور" : toAr(pageCount) + " صفحات";
        const catLabel = st.category || "حكاية مصورة";
        html +=
          '<button type="button" class="media-card-btn" data-open-story="' +
          escapeHtml(st.id) +
          '">' +
          '<img class="media-card-thumb" src="' +
          escapeHtml(st.coverUrl || "/assets/art/stories.jpg") +
          '" alt="' +
          escapeHtml(st.title) +
          '">' +
          '<span class="media-card-copy">' +
          '<span class="media-card-title">' +
          escapeHtml(st.title) +
          "</span>" +
          '<span class="media-card-sub">' +
          escapeHtml(st.subtitle || "اقرأ الحكاية المصورة") +
          "</span>" +
          '<span class="media-card-meta">' +
          escapeHtml(catLabel) + " · " + countLabel +
          "</span>" +
          "</span>" +
          "</button>";
      });
      html += "</div>";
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
      const utter = new SpeechSynthesisUtterance(textToRead);
      utter.lang = "ar-SA";
      utter.rate = 0.85;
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
    document.getElementById("story-modal-title").textContent = story.title;
    document.getElementById("story-modal").hidden = false;
    renderCurrentStoryPage();
  }

  function renderCurrentStoryPage() {
    const story = state.activeStory;
    if (!story) return;

    stopNarration();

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

    if (story.pdfUrl && pages.length === 0) {
      visualFrame.hidden = true;
      if (prosePanel) prosePanel.hidden = true;
      textEl.hidden = true;
      narrateBtn.hidden = true;
      pdfFrame.hidden = false;
      pdfFrame.src = story.pdfUrl;
      counterEl.textContent = "ملف القصة المصورة";
      prevBtn.disabled = true;
      nextLabel.textContent = "إتمام";
      return;
    }

    pdfFrame.hidden = true;
    pdfFrame.removeAttribute("src");
    visualFrame.hidden = false;
    if (prosePanel) prosePanel.hidden = false;
    textEl.hidden = false;
    narrateBtn.hidden = false;

    const total = Math.max(1, pages.length);
    const idx = Math.min(Math.max(0, state.storyPageIdx), total - 1);
    const page = pages[idx] || { img: story.coverUrl || "/assets/art/stories.jpg", text: story.subtitle || "" };

    imgEl.src = page.img || story.coverUrl || "/assets/art/stories.jpg";
    imgEl.alt = story.title + " · صفحة " + toAr(idx + 1);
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
    const pdfFrame = document.getElementById("story-pdf-frame");
    if (pdfFrame) pdfFrame.removeAttribute("src");
    state.activeStory = null;
    document.getElementById("story-modal").hidden = true;
  }

  /* ============================================================================
   * ٣. تبويب «ركن الألعاب الهادئة» (تُعرض فقط الألعاب المفعّلة وتُوقف في وضع السكينة)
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

    let html = '<div class="room-container arcade-portal">';

    if (enabledGames.length === 0) {
      html +=
        '<div class="empty-garden-box">' +
        "<h3>لا توجد ألعاب مفعّلة حالياً</h3>" +
        "<p>يمكن لأهلك تفعيل الألعاب المناسبة لعمرك من متجر حدائق.</p>" +
        "</div>";
    } else {
      const spotlight = enabledGames[0];
      html +=
        '<section class="arcade-spotlight-card">' +
        '<div class="arcade-spotlight-copy">' +
        '<span class="arcade-spotlight-tag">' + phIcon("game-controller", 18) + "<span>لعبة مميزة اليوم · " + escapeHtml(spotlight.category || "لعبة هادئة") + "</span></span>" +
        '<h1 class="arcade-spotlight-title">' + escapeHtml(spotlight.title) + "</h1>" +
        '<p class="arcade-spotlight-desc">' + escapeHtml(spotlight.subtitle || "نشاط ذكاء وإبداع ممتع بلا إعلانات ولا عدادات ضغط.") + "</p>" +
        '<div class="arcade-spotlight-actions">' +
        '<button type="button" class="kid-btn kid-btn-brand arcade-play-hero-btn" data-open-game="' + escapeHtml(spotlight.id) + '">' +
        ICONS.play + "<span>ابدأ اللعب الآن</span>" +
        "</button>" +
        '<span class="arcade-age-label">' + escapeHtml(toAr(spotlight.ageRange || "٤–١٦ سنة")) + "</span>" +
        "</div>" +
        "</div>" +
        '<div class="arcade-spotlight-art-wrap">' +
        '<img class="arcade-spotlight-art" src="' + escapeHtml(spotlight.coverUrl || "/assets/art/garden.jpg") + '" alt="' + escapeHtml(spotlight.title) + '">' +
        "</div>" +
        "</section>";

      html += '<div class="arcade-shelf-head"><h2>كل الألعاب المتاحة (' + toAr(enabledGames.length) + ")</h2></div>";
      html += '<div class="arcade-poster-grid">';
      enabledGames.forEach(function (g) {
        const catLabel = g.category || "لعبة هادئة";
        const ageLabel = toAr(g.ageRange || "٤–١٦ سنة");
        html +=
          '<button type="button" class="arcade-poster-card" data-open-game="' +
          escapeHtml(g.id) +
          '">' +
          '<div class="arcade-poster-cover-wrap">' +
          '<img class="arcade-poster-cover" src="' +
          escapeHtml(g.coverUrl || "/assets/art/garden.jpg") +
          '" alt="' +
          escapeHtml(g.title) +
          '">' +
          "</div>" +
          '<div class="arcade-poster-body">' +
          '<span class="arcade-poster-title">' + escapeHtml(g.title) + "</span>" +
          '<span class="arcade-poster-meta">' + escapeHtml(catLabel) + " · " + escapeHtml(ageLabel) + "</span>" +
          '<span class="arcade-poster-cta">' + ICONS.play + "<span>العب</span></span>" +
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
      const targetGameUrl = gameItem.config.htmlUrl || gameItem.config.gameUrl;
      mountEl.innerHTML =
        '<iframe src="' +
        escapeHtml(targetGameUrl) +
        '" title="' +
        escapeHtml(gameItem.title) +
        '" style="width:100%;height:72vh;border:2px solid var(--border);border-radius:18px;background:#17120F" sandbox="allow-scripts allow-same-origin"></iframe>';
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
   * ٤. تبويب «أحواض بذوري» (استجابة ٠ ملي ثانية + نمو دائم لا يذبل أبداً!)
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
    const cfg = state.config;
    const childId = (cfg && cfg.id) || "default";
    const nowParts = getRiyadhTimeParts();
    const weekdayAr = WEEKDAY_NAMES_AR[nowParts.weekday] || "اليوم";
    const tasks = getTodaysTasks();

    const doneKey = "hadaiq_kid_done_" + childId + "_" + nowParts.dateStr;
    const doneMap = readJsonLS(doneKey, {});
    const confirmedToday =
      cfg && cfg.confirmed && Array.isArray(cfg.confirmed[nowParts.dateStr])
        ? cfg.confirmed[nowParts.dateStr]
        : [];

    let completedCount = 0;
    tasks.forEach(function (t) {
      if (doneMap[t.id] || confirmedToday.indexOf(t.id) !== -1) {
        completedCount++;
      }
    });

    const totalPts = tasks.length * 10;
    const earnedPts = completedCount * 10;
    const pct = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;
    const allDone = tasks.length > 0 && completedCount === tasks.length;
    const rankLabel = allDone
      ? "إنجاز اليوم الكامل"
      : pct >= 60
        ? "قريب من القمة"
        : completedCount > 0
          ? "انطلاقة رائعة"
          : "بداية الرحلة";

    let nodesHtml = "";
    tasks.forEach(function (task, idx) {
      const isConfirmed = confirmedToday.indexOf(task.id) !== -1;
      const isDone = Boolean(doneMap[task.id]) || isConfirmed;
      const isNext = !isDone && idx === completedCount;
      nodesHtml +=
        '<div class="quest-step ' +
        (isDone ? "is-done" : isNext ? "is-next" : "") +
        '" title="' + escapeHtml(task.title) + '">' +
        '<span class="quest-step-node">' +
        (isDone ? phIcon("check-circle", 20) : toAr(idx + 1)) +
        "</span>" +
        "</div>";
    });
    nodesHtml +=
      '<div class="quest-step quest-step-trophy ' + (allDone ? "is-done" : "") + '">' +
      '<span class="quest-step-node">' + phIcon("trophy", 22) + "</span>" +
      "</div>";

    let html =
      '<div class="room-container">' +
      '<section class="quest-hero-board ' + (allDone ? "is-complete" : "") + '">' +
      '<div class="quest-hero-top">' +
      '<div class="quest-hero-copy">' +
      '<div class="quest-rank-row">' +
      '<span class="quest-rank-badge">' + phIcon("star-four", 18) + "<span>" + rankLabel + "</span></span>" +
      '<span class="quest-pts-chip">' + phIcon("flame", 18) + "<span>" + toAr(earnedPts) + " / " + toAr(totalPts) + " نقطة</span></span>" +
      "</div>" +
      '<h1 class="room-hero-title">رحلة مهام اليوم · ' + weekdayAr + "</h1>" +
      '<p class="room-hero-sub">' +
      (allDone
        ? "أتممت جميع مهامك اليوم بنجاح! وقتك الآن حر وممتع."
        : "كل مهمة تنجزها تضيء محطة جديدة على مسار اليوم وتضيف ١٠ نقاط إلى رصيدك.") +
      "</p>" +
      "</div>" +
      '<div class="quest-trophy-orb ' + (allDone ? "is-lit" : "") + '" aria-hidden="true">' +
      phIcon("trophy", 42) +
      '<span class="quest-orb-pct">' + toAr(pct) + "٪</span>" +
      "</div>" +
      "</div>" +
      (tasks.length > 0 ? '<div class="quest-trail" aria-label="مسار إنجاز اليوم">' + nodesHtml + "</div>" : "") +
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
        const iconKey = VALID_TASK_ICONS[task.icon] ? task.icon : "tidy";
        const qMeta = TASK_QUEST_META[iconKey] || TASK_QUEST_META.tidy;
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
          (isDone ? phIcon("check-circle", 20) + "<span>+١٠</span>" : "+١٠ نقاط") +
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
    const backHomeBtn = document.getElementById("btn-back-home");
    if (backHomeBtn) {
      backHomeBtn.addEventListener("click", function () {
        openTab("home");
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
        const cur = Math.max(0, Number(videoEl.dataset.simCurrent || 0) - 10);
        videoEl.dataset.simCurrent = String(cur);
        document.getElementById("video-time-current").textContent = formatDurationAr(cur);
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

    // أزرار قارئ الحكايات (٩٦×٩٦ بكسل)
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
      window.addEventListener("load", function () {
        navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(function () {});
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

    state.clockTimer = setInterval(updateClockPill, 15000);
    state.syncTimer = setInterval(async function () {
      if (state.token && !state.isPreview) {
        await flushOutbox();
        await syncChildConfig();
      }
    }, 60000);

    // إذا كان مقترناً ولديه نسخة محفوظة محلياً، يقلع فوراً في ٠ ملي ثانية حتى في وضع الطيران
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
    }

    showPairingScreen();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
