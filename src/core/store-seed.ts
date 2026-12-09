import type { ChildTaskDef, Env, StoreItemKind, WeekdayKey } from "../types";
import { nowIso } from "./crypto";

const ALL_WEEKDAYS: WeekdayKey[] = ["sat", "sun", "mon", "tue", "wed", "thu", "fri"];
const migratedDatabases = new WeakSet<D1Database>();

const STORE_CATALOG_V2_DDL = `CREATE TABLE IF NOT EXISTS store_catalog_v2 (
  id TEXT PRIMARY KEY,
  item_kind TEXT NOT NULL CHECK (item_kind IN ('GAME', 'STORY', 'VIDEO_CHANNEL', 'VIDEO', 'TASK_PACK')),
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'عام',
  age_range TEXT NOT NULL DEFAULT '٤–١٠ سنوات',
  cover_url TEXT NOT NULL,
  drive_folder_id TEXT,
  drive_file_id TEXT,
  builtin_slug TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}',
  size_kb INTEGER NOT NULL DEFAULT 50,
  is_official INTEGER NOT NULL DEFAULT 1 CHECK (is_official IN (0, 1)),
  is_published INTEGER NOT NULL DEFAULT 1 CHECK (is_published IN (0, 1)),
  created_at TEXT NOT NULL
) STRICT`;

const STORE_CATALOG_DDL = STORE_CATALOG_V2_DDL.replace(
  "store_catalog_v2",
  "store_catalog"
);

const FAMILY_SHARE_PACKS_DDL = `CREATE TABLE IF NOT EXISTS family_share_packs (
  id TEXT PRIMARY KEY,
  share_code TEXT NOT NULL UNIQUE,
  creator_family_id TEXT NOT NULL,
  creator_name TEXT NOT NULL,
  pack_kind TEXT NOT NULL CHECK (pack_kind IN ('VIDEO_CHANNEL', 'VIDEO', 'STORY', 'GAME', 'TASK_PACK')),
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'عام',
  payload_json TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'PRIVATE' CHECK (review_status IN ('PRIVATE', 'PENDING_STORE', 'APPROVED', 'REJECTED')),
  created_at TEXT NOT NULL
) STRICT`;

export async function ensureStoreSchemaMigrated(db: D1Database): Promise<void> {
  if (migratedDatabases.has(db)) {
    return;
  }

  const schemaRes = await db
    .prepare(
      `SELECT name, sql FROM sqlite_master
       WHERE type = 'table' AND name IN ('store_catalog', 'family_share_packs')`
    )
    .all<{ name: string; sql: string | null }>();

  const tables = new Map<string, string>();
  for (const row of schemaRes.results || []) {
    tables.set(row.name, row.sql || "");
  }

  const storeSql = tables.get("store_catalog");
  if (!storeSql) {
    await db.prepare(STORE_CATALOG_DDL).run();
  } else if (!storeSql.includes("'TASK_PACK'")) {
    await db.batch([
      db.prepare(STORE_CATALOG_V2_DDL),
      db.prepare(
        `INSERT OR IGNORE INTO store_catalog_v2 (
          id, item_kind, title, subtitle, description, category, age_range,
          cover_url, drive_folder_id, drive_file_id, builtin_slug,
          payload_json, size_kb, is_official, is_published, created_at
        )
        SELECT
          id, item_kind, title, subtitle, description, category, age_range,
          cover_url, drive_folder_id, drive_file_id, builtin_slug,
          payload_json, size_kb, is_official, is_published, created_at
        FROM store_catalog`
      ),
      db.prepare("DROP TABLE store_catalog"),
      db.prepare("ALTER TABLE store_catalog_v2 RENAME TO store_catalog"),
    ]);
  }

  if (!tables.has("family_share_packs")) {
    await db.batch([
      db.prepare(FAMILY_SHARE_PACKS_DDL),
      db.prepare(
        "CREATE INDEX IF NOT EXISTS idx_family_share_packs_creator ON family_share_packs(creator_family_id, created_at DESC)"
      ),
    ]);
  }

  migratedDatabases.add(db);
}

export interface OfficialStoreSeedItem {
  id: string;
  item_kind: StoreItemKind;
  title: string;
  subtitle: string;
  description: string;
  category: string;
  age_range: string;
  cover_url: string;
  drive_folder_id: string | null;
  drive_file_id: string | null;
  builtin_slug: string | null;
  payload: Record<string, unknown>;
  size_kb: number;
}

export const STARTER_STORE_ITEM_IDS = [
  "story_seed_journey",
  "story_night_lantern",
  "story_rain_valley",
  "game_memory_orchard",
  "game_calm_canvas",
  "game_arabic_garden",
  "game_lantern_tangram",
] as const;

export function buildOfficialStoreItems(
  env: Pick<Env, "OFFICIAL_STORE_VIDEOS_FOLDER_ID">
): OfficialStoreSeedItem[] {
  const videosFolderId = env.OFFICIAL_STORE_VIDEOS_FOLDER_ID?.trim() || null;

  return [
    // 1. Complete Vowelized Illustrated Stories (STORY)
    {
      id: "story_seed_journey",
      item_kind: "STORY",
      title: "رحلة البذرة",
      subtitle: "مِنْ حَبَّةٍ صَغِيرَةٍ فِي التُّرَابِ إِلَى شَجَرَةٍ مُثْمِرَة",
      description:
        "قصة مصوّرة مشكولة بالكامل تتتبع نمو البذرة بالماء والشمس والصبر حتى تصبح شجرة وارفة الظلال.",
      category: "طبيعة وتأمل",
      age_range: "٣–٨ سنوات",
      cover_url: "/assets/stories/seed-journey/p6.png",
      drive_folder_id: null,
      drive_file_id: null,
      builtin_slug: null,
      size_kb: 180,
      payload: {
        pages: [
          {
            img: "/assets/stories/seed-journey/p1.png",
            text: "بذرةٌ صغيرةٌ نامتْ في التراب.",
          },
          {
            img: "/assets/stories/seed-journey/p2.png",
            text: "جاءَ المطرُ فشربتِ البذرةُ الماء.",
          },
          {
            img: "/assets/stories/seed-journey/p3.png",
            text: "طلعتْ ورقتانِ خضراوانِ نحو الشمس.",
          },
          {
            img: "/assets/stories/seed-journey/p4.png",
            text: "كبرتِ النبتةُ يومًا بعد يوم.",
          },
          {
            img: "/assets/stories/seed-journey/p5.png",
            text: "صارتْ شجرةً لها أغصانٌ كثيرة.",
          },
          {
            img: "/assets/stories/seed-journey/p6.png",
            text: "وفي الشجرةِ ثمرٌ وظلٌّ للجميع.",
          },
        ],
      },
    },
    {
      id: "story_night_lantern",
      item_kind: "STORY",
      title: "فانوسُ اللَّيْلِ الهَادِئ",
      subtitle: "سَكِينَةُ المَسَاءِ وَذِكْرُ اللَّهِ وَالشُّكْرُ قَبْلَ النَّوْم",
      description:
        "قصة مسائية دافئة خالية من المشتتات تغرس في نفس الطفل السكينة والامتنان والمحافظة على الصلاة والأذكار.",
      category: "قيم وسكينة",
      age_range: "٤–١٠ سنوات",
      cover_url: "/assets/art/night.jpg",
      drive_folder_id: null,
      drive_file_id: null,
      builtin_slug: null,
      size_kb: 210,
      payload: {
        pages: [
          {
            img: "/assets/art/night.jpg",
            text: "حِينَ يَهْدَأُ المَسَاءُ، يُضِيءُ فَانُوسٌ دَافِئٌ بِجِوَارِ النَّافِذَةِ وَتَسْكُنُ الأَصْوَاتُ فِي البَيْتِ.",
          },
          {
            img: "/assets/art/prayer.jpg",
            text: "عَلَى سَجَّادَةِ الصَّلَاةِ نَسْجُدُ فِي طُمَأْنِينَةٍ، وَنَحْمَدُ اللَّهَ عَلَى نِعَمِ اليَوْمِ كُلِّهَا.",
          },
          {
            img: "/assets/art/space.jpg",
            text: "فِي السَّمَاءِ نُجُومٌ بَعِيدَةٌ وَهِلَالٌ مُنِيرٌ يَدُلُّنَا عَلَى عَظَمَةِ الخَالِقِ وَإِتْقَانِهِ.",
          },
          {
            img: "/assets/art/garden.jpg",
            text: "تَسْتَرِيحُ الأَشْجَارُ وَالأَزْهَارُ فِي البُسْتَانِ تَحْتَ نَسِيمِ اللَّيْلِ العَلِيلِ بِسَلَامٍ.",
          },
          {
            img: "/assets/art/hero.jpg",
            text: "نَقْرَأُ أَذْكَارَ المَسَاءِ بِقَلْبٍ شَاكِرٍ، وَنَسْتَعِدُّ لِفَجْرٍ جَدِيدٍ مَلِيءٍ بِالخَيْرِ وَالعَمَلِ.",
          },
        ],
      },
    },
    {
      id: "story_rain_valley",
      item_kind: "STORY",
      title: "قَطْرَةُ المَطَرِ وَالوَادِي",
      subtitle: "رِحْلَةُ المَاءِ مِنَ البَحْرِ وَالسَّحَابِ إِلَى الأَرْضِ الخَضْرَاء",
      description:
        "قصة علمية وتأملية مشكولة تشرح دورة الماء في الطبيعة وأهمية ترشيد الماء والعناية بالأرض.",
      category: "علوم وبيئة",
      age_range: "٥–١١ سنة",
      cover_url: "/assets/art/nature.jpg",
      drive_folder_id: null,
      drive_file_id: null,
      builtin_slug: null,
      size_kb: 205,
      payload: {
        pages: [
          {
            img: "/assets/art/sea.jpg",
            text: "أَشْرَقَتِ الشَّمْسُ عَلَى مِيَاهِ البَحْرِ الوَاسِعِ، فَارْتَفَعَ بُخَارٌ خَفِيفٌ نَحْوَ الأَعَالِي.",
          },
          {
            img: "/assets/art/nature.jpg",
            text: "تَجَمَّعَ البُخَارُ فِي غُيُومٍ بَيْضَاءَ سَارَتْ بِهَا الرِّيَاحُ فَوْقَ الجِبَالِ وَالوِدْيَانِ.",
          },
          {
            img: "/assets/art/science.jpg",
            text: "بَرَدَتِ الغُيُومُ فَنَزَلَتْ قَطَرَاتُ المَطَرِ الصَّافِيَةُ تَرْوِي التُّرْبَةَ العَطْشَى قَطْرَةً بَعْدَ قَطْرَةٍ.",
          },
          {
            img: "/assets/art/garden.jpg",
            text: "اخْضَرَّ الوَادِي وَأَثْمَرَتِ البَسَاتِينُ، وَجَرَى الجَدْوَلُ الرَّقْرَاقُ يَسْقِي الزَّرْعَ وَالشَّجَرَ.",
          },
          {
            img: "/assets/art/quota.jpg",
            text: "المَاءُ أَمَانَةٌ غَالِيَةٌ؛ نَسْتَعْمِلُهُ بِاعْتِدَالٍ وَلَا نُسْرِفُ، لِتَبْقَى أَرْضُنَا حَيَّةً جَمِيلَةً.",
          },
        ],
      },
    },

    // 2. Built-In Offline HTML5 Games (GAME)
    {
      id: "game_memory_orchard",
      item_kind: "GAME",
      title: "بستان الذاكرة",
      subtitle: "مُطَابَقَةُ الثِّمَارِ وَالأَوْرَاقِ النَّبَاتِيَّةِ بِهُدُوءٍ",
      description:
        "نشاط تركيز بصري هادئ لمطابقة بطاقات النباتات والثمار العربية بلا مؤقتات ضاغطة ولا نقاط تنافسية.",
      category: "تركيز وذاكرة",
      age_range: "٤–٩ سنوات",
      cover_url: "/assets/art/garden.jpg",
      drive_folder_id: null,
      drive_file_id: null,
      builtin_slug: "memory-orchard",
      size_kb: 45,
      payload: {
        mode: "calm_matching",
        theme: "botanical_face_free",
        pairs: ["تمر", "زيتون", "رمان", "تين", "سنبلة", "ورقة سدر"],
      },
    },
    {
      id: "game_calm_canvas",
      item_kind: "GAME",
      title: "مرسم الألوان والزخارف",
      subtitle: "رَسْمٌ حُرٌّ وَتَلْوِينُ زَخَارِفَ هَنْدَسِيَّةٍ وَنَبَاتِيَّة",
      description:
        "مساحة إبداعية مفتوحة للرسم وتلوين الزخارف العربية والنباتية بألوان طبيعية مريحة للعين.",
      category: "رسم وإبداع",
      age_range: "٣–١١ سنة",
      cover_url: "/assets/art/drawing.jpg",
      drive_folder_id: null,
      drive_file_id: null,
      builtin_slug: "calm-canvas",
      size_kb: 55,
      payload: {
        mode: "freehand_and_mandala",
        theme: "islamic_geometric_flora",
        palette: ["#2D6A4F", "#40916C", "#D4A373", "#457B9D", "#E07A5F", "#F4A261"],
      },
    },
    {
      id: "game_arabic_garden",
      item_kind: "GAME",
      title: "حديقة الحروف والكلمات",
      subtitle: "تَكْوِينُ كَلِمَاتٍ عَرَبِيَّةٍ فُصْحَى مِنْ حُرُوفِ البُسْتَان",
      description:
        "تمرين لغوي تفاعلي لتجميع الحروف العربية المشكولة وتكوين مفردات من الطبيعة والبيت.",
      category: "لغة عربية",
      age_range: "٥–١٠ سنوات",
      cover_url: "/assets/art/stories.jpg",
      drive_folder_id: null,
      drive_file_id: null,
      builtin_slug: "arabic-garden",
      size_kb: 50,
      payload: {
        mode: "word_builder",
        words: ["شَجَرَة", "مَطَر", "قَمَر", "كِتَاب", "نَخْلَة", "سَحَاب"],
      },
    },
    {
      id: "game_lantern_tangram",
      item_kind: "GAME",
      title: "تركيب الأشكال الهندسية",
      subtitle: "بِنَاءُ المَنَارَاتِ وَالقِبَابِ وَالأَشْجَارِ مِنَ القِطَعِ الهَنْدَسِيَّة",
      description:
        "ألغاز هندسية هادئة تنمّي التفكير المكاني عبر تركيب المثلثات والمربعات لتشكيل عناصر معمارية وطبيعية.",
      category: "منطق وهندسة",
      age_range: "٥–١١ سنة",
      cover_url: "/assets/art/science.jpg",
      drive_folder_id: null,
      drive_file_id: null,
      builtin_slug: "lantern-tangram",
      size_kb: 48,
      payload: {
        mode: "geometric_tangram",
        puzzles: ["فانوس", "شجرة", "قارب شراعي", "منارة", "نجمة ثمانية"],
      },
    },

    // 3. Safe Curated Video Channels (VIDEO_CHANNEL)
    {
      id: "chan_nature_wonders",
      item_kind: "VIDEO_CHANNEL",
      title: "عجائب الطبيعة والبحار",
      subtitle: "مَشَاهِدُ هَادِئَةٌ لِلْمُحِيطَاتِ وَالغَابَاتِ وَالمَطَر",
      description:
        "مقاطع مرئية منتقاة بعناية عن البحار والأنهار والغابات بدون موسيقى صاخبة أو إيقاع سريع.",
      category: "طبيعة وبحار",
      age_range: "٤–١٢ سنة",
      cover_url: "/assets/art/sea.jpg",
      drive_folder_id: videosFolderId,
      drive_file_id: null,
      builtin_slug: null,
      size_kb: 30,
      payload: {
        curated: true,
        topic: "nature_oceans",
      },
    },
    {
      id: "chan_young_scientist",
      item_kind: "VIDEO_CHANNEL",
      title: "المكتشف الصغير والعلوم",
      subtitle: "تَجَارِبُ بَسِيطَةٌ وَكَيْفَ تَعْمَلُ الأَشْيَاءُ مِنْ حَوْلِنَا",
      description:
        "مقاطع تعليمية مبسطة تشرح الفيزياء والنباتات والحرف اليدوية بلغة عربية واضحة.",
      category: "علوم واكتشاف",
      age_range: "٦–١٢ سنة",
      cover_url: "/assets/art/science.jpg",
      drive_folder_id: null,
      drive_file_id: null,
      builtin_slug: null,
      size_kb: 30,
      payload: {
        curated: true,
        topic: "young_science",
      },
    },
    {
      id: "chan_space_sky",
      item_kind: "VIDEO_CHANNEL",
      title: "تأملات السماء والفضاء",
      subtitle: "الكَوَاكِبُ وَالقَمَرُ وَتَعَاقُبُ اللَّيْلِ وَالنَّهَار",
      description:
        "رحلات بصرية هادئة للتعرف على القمر والنجوم والفصول الأربعة وآيات الكون.",
      category: "فلك وتأمل",
      age_range: "٥–١٢ سنة",
      cover_url: "/assets/art/space.jpg",
      drive_folder_id: null,
      drive_file_id: null,
      builtin_slug: null,
      size_kb: 30,
      payload: {
        curated: true,
        topic: "space_astronomy",
      },
    },

    // 4. Official Daily Task Packs (TASK_PACK)
    {
      id: "pack_tasks_azkar",
      item_kind: "TASK_PACK",
      title: "مجموعة الأذكار والعبادات اليومية",
      subtitle: "أذكار الصباح والمساء والصلوات والورد القرآني اليومي",
      description:
        "مجموعة تربوية هادئة تغرس المحافظة على الصلوات والأذكار وتلاوة القرآن الكريم بأسلوب مناسب للأعمار من ٤ إلى ١٦ سنة.",
      category: "قيم وعبادات",
      age_range: "٤–١٦ سنة",
      cover_url: "/assets/art/prayer.jpg",
      drive_folder_id: null,
      drive_file_id: null,
      builtin_slug: null,
      size_kb: 18,
      payload: {
        tasks: [
          {
            id: "azkar_salah",
            title: "المحافظة على الصلوات الخمس في وقتها",
            icon: "pray",
            days: [...ALL_WEEKDAYS],
          },
          {
            id: "azkar_morning",
            title: "قراءة أذكار الصباح بخشوع",
            icon: "pray",
            days: [...ALL_WEEKDAYS],
          },
          {
            id: "azkar_evening",
            title: "قراءة أذكار المساء والنوم",
            icon: "pray",
            days: [...ALL_WEEKDAYS],
          },
          {
            id: "azkar_quran",
            title: "تلاوة الورد اليومي من القرآن الكريم",
            icon: "book",
            days: [...ALL_WEEKDAYS],
          },
          {
            id: "azkar_dua",
            title: "الدعاء للوالدين وشكر الله على النعم",
            icon: "help",
            days: [...ALL_WEEKDAYS],
          },
        ] satisfies ChildTaskDef[],
      },
    },
    {
      id: "pack_tasks_routine",
      item_kind: "TASK_PACK",
      title: "مجموعة التنظيم والاعتماد على النفس",
      subtitle: "ترتيب السرير والمكتب والنظافة الشخصية ومساعدة الأهل",
      description:
        "مهام عملية يومية لبناء النظام الذاتي والعناية الشخصية وترتيب الغرفة ومساعدة الأسرة بهدوء.",
      category: "مهارات حياتية",
      age_range: "٦–١٤ سنة",
      cover_url: "/assets/art/garden.jpg",
      drive_folder_id: null,
      drive_file_id: null,
      builtin_slug: null,
      size_kb: 18,
      payload: {
        tasks: [
          {
            id: "routine_bed",
            title: "ترتيب الفراش فور الاستيقاظ",
            icon: "bed",
            days: [...ALL_WEEKDAYS],
          },
          {
            id: "routine_hygiene",
            title: "تنظيف الأسنان والاهتمام بالنظافة الشخصية",
            icon: "care",
            days: [...ALL_WEEKDAYS],
          },
          {
            id: "routine_desk",
            title: "ترتيب المكتب والحقيبة المدرسية",
            icon: "tidy",
            days: ["sat", "sun", "mon", "tue", "wed", "thu"],
          },
          {
            id: "routine_help",
            title: "المساعدة في ترتيب المنزل أو المائدة",
            icon: "help",
            days: [...ALL_WEEKDAYS],
          },
          {
            id: "routine_water",
            title: "سقي النباتات والعناية بالحديقة",
            icon: "water",
            days: ["sat", "mon", "wed", "fri"],
          },
        ] satisfies ChildTaskDef[],
      },
    },
    {
      id: "pack_tasks_knowledge",
      item_kind: "TASK_PACK",
      title: "مجموعة القراءة والتعلم الذاتي",
      subtitle: "القراءة الحرة وتدوين الفوائد ومراجعة الدروس",
      description:
        "مجموعة معرفية تشجع الطفل واليافع على المطالعة اليومية وتلخيص الأفكار وتنمية مهارات التعلم الذاتي.",
      category: "علم ومعرفة",
      age_range: "٨–١٦ سنة",
      cover_url: "/assets/art/stories.jpg",
      drive_folder_id: null,
      drive_file_id: null,
      builtin_slug: null,
      size_kb: 16,
      payload: {
        tasks: [
          {
            id: "know_reading",
            title: "قراءة عشرين دقيقة من كتاب نافع",
            icon: "book",
            days: [...ALL_WEEKDAYS],
          },
          {
            id: "know_summary",
            title: "كتابة فائدة واحدة أو تلخيص مقروء",
            icon: "book",
            days: ["sat", "sun", "tue", "thu"],
          },
          {
            id: "know_study",
            title: "مراجعة الدروس وإنجاز الواجبات بهدوء",
            icon: "tidy",
            days: ["sun", "mon", "tue", "wed", "thu"],
          },
          {
            id: "know_explore",
            title: "تعلم مهارة جديدة أو تجربة علمية مبسطة",
            icon: "care",
            days: ["fri", "sat"],
          },
        ] satisfies ChildTaskDef[],
      },
    },
  ];
}

export async function ensureOfficialStoreSeeded(
  db: D1Database,
  env: Pick<Env, "OFFICIAL_STORE_VIDEOS_FOLDER_ID">
): Promise<void> {
  await ensureStoreSchemaMigrated(db);
  const items = buildOfficialStoreItems(env);
  const ts = nowIso();

  const statements = items.map((item) =>
    db
      .prepare(
        `INSERT INTO store_catalog (
          id, item_kind, title, subtitle, description, category, age_range,
          cover_url, drive_folder_id, drive_file_id, builtin_slug,
          payload_json, size_kb, is_official, is_published, created_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 1, 1, ?14)
        ON CONFLICT(id) DO UPDATE SET
          item_kind = excluded.item_kind,
          title = excluded.title,
          subtitle = excluded.subtitle,
          description = excluded.description,
          category = excluded.category,
          age_range = excluded.age_range,
          cover_url = excluded.cover_url,
          drive_folder_id = COALESCE(excluded.drive_folder_id, store_catalog.drive_folder_id),
          drive_file_id = COALESCE(excluded.drive_file_id, store_catalog.drive_file_id),
          builtin_slug = excluded.builtin_slug,
          payload_json = excluded.payload_json,
          size_kb = excluded.size_kb,
          is_official = 1,
          is_published = 1`
      )
      .bind(
        item.id,
        item.item_kind,
        item.title,
        item.subtitle,
        item.description,
        item.category,
        item.age_range,
        item.cover_url,
        item.drive_folder_id,
        item.drive_file_id,
        item.builtin_slug,
        JSON.stringify(item.payload),
        item.size_kb,
        ts
      )
  );

  await db.batch(statements);
}
