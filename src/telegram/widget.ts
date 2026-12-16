import type { FamilyChildProfile } from "../core/family-service";

export interface HadaiqWidgetState {
  /** Family title */
  f: string;
  /** Number of children */
  k: number;
  /** Number of linked devices */
  d: number;
  /** Short daily status line */
  s: string;
  /** Mode: normal | paused */
  m: "normal" | "paused";
  /** Average daily screen-time percentage (0-100) */
  p: number;
  /** Last update time in 12h Arabic format */
  u: string;
}

/**
 * Formats current time in Riyadh (UTC+3) as 12-hour Arabic with Western digits (e.g., "2:15 مساءً").
 */
export function formatRiyadhTime12h(date: Date = new Date()): string {
  const riyadhMs = date.getTime() + 3 * 60 * 60 * 1000;
  const d = new Date(riyadhMs);
  const h24 = d.getUTCHours();
  const min = d.getUTCMinutes();
  const period = h24 < 12 ? "صباحاً" : "مساءً";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const mm = String(min).padStart(2, "0");
  return `${h12}:${mm} ${period}`;
}

export function buildHadaiqWidgetState(
  familyTitle: string,
  children: FamilyChildProfile[],
  now: Date = new Date(),
): HadaiqWidgetState {
  const k = children.length;
  const d = children.reduce((sum, ch) => sum + ch.devices.length, 0);
  const anyQuiet = children.some((ch) => Boolean(ch.rules.quiet_mode));

  let totalPct = 0;
  let counted = 0;
  for (const ch of children) {
    const quota = Math.max(1, ch.rules.quota_min.day || 90);
    const watchedMin = Math.round((ch.todayWatchedSec || 0) / 60);
    totalPct += Math.min(100, Math.round((watchedMin / quota) * 100));
    counted += 1;
  }
  const p = counted > 0 ? Math.round(totalPct / counted) : 0;

  let s = "يوم هادئ ومنظم";
  if (anyQuiet) {
    s = "وضع الهدوء مفعّل الآن";
  } else if (k === 0) {
    s = "أضف طفلك الأول للبدء";
  } else if (d === 0) {
    s = "بانتظار ربط أول جهاز للطفل";
  } else {
    const confirmed = children.reduce((acc, ch) => acc + ch.todayConfirmedTasks.length, 0);
    const totalTasks = children.reduce((acc, ch) => acc + ch.tasks.length, 0);
    if (totalTasks > 0) {
      s = `مهام اليوم المؤكدة: ${confirmed} من ${totalTasks}`;
    }
  }

  return {
    f: (familyTitle || "أسرتك").slice(0, 42),
    k,
    d,
    s,
    m: anyQuiet ? "paused" : "normal",
    p,
    u: formatRiyadhTime12h(now),
  };
}

/**
 * Telegram Bot API 10.4 Interactive HTML Widget — Silk-Sculpted Oasis 2.0
 * - RTL Arabic, Daylight (#F5EFE5) & Evening (#181310) synced with TelegramWidget.colorScheme
 * - 0 heavy elements, 0 external network calls, 0 emojis, 0 creatures
 * - Compressed size: < 3,000 bytes (Telegram limit: 4,096 bytes zlib level 9)
 */
export const HADAIQ_HOME_WIDGET_HTML = `<style>
:root{--bg:#F5EFE5;--card:#FFFDF9;--ink:#2A2018;--mut:#6E5E52;--hd:#1D4435;--hd2:#265744;--acc:#C55D38;--ok:#2E7D5B;--bdr:rgba(42,32,24,.10);--tr:rgba(42,32,24,.09);--btn:#ECE4D7;--bi:#1D4435}
:root.dk{--bg:#181310;--card:#231C18;--ink:#F5EFE5;--mut:#B6A89C;--hd:#17382B;--hd2:#1F4A39;--acc:#D96E47;--ok:#47A87D;--bdr:rgba(245,239,229,.12);--tr:rgba(245,239,229,.14);--btn:#2D241E;--bi:#F5EFE5}
@media(prefers-color-scheme:dark){:root:not(.lt){--bg:#181310;--card:#231C18;--ink:#F5EFE5;--mut:#B6A89C;--hd:#17382B;--hd2:#1F4A39;--acc:#D96E47;--ok:#47A87D;--bdr:rgba(245,239,229,.12);--tr:rgba(245,239,229,.14);--btn:#2D241E;--bi:#F5EFE5}}
*{box-sizing:border-box}
body{margin:0;padding:0;background:var(--bg);color:var(--ink);font-family:system-ui,sans-serif;font-size:14px;line-height:1.4;direction:rtl}
.w{padding-bottom:max(12px,env(safe-area-inset-bottom))}
.hd{position:relative;background:linear-gradient(135deg,var(--hd),var(--hd2));color:#F5EFE5;padding:14px 16px 12px;overflow:hidden}
.ht{display:flex;align-items:center;justify-content:space-between;gap:8px}
.br{font-size:11px;letter-spacing:.2px;color:#CFE0D7;font-weight:600}
.pl{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:99px;background:rgba(245,239,229,.15);font-size:11px;font-weight:600;color:#F5EFE5}
.dt{width:7px;height:7px;border-radius:50%;background:#6EE7B7}
.pp .dt{background:#F59E0B}
.fn{margin:6px 0 2px;font-size:17px;font-weight:700;color:#FFFDF9}
.st{font-size:12px;color:#D8E6DF}
.pt{position:absolute;left:8px;bottom:-4px;width:60px;height:60px;pointer-events:none}
.bd{padding:12px 14px 4px}
.g{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px}
.c{background:var(--card);border:1px solid var(--bdr);border-radius:14px;padding:9px 11px}
.cl{font-size:11px;color:var(--mut);margin-bottom:2px}
.cv{font-size:19px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--ink)}
.bx{background:var(--card);border:1px solid var(--bdr);border-radius:14px;padding:9px 11px;margin-bottom:10px}
.bh{display:flex;justify-content:space-between;align-items:center;font-size:11px;color:var(--mut);margin-bottom:6px}
.bv{font-weight:700;color:var(--ink);font-variant-numeric:tabular-nums}
.tr{height:7px;border-radius:99px;background:var(--tr);overflow:hidden}
.fl{height:100%;border-radius:99px;background:linear-gradient(90deg,var(--acc),var(--ok));transition:width .3s ease}
.ac{display:flex;gap:8px;padding-right:4px}
.b{flex:1;border:0;border-radius:11px;padding:9px 10px;font-family:inherit;font-size:12px;font-weight:700;cursor:pointer;background:var(--btn);color:var(--bi)}
.b1{background:var(--acc);color:#FFFDF9}
.b:active{transform:scale(.98)}
.b[disabled]{color:var(--mut)}
.ft{display:flex;justify-content:space-between;align-items:center;padding:8px 14px 0;padding-left:max(14px,var(--tg-content-safe-area-corner-left));font-size:11px;color:var(--mut)}
</style>
<div class="w" dir="rtl" lang="ar">
  <div class="hd">
    <svg class="pt" viewBox="0 0 64 64" fill="none"><path d="M32 58V22" stroke="#9EC4B2" stroke-width="2" stroke-linecap="round"/><path d="M32 44C21 43 14 36 14 26C23 26 30 32 32 42Z" fill="#7FB19B" fill-opacity=".35"/><path d="M32 36C43 35 50 28 50 18C41 18 34 24 32 34Z" fill="#9EC4B2" fill-opacity=".4"/><path d="M32 26C25 22 22 15 24 8C31 11 35 17 32 26Z" fill="#CFE0D7" fill-opacity=".45"/></svg>
    <div class="ht"><span class="br">حدائق</span><span class="pl" id="pl"><span class="dt"></span><span id="pt">نشط</span></span></div>
    <div class="fn" id="fn">أسرتك</div>
    <div class="st" id="st">يوم هادئ ومنظم</div>
  </div>
  <div class="bd">
    <div class="g">
      <div class="c"><div class="cl">الأطفال</div><div class="cv" id="ck">0</div></div>
      <div class="c"><div class="cl">الأجهزة المرتبطة</div><div class="cv" id="cd">0</div></div>
    </div>
    <div class="bx">
      <div class="bh"><span>ميزان وقت اليوم</span><span class="bv" id="bp">0%</span></div>
      <div class="tr"><div class="fl" id="bf" style="width:0%"></div></div>
    </div>
    <div class="ac">
      <button class="b b1" id="b1" type="button">تحديث الحالة</button>
      <button class="b" id="b2" type="button">وضع الهدوء</button>
    </div>
  </div>
  <div class="ft"><span id="msg">جاهز</span><span id="ut">--:--</span></div>
</div>
<script>
const W=window.TelegramWidget,$=i=>document.getElementById(i);
let S={f:'أسرتك',k:0,d:0,s:'يوم هادئ ومنظم',m:'normal',p:0,u:'الآن'},busy=0;
function parse(x){if(!x)return;try{const o=JSON.parse(x);if(o&&typeof o==='object')S=Object.assign({},S,o);}catch{}}
function th(){document.documentElement.className=W&&W.colorScheme==='dark'?'dk':'lt';}
function draw(){
  $('fn').textContent=S.f||'أسرتك';
  $('ck').textContent=String(S.k??0);
  $('cd').textContent=String(S.d??0);
  $('st').textContent=S.s||'يوم هادئ ومنظم';
  const p=Math.max(0,Math.min(100,Number(S.p)||0));
  $('bp').textContent=p+'%';
  $('bf').style.width=p+'%';
  $('ut').textContent=S.u||'الآن';
  const pl=$('pl'),pt=$('pt'),b2=$('b2');
  if(S.m==='paused'){pl.className='pl pp';pt.textContent='وضع الهدوء';b2.textContent='إيقاف الهدوء';}
  else{pl.className='pl';pt.textContent='نشط';b2.textContent='وضع الهدوء';}
  $('b1').disabled=!!busy;$('b2').disabled=!!busy;
}
function ask(cmd){
  if(busy)return;
  if(!W){$('msg').textContent='معاينة محلية';return;}
  if(W.HapticFeedback)try{W.HapticFeedback.impactOccurred('light');}catch{}
  busy=1;draw();$('msg').textContent='جاري التحديث...';
  W.request(cmd).then(a=>{
    busy=0;
    if(a&&a.result){parse(a.result);$('msg').textContent='تم التحديث';}
    else{$('msg').textContent='تم';}
    if(W.HapticFeedback)try{W.HapticFeedback.notificationOccurred('success');}catch{}
    draw();
  },e=>{
    busy=0;
    const c=e&&e.code||'FAILED';
    const M={NOT_ALLOWED:'افتح البوت للتفاعل',BUSY:'انتظر قليلاً',RATE_LIMITED:'تمهل لحظة',TIMEOUT:'انتهت المهلة',FAILED:'تعذر الاتصال'};
    $('msg').textContent=M[c]||'تعذر التنفيذ';
    draw();
  });
}
$('b1').addEventListener('click',()=>ask('hadaiq:refresh'));
$('b2').addEventListener('click',()=>ask('hadaiq:quiet_toggle'));
if(W){
  parse(W.chatData||W.publicData);
  th();
  W.onEvent('themeChanged',th);
  W.onEvent('chatDataChanged',()=>{parse(W.chatData);$('msg').textContent='محدّث تلقائياً';draw();});
  if(typeof W.ready==='function')W.ready();
}
draw();
</script>`;
