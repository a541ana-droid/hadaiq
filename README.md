# حدائق · قنوات البيت الآمنة (Hadaiq Family OS `v2.0.0`)

منظومة مفتوحة المصدر ومجانية (`$0.00/شهر`) لبناء بيئة رقمية هادئة، خفيفة، وخالية تماماً من الإعلانات والخوارزميات والوجوه لأجهزة الأطفال اللوحية، بإدارة كاملة عن بُعد عبر **بوت تيليجرام** وتخزين مجاني مباشر عبر **جوجل درايف الخاص بكل عائلة (15 جيجا مجاناً)**.

> **Open-Source Self-Hosted Family OS (`$0/mo`):** A lightweight, ad-free, offline-first media & tasks environment for kids' tablets, managed remotely via Telegram and hosted on Cloudflare Workers + D1 Free Tier with an optional native Android WebView APK built via GitHub Actions.

---

## المبادئ الأساسية والتربوية

1. **لا إعدادات أبوية داخل جهاز الطفل:** جهاز الطفل يعرض فقط رمز إقران من `6` أرقام عند التشغيل الأول؛ كل الإدارة (إخفاء/إظهار التبويبات، الألعاب المسموحة، حصة الوقت، المهام اليومية، وتشجيع الطفل) تتم من جوال ولي الأمر في تيليجرام.
2. **أوفلاين أولاً وخفيف جداً للأجهزة الاقتصادية (أندرويد 7.0+ / 8.1 / آيباد / ويب):**
   - يعمل بلا إنترنت بعد المزامنة الأولى عبر `Service Worker` (`public/sw.js` مع دعم `HTTP Range 206` للفيديو المحفوظ أوفلاين) وطابور أحداث محلي (`IndexedDB`) يرسل إنجاز المهام فور عودة الشبكة.
   - واجهة «سهرة دافئة» (`#17120F` وتباين `16:1` وخط `Readex Pro` محلي بلا استدعاءات خارجية، وصفر `backdrop-filter` أو حركات مستمرة تستنزف المعالج).
3. **التزام بصري وتربوي صارم:**
   - رسوم نباتية وهندسية ومعمارية صافية (**بلا وجوه أو عيون أو شخصيات**).
   - تشجيع هادئ (**نبتة تكبر عند إنجاز المهمة ولا تذبل أبداً عقاباً على الغياب، وبلا عملات أو سلاسل إدمانية أو مقارنة بين الإخوة**).
4. **صفر تكلفة استضافة مهما زاد عدد العائلات:**
   - البوت ولوحة التحكم يعملان على `Cloudflare Workers + D1` المجاني مع عزل تام بين العائلات (`family_id`).
   - الملفات الكبيرة (الفيديوهات والقصص) تُقرأ مباشرة من مجلد جوجل درايف الخاص بكل أسرة دون استهلاك خوادم وسيطة.

## الروابط والمسارات الرئيسية

- **البوابة العامة:** `/` (`public/index.html`)
- **تطبيق الطفل الخفيف (أوفلاين أولاً):** `/kid/` (`public/kid/`)
- **بوابة ولي الأمر (Telegram Mini App):** `/parent/` (`public/parent/`)
- **واجهة التوافق مع تطبيق أندرويد:** `POST /rpc` و`GET /drive/v3/files/:id`

---

## الاستضافة الذاتية المجانية على Cloudflare (`$0/mo`)

يمكن لأي شخص استنساخ هذا المستودع واستضافة نسخته الخاصة بالكامل على الباقة المجانية من Cloudflare:

1. **تثبيت الاعتماديات:**
   ```bash
   bun install
   ```
2. **إنشاء قاعدة بيانات D1 مجانية وتطبيق الجداول:**
   ```bash
   npx wrangler d1 create hadaiq-db
   # انسخ database_id الناتج إلى wrangler.toml ثم نفّذ الترحيلات:
   npx wrangler d1 migrations apply hadaiq-db --remote
   ```
3. **ضبط متغيرات البوت والأسرار (بدون حفظها في الكود):**
   - عدّل `BOT_USERNAME` في `wrangler.toml` إلى اسم بوتك من `@BotFather`.
   - أضف الأسرار عبر `wrangler secret put`:
     ```bash
     npx wrangler secret put TELEGRAM_BOT_TOKEN
     npx wrangler secret put ADMIN_API_KEY
     ```
4. **النشر السحابي المباشر:**
   ```bash
   bun run deploy
   ```

### Self-Hosting on Cloudflare Free Tier (`$0/mo`)

1. Fork or clone this repository and install dependencies with `bun install`.
2. Create a free Cloudflare D1 database (`npx wrangler d1 create hadaiq-db`), update `database_id` in `wrangler.toml`, and apply migrations (`npx wrangler d1 migrations apply hadaiq-db --remote`).
3. Set `BOT_USERNAME` in `wrangler.toml` and upload secrets via `npx wrangler secret put TELEGRAM_BOT_TOKEN`.
4. Deploy with `bun run deploy`.

---

## بناء تطبيق أندرويد (`hadaiq-kid.apk`) عبر GitHub Actions

يحتوي مجلد [`android-app/`](android-app/) على تطبيق أندرويد خفيف (`WebView` بملء الشاشة، دعم كامل للعربية وRTL، تشغيل الوسائط تلقائياً، حفظ أوفلاين، وقفل التنقل على نطاق حدائق فقط).

### خطوات البناء التلقائي لأي مستودع:
1. في مستودعك على GitHub، افتح **Settings → Secrets and variables → Actions → Variables** وأضف:
   - `HADAIQ_BASE_URL`: رابط تطبيق الطفل الخاص بك (مثل `https://your-worker.workers.dev/kid/`). إذا لم يُضبط، يستخدم الرابط الافتراضي.
2. *(اختياري للتوقيع الدائم)* أضف أسرار التوقيع في **Secrets**:
   - `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_PASSWORD`
   - في حال عدم إضافتها، يولّد مسار GitHub Actions مفتاح توقيع تلقائياً لتثبيت ملف `hadaiq-kid.apk` مباشرة على أي جهاز أندرويد.
3. شغّل مسار **Build Android APK** يدوياً من تبويب **Actions** (`workflow_dispatch`) أو ادفع وسماً يبدأ بـ `v` (مثل `v2.0.1`) لإرفاق `hadaiq-kid.apk` تلقائياً في **GitHub Releases**.

### Building the Android APK via GitHub Actions

1. In your forked repository, optionally set the `HADAIQ_BASE_URL` repository variable (`Settings → Secrets and variables → Actions → Variables`) to point to your own `/kid/` URL.
2. Optionally configure release signing secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_PASSWORD`). If omitted, the workflow automatically signs `hadaiq-kid.apk` with a CI sideload keystore so it can be installed directly on Android devices.
3. Trigger **Build Android APK** manually from the **Actions** tab (`workflow_dispatch`) or push a `v*` tag to automatically publish `hadaiq-kid.apk` to GitHub Releases.

---

## أوامر التطوير والاختبار

```bash
bun install
bun run typecheck          # فحص صارم للأنواع (0 أخطاء)
bun test                   # تشغيل اختبارات العزل، الإقران، الأوفلاين، والتصنيف الذكي
bun run build              # حزم الخادم إلى dist/worker.js
npx wrangler deploy        # النشر السحابي المباشر
```
