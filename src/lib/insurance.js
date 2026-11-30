import { supabase } from "./supabase";
import { daysBetween, todayJst } from "./quoteDates";

// 保険証券の控え・車の写真を保管する Storage のバケット(非公開。公開URLは作らない)
export const INSURANCE_BUCKET = "insurance-files";
// 1ファイルあたりの上限(30MB)
export const INSURANCE_FILE_MAX_SIZE = 30 * 1024 * 1024;
// 事故のときの手順マニュアルを入れる home_settings の id(SQLは不要)
export const INSURANCE_MANUAL_KEY = "insurance_manual";

// 代理店のロゴ(画像は public/agents/ に置く)。代理店の名前に match の文字が入っていれば、その画像を出す。
// 増やすときは、public/agents/ に画像を置いて、ここに1行足す
export const AGENT_LOGOS = [
  { match: /buddy|バディ/i, src: "/agents/buddy.jpg", alt: "株式会社BUDDY" },
];
// 全角の「ＢＵＤＤＹ」などでも見つかるように、半角にそろえて探す
export const agentLogoOf = name => {
  const s = String(name || "").normalize("NFKC");
  return AGENT_LOGOS.find(l => l.match.test(s)) || null;
};

// 保険の名前の入力を楽にするための候補(押すと入る。自由に書き換えられる)
export const VEHICLE_POLICY_SUGGESTIONS = ["任意保険(自動車保険)", "自賠責保険"];
export const CONSTRUCTION_POLICY_SUGGESTIONS = ["請負業者賠償責任保険", "建設工事保険", "生産物賠償責任保険(PL)"];

// アップロードを受け付けるファイルの種類(拡張子 → Content-Type)
export const INSURANCE_FILE_TYPES = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
};

export const fileExt = name => (String(name || "").match(/\.([a-zA-Z0-9]+)$/)?.[1] || "").toLowerCase();

// 事故のときの手順の初期の雛形。会社のルールや保険の約款に合わせて、画面から書き換えられる
export const DEFAULT_INSURANCE_MANUAL = {
  contacts: "",
  sections: [
    {
      id: "car",
      group: "car",
      icon: "🚗",
      title: "車で事故・トラブルが起きたら",
      steps: [
        "まず安全を確保する。車を安全な場所に止めて、ハザードランプをつける。けが人がいたら、すぐ119番。",
        "警察(110番)に連絡する。どんなに小さな事故でも必ず連絡する(あとで事故証明書が必要になるため)。",
        "会社に電話で報告する。",
        "保険会社の事故受付に電話する。上の電話ボタンを押す。証券番号を聞かれたら、「📄 保険・証券確認」で見られる(証券の控えもそこから開ける)。",
        "写真とメモを残す。現場の全体、相手の車とナンバー、相手の名前と連絡先、相手の保険会社、日時と場所。",
        "その場で「全部こちらで払います」などの約束や示談はしない。保険会社に相談してから決める。",
      ],
    },
    {
      id: "work",
      group: "work",
      icon: "🏗️",
      title: "工事中に事故・水漏れ・物を壊したら",
      steps: [
        "まず被害を広げない。水を止める、電気を切る、人を近づけないなど、安全を確保する。",
        "被害の写真を撮る。全体、壊れた所、原因の場所、日時がわかるように撮る。",
        "会社と、元請(現場の担当者)に、すぐ電話で報告する。",
        "保険会社(または代理店)に連絡する。上の電話ボタンを押す。証券番号は「📄 保険・証券確認」で見られる(証券の控えもそこから開ける)。",
        "その場で弁償や修理の約束はしない。金額の話は、保険会社に確認してから。",
        "あとで見返せるように、日時・場所・誰に何を伝えたかをメモしておく。",
      ],
    },
  ],
};

// 手順のまとまりが「車の事故」用か「工事中の事故」用か(car / work / both)。
// group が無い古いデータは、id から決める(それ以外は、どちらにも出す)
export const manualGroupOf = sec => sec.group || (sec.id === "car" ? "car" : sec.id === "work" ? "work" : "both");

// 満期日(YYYY-MM-DD)から、残りの日数と、画面に出す札(色・文言)を作る。
//  過去 → 期限切れ(赤) / 30日以内 → オレンジ / 60日以内 → 黄色 / それ以外 → 目立たせない(ok)
export function expiryInfo(expiresOn) {
  if (!expiresOn) return null;
  const n = daysBetween(todayJst(), expiresOn);
  if (n === null) return null;
  if (n < 0) return { level: "expired", rank: 3, days: n, label: `期限切れ(${-n}日前)`, bg: "#FEE2E2", color: "#991B1B", border: "#FCA5A5" };
  if (n <= 30) return { level: "soon", rank: 2, days: n, label: n === 0 ? "今日が満期" : `満期まであと${n}日`, bg: "#FFEDD5", color: "#9A3412", border: "#FDBA74" };
  if (n <= 60) return { level: "notice", rank: 1, days: n, label: `満期まであと${n}日`, bg: "#FEF9C3", color: "#854D0E", border: "#FDE047" };
  return { level: "ok", rank: 0, days: n, label: `満期まであと${n}日`, bg: "#F3F4F6", color: "#6B7280", border: "#E5E7EB" };
}

// 「2027-03-15」→「2027/3/15」
export const fullDay = ymd => {
  const [y, m, d] = String(ymd || "").split("-").map(Number);
  return y && m && d ? `${y}/${m}/${d}` : "";
};

// 電話番号 → tel: のリンク(数字と+だけにする)
export const telHref = s => {
  const d = String(s || "").replace(/[^\d+]/g, "");
  return d.length >= 6 ? `tel:${d}` : "";
};

// 文章の中の電話番号らしい部分(03-1234-5678 / 0120-123-456 / 0312345678)を見つけて、
// [{ text, tel }] に分ける。tel があるところは、画面でタップして電話できるようにする
export function splitTelText(text) {
  const out = [];
  const re = /(0\d{1,4}-\d{1,4}-\d{3,4}|0120-\d{2,3}-\d{3,4}|0\d{9,10})/g;
  const s = String(text || "");
  let last = 0;
  let m;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ text: s.slice(last, m.index) });
    out.push({ text: m[0], tel: telHref(m[0]) });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}

// 写真を長辺1280pxのJPEGに縮める(スマホの写真は重いので、一覧が重くならないように)。
// 縮められないとき(形式が読めないなど)は、そのまま返す
export async function resizeImage(file, maxSide = 1280, quality = 0.82) {
  if (!/^image\//.test(file.type || "")) return file;
  let url = "";
  try {
    url = URL.createObjectURL(file);
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d").drawImage(img, 0, 0, w, h);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
    return blob || file;
  } catch {
    return file;
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

// 保存名(Storage)に使う拡張子を、ファイルの種類から決める
export const extOfType = type => ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif", "application/pdf": "pdf" }[type] || "jpg");

// 写真などの表示用に、署名付きURL(1時間有効)をまとめて作る。{ 保存名: URL }
export async function signedUrlMap(paths, seconds = 3600) {
  const uniq = [...new Set((paths || []).filter(Boolean))];
  if (!uniq.length) return {};
  const { data, error } = await supabase.storage.from(INSURANCE_BUCKET).createSignedUrls(uniq, seconds);
  if (error || !data) return {};
  return Object.fromEntries(data.filter(d => d.signedUrl && d.path).map(d => [d.path, d.signedUrl]));
}

// 証券の控えを開く。署名付きURL(2分だけ有効)を作って、新しいタブで開く。PDF・写真はそのまま画面で見られる
export async function openInsuranceFile(path) {
  // ポップアップブロックを避けるため、クリック直後に先にタブを開いておく
  const win = window.open("about:blank", "_blank");
  const { data, error } = await supabase.storage.from(INSURANCE_BUCKET).createSignedUrl(path, 120);
  if (error) { win?.close(); alert("ファイルを開けませんでした: " + error.message); return; }
  if (win) win.location.href = data.signedUrl;
  else window.location.href = data.signedUrl;
}
