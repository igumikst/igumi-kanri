// Storageメーター(財務・雛形ファイルの合計)の上限。Supabase Proのプラン容量(MB単位)
export const STORAGE_LIMIT_MB = 100 * 1024;

export const STATUSES = ["発注待ち","失注","見積中","着工","進行中","完了","中断"];
export const COMPANY_TYPES = ["取引先","協力業者","両方","その他"];
export const CONTACT_ROLES = ["営業","現場監督","職人","事務","その他"];
export const STATUS_STYLE = {
  "発注待ち":{bg:"#FFF3CD",text:"#856404",border:"#FFCA2C"},
  "失注":{bg:"#FEE2E2",text:"#991B1B",border:"#F87171"},
  "見積中":{bg:"#E0F0FF",text:"#0B4F8A",border:"#60A5FA"},
  "着工":{bg:"#D1FAE5",text:"#065F46",border:"#34D399"},
  "進行中":{bg:"#D1E7DD",text:"#0A3622",border:"#20C997"},
  "完了":{bg:"#E2E3E5",text:"#41464B",border:"#ADB5BD"},
  "中断":{bg:"#F8D7DA",text:"#58151C",border:"#F1707A"},
};
export const DEFAULT_FINANCE_ITEMS = [
  {id:"invoice",label:"請求書PDF",icon:"🧾"},
  {id:"receipt",label:"領収書",icon:"📄"},
  {id:"outsource",label:"外注請求書",icon:"📋"},
  {id:"order",label:"発注書",icon:"📝"},
  {id:"delivery",label:"納品書",icon:"📦"},
  {id:"bankbook",label:"通帳確認",icon:"🏦"},
  {id:"settlement",label:"決算資料",icon:"📊"},
  {id:"insurance",label:"保険関係",icon:"🛡"},
  {id:"tax",label:"税務書類",icon:"📑"},
];
export const TEMPLATE_CATS = [
  {id:"notice",label:"居住者へのお知らせ",icon:"📢"},
  {id:"est_base",label:"見積もりベース",icon:"📊"},
  {id:"contract",label:"契約書・書類",icon:"📄"},
  {id:"report",label:"報告書・議事録",icon:"📝"},
  {id:"other",label:"その他",icon:"📁"},
];
export const DEFAULT_LINKS = [
  {id:"l1",cat:"ツール・サービス",label:"Dropbox",url:"https://www.dropbox.com",icon:"📦"},
  {id:"l2",cat:"ツール・サービス",label:"サイボウズ",url:"https://garoon.cybozu.co.jp",icon:"🗂"},
  {id:"l3",cat:"ツール・サービス",label:"イシグロ",url:"https://www.ishiguro-group.co.jp",icon:"🏗"},
  {id:"l4",cat:"Google",label:"Google ToDo",url:"https://tasks.google.com",icon:"✅"},
];
export const DEFAULT_TILE_CONF = [
  {key:"dashboard",icon:"🧭",label:"ダッシュボード",sub:"案件の集計",color:"#1D4ED8",visible:true},
  {key:"projects",icon:"📋",label:"案件管理",sub:"件進行中",color:"#1A3A5C",visible:true},
  {key:"companies",icon:"🏢",label:"取引先・協力業者",sub:"社登録",color:"#E07B39",visible:true},
  {key:"tasks",icon:"✅",label:"タスク",sub:"未完了",color:"#059669",visible:true},
  {key:"links",icon:"🔗",label:"リンク集",sub:"外部サービス",color:"#7C3AED",visible:true},
  {key:"finance",icon:"🗃",label:"財務・書類管理",sub:"書類一覧",color:"#0891B2",visible:true},
  {key:"templates",icon:"📂",label:"お知らせ・雛形",sub:"テンプレート",color:"#D97706",visible:true},
  {key:"estimate",icon:"📝",label:"見積書作成",sub:"CSV出力対応",color:"#BE185D",visible:true},
  {key:"weeklyquotes",icon:"🗓",label:"今週作成した見積もり",sub:"調査・工事を確認",color:"#2563EB",visible:true},
  {key:"priceadmin",icon:"💲",label:"単価・原価管理",sub:"単価表の編集",color:"#9333EA",visible:true},
  {key:"materialtotal",icon:"💴",label:"材料の合計額",sub:"材料を選んで合計を出す",color:"#0D9488",visible:true},
  {key:"gaisan",icon:"🔧",label:"復旧工事の概算 🚧作成中",sub:"作成中・まだ使わないで",color:"#D97706",visible:true},
  {key:"analytics",icon:"📊",label:"分析ダッシュボード",sub:"グラフ・集計",color:"#0F766E",visible:true},
  {key:"ai",icon:"🤖",label:"AIアシスタント",sub:"データに質問",color:"#6D28D9",visible:true},
  {key:"chatgpt",icon:"💬",label:"ChatGPT",sub:"外部AIを開く",color:"#10A37F",visible:true},
  {key:"report",icon:"📋",label:"報告書作成",sub:"工事写真報告書",color:"#7C3AED",visible:true},
  {key:"proposal",icon:"📑",label:"工事提案書作成",sub:"写真つき提案書をPDF・Excelで",color:"#B45309",visible:true},
  {key:"board",icon:"📌",label:"社内掲示板",sub:"お知らせ・連絡",color:"#DC2626",visible:true},
  {key:"fishing",icon:"🎣",label:"釣り情報",sub:"天気・釣果・リンク",color:"#0284C7",visible:true},
  {key:"beluga",icon:"⚓",label:"ベルーガ",sub:"船の管理・釣行日誌・釣果マップ",color:"#0E7490",visible:true},
  {key:"autoedit",icon:"🤖",label:"Auto-Edit",sub:"AIが自動でアプリを改修",color:"#6D28D9",visible:true},
  {key:"calls",icon:"📞",label:"電話受付",sub:"入電案件一覧",color:"#0EA5E9",visible:true},
  {key:"linesettings",icon:"📲",label:"LINE通知設定",sub:"キーワード・スタッフ管理",color:"#06B6D4",visible:true},
  {key:"insurance",icon:"🛡️",label:"保険・車両",sub:"事故のときの連絡・証券の控え",color:"#0E7490",visible:true},
  {key:"vault",icon:"🔐",label:"データ保管庫",sub:"保険証券・ロゴなど大事なデータ",color:"#334155",visible:true},
  {key:"systemmanual",icon:"📘",label:"システムマニュアル",sub:"会社保管用ドキュメント",color:"#1A3A5C",visible:true},
  {key:"usermanual",icon:"📗",label:"使い方マニュアル",sub:"社員向け操作ガイド",color:"#059669",visible:true},
];
// この日以降に登録(created_at)された案件だけを、集計(ダッシュボード・ホームの件数等)の対象にする。
// 2026年8月31日以前の案件は、一覧には残すが集計からは外す(第6弾 8節)。
export const PROJECT_STATS_SINCE = "2026-09-01";
export const HOMEPAGE_URL = "https://www.igumi-inc.jp";
export const BLOG_LIST_URL = "https://www.igumi-inc.jp/blog";
export const DEFAULT_CUST = {name:"株式会社IGUMI",sys:"案件管理システム",c1:"#1A3A5C",c2:"#2563EB",acc:"#E07B39",bg:"#F0F4F8",showSidebar:true,showRightPanel:true,showLauncher:true};
export const PRIO = {high:{l:"高",c:"#EF4444"},mid:{l:"中",c:"#F59E0B"},low:{l:"低",c:"#10B981"}};
export const fmt = n => n?"¥"+Number(n).toLocaleString():"—";
// 今日の日付(ローカル時刻)を date input 用の "YYYY-MM-DD" にする
export const todayStr = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
// "YYYY-MM-DD" を、タイムゾーンのズレなしで "YYYY/MM/DD" 表示にする(Dateに変換しない)
export const dateJp = s => (s ? String(s).slice(0, 10).replace(/-/g, "/") : "");
export const pct = (g,a) => a?((g/a)*100).toFixed(1)+"%":"—";

// タイムスタンプ(ISO文字列)を日本時間(Asia/Tokyo)固定で整形する(第8弾テーマ22)。
// isoStringが空・不正なら空文字を返す
const TOKYO_TZ = "Asia/Tokyo";
const tokyoYmd = d => new Intl.DateTimeFormat("en-CA", { timeZone: TOKYO_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

// 案件一覧の「最終更新」表示用: 当日=HH:mm、今年の昨日以前=M/D、去年以前=yyyy/M/D
export const relativeTimeJp = isoString => {
  if (!isoString) return "";
  const d = new Date(isoString);
  if (isNaN(d)) return "";
  const now = new Date();
  const dYmd = tokyoYmd(d);
  const nowYmd = tokyoYmd(now);
  if (dYmd === nowYmd) return new Intl.DateTimeFormat("ja-JP", { timeZone: TOKYO_TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  if (dYmd.slice(0, 4) === nowYmd.slice(0, 4)) return new Intl.DateTimeFormat("ja-JP", { timeZone: TOKYO_TZ, month: "numeric", day: "numeric" }).format(d);
  return new Intl.DateTimeFormat("ja-JP", { timeZone: TOKYO_TZ, year: "numeric", month: "numeric", day: "numeric" }).format(d);
};

// title属性などの「最終更新: yyyy/M/D HH:mm」表示用(常にフル表示、日本時間固定)
export const fullTimeJp = isoString => {
  if (!isoString) return "";
  const d = new Date(isoString);
  if (isNaN(d)) return "";
  const date = new Intl.DateTimeFormat("ja-JP", { timeZone: TOKYO_TZ, year: "numeric", month: "numeric", day: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat("ja-JP", { timeZone: TOKYO_TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  return `${date} ${time}`;
};