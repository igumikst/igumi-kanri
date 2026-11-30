import { useState, useEffect, useMemo } from "react";
import { supabase } from "../lib/supabase";
import { TAX_RATE_PERCENT, TAX_ROUNDING, roundBy } from "../lib/quoteExport/loadQuoteForExport";

// 概算費用計算(現場用・2026-11-30)
// お客さんに「だいたいいくら?」と聞かれたとき、現場の人がスマホで、その場で概算を出す画面。
// 項目と金額は、「単価表」という名前の見積(いちばん新しいもの)の明細だけを使う(虎生の指示 2026-11-30)。
// 単価表は、見積ソフトで作ったExcelを「見積ファイルから登録」で取り込んで管理する。
// 値段を変えるときは、直した単価表をもう一度取り込めば、新しいほうが自動で使われる。
// 「漏水配管修繕工事費」の行で区切って、2種類(タブ)に分ける。区切り行の規格がタブの名前になる。
// 新しい表は作らない(DBの変更なし)。このページは「読むだけ」で、原価(quote_item_costs)は読まない。
// 金額はあくまで概算: 正式な金額は見積書で出す前提(コピーする文章にもその一言を入れる)。

const norm = (s) => (s == null ? "" : String(s)).normalize("NFKC").toLowerCase().replace(/\s+/g, "");
const yen = (n) => "¥" + Math.round(Number(n) || 0).toLocaleString();
const SECTION_MARK = norm("漏水配管修繕工事費"); // この名前の行から、新しいグループが始まる

export default function GaisanCalc({ cust, pp, nav }) {
  const [sections, setSections] = useState([]); // [{label, items:[{id,name,spec,unit,price,section}]}]
  const [skipped, setSkipped] = useState([]); // 単価が入っていなくて出せなかった項目名
  const [sourceTitle, setSourceTitle] = useState("");
  const [tab, setTab] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState([]);
  const [manual, setManual] = useState({ name: "", price: "" }); // その場だけの手入力(保存しない)
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const { data: quotes, error: qErr } = await supabase
          .from("quotes")
          .select("id,title,created_at")
          .ilike("title", "%単価表%")
          .order("created_at", { ascending: false })
          .limit(1);
        if (qErr) throw qErr;
        if (!quotes?.length) { setSections([]); setLoading(false); return; }
        setSourceTitle(quotes[0].title || "単価表");
        const { data: lines, error: iErr } = await supabase
          .from("quote_items")
          .select("name,spec,unit,sale_price,sort_order")
          .eq("quote_id", quotes[0].id)
          .order("sort_order");
        if (iErr) throw iErr;
        const secs = [];
        const skippedNames = [];
        const seen = new Set();
        let current = null;
        for (const l of lines || []) {
          let name = (l.name || "").trim();
          let spec = (l.spec || "").trim();
          const price = Math.round(Number(l.sale_price));
          if (norm(name) === SECTION_MARK) {
            // 区切り行: 新しいグループを始める。この行自体も、工事費として項目に入れる
            current = { label: spec || `工事${secs.length + 1}`, items: [] };
            secs.push(current);
          }
          // 「同材料費」は見積の書き方の都合なので、材料の名前(規格)を項目名にする
          if ((name === "同材料費" || name === "材料費") && spec) { name = spec; spec = ""; }
          if (!name) continue;
          if (!Number.isFinite(price) || price <= 0) { if (norm(name) !== SECTION_MARK) skippedNames.push(name); continue; }
          const key = norm(name) + "|" + norm(spec);
          if (seen.has(key)) continue;
          seen.add(key);
          if (!current) { current = { label: "その他", items: [] }; secs.push(current); }
          current.items.push({ id: key, name, spec, unit: (l.unit || "").trim(), price, section: secs.length - 1 });
        }
        setSections(secs.filter((s) => s.items.length));
        setSkipped(skippedNames);
      } catch (e) {
        console.warn("概算費用計算の読み込みエラー:", e?.message);
        setLoadError(true);
      }
      setLoading(false);
    };
    load();
  }, []);

  const allItems = useMemo(() => sections.flatMap((s) => s.items), [sections]);
  const itemCount = allItems.length;

  // 検索中は全グループ横断で探し、検索していないときは選んだタブの項目を出す
  const shown = useMemo(() => {
    const k = norm(q);
    if (k) return allItems.filter((it) => (norm(it.name) + norm(it.spec)).includes(k));
    return sections[tab]?.items || [];
  }, [q, allItems, sections, tab]);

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
      return [...prev, { key, name: it.name, spec: it.spec, unit: it.unit, price: it.price, qty: 1, manual: false }];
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
  const subtotal = picked.reduce((s, p) => s + lineTotal(p), 0);
  // 消費税は見積書と同じ決まり(10%・1円未満切り捨て)で計算して、ズレを無くす
  const tax = roundBy(TAX_ROUNDING, (subtotal * TAX_RATE_PERCENT) / 100);
  const taxIncl = subtotal + tax;

  const copyText = async () => {
    const lines = picked.map((p) => `・${p.name}${p.spec ? `(${p.spec})` : ""} ${yen(p.price)} ×${Number(p.qty) || 0} = ${yen(lineTotal(p))}`);
    const text = [
      "【概算のご案内】",
      ...lines,
      `小計(税抜) ${yen(subtotal)}`,
      `消費税(${TAX_RATE_PERCENT}%) ${yen(tax)}`,
      `合計(税込) ${yen(taxIncl)}`,
      "※概算です。正式な金額は見積書でご案内します",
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

  return (
    <div style={{ fontFamily: "'Hiragino Sans','Yu Gothic',sans-serif", background: "#F0F4F8", minHeight: "100vh", ...pp }}>
      <div style={{ background: `linear-gradient(135deg,${cust.c1},${cust.c2})`, padding: "16px 20px", position: "sticky", top: 0, zIndex: 50 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button onClick={() => nav("home")} style={{ background: "rgba(255,255,255,0.2)", border: "none", color: "#fff", borderRadius: 8, padding: "6px 12px", fontSize: 13, cursor: "pointer", fontWeight: 700 }}>←</button>
          <div style={{ flex: 1 }}>
            <div style={{ color: "#fff", fontWeight: 800, fontSize: 18 }}>💰 概算費用計算</div>
            <div style={{ color: "rgba(255,255,255,0.7)", fontSize: 11, marginTop: 2 }}>単価表から項目を選ぶと、その場で概算が出ます</div>
          </div>
        </div>
      </div>

      <div style={{ padding: "16px 16px 40px", maxWidth: 560, margin: "0 auto" }}>
        {/* 選んだ項目と合計 */}
        {picked.length > 0 && (
          <div style={card}>
            <div style={label}>選んだ項目</div>
            {picked.map((p) => (
              <div key={p.key} style={{ borderBottom: "1px solid #F3F4F6", padding: "8px 0" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: "#1F2937", overflowWrap: "anywhere" }}>
                      {p.name}
                      {p.manual && <span style={{ fontSize: 10, color: "#D97706", background: "#FEF3C7", borderRadius: 6, padding: "1px 6px", marginLeft: 6, fontWeight: 700 }}>手入力</span>}
                    </div>
                    <div style={{ fontSize: 11, color: "#9CA3AF", marginTop: 2 }}>{p.spec ? `${p.spec}\u3000` : ""}{yen(p.price)}{p.unit ? ` / ${p.unit}` : ""}</div>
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
                  <div style={{ flex: 1, textAlign: "right", fontSize: 15, fontWeight: 800, color: "#1A3A5C" }}>{yen(lineTotal(p))}</div>
                </div>
              </div>
            ))}
            <div style={{ paddingTop: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: "#374151", marginBottom: 2 }}>
                <span style={{ fontWeight: 700 }}>小計(税抜・{picked.length}項目)</span><span style={{ fontWeight: 800 }}>{yen(subtotal)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#6B7280", marginBottom: 4 }}>
                <span>消費税({TAX_RATE_PERCENT}%)</span><span>{yen(tax)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: "#374151" }}>合計(税込)</span>
                <span style={{ fontSize: 22, fontWeight: 900, color: "#E07B39" }}>{yen(taxIncl)}</span>
              </div>
            </div>
            <button onClick={copyText}
              style={{ width: "100%", marginTop: 10, padding: "12px", borderRadius: 10, border: "none", background: copied ? "#059669" : "#1A3A5C", color: "#fff", fontWeight: 800, fontSize: 14, cursor: "pointer" }}>
              {copied ? "✅ コピーしました" : "📋 文章でコピー(LINEに貼れる形)"}
            </button>
            <div style={{ fontSize: 10, color: "#9CA3AF", marginTop: 6, textAlign: "center" }}>※概算です。正式な金額は見積書で出してください</div>
          </div>
        )}

        {/* 項目(2種類のタブ+検索) */}
        <div style={card}>
          <div style={label}>項目をさがす(タップで追加。もう一度タップで数量+1)</div>
          {sections.length > 1 && !norm(q) && (
            <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
              {sections.map((s, i) => (
                <button key={s.label + i} onClick={() => setTab(i)}
                  style={{ flex: 1, padding: "9px 6px", borderRadius: 10, fontSize: 12, fontWeight: 800, cursor: "pointer",
                    border: tab === i ? "2px solid #1A3A5C" : "1.5px solid #E5E7EB",
                    background: tab === i ? "#EFF6FF" : "#fff", color: tab === i ? "#1A3A5C" : "#6B7280" }}>
                  {s.label}
                </button>
              ))}
            </div>
          )}
          <input
            value={q} onChange={(e) => setQ(e.target.value)} placeholder="例: 銅変換 / エルボ / フレキ"
            style={{ ...inp, marginBottom: 10 }}
          />
          {loading ? (
            <div style={{ textAlign: "center", padding: 24, color: "#9CA3AF", fontSize: 13 }}>読み込み中...</div>
          ) : loadError ? (
            <div style={{ textAlign: "center", padding: 24, color: "#DC2626", fontSize: 13 }}>項目の読み込みに失敗しました。通信を確認して、開き直してください</div>
          ) : itemCount === 0 ? (
            <div style={{ textAlign: "center", padding: "24px 12px", color: "#9CA3AF", fontSize: 13 }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>📭</div>
              「単価表」という名前の見積が、まだ登録されていません。<br />「見積ファイルから登録」で、単価表のExcelを取り込むと、ここに並びます
            </div>
          ) : shown.length === 0 ? (
            <div style={{ textAlign: "center", padding: 20, color: "#9CA3AF", fontSize: 13 }}>
              「{q}」に合う項目が見つかりません。<br />下の「その場だけの手入力」で金額を入れられます
            </div>
          ) : (
            <div style={{ maxHeight: 340, overflowY: "auto" }}>
              {shown.map((it) => (
                <button key={it.id} onClick={() => addItem(it)}
                  style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", textAlign: "left", background: pickedQty[`db:${it.id}`] ? "#EFF6FF" : "#fff", border: "none", borderBottom: "1px solid #F3F4F6", padding: "12px 6px", cursor: "pointer" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: "#1F2937", overflowWrap: "anywhere" }}>{it.name}</div>
                    {(it.spec || it.unit || (norm(q) && sections[it.section])) && (
                      <div style={{ fontSize: 10, color: "#9CA3AF", marginTop: 1 }}>
                        {norm(q) && sections[it.section] ? `[${sections[it.section].label}] ` : ""}{it.spec}{it.unit ? `（${it.unit}）` : ""}
                      </div>
                    )}
                  </div>
                  {pickedQty[`db:${it.id}`] && (
                    <span style={{ fontSize: 11, fontWeight: 800, color: "#2563EB", background: "#DBEAFE", borderRadius: 10, padding: "2px 8px", flexShrink: 0 }}>×{pickedQty[`db:${it.id}`]}</span>
                  )}
                  <div style={{ fontSize: 14, fontWeight: 800, color: "#1A3A5C", flexShrink: 0 }}>{yen(it.price)}</div>
                </button>
              ))}
            </div>
          )}
          {!loading && !loadError && itemCount > 0 && (
            <div style={{ fontSize: 10, color: "#9CA3AF", marginTop: 8 }}>
              単価は、見積「{sourceTitle}」(いちばん新しい単価表)から自動で取っています({itemCount}項目)
              {skipped.length > 0 && <><br />単価が入っていないため出せない項目: {skipped.join("、")}</>}
            </div>
          )}
        </div>

        {/* その場だけの手入力(保存しない) */}
        <div style={card}>
          <div style={label}>その場だけの手入力(一覧に無い項目。保存はされません)</div>
          <div style={{ display: "flex", gap: 8 }}>
            <input value={manual.name} onChange={(e) => setManual((m) => ({ ...m, name: e.target.value }))} placeholder="項目の名前" style={{ ...inp, flex: 1 }} />
            <input value={manual.price} onChange={(e) => setManual((m) => ({ ...m, price: e.target.value }))} placeholder="金額" type="number" inputMode="numeric" min="0" style={{ ...inp, width: 96 }} />
            <button onClick={addManual} style={{ padding: "0 16px", borderRadius: 8, border: "none", background: "#E07B39", color: "#fff", fontWeight: 800, fontSize: 14, cursor: "pointer", flexShrink: 0 }}>追加</button>
          </div>
        </div>
      </div>
    </div>
  );
}
