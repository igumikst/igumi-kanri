import { useState, useEffect, useRef } from "react";
import { supabase } from "../lib/supabase";
import { fmt, pct, todayStr, dateJp, relativeTimeJp, fullTimeJp } from "../lib/constants";
import { Inp, Sel, Modal, Hdr, Confirm } from "../components/UI";
import { PCSidebar, PCRightPanel, FloatLauncher } from "../components/Layout";
import ClientBranchRepPicker from "../components/ClientBranchRepPicker";
import { CONSTRUCTION_TYPES } from "../lib/quoteFinancials";
import { computeAdoptTotals, buildAdoptMessage, adoptQuote as adoptQuoteInDb } from "../lib/quoteAdopt";
import FileDropZone from "../components/FileDropZone";
import { usePreventWindowFileDrop } from "../lib/useFileDropGuard";
import { REPORT_FILE_BUCKET, REPORT_FILE_TYPES, REPORT_FILE_MAX_SIZE, reportFileExt, openReportFile } from "../lib/reportFiles";
import { describeError } from "../lib/errorMessage";
import { quoteCategory, QUOTE_CATEGORIES } from "../lib/quoteCategory";
import { visibleProjects, fetchMergeHistory, unmergeProjects } from "../lib/projectMerge";
import MergeProjectModal from "../components/MergeProjectModal";
import { useBackClose } from "../lib/useBackClose";

// 営業所・営業担当の絞り込みで「未設定」(branchId/salesRepIdが無い案件)を選べるようにする値(第8弾テーマ15)
const FLT_UNSET = "__unset__";

export default function Projects({ pjs, wonQuotes, setWonQuotes, submittedQuotes, setSubmittedQuotes, setPjs, cos, setCos, cust, isPC, pp, nav, rpOpen, setRpOpen, finFiles, tmplFiles, fishWeather, links, tileConf, tks, SB_W, RP_W, setQuoteProjectId, setQuoteImportCtx, branches, setBranches, salesReps, setSalesReps, openProjectId, setOpenProjectId }) {
  usePreventWindowFileDrop();
  const [selP, setSelP] = useState(null);
  useBackClose(() => setSelP(null), !!selP); // Androidの戻るボタンで、案件の詳細を閉じて一覧に戻る

  // 他の画面(見積の取り込みなど)から、特定の案件の詳細を開いた状態でこの画面に入る。
  const [handledOpenProjectId, setHandledOpenProjectId] = useState(null);
  if (openProjectId && openProjectId !== handledOpenProjectId) {
    // 取り込み直後などで、まだ一覧(pjs)に対象の案件が入っていないことがある。
    // その場合は「処理済み」にせず、pjsに入って見つかった瞬間に詳細を開く(そうしないと一覧で止まる)
    const p = pjs.find(x => x.id === openProjectId);
    if (p) { setHandledOpenProjectId(openProjectId); setSelP(p); }
  }
  // 消費したら親(App.jsx)側のopenProjectIdも即座にnullへ戻す(第8弾テーマ17)。そうしないと、
  // 消費後に別の画面から案件一覧へ普通に入ったときも、残ったidで同じ案件詳細が開いてしまう。
  // 親のstateをここで直接更新すると「レンダー中に別コンポーネントを更新した」エラーになるため、
  // useEffectで行う
  useEffect(() => {
    if (handledOpenProjectId && handledOpenProjectId === openProjectId) setOpenProjectId(null);
  }, [handledOpenProjectId, openProjectId, setOpenProjectId]);
  const [modal, setModal] = useState(null);
  const [fltS, setFltS] = useState("すべて");
  const [fltInCharge, setFltInCharge] = useState("すべて");
  const [schP, setSchP] = useState("");
  // 取引先→営業所→営業担当の絞り込み(第8弾テーマ7)。営業担当の候補はsales_repsから作る(contactsは使わない)
  const [fltClient, setFltClient] = useState("");
  const [fltBranch, setFltBranch] = useState("");
  const [fltRep, setFltRep] = useState("");
  const [fltUnconfirmed, setFltUnconfirmed] = useState(false);
  // 並べ替え(更新順・案件を作った順・見積を登録した順)と、見積書の名前から判断する分類の絞り込み
  const [sortKey, setSortKey] = useState("touched"); // "touched" | "created" | "quote"
  const [fltCat, setFltCat] = useState(""); // "" | 調査 | 内装 | その他
  const [quoteMeta, setQuoteMeta] = useState(null); // 見積の { project_id, title, created_at } 一覧(必要になったときだけ読む)
  useEffect(() => {
    if (quoteMeta !== null || (sortKey !== "quote" && !fltCat)) return;
    let alive = true;
    (async () => {
      const { data } = await supabase.from("quotes").select("project_id,title,created_at").order("created_at", { ascending: false }).limit(5000);
      if (alive) setQuoteMeta(data || []);
    })();
    return () => { alive = false; };
  }, [sortKey, fltCat, quoteMeta]);
  const [fltOpen, setFltOpen] = useState(false);
  const [conf, setConf] = useState(null);
  const [editP, setEditP] = useState(null);
  useBackClose(() => setEditP(null), !!editP); // Androidの戻るボタンで、案件の編集を閉じて詳細に戻る
  const blankP = { name: "", status: "発注待ち", clientId: "", branchId: "", salesRepId: "", salesRep: "", inCharge: "", subIds: [], amount: "", gp: "", qDate: "", respondedAt: todayStr(), constructionType: "自社のみ" };
  const [nP, setNP] = useState(blankP);

  // 案件の詳細を開いている時だけ、その案件の見積・報告書ファイルを読み込む
  const [quotes, setQuotes] = useState([]);
  const [reportFiles, setReportFiles] = useState([]);
  const [reportQuoteChoice, setReportQuoteChoice] = useState("");
  const [reportUploading, setReportUploading] = useState(false);
  const [showHiddenReports, setShowHiddenReports] = useState(false); // 第8弾テーマ9: 非表示のファイルを表示するトグル

  // 案件の統合(テーマ32)
  const [showMerge, setShowMerge] = useState(false);
  const [mergeHistory, setMergeHistory] = useState([]);
  const [assigneeNames, setAssigneeNames] = useState([]);
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("home_settings").select("value").eq("id", "assignee_names").single();
      setAssigneeNames(data?.value || []);
    })();
  }, []);
  useEffect(() => {
    (async () => {
      if (!selP || selP.merged_into_id) { setMergeHistory([]); return; }
      setMergeHistory(await fetchMergeHistory(supabase, selP.id));
    })();
  }, [selP]);

  // 一覧の📸件数バッジ用(第8弾テーマ11)。project_idとhidden_atだけをまとめて1回取得し、案件ごとに集計する
  const [reportCounts, setReportCounts] = useState({});
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("report_files").select("project_id,hidden_at");
      const counts = {};
      (data || []).forEach(rf => { if (!rf.hidden_at) counts[rf.project_id] = (counts[rf.project_id] || 0) + 1; });
      setReportCounts(counts);
    })();
  }, []);

  useEffect(() => {
    (async () => {
      if (!selP) { setQuotes([]); setReportFiles([]); setReportQuoteChoice(""); setShowHiddenReports(false); return; }
      const [{ data: qs }, { data: rf }] = await Promise.all([
        supabase.from("quotes").select("*").eq("project_id", selP.id),
        supabase.from("report_files").select("*").eq("project_id", selP.id).order("created_at", { ascending: false }),
      ]);
      setQuotes(qs || []);
      setReportFiles(rf || []);
      setReportQuoteChoice((qs || []).length === 1 ? qs[0].id : "");
    })();
  }, [selP]);

  // 「完工済」の処理(Quotes.jsxのadoptQuoteと同じ考え方): 見積の原価・下請け原価から
  // 受注金額・粗利を計算し、確認ダイアログのあと、見積をwon・案件を完了にする
  const computeQuoteTotalsForAdopt = quote => computeAdoptTotals(supabase, { quote, constructionType: quote.construction_type || "自社のみ" });

  const adoptCompletedOnRef = useRef(todayStr());
  const adoptQuoteFromReports = async quote => {
    const { total, gp, subMissing, ownUnconfirmed } = await computeQuoteTotalsForAdopt(quote);
    adoptCompletedOnRef.current = todayStr();
    const msg = buildAdoptMessage({ fmt, quoteTitle: quote.title, beforeAmount: selP.amount, beforeGp: selP.gp, quoteAmount: total, quoteGp: gp, ownUnconfirmed, subMissing, crewUnset: !quote.crew_id });
    setConf({ msg, okLabel: "完工済にする", okColor: "#059669",
      extra: (
        <div style={{ marginBottom: 14, textAlign: "left" }}>
          <div style={{ fontSize: 11, color: "#6B7280", marginBottom: 3 }}>完工日 *</div>
          <input type="date" defaultValue={adoptCompletedOnRef.current} onChange={e => { adoptCompletedOnRef.current = e.target.value; }} style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1.5px solid #E5E7EB", fontSize: 13, color: "#1F2937", boxSizing: "border-box" }} />
        </div>
      ),
      onOk: async () => {
      if (!adoptCompletedOnRef.current) { alert("完工日を入力してください"); return; }
      const completedOn = adoptCompletedOnRef.current;
      try {
        const projectPatch = await adoptQuoteInDb(supabase, { quoteId: quote.id, projectId: selP.id, gp, completedOn });
        const updated = { ...selP, ...projectPatch, updated_at: new Date().toISOString() };
        setPjs(prev => prev.map(p => p.id === selP.id ? updated : p));
        setSelP(updated);
        setQuotes(prev => prev.map(q => q.id === quote.id ? { ...q, is_adopted: true, status: "won" } : q));
        setWonQuotes(prev => prev.some(q => q.id === quote.id)
          ? prev.map(q => q.id === quote.id ? { ...q, project_id: selP.id, total_amount: quote.total_amount || 0, gross_profit: Math.round(gp), completed_on: completedOn, profit_confirmed: !!quote.profit_confirmed, crew_id: quote.crew_id || null } : q)
          : [...prev, { id: quote.id, project_id: selP.id, title: quote.title, created_at: quote.created_at, total_amount: quote.total_amount || 0, gross_profit: Math.round(gp), completed_on: completedOn, profit_confirmed: !!quote.profit_confirmed, crew_id: quote.crew_id || null }]);
        setSubmittedQuotes(prev => prev.filter(q => q.id !== quote.id));
      } catch (e) { alert(e.message); }
      setConf(null);
    } });
  };

  const proposeAdopt = quote => {
    setConf({ msg: `「${quote.title}」を完工済みにしますか？`, okLabel: "はい", onOk: () => adoptQuoteFromReports(quote) });
  };

  // 報告書ファイルの追加: .xlsx/.xls/.pdf のみ、1ファイル30MBまで。再圧縮はしない(超えたら理由を出して受け付けない)
  const uploadReportFiles = async fileList => {
    const files = [...(fileList || [])];
    if (!files.length || !selP) return;
    setReportUploading(true);
    const rejected = [];
    const added = [];
    for (const file of files) {
      const ext = reportFileExt(file.name);
      if (!REPORT_FILE_TYPES[ext]) { rejected.push(`「${file.name}」: .xlsx / .xls / .pdf のファイルだけ追加できます`); continue; }
      if (file.size > REPORT_FILE_MAX_SIZE) { rejected.push(`「${file.name}」: 30MBを超えています(${(file.size / 1024 / 1024).toFixed(1)}MB)。ファイルを小さくしてから追加してください`); continue; }
      const storagePath = `${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage.from(REPORT_FILE_BUCKET).upload(storagePath, file, { contentType: REPORT_FILE_TYPES[ext], upsert: false });
      if (upErr) { rejected.push(`「${file.name}」: ${describeError(upErr, "保存")}`); continue; }
      const { data, error: insErr } = await supabase.from("report_files").insert([{
        project_id: selP.id, quote_id: reportQuoteChoice || null, storage_path: storagePath, original_name: file.name, size_bytes: file.size,
      }]).select();
      if (insErr) { rejected.push(`「${file.name}」: ${describeError(insErr, "記録")}`); continue; }
      added.push(data[0]);
    }
    if (added.length) {
      setReportFiles(prev => [...added, ...prev]);
      setReportCounts(prev => ({ ...prev, [selP.id]: (prev[selP.id] || 0) + added.length }));
    }
    setReportUploading(false);
    if (rejected.length) alert(rejected.join("\n\n"));
    // 見積に紐づけて追加した時、その見積がまだ完工済みでなければ、完工済みにするか提案する(ブロックはしない)
    if (added.length && reportQuoteChoice) {
      const q = quotes.find(x => x.id === reportQuoteChoice);
      if (q && q.status !== "won") proposeAdopt(q);
    }
  };

  // 報告書ファイルの非表示・表示に戻す(第8弾テーマ9)。ファイル本体(Storage)は消さない
  const setReportFileHidden = async (id, hidden) => {
    const hidden_at = hidden ? new Date().toISOString() : null;
    const { error } = await supabase.from("report_files").update({ hidden_at }).eq("id", id);
    if (error) { alert(describeError(error, hidden ? "非表示処理" : "表示に戻す処理")); return; }
    setReportFiles(prev => prev.map(rf => rf.id === id ? { ...rf, hidden_at } : rf));
    setReportCounts(prev => ({ ...prev, [selP.id]: Math.max(0, (prev[selP.id] || 0) + (hidden ? -1 : 1)) }));
  };

  const askHideReportFile = rf => {
    setConf({ msg: `「${rf.original_name}」\n\n非表示にしますか？(ファイルは残ります。あとで表示に戻せます)`, okLabel: "非表示にする", onOk: () => { setReportFileHidden(rf.id, true); setConf(null); } });
  };

  const getC = id => cos.find(c => c.id === id);
  // 統合済み(統合元になって隠れた)案件は、一覧・検索・絞り込みの候補から除く(テーマ32)。
  // 案件単体を直接開く(selP・openProjectId)場合はpjsをそのまま使うので、ここでは影響しない
  const activePjs = visibleProjects(pjs);
  const inChargeList = ["すべて", ...new Set(activePjs.map(p => p.inCharge).filter(Boolean))];

  // 取引先→営業所→営業担当の絞り込みの候補(ダッシュボードの絞り込みと同じ考え方)
  const clientOptions = (() => {
    const map = new Map();
    activePjs.forEach(p => { if (p.clientId && !map.has(p.clientId)) map.set(p.clientId, getC(p.clientId)?.name || "不明"); });
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], "ja"));
  })();
  const branchOptions = branches
    .filter(b => !fltClient || b.company_id === fltClient)
    .map(b => [b.id, b.name || "(名称未設定)"])
    .sort((a, b) => a[1].localeCompare(b[1], "ja"));
  const repOptions = (salesReps || [])
    .filter(s => !fltClient || s.company_id === fltClient)
    .filter(s => fltBranch === FLT_UNSET ? !s.branch_id : (!fltBranch || s.branch_id === fltBranch))
    .map(s => [s.id, s.name || "(名前未設定)"])
    .sort((a, b) => a[1].localeCompare(b[1], "ja"));
  const onFltClientChange = v => { setFltClient(v); setFltBranch(""); setFltRep(""); };
  const onFltBranchChange = v => { setFltBranch(v); setFltRep(""); };
  const clearFlt = () => { setFltClient(""); setFltBranch(""); setFltRep(""); };
  const fltActive = !!(fltClient || fltBranch || fltRep);

  // 発注済み/未発注は見積の状態だけで判断する(第8弾テーマ3)。案件のstatusは使わない
  const wonProjectIds = new Set((wonQuotes || []).map(q => q.project_id));
  const submittedProjectIds = new Set((submittedQuotes || []).map(q => q.project_id));

  // 一覧の見積件数バッジ用(第8弾テーマ20)。wonQuotes/submittedQuotesは既にApp.jsx側で
  // その場更新されているので、ここで新たにquotesを読み込み直す必要は無い
  const countByProject = list => {
    const m = {};
    (list || []).forEach(q => { m[q.project_id] = (m[q.project_id] || 0) + 1; });
    return m;
  };
  const wonCounts = countByProject(wonQuotes);
  const submittedCounts = countByProject(submittedQuotes);

  // 完工済み見積の粗利確定状況(第8弾テーマ21)。案件ごとに「全部未確定」「一部未確定」を判定する
  const wonByProjectForProfit = {};
  (wonQuotes || []).forEach(q => { (wonByProjectForProfit[q.project_id] ||= []).push(q); });
  const profitAllUnconfirmed = id => { const l = wonByProjectForProfit[id]; return !!l?.length && l.every(q => !q.profit_confirmed); };
  const profitHasUnconfirmed = id => { const l = wonByProjectForProfit[id]; return !!l?.length && l.some(q => !q.profit_confirmed); };

  // 案件ごとの「見積を最後に登録した日時」と「見積の分類(タイトルから判断)」
  const lastQuoteAt = {};
  const catsByProject = {};
  (quoteMeta || []).forEach(q => {
    if (!lastQuoteAt[q.project_id] || q.created_at > lastQuoteAt[q.project_id]) lastQuoteAt[q.project_id] = q.created_at;
    (catsByProject[q.project_id] ||= new Set()).add(quoteCategory(q.title));
  });
  const filtP = activePjs.filter(p => {
    if (fltS === "未発注" && !submittedProjectIds.has(p.id)) return false;
    if (fltS === "発注済み" && !wonProjectIds.has(p.id)) return false;
    if (fltInCharge !== "すべて" && p.inCharge !== fltInCharge) return false;
    if (fltClient && p.clientId !== fltClient) return false;
    if (fltBranch === FLT_UNSET ? !!p.branchId : (fltBranch && p.branchId !== fltBranch)) return false;
    if (fltRep === FLT_UNSET ? !!p.salesRepId : (fltRep && p.salesRepId !== fltRep)) return false;
    if (fltUnconfirmed && !profitHasUnconfirmed(p.id)) return false;
    if (fltCat && quoteMeta) {
      const cats = catsByProject[p.id];
      if (!(cats ? cats.has(fltCat) : fltCat === "その他")) return false;
    }
    if (schP && !p.name.includes(schP) && !(getC(p.clientId)?.name || "").includes(schP) && !(p.inCharge || "").includes(schP)) return false;
    return true;
  });
  // 更新日時(無ければ作成日時で代用)が新しい順に並べる(第8弾テーマ22)
  const lastTouched = p => p.updated_at || p.created_at || "";
  // 並べ替えの基準: 更新順(今まで通り) / 案件を作った順 / 見積を最後に登録した順(見積が無い案件は一番後ろ)
  const sortValue = p => sortKey === "created" ? (p.created_at || "") : sortKey === "quote" ? (lastQuoteAt[p.id] || "") : lastTouched(p);
  filtP.sort((a, b) => (sortValue(a) < sortValue(b) ? 1 : sortValue(a) > sortValue(b) ? -1 : 0));

  const tA = filtP.reduce((s, p) => s + (p.amount || 0), 0);
  const tG = filtP.reduce((s, p) => s + (p.gp || 0), 0);

  const savePj = async () => {
    if (!nP.name) return;
    const { data } = await supabase.from("projects").insert([{ name: nP.name, status: nP.status, clientId: nP.clientId || null, branchId: nP.branchId || null, salesRepId: nP.salesRepId || null, salesRep: nP.salesRep, inCharge: nP.inCharge, subcontractorIds: nP.subIds || [], amount: Number(nP.amount) || 0, grossProfit: Number(nP.gp) || 0, quoteDate: nP.qDate, respondedAt: nP.respondedAt || null, constructionType: nP.constructionType || "自社のみ" }]).select();
    if (data) setPjs([{ ...data[0], subIds: data[0].subcontractorIds || [], gp: data[0].grossProfit || 0, qDate: data[0].quoteDate || "" }, ...pjs]);
    setNP(blankP); setModal(null);
  };

  const updatePj = async () => {
    if (!editP || !editP.name) return;
    const salesRep = editP.salesRep;
    await supabase.from("projects").update({ name: editP.name, status: editP.status, clientId: editP.clientId || null, branchId: editP.branchId || null, salesRepId: editP.salesRepId || null, salesRep, inCharge: editP.inCharge, subcontractorIds: editP.subIds || [], amount: Number(editP.amount) || 0, grossProfit: Number(editP.gp) || 0, quoteDate: editP.qDate, respondedAt: editP.respondedAt || null, constructionType: editP.constructionType || "自社のみ" }).eq("id", editP.id);
    // updated_atはDBのトリガーが正しい値を書く。ここではその場で一覧の並びに反映するための近似値(第8弾テーマ22)
    const updated = { ...editP, salesRep, gp: Number(editP.gp) || 0, amount: Number(editP.amount) || 0, respondedAt: editP.respondedAt || null, updated_at: new Date().toISOString() };
    setPjs(pjs.map(p => p.id === editP.id ? updated : p));
    setSelP(updated); setEditP(null);
  };

  const delPj = async id => {
    const target = pjs.find(p => p.id === id);
    if (target?.merged_into_id) { alert("統合済みの案件は削除できません。先に統合を取り消してください。"); return; }
    // 統合したことのある案件は、統合履歴(project_merges)から参照され続けるため削除できない。
    // 以前はエラーを確認せずに一覧から消していたため、実際にはDBに残ったまま消えたように
    // 見えてしまっていた(テーマ32で発見)。エラー時はちゃんと知らせて、一覧からは消さない
    const { error } = await supabase.from("projects").delete().eq("id", id);
    if (error) { alert(describeError(error, "削除")); return; }
    setPjs(pjs.filter(p => p.id !== id)); setSelP(null);
  };

  // 統合・取り消しのあと、一覧・集計をすぐ読み直す(テーマ32)。pjsだけでなく、
  // 一覧の件数バッジ(wonCounts/submittedCounts/reportCounts)の元データも合わせて読み直す
  const refreshAfterMerge = async () => {
    const [{ data: pjData }, { data: wq }, { data: sq }, { data: rf }] = await Promise.all([
      supabase.from("projects").select("*").order("updated_at", { ascending: false, nullsFirst: false }),
      supabase.from("quotes").select("id,project_id,title,total_amount,gross_profit,completed_on,profit_confirmed,crew_id,created_at").eq("status", "won"),
      supabase.from("quotes").select("id,project_id").neq("status", "won"),
      supabase.from("report_files").select("project_id,hidden_at"),
    ]);
    const mapped = (pjData || []).map(p => ({ ...p, subIds: p.subcontractorIds || [], gp: p.grossProfit || 0, qDate: p.quoteDate || "" }));
    setPjs(mapped);
    if (wq) setWonQuotes(wq);
    if (sq) setSubmittedQuotes(sq);
    if (rf) {
      const counts = {};
      rf.forEach(r => { if (!r.hidden_at) counts[r.project_id] = (counts[r.project_id] || 0) + 1; });
      setReportCounts(counts);
    }
    return mapped;
  };

  const handleMerged = async targetId => {
    setShowMerge(false);
    const mapped = await refreshAfterMerge();
    const target = mapped.find(p => p.id === targetId);
    if (target) setSelP(target);
    alert("統合しました");
  };

  const askUnmerge = h => {
    const srcName = pjs.find(p => p.id === h.source_project_id)?.name || "この案件";
    setConf({
      msg: `「${srcName}」の統合を取り消しますか？\n\n統合元が一覧に戻り、移した見積・予定・報告書は元に戻ります。`,
      okLabel: "取り消す", okColor: "#DC2626",
      onOk: async () => {
        setConf(null);
        const { error } = await unmergeProjects(supabase, { sourceId: h.source_project_id, performedBy: null });
        if (error) { alert(error.message); return; }
        const mapped = await refreshAfterMerge();
        const refreshed = mapped.find(p => p.id === selP.id);
        if (refreshed) setSelP(refreshed);
        alert("統合を取り消しました");
      },
    });
  };

  const fltSel = { padding: "6px 10px", borderRadius: 10, border: "1.5px solid #E5E7EB", fontSize: 12, background: "#fff", color: "#1F2937" };
  const clearBtn = { padding: "6px 12px", borderRadius: 10, border: "1.5px solid #D1D5DB", background: "#fff", color: "#374151", fontSize: 12, fontWeight: 700, cursor: "pointer" };

  // 非表示(hidden_at)のファイルは、一覧・「報告書が未登録です」の対象から外す(第8弾テーマ9)
  const visibleReportFiles = reportFiles.filter(rf => !rf.hidden_at);
  const hiddenReportFiles = reportFiles.filter(rf => rf.hidden_at);

  const pending = tks.filter(t => !t.done);

  return (
    <div style={{ fontFamily: "'Hiragino Sans','Yu Gothic',sans-serif", background: "#F0F4F8", minHeight: "100vh", ...pp }}>
      {isPC && (cust.showSidebar !== false) && <PCSidebar cust={cust} tileConf={tileConf} pjs={pjs} cos={cos} pending={pending} page="projects" nav={nav} setModal={setModal} setEc={() => {}} SB_W={SB_W} submittedQuotes={submittedQuotes} />}
      {isPC && (cust.showRightPanel !== false) && <PCRightPanel rpOpen={rpOpen} setRpOpen={setRpOpen} pjs={pjs} tks={tks} finFiles={finFiles} tmplFiles={tmplFiles} fishWeather={fishWeather} nav={nav} setAiInput={() => {}} RP_W={RP_W} wonQuotes={wonQuotes} submittedQuotes={submittedQuotes} />}
      {(cust.showLauncher !== false) && <FloatLauncher links={links} isPC={isPC} nav={nav} />}

      <Hdr title={selP ? selP.name : "📋 案件管理"} back={selP ? () => setSelP(null) : () => nav("home")}
        right={!selP && <div style={{ display: "flex", gap: 6 }}><button onClick={() => { setQuoteImportCtx({ from: "projects", projectId: null }); nav("quoteImport"); }} style={{ background: "rgba(255,255,255,0.15)", border: "none", color: "#fff", borderRadius: 8, padding: "5px 10px", fontSize: 12, cursor: "pointer", fontWeight: 700 }}>📥 見積ファイル</button><button onClick={() => setModal("addP")} style={{ background: "#E07B39", border: "none", color: "#fff", borderRadius: 8, padding: "5px 12px", fontSize: 12, cursor: "pointer", fontWeight: 800 }}>＋ 新規</button></div>} />

      {selP ? (
        <div style={{ padding: isPC ? "14px 0" : 14 }}>
          {editP ? (
            <div style={{ background: "#fff", borderRadius: 14, padding: 18, boxShadow: "0 2px 10px rgba(0,0,0,0.08)" }}>
              <div style={{ fontWeight: 800, fontSize: 15, color: "#1A3A5C", marginBottom: 14 }}>✏️ 案件を編集</div>
              <Inp label="案件名 *" value={editP.name} onChange={e => setEditP({ ...editP, name: e.target.value })} />
              <Inp label="社内担当" value={editP.inCharge || ""} onChange={e => setEditP({ ...editP, inCharge: e.target.value })} />
              <ClientBranchRepPicker
                clientId={editP.clientId} branchId={editP.branchId} salesRepId={editP.salesRepId}
                cos={cos} setCos={setCos} branches={branches} setBranches={setBranches} salesReps={salesReps} setSalesReps={setSalesReps}
                onChange={patch => setEditP({ ...editP, ...patch })}
              />
              <Inp label="受注金額" type="number" value={editP.amount || ""} onChange={e => setEditP({ ...editP, amount: e.target.value })} />
              <Inp label="粗利" type="number" value={editP.gp || ""} onChange={e => setEditP({ ...editP, gp: e.target.value })} />
              <Inp label="見積提出日" type="date" value={editP.qDate || ""} onChange={e => setEditP({ ...editP, qDate: e.target.value })} />
              <Inp label="対応日" type="date" value={editP.respondedAt || ""} onChange={e => setEditP({ ...editP, respondedAt: e.target.value })} />
              <Sel label="施工形態" opts={CONSTRUCTION_TYPES} value={editP.constructionType || "自社のみ"} onChange={e => setEditP({ ...editP, constructionType: e.target.value })} />
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={() => setEditP(null)} style={{ flex: 1, padding: "12px 0", background: "#F3F4F6", border: "none", borderRadius: 10, fontWeight: 700, fontSize: 14, cursor: "pointer", color: "#374151" }}>キャンセル</button>
                <button onClick={updatePj} style={{ flex: 2, padding: "12px 0", background: "#1A3A5C", color: "#fff", border: "none", borderRadius: 10, fontWeight: 800, fontSize: 14, cursor: "pointer" }}>💾 保存する</button>
              </div>
            </div>
          ) : selP.merged_into_id ? (
            <div style={{ background: "#fff", borderRadius: 14, padding: 18, boxShadow: "0 2px 10px rgba(0,0,0,0.08)" }}>
              <div style={{ fontWeight: 800, fontSize: 17, marginBottom: 10, color: "#1F2937" }}>{selP.name}</div>
              <div style={{ background: "#FFFBEB", color: "#92400E", borderRadius: 10, padding: "12px 14px", fontSize: 13, lineHeight: 1.7 }}>
                この案件は「{pjs.find(p => p.id === selP.merged_into_id)?.name || "別の案件"}」に統合されています。
              </div>
              {pjs.find(p => p.id === selP.merged_into_id) && (
                <button onClick={() => setSelP(pjs.find(p => p.id === selP.merged_into_id))} style={{ width: "100%", marginTop: 12, padding: "13px 0", background: "#1A3A5C", color: "#fff", border: "none", borderRadius: 10, fontWeight: 800, fontSize: 14, cursor: "pointer" }}>統合先を開く →</button>
              )}
            </div>
          ) : (
            <div style={{ background: "#fff", borderRadius: 14, padding: 18, boxShadow: "0 2px 10px rgba(0,0,0,0.08)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                <div style={{ fontWeight: 800, fontSize: 17, flex: 1, marginRight: 8, color: "#1F2937" }}>{selP.name}</div>
              </div>
              <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
                <button onClick={() => setEditP({ ...selP, respondedAt: selP.respondedAt || todayStr() })} style={{ flex: 1, padding: "8px 0", background: "#EFF6FF", color: "#1A3A5C", border: "1.5px solid #BFDBFE", borderRadius: 8, fontWeight: 700, fontSize: 13, cursor: "pointer" }}>✏️ 編集</button>
                <button onClick={() => setShowMerge(true)} style={{ flex: 1, padding: "8px 0", background: "#F0F7FF", color: "#1A3A5C", border: "1.5px solid #93C5FD", borderRadius: 8, fontWeight: 700, fontSize: 13, cursor: "pointer" }}>🔗 統合</button>
                <button onClick={() => setConf({ msg: `「${selP.name}」\n\nこの操作は元に戻せません。\n削除しますか？`, onOk: () => { delPj(selP.id); setConf(null); } })} style={{ flex: 1, padding: "8px 0", background: "#FEF2F2", color: "#DC2626", border: "1.5px solid #FECACA", borderRadius: 8, fontWeight: 700, fontSize: 13, cursor: "pointer" }}>🗑 削除</button>
              </div>
              <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
                <div style={{ flex: 1, background: "#FFF7ED", borderRadius: 10, padding: "10px 12px" }}><div style={{ fontSize: 10, color: "#9CA3AF" }}>受注金額</div><div style={{ fontSize: 16, fontWeight: 800, color: "#E07B39" }}>{fmt(selP.amount)}</div></div>
                <div style={{ flex: 1, background: profitAllUnconfirmed(selP.id) ? "#FEF2F2" : "#F0FDF4", borderRadius: 10, padding: "10px 12px" }}><div style={{ fontSize: 10, color: "#9CA3AF" }}>粗利 / 粗利率</div>{profitAllUnconfirmed(selP.id) ? <div style={{ fontSize: 13, fontWeight: 800, color: "#DC2626" }}>粗利未確定</div> : (<><div style={{ fontSize: 14, fontWeight: 800, color: "#059669" }}>{fmt(selP.gp)}</div><div style={{ fontSize: 11, color: "#059669" }}>{pct(selP.gp, selP.amount)}{profitHasUnconfirmed(selP.id) ? " ⚠️未確定あり" : ""}</div></>)}</div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4, marginBottom: 12 }}>
                {[["社内担当", selP.inCharge], ["営業所", branches.find(b => b.id === selP.branchId)?.name], ["営業担当", selP.salesRep], ["見積提出日", selP.qDate], ["対応日", dateJp(selP.respondedAt)], ["施工形態", selP.constructionType || "自社のみ"]].map(([l, v]) => (
                  <div key={l} style={{ marginBottom: 8 }}><div style={{ fontSize: 10, color: "#9CA3AF", marginBottom: 2 }}>{l}</div><div style={{ fontSize: 13, fontWeight: 600, color: "#1F2937" }}>{v || "—"}</div></div>
                ))}
              </div>
              <div style={{ borderTop: "1px solid #F3F4F6", paddingTop: 14, marginBottom: 14 }}>
                <div style={{ fontWeight: 700, fontSize: 13, color: "#1A3A5C", marginBottom: 8 }}>🏢 取引先</div>
                {getC(selP.clientId) ? <div style={{ background: "#F0F4F8", borderRadius: 10, padding: "10px 12px" }}><div style={{ fontWeight: 700, color: "#1F2937" }}>{getC(selP.clientId).name}</div></div> : <div style={{ color: "#9CA3AF", fontSize: 13 }}>未設定</div>}
              </div>
              <div style={{ borderTop: "1px solid #F3F4F6", paddingTop: 14, marginBottom: 14 }}>
                <div style={{ fontWeight: 700, fontSize: 13, color: "#1A3A5C", marginBottom: 8 }}>📝 見積</div>
                <button onClick={() => { setQuoteProjectId(selP.id); nav("quotes"); }} style={{ width: "100%", padding: "10px 0", background: "#EEF2FF", color: "#3730A3", border: "1.5px solid #C7D2FE", borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: "pointer" }}>📝 見積一覧を見る・作成する →</button>
                <button onClick={() => { setQuoteImportCtx({ from: "projects", projectId: selP.id }); nav("quoteImport"); }} style={{ width: "100%", marginTop: 8, padding: "10px 0", background: "#fff", color: "#1A3A5C", border: "1.5px dashed #94A3B8", borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: "pointer" }}>📥 見積ファイルから登録</button>
              </div>
              <div style={{ borderTop: "1px solid #F3F4F6", paddingTop: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <div style={{ fontWeight: 700, fontSize: 13, color: "#1A3A5C" }}>📸 報告書</div>
                  <button onClick={() => window.open("/report.html", "_blank")} style={{ border: "none", background: "none", color: "#2563EB", fontSize: 11, fontWeight: 700, cursor: "pointer", padding: 0 }}>報告書ツールを開く →</button>
                </div>
                {quotes.filter(q => q.status === "won" && !visibleReportFiles.some(rf => rf.quote_id === q.id)).length > 0 && (
                  <div style={{ background: "#FFFBEB", color: "#92400E", borderRadius: 8, padding: "6px 10px", fontSize: 11, marginBottom: 8 }}>
                    ⚠️ 報告書が未登録です: {quotes.filter(q => q.status === "won" && !visibleReportFiles.some(rf => rf.quote_id === q.id)).map(q => q.title).join("、")}
                  </div>
                )}
                {visibleReportFiles.length === 0
                  ? <div style={{ color: "#9CA3AF", fontSize: 13, marginBottom: 10 }}>報告書が未登録です</div>
                  : visibleReportFiles.map(rf => (
                    <div key={rf.id} style={{ background: "#F9FAFB", borderRadius: 8, padding: "8px 10px", marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 12, color: "#1F2937", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{rf.original_name}</div>
                        <div style={{ fontSize: 10, color: "#9CA3AF" }}>
                          {rf.quote_id ? (quotes.find(q => q.id === rf.quote_id)?.title || "見積") : "紐づけなし"} ・ {(rf.size_bytes / 1024 / 1024).toFixed(1)}MB ・ {new Date(rf.created_at).toLocaleDateString("ja-JP")}
                        </div>
                      </div>
                      <button onClick={() => openReportFile(rf)} style={{ border: "1px solid #E5E7EB", background: "#fff", borderRadius: 6, padding: "4px 8px", fontSize: 11, fontWeight: 700, color: "#1A3A5C", cursor: "pointer", whiteSpace: "nowrap" }}>📸 開く</button>
                      <button onClick={() => askHideReportFile(rf)} style={{ border: "1px solid #E5E7EB", background: "#fff", borderRadius: 6, padding: "4px 8px", fontSize: 11, fontWeight: 700, color: "#6B7280", cursor: "pointer", whiteSpace: "nowrap" }}>非表示にする</button>
                    </div>
                  ))}
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4, marginBottom: 8 }}>
                  <input type="checkbox" id="showHiddenReports" checked={showHiddenReports} onChange={e => setShowHiddenReports(e.target.checked)} />
                  <label htmlFor="showHiddenReports" style={{ fontSize: 11, color: "#6B7280", cursor: "pointer" }}>非表示のファイルを表示({hiddenReportFiles.length}件)</label>
                </div>
                {showHiddenReports && hiddenReportFiles.map(rf => (
                  <div key={rf.id} style={{ background: "#F3F4F6", borderRadius: 8, padding: "8px 10px", marginBottom: 6, display: "flex", alignItems: "center", gap: 8, opacity: 0.6 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 12, color: "#1F2937", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{rf.original_name}</div>
                      <div style={{ fontSize: 10, color: "#9CA3AF" }}>
                        {rf.quote_id ? (quotes.find(q => q.id === rf.quote_id)?.title || "見積") : "紐づけなし"} ・ {(rf.size_bytes / 1024 / 1024).toFixed(1)}MB ・ {new Date(rf.created_at).toLocaleDateString("ja-JP")} ・ 非表示
                      </div>
                    </div>
                    <button onClick={() => openReportFile(rf)} style={{ border: "1px solid #E5E7EB", background: "#fff", borderRadius: 6, padding: "4px 8px", fontSize: 11, fontWeight: 700, color: "#1A3A5C", cursor: "pointer", whiteSpace: "nowrap" }}>📸 開く</button>
                    <button onClick={() => setReportFileHidden(rf.id, false)} style={{ border: "1px solid #BFDBFE", background: "#EFF6FF", borderRadius: 6, padding: "4px 8px", fontSize: 11, fontWeight: 700, color: "#1A3A5C", cursor: "pointer", whiteSpace: "nowrap" }}>表示に戻す</button>
                  </div>
                ))}
                <div style={{ marginTop: 8 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#1A3A5C", marginBottom: 5 }}>📸 どの見積の報告書か(任意)</div>
                  <select value={reportQuoteChoice} onChange={e => setReportQuoteChoice(e.target.value)} style={{ width: "100%", padding: "9px 10px", borderRadius: 8, border: "1.5px solid #93C5FD", fontSize: 13, fontWeight: 600, color: "#1F2937", background: "#F0F7FF", marginBottom: 8 }}>
                    <option value="">紐づけなし</option>
                    {quotes.map(q => <option key={q.id} value={q.id}>No.{q.quote_no} {q.title} ・ {fmt(q.total_amount)} ・ {q.status === "won" ? "完工済" : "発注前"}</option>)}
                  </select>
                  <FileDropZone onFiles={files => uploadReportFiles(files)} disabled={reportUploading} activeLabel="ここに落とす">
                    <label style={{ display: "block", border: "2px dashed #93C5FD", borderRadius: 10, padding: "14px 10px", textAlign: "center", cursor: reportUploading ? "default" : "pointer", background: "#F0F7FF", opacity: reportUploading ? 0.6 : 1 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "#1A3A5C" }}>{reportUploading ? "追加中..." : "📂 報告書を追加(.xlsx / .xls / .pdf、30MBまで。複数可)"}</div>
                      <input type="file" accept=".xlsx,.xls,.pdf" multiple disabled={reportUploading} onChange={e => { uploadReportFiles(e.target.files); e.target.value = ""; }} style={{ display: "none" }} />
                    </label>
                  </FileDropZone>
                </div>
              </div>
              {mergeHistory.length > 0 && (
                <div style={{ borderTop: "1px solid #F3F4F6", paddingTop: 14, marginTop: 14 }}>
                  <div style={{ fontWeight: 700, fontSize: 13, color: "#1A3A5C", marginBottom: 8 }}>🔗 統合履歴</div>
                  {mergeHistory.map(h => {
                    const srcName = pjs.find(p => p.id === h.source_project_id)?.name || "(不明な案件)";
                    const movedCount = (h.moved_quote_ids?.length || 0) + (h.moved_schedule_ids?.length || 0) + (h.moved_report_ids?.length || 0) + (h.moved_quote_file_ids?.length || 0) + (h.moved_report_file_ids?.length || 0);
                    return (
                      <div key={h.id} style={{ background: "#F9FAFB", borderRadius: 8, padding: "10px 12px", marginBottom: 6 }}>
                        <div style={{ fontWeight: 700, fontSize: 12, color: "#1F2937" }}>{srcName}</div>
                        <div style={{ fontSize: 11, color: "#6B7280", marginTop: 2 }}>{fullTimeJp(h.merged_at)} ・ 実行者: {h.merged_by || "未選択"} ・ 移動 {movedCount}件</div>
                        {h.unmerged_at
                          ? <div style={{ fontSize: 11, color: "#9CA3AF", marginTop: 4 }}>取り消し済み({fullTimeJp(h.unmerged_at)})</div>
                          : <button onClick={() => askUnmerge(h)} style={{ marginTop: 6, padding: "6px 12px", background: "#FEF2F2", color: "#DC2626", border: "1.5px solid #FECACA", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>取り消す</button>}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div style={{ padding: isPC ? "14px 0" : 14 }}>
          <input value={schP} onChange={e => setSchP(e.target.value)} placeholder="🔍 案件名・取引先・担当者で検索" style={{ width: "100%", padding: "9px 14px", borderRadius: 10, border: "1.5px solid #E5E7EB", fontSize: 13, background: "#fff", boxSizing: "border-box", marginBottom: 10, color: "#1F2937" }} />
          <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 6, marginBottom: 6 }}>
            {["すべて", "未発注", "発注済み"].map(s => (<button key={s} onClick={() => setFltS(s)} style={{ padding: "4px 12px", borderRadius: 16, border: "1.5px solid", whiteSpace: "nowrap", borderColor: fltS === s ? "#1A3A5C" : "#D1D5DB", background: fltS === s ? "#1A3A5C" : "#fff", color: fltS === s ? "#fff" : "#374151", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>{s}</button>))}
            <button onClick={() => setFltUnconfirmed(v => !v)} style={{ padding: "4px 12px", borderRadius: 16, border: "1.5px solid", whiteSpace: "nowrap", borderColor: fltUnconfirmed ? "#DC2626" : "#D1D5DB", background: fltUnconfirmed ? "#DC2626" : "#fff", color: fltUnconfirmed ? "#fff" : "#374151", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>⚠️ 粗利未確定</button>
            {isPC && (
              <>
                <select value={fltClient} onChange={e => onFltClientChange(e.target.value)} style={fltSel}>
                  <option value="">取引先: すべて</option>
                  {clientOptions.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
                <select value={fltBranch} onChange={e => onFltBranchChange(e.target.value)} style={fltSel}>
                  <option value="">営業所: すべて</option>
                  <option value={FLT_UNSET}>未設定</option>
                  {branchOptions.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
                <select value={fltRep} onChange={e => setFltRep(e.target.value)} style={fltSel}>
                  <option value="">営業担当: すべて</option>
                  <option value={FLT_UNSET}>未設定</option>
                  {repOptions.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
                {fltActive && <button onClick={clearFlt} style={clearBtn}>クリア</button>}
              </>
            )}
          </div>
          <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 6, marginBottom: 6, alignItems: "center" }}>
            <select value={sortKey} onChange={e => setSortKey(e.target.value)} style={{ padding: "4px 8px", borderRadius: 16, border: "1.5px solid #D1D5DB", fontSize: 11, fontWeight: 700, color: "#374151", background: "#fff", flexShrink: 0 }}>
              <option value="touched">並び: 更新が新しい順</option>
              <option value="created">並び: 案件を作った順</option>
              <option value="quote">並び: 見積を登録した順</option>
            </select>
            {["", ...QUOTE_CATEGORIES].map(c => (<button key={c || "all"} onClick={() => setFltCat(c)} style={{ padding: "4px 12px", borderRadius: 16, border: "1.5px solid", whiteSpace: "nowrap", borderColor: fltCat === c ? "#7C3AED" : "#D1D5DB", background: fltCat === c ? "#7C3AED" : "#fff", color: fltCat === c ? "#fff" : "#374151", fontSize: 11, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}>{c === "" ? "🗂 分類: すべて" : c}</button>))}
          </div>
          {!isPC && (
            <div style={{ marginBottom: 8 }}>
              <button onClick={() => setFltOpen(o => !o)} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 12px", borderRadius: 16, border: "1.5px solid #D1D5DB", background: "#fff", color: "#374151", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>
                🔍 絞り込み {fltOpen ? "▲" : "▼"}
                {fltActive && <span style={{ background: "#E07B39", color: "#fff", borderRadius: 10, padding: "1px 7px", fontSize: 10, fontWeight: 700 }}>絞り込み中</span>}
              </button>
              {fltOpen && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6, background: "#fff", borderRadius: 10, padding: 10, boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
                  <select value={fltClient} onChange={e => onFltClientChange(e.target.value)} style={fltSel}>
                    <option value="">取引先: すべて</option>
                    {clientOptions.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                  </select>
                  <select value={fltBranch} onChange={e => onFltBranchChange(e.target.value)} style={fltSel}>
                    <option value="">営業所: すべて</option>
                    <option value={FLT_UNSET}>未設定</option>
                    {branchOptions.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                  </select>
                  <select value={fltRep} onChange={e => setFltRep(e.target.value)} style={fltSel}>
                    <option value="">営業担当: すべて</option>
                    <option value={FLT_UNSET}>未設定</option>
                    {repOptions.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                  </select>
                  {fltActive && <button onClick={clearFlt} style={{ ...clearBtn, alignSelf: "flex-start" }}>クリア</button>}
                </div>
              )}
            </div>
          )}
          {inChargeList.length > 2 && <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 8, marginBottom: 8 }}>{inChargeList.map(n => (<button key={n} onClick={() => setFltInCharge(n)} style={{ padding: "4px 12px", borderRadius: 16, border: "1.5px solid", whiteSpace: "nowrap", borderColor: fltInCharge === n ? "#E07B39" : "#D1D5DB", background: fltInCharge === n ? "#E07B39" : "#fff", color: fltInCharge === n ? "#fff" : "#374151", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>{n === "すべて" ? "👤 全員" : "👤 " + n}</button>))}</div>}
          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
            {[["件数", `${filtP.length}件`], ["受注合計", fmt(tA)], ["粗利合計", fmt(tG)]].map(([l, v]) => (<div key={l} style={{ flex: 1, background: "#fff", borderRadius: 10, padding: "6px 8px", textAlign: "center", boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}><div style={{ fontSize: 10, color: "#9CA3AF" }}>{l}</div><div style={{ fontSize: 12, fontWeight: 800, color: "#1A3A5C", marginTop: 1 }}>{v}</div></div>))}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            {filtP.map(p => {
              const cl = getC(p.clientId);
              const gp = p.amount ? ((p.gp / p.amount) * 100).toFixed(1) : null;
              const clientLabel = cl ? `🏢 ${cl.name}${cl.branch ? " " + cl.branch : ""}` : "取引先未設定";
              const rc = reportCounts[p.id] || 0;
              const wc = wonCounts[p.id] || 0;
              const sc = submittedCounts[p.id] || 0;
              const touchedAt = lastTouched(p);
              const touchedLabel = relativeTimeJp(touchedAt);
              const touchedTitle = touchedAt ? `最終更新: ${fullTimeJp(touchedAt)}` : undefined;
              // 粗利の確定状況の表示(第8弾テーマ21)。完工済み見積が全部未確定なら「粗利未確定」、
              // 一部だけ未確定なら確定分の粗利率に⚠️を添える
              const allUnconfirmed = profitAllUnconfirmed(p.id);
              const hasUnconfirmed = profitHasUnconfirmed(p.id);
              const gpLabel = allUnconfirmed ? "粗利未確定" : gp ? `粗利率 ${gp}%${hasUnconfirmed ? " ⚠️" : ""}` : "—";
              const gpColor = allUnconfirmed ? "#DC2626" : "#059669";
              return (
                <div key={p.id} style={{ display: "flex", alignItems: "stretch", background: "#fff", borderRadius: 8, boxShadow: "0 1px 4px rgba(0,0,0,0.06)", borderLeft: "3px solid #1A3A5C", overflow: "hidden" }}>
                  {isPC ? (
                    <div onClick={() => setSelP(p)} style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 12, padding: "7px 12px", cursor: "pointer" }}>
                      <div style={{ flex: 2, minWidth: 0, fontWeight: 700, fontSize: 13, color: "#1F2937", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}{hasUnconfirmed && <span title="粗利未確定の見積があります"> ⚠️</span>}</div>
                      <div style={{ flex: 1, minWidth: 0, fontSize: 12, color: "#6B7280", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{clientLabel}</div>
                      <div style={{ width: 28, flex: "none", textAlign: "right", fontSize: 11, color: wc ? "#059669" : "#D1D5DB", whiteSpace: "nowrap" }}>✅ {wc}</div>
                      <div style={{ width: 28, flex: "none", textAlign: "right", fontSize: 11, color: sc ? "#E07B39" : "#D1D5DB", whiteSpace: "nowrap" }}>⏳ {sc}</div>
                      <div style={{ width: 34, flex: "none", textAlign: "right", fontSize: 11, color: rc ? "#6B7280" : "#D1D5DB", whiteSpace: "nowrap" }}>📸 {rc}</div>
                      <div style={{ width: 110, flex: "none", textAlign: "right", fontSize: 13, fontWeight: 800, color: "#E07B39" }}>{fmt(p.amount)}</div>
                      <div style={{ width: 86, flex: "none", textAlign: "right", fontSize: 12, fontWeight: 700, color: gpColor, whiteSpace: "nowrap" }}>{gpLabel}</div>
                      <div title={touchedTitle} style={{ width: 54, flex: "none", textAlign: "right", fontSize: 10, color: "#9CA3AF", whiteSpace: "nowrap" }}>{touchedLabel}</div>
                    </div>
                  ) : (
                    <div onClick={() => setSelP(p)} style={{ flex: 1, minWidth: 0, padding: "8px 12px", cursor: "pointer" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 6 }}>
                        <div style={{ flex: 1, minWidth: 0, fontWeight: 700, fontSize: 13, color: "#1F2937", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}{hasUnconfirmed && <span title="粗利未確定の見積があります"> ⚠️</span>}</div>
                        <div title={touchedTitle} style={{ flex: "none", fontSize: 10, color: "#9CA3AF", whiteSpace: "nowrap" }}>{touchedLabel}</div>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginTop: 2 }}>
                        <div style={{ flex: 1, minWidth: 0, fontSize: 11, color: "#6B7280", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{clientLabel}</div>
                        <div style={{ flex: "none", display: "flex", gap: 5, alignItems: "baseline", whiteSpace: "nowrap" }}>
                          <span style={{ fontSize: 10, color: wc ? "#059669" : "#D1D5DB" }}>✅{wc}</span>
                          <span style={{ fontSize: 10, color: sc ? "#E07B39" : "#D1D5DB" }}>⏳{sc}</span>
                          <span style={{ fontSize: 10, color: rc ? "#6B7280" : "#D1D5DB" }}>📸{rc}</span>
                          <span style={{ fontSize: 12, fontWeight: 800, color: "#E07B39" }}>{fmt(p.amount)}</span>
                          {(allUnconfirmed || gp) && <span style={{ fontSize: 11, color: gpColor, fontWeight: 700, whiteSpace: "nowrap" }}>{gpLabel}</span>}
                        </div>
                      </div>
                    </div>
                  )}
                  <button
                    onClick={e => { e.stopPropagation(); setConf({ msg: `「${p.name}」\n\nこの操作は元に戻せません。\n削除しますか？`, onOk: () => { delPj(p.id); setConf(null); } }); }}
                    style={{ flex: "none", padding: "0 12px", background: "none", border: "none", borderLeft: "1px solid #F3F4F6", fontSize: 13, color: "#DC2626", cursor: "pointer" }}
                  >🗑</button>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {modal === "addP" && (<Modal title="新規案件を追加" onClose={() => setModal(null)} onSave={savePj}>
        <Inp label="案件名 *" value={nP.name} onChange={e => setNP({ ...nP, name: e.target.value })} placeholder="例: ○○マンション改修工事" />
        <Inp label="社内担当" value={nP.inCharge} onChange={e => setNP({ ...nP, inCharge: e.target.value })} />
        <ClientBranchRepPicker
          clientId={nP.clientId} branchId={nP.branchId} salesRepId={nP.salesRepId}
          cos={cos} setCos={setCos} branches={branches} setBranches={setBranches} salesReps={salesReps} setSalesReps={setSalesReps}
          onChange={patch => setNP({ ...nP, ...patch })}
        />
        <Inp label="見積提出日" type="date" value={nP.qDate} onChange={e => setNP({ ...nP, qDate: e.target.value })} />
        <Inp label="対応日" type="date" value={nP.respondedAt} onChange={e => setNP({ ...nP, respondedAt: e.target.value })} />
        <Sel label="施工形態" opts={CONSTRUCTION_TYPES} value={nP.constructionType} onChange={e => setNP({ ...nP, constructionType: e.target.value })} />
        <div style={{ fontSize: 11, color: "#9CA3AF", marginTop: -4, marginBottom: 10 }}>受注金額・粗利は、見積を作成して「採用」すると自動で入ります</div>
      </Modal>)}
      {conf && <Confirm msg={conf.msg} onCancel={() => setConf(null)} onOk={conf.onOk} okLabel={conf.okLabel} okColor={conf.okColor} extra={conf.extra} />}
      {showMerge && selP && (
        <MergeProjectModal supabase={supabase} source={selP} pjs={pjs} assigneeNames={assigneeNames} onClose={() => setShowMerge(false)} onMerged={handleMerged} />
      )}
    </div>
  );
}