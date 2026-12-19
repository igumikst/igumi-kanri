import { useState, useEffect, useMemo } from "react";
import { supabase } from "../lib/supabase";
import { TAX_RATE_PERCENT } from "../lib/quoteExport/loadQuoteForExport";

// 概算費用計算(現場用・2026-11-30)
// お客さんに「だいたいいくら?」と聞かれたとき、現場の人がスマホで、その場で概算を出す画面。
// 項目と金額は、単価表(price_items)の中で「概算に出す」とチェックした項目だけを読む(虎生の指示 2026-11-30)。
// どれを出すかは、単価・原価管理の画面でチェックして home_settings(gaisan_items)に保存する(Supabase不要)。
// タブは、その項目のグループ(price_groups)ごとに自動で分かれる。値段も「どれを出すか」も、全部あの画面から管理できる。
// 「漏水配管修繕工事費」は、その種類の工事の基本料(材料に加算されるもの)。グループの材料を選んだら、
// 自動で1つ追加する(入れ忘れ防止。手で消したら、そのあとは勝手に戻さない)。
// 単価(項目ごとの金額)は、画面にもコピーする文章にも出さない。見えるのはトータルだけ(虎生の指示 2026-11-30。
// 単価は社外に知られたくないため。合計の計算には使うので、データとしては読んでいる)。
// 金額はあくまで概算: 正式な金額は見積書で出す前提(コピーする文章にもその一言を入れる)。

const yen = (n) => "¥" + Math.round(Number(n) || 0).toLocaleString();
const norm = (s) => (s == null ? "" : String(s)).normalize("NFKC").toLowerCase().replace(/\s+/g, "");
const FEE_MARK = norm("漏水配管修繕工事費"); // この名前の項目は、グループの基本工事費
// 2つのモード。survey=調査復旧(これまでの「概算に出す」を引き継ぐ) / restore=復旧のみ
const MODES = [
  { key: "survey", label: "調査と同時に復旧(調査復旧)", short: "今日(調査と同時)", settingId: "gaisan_items" },
  { key: "restore", label: "後日の復旧", short: "後日", settingId: "gaisan_items_restore" },
];
// 後日の基本料金は、作業する人数で決まる(1名/2名)。調査復旧は配管の種類で工事費が決まるので、別のしくみ。
// しばらく固定(虎生の指示 2026-12-05)。金額が変わったら、ここの数字を直すだけでOK。
const RESTORE_FEE = { 1: 50000, 2: 83000 };

export default function GaisanCalc({ cust, pp, nav, solo }) {
  const [sections, setSections] = useState([]); // 材料のタブ(今日/後日で共通。1回選べば両方の金額が出る)
  const [mode, setMode] = useState("survey");
  const [tab, setTab] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [picked, setPicked] = useState([]);
  const [manual, setManual] = useState({ name: "", price: "" }); // その場だけの手入力(保存しない)
  const [copied, setCopied] = useState(false);
  const [showHelp, setShowHelp] = useState(false); // 「はじめての人へ」の説明を開いてるか
  const [linkCopied, setLinkCopied] = useState(false); // 外注さん用URLをコピーしたか(共有ボタンの表示用)
  const [propName, setPropName] = useState(""); // 物件名(任意。コピー文の先頭に入る)
  const [memo, setMemo] = useState(""); // 備考(任意。コピー文の最後に入る)
  const [persons, setPersons] = useState(1); // 後日モードの人数(1 or 2)。これで基本料金が変わる
  const [revealedSig, setRevealedSig] = useState(null); // 「金額を出す」を押したときの選択の記録。選択が変わると自動で隠れる(タップ中は出ない=一揮さんの条件)

  useEffect(() => {
    const load = async () => {
      try {
        // 1) 2つのモードの「概算に出す」項目ID
        const [{ data: gsS }, { data: gsR }] = await Promise.all([
          supabase.from("home_settings").select("value").eq("id", "gaisan_items").maybeSingle(),
          supabase.from("home_settings").select("value").eq("id", "gaisan_items_restore").maybeSingle(),
        ]);
        const surveyIds = Array.isArray(gsS?.value?.ids) ? gsS.value.ids : [];
        const restoreIds = Array.isArray(gsR?.value?.ids) ? gsR.value.ids : [];
        const allIds = [...new Set([...surveyIds, ...restoreIds])];
        if (!allIds.length) { setSections([]); setLoading(false); return; }
        // 2) 対象の項目と、タブ名・並び用のグループ
        const [{ data: items, error: iErr }, { data: groups }] = await Promise.all([
          supabase.from("price_items").select("id,name,spec,unit,sale_price,price_group_id,is_active,sort_order").in("id", allIds).order("sort_order"),
          supabase.from("price_groups").select("id,name,sort_order"),
        ]);
        if (iErr) throw iErr;
        const gById = Object.fromEntries((groups || []).map((g) => [g.id, g]));
        // 指定IDの項目を、グループごとにまとめてタブにする
        const buildSections = (ids) => {
          const set = new Set(ids);
          const byGroup = new Map();
          for (const r of items || []) {
            if (r.is_active === false || !set.has(r.id)) continue;
            const name = (r.name || "").trim();
            const price = Math.round(Number(r.sale_price));
            if (!name || !Number.isFinite(price) || price < 0) continue;
            const g = gById[r.price_group_id];
            const gkey = r.price_group_id || "_";
            if (!byGroup.has(gkey)) byGroup.set(gkey, { label: (g?.name || "その他").trim(), order: g?.sort_order ?? 9999, items: [] });
            byGroup.get(gkey).items.push({ id: r.id, name, spec: (r.spec || "").trim(), unit: (r.unit || "").trim(), price });
          }
          const secs = [...byGroup.values()].filter((s) => s.items.length).sort((a, b) => a.order - b.order);
          secs.forEach((s, idx) => { s.idx = idx; s.items.forEach((it) => (it.section = idx)); });
          return secs;
        };
        // 今日も後日も、使う材料は同じ。両方のチェックを合算(union)して、1つの材料リストにする。
        // こうすると、材料を1回選ぶだけで、今日/後日のボタンを切り替えて両方の金額が見られる。
        setSections(buildSections(allIds));
      } catch (e) {
        console.warn("概算費用計算の読み込みエラー:", e?.message);
        setLoadError(true);
      }
      setLoading(false);
    };
    load();
  }, []);

  // 今日⇄後日の切替。材料の選択はそのまま残す(工事費の計算だけ変わる。1回選べば両方の金額が見られる)
  const switchMode = (m) => setMode(m);

  const allItems = useMemo(() => sections.flatMap((s) => s.items), [sections]);
  // グループごとの基本工事費(名前に「漏水配管修繕工事費」が入っている項目)
  const feeOf = useMemo(() => sections.map((s) => s.items.find((it) => norm(it.name).includes(FEE_MARK)) || null), [sections]);
  const itemCount = allItems.length;

  // 工事費(漏水配管修繕工事費)は一覧に出さない。材料を選んだら自動でつくので、タップは不要
  const isFee = (it) => norm(it.name).includes(FEE_MARK);
  // 選んだタブの項目を出す(工事費は裏で合計に入るので一覧には出さない)
  const shown = useMemo(() => (sections[tab]?.items || []).filter((it) => !isFee(it)), [sections, tab]);

  const pickedQty = useMemo(() => {
    const m = {};
    for (const p of picked) m[p.key] = p.qty;
    return m;
  }, [picked]);

  const addItem = (it) => {
    setPicked((prev) => {
      const key = `db:${it.id}`;
      const i = prev.findIndex((p) => p.key === key);
      if (i >= 0) return prev.map((p, idx) => (idx === i ? { ...p, qty: (Number(p.qty) || 0) + 1 } : p));
      // section を覚えておく(そのグループの工事費を、合計に自動で足すため)
      return [...prev, { key, name: it.name, spec: it.spec, unit: it.unit, price: it.price, qty: 1, manual: false, section: it.section }];
    });
  };

  // リストの行から数量を1減らす。0になったら選択から外す(その場でマイナスできるように)
  const decFromList = (it) => {
    const key = `db:${it.id}`;
    setPicked((prev) => {
      const p = prev.find((x) => x.key === key);
      if (!p) return prev;
      const q = (Number(p.qty) || 0) - 1;
      if (q <= 0) return prev.filter((x) => x.key !== key);
      return prev.map((x) => (x.key === key ? { ...x, qty: q } : x));
    });
  };

  const addManual = () => {
    const name = manual.name.trim();
    const price = Math.round(Number(manual.price));
    if (!name) { alert("項目の名前を入れてください"); return; }
    if (manual.price === "" || !Number.isFinite(price) || price < 0) { alert("金額は0以上の数字で入れてください"); return; }
    setPicked((prev) => [...prev, { key: `m:${Date.now()}`, name, spec: "", unit: "", price, qty: 1, manual: true }]);
    setManual({ name: "", price: "" });
  };

  const setQty = (key, v) => setPicked((prev) => prev.map((p) => (p.key === key ? { ...p, qty: v } : p)));
  const stepQty = (key, d) =>
    setPicked((prev) => prev.map((p) => (p.key === key ? { ...p, qty: Math.max(1, (Number(p.qty) || 0) + d) } : p)));
  const removeItem = (key) => setPicked((prev) => prev.filter((p) => p.key !== key));

  const lineTotal = (p) => Math.round((Number(p.price) || 0) * (Number(p.qty) || 0));
  // 工事費(漏水配管修繕工事費)は画面に出さず、裏で合計に足す。
  // 材料を選んだグループごとに、そのグループの工事費を1つ分だけ加える(虎生の指示 2026-11-30)
  const feeTotal = useMemo(() => {
    // 後日モードは、人数ぶんの基本料金を1つだけ足す。
    // 材料を選ばなくても、人数を選んだ時点でかかる(現場に行く時点で発生する基本料金のため)
    if (mode === "restore") return Math.round(RESTORE_FEE[persons] || 0);
    // 調査復旧は、材料を選んだグループごとに、そのグループの工事費を1つずつ足す
    const secs = new Set();
    for (const p of picked) if (!p.manual && p.section != null) secs.add(p.section);
    let t = 0;
    for (const s of secs) { const fee = feeOf[s]; if (fee) t += Math.round(Number(fee.price) || 0); }
    return t;
  }, [mode, persons, picked, feeOf]);
  // 今日モードで、工事費のあるグループ(通常・フレキなど)を2種類以上またいで選んでいるか。
  // またいでいると工事費が2種類分ついて金額が過大になる。金額は自動で直さず、注意だけ出す(どちらを外すかは人が判断)
  const pickedFeeGroups = useMemo(() => {
    const secs = new Set();
    for (const p of picked) if (!p.manual && p.section != null && feeOf[p.section]) secs.add(p.section);
    return [...secs];
  }, [picked, feeOf]);
  const multiTypeWarn = mode === "survey" && pickedFeeGroups.length >= 2;
  const pickedFeeGroupNames = pickedFeeGroups.map((i) => sections[i]?.label).filter(Boolean);

  const rawSubtotal = picked.reduce((s, p) => s + lineTotal(p), 0) + feeTotal;
  // 税抜の合計は、千円単位に切り上げる(虎生の指示 2026-11-30)。例: 23,100 → 24,000
  const subtotal = rawSubtotal > 0 ? Math.ceil(rawSubtotal / 1000) * 1000 : 0;
  // 概算は「幅」で伝える(損しないよう、税抜を四捨五入で万に丸め、上に+1万)。虎生の指示 2026-12-08
  // 例: 税抜31,000 → 3万〜4万円 / 48,000 → 5万〜6万円
  const rangeLow = subtotal > 0 ? Math.round(subtotal / 10000) * 10000 : 0;
  const rangeHigh = rangeLow + 10000;
  const rangeText = subtotal <= 0 ? "" : rangeLow === 0 ? "1万円以内" : `${rangeLow / 10000}万〜${rangeHigh / 10000}万円`;
  // 税込のおおよその額(社内の目安用・画面にだけ出す)。幅の上下に消費税を足しただけのざっくり値
  const taxFactor = 1 + TAX_RATE_PERCENT / 100;
  const taxInclText = subtotal <= 0 ? "" : rangeLow === 0 ? `税込 約 ${yen(10000 * taxFactor)}以内` : `税込 約 ${yen(rangeLow * taxFactor)}〜${yen(rangeHigh * taxFactor)}`;
  // 「金額を出す」を押したときの選択と、今の選択が同じときだけ金額を表示。選択(材料・今日後日・人数)が変わると自動で隠れる
  const selectionSig = useMemo(() => JSON.stringify([mode, persons, picked.map((p) => [p.key, p.qty])]), [mode, persons, picked]);
  const revealed = revealedSig !== null && revealedSig === selectionSig;

  const copyText = async () => {
    // 項目ごとの金額は入れない(トータルだけ)
    const lines = picked.map((p) => `・${p.name}${p.spec ? `(${p.spec})` : ""} ×${Number(p.qty) || 0}${p.unit || ""}`);
    const text = [
      "【概算のご案内】",
      ...(propName.trim() ? [propName.trim()] : []),
      // 案件名の1行下に、どちらの復旧かを・なしで入れる(虎生の指示 2026-12-12)
      // 今日=調査時の復旧工事費 / 後日=後日復旧工事費(人数)
      mode === "restore" ? `後日復旧工事費(${persons}名)` : "調査時の復旧工事費",
      "",
      ...lines,
      "",
      `概算 ${rangeText}(税抜)`,
      ...(memo.trim() ? ["", "【備考】", memo.trim()] : []),
    ].join("\n");
    const done = () => { setCopied(true); setTimeout(() => setCopied(false), 1800); };
    try {
      await navigator.clipboard.writeText(text);
      done();
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); done(); } catch { alert("コピーできませんでした"); }
      document.body.removeChild(ta);
    }
  };

  const card = { background: "#fff", borderRadius: 14, padding: "14px 16px", boxShadow: "0 2px 8px rgba(0,0,0,0.07)", marginBottom: 12 };
  const label = { fontSize: 11, color: "#9CA3AF", fontWeight: 700, marginBottom: 6 };
  const inp = { border: "1.5px solid #E5E7EB", borderRadius: 8, padding: "10px 12px", fontSize: 14, outline: "none", color: "#1F2937", boxSizing: "border-box", width: "100%" };
  const qtyBtn = { width: 34, height: 34, borderRadius: 8, border: "1.5px solid #E5E7EB", background: "#F9FAFB", fontSize: 16, fontWeight: 800, color: "#374151", cursor: "pointer", flexShrink: 0 };
  const listBtn = { width: 30, height: 30, borderRadius: 8, border: "1.5px solid #E5E7EB", background: "#F9FAFB", fontSize: 16, fontWeight: 800, color: "#374151", cursor: "pointer", flexShrink: 0, lineHeight: 1, padding: 0 };

  return (
    <div style={{ fontFamily: "'Hiragino Sans','Yu Gothic',sans-serif", background: "#F0F4F8", minHeight: "100vh", ...pp }}>
      <div style={{ background: `linear-gradient(135deg,${cust.c1},${cust.c2})`, padding: "16px 20px", position: "sticky", top: 0, zIndex: 50 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {!solo && <button onClick={() => nav("home")} style={{ background: "rgba(255,255,255,0.2)", border: "none", color: "#fff", borderRadius: 8, padding: "6px 12px", fontSize: 13, cursor: "pointer", fontWeight: 700 }}>←</button>}
          <div style={{ flex: 1 }}>
            <div style={{ color: "#fff", fontWeight: 800, fontSize: 18 }}>🔧 復旧工事の概算</div>
            <div style={{ color: "rgba(255,255,255,0.85)", fontSize: 12, marginTop: 2, fontWeight: 600 }}>復旧作業の金額を算出するツールです</div>
          </div>
          {!solo && (
            <button
              onClick={async () => {
                const url = `${window.location.origin}/?tool=gaisan`;
                try { await navigator.clipboard.writeText(url); } catch { window.prompt("このURLをコピーしてください", url); }
                setLinkCopied(true); setTimeout(() => setLinkCopied(false), 1800);
              }}
              style={{ background: "rgba(255,255,255,0.2)", border: "none", color: "#fff", borderRadius: 8, padding: "6px 10px", fontSize: 11, cursor: "pointer", fontWeight: 700, flexShrink: 0 }}>
              {linkCopied ? "✅ コピー済" : "🔗 外注さん用URL"}
            </button>
          )}
        </div>
      </div>

      <div style={{ padding: "16px 16px 40px", maxWidth: 560, margin: "0 auto" }}>
        {/* このツールの説明 */}
        <div style={{ background: "#fff", borderRadius: 14, padding: "14px 16px", boxShadow: "0 2px 8px rgba(0,0,0,0.07)", marginBottom: 12, textAlign: "center" }}>
          <div style={{ fontSize: 13, color: "#374151", fontWeight: 700 }}>使った材料をタップして、上から順に進めてください</div>
          <div style={{ fontSize: 11, color: "#9CA3AF", marginTop: 4 }}>※復旧工事分の概算です(調査費は別)</div>
        </div>

        {/* はじめての人へ(用語と使い方。普段は閉じていて、タップで開く) */}
        <div style={{ marginBottom: 12 }}>
          <button onClick={() => setShowHelp((v) => !v)}
            style={{ width: "100%", padding: "14px 16px", borderRadius: 12, border: "2px solid #2563EB", background: "#EFF6FF", color: "#1A3A5C", fontWeight: 800, fontSize: 15, cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", boxShadow: "0 2px 8px rgba(37,99,235,0.18)" }}>
            <span>ℹ️ はじめての人へ(用語と使い方)</span>
            <span style={{ fontSize: 13, fontWeight: 700, color: "#2563EB" }}>{showHelp ? "▲ 閉じる" : "▼ 開く"}</span>
          </button>
          {showHelp && (
            <div style={{ marginTop: 8, padding: "14px 16px", borderRadius: 12, background: "#F8FAFC", border: "1.5px solid #E5E7EB", fontSize: 13, color: "#374151", lineHeight: 1.75 }}>
              <div style={{ fontWeight: 800, color: "#1A3A5C" }}>■ このツールで出るのは?</div>
              <div style={{ marginBottom: 10 }}>「復旧工事」のだいたいの金額だけ。<br />※漏水の「調査費」は入っていません(調査費は別)。</div>

              <div style={{ fontWeight: 800, color: "#1A3A5C" }}>■ 復旧工事って?</div>
              <div style={{ marginBottom: 10 }}>漏水した配管を直す工事のこと。</div>

              <div style={{ fontWeight: 800, color: "#1A3A5C" }}>■ 今日 / 後日 のちがい</div>
              <div style={{ marginBottom: 10 }}>・今日(調査と同時):調査に行って、その日のうちに復旧まで終わらせた場合。<br />&#12288;→ 使った配管に合わせて「通常」か「フレキ」を選ぶ<br />・後日:別の日にあらためて復旧に行く場合。<br />&#12288;→ 行く人数(1名/2名)を選ぶ</div>

              <div style={{ fontWeight: 800, color: "#1A3A5C" }}>■ 出てくる金額について</div>
              <div style={{ marginBottom: 10 }}>・「インテリア出し」＝元請け(担当者)に出す金額。原価や社内価格ではない。<br />・あくまで概算。担当者には「目安」として伝えればOK。<br />・正確な金額は見積書で出す。</div>

              <div style={{ fontWeight: 800, color: "#1A3A5C" }}>■ 使い方</div>
              <div>1. 材料をタップで選ぶ(＋/−で数量)<br />2.「金額を出す」を押す<br />3. 出た「◯万〜◯万円」をコピーして貼る</div>
            </div>
          )}
        </div>

        {/* 項目(2種類のタブ+検索)。材料はここで選ぶ。選んだら下のカードに金額が出る */}
        <div style={card}>
          <div style={{ fontSize: 14, fontWeight: 800, color: "#1A3A5C", marginBottom: 2 }}>🔧 復旧で使った部材・作業を選んでください</div>
          <div style={{ ...label, marginTop: 0 }}>タップで追加。右の ＋/− で数量を増減できます</div>
          {sections.length > 1 && (
            <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
              {sections.map((s, i) => (
                <button key={s.label + i} onClick={() => setTab(i)}
                  style={{ flex: 1, padding: "9px 4px", borderRadius: 10, fontSize: 12, fontWeight: 800, cursor: "pointer", lineHeight: 1.2,
                    border: tab === i ? "2px solid #1A3A5C" : "1.5px solid #E5E7EB",
                    background: tab === i ? "#EFF6FF" : "#fff", color: tab === i ? "#1A3A5C" : "#6B7280" }}>
                  {s.label}
                </button>
              ))}
            </div>
          )}
          {loading ? (
            <div style={{ textAlign: "center", padding: 24, color: "#9CA3AF", fontSize: 13 }}>読み込み中...</div>
          ) : loadError ? (
            <div style={{ textAlign: "center", padding: 24, color: "#DC2626", fontSize: 13 }}>項目の読み込みに失敗しました。通信を確認して、開き直してください</div>
          ) : itemCount === 0 ? (
            <div style={{ textAlign: "center", padding: "24px 12px", color: "#9CA3AF", fontSize: 13 }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>📭</div>
              概算に出す項目が、まだ選ばれていません。<br />単価・原価管理の画面で、各項目の「💰調査と同時」か「💰後日の復旧」にチェックを入れると、ここに並びます
            </div>
          ) : shown.length === 0 ? (
            <div style={{ textAlign: "center", padding: 20, color: "#9CA3AF", fontSize: 13 }}>
              このタブに項目がありません。<br />下の「その場だけの手入力」で金額を入れられます
            </div>
          ) : (
            <div style={{ maxHeight: 340, overflowY: "auto", overflowX: "hidden", paddingRight: 10 }}>
              {shown.map((it) => {
                const q = pickedQty[`db:${it.id}`] || 0;
                return (
                  <div key={it.id} style={{ display: "flex", alignItems: "center", gap: 6, width: "100%", background: q ? "#EFF6FF" : "#fff", borderBottom: "1px solid #F3F4F6", padding: "8px 6px" }}>
                    <div onClick={() => addItem(it)} style={{ flex: 1, minWidth: 0, cursor: "pointer", padding: "4px 0" }}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: "#1F2937", overflowWrap: "anywhere" }}>{it.name}</div>
                      {it.spec && (
                        <div style={{ fontSize: 10, color: "#9CA3AF", marginTop: 1 }}>{it.spec}</div>
                      )}
                    </div>
                    {q > 0 && (
                      <>
                        <button onClick={() => decFromList(it)} style={listBtn}>−</button>
                        <span style={{ fontSize: 12, fontWeight: 800, color: "#2563EB", minWidth: 36, textAlign: "center" }}>×{q}{it.unit}</span>
                      </>
                    )}
                    <button onClick={() => addItem(it)} style={listBtn}>＋</button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* その場だけの手入力(保存しない)。材料に無いものは、ここで足す。金額は下のカードに出る */}
        <div style={card}>
          <div style={label}>一覧にない材料(保存はされません)</div>
          <div style={{ display: "flex", gap: 8 }}>
            <input value={manual.name} onChange={(e) => setManual((m) => ({ ...m, name: e.target.value }))} placeholder="項目の名前" style={{ ...inp, flex: 1 }} />
            <input value={manual.price} onChange={(e) => setManual((m) => ({ ...m, price: e.target.value }))} placeholder="金額" type="number" inputMode="numeric" min="0" style={{ ...inp, width: 96 }} />
            <button onClick={addManual} style={{ padding: "0 16px", borderRadius: 8, border: "none", background: "#E07B39", color: "#fff", fontWeight: 800, fontSize: 14, cursor: "pointer", flexShrink: 0 }}>追加</button>
          </div>
          <div style={{ fontSize: 11, color: "#9A3412", background: "#FEF3C7", borderRadius: 8, padding: "8px 10px", marginTop: 8, fontWeight: 700 }}>
            💡 一覧にないものは、購入価格×1.5で計算
          </div>
        </div>

        {/* 今日/後日の切替+合計。材料は上で選ぶ。ここのボタンで今日⇄後日を切り替えると、材料そのままで金額だけ入れ替わる */}
        <div style={card}>
          <div style={label}>どっちの金額?(材料そのまま・ボタンで切り替え)</div>
          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            {MODES.map((m) => (
              <button key={m.key} onClick={() => switchMode(m.key)}
                style={{ flex: 1, padding: "11px 6px", borderRadius: 12, fontSize: 13, fontWeight: 800, cursor: "pointer",
                  border: mode === m.key ? "2px solid #E07B39" : "1.5px solid #E5E7EB",
                  background: mode === m.key ? "#FDF6E7" : "#fff", color: mode === m.key ? "#9A3412" : "#9CA3AF" }}>
                {m.short}
              </button>
            ))}
          </div>
          {mode === "restore" && (
            <div style={{ marginBottom: 12 }}>
              <div style={label}>作業する人数(後日の基本料金)</div>
              <div style={{ display: "flex", gap: 8 }}>
                {[1, 2].map((n) => (
                  <button key={n} onClick={() => setPersons(n)}
                    style={{ flex: 1, padding: "10px 6px", borderRadius: 10, fontSize: 14, fontWeight: 800, cursor: "pointer",
                      border: persons === n ? "2px solid #E07B39" : "1.5px solid #E5E7EB",
                      background: persons === n ? "#FDF6E7" : "#fff", color: persons === n ? "#9A3412" : "#9CA3AF" }}>
                    {n}名
                  </button>
                ))}
              </div>
            </div>
          )}
          {picked.length > 0 && <div style={label}>選んだ項目</div>}
            {picked.map((p) => (
              <div key={p.key} style={{ borderBottom: "1px solid #F3F4F6", padding: "8px 0" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: "#1F2937", overflowWrap: "anywhere" }}>
                      {p.name}
                      {p.manual && <span style={{ fontSize: 10, color: "#D97706", background: "#FEF3C7", borderRadius: 6, padding: "1px 6px", marginLeft: 6, fontWeight: 700 }}>手入力</span>}
                    </div>
                    {(p.spec || p.unit) && <div style={{ fontSize: 11, color: "#9CA3AF", marginTop: 2 }}>{p.spec}{p.unit ? `（${p.unit}）` : ""}</div>}
                  </div>
                  <button onClick={() => removeItem(p.key)} style={{ border: "none", background: "none", color: "#9CA3AF", fontSize: 16, cursor: "pointer", padding: 4, flexShrink: 0 }}>✕</button>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
                  <button onClick={() => stepQty(p.key, -1)} style={qtyBtn}>−</button>
                  <input
                    type="number" inputMode="decimal" min="0" step="any" value={p.qty}
                    onChange={(e) => setQty(p.key, e.target.value)}
                    style={{ ...inp, width: 76, textAlign: "center", padding: "8px 6px" }}
                  />
                  <button onClick={() => stepQty(p.key, 1)} style={qtyBtn}>＋</button>
                  {p.unit && <span style={{ fontSize: 13, color: "#6B7280", fontWeight: 700 }}>{p.unit}</span>}
                  <div style={{ flex: 1 }} />
                </div>
              </div>
            ))}
            {(picked.length > 0 || mode === "restore") ? (
              <>
                {multiTypeWarn && (
                  <div style={{ background: "#FEE2E2", border: "1.5px solid #FCA5A5", borderRadius: 10, padding: "10px 12px", marginTop: 10, color: "#B91C1C", fontWeight: 800, fontSize: 12.5, lineHeight: 1.45 }}>
                    ⚠ {pickedFeeGroupNames.map((n, i) => <span key={i}>{i > 0 ? "と" : ""}「{n}」</span>)}の両方が選ばれています。<br />復旧工事はどちらか一方です。いまは工事費が2種類分ついて、金額が高くなっています。どちらかの材料を外してください
                  </div>
                )}
                {revealed ? (
                  <>
                <div style={{ paddingTop: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <span style={{ fontSize: 14, fontWeight: 800, color: "#374151" }}>概算の目安(税抜)</span>
                    <span style={{ fontSize: 24, fontWeight: 900, color: "#E07B39" }}>{rangeText}</span>
                  </div>
                  {/* 税込のおおよそ(社内の目安用)。担当者に伝えるのは税抜の幅 */}
                  <div style={{ fontSize: 11, color: "#9CA3AF", textAlign: "right" }}>{taxInclText}</div>
                </div>
                {/* あくまで概算の注意(金額のすぐ下に出す) */}
                <div style={{ fontSize: 12, color: "#9A3412", background: "#FEF3C7", borderRadius: 8, padding: "8px 10px", marginTop: 10, fontWeight: 700, textAlign: "center" }}>
                  ⚠ この金額はインテリア出しの概算金額です。<br />担当者には「目安」としてお伝えください
                </div>
                {/* 物件名(任意。コピー文の先頭に入る) */}
                <div style={{ marginTop: 12 }}>
                  <div style={{ ...label }}>物件名(コピーして他の人に共有するときに表示されます)</div>
                  <input value={propName} onChange={(e) => setPropName(e.target.value)} placeholder="例: ライオンズマンション浜田山101" style={{ ...inp }} />
                </div>
                {/* 備考(任意。コピー文の最後に【備考】として入る) */}
                <div style={{ marginTop: 10 }}>
                  <div style={{ ...label }}>備考(コピーに入ります)</div>
                  <textarea value={memo} onChange={(e) => setMemo(e.target.value)} rows={2} placeholder="例: ○○は別途お見積り / 既存部材を再利用 など" style={{ ...inp, resize: "vertical", fontFamily: "inherit" }} />
                </div>
                <button onClick={copyText}
                  style={{ width: "100%", marginTop: 10, padding: "12px", borderRadius: 10, border: "none", background: copied ? "#059669" : "#1A3A5C", color: "#fff", fontWeight: 800, fontSize: 14, cursor: "pointer" }}>
                  {copied ? "✅ コピーしました" : "📋 文章でコピー(LINEに貼れる形)"}
                </button>
                <div style={{ fontSize: 10, color: "#9CA3AF", marginTop: 6, textAlign: "center" }}>※概算です。正式な金額は見積書で出してください</div>
                  </>
                ) : (
                  <button onClick={() => setRevealedSig(selectionSig)}
                    style={{ width: "100%", marginTop: 12, padding: "16px", borderRadius: 12, border: "none", background: "#E07B39", color: "#fff", fontWeight: 900, fontSize: 16, cursor: "pointer" }}>
                    💰 金額を出す
                  </button>
                )}
              </>
            ) : (
              <div style={{ padding: "16px 8px", textAlign: "center", color: "#9CA3AF", fontSize: 13 }}>
                ⬆ 上で使った材料をタップすると、ここに金額が出ます
              </div>
            )}
          </div>
      </div>
    </div>
  );
}
