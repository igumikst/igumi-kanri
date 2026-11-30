// 見積の「いつ作って、いつ完工したか」を表示するための小さな道具(表示専用。集計・DBには使わない)

// 作成日時(created_at。UTCの文字列)を、日本時間の「YYYY-MM-DD」にする
export const jstDay = iso => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
};

// 今日(日本時間)の「YYYY-MM-DD」
export const todayJst = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });

// 「YYYY-MM-DD」を「11/5」の形にする。今年でなければ「2025/11/5」と年も付ける
export const shortDay = ymd => {
  const [yy, mm, dd] = String(ymd || "").split("-").map(Number);
  if (!yy || !mm || !dd) return "—";
  const thisYear = Number(todayJst().slice(0, 4));
  return yy === thisYear ? `${mm}/${dd}` : `${yy}/${mm}/${dd}`;
};

// 2つの日付(YYYY-MM-DD)の間の日数(同じ日は0)。どちらかが空・変な日付ならnull
export const daysBetween = (fromYmd, toYmd) => {
  const f = String(fromYmd || "").split("-").map(Number);
  const t = String(toYmd || "").split("-").map(Number);
  if (f.length !== 3 || t.length !== 3 || f.some(n => !n) || t.some(n => !n)) return null;
  return Math.round((Date.UTC(t[0], t[1] - 1, t[2]) - Date.UTC(f[0], f[1] - 1, f[2])) / 86400000);
};

// 「作成日のあと」に続ける文章(状態と完工日)を作る。
//  完工済み   → 「→ 完工 11/20(15日)」 / 完工日がなければ 「→ 完工日 未入力」
//  発注前     → 「・発注前(25日経過)」
//  それ以外   → 空
// 完工日が作成日より前のとき(あとから見積を作ったケース)は、日数は出さない。
export const quoteDateTail = ({ createdAt, completedOn, status }) => {
  const c = jstDay(createdAt);
  if (status === "won") {
    if (!completedOn) return "→ 完工日 未入力";
    const n = c ? daysBetween(c, completedOn) : null;
    return `→ 完工 ${shortDay(completedOn)}${n !== null && n >= 0 ? `(${n}日)` : ""}`;
  }
  if (status === "submitted" && c) {
    const n = daysBetween(c, todayJst());
    return `・発注前${n !== null && n >= 0 ? `(${n}日経過)` : ""}`;
  }
  return "";
};

// 一覧に出す1行の文章を作る。
//  「作成 11/5 → 完工 11/20(15日)」 / 「作成 11/5・発注前(25日経過)」
// 作成日が分からないとき(古いデータなど)は、わかる分だけ出す。
export const quoteDateLine = ({ createdAt, completedOn, status }) => {
  const c = jstDay(createdAt);
  const head = c ? `作成 ${shortDay(c)}` : "";
  const tail = quoteDateTail({ createdAt, completedOn, status });
  if (!head) return tail.replace(/^[→・]\s*/, "");
  return `${head}${tail.startsWith("→") ? " " : ""}${tail}`;
};
