(() => {
  "use strict";

  const ALL_WEEKDAYS = ["sat", "sun", "mon", "tue", "wed", "thu", "fri"];

  const TASK_ICONS = {
    bed: { label: "ترتيب السرير", src: "/assets/tasks/bed.png" },
    pray: { label: "الصلاة والأذكار", src: "/assets/tasks/pray.png" },
    book: { label: "قراءة ومطالعة", src: "/assets/tasks/book.png" },
    tidy: { label: "ترتيب الغرفة والألعاب", src: "/assets/tasks/tidy.png" },
    help: { label: "مساعدة الأهل", src: "/assets/tasks/help.png" },
    water: { label: "سقي النبات والعناية", src: "/assets/tasks/water.png" },
    care: { label: "النظافة الشخصية", src: "/assets/tasks/care.png" },
  };

  const EVENT_LABELS_AR = {
    task_done: "🌱 أنجز مهمة يومية",
    task_undone: "↩️ تراجع عن تأشير مهمة",
    watched: "🎬 شاهد مقطعاً مرئياً",
    story_read: "📖 قرأ قصة مصورة",
    game_played: "🎮 لعب لعبة تفاعلية",
  };

  const KIND_LABELS_AR = {
    GAME: "🎮 لعبة تفاعلية",
    STORY: "📖 قصة مصورة",
    VIDEO_CHANNEL: "🎬 قناة مقاطع",
    VIDEO: "🎬 مقطع مرئي",
    CHANNEL_LOGO: "🏷 شعار قناة",
  };

  const state = {
    initData: "",
    family: null,
    children: [],
    activeChildId: null,
    activeChildDetails: null, // { child, devices, todayTasks, itemPermissions, recentEvents }
    storeCatalog: [],
    familyChannels: [],
    familyItems: [],
    kidAppUrl: `${window.location.origin}/kid/`,
    activeTab: "kids",
    storeFilter: "ALL",
    selectedTaskIcon: "pray",
    modalMode: "create", // 'create' | 'edit'
    modalSelectedColor: "#FF7A9C",
    confirmCallback: null,
    toastTimer: null,
  };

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

  const ARABIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
  function toArabicDigits(value) {
    return String(value ?? "").replace(/[0-9]/g, (d) => ARABIC_DIGITS[Number(d)]);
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
      return new Intl.DateTimeFormat("ar-SA", {
        month: "short",
        day: "numeric",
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
    // Versions 1..5 ECC Level L (single RS block)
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
      // Byte mode overhead: 4 bits mode + 8 bits len + 4 bits terminator = 2 bytes max
      if (utf8.length + 2 <= VERSIONS[v].dataBytes) {
        spec = VERSIONS[v];
        break;
      }
    }
    if (!spec) {
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="رابط شاشة الطفل"><rect width="64" height="64" rx="8" fill="#E6F4EC"/><text x="32" y="37" text-anchor="middle" font-size="14" fill="#1D6F4A">حدائق</text></svg>`;
    }

    // Build bit stream: Byte mode (0100) + 8-bit length + bytes + terminator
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

    // GF(256) with primitive polynomial 0x11d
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

    // Generator polynomial of degree ecBytes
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

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }

    // Alignment patterns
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

    // Reserve format info & dark module
    for (let i = 0; i < 9; i++) {
      if (!reserved[8][i]) reserved[8][i] = true;
      if (!reserved[i][8]) reserved[i][8] = true;
    }
    for (let i = 0; i < 8; i++) {
      reserved[8][size - 1 - i] = true;
      reserved[size - 1 - i][8] = true;
    }
    setFunc(size - 8, 8, true);

    // Place data bits in 2-col zigzag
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
            // Mask 0: (r + c) % 2 === 0
            if ((r + c) % 2 === 0) bit ^= 1;
            matrix[r][c] = bit;
          }
        }
      }
      upward = !upward;
    }

    // Format Info: ECC Level L (01) + Mask 0 (000) => data5 = 0b01000 = 8
    const data5 = 0b01000;
    let bch = data5 << 10;
    for (let i = 14; i >= 10; i--) {
      if ((bch >> i) & 1) bch ^= 0x537 << (i - 10);
    }
    const fmt = ((data5 << 10) | bch) ^ 0x5412;
    const fBit = (idx) => (fmt >> idx) & 1;

    // Top-left format bits (MSB 14 down to 0)
    const tlRowCols = [0, 1, 2, 3, 4, 5, 7, 8];
    for (let i = 0; i < 8; i++) matrix[8][tlRowCols[i]] = fBit(14 - i);
    const tlColRows = [7, 5, 4, 3, 2, 1, 0];
    for (let i = 0; i < 7; i++) matrix[tlColRows[i]][8] = fBit(6 - i);

    // Bottom-left & top-right format bits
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

    return `<svg viewBox="0 0 ${viewSize} ${viewSize}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" role="img" aria-label="رمز المسح الضوئي لفتح شاشة الطفل"><rect width="${viewSize}" height="${viewSize}" fill="#FFFFFF"/><path d="${pathD}" fill="#1D2D22"/></svg>`;
  }

  /* -------------------- Telegram InitData & API Layer -------------------- */

  function detectTelegramInitData() {
    const tg = window.Telegram && window.Telegram.WebApp;
    if (tg) {
      try {
        tg.ready();
        tg.expand();
      } catch {
        // ignore WebApp UI setup issues
      }
      if (typeof tg.initData === "string" && tg.initData.trim()) {
        sessionStorage.setItem("hadaiq_tg_init_data", tg.initData.trim());
        return tg.initData.trim();
      }
    }

    // Check URL hash (#tgWebAppData=...)
    if (window.location.hash && window.location.hash.length > 1) {
      const hashParams = new URLSearchParams(window.location.hash.slice(1));
      const hashData = hashParams.get("tgWebAppData");
      if (hashData && hashData.trim()) {
        sessionStorage.setItem("hadaiq_tg_init_data", hashData.trim());
        return hashData.trim();
      }
    }

    // Check URL query (?initData=...)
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
          ? "يرجى فتح بوابة ولي الأمر من داخل محادثة بوت «حدائق» في تيليجرام للتحقق الآمن من هويتك."
          : `تعذر إتمام الطلب حالياً (رمز الحالة ${toArabicDigits(res.status)}).`);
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
    };

    const confirmed = parseJsonSafe(raw.confirmed ?? raw.confirmed_json, {});
    const rawMessages = parseJsonSafe(raw.messages ?? raw.messages_json, []);
    const messages = Array.isArray(rawMessages) ? rawMessages : [];

    return {
      id: String(raw.id),
      name: String(raw.name || "طفلي"),
      color: String(raw.color || "#FF7A9C"),
      places,
      tasks,
      rules,
      confirmed: confirmed && typeof confirmed === "object" ? confirmed : {},
      messages,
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
    // Family items are visible to family kids unless explicitly hidden;
    // Official Store items default to visible if starter or enabled_by_default, else false/installable
    if (source === "FAMILY") return true;
    return Boolean(itemObj && (itemObj.is_starter || itemObj.enabledByDefault));
  }

  /* -------------------- UI Feedback Helpers -------------------- */

  function showToast(message, isError = false) {
    const host = document.getElementById("toastHost");
    if (!host) return;
    if (state.toastTimer) clearTimeout(state.toastTimer);
    host.innerHTML = `<div class="toast-bubble${isError ? " is-error" : ""}">${escapeHtml(message)}</div>`;
    state.toastTimer = setTimeout(() => {
      host.innerHTML = "";
    }, 3600);
  }

  function setStatusBanner(message, isError = false) {
    const banner = document.getElementById("statusBanner");
    if (!banner) return;
    if (!message) {
      banner.hidden = true;
      banner.textContent = "";
      banner.classList.remove("is-error");
      return;
    }
    banner.hidden = false;
    banner.classList.toggle("is-error", Boolean(isError));
    banner.textContent = message;
  }

  function openConfirmDialog(title, message, onConfirm) {
    const modal = document.getElementById("confirmModal");
    const titleEl = document.getElementById("confirmModalTitle");
    const msgEl = document.getElementById("confirmModalMessage");
    if (!modal || !titleEl || !msgEl) return;
    titleEl.textContent = title;
    msgEl.textContent = message;
    state.confirmCallback = onConfirm;
    if (typeof modal.showModal === "function") {
      modal.showModal();
    } else {
      modal.setAttribute("open", "");
    }
  }

  function closeDialog(modal) {
    if (!modal) return;
    if (typeof modal.close === "function" && modal.open) {
      modal.close();
    } else {
      modal.removeAttribute("open");
    }
  }

  /* -------------------- Data Loading -------------------- */

  async function loadBootstrap(preserveChildId = true) {
    setStatusBanner("جاري تحميل حديقة عائلتك...", false);
    try {
      const data = await apiRequest("/api/parent/bootstrap");
      state.family = data.family || null;
      state.children = Array.isArray(data.children)
        ? data.children.map(normalizeChildRecord).filter(Boolean)
        : [];
      state.storeCatalog = Array.isArray(data.storeCatalog) ? data.storeCatalog : [];
      state.familyChannels = Array.isArray(data.familyChannels) ? data.familyChannels : [];
      state.familyItems = Array.isArray(data.familyItems) ? data.familyItems : [];
      if (typeof data.kidAppUrl === "string" && data.kidAppUrl.trim()) {
        state.kidAppUrl = data.kidAppUrl.trim();
      }

      setStatusBanner("", false);
      renderHeaderAndKidLink();

      if (state.children.length > 0) {
        const stillExists =
          preserveChildId &&
          state.activeChildId &&
          state.children.some((c) => c.id === state.activeChildId);
        const nextChildId = stillExists ? state.activeChildId : state.children[0].id;
        await selectActiveChild(nextChildId);
      } else {
        state.activeChildId = null;
        state.activeChildDetails = null;
        renderAllPanels();
      }
    } catch (err) {
      setStatusBanner(err.message || "تعذر الاتصال بالخادم.", true);
      renderHeaderAndKidLink();
      renderAllPanels();
    }
  }

  async function selectActiveChild(childId) {
    state.activeChildId = childId;
    renderChildPills();
    try {
      const detail = await apiRequest(`/api/parent/children/${encodeURIComponent(childId)}`);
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
        devices: [],
        todayTasks: [],
        permMap: new Map(),
        recentEvents: [],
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

  function renderHeaderAndKidLink() {
    const famLabel = document.getElementById("familyTitleLabel");
    if (famLabel && state.family && state.family.title) {
      famLabel.textContent = `${state.family.title} · مجاناً وبلا إعلانات`;
    }

    const cleanKidUrl = safeUrl(state.kidAppUrl, `${window.location.origin}/kid/`);
    const urlDisplay = document.getElementById("kidAppUrlDisplay");
    if (urlDisplay) urlDisplay.textContent = cleanKidUrl;
    const previewLink = document.getElementById("btnPreviewKidApp");
    if (previewLink) previewLink.setAttribute("href", cleanKidUrl);

    const qrWrap = document.getElementById("kidQrContainer");
    if (qrWrap) {
      qrWrap.innerHTML = buildQrSvg(cleanKidUrl);
    }

    renderChildPills();
  }

  function renderChildPills() {
    const container = document.getElementById("childPillsContainer");
    if (!container) return;

    if (!state.children.length) {
      container.innerHTML = `<span class="card-subtitle">أضف ملف طفلك الأول للبدء</span>`;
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
    const childName = child ? child.name : "طفلي";

    for (const el of document.querySelectorAll(".active-child-inline")) {
      el.textContent = childName;
    }

    renderTab1KidsAndPairing(child);
    renderTab2ControlsAndQuota(child);
    renderTab3StoreCatalog(child);
    renderTab4DriveAndLibrary(child);
    renderTab5TasksAndLedger(child);
  }

  function renderTab1KidsAndPairing(child) {
    const avatarEl = document.getElementById("activeChildAvatar");
    const nameEl = document.getElementById("activeChildNameHeading");
    const metaEl = document.getElementById("activeChildMetaSubtitle");
    const pairTargetEl = document.getElementById("pairTargetChildName");
    const editBtn = document.getElementById("btnEditChild");
    const delBtn = document.getElementById("btnDeleteChild");
    const pairSubmitBtn = document.getElementById("btnSubmitPair");

    if (!child) {
      if (avatarEl) {
        avatarEl.textContent = "🌱";
        avatarEl.style.background = "#E6F4EC";
      }
      if (nameEl) nameEl.textContent = "لا يوجد ملف طفل بعد";
      if (metaEl) metaEl.textContent = "اضغط «طفل جديد» في الأعلى لإنشاء ملف طفلك في ثوانٍ.";
      if (pairTargetEl) pairTargetEl.textContent = "طفلك";
      if (editBtn) editBtn.disabled = true;
      if (delBtn) delBtn.disabled = true;
      if (pairSubmitBtn) pairSubmitBtn.disabled = true;
    } else {
      const firstLetter = Array.from(child.name.trim())[0] || "ط";
      const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(child.color) ? child.color : "#FF7A9C";
      if (avatarEl) {
        avatarEl.textContent = firstLetter;
        avatarEl.style.background = safeColor;
      }
      if (nameEl) nameEl.textContent = child.name;
      const enabledTabsCount = ["watch", "stories", "games", "seeds"].filter(
        (k) => child.places[k] !== false,
      ).length;
      if (metaEl) {
        metaEl.textContent = `${toArabicDigits(enabledTabsCount)} أقسام مفعّلة · الحصة اليومية ${toArabicDigits(child.rules.quota_min.day)} دقيقة`;
      }
      if (pairTargetEl) pairTargetEl.textContent = `«${child.name}»`;
      if (editBtn) editBtn.disabled = false;
      if (delBtn) delBtn.disabled = state.children.length <= 1;
      if (pairSubmitBtn) pairSubmitBtn.disabled = false;
    }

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
      listEl.innerHTML = `<div class="empty-state">لا يوجد جهاز مرتبط حالياً بملف ${escapeHtml(child ? child.name : "الطفل")}. افتح شاشة الطفل على التابلت وأدخل الرمز المكون من ٦ أرقام أعلاه.</div>`;
      return;
    }

    listEl.innerHTML = activeDevices
      .map((dev) => {
        const deviceId = String(dev.device_id || dev.deviceId || "");
        const label = String(dev.device_label || dev.deviceLabel || "جهاز الطفل اللوحي");
        const lastSeen = formatArabicDateTime(dev.last_seen_at || dev.lastSeenAt || dev.linked_at);
        return `<div class="list-row-item">
          <div class="row-main">
            <div class="row-text">
              <span class="row-title">📟 ${escapeHtml(label)}</span>
              <span class="row-meta">آخر اتصال: ${escapeHtml(lastSeen)}</span>
            </div>
          </div>
          <div class="row-actions">
            <button type="button" class="btn-danger-ghost btn-sm" data-action="unlink-device" data-device-id="${escapeHtml(deviceId)}">
              إلغاء الربط
            </button>
          </div>
        </div>`;
      })
      .join("");
  }

  function renderTab2ControlsAndQuota(child) {
    const placeKeys = ["watch", "stories", "games", "seeds"];
    for (const key of placeKeys) {
      const input = document.getElementById(`sw-place-${key}`);
      if (!input) continue;
      input.disabled = !child;
      input.checked = child ? child.places[key] !== false : true;
    }

    const dayMin = child ? child.rules.quota_min.day : 90;
    const quotaVal = document.getElementById("quotaMinutesValue");
    const quotaRange = document.getElementById("quotaRangeInput");
    const saveQuotaBtn = document.getElementById("btnSaveQuota");
    if (quotaVal) quotaVal.textContent = toArabicDigits(dayMin);
    if (quotaRange) {
      quotaRange.value = String(dayMin);
      quotaRange.disabled = !child;
    }
    if (saveQuotaBtn) saveQuotaBtn.disabled = !child;

    highlightQuotaChip(dayMin);

    const msgBox = document.getElementById("recentMessagesPreview");
    if (!msgBox) return;
    const msgs = child && Array.isArray(child.messages) ? child.messages.slice(-2).reverse() : [];
    if (!msgs.length) {
      msgBox.innerHTML = "";
    } else {
      msgBox.innerHTML = msgs
        .map(
          (m) =>
            `<div class="msg-preview-pill">💌 آخر رسالة على شاشة الطفل: «${escapeHtml(m.text)}»</div>`,
        )
        .join("");
    }
  }

  function highlightQuotaChip(minutes) {
    for (const chip of document.querySelectorAll("#quotaPresetsRow .chip-btn")) {
      const val = Number(chip.getAttribute("data-minutes"));
      chip.classList.toggle("is-active", val === Number(minutes));
    }
  }

  function renderTab3StoreCatalog(child) {
    const grid = document.getElementById("storeCatalogGrid");
    if (!grid) return;

    const filtered = state.storeCatalog.filter((item) => {
      if (state.storeFilter === "ALL") return true;
      if (state.storeFilter === "VIDEO") {
        return item.item_kind === "VIDEO_CHANNEL" || item.item_kind === "VIDEO";
      }
      return item.item_kind === state.storeFilter;
    });

    if (!filtered.length) {
      grid.innerHTML = `<div class="empty-state">لا توجد عناصر مطابقة لهذا التصنيف حالياً.</div>`;
      return;
    }

    grid.innerHTML = filtered
      .map((item) => {
        const itemId = String(item.id);
        const enabled = isItemEnabledForChild("STORE", itemId, item);
        const cover = safeUrl(item.cover_url, "/assets/art/garden.jpg");
        const kindLabel = KIND_LABELS_AR[item.item_kind] || "🌱 مادة نافعة";
        const ageRange = String(item.age_range || "٤–١٠ سنوات");
        const category = String(item.category || "عام");
        const desc = String(item.description || item.subtitle || "");

        return `<article class="store-card ${enabled ? "is-enabled" : "is-hidden-item"}">
          <div class="store-cover-wrap">
            <img src="${escapeHtml(cover)}" alt="${escapeHtml(item.title)}" class="store-cover-img" loading="lazy" />
            <div class="store-badges-overlay">
              <span class="badge-kind">${escapeHtml(kindLabel)}</span>
              <span class="badge-age">${escapeHtml(ageRange)}</span>
            </div>
          </div>
          <div class="store-card-body">
            <span class="store-card-category">${escapeHtml(category)}</span>
            <h3 class="store-card-title">${escapeHtml(item.title)}</h3>
            <p class="store-card-desc">${escapeHtml(desc)}</p>
            <div class="store-card-footer">
              <span class="perm-status-tag ${enabled ? "is-on" : "is-off"}">
                ${enabled ? "✅ متاح لطفلي" : "🚫 مخفي عن طفلي"}
              </span>
              <button
                type="button"
                class="${enabled ? "btn-ghost" : "btn-secondary"} btn-sm"
                data-action="toggle-perm"
                data-source="STORE"
                data-item-id="${escapeHtml(itemId)}"
                data-next-enabled="${enabled ? "false" : "true"}"
                ${!child ? "disabled" : ""}
              >
                ${enabled ? "إخفاء عن طفلي" : "➕ تثبيت لطفلي"}
              </button>
            </div>
          </div>
        </article>`;
      })
      .join("");
  }

  function renderTab4DriveAndLibrary(child) {
    const statusRow = document.getElementById("driveLinkedStatusRow");
    if (statusRow) {
      const fam = state.family || {};
      const pills = [];
      if (fam.drive_root_folder_id) pills.push("🌳 المجلد الرئيسي مرتبط");
      if (fam.drive_videos_folder_id) pills.push("🎬 مجلد المقاطع مرتبط");
      if (fam.drive_stories_folder_id) pills.push("📖 مجلد القصص مرتبط");
      if (fam.drive_games_folder_id) pills.push("🎮 مجلد الألعاب مرتبط");
      statusRow.innerHTML = pills.length
        ? pills.map((p) => `<span class="drive-pill">${escapeHtml(p)}</span>`).join("")
        : `<span class="card-subtitle">لم يُربط مجلد جوجل درايف بعد — يمكنك لصق رابط مجلدك أدناه في أي وقت.</span>`;
    }

    const items = state.familyItems.filter((it) => it && it.item_kind !== "CHANNEL_LOGO");
    const countBadge = document.getElementById("familyItemsCountBadge");
    if (countBadge) {
      countBadge.textContent = `${toArabicDigits(items.length)} مواد`;
    }

    const listEl = document.getElementById("familyLibraryList");
    if (!listEl) return;

    if (!items.length) {
      listEl.innerHTML = `<div class="empty-state">مكتبة العائلة الخاصة فارغة حالياً. يمكنك إرسال مقطع أو كتاب مصور مباشرة إلى البوت في تيليجرام، أو ربط مجلد جوجل درايف أعلاه.</div>`;
      return;
    }

    const channelMap = new Map(
      state.familyChannels.map((ch) => [String(ch.id), String(ch.title || "")]),
    );

    listEl.innerHTML = items
      .map((item) => {
        const itemId = String(item.id);
        const enabled = isItemEnabledForChild("FAMILY", itemId, item);
        const kindLabel = KIND_LABELS_AR[item.item_kind] || "📄 ملف عائلي";
        const chTitle = item.channel_id ? channelMap.get(String(item.channel_id)) : "";
        const sourceLabel =
          item.source_mode === "GOOGLE_DRIVE" ? "جوجل درايف" : "مرفوع عبر البوت";
        const metaParts = [kindLabel, item.category || "عام", chTitle, sourceLabel].filter(Boolean);

        return `<div class="list-row-item">
          <div class="row-main">
            <div class="row-text">
              <span class="row-title">${escapeHtml(item.title)}</span>
              <span class="row-meta">${escapeHtml(metaParts.join(" · "))}</span>
            </div>
          </div>
          <div class="row-actions">
            <span class="perm-status-tag ${enabled ? "is-on" : "is-off"}">
              ${enabled ? "✅ متاح" : "🚫 مخفي"}
            </span>
            <button
              type="button"
              class="${enabled ? "btn-ghost" : "btn-secondary"} btn-sm"
              data-action="toggle-perm"
              data-source="FAMILY"
              data-item-id="${escapeHtml(itemId)}"
              data-next-enabled="${enabled ? "false" : "true"}"
              ${!child ? "disabled" : ""}
            >
              ${enabled ? "إخفاء" : "➕ إتاحة لطفلي"}
            </button>
          </div>
        </div>`;
      })
      .join("");
  }

  function renderTab5TasksAndLedger(child) {
    const checklistEl = document.getElementById("todayTasksChecklist");
    const sproutImg = document.getElementById("childSproutImg");
    const progressText = document.getElementById("todayTasksProgressText");
    const pendingBadge = document.getElementById("pendingTasksBadge");

    if (!child) {
      if (checklistEl) {
        checklistEl.innerHTML = `<div class="empty-state">اختر أو أنشئ ملف طفل لإدارة مهامه اليومية.</div>`;
      }
      if (pendingBadge) pendingBadge.hidden = true;
      return;
    }

    const rawToday = (state.activeChildDetails && state.activeChildDetails.todayTasks) || [];
    // Support either array of objects [{ id, title, icon, done, confirmed }] or array of done IDs
    const todayById = new Map();
    for (const entry of rawToday) {
      if (typeof entry === "string") {
        todayById.set(entry, { done: true, confirmed: false });
      } else if (entry && typeof entry === "object" && (entry.id || entry.taskId)) {
        const tid = String(entry.id || entry.taskId);
        todayById.set(tid, {
          done: Boolean(entry.done ?? entry.completed ?? true),
          confirmed: Boolean(entry.confirmed ?? entry.isConfirmed ?? false),
          title: entry.title,
          icon: entry.icon,
        });
      }
    }

    // Also inspect child.confirmed[todayDate] as fallback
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
      const status = todayById.get(t.id);
      const isConfirmed = Boolean((status && status.confirmed) || latestConfirmedSet.has(t.id));
      const isDone = Boolean((status && status.done) || isConfirmed);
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

    const sproutStage =
      tasks.length === 0
        ? 1
        : Math.min(3, Math.max(0, Math.round((confirmedCount / tasks.length) * 3)));
    if (sproutImg) {
      sproutImg.setAttribute("src", `/assets/sprouts/${sproutStage}.png`);
    }
    if (progressText) {
      progressText.textContent = tasks.length
        ? `تأكد اليوم ${toArabicDigits(confirmedCount)} من أصل ${toArabicDigits(tasks.length)} مهام${awaitingConfirmCount ? ` · (${toArabicDigits(awaitingConfirmCount)} بانتظار تأكيدك)` : ""}`
        : "أضف مهام يومية بسيطة أدناه لتبدأ نبتة طفلك بالنمو كل يوم.";
    }

    if (checklistEl) {
      if (!tasks.length) {
        checklistEl.innerHTML = `<div class="empty-state">لم تُضف مهام يومية بعد لملف «${escapeHtml(child.name)}». اختر أيقونة من الأسفل وأضف أول مهمة!</div>`;
      } else {
        checklistEl.innerHTML = tasks
          .map((task) => {
            const meta = TASK_ICONS[task.icon] || TASK_ICONS.pray;
            const st = todayById.get(task.id);
            const isConfirmed = Boolean((st && st.confirmed) || latestConfirmedSet.has(task.id));
            const isDone = Boolean((st && st.done) || isConfirmed);

            let statusText = "⏳ لم يؤشر عليها الطفل بعد اليوم";
            if (isConfirmed) {
              statusText = "✨ مؤكدة من ولي الأمر · أضاءت النبتة!";
            } else if (isDone) {
              statusText = "🌱 أنجزها الطفل وبانتظار تأكيدك وتشجيعك";
            }

            return `<div class="list-row-item ${isDone ? "is-done-task" : ""}">
              <div class="row-main">
                <img src="${escapeHtml(meta.src)}" alt="" class="row-icon-img" width="40" height="40" />
                <div class="row-text">
                  <span class="row-title">${escapeHtml(task.title)}</span>
                  <span class="row-meta">${escapeHtml(statusText)}</span>
                </div>
              </div>
              <div class="row-actions">
                <button
                  type="button"
                  class="${isConfirmed ? "btn-ghost" : "btn-primary"} btn-sm"
                  data-action="confirm-task"
                  data-task-id="${escapeHtml(task.id)}"
                  data-next-on="${isConfirmed ? "false" : "true"}"
                >
                  ${isConfirmed ? "تم التأكيد ✓" : "✅ تأكيد وتشجيع"}
                </button>
                <button
                  type="button"
                  class="btn-danger-ghost btn-sm"
                  data-action="remove-task"
                  data-task-id="${escapeHtml(task.id)}"
                  aria-label="حذف المهمة"
                >
                  حذف
                </button>
              </div>
            </div>`;
          })
          .join("");
      }
    }

    // Recent Events Ledger
    const eventsEl = document.getElementById("recentEventsList");
    if (!eventsEl) return;
    const events = (state.activeChildDetails && state.activeChildDetails.recentEvents) || [];
    if (!events.length) {
      eventsEl.innerHTML = `<div class="empty-state">لا توجد أنشطة مسجلة بعد. سيظهر هنا ما يقرؤه أو يشاهده أو ينجزه طفلك تلقائياً.</div>`;
      return;
    }

    const taskTitleById = new Map(tasks.map((t) => [t.id, t.title]));
    eventsEl.innerHTML = events
      .slice(0, 15)
      .map((ev) => {
        const typeKey = String(ev.event_type || ev.eventType || "");
        const actionLabel = EVENT_LABELS_AR[typeKey] || "🌿 نشاط في الحديقة";
        const rawTarget = String(ev.target_title || ev.targetTitle || ev.target_id || ev.targetId || "");
        const resolvedTarget = taskTitleById.get(rawTarget) || rawTarget;
        const durSec = Number(ev.duration_sec ?? ev.durationSec ?? 0);
        const durText =
          durSec >= 60 ? ` · ${toArabicDigits(Math.round(durSec / 60))} دقيقة` : "";
        const timeText = formatArabicDateTime(ev.occurred_at || ev.occurredAt || ev.created_at);

        return `<div class="list-row-item">
          <div class="row-main">
            <div class="row-text">
              <span class="row-title">${escapeHtml(actionLabel)}${resolvedTarget ? `: «${escapeHtml(resolvedTarget)}»` : ""}</span>
              <span class="row-meta">${escapeHtml(timeText)}${escapeHtml(durText)}</span>
            </div>
          </div>
        </div>`;
      })
      .join("");
  }

  /* -------------------- Tab Switching & Accessibility -------------------- */

  function activateMainTab(tabKey, focusTab = false) {
    const tabs = Array.from(document.querySelectorAll('#mainTablist [role="tab"]'));
    const valid = tabs.some((btn) => btn.getAttribute("data-tab") === tabKey);
    const targetKey = valid ? tabKey : "kids";
    state.activeTab = targetKey;

    for (const btn of tabs) {
      const isSelected = btn.getAttribute("data-tab") === targetKey;
      btn.setAttribute("aria-selected", isSelected ? "true" : "false");
      btn.setAttribute("tabindex", isSelected ? "0" : "-1");
      if (isSelected) {
        if (focusTab) btn.focus();
        try {
          btn.scrollIntoView({ block: "nearest", inline: "nearest" });
        } catch {
          // ignore older scrollIntoView options
        }
      }
    }

    const panelKeys = ["kids", "controls", "store", "drive", "tasks"];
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

  /* -------------------- Child Modal Helpers -------------------- */

  function openChildModal(mode) {
    const modal = document.getElementById("childModal");
    const titleEl = document.getElementById("childModalTitle");
    const nameInput = document.getElementById("childModalNameInput");
    if (!modal || !titleEl || !nameInput) return;

    state.modalMode = mode;
    const child = getActiveChild();
    if (mode === "edit" && child) {
      titleEl.textContent = `تعديل ملف «${child.name}»`;
      nameInput.value = child.name;
      selectModalColor(child.color || "#FF7A9C");
    } else {
      titleEl.textContent = "إضافة ملف طفل جديد";
      nameInput.value = "";
      selectModalColor("#FF7A9C");
    }

    if (typeof modal.showModal === "function") {
      modal.showModal();
    } else {
      modal.setAttribute("open", "");
    }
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

  /* -------------------- Event Listeners -------------------- */

  function bindEvents() {
    // Refresh button
    document.getElementById("btnRefreshAll")?.addEventListener("click", () => {
      loadBootstrap(true);
    });

    // Main 5-Tab bar click + RTL keyboard navigation + beforematch
    const tablist = document.getElementById("mainTablist");
    tablist?.addEventListener("click", (e) => {
      const btn = e.target.closest('[role="tab"]');
      if (!btn) return;
      activateMainTab(btn.getAttribute("data-tab"), false);
    });

    tablist?.addEventListener("keydown", (e) => {
      const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
      const idx = tabs.indexOf(document.activeElement);
      if (idx < 0) return;
      let nextIdx = -1;
      // RTL: ArrowLeft moves forward (next tab), ArrowRight moves backward (previous tab)
      if (e.key === "ArrowLeft") nextIdx = (idx + 1) % tabs.length;
      else if (e.key === "ArrowRight") nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = tabs.length - 1;

      if (nextIdx >= 0) {
        e.preventDefault();
        activateMainTab(tabs[nextIdx].getAttribute("data-tab"), true);
      }
    });

    for (const key of ["kids", "controls", "store", "drive", "tasks"]) {
      document.getElementById(`panel-${key}`)?.addEventListener("beforematch", () => {
        activateMainTab(key, false);
      });
    }

    // Child selector pills
    document.getElementById("childPillsContainer")?.addEventListener("click", (e) => {
      const pill = e.target.closest("[data-child-id]");
      if (!pill) return;
      const cid = pill.getAttribute("data-child-id");
      if (cid && cid !== state.activeChildId) {
        selectActiveChild(cid);
      }
    });

    // Add / Edit / Delete child
    document.getElementById("btnOpenAddChild")?.addEventListener("click", () => {
      openChildModal("create");
    });
    document.getElementById("btnEditChild")?.addEventListener("click", () => {
      openChildModal("edit");
    });
    document.getElementById("btnCloseChildModal")?.addEventListener("click", () => {
      closeDialog(document.getElementById("childModal"));
    });
    document.getElementById("btnCancelChildModal")?.addEventListener("click", () => {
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
          showToast("تم تحديث بيانات ملف الطفل بنجاح.");
          closeDialog(document.getElementById("childModal"));
          await loadBootstrap(true);
        } else {
          const created = await apiRequest("/api/parent/children", {
            method: "POST",
            body: { name, color: state.modalSelectedColor },
          });
          showToast(`تم إنشاء ملف «${name}» بنجاح 🌱`);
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
      openConfirmDialog(
        `حذف ملف «${child.name}»`,
        `هل أنت متأكد من حذف ملف «${child.name}» وإلغاء ربط أجهزته؟ لا يمكن التراجع عن هذا الإجراء.`,
        async () => {
          try {
            await apiRequest(`/api/parent/children/${encodeURIComponent(child.id)}`, {
              method: "DELETE",
            });
            showToast(`تم حذف ملف «${child.name}».`);
            state.activeChildId = null;
            await loadBootstrap(false);
          } catch (err) {
            showToast(err.message || "تعذر حذف ملف الطفل.", true);
          }
        },
      );
    });

    // Confirmation dialog buttons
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

    // 6-digit Pairing Form
    document.getElementById("pairingForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const child = getActiveChild();
      if (!child) {
        showToast("يرجى إنشاء ملف طفل أولاً.", true);
        return;
      }
      const input = document.getElementById("pairingCodeInput");
      const digitsOnly = normalizeDigits(input?.value || "").replace(/\D+/g, "");
      if (digitsOnly.length !== 6) {
        showToast("يرجى إدخال رمز الربط المكوّن من ٦ أرقام كاملة.", true);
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
        showToast(`تم ربط جهاز «${child.name}» بنجاح! 🎉`);
        await selectActiveChild(child.id);
      } catch (err) {
        showToast(err.message || "تعذر ربط الجهاز، تأكد من صلاحية الرمز الظاهر على شاشة الطفل.", true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    // Copy Kid URL
    document.getElementById("btnCopyKidUrl")?.addEventListener("click", async () => {
      const urlToCopy = safeUrl(state.kidAppUrl, `${window.location.origin}/kid/`);
      try {
        await navigator.clipboard.writeText(urlToCopy);
        showToast("تم نسخ رابط شاشة الطفل إلى الحافظة.");
      } catch {
        showToast(urlToCopy);
      }
    });

    // Unlink device (event delegation)
    document.getElementById("linkedDevicesList")?.addEventListener("click", (e) => {
      const btn = e.target.closest('[data-action="unlink-device"]');
      if (!btn) return;
      const child = getActiveChild();
      const deviceId = btn.getAttribute("data-device-id");
      if (!child || !deviceId) return;

      openConfirmDialog(
        "إلغاء ربط الجهاز",
        `هل تريد إلغاء ربط هذا الجهاز بملف «${child.name}»؟ سيحتاج الجهاز إلى رمز ربط جديد لإعادة الاتصال.`,
        async () => {
          try {
            await apiRequest("/api/parent/unlink", {
              method: "POST",
              body: { childId: child.id, deviceId },
            });
            showToast("تم إلغاء ربط الجهاز بنجاح.");
            await selectActiveChild(child.id);
          } catch (err) {
            showToast(err.message || "تعذر إلغاء ربط الجهاز.", true);
          }
        },
      );
    });

    // Tab 2: Instant Child Tab Switches
    document.getElementById("placesSwitchesGrid")?.addEventListener("change", async (e) => {
      const sw = e.target.closest(".toggle-switch[data-place]");
      if (!sw) return;
      const child = getActiveChild();
      if (!child) return;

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
        showToast(nextChecked ? "تم تفعيل القسم على شاشة الطفل." : "تم إخفاء القسم عن شاشة الطفل.");
        renderTab1KidsAndPairing(child);
      } catch (err) {
        sw.checked = !nextChecked;
        showToast(err.message || "تعذر تحديث حالة القسم.", true);
      }
    });

    // Tab 2: Quota slider & presets
    const quotaRange = document.getElementById("quotaRangeInput");
    const quotaVal = document.getElementById("quotaMinutesValue");
    quotaRange?.addEventListener("input", () => {
      const val = Number(quotaRange.value);
      if (quotaVal) quotaVal.textContent = toArabicDigits(val);
      highlightQuotaChip(val);
    });

    document.getElementById("quotaPresetsRow")?.addEventListener("click", (e) => {
      const chip = e.target.closest(".chip-btn[data-minutes]");
      if (!chip || !quotaRange) return;
      const val = Number(chip.getAttribute("data-minutes"));
      quotaRange.value = String(val);
      if (quotaVal) quotaVal.textContent = toArabicDigits(val);
      highlightQuotaChip(val);
    });

    document.getElementById("btnSaveQuota")?.addEventListener("click", async () => {
      const child = getActiveChild();
      if (!child || !quotaRange) return;
      const day = Math.min(180, Math.max(15, Number(quotaRange.value) || 90));
      const nextRules = {
        quota_min: { day, week: day * 6 },
        windows: child.rules?.windows || {},
      };
      const btn = document.getElementById("btnSaveQuota");
      if (btn) btn.disabled = true;
      try {
        await apiRequest(`/api/parent/children/${encodeURIComponent(child.id)}`, {
          method: "PATCH",
          body: { rules: nextRules },
        });
        child.rules = nextRules;
        showToast(`تم ضبط الحصة اليومية إلى ${toArabicDigits(day)} دقيقة.`);
        renderTab1KidsAndPairing(child);
      } catch (err) {
        showToast(err.message || "تعذر حفظ حصة الوقت.", true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    // Tab 2: Encouragement message presets + submit
    document.getElementById("encouragementPresets")?.addEventListener("click", (e) => {
      const chip = e.target.closest(".chip-btn[data-msg]");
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
        showToast(`وصلت بطاقة التشجيع إلى شاشة «${child.name}» 💌`);
        await selectActiveChild(child.id);
      } catch (err) {
        showToast(err.message || "تعذر إرسال بطاقة التشجيع.", true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    // Tab 3: Store filters
    document.getElementById("storeFilterRow")?.addEventListener("click", (e) => {
      const pill = e.target.closest(".filter-pill[data-filter]");
      if (!pill) return;
      state.storeFilter = pill.getAttribute("data-filter") || "ALL";
      for (const p of document.querySelectorAll("#storeFilterRow .filter-pill")) {
        p.classList.toggle("is-active", p === pill);
      }
      renderTab3StoreCatalog(getActiveChild());
    });

    // Tab 3 & Tab 4: Item Permission Toggles (STORE & FAMILY)
    const handlePermToggle = async (e) => {
      const btn = e.target.closest('[data-action="toggle-perm"]');
      if (!btn) return;
      const child = getActiveChild();
      if (!child) return;
      const itemSource = btn.getAttribute("data-source") || "STORE";
      const itemId = btn.getAttribute("data-item-id") || "";
      const enabled = btn.getAttribute("data-next-enabled") === "true";
      if (!itemId) return;

      btn.disabled = true;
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
        showToast(
          enabled
            ? `أصبح المحتوى متاحاً على شاشة «${child.name}» ✅`
            : `تم إخفاء المحتوى عن شاشة «${child.name}».`,
        );
        renderTab3StoreCatalog(child);
        renderTab4DriveAndLibrary(child);
      } catch (err) {
        showToast(err.message || "تعذر تحديث الصلاحية.", true);
        btn.disabled = false;
      }
    };

    document.getElementById("storeCatalogGrid")?.addEventListener("click", handlePermToggle);
    document.getElementById("familyLibraryList")?.addEventListener("click", handlePermToggle);

    // Tab 4: Google Drive Folder Sync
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
        const importedCount = Number(res.importedCount ?? res.syncedCount ?? 0);
        showToast(
          importedCount > 0
            ? `تم ربط المجلد ومزامنة ${toArabicDigits(importedCount)} مادة بنجاح! 📁`
            : "تم ربط مجلد جوجل درايف وتحديث مكتبة العائلة بنجاح! 📁",
        );
        await loadBootstrap(true);
      } catch (err) {
        showToast(err.message || "تعذر قراءة مجلد جوجل درايف. تأكد من فتح مشاركة الرابط للمشاهدة.", true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    // Tab 4: Direct Library Item Add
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
        if (urlInput) urlInput.value = "";
        showToast(`تمت إضافة «${title}» إلى مكتبة العائلة بنجاح!`);
        await loadBootstrap(true);
      } catch (err) {
        showToast(err.message || "تعذر إضافة المادة إلى المكتبة.", true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    // Tab 5: Confirm Task & Remove Task
    document.getElementById("todayTasksChecklist")?.addEventListener("click", async (e) => {
      const confirmBtn = e.target.closest('[data-action="confirm-task"]');
      if (confirmBtn) {
        const child = getActiveChild();
        if (!child) return;
        const taskId = confirmBtn.getAttribute("data-task-id") || "";
        const on = confirmBtn.getAttribute("data-next-on") === "true";
        if (!taskId) return;

        confirmBtn.disabled = true;
        try {
          await apiRequest("/api/parent/confirm-task", {
            method: "POST",
            body: { childId: child.id, taskId, on },
          });
          showToast(
            on
              ? `تم تأكيد المهمة وأضاءت نبتة «${child.name}»! 🌱✨`
              : "تم إلغاء تأكيد المهمة لهذا اليوم.",
          );
          await selectActiveChild(child.id);
        } catch (err) {
          showToast(err.message || "تعذر تحديث تأكيد المهمة.", true);
          confirmBtn.disabled = false;
        }
        return;
      }

      const removeBtn = e.target.closest('[data-action="remove-task"]');
      if (removeBtn) {
        const child = getActiveChild();
        if (!child) return;
        const taskId = removeBtn.getAttribute("data-task-id") || "";
        const nextTasks = child.tasks.filter((t) => t.id !== taskId);
        removeBtn.disabled = true;
        try {
          await apiRequest(`/api/parent/children/${encodeURIComponent(child.id)}`, {
            method: "PATCH",
            body: { tasks: nextTasks },
          });
          showToast("تم حذف المهمة من جدول الطفل.");
          await selectActiveChild(child.id);
        } catch (err) {
          showToast(err.message || "تعذر حذف المهمة.", true);
          removeBtn.disabled = false;
        }
      }
    });

    // Tab 5: 7 Face-Free Task Icons Picker + Add Task Form
    document.getElementById("taskIconsPicker")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".task-icon-choice[data-icon]");
      if (!btn) return;
      const icon = btn.getAttribute("data-icon") || "pray";
      const suggest = btn.getAttribute("data-suggest") || "";
      state.selectedTaskIcon = icon;

      for (const choice of document.querySelectorAll("#taskIconsPicker .task-icon-choice")) {
        const active = choice === btn;
        choice.classList.toggle("is-selected", active);
        choice.setAttribute("aria-checked", active ? "true" : "false");
      }

      const titleInput = document.getElementById("newTaskTitleInput");
      if (titleInput && suggest) {
        titleInput.value = suggest;
      }
    });

    document.getElementById("addTaskForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const child = getActiveChild();
      if (!child) {
        showToast("يرجى اختيار ملف طفل أولاً.", true);
        return;
      }
      const titleInput = document.getElementById("newTaskTitleInput");
      const title = String(titleInput?.value || "").trim();
      if (!title) return;

      const newTask = {
        id: randomLocalTaskId(),
        title,
        icon: TASK_ICONS[state.selectedTaskIcon] ? state.selectedTaskIcon : "pray",
        days: ALL_WEEKDAYS,
      };
      const nextTasks = [...child.tasks, newTask];
      const btn = document.getElementById("btnAddTaskSubmit");
      if (btn) btn.disabled = true;
      try {
        await apiRequest(`/api/parent/children/${encodeURIComponent(child.id)}`, {
          method: "PATCH",
          body: { tasks: nextTasks },
        });
        showToast(`تمت إضافة مهمة «${title}» لجدول «${child.name}» 🌱`);
        await selectActiveChild(child.id);
      } catch (err) {
        showToast(err.message || "تعذر إضافة المهمة.", true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  }

  /* -------------------- Startup -------------------- */

  function init() {
    state.initData = detectTelegramInitData();

    // Deep link tab selection (?tab=store | drive | tasks | controls | kids)
    const initialTab = new URLSearchParams(window.location.search).get("tab");
    if (initialTab) {
      activateMainTab(initialTab, false);
    }

    bindEvents();
    renderHeaderAndKidLink();
    loadBootstrap(false);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
