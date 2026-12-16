import { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "../lib/supabase";
import { Modal, Inp, Confirm } from "../components/UI";
import { PCSidebar, PCRightPanel, FloatLauncher } from "../components/Layout";
import { describeError } from "../lib/errorMessage";
import { yearsToCreate, monthsToCreate } from "../lib/financeYm";
import { useBackClose } from "../lib/useBackClose";

const DEFAULT_FINANCE_ITEMS = [
  { id: "invoice",    label: "請求書PDF",   icon: "🧾" },
  { id: "receipt",    label: "領収書",       icon: "📄" },
  { id: "outsource",  label: "外注請求書",   icon: "📋" },
  { id: "order",      label: "発注書",       icon: "📝" },
  { id: "delivery",   label: "納品書",       icon: "📦" },
  { id: "bankbook",   label: "通帳確認",     icon: "🏦" },
  { id: "settlement", label: "決算資料",     icon: "📊" },
  { id: "insurance",  label: "保険関係",     icon: "🛡" },
  { id: "tax",        label: "税務書類",     icon: "📑" },
];

const normParent = (id) => id || null;
const isDirectFile = (f) => (f.year == null || f.year === 0) && (f.month == null || f.month === 0);

const parseFolderMeta = (folder, allFolders = []) => {
  if (!folder) return { type: "normal", year: null, month: null };
  const icon = folder.icon || "";
  if (icon.startsWith("Y:")) {
    const year = Number(icon.slice(2));
    if (!Number.isNaN(year)) return { type: "year", year, month: null };
  }
  if (icon.startsWith("M:")) {
    const month = Number(icon.slice(2));
    const parent = allFolders.find(f => f.id === folder.parent_id);
    const pMeta = parent ? parseFolderMeta(parent, allFolders) : { year: null };
    return { type: "month", year: pMeta.year, month: Number.isNaN(month) ? null : month };
  }
  return { type: "normal", year: null, month: null };
};

const displayFolderIcon = (folder, meta) => {
  if (meta.type === "year") return "📁";
  if (meta.type === "month") return "📅";
  return folder.icon || "📁";
};

const displayFolderLabel = (folder, meta) => folder.label || "";

const IGNORE_DROP_FILE_RE = /^(Thumbs\.db|\.DS_Store|desktop\.ini)$/i;
const isIgnoredDropFile = (name) => IGNORE_DROP_FILE_RE.test(name) || name.startsWith("~$");
const isExternalFileDrag = (e) => Array.from(e.dataTransfer?.types || []).includes("Files");

const readAllDirectoryEntries = (reader) => new Promise((resolve, reject) => {
  const all = [];
  const readBatch = () => {
    reader.readEntries((entries) => {
      if (!entries.length) resolve(all);
      else { all.push(...entries); readBatch(); }
    }, reject);
  };
  readBatch();
});

const entryToDropNode = async (entry) => {
  if (!entry) return null;
  if (entry.isFile) {
    const file = await new Promise((res, rej) => entry.file(res, rej));
    if (isIgnoredDropFile(file.name)) return null;
    return { type: "file", name: file.name, file };
  }
  if (entry.isDirectory) {
    const entries = await readAllDirectoryEntries(entry.createReader());
    const children = [];
    for (const child of entries) {
      const node = await entryToDropNode(child);
      if (node) children.push(node);
    }
    return { type: "folder", name: entry.name, children };
  }
  return null;
};

const countDropNodes = (nodes) => {
  let folders = 0, files = 0, bytes = 0;
  const walk = (n) => {
    if (n.type === "folder") { folders += 1; n.children.forEach(walk); }
    else { files += 1; bytes += n.file?.size || 0; }
  };
  nodes.forEach(walk);
  return { folders, files, bytes };
};

const flattenDropFiles = (nodes) => {
  const files = [];
  const walk = (list) => {
    for (const n of list) {
      if (n.type === "folder") walk(n.children || []);
      else files.push(n);
    }
  };
  walk(nodes);
  return files;
};

const formatDropMb = (bytes) => {
  const mb = bytes / (1024 * 1024);
  return mb >= 10 ? String(Math.round(mb)) : mb.toFixed(1).replace(/\.0$/, "");
};

const buildFinanceStoragePath = (file, itemId, year, month) => {
  const safeName = file.name.replace(/[^\w.-]/g, "_");
  const stamp = Date.now();
  return year != null
    ? `finance/${itemId}/${year}/${month}/${stamp}_${safeName}`
    : `finance/${itemId}/direct/${stamp}_${safeName}`;
};

export default function Finance({ pjs, submittedQuotes, wonQuotes, cos, tks, links, cust, isPC, pp, nav, rpOpen, setRpOpen, finFiles, setFinFiles, finFolders, setFinFolders, tmplFiles, fishWeather, tileConf, SB_W, RP_W }) {
  const [finItem, setFinItem] = useState(null);
  const [folderPath, setFolderPath] = useState([]);
  const [finPrev, setFinPrev] = useState(null);
  const [finModal, setFinModal] = useState(null);
  const [folderForm, setFolderForm] = useState({ label: "", icon: "📁" });
  const [monthForm, setMonthForm] = useState({ month: "" });
  const [addParentId, setAddParentId] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [editHidden, setEditHidden] = useState(false);
  const [editFileTarget, setEditFileTarget] = useState(null);
  const [hiddenFolderIds, setHiddenFolderIds] = useState([]);
  const [conf, setConf] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(false);
  const [initializing, setInitializing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [ymSyncing, setYmSyncing] = useState(false);
  const [fileDragOver, setFileDragOver] = useState(false);
  const [bulkProgress, setBulkProgress] = useState(null);
  const [dropConflict, setDropConflict] = useState(null);
  const [dropResult, setDropResult] = useState(null);

  const [dragIdx, setDragIdx] = useState(null);
  const [overIdx, setOverIdx] = useState(null);
  const touchStartY = useRef(null);
  const touchDragIdx = useRef(null);
  const ymSyncedRef = useRef(new Set());
  const dropConflictResolverRef = useRef(null);

  const pending = tks.filter(t => !t.done);
  const now = new Date(), cy = now.getFullYear(), cm = now.getMonth() + 1;

  const childFolders = useCallback((parentId) =>
    finFolders
      .filter(f => normParent(f.parent_id) === normParent(parentId))
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
  [finFolders]);

  const rootFolders = childFolders(null);

  const folderMeta = (f) => parseFolderMeta(f, finFolders);
  const isYearFolder = (f) => folderMeta(f).type === "year";
  const isMonthFolder = (f) => folderMeta(f).type === "month";

  const getRootItemId = useCallback((folderId) => {
    let current = finFolders.find(f => f.id === folderId);
    while (current?.parent_id) {
      current = finFolders.find(f => f.id === current.parent_id);
    }
    return current?.id || folderId;
  }, [finFolders]);

  useEffect(() => {
    const initDefaults = async () => {
      if (finFolders.length > 0) return;
      setInitializing(true);
      const inserts = DEFAULT_FINANCE_ITEMS.map((item, i) => ({
        id: item.id, label: item.label, icon: item.icon, sort_order: i, is_default: true, parent_id: null,
      }));
      const { data } = await supabase.from("finance_folders").upsert(inserts, { onConflict: "id" }).select();
      if (data) setFinFolders(data.sort((a, b) => a.sort_order - b.sort_order));
      setInitializing(false);
    };
    initDefaults();
  }, []);

  useEffect(() => {
    const loadHidden = async () => {
      const { data } = await supabase.from("home_settings").select("value").eq("id", "finance_hidden_folders").single();
      const ids = data?.value?.ids || data?.value || [];
      if (Array.isArray(ids)) setHiddenFolderIds(ids);
    };
    loadHidden();
  }, []);

  const saveHiddenFolders = async (ids) => {
    setHiddenFolderIds(ids);
    await supabase.from("home_settings").upsert({
      id: "finance_hidden_folders",
      value: { ids },
      updated_at: new Date().toISOString(),
    });
  };

  const isFolderHidden = (id) => hiddenFolderIds.includes(id);

  // 「年・月フォルダを一度準備したことがある」印(home_settings に保存)。
  // 全部消したあとに、自動で作り直されないようにするため。読めなかったときは null(= 何も作らない)
  const initFlagsRef = useRef(null);
  const loadInitFlags = async () => {
    if (initFlagsRef.current) return initFlagsRef.current;
    const { data, error } = await supabase.from("home_settings").select("value").eq("id", "finance_ym_initialized").maybeSingle();
    if (error) { console.warn("年月フォルダの準備印の読み込みエラー:", error.message); return null; }
    const ids = data?.value?.ids;
    initFlagsRef.current = new Set(Array.isArray(ids) ? ids : []);
    return initFlagsRef.current;
  };
  const markInitialized = async (id) => {
    const flags = await loadInitFlags();
    if (!flags || flags.has(id)) return;
    flags.add(id);
    await supabase.from("home_settings").upsert({ id: "finance_ym_initialized", value: { ids: [...flags] }, updated_at: new Date().toISOString() });
  };

  const ensureYearFolders = async (rootId) => {
    if (ymSyncedRef.current.has(`y:${rootId}`)) return;
    const flags = await loadInitFlags();
    if (!flags) return; // 準備印が読めないときは、消したものを作り直さないよう、何もしない
    setYmSyncing(true);
    const created = [];

    // 削除した年フォルダが、開くたびに復活しないよう、まだ作っていない新しい年だけを作る(lib/financeYm.js)
    const existingYears = childFolders(rootId).filter(f => folderMeta(f).type === "year").map(f => folderMeta(f).year);
    for (const y of yearsToCreate(existingYears, new Date().getFullYear(), flags.has(rootId)).sort((a, b) => b - a)) {
      const siblings = childFolders(rootId);
      const { data, error } = await supabase.from("finance_folders").insert([{
        parent_id: rootId, label: `${y}年`, icon: `Y:${y}`,
        sort_order: siblings.length + created.length, is_default: false,
      }]).select();
      if (error) { console.warn("年フォルダ作成エラー:", error.message); continue; }
      if (data) created.push(data[0]);
    }

    if (created.length) setFinFolders(prev => [...prev, ...created]);
    ymSyncedRef.current.add(`y:${rootId}`);
    if (existingYears.length || created.length) await markInitialized(rootId);
    setYmSyncing(false);
  };

  const ensureMonthFolders = async (yearFolder) => {
    const meta = folderMeta(yearFolder);
    if (!meta.year) return;
    const key = `m:${yearFolder.id}`;
    if (ymSyncedRef.current.has(key)) return;
    const flags = await loadInitFlags();
    if (!flags) return; // 準備印が読めないときは、消したものを作り直さないよう、何もしない
    setYmSyncing(true);
    const created = [];

    // 削除した月フォルダが、開くたびに復活しないよう、まだ作っていない新しい月だけを作る(lib/financeYm.js)
    const existingMonths = childFolders(yearFolder.id).filter(f => folderMeta(f).type === "month").map(f => folderMeta(f).month);
    for (const m of monthsToCreate(existingMonths, meta.year, new Date(), flags.has(yearFolder.id))) {
      const siblings = childFolders(yearFolder.id);
      const { data, error } = await supabase.from("finance_folders").insert([{
        parent_id: yearFolder.id, label: `${m}月`, icon: `M:${m}`,
        sort_order: siblings.length + created.length, is_default: false,
      }]).select();
      if (error) { console.warn("月フォルダ作成エラー:", error.message); continue; }
      if (data) created.push(data[0]);
    }

    if (created.length) setFinFolders(prev => [...prev, ...created]);
    ymSyncedRef.current.add(key);
    if (existingMonths.length || created.length) await markInitialized(yearFolder.id);
    setYmSyncing(false);
  };

  useEffect(() => {
    if (!finItem) return;
    if (isMonthFolder(finItem)) return;
    // フォルダの確認(必要なときだけ作成)は、画面の描画のあとに行う
    if (isYearFolder(finItem)) {
      Promise.resolve().then(() => ensureMonthFolders(finItem));
      return;
    }
    if (!finItem.parent_id) {
      Promise.resolve().then(() => ensureYearFolders(finItem.id));
    }
  }, [finItem?.id]);

  const isPDF   = f => f.type === "application/pdf" || f.name?.toLowerCase().endsWith(".pdf");
  const isImg   = f => f.type?.startsWith("image/");
  const isExcel = f => f.name?.match(/\.(xlsx|xls)$/i);
  const isWord  = f => f.name?.match(/\.(docx|doc)$/i);
  const fileIcon = f => isImg(f) ? "🖼" : isPDF(f) ? "📕" : isExcel(f) ? "📗" : isWord(f) ? "📘" : "📄";

  const persistFinFile = async (file, itemId, year, month) => {
    const path = buildFinanceStoragePath(file, itemId, year, month);
    const { error } = await supabase.storage.from("files").upload(path, file);
    if (error) return { error };
    const { data: urlData } = supabase.storage.from("files").getPublicUrl(path);
    const row = {
      item_id: itemId,
      name: file.name, type: file.type, size: file.size, url: urlData.publicUrl, path,
    };
    if (year != null) { row.year = Number(year); row.month = Number(month); }
    const { data, error: dbErr } = await supabase.from("finance_files").insert([row])
      .select("id,item_id,year,month,name,type,size,url,path,created_at");
    if (dbErr) return { error: dbErr };
    if (data) setFinFiles(prev => [...prev, data[0]]);
    return { data: data?.[0] };
  };

  const uploadFinFile = async (file, itemId, year, month) => {
    const { error } = await persistFinFile(file, itemId, year, month);
    if (error) { alert(describeError(error, "ファイルのアップロード")); return; }
  };

  const uploadDirectFile = async (file, itemId) => {
    setUploading(true);
    await uploadFinFile(file, itemId, null, null);
    setUploading(false);
  };

  const askDropFolderConflict = (name) => new Promise((resolve) => {
    dropConflictResolverRef.current = resolve;
    setDropConflict({ name });
  });

  const resolveDropFolderConflict = (action) => {
    const resolve = dropConflictResolverRef.current;
    dropConflictResolverRef.current = null;
    setDropConflict(null);
    if (resolve) resolve(action);
  };

  const collectDropNodesFromEvent = async (e) => {
    const dt = e.dataTransfer;
    if (!dt) return [];
    // await 前に DataTransfer から同期取得（await 後は items が無効になるため）
    const filesCopy = dt.files ? Array.from(dt.files) : [];
    const captured = [];
    const items = dt.items;
    if (items?.length) {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind !== "file") continue;
        captured.push({
          entry: item.webkitGetAsEntry?.() || null,
          file: item.getAsFile?.() || filesCopy[captured.length] || null,
        });
      }
    } else {
      for (const file of filesCopy) captured.push({ entry: null, file });
    }
    if (!captured.length) return [];

    const nodes = [];
    for (const { entry, file } of captured) {
      if (entry) {
        const node = await entryToDropNode(entry);
        if (node) nodes.push(node);
      } else if (file && !isIgnoredDropFile(file.name)) {
        nodes.push({ type: "file", name: file.name, file });
      }
    }
    return nodes;
  };

  const registerDropNodes = async (nodes, parentId, monthCtx) => {
    const failed = [];
    const { files: totalFiles } = countDropNodes(nodes);
    let doneFiles = 0;
    if (totalFiles > 0) setBulkProgress({ current: 0, total: totalFiles });

    // 月フォルダ画面: フォルダは作らず、配下ファイルを年月付きで一括登録
    if (monthCtx) {
      for (const node of flattenDropFiles(nodes)) {
        const { error } = await persistFinFile(node.file, monthCtx.rootId, monthCtx.year, monthCtx.month);
        if (error) failed.push({ name: node.name, reason: describeError(error, "アップロード") });
        doneFiles += 1;
        setBulkProgress({ current: doneFiles, total: totalFiles });
      }
      setBulkProgress(null);
      return failed;
    }

    let localFolders = [...finFolders];

    const localChildren = (pid) =>
      localFolders
        .filter(f => normParent(f.parent_id) === normParent(pid))
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

    const allocLabel = (pid, base) => {
      const labels = new Set(localChildren(pid).map(f => f.label));
      if (!labels.has(base)) return base;
      let n = 2;
      while (labels.has(`${base} (${n})`)) n += 1;
      return `${base} (${n})`;
    };

    const createFolderRow = async (pid, label) => {
      const siblings = localChildren(pid);
      const { data, error } = await supabase.from("finance_folders").insert([{
        parent_id: pid, label, icon: "📁",
        sort_order: siblings.length, is_default: false,
      }]).select();
      if (error) throw error;
      const created = data[0];
      localFolders = [...localFolders, created];
      setFinFolders(prev => [...prev, created]);
      return created.id;
    };

    const walk = async (list, pid) => {
      for (const node of list) {
        if (node.type === "folder") {
          const existing = localChildren(pid).find(f => f.label === node.name);
          let targetId;
          try {
            if (existing) {
              const meta = parseFolderMeta(existing, localFolders);
              if (meta.type !== "normal") {
                targetId = await createFolderRow(pid, allocLabel(pid, node.name));
              } else {
                const action = await askDropFolderConflict(node.name);
                if (action === "cancel") continue;
                targetId = action === "merge"
                  ? existing.id
                  : await createFolderRow(pid, allocLabel(pid, node.name));
              }
            } else {
              targetId = await createFolderRow(pid, node.name);
            }
          } catch (err) {
            failed.push({ name: node.name, reason: describeError(err, "フォルダの作成") });
            continue;
          }
          await walk(node.children || [], targetId);
        } else {
          if (pid == null) {
            failed.push({ name: node.name, reason: "ルートにはファイルを直接登録できません" });
            doneFiles += 1;
            setBulkProgress({ current: doneFiles, total: totalFiles });
            continue;
          }
          const { error } = await persistFinFile(node.file, pid, null, null);
          if (error) failed.push({ name: node.name, reason: describeError(error, "アップロード") });
          doneFiles += 1;
          setBulkProgress({ current: doneFiles, total: totalFiles });
        }
      }
    };

    await walk(nodes, parentId);
    setBulkProgress(null);
    return failed;
  };

  const handleFolderListFileDragEnter = (e) => {
    if (!isPC || !isExternalFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    setFileDragOver(true);
  };

  const handleFolderListFileDragOver = (e) => {
    if (!isPC || !isExternalFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "copy";
    if (!fileDragOver) setFileDragOver(true);
  };

  const handleFolderListFileDrop = async (e, parentId, monthCtx) => {
    if (!isPC || !isExternalFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    setFileDragOver(false);

    let nodes = [];
    try {
      nodes = await collectDropNodesFromEvent(e);
    } catch (err) {
      alert(describeError(err, "ドロップ内容の読み取り"));
      return;
    }
    if (!nodes.length) return;

    if (!monthCtx && parentId == null && nodes.every(n => n.type === "file")) {
      alert("ファイルはフォルダを開いた状態でドロップしてください");
      return;
    }

    const { folders, files, bytes } = countDropNodes(nodes);
    setConf({
      msg: `フォルダ${folders}個・ファイル${files}件・合計${formatDropMb(bytes)}MBを登録します。よろしいですか？`,
      okLabel: "登録する",
      okColor: "#1A3A5C",
      onOk: async () => {
        setConf(null);
        const failed = await registerDropNodes(nodes, parentId, monthCtx);
        if (failed.length) {
          setDropResult({
            title: "登録完了（一部失敗）",
            lines: failed.map(f => `・${f.name}: ${f.reason}`),
          });
        } else {
          setDropResult({ title: "登録完了", lines: [`フォルダ${folders}個・ファイル${files}件を登録しました`] });
        }
      },
    });
  };

  const renderFileDropOverlay = (parentId, monthCtx) => fileDragOver && isPC ? (
    <div
      onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); }}
      onDragOver={handleFolderListFileDragOver}
      onDragLeave={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!e.currentTarget.contains(e.relatedTarget)) setFileDragOver(false);
      }}
      onDrop={(e) => { void handleFolderListFileDrop(e, parentId, monthCtx); }}
      style={{
        position: "absolute", inset: 0, zIndex: 40,
        background: "rgba(26,58,92,0.12)", border: "3px dashed #1A3A5C", borderRadius: 14,
        display: "flex", alignItems: "center", justifyContent: "center",
      }}
    >
      <div style={{
        background: "#fff", borderRadius: 12, padding: "18px 28px",
        boxShadow: "0 4px 20px rgba(0,0,0,0.12)", textAlign: "center", pointerEvents: "none",
      }}>
        <div style={{ fontSize: 28, marginBottom: 6 }}>📂</div>
        <div style={{ fontWeight: 800, fontSize: 15, color: "#1A3A5C" }}>ここにドロップして登録</div>
        <div style={{ fontSize: 12, color: "#6B7280", marginTop: 4 }}>フォルダ構造を保ったまま一括登録します</div>
      </div>
    </div>
  ) : null;

  const deleteFinFile = async (id) => {
    const f = finFiles.find(f => f.id === id);
    if (f?.path) { try { await supabase.storage.from("files").remove([f.path]); } catch (e) {} }
    await supabase.from("finance_files").delete().eq("id", id);
    setFinFiles(prev => prev.filter(f => f.id !== id));
    setFinPrev(null);
  };

  const updateFinFile = async () => {
    if (!editFileTarget?.name?.trim()) return;
    await supabase.from("finance_files").update({ name: editFileTarget.name.trim() }).eq("id", editFileTarget.id);
    setFinFiles(prev => prev.map(f => f.id === editFileTarget.id ? { ...f, name: editFileTarget.name.trim() } : f));
    if (finPrev?.id === editFileTarget.id) setFinPrev(prev => ({ ...prev, name: editFileTarget.name.trim() }));
    setEditFileTarget(null);
    setFinModal(null);
  };

  const [opening, setOpening] = useState(false);
  const openFile = async (f) => {
    if (f.url && f.url.startsWith("http")) { setFinPrev(f); return; }
    setOpening(true);
    const { data, error } = await supabase
      .from("finance_files")
      .select("data,type")
      .eq("id", f.id)
      .single();
    setOpening(false);
    if (error || !data?.data) { alert("ファイルを開けませんでした"); return; }
    let url = data.data;
    if (!url.startsWith("data:")) url = `data:${data.type || f.type};base64,${url}`;
    setFinPrev({ ...f, url });
  };

  const collectDescendantIds = (rootId) => {
    const ids = [rootId];
    const queue = [rootId];
    while (queue.length) {
      const pid = queue.shift();
      finFolders.forEach(f => { if (f.parent_id === pid) { ids.push(f.id); queue.push(f.id); } });
    }
    return ids;
  };

  const addFolder = async () => {
    if (!folderForm.label) return;
    const siblings = childFolders(addParentId);
    const { data, error } = await supabase.from("finance_folders")
      .insert([{
        label: folderForm.label, icon: folderForm.icon,
        sort_order: siblings.length, is_default: false, parent_id: addParentId,
      }])
      .select();
    if (error) { alert(describeError(error, "フォルダの追加")); return; }
    if (data) setFinFolders(prev => [...prev, data[0]]);
    setFolderForm({ label: "", icon: "📁" });
    setFinModal(null);
  };

  const addMonthFolder = async () => {
    const m = Number(monthForm.month);
    if (!m || m < 1 || m > 12) { alert("1〜12の月を入力してください"); return; }
    if (!finItem || !isYearFolder(finItem)) return;
    if (childFolders(finItem.id).some(f => folderMeta(f).type === "month" && folderMeta(f).month === m)) {
      alert(`${m}月のフォルダは既にあります`); return;
    }
    const siblings = childFolders(finItem.id);
    const { data, error } = await supabase.from("finance_folders").insert([{
      parent_id: finItem.id, label: `${m}月`, icon: `M:${m}`,
      sort_order: siblings.length, is_default: false,
    }]).select();
    if (error) { alert(describeError(error, "月フォルダの追加")); return; }
    if (data) setFinFolders(prev => [...prev, data[0]]);
    setMonthForm({ month: "" });
    setFinModal(null);
  };

  const openAddMonth = () => {
    setMonthForm({ month: "" });
    setFinModal("addMonth");
  };

  const openEditFolder = (item) => {
    setEditTarget({ ...item });
    setEditHidden(isFolderHidden(item.id));
    setFinModal("edit");
  };

  const updateFolder = async () => {
    if (!editTarget) return;
    const meta = folderMeta(editTarget);
    const payload = meta.type === "normal"
      ? { label: editTarget.label, icon: editTarget.icon }
      : { label: editTarget.label };
    await supabase.from("finance_folders").update(payload).eq("id", editTarget.id);
    setFinFolders(prev => prev.map(f => f.id === editTarget.id ? { ...f, ...payload } : f));
    if (finItem?.id === editTarget.id) setFinItem(prev => ({ ...prev, ...payload }));
    if (!editTarget.parent_id) {
      const next = editHidden
        ? [...new Set([...hiddenFolderIds, editTarget.id])]
        : hiddenFolderIds.filter(x => x !== editTarget.id);
      if (next.length !== hiddenFolderIds.length || next.some((id, i) => id !== hiddenFolderIds[i])) {
        await saveHiddenFolders(next);
      }
    }
    setEditTarget(null);
    setFinModal(null);
  };

  const deleteFolder = async (id) => {
    const delIds = collectDescendantIds(id);
    // 実際に消えたか確認する(消せていないのに画面だけ消すと、開き直したときに復活して見えるため)
    const { data: deleted, error } = await supabase.from("finance_folders").delete().eq("id", id).select("id");
    if (error) { alert(describeError(error, "フォルダの削除")); return; }
    if (!deleted || deleted.length === 0) { alert("フォルダを削除できませんでした(データベース側で削除が許可されていない可能性があります)。このまま使い続けて大丈夫です。虎生に伝えてください。"); return; }
    setFinFolders(prev => prev.filter(f => !delIds.includes(f.id)));
    delIds.forEach(did => ymSyncedRef.current.delete(`m:${did}`));
    if (finItem && delIds.includes(finItem.id)) {
      if (folderPath.length === 0) {
        setFinItem(null);
      } else {
        const newPath = folderPath.slice(0, -1);
        const parentInfo = folderPath[folderPath.length - 1];
        setFolderPath(newPath);
        setFinItem(finFolders.find(f => f.id === parentInfo.id) || parentInfo);
      }
    }
  };

  const saveOrder = async (orderedSiblings) => {
    for (let i = 0; i < orderedSiblings.length; i++) {
      await supabase.from("finance_folders").update({ sort_order: i }).eq("id", orderedSiblings[i].id);
    }
    setFinFolders(prev => prev.map(f => {
      const idx = orderedSiblings.findIndex(s => s.id === f.id);
      return idx >= 0 ? { ...f, sort_order: idx } : f;
    }));
  };

  const reorderSiblings = async (siblings, from, to) => {
    if (from === null || to === null || from === to) return;
    const newList = [...siblings];
    const [moved] = newList.splice(from, 1);
    newList.splice(to, 0, moved);
    await saveOrder(newList);
  };

  const handleDragStart = (i) => setDragIdx(i);
  const handleDragOver  = (e, i) => {
    if (isExternalFileDrag(e)) return;
    e.preventDefault();
    setOverIdx(i);
  };
  const handleDragEnd = () => { setDragIdx(null); setOverIdx(null); };

  const makeDropHandler = (siblings) => async (i) => {
    if (dragIdx === null || dragIdx === i) { setDragIdx(null); setOverIdx(null); return; }
    await reorderSiblings(siblings, dragIdx, i);
    setDragIdx(null);
    setOverIdx(null);
  };

  const makeTouchStart = (i) => (e) => {
    touchStartY.current = e.touches[0].clientY;
    touchDragIdx.current = i;
  };
  const handleTouchMove = (e) => {
    e.preventDefault();
    const y = e.touches[0].clientY;
    const els = document.querySelectorAll("[data-folder-row]");
    let overI = null;
    els.forEach((el, i) => {
      const rect = el.getBoundingClientRect();
      if (y >= rect.top && y <= rect.bottom) overI = i;
    });
    if (overI !== null) setOverIdx(overI);
  };
  const makeTouchEnd = (siblings) => async () => {
    const from = touchDragIdx.current;
    const to = overIdx;
    touchDragIdx.current = null;
    setOverIdx(null);
    await reorderSiblings(siblings, from, to);
  };

  const enterSubfolder = (folder) => {
    const meta = folderMeta(finItem);
    setFileDragOver(false);
    setFolderPath(prev => [...prev, {
      id: finItem.id,
      label: displayFolderLabel(finItem, meta),
      icon: displayFolderIcon(finItem, meta),
    }]);
    setFinItem(folder);
  };

  const goBackFromFolder = () => {
    setFileDragOver(false);
    if (folderPath.length === 0) {
      setFinItem(null);
      return;
    }
    const newPath = folderPath.slice(0, -1);
    const parentInfo = folderPath[folderPath.length - 1];
    setFolderPath(newPath);
    setFinItem(finFolders.find(f => f.id === parentInfo.id) || parentInfo);
  };

  // Androidの戻るボタン: ファイルのプレビューを開いていれば閉じる。そうでなければ、ヘッダーの「←」と同じく、ひとつ上のフォルダ(または一覧)に戻る
  useBackClose(() => {
    if (finPrev) { setFinPrev(null); setPendingDelete(false); } else goBackFromFolder();
  }, !!(finPrev || finItem));

  const openAddFolder = (parentId) => {
    setAddParentId(parentId);
    setFolderForm({ label: "", icon: "📁" });
    setFinModal("add");
  };

  const countFolderContents = (folder) => {
    const rootId = getRootItemId(folder.id);
    const meta = folderMeta(folder);
    if (meta.type === "month") {
      const fileCnt = finFiles.filter(f => f.item_id === rootId && Number(f.year) === meta.year && Number(f.month) === meta.month).length;
      return { subCnt: 0, fileCnt, ymCnt: 0 };
    }
    if (meta.type === "year") {
      const subCnt = childFolders(folder.id).length;
      const ymCnt = finFiles.filter(f => f.item_id === rootId && Number(f.year) === meta.year && !isDirectFile(f)).length;
      const fileCnt = finFiles.filter(f => f.item_id === folder.id && isDirectFile(f)).length;
      return { subCnt, fileCnt, ymCnt };
    }
    const subCnt = childFolders(folder.id).length;
    const fileCnt = finFiles.filter(f => f.item_id === folder.id && isDirectFile(f)).length;
    return { subCnt, fileCnt, ymCnt: 0 };
  };

  const folderSubtitle = (folder, { subCnt, fileCnt, ymCnt }) => {
    if (isMonthFolder(folder)) return fileCnt > 0 ? `${fileCnt}件` : "タップして管理";
    if (isYearFolder(folder)) {
      const parts = [];
      if (subCnt > 0) parts.push(`${subCnt}ヶ月`);
      if (ymCnt > 0) parts.push(`${ymCnt}件`);
      if (fileCnt > 0) parts.push(`${fileCnt}ファイル`);
      return parts.length ? parts.join("・") : "タップして管理";
    }
    const parts = [];
    if (subCnt > 0) parts.push(`${subCnt}フォルダ`);
    if (fileCnt > 0) parts.push(`${fileCnt}ファイル`);
    return parts.length ? parts.join("・") : "タップして管理";
  };

  const renderFileRow = (f) => (
    <div key={f.id} style={{ background: "#fff", borderRadius: 12, marginBottom: 8, boxShadow: "0 1px 4px rgba(0,0,0,0.06)", overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px" }}>
        <span style={{ fontSize: 28, flexShrink: 0, cursor: "pointer" }} onClick={() => openFile(f)}>{fileIcon(f)}</span>
        <div style={{ flex: 1, overflow: "hidden", cursor: "pointer" }} onClick={() => openFile(f)}>
          <div style={{ fontWeight: 600, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "#1F2937" }}>{f.name}</div>
          <div style={{ fontSize: 11, color: "#9CA3AF" }}>{f.size ? `${(f.size / 1024).toFixed(0)}KB` : ""}</div>
        </div>
        <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
          <button onClick={() => { setEditFileTarget({ ...f }); setFinModal("editFile"); }} style={{ background: "#EFF6FF", border: "none", borderRadius: 6, padding: "4px 8px", fontSize: 11, color: "#1A3A5C", cursor: "pointer" }}>✏️</button>
          <button onClick={() => setConf({ msg: `「${f.name}」\n\nこの操作は元に戻せません。\n削除しますか？`, onOk: () => { deleteFinFile(f.id); setConf(null); } })} style={{ background: "#FEF2F2", border: "none", borderRadius: 6, padding: "4px 8px", fontSize: 11, color: "#DC2626", cursor: "pointer" }}>🗑</button>
        </div>
      </div>
      {f.url && f.url.startsWith("http") && (
        <div style={{ borderTop: "1px solid #F3F4F6" }}>
          <a href={f.url} download={f.name} target="_blank" rel="noopener noreferrer" style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "8px 0", fontSize: 12, color: "#059669", fontWeight: 700, textDecoration: "none" }}>⬇ 保存</a>
        </div>
      )}
    </div>
  );

  const renderFolderRows = (siblings, { onOpen }) => {
    const onDrop = makeDropHandler(siblings);
    const onTouchEnd = makeTouchEnd(siblings);
    return siblings.map((item, i) => {
      const meta = folderMeta(item);
      const counts = countFolderContents(item);
      const isCurrentYear = meta.type === "year" && meta.year === cy;
      const isCurrentMonth = meta.type === "month" && meta.year === cy && meta.month === cm;
      const hidden = isFolderHidden(item.id);
      return (
        <div
          key={item.id}
          data-folder-row={i}
          draggable={!hidden}
          onDragStart={() => !hidden && handleDragStart(i)}
          onDragOver={e => handleDragOver(e, i)}
          onDrop={() => onDrop(i)}
          onDragEnd={handleDragEnd}
          style={{
            display: "flex", alignItems: "center", gap: 14, padding: "14px 18px",
            borderBottom: i < siblings.length - 1 ? "1px solid #F3F4F6" : "none",
            background: overIdx === i && dragIdx !== i ? "#EFF6FF" : dragIdx === i ? "#F3F4F6" : "#fff",
            transition: "background 0.15s, opacity 0.15s",
            opacity: hidden ? 0.35 : dragIdx === i ? 0.5 : 1,
            borderLeft: isCurrentYear ? "4px solid #1A3A5C" : isCurrentMonth ? "4px solid #E07B39" : "4px solid transparent",
          }}
        >
          {!hidden && (
          <span
            style={{ fontSize: 18, color: "#D1D5DB", cursor: "grab", flexShrink: 0, userSelect: "none", touchAction: "none" }}
            onTouchStart={makeTouchStart(i)}
            onTouchMove={handleTouchMove}
            onTouchEnd={onTouchEnd}
          >☰</span>
          )}
          {hidden && <span style={{ width: 18, flexShrink: 0 }} />}
          <span style={{ fontSize: 26 }}>{displayFolderIcon(item, meta)}</span>
          <div style={{ flex: 1, cursor: hidden ? "default" : "pointer" }} onClick={() => !hidden && onOpen(item)}>
            <div style={{ fontWeight: 700, fontSize: 14, color: "#1F2937", display: "flex", alignItems: "center", gap: 6 }}>
              {displayFolderLabel(item, meta)}
              {isCurrentYear && <span style={{ fontSize: 10, background: "#1A3A5C", color: "#fff", borderRadius: 4, padding: "1px 6px", fontWeight: 700 }}>今年</span>}
              {isCurrentMonth && <span style={{ fontSize: 10, background: "#E07B39", color: "#fff", borderRadius: 4, padding: "1px 6px", fontWeight: 700 }}>今月</span>}
            </div>
            <div style={{ fontSize: 11, color: "#9CA3AF", marginTop: 2 }}>{folderSubtitle(item, counts)}</div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button onClick={e => { e.stopPropagation(); openEditFolder(item); }} style={{ background: "#EFF6FF", border: "none", borderRadius: 6, padding: "4px 8px", fontSize: 11, color: "#1A3A5C", cursor: "pointer" }}>✏️</button>
            <button onClick={e => { e.stopPropagation(); setConf({ msg: `「${displayFolderLabel(item, meta)}」フォルダを削除しますか？\n\n中のサブフォルダも全て消えます。\nファイルは残りますが、フォルダは元に戻せません。`, onOk: () => { deleteFolder(item.id); setConf(null); } }); }} style={{ background: "#FEF2F2", border: "none", borderRadius: 6, padding: "4px 8px", fontSize: 11, color: "#DC2626", cursor: "pointer" }}>🗑</button>
          </div>
          <span style={{ color: "#9CA3AF" }}>›</span>
        </div>
      );
    });
  };

  const layoutShell = (children) => (
    <div style={{ fontFamily: "'Hiragino Sans',sans-serif", background: "#F0F4F8", minHeight: "100vh", ...pp }}>
      {isPC && (cust.showSidebar !== false) && <PCSidebar cust={cust} tileConf={tileConf} pjs={pjs} cos={cos} pending={pending} page="finance" nav={nav} setModal={() => {}} setEc={() => {}} SB_W={SB_W} submittedQuotes={submittedQuotes} />}
      {isPC && (cust.showRightPanel !== false) && <PCRightPanel rpOpen={rpOpen} setRpOpen={setRpOpen} pjs={pjs} tks={tks} finFiles={finFiles} tmplFiles={tmplFiles} fishWeather={fishWeather} nav={nav} setAiInput={() => {}} RP_W={RP_W} wonQuotes={wonQuotes} submittedQuotes={submittedQuotes} />}
      {children}
    </div>
  );

  const breadcrumbNav = (breadcrumb) => (
    <div style={{ fontSize: 11, opacity: 0.8, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
      {breadcrumb.map((p, i) => (
        <span key={p.id}>
          {i > 0 && <span style={{ opacity: 0.5 }}> › </span>}
          <span
            style={{ cursor: i < breadcrumb.length - 1 ? "pointer" : "default" }}
            onClick={() => {
              if (i >= breadcrumb.length - 1) return;
              const target = breadcrumb[i];
              setFileDragOver(false);
              setFolderPath(breadcrumb.slice(0, i));
              setFinItem(finFolders.find(f => f.id === target.id) || target);
            }}
          >{p.label}</span>
        </span>
      ))}
    </div>
  );

  const modals = (
    <>
      {conf && <Confirm msg={conf.msg} onCancel={() => setConf(null)} onOk={conf.onOk} okLabel={conf.okLabel} okColor={conf.okColor} />}
      {dropConflict && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 410, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 24px" }}>
          <div style={{ background: "#fff", borderRadius: 16, padding: 24, width: "100%", maxWidth: 360 }}>
            <div style={{ fontSize: 24, textAlign: "center", marginBottom: 12 }}>📁</div>
            <div style={{ fontSize: 14, color: "#374151", textAlign: "center", lineHeight: 1.6, marginBottom: 8 }}>
              「{dropConflict.name}」は同じ階層に既にあります。
            </div>
            <div style={{ fontSize: 12, color: "#6B7280", textAlign: "center", marginBottom: 16 }}>
              どうしますか？
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <button onClick={() => resolveDropFolderConflict("merge")} style={{ width: "100%", padding: 12, background: "#1A3A5C", color: "#fff", border: "none", borderRadius: 10, fontWeight: 800, cursor: "pointer" }}>既存フォルダの中に追加</button>
              <button onClick={() => resolveDropFolderConflict("rename")} style={{ width: "100%", padding: 12, background: "#E07B39", color: "#fff", border: "none", borderRadius: 10, fontWeight: 800, cursor: "pointer" }}>名前を変えて新規作成</button>
              <button onClick={() => resolveDropFolderConflict("cancel")} style={{ width: "100%", padding: 12, background: "#F3F4F6", border: "none", borderRadius: 10, fontWeight: 700, cursor: "pointer" }}>このフォルダをスキップ</button>
            </div>
          </div>
        </div>
      )}
      {dropResult && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 410, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 24px" }}>
          <div style={{ background: "#fff", borderRadius: 16, padding: 24, width: "100%", maxWidth: 360, maxHeight: "80vh", overflowY: "auto" }}>
            <div style={{ fontWeight: 800, fontSize: 16, color: "#1F2937", textAlign: "center", marginBottom: 12 }}>{dropResult.title}</div>
            {dropResult.lines.map((line, i) => (
              <div key={i} style={{ fontSize: 13, color: "#374151", lineHeight: 1.6, marginBottom: 4, whiteSpace: "pre-wrap" }}>{line}</div>
            ))}
            <button onClick={() => setDropResult(null)} style={{ width: "100%", padding: 12, background: "#1A3A5C", color: "#fff", border: "none", borderRadius: 10, fontWeight: 800, cursor: "pointer", marginTop: 16 }}>閉じる</button>
          </div>
        </div>
      )}
      {finModal === "add" && (
        <Modal title="📁 フォルダを追加" onClose={() => setFinModal(null)} onSave={addFolder}>
          <Inp label="アイコン（絵文字）" value={folderForm.icon} onChange={e => setFolderForm({ ...folderForm, icon: e.target.value })} />
          <Inp label="フォルダ名 *" value={folderForm.label} onChange={e => setFolderForm({ ...folderForm, label: e.target.value })} placeholder="例: 保険証書" />
        </Modal>
      )}
      {finModal === "addMonth" && (
        <Modal title="📅 月フォルダを追加" onClose={() => setFinModal(null)} onSave={addMonthFolder}>
          <Inp label="月（1〜12）*" value={monthForm.month} onChange={e => setMonthForm({ month: e.target.value })} placeholder="例: 3" />
        </Modal>
      )}
      {finModal === "edit" && editTarget && (
        <Modal title="📁 フォルダを編集" onClose={() => { setFinModal(null); setEditTarget(null); }} onSave={updateFolder}>
          {folderMeta(editTarget).type === "normal" && (
            <Inp label="アイコン（絵文字）" value={editTarget.icon} onChange={e => setEditTarget({ ...editTarget, icon: e.target.value })} />
          )}
          <Inp label="フォルダ名 *" value={editTarget.label} onChange={e => setEditTarget({ ...editTarget, label: e.target.value })} />
          {!editTarget.parent_id && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 16, padding: "12px 14px", background: "#F9FAFB", borderRadius: 10 }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#374151" }}>非表示にする</div>
                <div style={{ fontSize: 11, color: "#9CA3AF", marginTop: 2 }}>一覧から薄く表示されます</div>
              </div>
              <button
                type="button"
                onClick={() => setEditHidden(v => !v)}
                style={{
                  width: 50, height: 28, borderRadius: 14, border: "none", cursor: "pointer", flexShrink: 0,
                  background: editHidden ? "#1A3A5C" : "#D1D5DB", position: "relative", transition: "background 0.2s",
                }}
              >
                <span style={{
                  position: "absolute", top: 3, left: editHidden ? 25 : 3,
                  width: 22, height: 22, borderRadius: "50%", background: "#fff", transition: "left 0.2s",
                  boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
                }} />
              </button>
            </div>
          )}
        </Modal>
      )}
      {finModal === "editFile" && editFileTarget && (
        <Modal title="📄 ファイル名を編集" onClose={() => { setFinModal(null); setEditFileTarget(null); }} onSave={updateFinFile}>
          <Inp label="ファイル名 *" value={editFileTarget.name} onChange={e => setEditFileTarget({ ...editFileTarget, name: e.target.value })} />
        </Modal>
      )}
      {opening && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9999 }}>
          <div style={{ background: "#fff", borderRadius: 14, padding: "24px 32px", textAlign: "center" }}>
            <div style={{ fontSize: 32, marginBottom: 8 }}>⏳</div>
            <div style={{ fontWeight: 700, color: "#1F2937" }}>ファイルを開いています...</div>
          </div>
        </div>
      )}
      {uploading && !bulkProgress && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9999 }}>
          <div style={{ background: "#fff", borderRadius: 14, padding: "24px 32px", textAlign: "center" }}>
            <div style={{ fontSize: 32, marginBottom: 8 }}>⏳</div>
            <div style={{ fontWeight: 700, color: "#1F2937" }}>アップロード中...</div>
          </div>
        </div>
      )}
      {bulkProgress && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9999 }}>
          <div style={{ background: "#fff", borderRadius: 14, padding: "24px 32px", textAlign: "center", minWidth: 220 }}>
            <div style={{ fontSize: 32, marginBottom: 8 }}>⏳</div>
            <div style={{ fontWeight: 700, color: "#1F2937" }}>登録中...</div>
            <div style={{ fontSize: 14, color: "#6B7280", marginTop: 8 }}>{bulkProgress.current}/{bulkProgress.total}件</div>
          </div>
        </div>
      )}
      {ymSyncing && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.3)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9998, pointerEvents: "none" }}>
          <div style={{ background: "#fff", borderRadius: 14, padding: "16px 24px", textAlign: "center", fontSize: 13, color: "#6B7280" }}>フォルダを準備中...</div>
        </div>
      )}
    </>
  );

  // ── プレビュー画面 ──
  if (finPrev) return (
    <div style={{ fontFamily: "'Hiragino Sans',sans-serif", background: "#1A1A2E", minHeight: "100vh", display: "flex", flexDirection: "column", ...pp }}>
      {isPC && (cust.showSidebar !== false) && <PCSidebar cust={cust} tileConf={tileConf} pjs={pjs} cos={cos} pending={pending} page="finance" nav={nav} setModal={() => {}} setEc={() => {}} SB_W={SB_W} submittedQuotes={submittedQuotes} />}
      {isPC && (cust.showRightPanel !== false) && <PCRightPanel rpOpen={rpOpen} setRpOpen={setRpOpen} pjs={pjs} tks={tks} finFiles={finFiles} tmplFiles={tmplFiles} fishWeather={fishWeather} nav={nav} setAiInput={() => {}} RP_W={RP_W} wonQuotes={wonQuotes} submittedQuotes={submittedQuotes} />}
      <div style={{ background: "#1A3A5C", color: "#fff", padding: "14px 18px", display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
        <button onClick={() => { setFinPrev(null); setPendingDelete(false); }} style={{ background: "none", border: "none", color: "#fff", fontSize: 20, cursor: "pointer" }}>←</button>
        <div style={{ flex: 1, fontWeight: 700, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{finPrev.name}</div>
        {finPrev.url && <a href={finPrev.url} download={finPrev.name} target="_blank" rel="noopener noreferrer" style={{ background: "#E07B39", color: "#fff", borderRadius: 8, padding: "5px 12px", fontSize: 12, fontWeight: 700, textDecoration: "none", flexShrink: 0 }}>⬇ 保存</a>}
      </div>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        {finPrev.url ? (
          isImg(finPrev)
            ? <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}><img src={finPrev.url} style={{ maxWidth: "100%", maxHeight: "100%", borderRadius: 8, objectFit: "contain" }} alt={finPrev.name} /></div>
            : isPDF(finPrev)
              ? <iframe src={finPrev.url} style={{ flex: 1, width: "100%", border: "none", background: "#fff" }} title={finPrev.name} />
              : <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}><div style={{ color: "#fff", textAlign: "center", padding: 32 }}><div style={{ fontSize: 72, marginBottom: 16 }}>{fileIcon(finPrev)}</div><div style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>{finPrev.name}</div><a href={finPrev.url} download={finPrev.name} target="_blank" rel="noopener noreferrer" style={{ display: "inline-block", background: "#E07B39", color: "#fff", padding: "14px 32px", borderRadius: 12, fontWeight: 800, fontSize: 15, textDecoration: "none" }}>⬇ ダウンロード</a></div></div>
        ) : <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff" }}><div style={{ textAlign: "center" }}><div style={{ fontSize: 48, marginBottom: 12 }}>⏳</div><div>読み込み中...</div></div></div>}
      </div>
      <div style={{ flexShrink: 0, padding: "14px 16px 20px", background: "rgba(0,0,0,0.85)" }}>
        {!pendingDelete ? (
          <button onClick={() => setPendingDelete(true)} style={{ width: "100%", padding: "13px 0", background: "#374151", color: "#fff", border: "1.5px solid #6B7280", borderRadius: 10, fontWeight: 700, fontSize: 14, cursor: "pointer" }}>🗑 このファイルを削除</button>
        ) : (
          <div>
            <div style={{ color: "#fff", textAlign: "center", marginBottom: 12 }}>
              <div style={{ fontSize: 20, marginBottom: 6 }}>⚠️</div>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>{finPrev.name}</div>
              <div style={{ fontSize: 12, color: "#EF4444", fontWeight: 700 }}>元に戻せません。本当に削除しますか？</div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => setPendingDelete(false)} style={{ flex: 1, padding: "12px 0", background: "#4B5563", color: "#fff", border: "none", borderRadius: 10, fontWeight: 700, fontSize: 14, cursor: "pointer" }}>キャンセル</button>
              <button onClick={() => { deleteFinFile(finPrev.id); setPendingDelete(false); }} style={{ flex: 1, padding: "12px 0", background: "#DC2626", color: "#fff", border: "none", borderRadius: 10, fontWeight: 800, fontSize: 14, cursor: "pointer" }}>削除する</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  // ── 月フォルダ：ファイル一覧 ──
  if (finItem && isMonthFolder(finItem)) {
    const rootId = getRootItemId(finItem.id);
    const meta = folderMeta(finItem);
    const monthFiles = finFiles.filter(f => f.item_id === rootId && Number(f.year) === meta.year && Number(f.month) === meta.month);
    const breadcrumb = [...folderPath, { id: finItem.id, label: displayFolderLabel(finItem, meta), icon: displayFolderIcon(finItem, meta) }];

    return layoutShell(
      <>
        <div style={{ display: "flex", flexDirection: "column", minHeight: "100vh" }}>
          <div style={{ background: "#1A3A5C", color: "#fff", padding: "14px 18px", display: "flex", alignItems: "center", gap: 10, position: "sticky", top: 0, zIndex: 50, flexShrink: 0 }}>
            <button onClick={goBackFromFolder} style={{ background: "none", border: "none", color: "#fff", fontSize: 20, cursor: "pointer" }}>←</button>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: 15 }}>{displayFolderIcon(finItem, meta)} {displayFolderLabel(finItem, meta)}</div>
              {breadcrumbNav(breadcrumb)}
            </div>
            <label style={{ background: "#E07B39", color: "#fff", borderRadius: 8, padding: "6px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}>
              ＋ 追加
              <input type="file" accept="image/*,application/pdf,.xlsx,.docx,.xls,.doc" multiple onChange={async e => { for (const f of Array.from(e.target.files)) { await uploadFinFile(f, rootId, meta.year, meta.month); } e.target.value = ""; }} style={{ display: "none" }} />
            </label>
          </div>
          <div
            style={{ padding: isPC ? "14px 0" : 14, position: "relative", flex: 1 }}
            onDragEnter={isPC ? handleFolderListFileDragEnter : undefined}
            onDragOver={isPC ? handleFolderListFileDragOver : undefined}
            onDrop={isPC ? (e) => { void handleFolderListFileDrop(e, finItem.id, { rootId, year: meta.year, month: meta.month }); } : undefined}
          >
            {renderFileDropOverlay(finItem.id, { rootId, year: meta.year, month: meta.month })}
            {monthFiles.length === 0
              ? <div style={{ textAlign: "center", padding: 40, color: "#9CA3AF" }}><div style={{ fontSize: 48, marginBottom: 12 }}>📂</div><div style={{ fontSize: 14 }}>ファイルがありません</div></div>
              : monthFiles.map(renderFileRow)}
          </div>
        </div>
        {modals}
      </>
    );
  }

  // ── フォルダ内容画面（サブフォルダ・年フォルダ・直下ファイル）──
  if (finItem) {
    const siblings = childFolders(finItem.id);
    const directFiles = finFiles.filter(f => f.item_id === finItem.id && isDirectFile(f));
    const breadcrumb = [...folderPath, { id: finItem.id, label: displayFolderLabel(finItem, folderMeta(finItem)), icon: displayFolderIcon(finItem, folderMeta(finItem)) }];
    const headerMeta = folderMeta(finItem);

    return layoutShell(
      <>
        <div style={{ display: "flex", flexDirection: "column", minHeight: "100vh" }}>
          <div style={{ background: "#1A3A5C", color: "#fff", padding: "14px 18px", display: "flex", alignItems: "center", gap: 10, position: "sticky", top: 0, zIndex: 50, flexShrink: 0 }}>
            <button onClick={goBackFromFolder} style={{ background: "none", border: "none", color: "#fff", fontSize: 20, cursor: "pointer" }}>←</button>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: 15 }}>{displayFolderIcon(finItem, headerMeta)} {displayFolderLabel(finItem, headerMeta)}</div>
              {breadcrumbNav(breadcrumb)}
            </div>
            <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
              {isYearFolder(finItem) && (
                <button onClick={openAddMonth} style={{ background: "#E07B39", border: "none", color: "#fff", borderRadius: 8, padding: "5px 10px", fontSize: 12, cursor: "pointer", fontWeight: 800 }}>＋ 月を追加</button>
              )}
              {!isYearFolder(finItem) && (
                <button onClick={() => openAddFolder(finItem.id)} style={{ background: "#E07B39", border: "none", color: "#fff", borderRadius: 8, padding: "5px 10px", fontSize: 12, cursor: "pointer", fontWeight: 800 }}>＋ フォルダ</button>
              )}
              <label style={{ background: "#059669", color: "#fff", borderRadius: 8, padding: "5px 10px", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>
                ＋ ファイル
                <input type="file" accept="image/*,application/pdf,.xlsx,.docx,.xls,.doc" multiple onChange={async e => { for (const f of Array.from(e.target.files)) { await uploadDirectFile(f, finItem.id); } e.target.value = ""; }} style={{ display: "none" }} />
              </label>
            </div>
          </div>

          <div
            style={{ padding: isPC ? "14px 0" : 14, position: "relative", flex: 1 }}
            onDragEnter={isPC ? handleFolderListFileDragEnter : undefined}
            onDragOver={isPC ? handleFolderListFileDragOver : undefined}
            onDrop={isPC ? (e) => { void handleFolderListFileDrop(e, finItem.id); } : undefined}
          >
            {renderFileDropOverlay(finItem.id)}
            {siblings.length > 1 && (
              <div style={{ fontSize: 11, color: "#9CA3AF", textAlign: "center", marginBottom: 8 }}>
                ☰ を長押し（スマホ）またはドラッグ（PC）で並べ替え
              </div>
            )}

            {siblings.length > 0 && (
              <div style={{ background: "#fff", borderRadius: 14, overflow: "hidden", boxShadow: "0 2px 8px rgba(0,0,0,0.07)", marginBottom: 12 }}>
                {renderFolderRows(siblings, { onOpen: enterSubfolder })}
              </div>
            )}

            {directFiles.length > 0 && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#6B7280", marginBottom: 8, paddingLeft: 4 }}>📄 このフォルダのファイル</div>
                {directFiles.map(renderFileRow)}
              </div>
            )}

            {siblings.length === 0 && directFiles.length === 0 && !ymSyncing && (
              <div style={{ textAlign: "center", padding: 32, color: "#9CA3AF" }}>
                <div style={{ fontSize: 48, marginBottom: 12 }}>📂</div>
                <div style={{ fontSize: 14 }}>まだ何もありません</div>
                <div style={{ fontSize: 12, marginTop: 4 }}>上のボタンからフォルダ・ファイルを追加できます</div>
              </div>
            )}
          </div>
        </div>
        {modals}
      </>
    );
  }

  // ── トップ画面（ルートフォルダ一覧）──
  return layoutShell(
    <>
      {(cust.showLauncher !== false) && <FloatLauncher links={links} isPC={isPC} nav={nav} />}
      <div style={{ display: "flex", flexDirection: "column", minHeight: "100vh" }}>
        <div style={{ background: "#1A3A5C", color: "#fff", padding: "14px 18px", display: "flex", alignItems: "center", gap: 10, position: "sticky", top: 0, zIndex: 50, flexShrink: 0 }}>
          <button onClick={() => nav("home")} style={{ background: "rgba(255,255,255,0.15)", border: "none", color: "#fff", borderRadius: 8, padding: "4px 10px", fontSize: 13, cursor: "pointer", fontWeight: 700 }}>←</button>
          <div style={{ flex: 1, fontWeight: 800, fontSize: 16 }}>🗃 財務・書類管理</div>
          <button onClick={() => openAddFolder(null)} style={{ background: "#E07B39", border: "none", color: "#fff", borderRadius: 8, padding: "5px 12px", fontSize: 12, cursor: "pointer", fontWeight: 800 }}>＋ フォルダ</button>
        </div>

        {initializing && <div style={{ textAlign: "center", padding: 24, color: "#9CA3AF", fontSize: 13 }}>初期データを読み込み中...</div>}

        <div
          style={{ padding: isPC ? "14px 0" : 14, position: "relative", flex: 1 }}
          onDragEnter={isPC ? handleFolderListFileDragEnter : undefined}
          onDragOver={isPC ? handleFolderListFileDragOver : undefined}
          onDrop={isPC ? (e) => { void handleFolderListFileDrop(e, null); } : undefined}
        >
          {renderFileDropOverlay(null)}
          {rootFolders.length > 1 && (
            <div style={{ fontSize: 11, color: "#9CA3AF", textAlign: "center", marginBottom: 8 }}>
              ☰ を長押し（スマホ）またはドラッグ（PC）で並べ替え
            </div>
          )}
          <div style={{ background: "#fff", borderRadius: 14, overflow: "hidden", boxShadow: "0 2px 8px rgba(0,0,0,0.07)" }}>
            {renderFolderRows(rootFolders, {
              onOpen: (item) => { if (!isFolderHidden(item.id)) { setFinItem(item); setFolderPath([]); } },
            })}
            {rootFolders.length === 0 && !initializing && (
              <div style={{ textAlign: "center", padding: 40, color: "#9CA3AF" }}>
                <div style={{ fontSize: 48, marginBottom: 12 }}>📂</div>
                <div style={{ fontSize: 14 }}>フォルダがありません</div>
                <div style={{ fontSize: 12, marginTop: 4 }}>「＋ フォルダ」で追加できます</div>
              </div>
            )}
          </div>
        </div>
      </div>
      {modals}
    </>
  );
}
