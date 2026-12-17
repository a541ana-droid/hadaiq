(() => {
  "use strict";

  const ALL_WEEKDAYS = ["sat", "sun", "mon", "tue", "wed", "thu", "fri"];

  function phIcon(name, size = 22) {
    if (typeof window.hadaiqIcon === "function") {
      return window.hadaiqIcon(name, size);
    }
    return "";
  }

  const TASK_ICONS = {
    pray: { label: "الصلاة والأذكار", icon: "moon-stars", tone: "tone-emerald" },
    bed: { label: "ترتيب السرير", icon: "bed", tone: "tone-amber" },
    book: { label: "القراءة والمذاكرة", icon: "book-open-text", tone: "tone-indigo" },
    tidy: { label: "ترتيب الغرفة والمكتب", icon: "broom", tone: "tone-teal" },
    help: { label: "مساعدة الأهل", icon: "hand-heart", tone: "tone-rose" },
    water: { label: "العناية بالمنزل والنبات", icon: "drop", tone: "tone-sky" },
    care: { label: "العناية الشخصية", icon: "sparkle", tone: "tone-violet" },
  };

  const EVENT_LABELS_AR = {
    task_done: "أنجز مهمة يومية",
    task_undone: "تراجع عن مهمة",
    watched: "شاهد مقطعاً",
    story_read: "قرأ حكاية",
    game_played: "لعب لعبة",
  };

  const KIND_LABELS_AR = {
    GAME: "لعبة",
    STORY: "حكاية",
    VIDEO_CHANNEL: "قناة",
    VIDEO: "مقطع",
    TASK_PACK: "مجموعة مهام",
    CHANNEL_LOGO: "شعار قناة",
  };

  const DEVICE_SVG = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>`;
  const FOLDER_SVG = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>`;

  const PERMISSION_LABELS_AR = {
    OWNER: "مدير العائلة",
    FULL: "إدارة كاملة",
    CONTENT: "المحتوى فقط",
    MONITOR: "المتابعة والتشجيع",
  };

  const HELP_HINTS = {
    content: {
      title: "المحتوى",
      body: "هنا تختار ما يظهر على جهاز طفلك من متجر حدائق أو من ملفات عائلتك. اضغط «إتاحة» لتشغيل أي مادة لطفل واحد أو لكل الأطفال بضغطة واحدة.",
    },
    devices: {
      title: "أجهزة الطفل وتثبيت التطبيق",
      body: "أرسل رابط التثبيت إلى جهاز طفلك ليتعرف تلقائياً على نوع الجهاز ويثبّت شاشة الطفل بخطوة واحدة، ثم اربط الجهاز برمز الستة أرقام.",
    },
    limits: {
      title: "حدود الوقت والأقسام",
      body: "حدد عدد الدقائق المسموح بها يومياً، أو فعّل وضع الهدوء لإيقاف المشاهدة والألعاب مؤقتاً، وتحكم في الأقسام الظاهرة على شاشة طفلك.",
    },
    members: {
      title: "أفراد الأسرة والصلاحيات",
      body: "يمكن لمدير العائلة دعوة الأم أو الأب أو الأقارب عبر رابط مباشر وتحديد صلاحية كل فرد بين الإدارة الكاملة أو المحتوى فقط أو المتابعة والتشجيع.",
    },
    drive: {
      title: "ربط جوجل درايف",
      body: "اربط حساب جوجل درايف بضغطة واحدة ليُحفظ كل مقطع أو كتاب ترسله لبوت تليجرام تلقائياً في مجلدات عائلتك الخاصة ويظهر لأطفالك.",
    },
  };

  const HELP_HINTS_STORAGE_KEY = "hadaiq_show_help_hints";

  const state = {
    initData: "",
    family: null,
    isPlatformOwner: false,
    currentMember: null,
    familyMembers: [],
    activeInvites: [],
    latestCreatedInvite: null,
    showHelpHints: true,
    showWhyDrive: false,
    requestedOwnerStudio: false,
    driveOAuth: {
      configured: false,
      connected: false,
      googleEmail: null,
      folders: { root: null, videos: null, stories: null, games: null },
    },
    studioItems: [],
    studioLoading: false,
    studioEditingId: null,
    children: [],
    activeChildId: null,
    requestedChildId: null,
    requestedTab: null,
    activeChildDetails: null,
    storeCatalog: [],
    familyChannels: [],
    familyItems: [],
    sharePreviewPack: null,
    kidAppUrl: `${window.location.origin}/kid/`,
    installUrl: `${window.location.origin}/install`,
    activeTab: "today",
    libraryView: "store",
    driveSheetMode: "folder",
    storeFilter: "VIDEO",
    familyChannelFilter: "ALL",
    selectedTaskIcon: "pray",
    taskModalMode: "create",
    editingTaskId: null,
    previewSource: null,
    previewItemId: null,
    modalMode: "create",
    modalSelectedColor: "#FF7A9C",
    confirmCallback: null,
    toastTimer: null,
    quotaSaveTimer: null,
    quotaPendingDay: null,
    lastSyncAt: 0,
    bootstrapError: false,
    builtinTaskSuggests: new Set(),
  };

  /* -------------------- Permission & Help Hint Helpers -------------------- */

  function getCurrentPermission() {
    if (!state.currentMember) return "OWNER";
    return String(state.currentMember.permissionLevel || "MONITOR").toUpperCase();
  }

  function isFamilyOwner() {
    if (!state.currentMember) return true;
    return Boolean(state.currentMember.isFamilyOwner || getCurrentPermission() === "OWNER");
  }

  function canManageChild() {
    const p = getCurrentPermission();
    return p === "OWNER" || p === "FULL";
  }

  function canManageContent() {
    const p = getCurrentPermission();
    return p === "OWNER" || p === "FULL" || p === "CONTENT";
  }

  function loadHelpHintsPref() {
    try {
      const saved = localStorage.getItem(HELP_HINTS_STORAGE_KEY);
      if (saved === "false" || saved === "0") return false;
      return true;
    } catch {
      return true;
    }
  }

  function applyHelpHintsPref(show) {
    state.showHelpHints = Boolean(show);
    document.body.classList.toggle("hide-help-hints", !state.showHelpHints);
    const sw = document.getElementById("sw-help-hints");
    if (sw) sw.checked = state.showHelpHints;
    try {
      localStorage.setItem(HELP_HINTS_STORAGE_KEY, state.showHelpHints ? "true" : "false");
    } catch {
      // ignore storage errors
    }
  }

  function openHelpHintModal(helpKey) {
    const hint = HELP_HINTS[helpKey];
    if (!hint) return;
    const modal = document.getElementById("helpHintModal");
    const titleEl = document.getElementById("helpHintTitle");
    const bodyEl = document.getElementById("helpHintBody");
    if (!modal || !titleEl || !bodyEl) return;
    titleEl.textContent = hint.title;
    bodyEl.textContent = hint.body;
    triggerHaptic("light");
    openDialog(modal);
  }

  function shareViaTelegram(url, text) {
    const safeLink = safeUrl(url, "");
    if (!safeLink) return;
    const tgShareUrl = `https://t.me/share/url?url=${encodeURIComponent(safeLink)}&text=${encodeURIComponent(text || "")}`;
    if (window.Telegram?.WebApp?.openTelegramLink) {
      try {
        window.Telegram.WebApp.openTelegramLink(tgShareUrl);
        return;
      } catch {
        // fallback below
      }
    }
    if (navigator.share) {
      navigator.share({ title: "حدائق", text: text || "", url: safeLink }).catch(() => {});
      return;
    }
    window.open(tgShareUrl, "_blank", "noopener");
  }

  /* -------------------- Security & Formatting Helpers -------------------- */

  function escapeHtml(value) {
    const str = String(value ?? "");
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(rawUrl, fallback = "/assets/art/garden.jpg") {
    const str = String(rawUrl ?? "").trim();
    if (!str) return fallback;
    if (str.startsWith("/") && !str.startsWith("//")) return str;
    try {
      const parsed = new URL(str, window.location.origin);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.href;
      }
    } catch {
      // ignore malformed URL
    }
    return fallback;
  }

  function normalizeDigits(input) {
    const str = String(input ?? "");
    let out = "";
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      if (code >= 0x0660 && code <= 0x0669) {
        out += String.fromCharCode(0x30 + (code - 0x0660));
      } else if (code >= 0x06f0 && code <= 0x06f9) {
        out += String.fromCharCode(0x30 + (code - 0x06f0));
      } else {
        out += str[i];
      }
    }
    return out;
  }

  function toArabicDigits(value) {
    return String(value ?? "");
  }

  function parseJsonSafe(raw, fallback) {
    if (raw === null || raw === undefined) return fallback;
    if (typeof raw === "object") return raw;
    if (typeof raw === "string") {
      try {
        return JSON.parse(raw);
      } catch {
        return fallback;
      }
    }
    return fallback;
  }

  function formatArabicDateTime(isoStr) {
    if (!isoStr) return "منذ قليل";
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return "منذ قليل";
    try {
      return new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      }).format(dt);
    } catch {
      return toArabicDigits(isoStr.slice(0, 16).replace("T", " "));
    }
  }

  function randomLocalTaskId() {
    const chars = "0123456789abcdefghijklmnopqrstuvwxyz";
    const arr = new Uint8Array(8);
    crypto.getRandomValues(arr);
    let out = "t_";
    for (let i = 0; i < arr.length; i++) {
      out += chars[arr[i] % chars.length];
    }
    return out;
  }

  /* -------------------- Pure-JS Offline SVG QR Generator -------------------- */

  function buildQrSvg(text) {
    const utf8 = Array.from(new TextEncoder().encode(String(text || "")));
    const VERSIONS = [
      null,
      { v: 1, size: 21, dataBytes: 19, ecBytes: 7, align: [] },
      { v: 2, size: 25, dataBytes: 34, ecBytes: 10, align: [6, 18] },
      { v: 3, size: 29, dataBytes: 55, ecBytes: 15, align: [6, 22] },
      { v: 4, size: 33, dataBytes: 80, ecBytes: 20, align: [6, 26] },
      { v: 5, size: 37, dataBytes: 108, ecBytes: 26, align: [6, 30] },
    ];

    let spec = null;
    for (let v = 1; v <= 5; v++) {
      if (utf8.length + 2 <= VERSIONS[v].dataBytes) {
        spec = VERSIONS[v];
        break;
      }
    }
    if (!spec) {
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="رابط شاشة الطفل"><rect width="64" height="64" rx="8" fill="#FFF4E6"/><text x="32" y="37" text-anchor="middle" font-size="14" fill="#17120F">حدائق</text></svg>`;
    }

    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    };
    pushBits(0b0100, 4);
    pushBits(utf8.length, 8);
    for (const b of utf8) pushBits(b, 8);
    const maxDataBits = spec.dataBytes * 8;
    pushBits(0, Math.min(4, maxDataBits - bits.length));
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCodewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
      dataCodewords.push(byte);
    }
    const padBytes = [0xec, 0x11];
    let padIdx = 0;
    while (dataCodewords.length < spec.dataBytes) {
      dataCodewords.push(padBytes[padIdx % 2]);
      padIdx++;
    }

    const gfExp = new Uint8Array(512);
    const gfLog = new Uint8Array(256);
    let x = 1;
    for (let i = 0; i < 255; i++) {
      gfExp[i] = x;
      gfLog[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) gfExp[i] = gfExp[i - 255];
    const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : gfExp[gfLog[a] + gfLog[b]]);

    let gen = [1];
    for (let i = 0; i < spec.ecBytes; i++) {
      const next = new Array(gen.length + 1).fill(0);
      const factor = gfExp[i];
      for (let j = 0; j < gen.length; j++) {
        next[j] ^= gen[j];
        next[j + 1] ^= gfMul(gen[j], factor);
      }
      gen = next;
    }

    const rem = new Array(spec.ecBytes).fill(0);
    for (const cw of dataCodewords) {
      const lead = cw ^ rem[0];
      rem.shift();
      rem.push(0);
      for (let j = 0; j < spec.ecBytes; j++) {
        rem[j] ^= gfMul(gen[j + 1], lead);
      }
    }

    const allCodewords = dataCodewords.concat(rem);
    const size = spec.size;
    const matrix = Array.from({ length: size }, () => new Array(size).fill(0));
    const reserved = Array.from({ length: size }, () => new Array(size).fill(false));

    const setFunc = (r, c, dark) => {
      if (r < 0 || c < 0 || r >= size || c >= size) return;
      matrix[r][c] = dark ? 1 : 0;
      reserved[r][c] = true;
    };

    const placeFinder = (top, left) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = top + dr;
          const c = left + dc;
          const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          setFunc(r, c, inOuter && (onBorder || inCore));
        }
      }
    };

    placeFinder(0, 0);
    placeFinder(0, size - 7);
    placeFinder(size - 7, 0);

    for (let i = 8; i < size - 8; i++) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }

    for (const ar of spec.align) {
      for (const ac of spec.align) {
        if (reserved[ar][ac]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setFunc(ar + dr, ac + dc, dark);
          }
        }
      }
    }

    for (let i = 0; i < 9; i++) {
      if (!reserved[8][i]) reserved[8][i] = true;
      if (!reserved[i][8]) reserved[i][8] = true;
    }
    for (let i = 0; i < 8; i++) {
      reserved[8][size - 1 - i] = true;
      reserved[size - 1 - i][8] = true;
    }
    setFunc(size - 8, 8, true);

    const streamBits = [];
    for (const cw of allCodewords) {
      for (let b = 7; b >= 0; b--) streamBits.push((cw >> b) & 1);
    }
    let bitIdx = 0;
    let upward = true;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let step = 0; step < size; step++) {
        const r = upward ? size - 1 - step : step;
        for (let dx = 0; dx < 2; dx++) {
          const c = right - dx;
          if (!reserved[r][c]) {
            let bit = bitIdx < streamBits.length ? streamBits[bitIdx++] : 0;
            if ((r + c) % 2 === 0) bit ^= 1;
            matrix[r][c] = bit;
          }
        }
      }
      upward = !upward;
    }

    const data5 = 0b01000;
    let bch = data5 << 10;
    for (let i = 14; i >= 10; i--) {
      if ((bch >> i) & 1) bch ^= 0x537 << (i - 10);
    }
    const fmt = ((data5 << 10) | bch) ^ 0x5412;
    const fBit = (idx) => (fmt >> idx) & 1;

    const tlRowCols = [0, 1, 2, 3, 4, 5, 7, 8];
    for (let i = 0; i < 8; i++) matrix[8][tlRowCols[i]] = fBit(14 - i);
    const tlColRows = [7, 5, 4, 3, 2, 1, 0];
    for (let i = 0; i < 7; i++) matrix[tlColRows[i]][8] = fBit(6 - i);

    for (let i = 0; i < 7; i++) matrix[size - 1 - i][8] = fBit(14 - i);
    for (let i = 0; i < 8; i++) matrix[8][size - 8 + i] = fBit(7 - i);

    const quiet = 2;
    const viewSize = size + quiet * 2;
    let pathD = "";
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (matrix[r][c]) {
          pathD += `M${c + quiet},${r + quiet}h1v1h-1z`;
        }
      }
    }

    return `<svg viewBox="0 0 ${viewSize} ${viewSize}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" role="img" aria-label="رمز المسح الضوئي لفتح شاشة الطفل"><rect width="${viewSize}" height="${viewSize}" fill="#FFFFFF"/><path d="${pathD}" fill="#0F172A"/></svg>`;
  }

  /* -------------------- Telegram WebApp Lifecycle & API Layer -------------------- */

  function triggerHaptic(style = "light") {
    try {
      window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.(style);
    } catch {
      // ignore outside Telegram
    }
  }

  function syncTelegramBackButton() {
    try {
      const backBtn = window.Telegram?.WebApp?.BackButton;
      if (!backBtn) return;
      const hasOpenDialog = document.querySelectorAll("dialog[open]").length > 0;
      if (hasOpenDialog) {
        backBtn.show();
      } else {
        backBtn.hide();
      }
    } catch {
      // ignore outside Telegram
    }
  }

  function initTelegramBackButton() {
    try {
      const backBtn = window.Telegram?.WebApp?.BackButton;
      if (!backBtn || typeof backBtn.onClick !== "function") return;
      backBtn.onClick(() => {
        const openDialogs = Array.from(document.querySelectorAll("dialog[open]"));
        if (openDialogs.length > 0) {
          closeDialog(openDialogs[openDialogs.length - 1]);
        }
      });
    } catch {
      // ignore outside Telegram
    }
  }

  function detectTelegramInitData() {
    const tg = window.Telegram && window.Telegram.WebApp;
    if (tg) {
      try {
        tg.ready();
        tg.expand();
        const isDarkTheme = tg.colorScheme === "dark";
        const oasisBg = isDarkTheme ? "#181310" : "#F5EFE5";
        if (typeof tg.setHeaderColor === "function") tg.setHeaderColor(oasisBg);
        if (typeof tg.setBackgroundColor === "function") tg.setBackgroundColor(oasisBg);
      } catch {
        // ignore WebApp UI setup issues
      }
      if (typeof tg.initData === "string" && tg.initData.trim()) {
        sessionStorage.setItem("hadaiq_tg_init_data", tg.initData.trim());
        return tg.initData.trim();
      }
    }

    if (window.location.hash && window.location.hash.length > 1) {
      const hashParams = new URLSearchParams(window.location.hash.slice(1));
      const hashData = hashParams.get("tgWebAppData");
      if (hashData && hashData.trim()) {
        sessionStorage.setItem("hadaiq_tg_init_data", hashData.trim());
        return hashData.trim();
      }
    }

    const searchParams = new URLSearchParams(window.location.search);
    const queryData = searchParams.get("initData");
    if (queryData && queryData.trim()) {
      sessionStorage.setItem("hadaiq_tg_init_data", queryData.trim());
      return queryData.trim();
    }

    return sessionStorage.getItem("hadaiq_tg_init_data") || "";
  }

  async function apiRequest(path, options = {}) {
    const method = options.method || "GET";
    const headers = new Headers(options.headers || {});
    headers.set("Accept", "application/json");
    if (state.initData) {
      headers.set("X-Telegram-Init-Data", state.initData);
    }
    let body;
    if (options.body !== undefined) {
      headers.set("Content-Type", "application/json; charset=utf-8");
      body = JSON.stringify(options.body);
    }

    const res = await fetch(path, {
      method,
      headers,
      body,
      credentials: "same-origin",
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || (data && data.ok === false)) {
      const message =
        (data && (data.error_ar || data.message || data.error)) ||
        (res.status === 401
          ? "يرجى فتح بوابة ولي الأمر من داخل محادثة بوت حدائق في تيليجرام."
          : `تعذر إتمام الطلب حالياً (${toArabicDigits(res.status)}).`);
      const err = new Error(message);
      err.status = res.status;
      throw err;
    }
    return data || { ok: true };
  }

  /* -------------------- Normalization Helpers -------------------- */

  function normalizeChildRecord(raw) {
    if (!raw || typeof raw !== "object") return null;
    const rawPlaces = parseJsonSafe(raw.places ?? raw.places_json, {});
    const places = {
      watch: rawPlaces.watch !== false,
      stories: rawPlaces.stories !== false,
      games: rawPlaces.games !== false,
      seeds: rawPlaces.seeds !== false,
      channels: rawPlaces.channels !== false,
    };

    const rawTasks = parseJsonSafe(raw.tasks ?? raw.tasks_json, []);
    const tasks = Array.isArray(rawTasks)
      ? rawTasks
          .filter((t) => t && typeof t === "object" && t.id && t.title)
          .map((t) => ({
            id: String(t.id),
            title: String(t.title),
            icon: TASK_ICONS[t.icon] ? t.icon : "pray",
            days: Array.isArray(t.days) && t.days.length ? t.days : ALL_WEEKDAYS,
          }))
      : [];

    const rawRules = parseJsonSafe(raw.rules ?? raw.rules_json, {});
    const dayMin = Number(rawRules?.quota_min?.day ?? 90);
    const safeDay = Number.isFinite(dayMin) ? Math.min(180, Math.max(15, dayMin)) : 90;
    const weekMin = Number(rawRules?.quota_min?.week ?? safeDay * 6);
    const rules = {
      quota_min: {
        day: safeDay,
        week: Number.isFinite(weekMin) && weekMin >= safeDay ? weekMin : safeDay * 6,
      },
      windows:
        rawRules && typeof rawRules.windows === "object" && rawRules.windows !== null
          ? rawRules.windows
          : {},
      quiet_mode: Boolean(rawRules?.quiet_mode),
    };

    const confirmed = parseJsonSafe(raw.confirmed ?? raw.confirmed_json, {});
    const rawMessages = parseJsonSafe(raw.messages ?? raw.messages_json, []);
    const messages = Array.isArray(rawMessages) ? rawMessages : [];
    const todayWatchedSec = Number(raw.todayWatchedSec ?? raw.today_watched_sec ?? 0);

    return {
      id: String(raw.id),
      name: String(raw.name || "طفلي"),
      color: String(raw.color || "#FF7A9C"),
      places,
      tasks,
      rules,
      confirmed: confirmed && typeof confirmed === "object" ? confirmed : {},
      messages,
      todayWatchedSec: Number.isFinite(todayWatchedSec) && todayWatchedSec > 0 ? todayWatchedSec : 0,
    };
  }

  function buildPermissionMap(rawPerms) {
    const map = new Map();
    if (Array.isArray(rawPerms)) {
      for (const row of rawPerms) {
        if (!row || typeof row !== "object") continue;
        const src = String(row.itemSource || row.item_source || "STORE").toUpperCase();
        const id = String(row.itemId || row.item_id || "");
        if (!id) continue;
        const enabled = row.enabled === true || row.enabled === 1;
        map.set(`${src}:${id}`, enabled);
      }
    } else if (rawPerms && typeof rawPerms === "object") {
      for (const [k, v] of Object.entries(rawPerms)) {
        map.set(k, v === true || v === 1);
      }
    }
    return map;
  }

  function isItemEnabledForChild(source, itemId, itemObj) {
    const details = state.activeChildDetails;
    if (details && details.permMap instanceof Map) {
      const key = `${source}:${itemId}`;
      if (details.permMap.has(key)) {
        return details.permMap.get(key) === true;
      }
      if (details.permMap.has(itemId)) {
        return details.permMap.get(itemId) === true;
      }
    }
    if (itemObj && typeof itemObj.enabled === "boolean") {
      return itemObj.enabled;
    }
    if (source === "FAMILY") return true;
    return Boolean(itemObj && (itemObj.is_starter || itemObj.enabledByDefault));
  }

  /* -------------------- UI Feedback & Dialog Helpers -------------------- */

  function showToast(message, isError = false) {
    const host = document.getElementById("toastHost");
    if (!host) return;
    if (state.toastTimer) clearTimeout(state.toastTimer);
    host.innerHTML = `<div class="toast-bubble${isError ? " is-error" : ""}">${escapeHtml(message)}</div>`;
    state.toastTimer = setTimeout(() => {
      host.innerHTML = "";
    }, 3200);
  }

  function setStatusBanner(message, isError = false, showRetry = false) {
    const banner = document.getElementById("statusBanner");
    const textEl = document.getElementById("statusBannerText");
    const retryBtn = document.getElementById("btnRetryBootstrap");
    if (!banner || !textEl) return;
    if (!message) {
      banner.hidden = true;
      textEl.textContent = "";
      banner.classList.remove("is-error");
      if (retryBtn) retryBtn.hidden = true;
      return;
    }
    banner.hidden = false;
    banner.classList.toggle("is-error", Boolean(isError));
    textEl.textContent = message;
    if (retryBtn) retryBtn.hidden = !showRetry;
  }

  function openDialog(modal) {
    if (!modal) return;
    if (typeof modal.showModal === "function") {
      if (!modal.open) modal.showModal();
    } else {
      modal.setAttribute("open", "");
    }
    syncTelegramBackButton();
  }

  function closeDialog(modal) {
    if (!modal) return;
    if (typeof modal.close === "function" && modal.open) {
      modal.close();
    } else {
      modal.removeAttribute("open");
    }
    syncTelegramBackButton();
  }

  function openConfirmDialog(title, message, onConfirm) {
    const modal = document.getElementById("confirmModal");
    const titleEl = document.getElementById("confirmModalTitle");
    const msgEl = document.getElementById("confirmModalMessage");
    if (!modal || !titleEl || !msgEl) return;
    titleEl.textContent = title;
    msgEl.textContent = message;
    state.confirmCallback = onConfirm;
    openDialog(modal);
  }

  /* -------------------- Data Loading -------------------- */

  function normalizeDriveOAuth(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const foldersRaw = src.folders && typeof src.folders === "object" ? src.folders : {};
    return {
      configured: Boolean(src.configured),
      connected: Boolean(src.connected),
      googleEmail: src.googleEmail ? String(src.googleEmail).trim() : null,
      folders: {
        root: foldersRaw.root ? String(foldersRaw.root).trim() : null,
        videos: foldersRaw.videos ? String(foldersRaw.videos).trim() : null,
        stories: foldersRaw.stories ? String(foldersRaw.stories).trim() : null,
        games: foldersRaw.games ? String(foldersRaw.games).trim() : null,
      },
    };
  }

  function syncOwnerStudioVisibility() {
    const ownerSection = document.getElementById("platformOwnerSection");
    const isOwner = state.isPlatformOwner === true;
    if (ownerSection) {
      ownerSection.hidden = !isOwner;
    }
    if (isOwner && state.requestedOwnerStudio) {
      state.requestedOwnerStudio = false;
      openOwnerStudioModal();
    }
  }

  function openOwnerStudioModal() {
    if (!state.isPlatformOwner) return;
    const modal = document.getElementById("ownerStudioModal");
    if (!modal) return;
    openDialog(modal);
    if (!state.studioLoading) {
      loadOwnerStoreItems();
    }
  }

  async function loadBootstrap(preserveChildId = true, opts = {}) {
    state.bootstrapError = false;
    if (!opts.silent) {
      setStatusBanner("جاري التحميل...", false, false);
    }
    try {
      const data = await apiRequest("/api/parent/bootstrap");
      state.lastSyncAt = Date.now();
      state.bootstrapError = false;
      state.family = data.family || null;
      state.isPlatformOwner = data.isPlatformOwner === true;
      state.currentMember = data.currentMember || null;
      state.familyMembers = Array.isArray(data.familyMembers) ? data.familyMembers : [];
      state.activeInvites = Array.isArray(data.activeInvites) ? data.activeInvites : [];
      state.driveOAuth = normalizeDriveOAuth(data.driveOAuth);
      state.children = Array.isArray(data.children)
        ? data.children.map(normalizeChildRecord).filter(Boolean)
        : [];
      state.storeCatalog = Array.isArray(data.storeCatalog) ? data.storeCatalog : [];
      state.familyChannels = Array.isArray(data.familyChannels) ? data.familyChannels : [];
      state.familyItems = Array.isArray(data.familyItems) ? data.familyItems : [];
      if (typeof data.kidAppUrl === "string" && data.kidAppUrl.trim()) {
        state.kidAppUrl = data.kidAppUrl.trim();
      }
      if (typeof data.installUrl === "string" && data.installUrl.trim()) {
        state.installUrl = data.installUrl.trim();
      }

      setStatusBanner("", false, false);
      syncOwnerStudioVisibility();
      renderKidInstallInfo();

      if (state.children.length > 0) {
        let nextChildId = state.children[0].id;
        if (preserveChildId && state.activeChildId && state.children.some((c) => c.id === state.activeChildId)) {
          nextChildId = state.activeChildId;
        } else if (state.requestedChildId && state.children.some((c) => c.id === state.requestedChildId)) {
          nextChildId = state.requestedChildId;
          state.requestedChildId = null;
        }
        await selectActiveChild(nextChildId);
      } else {
        state.activeChildId = null;
        state.activeChildDetails = null;
        renderChildPills();
        renderAllPanels();
      }
    } catch (err) {
      state.bootstrapError = true;
      if (!opts.silent) {
        setStatusBanner(err.message || "تعذر الاتصال بالخادم.", true, true);
      }
      renderChildPills();
      renderKidInstallInfo();
      renderAllPanels();
    }
  }

  async function selectActiveChild(childId) {
    const prevDetails = state.activeChildDetails;
    const prevSameChild = prevDetails && prevDetails.child && prevDetails.child.id === childId;
    state.activeChildId = childId;
    renderChildPills();
    try {
      const detail = await apiRequest(`/api/parent/children/${encodeURIComponent(childId)}`);
      state.lastSyncAt = Date.now();
      const normalizedChild = normalizeChildRecord(detail.child) || getActiveChildSummary();
      if (normalizedChild) {
        const idx = state.children.findIndex((c) => c.id === normalizedChild.id);
        if (idx >= 0) state.children[idx] = normalizedChild;
      }
      state.activeChildDetails = {
        child: normalizedChild,
        devices: Array.isArray(detail.devices) ? detail.devices : [],
        todayTasks: Array.isArray(detail.todayTasks) ? detail.todayTasks : [],
        permMap: buildPermissionMap(detail.itemPermissions),
        recentEvents: Array.isArray(detail.recentEvents) ? detail.recentEvents : [],
      };
    } catch (err) {
      showToast(err.message || "تعذر جلب تفاصيل ملف الطفل.", true);
      const fallback = getActiveChildSummary();
      state.activeChildDetails = {
        child: fallback,
        devices: prevSameChild ? prevDetails.devices : [],
        todayTasks: prevSameChild ? prevDetails.todayTasks : [],
        permMap: prevSameChild && prevDetails.permMap instanceof Map ? prevDetails.permMap : new Map(),
        recentEvents: prevSameChild ? prevDetails.recentEvents : [],
      };
    }
    renderAllPanels();
  }

  function getActiveChildSummary() {
    if (!state.activeChildId) return null;
    return state.children.find((c) => c.id === state.activeChildId) || null;
  }

  function getActiveChild() {
    return (state.activeChildDetails && state.activeChildDetails.child) || getActiveChildSummary();
  }

  /* -------------------- Renderers -------------------- */

  function getQrCatalog() {
    const origin = window.location.origin;
    const cleanInstallUrl = safeUrl(state.installUrl, `${origin}/install`);
    const cleanApkUrl = `${origin}/download/hadaiq-kid.apk`;
    const cleanBotUrl = "https://t.me/hadaiq_home_bot";
    return {
      apk: {
        title: "تحميل تطبيق أندرويد مباشرة",
        sub: "امسح الرمز بكاميرا جهاز الطفل الأندرويد ليبدأ تحميل التطبيق فوراً",
        url: cleanApkUrl,
      },
      web: {
        title: "فتح الموقع المباشر لشاشة الطفل",
        sub: "امسح الرمز بكاميرا أي جهاز (آيفون أو أندرويد) لفتح الشاشة بدون واتساب",
        url: cleanInstallUrl,
      },
      bot: {
        title: "فتح بوت تليجرام «حدائق»",
        sub: "امسح الرمز لفتح بوت العائلة وتشغيله مباشرة في تليجرام",
        url: cleanBotUrl,
      },
    };
  }

  let qrHubWired = false;
  function wireQrHubActions() {
    if (qrHubWired) return;
    qrHubWired = true;
    const overlay = document.getElementById("qrZoomOverlay");
    const closeBtn = document.getElementById("btnCloseQrZoom");
    const closeOverlay = () => {
      if (overlay) overlay.hidden = true;
    };
    if (closeBtn) closeBtn.addEventListener("click", closeOverlay);
    if (overlay) {
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) closeOverlay();
      });
    }
    document.querySelectorAll("[data-qr-zoom]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-qr-zoom");
        const entry = getQrCatalog()[key];
        if (!entry || !overlay) return;
        const t = document.getElementById("qrZoomTitle");
        const s = document.getElementById("qrZoomSub");
        const c = document.getElementById("qrZoomCanvas");
        const u = document.getElementById("qrZoomUrl");
        if (t) t.textContent = entry.title;
        if (s) s.textContent = entry.sub;
        if (c) c.innerHTML = buildQrSvg(entry.url);
        if (u) u.textContent = entry.url;
        overlay.hidden = false;
      });
    });
    document.querySelectorAll("[data-qr-copy]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const key = btn.getAttribute("data-qr-copy");
        const entry = getQrCatalog()[key];
        if (!entry) return;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(entry.url);
          }
          const prev = btn.textContent;
          btn.textContent = "تم النسخ";
          setTimeout(() => { btn.textContent = prev; }, 1600);
        } catch (_) {}
      });
    });
  }

  function renderKidInstallInfo() {
    const catalog = getQrCatalog();
    const urlDisplay = document.getElementById("installUrlDisplay");
    if (urlDisplay) urlDisplay.textContent = catalog.web.url;
    const openLink = document.getElementById("btnOpenInstallUrl");
    if (openLink) openLink.setAttribute("href", catalog.web.url);

    const qrWeb = document.getElementById("kidQrContainer");
    if (qrWeb) qrWeb.innerHTML = buildQrSvg(catalog.web.url);
    const qrApk = document.getElementById("kidQrApkContainer");
    if (qrApk) qrApk.innerHTML = buildQrSvg(catalog.apk.url);
    const qrBot = document.getElementById("kidQrBotContainer");
    if (qrBot) qrBot.innerHTML = buildQrSvg(catalog.bot.url);

    wireQrHubActions();
  }

  function renderChildPills() {
    const container = document.getElementById("childPillsContainer");
    const editBtn = document.getElementById("btnEditChild");
    const addBtn = document.getElementById("btnOpenAddChild");
    if (editBtn) {
      editBtn.hidden = !canManageChild();
      editBtn.disabled = !state.children.length;
    }
    if (addBtn) {
      addBtn.hidden = !isFamilyOwner();
    }
    if (!container) return;

    if (!state.children.length) {
      container.innerHTML = state.bootstrapError
        ? `<span class="meta-line">تعذر التحميل</span>`
        : `<span class="meta-line">أضف طفلك الأول</span>`;
      return;
    }

    container.innerHTML = state.children
      .map((child) => {
        const active = child.id === state.activeChildId;
        const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(child.color) ? child.color : "#FF7A9C";
        return `<button type="button" class="child-pill${active ? " is-active" : ""}" data-child-id="${escapeHtml(child.id)}" aria-pressed="${active ? "true" : "false"}">
          <span class="child-pill-dot" style="--dot-color:${escapeHtml(safeColor)}"></span>
          <span>${escapeHtml(child.name)}</span>
        </button>`;
      })
      .join("");
  }

  function renderAllPanels() {
    const child = getActiveChild();
    renderTodayPanel(child);
    renderLibraryPanel(child);
    renderDevicesPanel(child);
    renderFamilyPanel();
  }

  function renderTodayPanel(child) {
    const nameEl = document.getElementById("activeChildNameHeading");
    const quotaEl = document.getElementById("todayQuotaSummary");
    const quotaBarEl = document.getElementById("todayQuotaBarFill");
    const progressEl = document.getElementById("todayTasksProgressText");
    const sproutImg = document.getElementById("childSproutImg");
    const quietBtn = document.getElementById("btnBannerQuietToggle");
    const checklistEl = document.getElementById("todayTasksChecklist");
    const pendingBadge = document.getElementById("pendingTasksBadge");
    const addTaskBtn = document.getElementById("btnOpenAddTask");
    const openMsgBtn = document.getElementById("btnOpenMessageModal");
    const msgPreviewEl = document.getElementById("latestEncouragementPreview");
    const eventsEl = document.getElementById("recentEventsList");
    const activityDisclosure = document.getElementById("recentActivityDisclosure");

    const allowChildManage = canManageChild();
    if (addTaskBtn) {
      addTaskBtn.hidden = !allowChildManage;
      addTaskBtn.disabled = !child || !allowChildManage;
    }
    if (openMsgBtn) openMsgBtn.disabled = !child || !allowChildManage;

    if (!child) {
      if (nameEl) nameEl.textContent = "اليوم";
      if (quotaEl) {
        quotaEl.textContent = state.bootstrapError
          ? "تعذر الاتصال بالخادم"
          : "أضف ملف طفلك من الأعلى للبدء";
      }
      if (quotaBarEl) {
        quotaBarEl.style.inlineSize = "0%";
        quotaBarEl.classList.remove("is-near", "is-over");
      }
      if (progressEl) progressEl.textContent = "";
      const ringFillEmpty = document.getElementById("todayProgressRingFill");
      const ringLabelEmpty = document.getElementById("todayProgressRingLabel");
      if (ringFillEmpty) ringFillEmpty.setAttribute("stroke-dashoffset", "144.51");
      if (ringLabelEmpty) ringLabelEmpty.textContent = "0/0";
      if (quietBtn) quietBtn.hidden = true;
      if (pendingBadge) pendingBadge.hidden = true;
      if (msgPreviewEl) msgPreviewEl.textContent = "أرسل كلمة دافئة تظهر أعلى شاشة طفلك";
      if (checklistEl) {
        checklistEl.innerHTML = state.bootstrapError
          ? `<div class="empty-row">يرجى المحاولة مرة أخرى من الشريط العلوي.</div>`
          : `<div class="empty-row">أضف طفلاً أولاً لعرض مهامه اليومية.</div>`;
      }
      if (eventsEl) {
        eventsEl.innerHTML = `<div class="empty-row">لا توجد أنشطة مسجلة بعد.</div>`;
      }
      if (activityDisclosure) activityDisclosure.open = false;
      return;
    }

    if (nameEl) nameEl.textContent = `يوم ${child.name}`;
    const watchedMin = Math.round((child.todayWatchedSec || 0) / 60);
    const quotaMin = child.rules.quota_min.day;
    const pct = Math.min(100, Math.max(0, Math.round((watchedMin / Math.max(1, quotaMin)) * 100)));
    if (quotaEl) {
      quotaEl.textContent = `المشاهدة اليوم: ${toArabicDigits(watchedMin)} من ${toArabicDigits(quotaMin)} دقيقة`;
    }
    if (quotaBarEl) {
      quotaBarEl.style.inlineSize = `${pct}%`;
      quotaBarEl.classList.toggle("is-near", pct >= 80 && pct < 100);
      quotaBarEl.classList.toggle("is-over", pct >= 100);
    }
    if (quietBtn) {
      const isQuiet = Boolean(child.rules?.quiet_mode);
      quietBtn.hidden = !isQuiet;
      quietBtn.textContent = "وضع الهدوء مفعّل · اضغط للإيقاف";
    }

    const rawToday = (state.activeChildDetails && state.activeChildDetails.todayTasks) || [];
    const todayById = new Map();
    for (const entry of rawToday) {
      if (typeof entry === "string") {
        todayById.set(entry, { done: true, confirmed: false });
      } else if (entry && typeof entry === "object" && (entry.id || entry.taskId)) {
        const tid = String(entry.id || entry.taskId);
        todayById.set(tid, {
          done: Boolean(entry.done ?? entry.completed ?? true),
          confirmed: Boolean(entry.confirmed ?? entry.isConfirmed ?? false),
        });
      }
    }

    const confirmedDates = Object.keys(child.confirmed || {}).sort();
    const latestConfirmedDate = confirmedDates[confirmedDates.length - 1];
    const latestConfirmedSet = new Set(
      latestConfirmedDate && Array.isArray(child.confirmed[latestConfirmedDate])
        ? child.confirmed[latestConfirmedDate]
        : [],
    );

    const tasks = child.tasks.length ? child.tasks : [];
    let confirmedCount = 0;
    let awaitingConfirmCount = 0;

    for (const t of tasks) {
      const st = todayById.get(t.id);
      const isConfirmed = Boolean((st && st.confirmed) || latestConfirmedSet.has(t.id));
      const isDone = Boolean((st && st.done) || isConfirmed);
      if (isConfirmed) confirmedCount++;
      else if (isDone) awaitingConfirmCount++;
    }

    if (pendingBadge) {
      if (awaitingConfirmCount > 0) {
        pendingBadge.hidden = false;
        pendingBadge.textContent = toArabicDigits(awaitingConfirmCount);
      } else {
        pendingBadge.hidden = true;
      }
    }

    const ringFill = document.getElementById("todayProgressRingFill");
    const ringLabel = document.getElementById("todayProgressRingLabel");
    const ringCircumference = 144.51;
    const taskRatio = tasks.length ? confirmedCount / tasks.length : 0;
    if (ringFill) {
      ringFill.setAttribute("stroke-dashoffset", String((ringCircumference * (1 - taskRatio)).toFixed(2)));
      ringFill.classList.toggle("is-amber", awaitingConfirmCount > 0 && confirmedCount === 0);
    }
    if (ringLabel) {
      ringLabel.textContent = `${toArabicDigits(confirmedCount)}/${toArabicDigits(tasks.length)}`;
    }
    if (progressEl) {
      progressEl.textContent = tasks.length
        ? `تأكد ${toArabicDigits(confirmedCount)} من ${toArabicDigits(tasks.length)} مهام${awaitingConfirmCount ? ` · ${toArabicDigits(awaitingConfirmCount)} بانتظار التأكيد` : ""}`
        : "لا توجد مهام يومية بعد";
    }

    if (checklistEl) {
      if (!tasks.length) {
        checklistEl.innerHTML = `<div class="empty-row">لم تُضف مهام بعد. اضغط «+ مهمة» لإضافة أول مهمة.</div>`;
      } else {
        checklistEl.innerHTML = tasks
          .map((task) => {
            const meta = TASK_ICONS[task.icon] || TASK_ICONS.pray;
            const st = todayById.get(task.id);
            const isConfirmed = Boolean((st && st.confirmed) || latestConfirmedSet.has(task.id));
            const isDone = Boolean((st && st.done) || isConfirmed);

            let statusText = "اليوم";
            let statusClass = "";
            let btnClass = "is-quiet";
            let btnLabel = "تأكيد";
            if (isConfirmed) {
              statusText = "مؤكدة";
              statusClass = "is-sage";
              btnClass = "is-confirmed";
              btnLabel = "مؤكدة";
            } else if (isDone) {
              statusText = "بانتظار التأكيد";
              statusClass = "is-amber";
              btnClass = "is-awaiting";
              btnLabel = "تأكيد";
            }

            return `<div class="inset-row task-row">
              <button type="button" class="row-main-tap" data-action="edit-task" data-task-id="${escapeHtml(task.id)}">
                <span class="row-task-svg ${meta.tone || "tone-teal"}${isConfirmed ? " is-done" : ""}" aria-hidden="true">${phIcon(meta.icon, 22)}</span>
                <span class="row-copy">
                  <span class="row-title">${escapeHtml(task.title)}</span>
                  <span class="row-meta ${statusClass}">${escapeHtml(statusText)}</span>
                </span>
              </button>
              <button
                type="button"
                class="task-confirm-btn ${btnClass}"
                data-action="confirm-task"
                data-task-id="${escapeHtml(task.id)}"
                data-next-on="${isConfirmed ? "false" : "true"}"
              >
                ${btnLabel}
              </button>
            </div>`;
          })
          .join("");
      }
    }

    const msgs = Array.isArray(child.messages) ? child.messages : [];
    const latestMsg = msgs.length ? msgs[msgs.length - 1] : null;
    if (msgPreviewEl) {
      msgPreviewEl.textContent = latestMsg?.text
        ? `آخر رسالة: «${latestMsg.text}»`
        : "أرسل كلمة دافئة تظهر أعلى شاشة طفلك";
    }

    if (eventsEl) {
      const events = (state.activeChildDetails && state.activeChildDetails.recentEvents) || [];
      if (activityDisclosure) {
        activityDisclosure.open = events.length > 0;
      }
      if (!events.length) {
        eventsEl.innerHTML = `<div class="empty-row">لا توجد أنشطة مسجلة بعد.</div>`;
      } else {
        const taskTitleById = new Map(tasks.map((t) => [t.id, t.title]));
        eventsEl.innerHTML = events
          .slice(0, 10)
          .map((ev) => {
            const typeKey = String(ev.event_type || ev.eventType || "");
            const actionLabel = EVENT_LABELS_AR[typeKey] || "نشاط في الحديقة";
            const rawTarget = String(ev.target_title || ev.targetTitle || ev.target_id || ev.targetId || "");
            const resolvedTarget = taskTitleById.get(rawTarget) || rawTarget;
            const durSec = Number(ev.duration_sec ?? ev.durationSec ?? 0);
            const durText = durSec >= 60 ? ` · ${toArabicDigits(Math.round(durSec / 60))} د` : "";
            const timeText = formatArabicDateTime(ev.occurred_at || ev.occurredAt || ev.created_at);

            return `<div class="inset-row">
              <div class="row-copy">
                <span class="row-title">${escapeHtml(actionLabel)}${resolvedTarget ? `: ${escapeHtml(resolvedTarget)}` : ""}</span>
                <span class="row-meta">${escapeHtml(timeText)}${escapeHtml(durText)}</span>
              </div>
            </div>`;
          })
          .join("");
      }
    }
  }

  function renderControlsPanel(child) {
    const allowManage = canManageChild();
    const noticeEl = document.getElementById("controlsPermissionNotice");
    if (noticeEl) noticeEl.hidden = allowManage;

    const quietSw = document.getElementById("sw-quiet-mode");
    if (quietSw) {
      quietSw.disabled = !child || !allowManage;
      quietSw.checked = Boolean(child && child.rules && child.rules.quiet_mode);
    }

    const placeKeys = ["watch", "stories", "games", "seeds"];
    for (const key of placeKeys) {
      const input = document.getElementById(`sw-place-${key}`);
      if (!input) continue;
      input.disabled = !child || !allowManage;
      input.checked = child ? child.places[key] !== false : true;
    }

    const dayMin = state.quotaPendingDay ?? (child ? child.rules.quota_min.day : 90);
    updateQuotaUI(dayMin, child);
  }

  function updateQuotaUI(dayMin, child = getActiveChild()) {
    const allowManage = canManageChild();
    const quotaVal = document.getElementById("quotaMinutesValue");
    const decBtn = document.getElementById("btnQuotaDec");
    const incBtn = document.getElementById("btnQuotaInc");
    if (quotaVal) quotaVal.textContent = `${toArabicDigits(dayMin)} دقيقة`;
    if (decBtn) decBtn.disabled = !child || !allowManage || dayMin <= 15;
    if (incBtn) incBtn.disabled = !child || !allowManage || dayMin >= 180;

    for (const btn of document.querySelectorAll("#quotaPresetsRow .seg-preset-btn")) {
      const val = Number(btn.getAttribute("data-minutes"));
      btn.classList.toggle("is-active", val === Number(dayMin));
      btn.disabled = !child || !allowManage;
    }
  }

  function hydratePhosphorIcons() {
    for (const el of document.querySelectorAll("[data-ph]")) {
      const iconName = el.getAttribute("data-ph");
      if (!iconName) continue;
      const svg = phIcon(iconName, 18);
      if (svg) el.innerHTML = svg;
    }
  }

  function renderLibraryPanel(child) {
    const storeView = document.getElementById("libraryStoreView");
    const familyView = document.getElementById("libraryFamilyView");
    const noticeEl = document.getElementById("libraryPermissionNotice");
    const isStore = state.libraryView !== "family";

    if (noticeEl) noticeEl.hidden = canManageContent();
    if (storeView) storeView.hidden = !isStore;
    if (familyView) familyView.hidden = isStore;

    for (const btn of document.querySelectorAll("#librarySubSwitch [data-lib-view]")) {
      const active = btn.getAttribute("data-lib-view") === (isStore ? "store" : "family");
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    }

    renderStoreCatalog(child);
    renderSharePreview(child);
    renderFamilyLibrary(child);
  }

  function setStoreFilterGate(filterKey, focusTab = false) {
    const validKeys = new Set(["VIDEO", "STORY", "GAME", "TASK_PACK"]);
    const targetKey = validKeys.has(filterKey) ? filterKey : "VIDEO";
    state.storeFilter = targetKey;

    const btns = Array.from(document.querySelectorAll("#storeFilterRow .filter-btn[data-filter]"));
    for (const btn of btns) {
      const active = btn.getAttribute("data-filter") === targetKey;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
      btn.setAttribute("tabindex", active ? "0" : "-1");
      if (active) {
        if (focusTab) btn.focus();
        if (typeof btn.scrollIntoView === "function") {
          btn.scrollIntoView({ block: "nearest", inline: "nearest" });
        }
      }
    }
    renderStoreCatalog(getActiveChild());
  }

  function renderStoreCatalog(child) {
    const grid = document.getElementById("storeCatalogGrid");
    if (!grid) return;

    const filtered = state.storeCatalog.filter((item) => {
      const kind = String(item.item_kind || item.itemKind || "").toUpperCase();
      if (state.storeFilter === "VIDEO") {
        return kind === "VIDEO_CHANNEL" || kind === "VIDEO";
      }
      if (state.storeFilter === "STORY" || state.storeFilter === "GAME" || state.storeFilter === "TASK_PACK") {
        return kind === state.storeFilter;
      }
      return true;
    });

    if (!filtered.length) {
      grid.innerHTML = `<div class="exec-card"><div class="empty-row">لا توجد عناصر مطابقة لهذا القسم حالياً.</div></div>`;
      return;
    }

    grid.innerHTML = filtered
      .map((item) => {
        const itemId = String(item.id);
        const kind = String(item.item_kind || item.itemKind || "");
        const enabled = isItemEnabledForChild("STORE", itemId, item);
        const cover = safeUrl(item.cover_url || item.coverUrl, "/assets/art/garden.jpg");
        const kindLabel = KIND_LABELS_AR[kind] || "مادة";
        const category = String(item.category || "عام");
        const ageRange = String(item.age_range || item.ageRange || "").trim();
        const subtitle = String(item.subtitle || item.description || "").trim();
        const payload = parseJsonSafe(item.payload ?? item.payload_json, {});
        const sharedBy = String(item.sharedBy || item.shared_by || payload?.sharedBy || "").trim();
        const isNonOfficial = item.isOfficial === false || item.is_official === 0 || Boolean(sharedBy);

        const taskCountPill =
          kind === "TASK_PACK" && Array.isArray(payload?.tasks)
            ? `<span class="store-meta-pill">${toArabicDigits(payload.tasks.length)} مهام</span>`
            : "";
        const agePill = ageRange ? `<span class="store-meta-pill">${escapeHtml(ageRange)}</span>` : "";
        const attributionBadge = sharedBy
          ? `<span class="attribution-badge">مشاركة عائلية من: ${escapeHtml(sharedBy)} · ليست من المتجر الرسمي</span>`
          : isNonOfficial
          ? `<span class="attribution-badge">مشاركة عائلية · ليست من المتجر الرسمي</span>`
          : "";

        const allowContent = canManageContent();
        const toggleLabel = child
          ? enabled
            ? `إيقاف لـ ${child.name}`
            : `إتاحة لـ ${child.name}`
          : "إتاحة للطفل";

        return `<article class="store-card">
          <button
            type="button"
            class="store-card-top"
            data-action="preview-item"
            data-source="STORE"
            data-item-id="${escapeHtml(itemId)}"
          >
            <span class="media-thumb-wrap">
              <img src="${escapeHtml(cover)}" alt="" class="media-thumb-img" width="72" height="72" loading="lazy" />
            </span>
            <span class="store-card-copy">
              <span class="row-title-clamp">${escapeHtml(item.title)}</span>
              ${subtitle ? `<span class="store-card-subtitle">${escapeHtml(subtitle)}</span>` : ""}
              <span class="store-badges-row">
                <span class="store-meta-pill">${escapeHtml(category)} · ${escapeHtml(kindLabel)}</span>
                ${taskCountPill}
                ${agePill}
              </span>
              ${attributionBadge}
            </span>
          </button>
          <div class="store-card-actions">
            <button
              type="button"
              role="switch"
              aria-checked="${enabled ? "true" : "false"}"
              aria-label="${child ? `${enabled ? "إيقاف" : "إتاحة"} ${escapeHtml(item.title)} لـ ${escapeHtml(child.name)}` : `إتاحة ${escapeHtml(item.title)}`}"
              class="store-toggle-btn${enabled ? " is-enabled" : ""}"
              data-action="store-toggle-child"
              data-item-id="${escapeHtml(itemId)}"
              data-next-enabled="${enabled ? "false" : "true"}"
              ${!child || !allowContent ? "disabled" : ""}
            >
              <span class="store-btn-icon" aria-hidden="true">${phIcon(enabled ? "check-circle" : "sparkle", 17)}</span>
              <span>${escapeHtml(toggleLabel)}</span>
            </button>
            <button
              type="button"
              class="store-install-all-btn"
              data-action="store-install-all"
              data-item-id="${escapeHtml(itemId)}"
              ${!state.children.length || !allowContent ? "disabled" : ""}
            >
              <span class="store-btn-icon" aria-hidden="true">${phIcon("download-simple", 17)}</span>
              <span>إتاحة لكل الأطفال</span>
            </button>
          </div>
        </article>`;
      })
      .join("");
  }

  function renderSharePreview(child) {
    const box = document.getElementById("sharePreviewResult");
    if (!box) return;
    const pack = state.sharePreviewPack;
    if (!pack) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }

    const creatorName = String(pack.creatorName || pack.sharedBy || "عائلة مشاركة").trim();
    const kindLabel = KIND_LABELS_AR[pack.packKind] || "مجموعة";
    const category = String(pack.category || "عام");
    const payload = parseJsonSafe(pack.payload, {});
    const tasksList = Array.isArray(payload?.tasks) ? payload.tasks : [];
    const videosList = Array.isArray(payload?.videos) ? payload.videos : [];

    let itemsHtml = "";
    if (tasksList.length > 0) {
      const sample = tasksList.slice(0, 5);
      itemsHtml = `<ul class="share-preview-list">${sample
        .map((t) => `<li>${escapeHtml(t?.title || "مهمة")}</li>`)
        .join("")}${
        tasksList.length > 5
          ? `<li>و${toArabicDigits(tasksList.length - 5)} مهام إضافية</li>`
          : ""
      }</ul>`;
    } else if (videosList.length > 0) {
      const sample = videosList.slice(0, 5);
      itemsHtml = `<ul class="share-preview-list">${sample
        .map((v) => `<li>${escapeHtml(v?.title || "مقطع")}</li>`)
        .join("")}${
        videosList.length > 5
          ? `<li>و${toArabicDigits(videosList.length - 5)} مقاطع إضافية</li>`
          : ""
      }</ul>`;
    }

    const allowContent = canManageContent();
    box.hidden = false;
    box.innerHTML = `
      <div class="attribution-badge is-block">مشاركة عائلية من: ${escapeHtml(creatorName)} — ليست من المتجر الرسمي</div>
      <div>
        <div class="share-preview-title">${escapeHtml(pack.title || "مجموعة عائلية")}</div>
        <div class="meta-line">${escapeHtml(kindLabel)} · ${escapeHtml(category)}</div>
      </div>
      ${itemsHtml}
      <div class="share-preview-actions">
        <button
          type="button"
          class="store-toggle-btn"
          data-action="import-share-child"
          ${!child || !allowContent ? "disabled" : ""}
        >
          <span class="store-btn-icon" aria-hidden="true">${phIcon("download-simple", 17)}</span>
          <span>${child ? `إتاحة لـ ${escapeHtml(child.name)}` : "إتاحة للطفل"}</span>
        </button>
        <button
          type="button"
          class="store-install-all-btn"
          data-action="import-share-all"
          ${!state.children.length || !allowContent ? "disabled" : ""}
        >
          <span class="store-btn-icon" aria-hidden="true">${phIcon("download-simple", 17)}</span>
          <span>إتاحة لكل الأطفال</span>
        </button>
      </div>
    `;
  }

  function renderLibraryDriveShortcut() {
    const el = document.getElementById("libraryDriveShortcut");
    if (!el) return;
    const oauth = state.driveOAuth || {};
    const allowContent = canManageContent();

    if (oauth.connected) {
      el.innerHTML = `
        <div class="drive-head-row">
          <span class="row-leading-icon" aria-hidden="true">${FOLDER_SVG}</span>
          <div class="row-copy">
            <span class="row-title">جوجل درايف متصل</span>
            <span class="row-meta">${oauth.googleEmail ? escapeHtml(oauth.googleEmail) : "الملفات المرسلة لبوت تليجرام تُحفظ تلقائياً"}</span>
          </div>
          <span class="drive-status-pill is-connected">متصل</span>
        </div>
        <div class="drive-shortcut-actions">
          ${allowContent ? `<button type="button" class="btn-secondary-sm" data-action="drive-sync-auto">مزامنة الآن</button>` : ""}
          <button type="button" class="btn-secondary-sm" data-action="goto-family-drive">إعدادات جوجل درايف</button>
        </div>
      `;
    } else {
      el.innerHTML = `
        <div class="drive-head-row">
          <span class="row-leading-icon" aria-hidden="true">${FOLDER_SVG}</span>
          <div class="row-copy">
            <span class="row-title">جوجل درايف</span>
            <span class="row-meta">اربط جوجل درايف لتُحفظ المقاطع والكتب المرسلة للبوت تلقائياً لأطفالك.</span>
          </div>
        </div>
        <div class="drive-shortcut-actions">
          <button type="button" class="btn-primary-full" data-action="goto-family-drive">اربط جوجل درايف</button>
        </div>
      `;
    }
  }

  function renderDriveConnectCard() {
    const card = document.getElementById("driveConnectCard");
    if (!card) return;

    const oauth = state.driveOAuth || {
      configured: false,
      connected: false,
      googleEmail: null,
      folders: { root: null, videos: null, stories: null, games: null },
    };
    const fam = state.family || {};
    const owner = isFamilyOwner();
    const allowContent = canManageContent();

    const advancedHtml = allowContent
      ? `<details class="sheet-guide-disclosure">
          <summary class="sheet-guide-summary">
            <span>خيارات متقدمة</span>
            <svg class="disclosure-chevron" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </summary>
          <div class="drive-actions-row studio-advanced-inner">
            <p class="meta-line">لإضافة رابط مجلد أو ملف واحد من جوجل درايف يدوياً.</p>
            <button type="button" class="btn-secondary-sm" data-action="open-drive-manual">
              إضافة رابط مجلد أو ملف يدوياً
            </button>
          </div>
        </details>`
      : "";

    if (oauth.connected) {
      const folderLinks = [
        { label: "مقاطع الفيديو", id: oauth.folders?.videos || fam.drive_videos_folder_id },
        { label: "الكتب والقصص", id: oauth.folders?.stories || fam.drive_stories_folder_id },
        { label: "الألعاب", id: oauth.folders?.games || fam.drive_games_folder_id },
      ].filter((f) => Boolean(f.id));

      const foldersHtml = folderLinks.length
        ? `<div class="drive-folders-grid">${folderLinks
            .map(
              (f) => `<a
                class="drive-folder-link"
                href="${escapeHtml(`https://drive.google.com/drive/folders/${encodeURIComponent(String(f.id))}`)}"
                target="_blank"
                rel="noopener"
              >${escapeHtml(f.label)}</a>`,
            )
            .join("")}</div>`
        : "";

      card.innerHTML = `
        <div class="drive-head-row">
          <span class="row-leading-icon" aria-hidden="true">${FOLDER_SVG}</span>
          <div class="row-copy">
            <span class="row-title">جوجل درايف</span>
            ${oauth.googleEmail ? `<p class="drive-email-line">${escapeHtml(oauth.googleEmail)}</p>` : `<span class="row-meta">حسابك مرتبط وجاهز للمزامنة</span>`}
          </div>
          <span class="drive-status-pill is-connected">متصل</span>
        </div>
        <p class="meta-line">أي مقطع أو كتاب ترسله لبوت تليجرام يُحفظ تلقائياً في مجلد حدائق ويظهر لأطفالك.</p>
        ${foldersHtml}
        <div class="drive-actions-row">
          ${allowContent ? `<button type="button" class="btn-primary-full" data-action="drive-sync-auto" id="btnDriveSyncAuto">مزامنة المكتبة الآن</button>` : ""}
          ${owner ? `<button type="button" class="btn-danger-ghost-sm" data-action="drive-oauth-disconnect">فصل حساب جوجل درايف</button>` : ""}
        </div>
        ${advancedHtml}
      `;
      return;
    }

    const whyBoxHtml = state.showWhyDrive
      ? `<div class="why-drive-box">نستخدم جوجل درايف لحفظ المقاطع والكتب الخاصة بعائلتك في مساحتك الشخصية حتى تعمل بسرعة وبأمان على أجهزة أطفالك. لا نطلع على أي ملفات أخرى في حسابك.</div>`
      : "";

    if (oauth.configured) {
      card.innerHTML = `
        <div class="drive-head-row">
          <span class="row-leading-icon" aria-hidden="true">${FOLDER_SVG}</span>
          <div class="row-copy">
            <span class="row-title">جوجل درايف</span>
            <span class="row-meta">مساحة خاصة لمقاطع وكتب عائلتك</span>
          </div>
          <span class="drive-status-pill is-idle">غير متصل</span>
        </div>
        ${owner ? `<button type="button" class="btn-primary-full" data-action="drive-oauth-start" id="btnDriveOAuthStart">اربط جوجل درايف</button>` : `<div class="calm-notice-box">ربط حساب جوجل درايف مخصص لمدير العائلة فقط.</div>`}
        <div class="drive-actions-secondary">
          <button type="button" class="btn-secondary-sm" data-action="toggle-why-drive">لماذا نطلبه؟</button>
          ${owner ? `<button type="button" class="btn-secondary-sm" data-action="drive-oauth-refresh" id="btnDriveOAuthRefresh">تحديث الحالة</button>` : ""}
        </div>
        ${whyBoxHtml}
        ${advancedHtml}
      `;
      return;
    }

    card.innerHTML = `
      <div class="drive-head-row">
        <span class="row-leading-icon" aria-hidden="true">${FOLDER_SVG}</span>
        <div class="row-copy">
          <span class="row-title">جوجل درايف</span>
          <span class="row-meta">الربط التلقائي غير مفعّل على الخادم حالياً</span>
        </div>
      </div>
      <div class="drive-actions-secondary">
        <button type="button" class="btn-secondary-sm" data-action="toggle-why-drive">لماذا نطلبه؟</button>
        ${fam.drive_root_folder_id && allowContent ? `<button type="button" class="btn-primary-full" data-action="drive-sync-auto" id="btnDriveSyncAuto">مزامنة المجلد المرتبط</button>` : ""}
      </div>
      ${whyBoxHtml}
      ${advancedHtml}
    `;
  }

  function renderFamilyLibrary(child) {
    renderLibraryDriveShortcut();

    const chFilterRow = document.getElementById("familyChannelFilterRow");
    if (chFilterRow) {
      if (state.familyChannels.length > 0) {
        chFilterRow.hidden = false;
        const activeIds = new Set(state.familyChannels.map((c) => String(c.id)));
        if (state.familyChannelFilter !== "ALL" && !activeIds.has(state.familyChannelFilter)) {
          state.familyChannelFilter = "ALL";
        }
        chFilterRow.innerHTML = [
          `<button type="button" class="channel-filter-pill${state.familyChannelFilter === "ALL" ? " is-active" : ""}" data-channel-id="ALL">الكل</button>`,
          ...state.familyChannels.map((ch) => {
            const cid = String(ch.id);
            const active = state.familyChannelFilter === cid;
            return `<button type="button" class="channel-filter-pill${active ? " is-active" : ""}" data-channel-id="${escapeHtml(cid)}">${escapeHtml(ch.title || "قناة")}</button>`;
          }),
        ].join("");
      } else {
        chFilterRow.hidden = true;
        chFilterRow.innerHTML = "";
        state.familyChannelFilter = "ALL";
      }
    }

    const allItems = state.familyItems.filter((it) => it && it.item_kind !== "CHANNEL_LOGO");
    const items =
      state.familyChannelFilter === "ALL"
        ? allItems
        : allItems.filter((it) => String(it.channel_id || "") === state.familyChannelFilter);

    const countBadge = document.getElementById("familyItemsCountBadge");
    if (countBadge) {
      countBadge.textContent = `${toArabicDigits(items.length)} مواد`;
    }

    const listEl = document.getElementById("familyLibraryList");
    if (!listEl) return;

    if (!items.length) {
      listEl.innerHTML = `<div class="empty-row">مكتبة العائلة فارغة حالياً.</div>`;
      return;
    }

    const channelMap = new Map(
      state.familyChannels.map((ch) => [String(ch.id), String(ch.title || "")]),
    );

    const allowContent = canManageContent();
    listEl.innerHTML = items
      .map((item) => {
        const itemId = String(item.id);
        const enabled = isItemEnabledForChild("FAMILY", itemId, item);
        const kindLabel = KIND_LABELS_AR[item.item_kind] || "ملف";
        const chTitle = item.channel_id ? channelMap.get(String(item.channel_id)) : "";
        const payload = parseJsonSafe(item.payload ?? item.payload_json, {});
        const sharedBy = String(item.sharedBy || item.shared_by || payload?.sharedBy || "").trim();
        const sourceLabel = sharedBy
          ? "مشاركة عائلية"
          : item.source_mode === "GOOGLE_DRIVE"
          ? "جوجل درايف"
          : item.source_mode === "TELEGRAM_FILE"
          ? "تليجرام"
          : "محتوى العائلة";
        const metaParts = [kindLabel, item.category || "عام", chTitle, sourceLabel].filter(Boolean);
        const badgeHtml = sharedBy
          ? `<span class="attribution-badge">مشاركة عائلية من: ${escapeHtml(sharedBy)}</span>`
          : "";

        return `<div class="inset-row media-row">
          <button
            type="button"
            class="media-row-tap"
            data-action="preview-item"
            data-source="FAMILY"
            data-item-id="${escapeHtml(itemId)}"
          >
            <span class="row-copy">
              <span class="row-title-clamp">${escapeHtml(item.title)}</span>
              <span class="row-meta">${escapeHtml(metaParts.join(" · "))}</span>
              ${badgeHtml}
            </span>
          </button>
          <input
            type="checkbox"
            role="switch"
            class="toggle-switch"
            aria-label="${child ? `${enabled ? "إيقاف" : "إتاحة"} ${escapeHtml(item.title)} لـ ${escapeHtml(child.name)}` : `إتاحة ${escapeHtml(item.title)}`}"
            data-action="toggle-perm"
            data-source="FAMILY"
            data-item-id="${escapeHtml(itemId)}"
            ${enabled ? "checked" : ""}
            ${!child || !allowContent ? "disabled" : ""}
          />
        </div>`;
      })
      .join("");
  }

  function renderDevicesPanel(child) {
    renderControlsPanel(child);

    const owner = isFamilyOwner();
    const pairCard = document.getElementById("pairingOwnerCard");
    const pairNotice = document.getElementById("pairingNonOwnerNotice");
    if (pairCard) pairCard.hidden = !owner;
    if (pairNotice) pairNotice.hidden = owner;

    const pairTargetEl = document.getElementById("pairTargetChildName");
    const pairSubmitBtn = document.getElementById("btnSubmitPair");

    if (pairTargetEl) pairTargetEl.textContent = child ? child.name : "طفلك";
    if (pairSubmitBtn) pairSubmitBtn.disabled = !child || !owner;

    const rawDevices = (state.activeChildDetails && state.activeChildDetails.devices) || [];
    const activeDevices = rawDevices.filter(
      (d) => d && d.is_active !== 0 && d.isActive !== false,
    );

    const countBadge = document.getElementById("devicesCountBadge");
    if (countBadge) {
      countBadge.textContent = `${toArabicDigits(activeDevices.length)} أجهزة`;
    }

    const listEl = document.getElementById("linkedDevicesList");
    if (!listEl) return;

    if (!activeDevices.length) {
      listEl.innerHTML = `<div class="empty-row">لا يوجد جهاز مرتبط بملف ${escapeHtml(child ? child.name : "الطفل")} حالياً.</div>`;
      return;
    }

    listEl.innerHTML = activeDevices
      .map((dev) => {
        const deviceId = String(dev.device_id || dev.deviceId || "");
        const label = String(dev.device_label || dev.deviceLabel || "جهاز الطفل اللوحي");
        const lastSeen = formatArabicDateTime(dev.last_seen_at || dev.lastSeenAt || dev.linked_at);
        return `<div class="inset-row">
          <span class="row-leading-icon" aria-hidden="true">${DEVICE_SVG}</span>
          <div class="row-copy">
            <span class="row-title">${escapeHtml(label)}</span>
            <span class="row-meta">آخر اتصال: ${escapeHtml(lastSeen)}</span>
          </div>
          ${
            owner
              ? `<button
                  type="button"
                  class="btn-danger-ghost-sm"
                  data-action="unlink-device"
                  data-device-id="${escapeHtml(deviceId)}"
                >
                  إلغاء الربط
                </button>`
              : ""
          }
        </div>`;
      })
      .join("");
  }

  function permBadgeClass(level) {
    const key = String(level || "").toUpperCase();
    if (key === "OWNER") return "is-owner";
    if (key === "FULL") return "is-full";
    if (key === "CONTENT") return "is-content";
    return "";
  }

  function renderFamilyPanel() {
    const me = state.currentMember;
    const owner = isFamilyOwner();

    // 1. My Profile
    const nameInput = document.getElementById("myProfileNameInput");
    const relSelect = document.getElementById("myProfileRelationSelect");
    const permBadge = document.getElementById("myProfilePermBadge");
    if (me) {
      if (nameInput && document.activeElement !== nameInput) {
        nameInput.value = String(me.displayName || "");
      }
      if (relSelect && document.activeElement !== relSelect) {
        const rel = String(me.relationLabel || "أب").trim();
        const hasOpt = Array.from(relSelect.options).some((o) => o.value === rel);
        if (!hasOpt && rel) {
          const opt = document.createElement("option");
          opt.value = rel;
          opt.textContent = rel;
          relSelect.appendChild(opt);
        }
        relSelect.value = rel || "أب";
      }
      if (permBadge) {
        const level = String(me.permissionLevel || "MONITOR").toUpperCase();
        permBadge.textContent = PERMISSION_LABELS_AR[level] || "فرد من الأسرة";
        permBadge.className = `member-perm-badge ${permBadgeClass(level)}`;
      }
    }

    // 2. Family Members List
    const listEl = document.getElementById("familyMembersList");
    const nonOwnerNotice = document.getElementById("nonOwnerMembersNotice");
    const inviteCard = document.getElementById("inviteMemberCard");
    if (nonOwnerNotice) nonOwnerNotice.hidden = owner;
    if (inviteCard) inviteCard.hidden = !owner;

    if (listEl) {
      if (!state.familyMembers.length) {
        listEl.innerHTML = `<div class="empty-row">جاري تحميل أفراد الأسرة...</div>`;
      } else {
        listEl.innerHTML = state.familyMembers
          .map((member) => {
            const uid = String(member.telegramUserId || "");
            const level = String(member.permissionLevel || "MONITOR").toUpperCase();
            const isMemberOwner = level === "OWNER";
            const isSelf = me && String(me.telegramUserId || "") === uid;
            const permLabel = PERMISSION_LABELS_AR[level] || "المتابعة والتشجيع";
            const lastActive = member.lastActiveAt
              ? `آخر نشاط: ${formatArabicDateTime(member.lastActiveAt)}`
              : "لم يدخل بعد";
            const relation = String(member.relationLabel || "فرد من الأسرة");
            const displayName = String(member.displayName || "ولي الأمر");

            const ownerControlsHtml =
              owner && !isMemberOwner
                ? `<div class="member-controls-row">
                    <select
                      class="select-input member-perm-select"
                      aria-label="تغيير صلاحية ${escapeHtml(displayName)}"
                      data-action="change-member-perm"
                      data-member-id="${escapeHtml(uid)}"
                    >
                      <option value="FULL"${level === "FULL" ? " selected" : ""}>إدارة كاملة</option>
                      <option value="CONTENT"${level === "CONTENT" ? " selected" : ""}>المحتوى فقط</option>
                      <option value="MONITOR"${level === "MONITOR" ? " selected" : ""}>المتابعة والتشجيع</option>
                    </select>
                    <button
                      type="button"
                      class="btn-danger-ghost-sm"
                      data-action="remove-member"
                      data-member-id="${escapeHtml(uid)}"
                      data-member-name="${escapeHtml(displayName)}"
                    >
                      إزالة الوصول
                    </button>
                  </div>`
                : "";

            return `<div class="inset-row member-row">
              <div class="member-row-head">
                <div class="row-copy">
                  <span class="row-title">${escapeHtml(displayName)}${isSelf ? " (أنت)" : ""}</span>
                  <span class="row-meta">${escapeHtml(relation)} · ${escapeHtml(lastActive)}</span>
                </div>
                <span class="member-perm-badge ${permBadgeClass(level)}">${escapeHtml(permLabel)}</span>
              </div>
              ${ownerControlsHtml}
            </div>`;
          })
          .join("");
      }
    }

    // 3. Latest Created Invite & Active Invites (OWNER only)
    renderLatestInviteBox();
    renderActiveInvitesList();

    // 4. Google Drive Connect Card
    renderDriveConnectCard();

    // 5. Help Hints Switch & Platform Owner Section
    const helpSw = document.getElementById("sw-help-hints");
    if (helpSw) helpSw.checked = state.showHelpHints;
    syncOwnerStudioVisibility();
  }

  function renderLatestInviteBox() {
    const box = document.getElementById("latestInviteBox");
    if (!box) return;
    const inv = state.latestCreatedInvite;
    if (!inv || !inv.inviteUrl || !isFamilyOwner()) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    const permLabel = PERMISSION_LABELS_AR[String(inv.permissionLevel || "").toUpperCase()] || "";
    const inviteUrl = safeUrl(inv.inviteUrl, "");
    box.hidden = false;
    box.innerHTML = `
      <div class="row-copy">
        <span class="row-title">رابط الدعوة جاهز للمشاركة</span>
        <span class="row-meta">${escapeHtml(inv.relationLabel || "فرد من الأسرة")} · ${escapeHtml(permLabel)}</span>
      </div>
      <div class="invite-actions-row">
        <button type="button" class="btn-primary-full" data-action="copy-invite-url" data-url="${escapeHtml(inviteUrl)}">نسخ رابط الدعوة</button>
        <button type="button" class="btn-secondary-sm" data-action="share-invite-tg" data-url="${escapeHtml(inviteUrl)}" data-relation="${escapeHtml(inv.relationLabel || "")}">إرسال عبر تليجرام</button>
      </div>
    `;
  }

  function renderActiveInvitesList() {
    const section = document.getElementById("activeInvitesSection");
    const listEl = document.getElementById("activeInvitesList");
    const badgeEl = document.getElementById("activeInvitesCountBadge");
    if (!section || !listEl) return;

    if (!isFamilyOwner() || !state.activeInvites.length) {
      section.hidden = true;
      listEl.innerHTML = "";
      if (badgeEl) badgeEl.textContent = "";
      return;
    }

    section.hidden = false;
    if (badgeEl) badgeEl.textContent = `${toArabicDigits(state.activeInvites.length)} روابط`;

    listEl.innerHTML = state.activeInvites
      .map((inv) => {
        const permLabel = PERMISSION_LABELS_AR[String(inv.permissionLevel || "").toUpperCase()] || "";
        const inviteUrl = safeUrl(inv.inviteUrl, "");
        const expText = inv.expiresAt ? formatArabicDateTime(inv.expiresAt) : "";
        return `<div class="my-share-row">
          <div class="row-copy">
            <span class="row-title">${escapeHtml(inv.relationLabel || "دعوة عائلية")} · ${escapeHtml(permLabel)}</span>
            ${expText ? `<span class="row-meta">ينتهي في: ${escapeHtml(expText)}</span>` : ""}
          </div>
          <div class="invite-actions-row">
            <button type="button" class="btn-secondary-sm" data-action="copy-invite-url" data-url="${escapeHtml(inviteUrl)}">نسخ رابط الدعوة</button>
            <button type="button" class="btn-outline-teal-sm" data-action="share-invite-tg" data-url="${escapeHtml(inviteUrl)}" data-relation="${escapeHtml(inv.relationLabel || "")}">إرسال عبر تليجرام</button>
          </div>
        </div>`;
      })
      .join("");
  }

  function renderRecentMessagesInSheet(child) {
    const msgBox = document.getElementById("recentMessagesPreview");
    if (!msgBox) return;
    const msgs = child && Array.isArray(child.messages) ? child.messages.slice(-3).reverse() : [];
    msgBox.innerHTML = msgs
      .map((m) => `<div class="msg-preview-row">${escapeHtml(m.text)}</div>`)
      .join("");
  }

  /* -------------------- Tab & Sub-View Navigation (STRICTLY 4 TABS) -------------------- */

  function mapUrlTabToMain(rawTab) {
    const key = String(rawTab || "").trim().toLowerCase();
    if (key === "today" || key === "tasks") return { tab: "today" };
    if (key === "library" || key === "store" || key === "content") return { tab: "library", libView: "store" };
    if (key === "pair" || key === "kids" || key === "devices" || key === "controls") return { tab: "devices" };
    if (key === "family" || key === "settings" || key === "members" || key === "drive") return { tab: "family" };
    if (key === "studio" || key === "admin") return { tab: "family", openStudio: true };
    return { tab: "today" };
  }

  function activateMainTab(tabKey, focusTab = false, userInitiated = false) {
    const tabs = Array.from(document.querySelectorAll('#mainTablist [role="tab"]'));
    const allowed = tabs.some((btn) => btn.getAttribute("data-tab") === tabKey);
    const targetKey = allowed ? tabKey : "today";
    if (userInitiated && state.activeTab !== targetKey) {
      triggerHaptic("light");
    }
    state.activeTab = targetKey;

    for (const btn of tabs) {
      const isSelected = btn.getAttribute("data-tab") === targetKey;
      btn.setAttribute("aria-selected", isSelected ? "true" : "false");
      btn.setAttribute("tabindex", isSelected ? "0" : "-1");
      if (isSelected && focusTab) btn.focus();
    }

    const panelKeys = ["today", "library", "devices", "family"];
    for (const key of panelKeys) {
      const panel = document.getElementById(`panel-${key}`);
      if (!panel) continue;
      if (key === targetKey) {
        panel.removeAttribute("hidden");
        panel.setAttribute("tabindex", "0");
      } else {
        panel.setAttribute("hidden", "until-found");
        panel.removeAttribute("tabindex");
      }
    }
  }

  /* -------------------- Owner Content Studio Helpers -------------------- */

  function extractDriveFileIdFromInput(raw) {
    const val = String(raw || "").trim();
    if (!val) return null;
    if (/^[A-Za-z0-9_-]{15,80}$/.test(val)) return val;
    const mFile = val.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,80})/i);
    if (mFile) return mFile[1];
    const mOpen = val.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([A-Za-z0-9_-]{10,80})/i);
    if (mOpen) return mOpen[1];
    return null;
  }

  function syncStudioKindFields() {
    const kind = String(document.getElementById("studioItemKind")?.value || "VIDEO").toUpperCase();
    const videoField = document.getElementById("studioFieldVideo");
    const storyField = document.getElementById("studioFieldStory");
    const gameField = document.getElementById("studioFieldGame");
    const tasksField = document.getElementById("studioFieldTasks");
    if (videoField) videoField.hidden = kind !== "VIDEO";
    if (storyField) storyField.hidden = kind !== "STORY";
    if (gameField) gameField.hidden = kind !== "GAME";
    if (tasksField) tasksField.hidden = kind !== "TASK_PACK";
  }

  function resetStudioForm() {
    state.studioEditingId = null;
    const form = document.getElementById("studioItemForm");
    if (form) form.reset();
    const formTitle = document.getElementById("studioFormTitle");
    if (formTitle) formTitle.textContent = "إضافة عنصر جديد للمتجر";
    const cancelBtn = document.getElementById("btnStudioCancelEdit");
    if (cancelBtn) cancelBtn.hidden = true;
    const saveBtn = document.getElementById("btnStudioSave");
    if (saveBtn) saveBtn.textContent = "حفظ في المتجر الرسمي";
    syncStudioKindFields();
  }

  function populateStudioFormForEdit(item) {
    if (!item) return;
    state.studioEditingId = String(item.id || "");
    const rawKind = String(item.itemKind || item.item_kind || "VIDEO").toUpperCase();
    const mappedKind = ["VIDEO", "STORY", "GAME", "TASK_PACK"].includes(rawKind) ? rawKind : "VIDEO";

    const kindEl = document.getElementById("studioItemKind");
    const titleEl = document.getElementById("studioItemTitle");
    const subtitleEl = document.getElementById("studioItemSubtitle");
    const descEl = document.getElementById("studioItemDescription");
    const catEl = document.getElementById("studioItemCategory");
    const ageEl = document.getElementById("studioItemAgeRange");
    const coverEl = document.getElementById("studioItemCoverUrl");
    const streamEl = document.getElementById("studioStreamUrl");
    const pdfEl = document.getElementById("studioPdfUrl");
    const gameEl = document.getElementById("studioGameUrl");
    const tasksEl = document.getElementById("studioTasksText");

    if (kindEl) kindEl.value = mappedKind;
    if (titleEl) titleEl.value = String(item.title || "");
    if (subtitleEl) subtitleEl.value = String(item.subtitle || "");
    if (descEl) descEl.value = String(item.description || "");
    if (catEl) catEl.value = String(item.category || "");
    if (ageEl) ageEl.value = String(item.ageRange || item.age_range || "");
    if (coverEl) coverEl.value = String(item.coverUrl || item.cover_url || "");

    const payload = parseJsonSafe(item.payload ?? item.payload_json, {});
    const driveFileId = String(item.driveFileId || item.drive_file_id || payload?.driveFileId || "").trim();
    if (streamEl) streamEl.value = String(payload?.streamUrl || payload?.videoUrl || driveFileId || "");
    if (pdfEl) pdfEl.value = String(payload?.pdfUrl || driveFileId || "");
    if (gameEl) gameEl.value = String(payload?.gameUrl || payload?.launchUrl || payload?.htmlUrl || "");
    if (tasksEl) {
      const tasksArr = Array.isArray(payload?.tasks) ? payload.tasks : [];
      tasksEl.value = tasksArr.map((t) => String(t?.title || "").trim()).filter(Boolean).join("\n");
    }

    const formTitle = document.getElementById("studioFormTitle");
    if (formTitle) formTitle.textContent = `تعديل: ${String(item.title || "")}`;
    const cancelBtn = document.getElementById("btnStudioCancelEdit");
    if (cancelBtn) cancelBtn.hidden = false;
    const saveBtn = document.getElementById("btnStudioSave");
    if (saveBtn) saveBtn.textContent = "حفظ التعديلات";

    syncStudioKindFields();
    document.getElementById("studioItemForm")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function loadOwnerStoreItems() {
    if (!state.isPlatformOwner) return;
    state.studioLoading = true;
    renderStudioItems();
    try {
      const res = await apiRequest("/api/admin/store/items");
      state.studioItems = Array.isArray(res.items) ? res.items : [];
    } catch (err) {
      showToast(err.message || "تعذر تحميل عناصر المتجر الرسمي.", true);
    } finally {
      state.studioLoading = false;
      renderStudioItems();
    }
  }

  function renderStudioItems() {
    const listEl = document.getElementById("studioItemsList");
    const countEl = document.getElementById("studioItemsCountBadge");
    if (!listEl) return;

    if (countEl) {
      countEl.textContent = `${toArabicDigits(state.studioItems.length)} عناصر`;
    }

    if (state.studioLoading && !state.studioItems.length) {
      listEl.innerHTML = `<div class="exec-card"><div class="empty-row">جاري تحميل عناصر المتجر الرسمي...</div></div>`;
      return;
    }

    if (!state.studioItems.length) {
      listEl.innerHTML = `<div class="exec-card"><div class="empty-row">لا توجد عناصر في المتجر الرسمي بعد.</div></div>`;
      return;
    }

    listEl.innerHTML = state.studioItems
      .map((item) => {
        const itemId = String(item.id || "");
        const kind = String(item.itemKind || item.item_kind || "").toUpperCase();
        const kindLabel = KIND_LABELS_AR[kind] || "مادة";
        const category = String(item.category || "عام");
        const ageRange = String(item.ageRange || item.age_range || "").trim();
        const subtitle = String(item.subtitle || "").trim();
        const cover = safeUrl(item.coverUrl || item.cover_url, "/assets/art/garden.jpg");
        const isPublished = item.isPublished === true || item.is_published === 1;

        return `<article class="store-card studio-item-card">
          <div class="studio-item-top">
            <span class="media-thumb-wrap">
              <img src="${escapeHtml(cover)}" alt="" class="media-thumb-img" width="72" height="72" loading="lazy" />
            </span>
            <div class="store-card-copy">
              <span class="row-title-clamp">${escapeHtml(item.title || "")}</span>
              ${subtitle ? `<span class="store-card-subtitle">${escapeHtml(subtitle)}</span>` : ""}
              <span class="store-badges-row">
                <span class="studio-status-pill ${isPublished ? "is-published" : "is-hidden"}">${isPublished ? "منشور" : "مخفي"}</span>
                <span class="store-meta-pill">${escapeHtml(category)} · ${escapeHtml(kindLabel)}</span>
                ${ageRange ? `<span class="store-meta-pill">${escapeHtml(ageRange)}</span>` : ""}
              </span>
            </div>
          </div>
          <div class="studio-item-actions">
            <button
              type="button"
              class="btn-secondary-sm"
              data-action="studio-edit"
              data-item-id="${escapeHtml(itemId)}"
            >
              تعديل
            </button>
            <button
              type="button"
              class="${isPublished ? "btn-danger-ghost-sm" : "btn-outline-teal-sm"}"
              data-action="studio-toggle"
              data-item-id="${escapeHtml(itemId)}"
              data-next-published="${isPublished ? "false" : "true"}"
            >
              ${isPublished ? "إخفاء من المتجر" : "نشر في المتجر"}
            </button>
          </div>
        </article>`;
      })
      .join("");
  }

  function setDriveSheetMode(mode) {
    state.driveSheetMode = mode === "file" ? "file" : "folder";
    const folderForm = document.getElementById("driveSyncForm");
    const fileForm = document.getElementById("addLibraryItemForm");
    if (folderForm) folderForm.hidden = state.driveSheetMode !== "folder";
    if (fileForm) fileForm.hidden = state.driveSheetMode !== "file";
    for (const btn of document.querySelectorAll("#driveSheetModeSwitch [data-drive-mode]")) {
      const active = btn.getAttribute("data-drive-mode") === state.driveSheetMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    }
  }

  /* -------------------- Child, Task & Preview Sheet Helpers -------------------- */

  function openChildModal(mode) {
    const modal = document.getElementById("childModal");
    const titleEl = document.getElementById("childModalTitle");
    const nameInput = document.getElementById("childModalNameInput");
    const deleteBtn = document.getElementById("btnDeleteChild");
    if (!modal || !titleEl || !nameInput) return;

    state.modalMode = mode;
    const child = getActiveChild();
    if (mode === "edit" && child) {
      titleEl.textContent = `تعديل ملف ${child.name}`;
      nameInput.value = child.name;
      selectModalColor(child.color || "#FF7A9C");
      if (deleteBtn) deleteBtn.hidden = state.children.length <= 1;
    } else {
      titleEl.textContent = "إضافة طفل";
      nameInput.value = "";
      selectModalColor("#FF7A9C");
      if (deleteBtn) deleteBtn.hidden = true;
    }

    openDialog(modal);
    nameInput.focus();
  }

  function selectModalColor(colorHex) {
    state.modalSelectedColor = colorHex;
    for (const sw of document.querySelectorAll("#childColorSwatches .color-swatch")) {
      const active = sw.getAttribute("data-color") === colorHex;
      sw.classList.toggle("is-selected", active);
      sw.setAttribute("aria-checked", active ? "true" : "false");
    }
  }

  function selectTaskIconChoice(iconKey) {
    const safeKey = TASK_ICONS[iconKey] ? iconKey : "pray";
    state.selectedTaskIcon = safeKey;
    for (const choice of document.querySelectorAll("#taskIconsPicker .task-icon-choice")) {
      const active = choice.getAttribute("data-icon") === safeKey;
      choice.classList.toggle("is-selected", active);
      choice.setAttribute("aria-checked", active ? "true" : "false");
    }
  }

  function openTaskModal(mode, taskObj = null) {
    const modal = document.getElementById("addTaskModal");
    const titleEl = document.getElementById("addTaskModalTitle");
    const titleInput = document.getElementById("newTaskTitleInput");
    const submitBtn = document.getElementById("btnAddTaskSubmit");
    const deleteBtn = document.getElementById("btnDeleteTask");
    if (!modal || !titleEl || !titleInput || !submitBtn) return;

    if (mode === "edit" && taskObj) {
      state.taskModalMode = "edit";
      state.editingTaskId = taskObj.id;
      titleEl.textContent = "تعديل المهمة";
      submitBtn.textContent = "حفظ التعديلات";
      selectTaskIconChoice(taskObj.icon || "pray");
      titleInput.value = taskObj.title || "";
      if (deleteBtn) deleteBtn.hidden = false;
    } else {
      state.taskModalMode = "create";
      state.editingTaskId = null;
      titleEl.textContent = "إضافة مهمة يومية";
      submitBtn.textContent = "إضافة المهمة";
      selectTaskIconChoice("pray");
      titleInput.value = "الصلاة وأذكار الصباح والمساء";
      if (deleteBtn) deleteBtn.hidden = true;
    }

    openDialog(modal);
    titleInput.focus();
  }

  function openItemPreviewModal(source, itemId) {
    const modal = document.getElementById("itemPreviewModal");
    const titleEl = document.getElementById("previewItemTitle");
    const imgEl = document.getElementById("previewItemImg");
    const attrEl = document.getElementById("previewItemAttribution");
    const metaEl = document.getElementById("previewItemMeta");
    const descEl = document.getElementById("previewItemDesc");
    const delBtn = document.getElementById("btnDeleteFamilyItem");
    if (!modal || !titleEl || !imgEl || !metaEl || !descEl || !delBtn) return;

    const item =
      source === "FAMILY"
        ? state.familyItems.find((it) => String(it.id) === itemId)
        : state.storeCatalog.find((it) => String(it.id) === itemId);
    if (!item) return;

    state.previewSource = source;
    state.previewItemId = itemId;

    titleEl.textContent = String(item.title || "تفاصيل المحتوى");
    imgEl.setAttribute("src", safeUrl(item.cover_url || item.coverUrl, "/assets/art/garden.jpg"));
    imgEl.setAttribute("alt", String(item.title || ""));

    const kind = String(item.item_kind || item.itemKind || "");
    const kindLabel = KIND_LABELS_AR[kind] || "مادة";
    const category = String(item.category || "عام");
    const payload = parseJsonSafe(item.payload ?? item.payload_json, {});
    const sharedBy = String(item.sharedBy || item.shared_by || payload?.sharedBy || "").trim();
    const isNonOfficial = item.isOfficial === false || item.is_official === 0 || source === "FAMILY" || Boolean(sharedBy);

    if (attrEl) {
      if (sharedBy) {
        attrEl.hidden = false;
        attrEl.classList.remove("is-own");
        attrEl.textContent = `مشاركة عائلية من: ${sharedBy} · ليست من المتجر الرسمي`;
      } else if (isNonOfficial) {
        attrEl.hidden = false;
        attrEl.classList.add("is-own");
        attrEl.textContent = "مكتبة العائلة · ليست من المتجر الرسمي";
      } else {
        attrEl.hidden = true;
        attrEl.textContent = "";
      }
    }

    if (source === "FAMILY") {
      const channelMap = new Map(
        state.familyChannels.map((ch) => [String(ch.id), String(ch.title || "")]),
      );
      const chTitle = item.channel_id ? channelMap.get(String(item.channel_id)) : "";
      const srcLabel = sharedBy
        ? "مشاركة عائلية"
        : item.source_mode === "GOOGLE_DRIVE"
        ? "جوجل درايف"
        : item.source_mode === "TELEGRAM_FILE"
        ? "تيليجرام"
        : "مكتبة العائلة";
      metaEl.textContent = [kindLabel, category, chTitle, srcLabel].filter(Boolean).join(" · ");
      descEl.hidden = true;
      descEl.textContent = "";
      delBtn.hidden = !canManageContent();
    } else {
      const ageRange = String(item.age_range || item.ageRange || "4–10 سنوات");
      metaEl.textContent = [ageRange, category, kindLabel].filter(Boolean).join(" · ");
      let desc = String(item.description || item.subtitle || "").trim();
      if (kind === "TASK_PACK" && Array.isArray(payload?.tasks) && payload.tasks.length > 0) {
        const taskTitles = payload.tasks.map((t) => String(t?.title || "").trim()).filter(Boolean);
        if (taskTitles.length > 0) {
          desc = `${desc ? `${desc}\n\n` : ""}المهام المشمولة: ${taskTitles.join(" · ")}`;
        }
      }
      descEl.hidden = !desc;
      descEl.textContent = desc;
      delBtn.hidden = true;
    }

    openDialog(modal);
  }

  /* -------------------- Auto-Saving Controls Actions -------------------- */

  async function patchQuietMode(nextQuiet) {
    const child = getActiveChild();
    if (!child) return;
    const quietSw = document.getElementById("sw-quiet-mode");
    const nextRules = {
      quota_min: child.rules?.quota_min || { day: 90, week: 540 },
      windows: child.rules?.windows || {},
      quiet_mode: Boolean(nextQuiet),
    };
    try {
      await apiRequest(`/api/parent/children/${encodeURIComponent(child.id)}`, {
        method: "PATCH",
        body: { rules: nextRules },
      });
      child.rules = nextRules;
      if (quietSw) quietSw.checked = Boolean(nextQuiet);
      showToast(nextQuiet ? "تم تفعيل وضع الهدوء الفوري." : "تم إيقاف وضع الهدوء.");
      renderTodayPanel(child);
    } catch (err) {
      if (quietSw) quietSw.checked = !nextQuiet;
      showToast(err.message || "تعذر تحديث وضع الهدوء.", true);
    }
  }

  function scheduleQuotaSave(nextDayMinutes) {
    const child = getActiveChild();
    if (!child) return;
    const clamped = Math.min(180, Math.max(15, Math.round(nextDayMinutes / 15) * 15));
    state.quotaPendingDay = clamped;
    updateQuotaUI(clamped, child);

    const statusEl = document.getElementById("quotaSaveStatus");
    if (statusEl) statusEl.textContent = "جاري الحفظ...";

    if (state.quotaSaveTimer) clearTimeout(state.quotaSaveTimer);
    state.quotaSaveTimer = setTimeout(async () => {
      const targetDay = state.quotaPendingDay ?? clamped;
      const active = getActiveChild();
      if (!active) return;
      const nextRules = {
        quota_min: { day: targetDay, week: targetDay * 6 },
        windows: active.rules?.windows || {},
        ...(typeof active.rules?.quiet_mode === "boolean"
          ? { quiet_mode: active.rules.quiet_mode }
          : {}),
      };
      try {
        await apiRequest(`/api/parent/children/${encodeURIComponent(active.id)}`, {
          method: "PATCH",
          body: { rules: nextRules },
        });
        active.rules = nextRules;
        state.quotaPendingDay = null;
        if (statusEl) statusEl.textContent = "تم الحفظ";
        renderTodayPanel(active);
      } catch (err) {
        state.quotaPendingDay = null;
        if (statusEl) statusEl.textContent = "";
        updateQuotaUI(active.rules.quota_min.day, active);
        showToast(err.message || "تعذر حفظ حصة الوقت.", true);
      }
    }, 250);
  }

  /* -------------------- Event Binding -------------------- */

  function setupDialogLifecycle() {
    for (const dialog of document.querySelectorAll("dialog")) {
      dialog.addEventListener("close", () => {
        syncTelegramBackButton();
      });
    }

    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const outside = (e, dialog) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
        let pressedOutside = false;
        dialog.addEventListener("pointerdown", (e) => {
          pressedOutside = outside(e, dialog);
        });
        dialog.addEventListener("pointerup", (e) => {
          if (pressedOutside && outside(e, dialog)) closeDialog(dialog);
        });
      }
    }
  }

  function bindEvents() {
    setupDialogLifecycle();

    for (const choice of document.querySelectorAll("#taskIconsPicker .task-icon-choice[data-suggest]")) {
      const s = choice.getAttribute("data-suggest");
      if (s) state.builtinTaskSuggests.add(s.trim());
    }

    document.getElementById("btnRetryBootstrap")?.addEventListener("click", () => {
      loadBootstrap(true);
    });

    // Auto-refresh when parent returns to tab/WebApp
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && Date.now() - state.lastSyncAt > 8000) {
        loadBootstrap(true, { silent: true });
      }
    });

    // Bottom 4-Tab Bar + RTL keyboard nav + beforematch
    const tablist = document.getElementById("mainTablist");
    tablist?.addEventListener("click", (e) => {
      const btn = e.target.closest('[role="tab"]');
      if (!btn) return;
      activateMainTab(btn.getAttribute("data-tab"), false, true);
    });

    tablist?.addEventListener("keydown", (e) => {
      const tabs = Array.from(tablist.querySelectorAll('[role="tab"]')).filter((btn) => !btn.hidden);
      const idx = tabs.indexOf(document.activeElement);
      if (idx < 0) return;
      let nextIdx = -1;
      if (e.key === "ArrowLeft") nextIdx = (idx + 1) % tabs.length;
      else if (e.key === "ArrowRight") nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = tabs.length - 1;

      if (nextIdx >= 0) {
        e.preventDefault();
        activateMainTab(tabs[nextIdx].getAttribute("data-tab"), true, true);
      }
    });

    for (const key of ["today", "library", "devices", "family"]) {
      document.getElementById(`panel-${key}`)?.addEventListener("beforematch", () => {
        activateMainTab(key, false, false);
      });
    }

    // Contextual Help (?) Buttons & Modal
    document.addEventListener("click", (e) => {
      const helpBtn = e.target.closest(".help-hint-btn[data-help]");
      if (!helpBtn) return;
      const key = helpBtn.getAttribute("data-help") || "";
      if (key) openHelpHintModal(key);
    });
    document.getElementById("btnCloseHelpHint")?.addEventListener("click", () => {
      closeDialog(document.getElementById("helpHintModal"));
    });
    document.getElementById("btnDismissHelpHint")?.addEventListener("click", () => {
      closeDialog(document.getElementById("helpHintModal"));
    });
    document.getElementById("sw-help-hints")?.addEventListener("change", (e) => {
      triggerHaptic("light");
      applyHelpHintsPref(Boolean(e.target.checked));
    });

    // Platform Owner Studio Modal Open / Close
    document.getElementById("btnOpenOwnerStudio")?.addEventListener("click", () => {
      openOwnerStudioModal();
    });
    document.getElementById("btnCloseOwnerStudio")?.addEventListener("click", () => {
      closeDialog(document.getElementById("ownerStudioModal"));
    });

    // Child selector pills
    document.getElementById("childPillsContainer")?.addEventListener("click", (e) => {
      const pill = e.target.closest("[data-child-id]");
      if (!pill) return;
      const cid = pill.getAttribute("data-child-id");
      if (cid && cid !== state.activeChildId) {
        state.quotaPendingDay = null;
        const statusEl = document.getElementById("quotaSaveStatus");
        if (statusEl) statusEl.textContent = "";
        selectActiveChild(cid);
      }
    });

    // Child Sheet: Open / Close / Color / Save / Delete
    document.getElementById("btnOpenAddChild")?.addEventListener("click", () => openChildModal("create"));
    document.getElementById("btnEditChild")?.addEventListener("click", () => openChildModal("edit"));
    document.getElementById("btnCloseChildModal")?.addEventListener("click", () => {
      closeDialog(document.getElementById("childModal"));
    });

    document.getElementById("childColorSwatches")?.addEventListener("click", (e) => {
      const sw = e.target.closest(".color-swatch");
      if (!sw) return;
      selectModalColor(sw.getAttribute("data-color") || "#FF7A9C");
    });

    document.getElementById("childModalForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const nameInput = document.getElementById("childModalNameInput");
      const name = String(nameInput?.value || "").trim();
      if (!name) return;
      const saveBtn = document.getElementById("btnSaveChildModal");
      if (saveBtn) saveBtn.disabled = true;

      try {
        if (state.modalMode === "edit" && state.activeChildId) {
          await apiRequest(`/api/parent/children/${encodeURIComponent(state.activeChildId)}`, {
            method: "PATCH",
            body: { name, color: state.modalSelectedColor },
          });
          showToast("تم تحديث بيانات الطفل.");
          closeDialog(document.getElementById("childModal"));
          await loadBootstrap(true);
        } else {
          const created = await apiRequest("/api/parent/children", {
            method: "POST",
            body: { name, color: state.modalSelectedColor },
          });
          showToast(`تم إنشاء ملف ${name}.`);
          closeDialog(document.getElementById("childModal"));
          if (created?.child?.id) {
            state.activeChildId = created.child.id;
          }
          await loadBootstrap(true);
        }
      } catch (err) {
        showToast(err.message || "تعذر حفظ ملف الطفل.", true);
      } finally {
        if (saveBtn) saveBtn.disabled = false;
      }
    });

    document.getElementById("btnDeleteChild")?.addEventListener("click", () => {
      const child = getActiveChild();
      if (!child) return;
      closeDialog(document.getElementById("childModal"));
      openConfirmDialog(
        `حذف ملف ${child.name}`,
        `سيتم حذف ملف ${child.name} وإلغاء ربط أجهزته بشكل نهائي.`,
        async () => {
          try {
            await apiRequest(`/api/parent/children/${encodeURIComponent(child.id)}`, {
              method: "DELETE",
            });
            showToast(`تم حذف ملف ${child.name}.`);
            state.activeChildId = null;
            await loadBootstrap(false);
          } catch (err) {
            showToast(err.message || "تعذر حذف ملف الطفل.", true);
          }
        },
      );
    });

    // Confirmation Sheet
    document.getElementById("btnCancelConfirm")?.addEventListener("click", () => {
      state.confirmCallback = null;
      closeDialog(document.getElementById("confirmModal"));
    });
    document.getElementById("btnAcceptConfirm")?.addEventListener("click", async () => {
      const cb = state.confirmCallback;
      state.confirmCallback = null;
      closeDialog(document.getElementById("confirmModal"));
      if (typeof cb === "function") await cb();
    });

    // Tab 1 (Today): Banner quiet mode toggle off
    document.getElementById("btnBannerQuietToggle")?.addEventListener("click", () => {
      triggerHaptic("light");
      patchQuietMode(false);
    });

    // Tab 1 (Today): Confirm Task & Tap Row to Edit/Delete
    document.getElementById("todayTasksChecklist")?.addEventListener("click", async (e) => {
      const confirmBtn = e.target.closest('[data-action="confirm-task"]');
      if (confirmBtn) {
        const child = getActiveChild();
        if (!child) return;
        const taskId = confirmBtn.getAttribute("data-task-id") || "";
        const on = confirmBtn.getAttribute("data-next-on") === "true";
        if (!taskId) return;

        triggerHaptic("light");
        confirmBtn.disabled = true;
        try {
          await apiRequest("/api/parent/confirm-task", {
            method: "POST",
            body: { childId: child.id, taskId, on },
          });
          showToast(on ? "تم تأكيد المهمة لهذا اليوم." : "تم إلغاء تأكيد المهمة.");
          await selectActiveChild(child.id);
        } catch (err) {
          showToast(err.message || "تعذر تحديث المهمة.", true);
          confirmBtn.disabled = false;
        }
        return;
      }

      const editBtn = e.target.closest('[data-action="edit-task"]');
      if (editBtn) {
        if (!canManageChild()) return;
        const child = getActiveChild();
        if (!child) return;
        const taskId = editBtn.getAttribute("data-task-id") || "";
        const taskObj = child.tasks.find((t) => t.id === taskId);
        if (taskObj) {
          openTaskModal("edit", taskObj);
        }
      }
    });

    // Add/Edit Task Sheet: Open / Close / Icon Picker / Save / Delete
    document.getElementById("btnOpenAddTask")?.addEventListener("click", () => {
      openTaskModal("create");
    });
    document.getElementById("btnCloseAddTaskModal")?.addEventListener("click", () => {
      closeDialog(document.getElementById("addTaskModal"));
    });

    document.getElementById("taskIconsPicker")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".task-icon-choice[data-icon]");
      if (!btn) return;
      const icon = btn.getAttribute("data-icon") || "pray";
      const suggest = btn.getAttribute("data-suggest") || "";
      selectTaskIconChoice(icon);

      const titleInput = document.getElementById("newTaskTitleInput");
      if (titleInput && suggest) {
        const currVal = titleInput.value.trim();
        if (currVal === "" || state.builtinTaskSuggests.has(currVal)) {
          titleInput.value = suggest;
        }
      }
    });

    document.getElementById("addTaskForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const child = getActiveChild();
      if (!child) return;
      const titleInput = document.getElementById("newTaskTitleInput");
      const title = String(titleInput?.value || "").trim();
      if (!title) return;

      const icon = TASK_ICONS[state.selectedTaskIcon] ? state.selectedTaskIcon : "pray";
      let nextTasks;
      if (state.taskModalMode === "edit" && state.editingTaskId) {
        nextTasks = child.tasks.map((t) =>
          t.id === state.editingTaskId ? { ...t, title, icon } : t,
        );
      } else {
        nextTasks = [
          ...child.tasks,
          {
            id: randomLocalTaskId(),
            title,
            icon,
            days: ALL_WEEKDAYS,
          },
        ];
      }

      const btn = document.getElementById("btnAddTaskSubmit");
      if (btn) btn.disabled = true;
      try {
        await apiRequest(`/api/parent/children/${encodeURIComponent(child.id)}`, {
          method: "PATCH",
          body: { tasks: nextTasks },
        });
        closeDialog(document.getElementById("addTaskModal"));
        showToast(
          state.taskModalMode === "edit"
            ? "تم تحديث المهمة."
            : `تمت إضافة مهمة ${title}.`,
        );
        await selectActiveChild(child.id);
      } catch (err) {
        showToast(err.message || "تعذر حفظ المهمة.", true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.getElementById("btnDeleteTask")?.addEventListener("click", () => {
      const child = getActiveChild();
      const taskId = state.editingTaskId;
      if (!child || !taskId) return;
      const taskObj = child.tasks.find((t) => t.id === taskId);
      closeDialog(document.getElementById("addTaskModal"));
      openConfirmDialog(
        "حذف المهمة",
        `سيتم حذف مهمة ${taskObj ? taskObj.title : "هذه"} من جدول ${child.name}.`,
        async () => {
          const nextTasks = child.tasks.filter((t) => t.id !== taskId);
          try {
            await apiRequest(`/api/parent/children/${encodeURIComponent(child.id)}`, {
              method: "PATCH",
              body: { tasks: nextTasks },
            });
            showToast("تم حذف المهمة.");
            await selectActiveChild(child.id);
          } catch (err) {
            showToast(err.message || "تعذر حذف المهمة.", true);
          }
        },
      );
    });

    // MessageSheet: Open / Close / Presets / Submit
    document.getElementById("btnOpenMessageModal")?.addEventListener("click", () => {
      renderRecentMessagesInSheet(getActiveChild());
      openDialog(document.getElementById("messageModal"));
      document.getElementById("encouragementInput")?.focus();
    });
    document.getElementById("btnCloseMessageModal")?.addEventListener("click", () => {
      closeDialog(document.getElementById("messageModal"));
    });

    document.getElementById("encouragementPresets")?.addEventListener("click", (e) => {
      const chip = e.target.closest(".preset-chip-btn[data-msg]");
      if (!chip) return;
      const input = document.getElementById("encouragementInput");
      if (input) {
        input.value = chip.getAttribute("data-msg") || "";
        input.focus();
      }
    });

    document.getElementById("encouragementForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const child = getActiveChild();
      if (!child) return;
      const input = document.getElementById("encouragementInput");
      const messageText = String(input?.value || "").trim();
      if (!messageText) return;
      const btn = document.getElementById("btnSendEncouragement");
      if (btn) btn.disabled = true;
      try {
        await apiRequest(`/api/parent/children/${encodeURIComponent(child.id)}`, {
          method: "PATCH",
          body: { messageText },
        });
        if (input) input.value = "";
        closeDialog(document.getElementById("messageModal"));
        showToast(`تم إرسال الرسالة لشاشة ${child.name}.`);
        await selectActiveChild(child.id);
      } catch (err) {
        showToast(err.message || "تعذر إرسال الرسالة.", true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    // Tab 2 (Controls): Quiet Mode instant switch
    document.getElementById("sw-quiet-mode")?.addEventListener("change", (e) => {
      triggerHaptic("light");
      patchQuietMode(Boolean(e.target.checked));
    });

    // Tab 2 (Controls): 4 Section switches (auto-save)
    document.getElementById("placesSwitchesGrid")?.addEventListener("change", async (e) => {
      const sw = e.target.closest(".toggle-switch[data-place]");
      if (!sw) return;
      const child = getActiveChild();
      if (!child) return;

      triggerHaptic("light");
      const placeKey = sw.getAttribute("data-place");
      const nextChecked = Boolean(sw.checked);
      const nextPlaces = {
        ...child.places,
        [placeKey]: nextChecked,
        ...(placeKey === "watch" ? { channels: nextChecked } : {}),
      };

      try {
        await apiRequest(`/api/parent/children/${encodeURIComponent(child.id)}`, {
          method: "PATCH",
          body: { places: nextPlaces },
        });
        child.places = nextPlaces;
        showToast(nextChecked ? "تم تفعيل القسم." : "تم إخفاء القسم.");
      } catch (err) {
        sw.checked = !nextChecked;
        showToast(err.message || "تعذر تحديث القسم.", true);
      }
    });

    // Tab 2 (Controls): Quota stepper + presets (auto-save)
    document.getElementById("btnQuotaDec")?.addEventListener("click", () => {
      const child = getActiveChild();
      if (!child) return;
      const curr = state.quotaPendingDay ?? child.rules.quota_min.day;
      scheduleQuotaSave(curr - 15);
    });

    document.getElementById("btnQuotaInc")?.addEventListener("click", () => {
      const child = getActiveChild();
      if (!child) return;
      const curr = state.quotaPendingDay ?? child.rules.quota_min.day;
      scheduleQuotaSave(curr + 15);
    });

    document.getElementById("quotaPresetsRow")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-preset-btn[data-minutes]");
      if (!btn) return;
      const val = Number(btn.getAttribute("data-minutes"));
      if (Number.isFinite(val)) {
        scheduleQuotaSave(val);
      }
    });

    // Tab 3 (Library): Sub-switch, 4-Gate Store Filter & Family Channel Filter
    document.getElementById("librarySubSwitch")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-lib-view]");
      if (!btn) return;
      state.libraryView = btn.getAttribute("data-lib-view") === "family" ? "family" : "store";
      renderLibraryPanel(getActiveChild());
    });

    const storeFilterRow = document.getElementById("storeFilterRow");
    storeFilterRow?.addEventListener("click", (e) => {
      const btn = e.target.closest(".filter-btn[data-filter]");
      if (!btn) return;
      triggerHaptic("light");
      setStoreFilterGate(btn.getAttribute("data-filter") || "VIDEO", false);
    });

    storeFilterRow?.addEventListener("keydown", (e) => {
      const tabs = Array.from(storeFilterRow.querySelectorAll('.filter-btn[role="tab"]'));
      const idx = tabs.indexOf(document.activeElement);
      if (idx < 0) return;
      let nextIdx = -1;
      if (e.key === "ArrowLeft") nextIdx = (idx + 1) % tabs.length;
      else if (e.key === "ArrowRight") nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = tabs.length - 1;
      if (nextIdx >= 0) {
        e.preventDefault();
        setStoreFilterGate(tabs[nextIdx].getAttribute("data-filter") || "VIDEO", true);
      }
    });

    document.getElementById("familyChannelFilterRow")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".channel-filter-pill[data-channel-id]");
      if (!btn) return;
      state.familyChannelFilter = btn.getAttribute("data-channel-id") || "ALL";
      renderFamilyLibrary(getActiveChild());
    });

    async function handleStoreInstallAction(itemId, target, enabled, triggerBtn) {
      const item = state.storeCatalog.find((it) => String(it.id) === itemId);
      if (!item) return;
      if (target !== "ALL" && !getActiveChild()) {
        showToast("يرجى إضافة ملف طفل أولاً.", true);
        return;
      }
      if (!state.children.length) {
        showToast("يرجى إضافة ملف طفل أولاً.", true);
        return;
      }

      triggerHaptic("light");
      if (triggerBtn) triggerBtn.disabled = true;
      try {
        const res = await apiRequest("/api/parent/store/install", {
          method: "POST",
          body: { itemId, target, enabled },
        });
        const activeChild = getActiveChild();
        if (activeChild) {
          if (!state.activeChildDetails) {
            state.activeChildDetails = {
              child: activeChild,
              devices: [],
              todayTasks: [],
              permMap: new Map(),
              recentEvents: [],
            };
          }
          if (target === "ALL" || target === activeChild.id) {
            state.activeChildDetails.permMap.set(`STORE:${itemId}`, Boolean(enabled));
          }
        }

        const addedTasks = Number(res.addedTaskCount || 0);
        const childCount = Array.isArray(res.affectedChildIds) ? res.affectedChildIds.length : state.children.length;
        if (target === "ALL") {
          showToast(
            addedTasks > 0
              ? `تم تثبيت «${item.title}» لجميع الأبناء (${toArabicDigits(addedTasks)} مهام مضافة).`
              : `تم تثبيت «${item.title}» لجميع الأبناء (${toArabicDigits(childCount)}).`,
          );
        } else if (enabled) {
          showToast(
            addedTasks > 0
              ? `تم تفعيل «${item.title}» وإضافة ${toArabicDigits(addedTasks)} مهام لملف ${activeChild?.name || ""}.`
              : `تم تفعيل «${item.title}» لملف ${activeChild?.name || ""}.`,
          );
        } else {
          showToast(`تم إلغاء تفعيل «${item.title}» عن ${activeChild?.name || ""}.`);
        }

        await loadBootstrap(true, { silent: true });
      } catch (err) {
        showToast(err.message || "تعذر تحديث حالة التثبيت.", true);
        if (triggerBtn) triggerBtn.disabled = false;
      }
    }

    // Tab 3 (Library): Store Card Actions & Item Preview Tap
    document.getElementById("storeCatalogGrid")?.addEventListener("click", (e) => {
      const toggleBtn = e.target.closest('[data-action="store-toggle-child"]');
      if (toggleBtn) {
        const child = getActiveChild();
        const itemId = toggleBtn.getAttribute("data-item-id") || "";
        const nextEnabled = toggleBtn.getAttribute("data-next-enabled") === "true";
        if (child && itemId) {
          handleStoreInstallAction(itemId, child.id, nextEnabled, toggleBtn);
        }
        return;
      }

      const installAllBtn = e.target.closest('[data-action="store-install-all"]');
      if (installAllBtn) {
        const itemId = installAllBtn.getAttribute("data-item-id") || "";
        if (itemId) {
          handleStoreInstallAction(itemId, "ALL", true, installAllBtn);
        }
        return;
      }

      const previewBtn = e.target.closest('[data-action="preview-item"]');
      if (previewBtn) {
        const source = previewBtn.getAttribute("data-source") || "STORE";
        const itemId = previewBtn.getAttribute("data-item-id") || "";
        if (itemId) openItemPreviewModal(source, itemId);
      }
    });

    document.getElementById("familyLibraryList")?.addEventListener("click", (e) => {
      const btn = e.target.closest('[data-action="preview-item"]');
      if (!btn) return;
      const source = btn.getAttribute("data-source") || "FAMILY";
      const itemId = btn.getAttribute("data-item-id") || "";
      if (itemId) openItemPreviewModal(source, itemId);
    });

    // Tab 3 (Library): Decentralized Family Sharing — Preview & Import
    document.getElementById("sharePreviewForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = document.getElementById("shareCodeImportInput");
      const rawCode = normalizeDigits(input?.value || "").trim().toUpperCase().replace(/\s+/g, "");
      if (!rawCode) {
        input?.focus();
        return;
      }
      const btn = document.getElementById("btnPreviewShare");
      if (btn) btn.disabled = true;
      try {
        const res = await apiRequest(`/api/parent/shares?code=${encodeURIComponent(rawCode)}`);
        const pack = res.pack || res.share || null;
        if (!pack) {
          throw new Error("لم يتم العثور على مجموعة بهذا الرمز.");
        }
        state.sharePreviewPack = pack;
        renderSharePreview(getActiveChild());
        triggerHaptic("light");
      } catch (err) {
        state.sharePreviewPack = null;
        renderSharePreview(getActiveChild());
        showToast(err.message || "تعذر معاينة المجموعة، تأكد من صحة الرمز.", true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.getElementById("sharePreviewResult")?.addEventListener("click", async (e) => {
      const btn = e.target.closest('[data-action="import-share-child"], [data-action="import-share-all"]');
      if (!btn || !state.sharePreviewPack) return;
      const isAll = btn.getAttribute("data-action") === "import-share-all";
      const child = getActiveChild();
      const target = isAll ? "ALL" : child?.id || "";
      if (!target) {
        showToast("يرجى إضافة ملف طفل أولاً.", true);
        return;
      }

      triggerHaptic("light");
      btn.disabled = true;
      try {
        const res = await apiRequest("/api/parent/shares/import", {
          method: "POST",
          body: {
            shareCode: state.sharePreviewPack.shareCode || state.sharePreviewPack.share_code,
            target,
          },
        });
        const addedTasks = Number(res.addedTaskCount || 0);
        const createdCount = Array.isArray(res.createdItemIds) ? res.createdItemIds.length : 0;
        const creator = res.sharedBy || state.sharePreviewPack.creatorName || "";
        const targetText = isAll ? "لجميع الأبناء" : `لـ ${child?.name || "الطفل"}`;
        if (addedTasks > 0) {
          showToast(`تم تثبيت مجموعة «${res.title || state.sharePreviewPack.title}» ${targetText} (${toArabicDigits(addedTasks)} مهام).`);
        } else if (createdCount > 0) {
          showToast(`تمت إضافة «${res.title || state.sharePreviewPack.title}» من ${creator} إلى مكتبة العائلة ${targetText}.`);
        } else {
          showToast(`تم تثبيت المجموعة ${targetText} بنجاح.`);
        }
        await loadBootstrap(true, { silent: true });
      } catch (err) {
        showToast(err.message || "تعذر تثبيت المجموعة.", true);
      } finally {
        btn.disabled = false;
      }
    });

    // Library -> Family Drive Shortcut
    document.getElementById("libraryDriveShortcut")?.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.getAttribute("data-action");
      if (action === "goto-family-drive") {
        activateMainTab("family", false, true);
        setTimeout(() => {
          document.getElementById("familyDriveSection")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 60);
        return;
      }
      if (action === "drive-sync-auto") {
        triggerHaptic("light");
        btn.disabled = true;
        try {
          const res = await apiRequest("/api/parent/drive-sync", {
            method: "POST",
            body: { role: "ROOT" },
          });
          const importedCount = Number(res.importedCount ?? res.syncedCount ?? 0);
          showToast(
            importedCount > 0
              ? `تمت مزامنة ${toArabicDigits(importedCount)} مادة من جوجل درايف.`
              : "تمت مزامنة المكتبة بنجاح.",
          );
          await loadBootstrap(true, { silent: true });
        } catch (err) {
          showToast(err.message || "تعذر مزامنة مجلدات جوجل درايف حالياً.", true);
        } finally {
          btn.disabled = false;
        }
      }
    });

    // Family Governance: My Profile Save
    document.getElementById("myProfileForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const nameInput = document.getElementById("myProfileNameInput");
      const relSelect = document.getElementById("myProfileRelationSelect");
      const displayName = String(nameInput?.value || "").trim();
      const relationLabel = String(relSelect?.value || "").trim();
      if (!displayName) {
        nameInput?.focus();
        return;
      }
      const btn = document.getElementById("btnSaveMyProfile");
      if (btn) btn.disabled = true;
      try {
        const res = await apiRequest("/api/parent/profile", {
          method: "POST",
          body: { displayName, relationLabel },
        });
        if (res.currentMember) {
          state.currentMember = res.currentMember;
        }
        showToast("تم حفظ بياناتك في الأسرة.");
        await loadBootstrap(true, { silent: true });
      } catch (err) {
        showToast(err.message || "تعذر حفظ البيانات.", true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    // Family Governance: Invite New Member (OWNER only)
    document.getElementById("inviteMemberForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!isFamilyOwner()) return;
      const relationLabel = String(document.getElementById("inviteRelationSelect")?.value || "قريب");
      const permissionLevel = String(document.getElementById("invitePermissionSelect")?.value || "FULL");
      const btn = document.getElementById("btnCreateFamilyInvite");
      if (btn) btn.disabled = true;
      try {
        const res = await apiRequest("/api/parent/members/invite", {
          method: "POST",
          body: { relationLabel, permissionLevel },
        });
        state.latestCreatedInvite = {
          inviteToken: res.inviteToken,
          inviteUrl: res.inviteUrl,
          relationLabel: res.relationLabel || relationLabel,
          permissionLevel: res.permissionLevel || permissionLevel,
          expiresAt: res.expiresAt,
        };
        triggerHaptic("light");
        showToast("تم إنشاء رابط الدعوة بنجاح.");
        await loadBootstrap(true, { silent: true });
      } catch (err) {
        showToast(err.message || "تعذر إنشاء رابط الدعوة.", true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    // Family Governance: Copy / Share Invite Links
    const handleInviteAction = async (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.getAttribute("data-action");
      const url = btn.getAttribute("data-url") || "";
      if (!url) return;
      if (action === "copy-invite-url") {
        try {
          await navigator.clipboard.writeText(url);
          showToast("تم نسخ رابط الدعوة.");
        } catch {
          showToast(url);
        }
        return;
      }
      if (action === "share-invite-tg") {
        const rel = btn.getAttribute("data-relation") || "";
        const msg = rel
          ? `دعوة للانضمام إلى أسرة حدائق بصفة (${rel}). اضغط الرابط للانضمام:`
          : "دعوة للانضمام إلى أسرة حدائق. اضغط الرابط للانضمام:";
        shareViaTelegram(url, msg);
      }
    };
    document.getElementById("latestInviteBox")?.addEventListener("click", handleInviteAction);
    document.getElementById("activeInvitesList")?.addEventListener("click", handleInviteAction);

    // Family Governance: Change Member Permission & Remove Member (OWNER only)
    document.getElementById("familyMembersList")?.addEventListener("change", async (e) => {
      const select = e.target.closest('[data-action="change-member-perm"]');
      if (!select || !isFamilyOwner()) return;
      const telegramUserId = select.getAttribute("data-member-id") || "";
      const permissionLevel = String(select.value || "MONITOR");
      if (!telegramUserId) return;
      select.disabled = true;
      try {
        await apiRequest("/api/parent/members/update", {
          method: "POST",
          body: { telegramUserId, permissionLevel },
        });
        showToast("تم تحديث صلاحية الفرد بنجاح.");
        await loadBootstrap(true, { silent: true });
      } catch (err) {
        showToast(err.message || "تعذر تحديث الصلاحية.", true);
        await loadBootstrap(true, { silent: true });
      } finally {
        select.disabled = false;
      }
    });

    document.getElementById("familyMembersList")?.addEventListener("click", (e) => {
      const removeBtn = e.target.closest('[data-action="remove-member"]');
      if (!removeBtn || !isFamilyOwner()) return;
      const telegramUserId = removeBtn.getAttribute("data-member-id") || "";
      const memberName = removeBtn.getAttribute("data-member-name") || "هذا الفرد";
      if (!telegramUserId) return;
      openConfirmDialog(
        "إزالة الوصول",
        `سيتم إزالة وصول ${memberName} إلى إدارة أطفال العائلة فوراً.`,
        async () => {
          try {
            await apiRequest("/api/parent/members/remove", {
              method: "POST",
              body: { telegramUserId },
            });
            showToast(`تمت إزالة وصول ${memberName}.`);
            await loadBootstrap(true, { silent: true });
          } catch (err) {
            showToast(err.message || "تعذر إزالة الوصول.", true);
          }
        },
      );
    });

    document.getElementById("btnClosePreviewModal")?.addEventListener("click", () => {
      closeDialog(document.getElementById("itemPreviewModal"));
    });

    document.getElementById("btnDeleteFamilyItem")?.addEventListener("click", () => {
      if (state.previewSource !== "FAMILY" || !state.previewItemId) return;
      const itemId = state.previewItemId;
      const item = state.familyItems.find((it) => String(it.id) === itemId);
      closeDialog(document.getElementById("itemPreviewModal"));
      openConfirmDialog(
        "حذف من مكتبة العائلة",
        `سيتم حذف ${item ? item.title : "هذه المادة"} من مكتبة العائلة نهائياً.`,
        async () => {
          try {
            await apiRequest(`/api/parent/library-item/${encodeURIComponent(itemId)}`, {
              method: "DELETE",
            });
            showToast("تم حذف المادة من مكتبة العائلة.");
            await loadBootstrap(true);
          } catch (err) {
            showToast(err.message || "تعذر حذف المادة.", true);
          }
        },
      );
    });

    // Tab 3 (Library): Item Permission Switches (STORE & FAMILY)
    const handlePermSwitch = async (e) => {
      const sw = e.target.closest('.toggle-switch[data-action="toggle-perm"]');
      if (!sw) return;
      const child = getActiveChild();
      if (!child) return;

      triggerHaptic("light");
      const itemSource = sw.getAttribute("data-source") || "STORE";
      const itemId = sw.getAttribute("data-item-id") || "";
      const enabled = Boolean(sw.checked);
      if (!itemId) return;

      sw.disabled = true;
      try {
        await apiRequest("/api/parent/item-permission", {
          method: "POST",
          body: { childId: child.id, itemSource, itemId, enabled },
        });
        if (!state.activeChildDetails) {
          state.activeChildDetails = {
            child,
            devices: [],
            todayTasks: [],
            permMap: new Map(),
            recentEvents: [],
          };
        }
        state.activeChildDetails.permMap.set(`${itemSource}:${itemId}`, enabled);
        showToast(enabled ? `تمت إتاحة المحتوى لملف ${child.name}.` : `تم إخفاء المحتوى عن ${child.name}.`);
      } catch (err) {
        sw.checked = !enabled;
        showToast(err.message || "تعذر تحديث الصلاحية.", true);
      } finally {
        sw.disabled = false;
      }
    };

    document.getElementById("familyLibraryList")?.addEventListener("change", handlePermSwitch);

    // Google Drive 1-Click OAuth Connect Card actions
    document.getElementById("driveConnectCard")?.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.getAttribute("data-action");

      if (action === "toggle-why-drive") {
        state.showWhyDrive = !state.showWhyDrive;
        renderDriveConnectCard();
        return;
      }

      if (action === "open-drive-manual") {
        setDriveSheetMode("folder");
        openDialog(document.getElementById("driveModal"));
        document.getElementById("driveFolderUrlInput")?.focus();
        return;
      }

      if (action === "drive-oauth-start") {
        triggerHaptic("light");
        btn.disabled = true;
        try {
          const res = await apiRequest("/api/parent/drive/oauth/start");
          if (res && res.ok && res.authUrl) {
            if (window.Telegram?.WebApp?.openLink) {
              window.Telegram.WebApp.openLink(res.authUrl);
            } else {
              window.open(res.authUrl, "_blank", "noopener");
            }
            showToast("أكمل تسجيل الدخول في المتصفح ثم اضغط «تحديث حالة الربط».");
          } else {
            showToast(res?.message || "الربط التلقائي غير مفعّل حالياً.", true);
          }
        } catch (err) {
          showToast(err.message || "تعذر بدء ربط جوجل درايف.", true);
        } finally {
          btn.disabled = false;
        }
        return;
      }

      if (action === "drive-oauth-refresh") {
        triggerHaptic("light");
        btn.disabled = true;
        try {
          const status = await apiRequest("/api/parent/drive/oauth/status");
          state.driveOAuth = normalizeDriveOAuth(status);
          renderDriveConnectCard();
          if (state.driveOAuth.connected) {
            showToast("تم ربط حساب جوجل درايف بنجاح.");
            await loadBootstrap(true, { silent: true });
          } else {
            showToast("الحساب غير متصل بعد. أكمل تسجيل الدخول ثم أعد التحديث.");
          }
        } catch (err) {
          showToast(err.message || "تعذر تحديث حالة الربط.", true);
        } finally {
          btn.disabled = false;
        }
        return;
      }

      if (action === "drive-sync-auto") {
        triggerHaptic("light");
        btn.disabled = true;
        try {
          const res = await apiRequest("/api/parent/drive-sync", {
            method: "POST",
            body: { role: "ROOT" },
          });
          const importedCount = Number(res.importedCount ?? res.syncedCount ?? 0);
          showToast(
            importedCount > 0
              ? `تمت مزامنة ${toArabicDigits(importedCount)} مادة من جوجل درايف.`
              : "تمت مزامنة المكتبة بنجاح.",
          );
          await loadBootstrap(true, { silent: true });
        } catch (err) {
          showToast(err.message || "تعذر مزامنة مجلدات جوجل درايف حالياً.", true);
        } finally {
          btn.disabled = false;
        }
        return;
      }

      if (action === "drive-oauth-disconnect") {
        openConfirmDialog(
          "فصل حساب جوجل درايف",
          "سيتم فصل الربط التلقائي بحساب جوجل درايف، ويمكنك إعادة الربط في أي وقت.",
          async () => {
            try {
              await apiRequest("/api/parent/drive/oauth/disconnect", {
                method: "POST",
              });
              state.driveOAuth = {
                ...state.driveOAuth,
                connected: false,
                googleEmail: null,
              };
              renderDriveConnectCard();
              showToast("تم فصل حساب جوجل درايف.");
              await loadBootstrap(true, { silent: true });
            } catch (err) {
              showToast(err.message || "تعذر فصل حساب جوجل درايف.", true);
            }
          },
        );
      }
    });

    // DriveSheet: Close / Mode Switch / Folder Sync / Single File
    document.getElementById("btnCloseDriveModal")?.addEventListener("click", () => {
      closeDialog(document.getElementById("driveModal"));
    });

    document.getElementById("driveSheetModeSwitch")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-drive-mode]");
      if (!btn) return;
      setDriveSheetMode(btn.getAttribute("data-drive-mode"));
    });

    document.getElementById("driveSyncForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const urlInput = document.getElementById("driveFolderUrlInput");
      const roleSelect = document.getElementById("driveRoleSelect");
      const driveUrlOrId = String(urlInput?.value || "").trim();
      const role = String(roleSelect?.value || "ROOT");
      if (!driveUrlOrId) return;

      const btn = document.getElementById("btnSubmitDriveSync");
      if (btn) btn.disabled = true;
      try {
        const res = await apiRequest("/api/parent/drive-sync", {
          method: "POST",
          body: { driveUrlOrId, role },
        });
        if (urlInput) urlInput.value = "";
        closeDialog(document.getElementById("driveModal"));
        const importedCount = Number(res.importedCount ?? res.syncedCount ?? 0);
        showToast(
          importedCount > 0
            ? `تم ربط المجلد ومزامنة ${toArabicDigits(importedCount)} مادة.`
            : "تم ربط مجلد جوجل درايف بنجاح.",
        );
        await loadBootstrap(true);
      } catch (err) {
        showToast(err.message || "تعذر قراءة مجلد جوجل درايف. تأكد من فتح مشاركة الرابط.", true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.getElementById("addLibraryItemForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const itemKind = String(document.getElementById("libItemKind")?.value || "VIDEO");
      const category = String(document.getElementById("libItemCategory")?.value || "عام");
      const titleInput = document.getElementById("libItemTitle");
      const channelInput = document.getElementById("libItemChannel");
      const urlInput = document.getElementById("libItemDriveUrl");

      const title = String(titleInput?.value || "").trim();
      const channelTitle = String(channelInput?.value || "").trim();
      const driveUrlOrId = String(urlInput?.value || "").trim();
      if (!title || !driveUrlOrId) return;

      const btn = document.getElementById("btnAddLibraryItem");
      if (btn) btn.disabled = true;
      try {
        await apiRequest("/api/parent/library-item", {
          method: "POST",
          body: {
            itemKind,
            title,
            category,
            ...(channelTitle ? { channelTitle } : {}),
            driveUrlOrId,
          },
        });
        if (titleInput) titleInput.value = "";
        if (channelInput) channelInput.value = "";
        if (urlInput) urlInput.value = "";
        closeDialog(document.getElementById("driveModal"));
        showToast(`تمت إضافة ${title} للمكتبة.`);
        await loadBootstrap(true);
      } catch (err) {
        showToast(err.message || "تعذر إضافة المادة.", true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    // Tab 4 (Pair): 6-Digit Pairing
    document.getElementById("pairingForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const child = getActiveChild();
      if (!child) {
        showToast("يرجى إنشاء ملف طفل أولاً.", true);
        return;
      }
      const input = document.getElementById("pairingCodeInput");
      const cleanedRaw = String(input?.value || "").replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\u061C\uFEFF]/g, "");
      const digitsOnly = normalizeDigits(cleanedRaw).replace(/\D+/g, "");
      if (digitsOnly.length !== 6) {
        showToast("أدخل رمز الربط المكوّن من 6 أرقام.", true);
        input?.focus();
        return;
      }
      const btn = document.getElementById("btnSubmitPair");
      if (btn) btn.disabled = true;
      try {
        await apiRequest("/api/parent/pair", {
          method: "POST",
          body: { childId: child.id, code: digitsOnly },
        });
        if (input) input.value = "";
        showToast(`تم ربط جهاز ${child.name} بنجاح.`);
        await selectActiveChild(child.id);
      } catch (err) {
        showToast(err.message || "تعذر ربط الجهاز، تأكد من صلاحية الرمز.", true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    // Tab 3 (Devices): Smart /install Child Device Link
    document.getElementById("btnSendInstallLink")?.addEventListener("click", () => {
      const urlToShare = safeUrl(state.installUrl, `${window.location.origin}/install`);
      shareViaTelegram(
        urlToShare,
        "افتح هذا الرابط على جهاز الطفل لتثبيت شاشة حدائق بخطوة واحدة:",
      );
    });

    document.getElementById("btnCopyInstallUrl")?.addEventListener("click", async () => {
      const urlToCopy = safeUrl(state.installUrl, `${window.location.origin}/install`);
      try {
        await navigator.clipboard.writeText(urlToCopy);
        showToast("تم نسخ رابط تثبيت جهاز الطفل.");
      } catch {
        showToast(urlToCopy);
      }
    });

    // Tab 5 (Owner Content Studio): Form & Items Management
    document.getElementById("studioItemKind")?.addEventListener("change", () => {
      syncStudioKindFields();
    });

    document.getElementById("btnStudioCancelEdit")?.addEventListener("click", () => {
      resetStudioForm();
    });

    document.getElementById("btnStudioRefresh")?.addEventListener("click", () => {
      loadOwnerStoreItems();
    });

    document.getElementById("studioItemForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!state.isPlatformOwner) return;

      const itemKind = String(document.getElementById("studioItemKind")?.value || "VIDEO").toUpperCase();
      const title = String(document.getElementById("studioItemTitle")?.value || "").trim();
      const subtitle = String(document.getElementById("studioItemSubtitle")?.value || "").trim();
      const description = String(document.getElementById("studioItemDescription")?.value || "").trim();
      const category = String(document.getElementById("studioItemCategory")?.value || "").trim() || "عام";
      const ageRange = String(document.getElementById("studioItemAgeRange")?.value || "").trim() || "4–12 سنة";
      const coverUrl = String(document.getElementById("studioItemCoverUrl")?.value || "").trim();

      if (!title) {
        showToast("عنوان العنصر مطلوب.", true);
        document.getElementById("studioItemTitle")?.focus();
        return;
      }

      const body = {
        ...(state.studioEditingId ? { id: state.studioEditingId } : {}),
        itemKind,
        title,
        subtitle,
        description,
        category,
        ageRange,
        ...(coverUrl ? { coverUrl } : {}),
      };

      if (itemKind === "VIDEO") {
        const rawVideo = String(document.getElementById("studioStreamUrl")?.value || "").trim();
        const driveId = extractDriveFileIdFromInput(rawVideo);
        if (driveId) {
          body.driveFileId = driveId;
          body.streamUrl = "";
        } else if (rawVideo) {
          body.streamUrl = rawVideo;
          body.driveFileId = null;
        }
      } else if (itemKind === "STORY") {
        const rawPdf = String(document.getElementById("studioPdfUrl")?.value || "").trim();
        const driveId = extractDriveFileIdFromInput(rawPdf);
        if (driveId) {
          body.driveFileId = driveId;
          body.pdfUrl = "";
        } else if (rawPdf) {
          body.pdfUrl = rawPdf;
          body.driveFileId = null;
        }
      } else if (itemKind === "GAME") {
        const rawGame = String(document.getElementById("studioGameUrl")?.value || "").trim();
        if (rawGame) {
          body.gameUrl = rawGame;
        }
      } else if (itemKind === "TASK_PACK") {
        const rawLines = String(document.getElementById("studioTasksText")?.value || "")
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean);
        if (!rawLines.length) {
          showToast("أدخل مهمة واحدة على الأقل (مهمة في كل سطر).", true);
          document.getElementById("studioTasksText")?.focus();
          return;
        }
        body.tasks = rawLines.slice(0, 48).map((line) => ({
          id: randomLocalTaskId(),
          title: line,
          icon: "book",
          days: ALL_WEEKDAYS,
        }));
      }

      const saveBtn = document.getElementById("btnStudioSave");
      if (saveBtn) saveBtn.disabled = true;
      try {
        const res = await apiRequest("/api/admin/store/upsert", {
          method: "POST",
          body,
        });
        showToast(res?.created ? "تمت إضافة العنصر للمتجر الرسمي." : "تم حفظ تعديلات العنصر.");
        resetStudioForm();
        await loadOwnerStoreItems();
        await loadBootstrap(true, { silent: true });
      } catch (err) {
        showToast(err.message || "تعذر حفظ العنصر في المتجر الرسمي.", true);
      } finally {
        if (saveBtn) saveBtn.disabled = false;
      }
    });

    document.getElementById("studioItemsList")?.addEventListener("click", async (e) => {
      const editBtn = e.target.closest('[data-action="studio-edit"]');
      if (editBtn) {
        const itemId = editBtn.getAttribute("data-item-id") || "";
        const item = state.studioItems.find((it) => String(it.id) === itemId);
        if (item) populateStudioFormForEdit(item);
        return;
      }

      const toggleBtn = e.target.closest('[data-action="studio-toggle"]');
      if (toggleBtn) {
        const itemId = toggleBtn.getAttribute("data-item-id") || "";
        const nextPublished = toggleBtn.getAttribute("data-next-published") === "true";
        if (!itemId) return;
        triggerHaptic("light");
        toggleBtn.disabled = true;
        try {
          const res = await apiRequest("/api/admin/store/toggle", {
            method: "POST",
            body: { itemId, isPublished: nextPublished },
          });
          if (res?.item) {
            state.studioItems = state.studioItems.map((it) =>
              String(it.id) === itemId ? res.item : it,
            );
          } else {
            await loadOwnerStoreItems();
          }
          renderStudioItems();
          showToast(nextPublished ? "تم نشر العنصر في المتجر الرسمي." : "تم إخفاء العنصر من المتجر الرسمي.");
          await loadBootstrap(true, { silent: true });
        } catch (err) {
          showToast(err.message || "تعذر تحديث حالة النشر.", true);
          toggleBtn.disabled = false;
        }
      }
    });

    // Tab 4 (Pair): Unlink Device
    document.getElementById("linkedDevicesList")?.addEventListener("click", (e) => {
      const btn = e.target.closest('[data-action="unlink-device"]');
      if (!btn) return;
      const child = getActiveChild();
      const deviceId = btn.getAttribute("data-device-id");
      if (!child || !deviceId) return;

      openConfirmDialog(
        "إلغاء ربط الجهاز",
        `سيحتاج جهاز ${child.name} إلى رمز ربط جديد لإعادة الاتصال.`,
        async () => {
          try {
            await apiRequest("/api/parent/unlink", {
              method: "POST",
              body: { childId: child.id, deviceId },
            });
            showToast("تم إلغاء ربط الجهاز.");
            await selectActiveChild(child.id);
          } catch (err) {
            showToast(err.message || "تعذر إلغاء ربط الجهاز.", true);
          }
        },
      );
    });
  }

  /* -------------------- Startup -------------------- */

  function init() {
    state.initData = detectTelegramInitData();
    initTelegramBackButton();
    hydratePhosphorIcons();

    const params = new URLSearchParams(window.location.search);
    const reqChild = params.get("child");
    if (reqChild && reqChild.trim()) {
      state.requestedChildId = reqChild.trim();
    }

    const mapped = mapUrlTabToMain(params.get("tab"));
    if (mapped.libView) {
      state.libraryView = mapped.libView;
    }
    if (mapped.openStudio) {
      state.requestedOwnerStudio = true;
    }
    activateMainTab(mapped.tab, false, false);

    applyHelpHintsPref(loadHelpHintsPref());
    bindEvents();
    syncOwnerStudioVisibility();
    syncStudioKindFields();
    renderKidInstallInfo();
    loadBootstrap(false);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
