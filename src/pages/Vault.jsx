import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { Hdr, Modal, Confirm } from "../components/UI";
import { PCSidebar, PCRightPanel, FloatLauncher } from "../components/Layout";
import { describeError } from "../lib/errorMessage";
import { dateJp } from "../lib/constants";
import { VAULT_BUCKET, VAULT_FILE_MAX_SIZE, VAULT_STARTER_FOLDERS, vaultExt, vaultIcon, vaultSize, openVaultFile, vaultIsImage, vaultThumbUrls } from "../lib/vault";
import { useBackClose } from "../lib/useBackClose";

const NAVY = "#1A3A5C";
const card = { background: "#fff", borderRadius: 14, padding: 14, marginBottom: 12, boxShadow: "0 1px 4px rgba(0,0,0,0.08)" };
const smallBtn = (bg, color = "#fff") => ({ background: bg, color, border: "none", borderRadius: 8, padding: "7px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer" });
// 文字は16px(iPhoneの自動ズームを防ぐ)
const fieldStyle = { width: "100%", padding: "8px 10px", borderRadius: 8, border: "1.5px solid #E5E7EB", fontSize: 16, background: "#FAFAFA", boxSizing: "border-box", outline: "none", color: "#1F2937", fontFamily: "inherit" };

const TABLES = { folder: "vault_folders", file: "vault_files" };

export default function Vault({ pjs, submittedQuotes, wonQuotes, cos, tks, links, cust, isPC, pp, nav, rpOpen, setRpOpen, finFiles, tmplFiles, fishWeather, tileConf, SB_W, RP_W }) {
  const [folders, setFolders] = useState([]);
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [setupNeeded, setSetupNeeded] = useState(false); // SQLがまだ流れていない(テーブルが無い)
  const [loadErr, setLoadErr] = useState("");
  const [curId, setCurId] = useState(null); // いま開いているフォルダ(nullなら一番上)
  const [showHidden, setShowHidden] = useState(false);
  const [modal, setModal] = useState(null); // { kind: "newFolder" | "renameFolder" | "renameFile", id?, name }
  const [conf, setConf] = useState(null);
  const [busy, setBusy] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [thumbs, setThumbs] = useState({}); // 画像のプレビュー用URL { 保存名: URL }
  const [thumbFailed, setThumbFailed] = useState({}); // プレビューを表示できなかった画像(絵文字に戻す)
  const fileInput = useRef(null);
  const pending = (tks || []).filter(t => !t.done);

  // 最初の読み込みだけ(画面を開くたびに作り直されるので、再読み込みは不要)
  useEffect(() => {
    (async () => {
      const [fRes, iRes] = await Promise.all([
        supabase.from("vault_folders").select("*").order("sort_order").order("created_at"),
        supabase.from("vault_files").select("*").order("created_at"),
      ]);
      const err = fRes.error || iRes.error;
      if (err) {
        if (/42P01|PGRST205|does not exist|schema cache|Could not find the table/i.test(`${err.code || ""} ${err.message || ""}`)) setSetupNeeded(true);
        else setLoadErr(describeError(err, "読み込み"));
        setLoading(false);
        return;
      }
      setFolders(fRes.data || []);
      setFiles(iRes.data || []);
      setLoading(false);
    })();
  }, []);

  const folderMap = useMemo(() => Object.fromEntries(folders.map(f => [f.id, f])), [folders]);
  // 一番上から、いま開いているフォルダまでの道すじ(パンくず)
  const trail = useMemo(() => {
    const list = [];
    let id = curId;
    while (id && folderMap[id] && list.length < 20) { list.unshift(folderMap[id]); id = folderMap[id].parent_id; }
    return list;
  }, [curId, folderMap]);
  useBackClose(() => setCurId(folderMap[curId]?.parent_id || null), !!curId); // Androidの戻るボタンで、ひとつ上のフォルダに戻る

  const vis = x => showHidden || !x.hidden_at;
  const subFolders = folders.filter(f => (f.parent_id || null) === curId && vis(f));
  const curFiles = files.filter(f => curId && f.folder_id === curId && vis(f));
  // いま開いているフォルダの画像だけ、プレビュー用のURLを作る(まだ作っていないものだけ)
  const imagePathsKey = curFiles.filter(f => vaultIsImage(f.original_name) && !thumbs[f.storage_path]).map(f => f.storage_path).join("|");
  useEffect(() => {
    if (!imagePathsKey) return;
    let alive = true;
    vaultThumbUrls(imagePathsKey.split("|")).then(map => { if (alive) setThumbs(prev => ({ ...prev, ...map })); });
    return () => { alive = false; };
  }, [imagePathsKey]);

  const hiddenCount = folders.filter(f => f.hidden_at).length + files.filter(f => f.hidden_at).length;
  const countIn = id => files.filter(f => f.folder_id === id && !f.hidden_at).length + folders.filter(f => f.parent_id === id && !f.hidden_at).length;

  // ===== フォルダ =====
  const createFolders = async (names, parentId) => {
    setBusy("folder");
    const rows = names.map((name, i) => ({ name, parent_id: parentId, sort_order: folders.length + i }));
    const { data, error } = await supabase.from("vault_folders").insert(rows).select();
    setBusy("");
    if (error) { alert(describeError(error, "フォルダの作成")); return false; }
    setFolders(prev => [...prev, ...(data || [])]);
    return true;
  };
  const saveModal = async () => {
    const name = (modal.name || "").trim();
    if (!name) { alert("名前を入力してください"); return; }
    if (modal.kind === "newFolder") {
      if (await createFolders([name], curId)) setModal(null);
      return;
    }
    const type = modal.kind === "renameFolder" ? "folder" : "file";
    const col = type === "folder" ? "name" : "original_name";
    setBusy("rename");
    const { error } = await supabase.from(TABLES[type]).update({ [col]: name }).eq("id", modal.id);
    setBusy("");
    if (error) { alert(describeError(error, "名前の変更")); return; }
    const apply = prev => prev.map(x => (x.id === modal.id ? { ...x, [col]: name } : x));
    if (type === "folder") setFolders(apply); else setFiles(apply);
    setModal(null);
  };

  // ===== ファイルの追加(まとめて何個でも) =====
  const uploadFiles = async list => {
    if (!curId || !list.length) return;
    setBusy("upload");
    const failed = [];
    for (const f of list) {
      try {
        if (f.size > VAULT_FILE_MAX_SIZE) throw new Error("50MBを超えています");
        const path = `${curId}/${crypto.randomUUID()}.${vaultExt(f.name) || "bin"}`;
        const contentType = f.type || "application/octet-stream";
        const { error: upErr } = await supabase.storage.from(VAULT_BUCKET).upload(path, f, { contentType, upsert: false });
        if (upErr) throw new Error(describeError(upErr, "ファイルのアップロード"));
        const { data, error } = await supabase.from("vault_files").insert([{ folder_id: curId, storage_path: path, original_name: f.name, size: f.size, content_type: contentType }]).select();
        if (error) throw new Error(describeError(error, "ファイルの記録"));
        if (data?.[0]) setFiles(prev => [...prev, data[0]]);
      } catch (e) { failed.push(`${f.name}: ${e.message}`); }
    }
    setBusy("");
    if (fileInput.current) fileInput.current.value = "";
    if (failed.length) alert(`追加できなかったファイルがあります。\n\n${failed.join("\n")}`);
  };
  const onDrop = e => {
    e.preventDefault();
    setDragOver(false);
    if (busy) return;
    uploadFiles(Array.from(e.dataTransfer?.files || []));
  };

  // ===== 非表示(消さずに隠す。あとで元に戻せる) =====
  const setHidden = async (type, id, hide) => {
    const hidden_at = hide ? new Date().toISOString() : null;
    const { error } = await supabase.from(TABLES[type]).update({ hidden_at }).eq("id", id);
    if (error) { alert(describeError(error, hide ? "非表示" : "元に戻す")); return; }
    const apply = prev => prev.map(x => (x.id === id ? { ...x, hidden_at } : x));
    if (type === "folder") setFolders(apply); else setFiles(apply);
  };
  const askHide = (type, id, name) => setConf({
    msg: `「${name}」を非表示にします。\n(消えません。画面の下の「非表示のものも見る」から、いつでも元に戻せます)`,
    onOk: () => { setConf(null); setHidden(type, id, true); },
  });

  const openModal = (kind, id = null, name = "") => setModal({ kind, id, name });
  const modalTitle = { newFolder: "フォルダを作る", renameFolder: "フォルダの名前を変える", renameFile: "ファイルの名前を変える" };

  const crumbBtn = (label, onClick, active) => (
    <button onClick={onClick} disabled={active} style={{ background: "none", border: "none", padding: "2px 4px", fontSize: 13, fontWeight: active ? 800 : 600, color: active ? NAVY : "#2563EB", cursor: active ? "default" : "pointer" }}>{label}</button>
  );

  const renderFolderRow = f => {
    const hidden = !!f.hidden_at;
    return (
      <div key={f.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 0", borderTop: "1px solid #F3F4F6", opacity: hidden ? 0.6 : 1 }}>
        <button onClick={() => setCurId(f.id)} style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10, background: "none", border: "none", padding: 0, textAlign: "left", cursor: "pointer" }}>
          <span style={{ fontSize: 24 }}>📁</span>
          <span style={{ minWidth: 0 }}>
            <span style={{ display: "block", fontWeight: 800, fontSize: 14, color: NAVY, wordBreak: "break-all" }}>{f.name}{hidden && <span style={{ fontSize: 11, color: "#6B7280", fontWeight: 600 }}> (非表示)</span>}</span>
            <span style={{ display: "block", fontSize: 11, color: "#9CA3AF" }}>{countIn(f.id)}個</span>
          </span>
        </button>
        <button onClick={() => openModal("renameFolder", f.id, f.name)} style={smallBtn("#F3F4F6", "#374151")}>名前</button>
        {hidden
          ? <button onClick={() => setHidden("folder", f.id, false)} style={smallBtn("#ECFDF5", "#047857")}>元に戻す</button>
          : <button onClick={() => askHide("folder", f.id, f.name)} style={smallBtn("#FFF7ED", "#9A3412")}>非表示</button>}
      </div>
    );
  };

  const renderFileRow = f => {
    const hidden = !!f.hidden_at;
    return (
      <div key={f.id} style={{ padding: "10px 0", borderTop: "1px solid #F3F4F6", opacity: hidden ? 0.6 : 1 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {thumbs[f.storage_path] && !thumbFailed[f.storage_path]
            ? (
              <img
                src={thumbs[f.storage_path]}
                alt={f.original_name}
                loading="lazy"
                onClick={() => openVaultFile(f.storage_path)}
                onError={() => setThumbFailed(prev => ({ ...prev, [f.storage_path]: true }))}
                style={{ width: 56, height: 56, objectFit: "contain", background: "#F3F4F6", border: "1px solid #E5E7EB", borderRadius: 8, flexShrink: 0, cursor: "pointer" }}
              />
            )
            : <span style={{ fontSize: 24, width: 56, textAlign: "center", flexShrink: 0 }}>{vaultIcon(f.original_name)}</span>}
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontWeight: 700, fontSize: 14, color: "#1F2937", wordBreak: "break-all" }}>{f.original_name}{hidden && <span style={{ fontSize: 11, color: "#6B7280", fontWeight: 600 }}> (非表示)</span>}</div>
            <div style={{ fontSize: 11, color: "#9CA3AF" }}>{[vaultSize(f.size), f.created_at ? `${dateJp(f.created_at)} 追加` : ""].filter(Boolean).join(" ・ ")}</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          <button onClick={() => openVaultFile(f.storage_path)} style={smallBtn("#EFF6FF", "#1D4ED8")}>開く</button>
          <button onClick={() => openVaultFile(f.storage_path, f.original_name)} style={smallBtn("#EFF6FF", "#1D4ED8")}>⬇ 保存</button>
          <button onClick={() => openModal("renameFile", f.id, f.original_name)} style={smallBtn("#F3F4F6", "#374151")}>名前</button>
          {hidden
            ? <button onClick={() => setHidden("file", f.id, false)} style={smallBtn("#ECFDF5", "#047857")}>元に戻す</button>
            : <button onClick={() => askHide("file", f.id, f.original_name)} style={smallBtn("#FFF7ED", "#9A3412")}>非表示</button>}
        </div>
      </div>
    );
  };

  return (
    <div style={{ fontFamily: "'Hiragino Sans','Yu Gothic',sans-serif", background: "#F0F4F8", minHeight: "100vh", ...pp }}>
      {isPC && (cust.showSidebar !== false) && <PCSidebar cust={cust} tileConf={tileConf} pjs={pjs} cos={cos} pending={pending} page="vault" nav={nav} setModal={() => {}} setEc={() => {}} SB_W={SB_W} submittedQuotes={submittedQuotes} />}
      {isPC && (cust.showRightPanel !== false) && <PCRightPanel rpOpen={rpOpen} setRpOpen={setRpOpen} pjs={pjs} tks={tks} finFiles={finFiles} tmplFiles={tmplFiles} fishWeather={fishWeather} nav={nav} setAiInput={() => {}} RP_W={RP_W} wonQuotes={wonQuotes} submittedQuotes={submittedQuotes} />}
      {(cust.showLauncher !== false) && <FloatLauncher links={links} isPC={isPC} nav={nav} />}

      <Hdr title="🔐 データ保管庫" back={() => nav("home")} />

      <div style={{ padding: isPC ? "14px 0" : 14, maxWidth: 860, margin: "0 auto" }}>
        {loadErr && <div style={{ ...card, background: "#FEF2F2", color: "#991B1B", fontSize: 13, whiteSpace: "pre-wrap" }}>{loadErr}</div>}

        {setupNeeded && (
          <div style={{ ...card, background: "#FFFBEB", border: "1px solid #FDE68A" }}>
            <div style={{ fontWeight: 800, color: "#92400E", marginBottom: 6 }}>🛠 データ保管庫は、いま準備中です</div>
            <div style={{ fontSize: 13, color: "#78350F", lineHeight: 1.7 }}>管理者がデータの入れ物を作ると、ここから使えるようになります。</div>
            <div style={{ fontSize: 11, color: "#A16207", marginTop: 6 }}>(管理者向け: supabase/migrations/20261204_data_vault.sql を実行し、保存場所 vault-files を作成)</div>
          </div>
        )}

        {loading && <div style={{ ...card, color: "#6B7280", fontSize: 13 }}>読み込み中…</div>}

        {!loading && !setupNeeded && !loadErr && (
          <>
            <div style={{ ...card, padding: "10px 12px", display: "flex", alignItems: "center", flexWrap: "wrap", gap: 2 }}>
              {crumbBtn("🔐 保管庫", () => setCurId(null), !curId)}
              {trail.map((t, i) => (
                <span key={t.id} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                  <span style={{ color: "#9CA3AF" }}>›</span>
                  {crumbBtn(t.name, () => setCurId(t.id), i === trail.length - 1)}
                </span>
              ))}
            </div>

            <div style={card}>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                <button onClick={() => openModal("newFolder")} disabled={!!busy} style={smallBtn("#1A3A5C")}>📁 フォルダを作る</button>
                {curId && (
                  <>
                    <button onClick={() => fileInput.current?.click()} disabled={!!busy} style={smallBtn("#E07B39")}>{busy === "upload" ? "追加中…" : "＋ ファイルを追加"}</button>
                    <input ref={fileInput} type="file" multiple onChange={e => uploadFiles(Array.from(e.target.files || []))} style={{ display: "none" }} />
                  </>
                )}
              </div>

              {subFolders.map(renderFolderRow)}

              {curId && (
                <div
                  onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={onDrop}
                  style={{ marginTop: 8, borderRadius: 10, border: `2px dashed ${dragOver ? "#E07B39" : "transparent"}`, background: dragOver ? "#FFF7ED" : "transparent" }}
                >
                  {curFiles.map(renderFileRow)}
                  {curFiles.length === 0 && subFolders.length === 0 && (
                    <div style={{ fontSize: 13, color: "#9CA3AF", padding: "18px 0", textAlign: "center", lineHeight: 1.7 }}>
                      まだ何も入っていません。<br />「＋ ファイルを追加」を押すか、PCならここにファイルをドラッグしてください。
                    </div>
                  )}
                </div>
              )}

              {!curId && subFolders.length === 0 && (
                <div style={{ padding: "18px 0", textAlign: "center" }}>
                  <div style={{ fontSize: 13, color: "#6B7280", lineHeight: 1.7, marginBottom: 12 }}>まだフォルダがありません。<br />まずは、おすすめのフォルダを作ってみましょう。</div>
                  <button onClick={() => createFolders(VAULT_STARTER_FOLDERS, null)} disabled={!!busy} style={smallBtn("#E07B39")}>おすすめのフォルダを作る({VAULT_STARTER_FOLDERS.join("・")})</button>
                </div>
              )}
              {!curId && subFolders.length > 0 && (
                <div style={{ fontSize: 11, color: "#9CA3AF", marginTop: 8 }}>フォルダを開くと、ファイルを追加できます。</div>
              )}
            </div>

            {hiddenCount > 0 && (
              <div style={{ textAlign: "center", padding: "6px 0 80px" }}>
                <button onClick={() => setShowHidden(v => !v)} style={smallBtn("#E5E7EB", "#374151")}>{showHidden ? "非表示のものを隠す" : `非表示のものも見る(${hiddenCount})`}</button>
              </div>
            )}
          </>
        )}
      </div>

      {modal && (
        <Modal title={modalTitle[modal.kind]} onClose={() => setModal(null)} onSave={busy ? undefined : saveModal}>
          <input
            autoFocus
            value={modal.name}
            placeholder={modal.kind === "newFolder" ? "例: 保険証券" : ""}
            onChange={e => setModal(prev => ({ ...prev, name: e.target.value }))}
            onKeyDown={e => { if (e.key === "Enter" && !busy) saveModal(); }}
            style={{ ...fieldStyle, marginBottom: 10 }}
          />
          {modal.kind === "newFolder" && <div style={{ fontSize: 11, color: "#6B7280", marginBottom: 6 }}>{curId ? `「${folderMap[curId]?.name || ""}」の中に作ります。` : "一番上に作ります。"}</div>}
        </Modal>
      )}

      {conf && <Confirm msg={conf.msg} onCancel={() => setConf(null)} onOk={conf.onOk} okLabel="非表示にする" okColor="#E07B39" />}
    </div>
  );
}
