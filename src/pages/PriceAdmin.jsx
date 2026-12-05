import { useState, useEffect, useMemo } from "react";
import { supabase } from "../lib/supabase";
import { Hdr, Modal, Inp } from "../components/UI";
import { PCSidebar, PCRightPanel, FloatLauncher } from "../components/Layout";
import { describeError } from "../lib/errorMessage";

export default function PriceAdmin({ pjs, submittedQuotes, wonQuotes, cos, cust, isPC, pp, nav, rpOpen, setRpOpen, finFiles, tmplFiles, fishWeather, links, tileConf, tks, SB_W, RP_W }) {
  const pending = tks.filter(t => !t.done);

  const [loaded, setLoaded] = useState(false);
  const [priceSets, setPriceSets] = useState([]);
  const [priceGroups, setPriceGroups] = useState([]);
  const [priceItems, setPriceItems] = useState([]);
  const [priceCosts, setPriceCosts] = useState({});
  const [activeSetId, setActiveSetId] = useState("");
  // 概算費用計算に出す項目のID(home_settingsに保存。Supabaseを使わず画面から管理)
  // 概算に出す項目。2モード: survey=調査復旧(gaisan_items) / restore=復旧のみ(gaisan_items_restore)
  const [gaisanIds, setGaisanIds] = useState(() => new Set());
  const [gaisanRestoreIds, setGaisanRestoreIds] = useState(() => new Set());

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [onlyUnconfirmed, setOnlyUnconfirmed] = useState(false);
  const [showInactive, setShowInactive] = useState(false);

  const [edits, setEdits] = useState({});
  const [savingId, setSavingId] = useState(null);
  const [hidingId, setHidingId] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState({ groupId: "", name: "", spec: "", unit: "", note: "", salePrice: "", costPrice: "" });
  const [adding, setAdding] = useState(false);

  // まとめて追加(貼り付けで一気に項目を足す。Supabaseを使わず、画面から倉庫へ直接書き込む)
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkForm, setBulkForm] = useState({ groupId: "", newGroup: "", text: "" });
  const [bulkBusy, setBulkBusy] = useState(false);

  // グループ名の変更(概算のタブ名にもなる)
  const [renameForm, setRenameForm] = useState(null); // {id, name} または null

  useEffect(() => {
    (async () => {
      const [setsRes, groupsRes, itemsRes, costsRes] = await Promise.all([
        supabase.from("price_sets").select("*").order("sort_order"),
        supabase.from("price_groups").select("*").order("sort_order"),
        supabase.from("price_items").select("*").order("sort_order"), // 非表示(is_active=false)も含めて取得し、表示側で絞り込む
        supabase.from("price_item_costs").select("*"),
      ]);
      if (setsRes.data) { setPriceSets(setsRes.data); setActiveSetId(setsRes.data[0]?.id || ""); }
      if (groupsRes.data) setPriceGroups(groupsRes.data);
      if (itemsRes.data) setPriceItems(itemsRes.data);
      if (costsRes.data) setPriceCosts(Object.fromEntries(costsRes.data.map(c => [c.price_item_id, c])));
      const [{ data: gs }, { data: gsR }] = await Promise.all([
        supabase.from("home_settings").select("value").eq("id", "gaisan_items").maybeSingle(),
        supabase.from("home_settings").select("value").eq("id", "gaisan_items_restore").maybeSingle(),
      ]);
      if (Array.isArray(gs?.value?.ids)) setGaisanIds(new Set(gs.value.ids));
      if (Array.isArray(gsR?.value?.ids)) setGaisanRestoreIds(new Set(gsR.value.ids));
      setLoaded(true);
    })();
  }, []);

  const groupsForSet = priceGroups.filter(g => g.price_set_id === activeSetId);
  const categories = [...new Set(groupsForSet.map(g => g.category))];
  const groupsForCategory = categoryFilter ? groupsForSet.filter(g => g.category === categoryFilter) : groupsForSet;
  const groupsMap = useMemo(() => Object.fromEntries(priceGroups.map(g => [g.id, g])), [priceGroups]);

  const itemsForSet = priceItems.filter(i => i.price_set_id === activeSetId && (showInactive || i.is_active !== false)).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  const unconfirmedCount = itemsForSet.filter(i => i.is_active !== false && !priceCosts[i.id]?.cost_confirmed).length;

  const allFiltered = itemsForSet.filter(i => {
    if (onlyUnconfirmed && priceCosts[i.id]?.cost_confirmed) return false;
    if (groupFilter && i.price_group_id !== groupFilter) return false;
    if (categoryFilter && !groupFilter) { if (groupsMap[i.price_group_id]?.category !== categoryFilter) return false; }
    if (search) { const t = search.toLowerCase(); if (!(i.name || "").toLowerCase().includes(t) && !(i.spec || "").toLowerCase().includes(t)) return false; }
    return true;
  });
  const filtered = allFiltered.slice(0, 200);

  const getVal = (item, field) => {
    if (edits[item.id] && edits[item.id][field] !== undefined) return edits[item.id][field];
    if (field === "sale_price") return item.sale_price ?? "";
    if (field === "name") return item.name ?? "";
    if (field === "spec") return item.spec ?? "";
    if (field === "unit") return item.unit ?? "";
    if (field === "note") return item.note ?? "";
    if (field === "cost_price") return priceCosts[item.id]?.cost_price ?? "";
    if (field === "cost_confirmed") return priceCosts[item.id]?.cost_confirmed ?? false;
    return "";
  };
  const isDirty = itemId => !!edits[itemId];
  const updateEdit = (itemId, patch) => setEdits(prev => ({ ...prev, [itemId]: { ...prev[itemId], ...patch } }));

  const saveRow = async item => {
    setSavingId(item.id);
    const salePrice = getVal(item, "sale_price");
    const name = getVal(item, "name");
    const spec = getVal(item, "spec");
    const unit = getVal(item, "unit");
    const note = getVal(item, "note");
    const costPriceRaw = getVal(item, "cost_price");
    const costConfirmed = !!getVal(item, "cost_confirmed");
    const costPrice = costPriceRaw === "" ? null : Number(costPriceRaw);
    const [r1, r2] = await Promise.all([
      supabase.from("price_items").update({ sale_price: Number(salePrice) || 0, name: name.trim(), spec: spec.trim(), unit: unit.trim(), note: note.trim() }).eq("id", item.id),
      supabase.from("price_item_costs").upsert({ price_item_id: item.id, cost_price: costPrice, cost_confirmed: costConfirmed }, { onConflict: "price_item_id" }),
    ]);
    if (r1.error || r2.error) {
      alert(describeError(r1.error || r2.error, "単価表の保存"));
      setSavingId(null);
      return;
    }
    setPriceItems(prev => prev.map(i => i.id === item.id ? { ...i, sale_price: Number(salePrice) || 0, name: name.trim(), spec: spec.trim(), unit: unit.trim(), note: note.trim() } : i));
    setPriceCosts(prev => ({ ...prev, [item.id]: { ...prev[item.id], price_item_id: item.id, cost_price: costPrice, cost_confirmed: costConfirmed } }));
    setEdits(prev => { const n = { ...prev }; delete n[item.id]; return n; });
    setSavingId(null);
  };

  // 非表示/再表示(削除はしない。見積の履歴を壊さないため)
  const setActive = async (item, isActive) => {
    setHidingId(item.id);
    const { error } = await supabase.from("price_items").update({ is_active: isActive }).eq("id", item.id);
    if (error) { alert(describeError(error, "単価表の更新")); setHidingId(null); return; }
    setPriceItems(prev => prev.map(i => i.id === item.id ? { ...i, is_active: isActive } : i));
    setHidingId(null);
  };

  // 「概算に出す」チェックの切り替え。すぐ home_settings に保存する(Supabase不要)。
  // mode: "survey"(調査復旧) / "restore"(復旧のみ)
  const toggleGaisan = async (itemId, on, mode) => {
    const isRestore = mode === "restore";
    const cur = isRestore ? gaisanRestoreIds : gaisanIds;
    const setCur = isRestore ? setGaisanRestoreIds : setGaisanIds;
    const settingId = isRestore ? "gaisan_items_restore" : "gaisan_items";
    const next = new Set(cur);
    if (on) next.add(itemId); else next.delete(itemId);
    setCur(next);
    const { error } = await supabase.from("home_settings").upsert({ id: settingId, value: { ids: [...next] }, updated_at: new Date().toISOString() });
    if (error) { alert(describeError(error, "概算の設定の保存")); setCur(cur); }
  };

  // 後日の復旧の項目を、調査と同時の項目とそっくり同じにする(単価が同じなので、1タップで揃える)
  const [copyingGaisan, setCopyingGaisan] = useState(false);
  const copySurveyToRestore = async () => {
    if (copyingGaisan) return;
    if (!gaisanIds.size) { alert("先に「💰調査と同時」にチェックを入れてください。\nそれと同じ項目を、後日にもコピーします"); return; }
    if (!window.confirm(`「💰調査と同時」でチェックした ${gaisanIds.size}件 を、そのまま「💰後日の復旧」にもコピーします。\n(いまの後日のチェックは置きかわります)\nよろしいですか?`)) return;
    setCopyingGaisan(true);
    const next = new Set(gaisanIds);
    const { error } = await supabase.from("home_settings").upsert({ id: "gaisan_items_restore", value: { ids: [...next] }, updated_at: new Date().toISOString() });
    if (error) { alert(describeError(error, "後日の項目のコピー")); setCopyingGaisan(false); return; }
    setGaisanRestoreIds(next);
    setCopyingGaisan(false);
    alert(`${next.size}件を「後日の復旧」にもコピーしました`);
  };

  // 項目の並び順を1つ上/下に入れ替える(概算の表示順もこれで変わる)
  const [reordering, setReordering] = useState(false);
  const moveItem = async (item, dir, list) => {
    if (reordering) return;
    const idx = list.findIndex(i => i.id === item.id);
    const j = idx + dir;
    if (j < 0 || j >= list.length) return;
    const other = list[j];
    const a = item.sort_order ?? 0, b = other.sort_order ?? 0;
    let sItem, sOther;
    if (a !== b) { sItem = b; sOther = a; } else { sItem = dir < 0 ? a - 1 : a + 1; sOther = a; }
    setReordering(true);
    const e1 = (await supabase.from("price_items").update({ sort_order: sItem }).eq("id", item.id)).error;
    const e2 = (await supabase.from("price_items").update({ sort_order: sOther }).eq("id", other.id)).error;
    if (e1 || e2) { alert(describeError(e1 || e2, "並べ替え")); setReordering(false); return; }
    setPriceItems(prev => prev.map(i => i.id === item.id ? { ...i, sort_order: sItem } : i.id === other.id ? { ...i, sort_order: sOther } : i));
    setReordering(false);
  };

  // 項目を別のグループへ移動する(すぐ保存。概算のタブ分けもこれで変わる)
  const [movingId, setMovingId] = useState(null);
  const moveItemGroup = async (item, newGroupId) => {
    if (!newGroupId || newGroupId === item.price_group_id) return;
    setMovingId(item.id);
    const { error } = await supabase.from("price_items").update({ price_group_id: newGroupId }).eq("id", item.id);
    if (error) { alert(describeError(error, "グループの移動")); setMovingId(null); return; }
    setPriceItems(prev => prev.map(i => i.id === item.id ? { ...i, price_group_id: newGroupId } : i));
    setMovingId(null);
  };

  const saveRename = async () => {
    const name = (renameForm?.name || "").trim();
    if (!name) { alert("グループ名を入れてください"); return; }
    const { error } = await supabase.from("price_groups").update({ name }).eq("id", renameForm.id);
    if (error) { alert(describeError(error, "グループ名の変更")); return; }
    setPriceGroups(prev => prev.map(g => g.id === renameForm.id ? { ...g, name } : g));
    setRenameForm(null);
  };

  // グループを削除する。中に項目が残っているときは、先に移すよう促して止める(迷子の項目を作らないため)
  const deleteGroup = async () => {
    const g = priceGroups.find(x => x.id === groupFilter);
    if (!g) return;
    const itemsIn = priceItems.filter(i => i.price_group_id === groupFilter);
    if (itemsIn.length) { alert(`このグループには${itemsIn.length}件の項目が残っています。\n先に項目を別のグループへ移してから、削除してください（各項目の📁で移動できます）`); return; }
    if (!window.confirm(`グループ「${g.name}」を削除します。よろしいですか？`)) return;
    const { error } = await supabase.from("price_groups").delete().eq("id", groupFilter);
    if (error) { alert(describeError(error, "グループの削除")); return; }
    setPriceGroups(prev => prev.filter(x => x.id !== groupFilter));
    setGroupFilter("");
  };

  const groupsForAdd = priceGroups.filter(g => g.price_set_id === activeSetId);

  const openAdd = () => { setAddForm({ groupId: groupsForAdd[0]?.id || "", name: "", spec: "", unit: "", note: "", salePrice: "", costPrice: "" }); setAddOpen(true); };

  const saveAdd = async () => {
    if (adding) return;
    if (!addForm.name.trim() || !addForm.groupId) { alert("グループと名称は必須です"); return; }
    setAdding(true);
    const sortOrder = Math.max(0, ...priceItems.filter(i => i.price_group_id === addForm.groupId).map(i => i.sort_order || 0)) + 1;
    const { data, error } = await supabase.from("price_items").insert([{
      price_set_id: activeSetId, price_group_id: addForm.groupId, name: addForm.name.trim(), spec: addForm.spec.trim(),
      unit: addForm.unit.trim(), note: addForm.note.trim(), sale_price: Number(addForm.salePrice) || 0,
      item_type: "fixed", is_active: true, sort_order: sortOrder,
    }]).select();
    if (error) { alert(describeError(error, "単価表への追加")); setAdding(false); return; }
    const newItem = data[0];
    const costPrice = addForm.costPrice === "" ? null : Number(addForm.costPrice);
    if (costPrice != null) {
      await supabase.from("price_item_costs").upsert({ price_item_id: newItem.id, cost_price: costPrice, cost_confirmed: true }, { onConflict: "price_item_id" });
      setPriceCosts(prev => ({ ...prev, [newItem.id]: { price_item_id: newItem.id, cost_price: costPrice, cost_confirmed: true } }));
    }
    setPriceItems(prev => [...prev, newItem]);
    setAdding(false);
    setAddOpen(false);
  };

  // 貼り付けた文字を1行ずつ「名前 売価 原価(任意)」に分解する。
  // 区切りは タブ / カンマ / 2個以上の空白。名前に1個の空白が入っていてもOK(末尾の数字を金額とみなす)
  const parseBulkLines = (text) => {
    const rows = [];
    const errors = [];
    text.split(/\r?\n/).forEach((raw, i) => {
      const line = raw.trim();
      if (!line) return;
      const m = line.match(/^(.*?)[\s,\t]+([0-9０-９][0-9０-９,，]*)(?:[\s,\t]+([0-9０-９][0-9０-９,，]*))?$/);
      if (!m) { errors.push(`${i + 1}行目「${line}」: 名前と金額が読み取れません`); return; }
      const toNum = s => Number(String(s).replace(/[,，]/g, "").replace(/[０-９]/g, d => "0123456789"["０１２３４５６７８９".indexOf(d)]));
      const name = m[1].trim();
      const sale = toNum(m[2]);
      const cost = m[3] != null ? toNum(m[3]) : null;
      if (!name) { errors.push(`${i + 1}行目: 名前が空です`); return; }
      if (!Number.isFinite(sale) || sale < 0) { errors.push(`${i + 1}行目「${line}」: 売価が数字ではありません`); return; }
      rows.push({ name, sale, cost });
    });
    return { rows, errors };
  };

  const openBulk = () => { setBulkForm({ groupId: groupsForAdd[0]?.id || "", newGroup: "", text: "" }); setBulkOpen(true); };

  const saveBulk = async () => {
    if (bulkBusy) return;
    const { rows, errors } = parseBulkLines(bulkForm.text);
    if (errors.length) { alert("読み取れない行があります:\n" + errors.join("\n")); return; }
    if (!rows.length) { alert("追加する行がありません。「名前 売価」を1行ずつ入れてください"); return; }
    setBulkBusy(true);

    // グループを決める。新しいグループ名が入っていれば作る(できないときは、その理由を出して止める)
    let groupId = bulkForm.groupId;
    const newGroupName = bulkForm.newGroup.trim();
    if (newGroupName) {
      const gSort = Math.max(0, ...priceGroups.filter(g => g.price_set_id === activeSetId).map(g => g.sort_order || 0)) + 1;
      const { data: gData, error: gErr } = await supabase.from("price_groups")
        .insert([{ price_set_id: activeSetId, name: newGroupName, category: "", sort_order: gSort }]).select();
      if (gErr) { alert(describeError(gErr, "グループの作成") + "\n(既存のグループを選んで、もう一度お試しください)"); setBulkBusy(false); return; }
      setPriceGroups(prev => [...prev, gData[0]]);
      groupId = gData[0].id;
    }
    if (!groupId) { alert("グループを選ぶか、新しいグループ名を入れてください"); setBulkBusy(false); return; }

    let sortOrder = Math.max(0, ...priceItems.filter(i => i.price_group_id === groupId).map(i => i.sort_order || 0));
    const payload = rows.map(r => ({
      price_set_id: activeSetId, price_group_id: groupId, name: r.name, spec: "", unit: "", note: "",
      sale_price: r.sale, item_type: "fixed", is_active: true, sort_order: ++sortOrder,
    }));
    const { data: inserted, error } = await supabase.from("price_items").insert(payload).select();
    if (error) { alert(describeError(error, "まとめて追加")); setBulkBusy(false); return; }

    // 原価が入っていた行だけ、原価も登録する
    const costRows = inserted.map((it, idx) => ({ it, cost: rows[idx].cost })).filter(x => x.cost != null);
    if (costRows.length) {
      await supabase.from("price_item_costs").upsert(
        costRows.map(x => ({ price_item_id: x.it.id, cost_price: x.cost, cost_confirmed: true })),
        { onConflict: "price_item_id" }
      );
      setPriceCosts(prev => {
        const next = { ...prev };
        costRows.forEach(x => { next[x.it.id] = { price_item_id: x.it.id, cost_price: x.cost, cost_confirmed: true }; });
        return next;
      });
    }
    setPriceItems(prev => [...prev, ...inserted]);
    setBulkBusy(false);
    setBulkOpen(false);
    alert(`${inserted.length}件を追加しました`);
  };

  return (
    <div style={{ fontFamily: "'Hiragino Sans','Yu Gothic',sans-serif", background: "#F0F4F8", minHeight: "100vh", ...pp }}>
      {isPC && (cust.showSidebar !== false) && <PCSidebar cust={cust} tileConf={tileConf} pjs={pjs} cos={cos} pending={pending} page="priceadmin" nav={nav} setModal={() => {}} setEc={() => {}} SB_W={SB_W} submittedQuotes={submittedQuotes} />}
      {isPC && (cust.showRightPanel !== false) && <PCRightPanel rpOpen={rpOpen} setRpOpen={setRpOpen} pjs={pjs} tks={tks} finFiles={finFiles} tmplFiles={tmplFiles} fishWeather={fishWeather} nav={nav} setAiInput={() => {}} RP_W={RP_W} wonQuotes={wonQuotes} submittedQuotes={submittedQuotes} />}
      {(cust.showLauncher !== false) && <FloatLauncher links={links} isPC={isPC} nav={nav} />}
      <Hdr title="💲 単価・原価管理" back={() => nav("home")} />
      <div style={{ padding: isPC ? "14px 0" : 14 }}>
        {!loaded ? (
          <div style={{ textAlign: "center", color: "#9CA3AF", padding: 30 }}>読み込み中...</div>
        ) : (
          <>
            <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
              {priceSets.map(s => (
                <button key={s.id} onClick={() => { setActiveSetId(s.id); setCategoryFilter(""); setGroupFilter(""); }}
                  style={{ flex: 1, padding: "10px 0", borderRadius: 10, border: "1.5px solid", borderColor: activeSetId === s.id ? "#1A3A5C" : "#D1D5DB", background: activeSetId === s.id ? "#1A3A5C" : "#fff", color: activeSetId === s.id ? "#fff" : "#374151", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>
                  {s.icon} {s.name}
                </button>
              ))}
            </div>

            <div style={{ background: "#fff", borderRadius: 14, padding: 14, marginBottom: 12, boxShadow: "0 2px 8px rgba(0,0,0,0.07)" }}>
              <div style={{ fontSize: 12, color: "#6B7280", marginBottom: 10 }}>この単価セット {itemsForSet.length}件 ・ <span style={{ color: unconfirmedCount > 0 ? "#DC2626" : "#059669", fontWeight: 700 }}>原価未確認 {unconfirmedCount}件</span></div>
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="名前・仕様で検索" style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1.5px solid #E5E7EB", fontSize: 13, background: "#FAFAFA", boxSizing: "border-box", color: "#1F2937", marginBottom: 8 }} />
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <select value={categoryFilter} onChange={e => { setCategoryFilter(e.target.value); setGroupFilter(""); }} style={{ flex: 1, minWidth: 140, padding: "7px 10px", borderRadius: 8, border: "1.5px solid #E5E7EB", fontSize: 12, background: "#FAFAFA", color: "#1F2937" }}>
                  <option value="">カテゴリ: すべて</option>
                  {categories.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
                <select value={groupFilter} onChange={e => setGroupFilter(e.target.value)} style={{ flex: 1, minWidth: 140, padding: "7px 10px", borderRadius: 8, border: "1.5px solid #E5E7EB", fontSize: 12, background: "#FAFAFA", color: "#1F2937" }}>
                  <option value="">グループ: すべて</option>
                  {groupsForCategory.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
                {groupFilter && (
                  <button onClick={() => { const g = priceGroups.find(x => x.id === groupFilter); setRenameForm({ id: groupFilter, name: g?.name || "" }); }}
                    style={{ padding: "7px 10px", borderRadius: 8, border: "1.5px solid #E5E7EB", background: "#fff", fontSize: 12, cursor: "pointer", whiteSpace: "nowrap", color: "#374151" }}>✏️ 名変更</button>
                )}
                {groupFilter && (
                  <button onClick={deleteGroup}
                    style={{ padding: "7px 10px", borderRadius: 8, border: "1.5px solid #FCA5A5", background: "#fff", fontSize: 12, cursor: "pointer", whiteSpace: "nowrap", color: "#DC2626" }}>🗑 グループ削除</button>
                )}
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#374151", whiteSpace: "nowrap", cursor: "pointer" }}>
                  <input type="checkbox" checked={onlyUnconfirmed} onChange={e => setOnlyUnconfirmed(e.target.checked)} />
                  原価未確認のみ表示
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#374151", whiteSpace: "nowrap", cursor: "pointer" }}>
                  <input type="checkbox" checked={showInactive} onChange={e => setShowInactive(e.target.checked)} />
                  非表示の項目も表示
                </label>
              </div>
            </div>

            <div style={{ fontSize: 11, color: "#9CA3AF", marginBottom: 10 }}>※ 単価表を直しても、すでに作った見積には影響しません(見積の作成時の値をコピーして保存しているため)</div>
            <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
              <button onClick={openAdd} style={{ flex: 1, padding: "10px 0", background: "#fff", color: "#1A3A5C", border: "1.5px dashed #94A3B8", borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: "pointer" }}>＋ 新しい項目を追加</button>
              <button onClick={openBulk} style={{ flex: 1, padding: "10px 0", background: "#fff", color: "#0D9488", border: "1.5px dashed #0D9488", borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: "pointer" }}>📋 まとめて追加</button>
            </div>
            <div style={{ marginBottom: 12 }}>
              <button onClick={copySurveyToRestore} disabled={copyingGaisan} style={{ width: "100%", padding: "9px 0", background: "#fff", color: "#D97706", border: "1.5px dashed #D97706", borderRadius: 10, fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
                {copyingGaisan ? "コピー中..." : "📋 後日の復旧を「💰調査と同時」と同じ項目にする"}
              </button>
              <div style={{ fontSize: 10, color: "#9CA3AF", marginTop: 4 }}>※ 後日の材料は調査と同時と同じ単価。チェックを1つずつ付けなくても、これで揃えられます(工事費は人数で自動計算)</div>
            </div>

            <div style={{ background: "#fff", borderRadius: 14, padding: 16, boxShadow: "0 2px 8px rgba(0,0,0,0.07)" }}>
              {filtered.length === 0 ? (
                <div style={{ padding: 20, textAlign: "center", color: "#9CA3AF", fontSize: 13 }}>該当する項目がありません</div>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", minWidth: 620, borderCollapse: "collapse" }}>
                    <thead>
                      <tr style={{ borderBottom: "2px solid #F3F4F6" }}>
                        <th style={{ padding: "6px 8px", fontSize: 11, color: "#6B7280", textAlign: "left" }}>項目</th>
                        <th style={{ padding: "6px 8px", fontSize: 11, color: "#6B7280", textAlign: "left" }}>売価</th>
                        <th style={{ padding: "6px 8px", fontSize: 11, color: "#6B7280", textAlign: "left" }}>原価🔒</th>
                        <th style={{ padding: "6px 8px", fontSize: 11, color: "#6B7280", textAlign: "left" }}>確認済み</th>
                        <th style={{ padding: "6px 6px", fontSize: 10, color: "#0D9488", textAlign: "center" }} title="チェックした項目が復旧工事の概算の「調査と同時に復旧」に出ます">💰調査<br />と同時</th>
                        <th style={{ padding: "6px 6px", fontSize: 10, color: "#D97706", textAlign: "center" }} title="チェックした項目が復旧工事の概算の「後日の復旧」に出ます">💰後日<br />の復旧</th>
                        <th style={{ padding: "6px 4px", fontSize: 11, color: "#6B7280", textAlign: "center" }}>並び</th>
                        <th style={{ padding: "6px 8px", fontSize: 11, color: "#6B7280" }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map(item => {
                        const dirty = isDirty(item.id);
                        const confirmed = getVal(item, "cost_confirmed");
                        const inactive = item.is_active === false;
                        return (
                          <tr key={item.id} style={{ borderBottom: "1px solid #F9FAFB", background: inactive ? "#F3F4F6" : dirty ? "#FFFBEB" : "transparent", opacity: inactive ? 0.6 : 1 }}>
                            <td style={{ padding: "6px 8px", maxWidth: 220 }}>
                              <input value={getVal(item, "name")} onChange={e => updateEdit(item.id, { name: e.target.value })} placeholder="名称" style={{ width: "100%", padding: "3px 5px", borderRadius: 6, border: "1.5px solid #E5E7EB", fontSize: 12, fontWeight: 700, color: "#1F2937", marginBottom: 2, boxSizing: "border-box" }} />
                              <input value={getVal(item, "spec")} onChange={e => updateEdit(item.id, { spec: e.target.value })} placeholder="仕様" style={{ width: "100%", padding: "3px 5px", borderRadius: 6, border: "1.5px solid #E5E7EB", fontSize: 11, color: "#6B7280", marginBottom: 2, boxSizing: "border-box" }} />
                              <div style={{ display: "flex", gap: 4 }}>
                                <input value={getVal(item, "unit")} onChange={e => updateEdit(item.id, { unit: e.target.value })} placeholder="単位" style={{ width: 50, padding: "3px 5px", borderRadius: 6, border: "1.5px solid #E5E7EB", fontSize: 11, color: "#6B7280", boxSizing: "border-box" }} />
                                <input value={getVal(item, "note")} onChange={e => updateEdit(item.id, { note: e.target.value })} placeholder="備考" style={{ flex: 1, padding: "3px 5px", borderRadius: 6, border: "1.5px solid #E5E7EB", fontSize: 11, color: "#6B7280", boxSizing: "border-box" }} />
                              </div>
                              <select value={item.price_group_id || ""} onChange={e => moveItemGroup(item, e.target.value)} disabled={movingId === item.id}
                                style={{ width: "100%", marginTop: 2, padding: "3px 5px", borderRadius: 6, border: "1.5px solid #E5E7EB", fontSize: 10, color: "#6B7280", background: "#FAFAFA", boxSizing: "border-box" }} title="この項目のグループ(概算のタブ)">
                                {groupsForSet.map(g => <option key={g.id} value={g.id}>📁 {g.name}</option>)}
                              </select>
                            </td>
                            <td style={{ padding: "6px 8px" }}>
                              {item.item_type === "labor_manual" ? <span style={{ fontSize: 11, color: "#9CA3AF" }}>(人工計算)</span> : (
                                <input type="number" value={getVal(item, "sale_price")} onChange={e => updateEdit(item.id, { sale_price: e.target.value })} style={{ width: 90, padding: "4px 6px", borderRadius: 6, border: "1.5px solid #E5E7EB", fontSize: 12, color: "#1F2937" }} />
                              )}
                            </td>
                            <td style={{ padding: "6px 8px" }}>
                              <input type="number" value={getVal(item, "cost_price")} onChange={e => updateEdit(item.id, e.target.value === "" ? { cost_price: "", cost_confirmed: false } : { cost_price: e.target.value, cost_confirmed: true })} placeholder="未入力" style={{ width: 90, padding: "4px 6px", borderRadius: 6, border: "1.5px solid #E5E7EB", fontSize: 12, color: "#1F2937" }} />
                            </td>
                            <td style={{ padding: "6px 8px" }}>
                              <input type="checkbox" checked={!!confirmed} onChange={e => updateEdit(item.id, { cost_confirmed: e.target.checked })} />
                            </td>
                            <td style={{ padding: "6px 6px", textAlign: "center" }}>
                              <input type="checkbox" checked={gaisanIds.has(item.id)} onChange={e => toggleGaisan(item.id, e.target.checked, "survey")} style={{ width: 17, height: 17, accentColor: "#0D9488" }} />
                            </td>
                            <td style={{ padding: "6px 6px", textAlign: "center" }}>
                              <input type="checkbox" checked={gaisanRestoreIds.has(item.id)} onChange={e => toggleGaisan(item.id, e.target.checked, "restore")} style={{ width: 17, height: 17, accentColor: "#D97706" }} />
                            </td>
                            <td style={{ padding: "6px 4px", textAlign: "center" }}>
                              <button onClick={() => moveItem(item, -1, filtered)} disabled={reordering} title="上へ" style={{ display: "block", width: 28, height: 24, margin: "0 auto 3px", borderRadius: 6, border: "1px solid #D1D5DB", background: "#fff", cursor: "pointer", fontSize: 12, color: "#374151" }}>▲</button>
                              <button onClick={() => moveItem(item, 1, filtered)} disabled={reordering} title="下へ" style={{ display: "block", width: 28, height: 24, margin: "0 auto", borderRadius: 6, border: "1px solid #D1D5DB", background: "#fff", cursor: "pointer", fontSize: 12, color: "#374151" }}>▼</button>
                            </td>
                            <td style={{ padding: "6px 8px", whiteSpace: "nowrap" }}>
                              <button onClick={() => saveRow(item)} disabled={!dirty || savingId === item.id} style={{ padding: "5px 12px", borderRadius: 8, border: "none", background: dirty ? "#1A3A5C" : "#F3F4F6", color: dirty ? "#fff" : "#9CA3AF", fontSize: 11, fontWeight: 700, cursor: dirty ? "pointer" : "default", marginBottom: 4, display: "block" }}>
                                {savingId === item.id ? "保存中" : "保存"}
                              </button>
                              <button onClick={() => setActive(item, inactive)} disabled={hidingId === item.id} style={{ padding: "4px 10px", borderRadius: 8, border: "1px solid #D1D5DB", background: "#fff", color: inactive ? "#059669" : "#9A3412", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>
                                {hidingId === item.id ? "処理中" : inactive ? "再表示にする" : "非表示にする"}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {allFiltered.length > filtered.length && <div style={{ padding: "10px 4px", fontSize: 11, color: "#9CA3AF", textAlign: "center" }}>該当{allFiltered.length}件中、先頭200件を表示しています。検索で絞り込んでください</div>}
                </div>
              )}
            </div>
          </>
        )}
      </div>
      {addOpen && (
        <Modal title="新しい項目を追加" onClose={() => setAddOpen(false)} onSave={saveAdd}>
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 11, color: "#6B7280", marginBottom: 3 }}>グループ *</div>
            <select value={addForm.groupId} onChange={e => setAddForm({ ...addForm, groupId: e.target.value })} style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1.5px solid #E5E7EB", fontSize: 13, background: "#FAFAFA", boxSizing: "border-box", color: "#1F2937" }}>
              {groupsForAdd.length === 0 && <option value="">(グループがありません)</option>}
              {groupsForAdd.map(g => <option key={g.id} value={g.id}>{g.category ? `${g.category} / ` : ""}{g.name}</option>)}
            </select>
          </div>
          <Inp label="名称 *" value={addForm.name} onChange={e => setAddForm({ ...addForm, name: e.target.value })} />
          <Inp label="仕様" value={addForm.spec} onChange={e => setAddForm({ ...addForm, spec: e.target.value })} />
          <Inp label="単位" value={addForm.unit} onChange={e => setAddForm({ ...addForm, unit: e.target.value })} />
          <Inp label="備考" value={addForm.note} onChange={e => setAddForm({ ...addForm, note: e.target.value })} />
          <Inp label="売価" type="number" value={addForm.salePrice} onChange={e => setAddForm({ ...addForm, salePrice: e.target.value })} />
          <Inp label="原価(任意・入れると確認済みになります)" type="number" value={addForm.costPrice} onChange={e => setAddForm({ ...addForm, costPrice: e.target.value })} />
        </Modal>
      )}

      {bulkOpen && (
        <Modal title="まとめて追加" onClose={() => setBulkOpen(false)} onSave={saveBulk}>
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 11, color: "#6B7280", marginBottom: 3 }}>追加先のグループ</div>
            <select value={bulkForm.groupId} onChange={e => setBulkForm({ ...bulkForm, groupId: e.target.value })} disabled={!!bulkForm.newGroup.trim()} style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1.5px solid #E5E7EB", fontSize: 13, background: bulkForm.newGroup.trim() ? "#F3F4F6" : "#FAFAFA", boxSizing: "border-box", color: "#1F2937" }}>
              {groupsForAdd.length === 0 && <option value="">(グループがありません)</option>}
              {groupsForAdd.map(g => <option key={g.id} value={g.id}>{g.category ? `${g.category} / ` : ""}{g.name}</option>)}
            </select>
          </div>
          <Inp label="または、新しいグループを作る(名前を入れると、そちらに追加します)" value={bulkForm.newGroup} onChange={e => setBulkForm({ ...bulkForm, newGroup: e.target.value })} />
          <div style={{ marginTop: 10 }}>
            <div style={{ fontSize: 11, color: "#6B7280", marginBottom: 3 }}>項目(1行に1つ。「名前 売価」。原価も入れるなら「名前 売価 原価」)</div>
            <textarea value={bulkForm.text} onChange={e => setBulkForm({ ...bulkForm, text: e.target.value })} rows={10}
              placeholder={"13エルボ 1500\n16エルボ 2100\n銅変換継手 2500 1200"}
              style={{ width: "100%", padding: "10px 12px", borderRadius: 8, border: "1.5px solid #E5E7EB", fontSize: 13, boxSizing: "border-box", color: "#1F2937", fontFamily: "monospace", resize: "vertical" }} />
            <div style={{ fontSize: 10, color: "#9CA3AF", marginTop: 4 }}>区切りは、スペース・タブ・カンマのどれでもOK。ExcelやLINEからそのまま貼れます</div>
          </div>
        </Modal>
      )}

      {renameForm && (
        <Modal title="グループ名を変更" onClose={() => setRenameForm(null)} onSave={saveRename}>
          <Inp label="グループ名(概算費用計算のタブ名にもなります)" value={renameForm.name} onChange={e => setRenameForm({ ...renameForm, name: e.target.value })} />
        </Modal>
      )}
    </div>
  );
}
