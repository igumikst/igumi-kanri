import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { Hdr, Modal, Confirm } from "../components/UI";
import { PCSidebar, PCRightPanel, FloatLauncher } from "../components/Layout";
import { describeError } from "../lib/errorMessage";
import {
  INSURANCE_BUCKET, INSURANCE_FILE_MAX_SIZE, INSURANCE_FILE_TYPES, INSURANCE_MANUAL_KEY,
  VEHICLE_POLICY_SUGGESTIONS, CONSTRUCTION_POLICY_SUGGESTIONS, DEFAULT_INSURANCE_MANUAL,
  expiryInfo, fullDay, telHref, splitTelText, resizeImage, extOfType, fileExt, signedUrlMap, openInsuranceFile, manualGroupOf, agentLogoOf,
} from "../lib/insurance";

const NAVY = "#1A3A5C";
const card = { background: "#fff", borderRadius: 14, padding: 14, marginBottom: 12, boxShadow: "0 1px 4px rgba(0,0,0,0.08)" };
const smallBtn = (bg, color = "#fff") => ({ background: bg, color, border: "none", borderRadius: 8, padding: "7px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer" });
const areaStyle = { width: "100%", padding: "8px 10px", borderRadius: 8, border: "1.5px solid #E5E7EB", fontSize: 16, background: "#FAFAFA", boxSizing: "border-box", outline: "none", color: "#1F2937", fontFamily: "inherit", resize: "vertical" };
const labelStyle = { fontSize: 11, color: "#6B7280", marginBottom: 3 };
// 1行の入力欄。文字は16px(iPhoneの自動ズームを防ぐ)、幅は枠からはみ出さない
const fieldStyle = { ...areaStyle, minWidth: 0, maxWidth: "100%", resize: "none" };
function Field({ label, ...p }) {
  return (
    <div style={{ marginBottom: 10, minWidth: 0 }}>
      {label && <div style={labelStyle}>{label}</div>}
      <input {...p} style={fieldStyle} />
    </div>
  );
}
// 書いた長さに合わせて、高さが伸びるメモ欄(中でスクロールしないで、全部見える)
function AutoTextarea({ value, minRows = 2, ...p }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  return <textarea ref={ref} rows={minRows} value={value} {...p} style={{ ...areaStyle, overflow: "hidden", resize: "none" }} />;
}
// 編集画面の中身が、横にはみ出したり、横にドラッグで動いたりしないようにする枠
function Guard({ children }) {
  return <div style={{ maxWidth: "100%", overflowX: "hidden", touchAction: "pan-y" }}>{children}</div>;
}

// 代理店のロゴ(登録した代理店の名前に合うロゴがあるときだけ出す。なければ何も出さない)
function AgentLogo({ name, style }) {
  const logo = agentLogoOf(name);
  if (!logo) return null;
  return <img src={logo.src} alt={logo.alt} width={640} height={200} style={{ display: "block", width: "100%", maxWidth: 360, height: "auto", borderRadius: 10, ...style }} />;
}

// 満期が近い・過ぎている保険に付ける札(遠い間は何も出さない)
function ExpiryBadge({ expiresOn }) {
  const info = expiryInfo(expiresOn);
  if (!info || info.level === "ok") return null;
  return <span style={{ background: info.bg, color: info.color, border: `1px solid ${info.border}`, borderRadius: 6, padding: "2px 8px", fontSize: 11, fontWeight: 800, whiteSpace: "nowrap" }}>{info.label}</span>;
}

// 電話ボタン(スマホでタップすると、そのまま電話がかかる)
function TelButton({ label, phone, color = "#DC2626" }) {
  const href = telHref(phone);
  if (!href) return <span style={{ fontSize: 12, color: "#9CA3AF" }}>{label}: 未登録</span>;
  return <a href={href} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: color, color: "#fff", borderRadius: 8, padding: "7px 12px", fontSize: 13, fontWeight: 800, textDecoration: "none" }}>📞 {label} {phone}</a>;
}

// 文章の中の電話番号を、タップで電話できるようにして表示する
function TelText({ text, style }) {
  return (
    <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", ...style }}>
      {splitTelText(text).map((p, i) => p.tel
        ? <a key={i} href={p.tel} style={{ color: "#2563EB", fontWeight: 700 }}>{p.text}</a>
        : <span key={i}>{p.text}</span>)}
    </div>
  );
}

// 保険1件のカード(車の画面・工事保険の画面の両方で使う)
function PolicyCard({ policy: p, files, busy, onEdit, onHide, onUnhide, onUpload, onHideFile, onUnhideFile }) {
  const [copied, setCopied] = useState(false);
  const onOpen = f => openInsuranceFile(f.storage_path);
  const hidden = !!p.hidden_at;
  const copyNo = async () => {
    try { await navigator.clipboard.writeText(p.policy_no); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* コピーできない環境では何もしない */ }
  };
  return (
    <div style={{ border: "1px solid #E5E7EB", borderRadius: 12, padding: 12, marginTop: 10, background: hidden ? "#F9FAFB" : "#fff", opacity: hidden ? 0.6 : 1 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
        <div style={{ fontWeight: 800, fontSize: 14, color: NAVY }}>🛡️ {p.title}</div>
        <ExpiryBadge expiresOn={p.expires_on} />
        {hidden && <span style={{ fontSize: 11, color: "#6B7280" }}>(非表示)</span>}
      </div>
      <div style={{ fontSize: 13, color: "#374151", lineHeight: 1.8 }}>
        {p.company && <div>🏢 {p.company}</div>}
        {p.policy_no && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span>証券番号: <b style={{ letterSpacing: 0.5 }}>{p.policy_no}</b></span>
            <button onClick={copyNo} style={{ ...smallBtn("#F3F4F6", "#374151"), padding: "2px 8px", fontSize: 11 }}>{copied ? "コピーした✅" : "コピー"}</button>
          </div>
        )}
        {(p.starts_on || p.expires_on) && (
          <div>保険期間: {p.starts_on ? fullDay(p.starts_on) : "—"} 〜 <b>{p.expires_on ? fullDay(p.expires_on) : "—"}</b>{p.expires_on ? "(満期)" : ""}</div>
        )}
      </div>
      <AgentLogo name={p.agent_name} style={{ marginTop: 8 }} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "8px 0" }}>
        <TelButton label="事故受付" phone={p.accident_phone} />
        {(p.agent_name || p.agent_phone) && (
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {p.agent_name && <span style={{ fontSize: 12, color: "#6B7280" }}>代理店・担当: {p.agent_name}</span>}
            {p.agent_phone && <TelButton label="" phone={p.agent_phone} color="#475569" />}
          </div>
        )}
      </div>
      {p.coverage_note && (
        <div style={{ background: "#F8FAFC", borderRadius: 8, padding: "8px 10px", fontSize: 12, color: "#374151", marginBottom: 6 }}>
          <div style={{ fontSize: 10, color: "#6B7280", marginBottom: 2 }}>補償内容のメモ</div>
          <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{p.coverage_note}</div>
        </div>
      )}
      {p.note && <div style={{ fontSize: 12, color: "#6B7280", whiteSpace: "pre-wrap", wordBreak: "break-word", marginBottom: 6 }}>📝 {p.note}</div>}

      <div style={{ borderTop: "1px dashed #E5E7EB", paddingTop: 8, marginTop: 4 }}>
        <div style={{ fontSize: 11, color: "#6B7280", marginBottom: 6 }}>📎 証券の控え(PDF・写真)</div>
        {files.length === 0 && <div style={{ fontSize: 12, color: "#9CA3AF", marginBottom: 6 }}>まだ置いてありません</div>}
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 8 }}>
          {files.map(f => (
            <div key={f.id} style={{ display: "flex", alignItems: "center", gap: 6, opacity: f.hidden_at ? 0.5 : 1 }}>
              <button onClick={() => onOpen(f)} title={f.original_name} style={{ flex: 1, minWidth: 0, textAlign: "left", background: "#EFF6FF", border: "1px solid #BFDBFE", color: "#1D4ED8", borderRadius: 8, padding: "7px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {/\.pdf$/i.test(f.original_name) ? "📄" : "🖼️"} {f.original_name}{f.hidden_at ? "(非表示)" : ""}
              </button>
              {f.hidden_at
                ? <button onClick={() => onUnhideFile(f)} style={{ ...smallBtn("#F0FDF4", "#166534"), padding: "6px 8px" }}>戻す</button>
                : <button onClick={() => onHideFile(f)} title="非表示にする" style={{ background: "none", border: "none", fontSize: 15, cursor: "pointer", color: "#9CA3AF" }}>🙈</button>}
            </div>
          ))}
        </div>
        {!hidden && (
          <label style={{ ...smallBtn("#0E7490"), display: "inline-block", opacity: busy ? 0.5 : 1 }}>
            {busy === `file-${p.id}` ? "アップロード中..." : "＋ 証券の控えを追加"}
            <input type="file" multiple accept="application/pdf,image/*" disabled={!!busy} style={{ display: "none" }}
              onChange={e => { const list = [...e.target.files]; e.target.value = ""; if (list.length) onUpload(p, list); }} />
          </label>
        )}
      </div>

      <div style={{ display: "flex", gap: 8, marginTop: 10, justifyContent: "flex-end" }}>
        {!hidden && <button onClick={() => onEdit(p)} style={smallBtn("#F3F4F6", "#374151")}>✏️ 編集</button>}
        {hidden
          ? <button onClick={() => onUnhide(p)} style={smallBtn("#F0FDF4", "#166534")}>元に戻す</button>
          : <button onClick={() => onHide(p)} style={smallBtn("#FFF7ED", "#9A3412")}>🙈 非表示</button>}
      </div>
    </div>
  );

}

export default function Insurance({ pjs, submittedQuotes, wonQuotes, cos, tks, links, cust, isPC, pp, nav, rpOpen, setRpOpen, finFiles, tmplFiles, fishWeather, tileConf, SB_W, RP_W }) {
  const [tab, setTab] = useState("emergency"); // emergency | vehicles | construction
  const [emTab, setEmTab] = useState("car"); // 事故のとき: car(車の事故) | work(工事の事故) | policy(保険・証券確認)
  const [vehicles, setVehicles] = useState([]);
  const [policies, setPolicies] = useState([]);
  const [files, setFiles] = useState([]);
  const [manual, setManual] = useState(DEFAULT_INSURANCE_MANUAL);
  const [photoUrls, setPhotoUrls] = useState({});
  const [loading, setLoading] = useState(true);
  const [setupNeeded, setSetupNeeded] = useState(false); // SQLがまだ流れていない(テーブルが無い)
  const [loadErr, setLoadErr] = useState("");
  const [showHidden, setShowHidden] = useState(false);
  const [vModal, setVModal] = useState(null);
  const [vSel, setVSel] = useState(null); // 車両タブで開いている車のid(なければ、タイルだけ出す)
  const [pModal, setPModal] = useState(null);
  const [mModal, setMModal] = useState(null);
  const [conf, setConf] = useState(null);
  const [busy, setBusy] = useState("");
  const pending = (tks || []).filter(t => !t.done);

  // 最初の読み込みだけ(loading は最初から true)。画面を開くたびに作り直されるので、再読み込みは不要
  useEffect(() => {
    (async () => {
      const [vRes, pRes, fRes, mRes] = await Promise.all([
        supabase.from("vehicles").select("*").order("sort_order").order("created_at"),
        supabase.from("insurance_policies").select("*").order("sort_order").order("created_at"),
        supabase.from("insurance_files").select("*").order("created_at"),
        supabase.from("home_settings").select("value").eq("id", INSURANCE_MANUAL_KEY).maybeSingle(),
      ]);
      const mv = mRes?.data?.value;
      if (mv && Array.isArray(mv.sections)) setManual({ contacts: mv.contacts || "", sections: mv.sections });
      const err = vRes.error || pRes.error || fRes.error;
      if (err) {
        // テーブルがまだ無い(SQL未実行)ときは、手順マニュアルだけ使える状態にして、準備中の案内を出す
        if (/42P01|PGRST205|does not exist|schema cache|Could not find the table/i.test(`${err.code || ""} ${err.message || ""}`)) setSetupNeeded(true);
        else setLoadErr(describeError(err, "読み込み"));
        setLoading(false);
        return;
      }
      setVehicles(vRes.data || []);
      setPolicies(pRes.data || []);
      setFiles(fRes.data || []);
      setPhotoUrls(await signedUrlMap((vRes.data || []).map(v => v.photo_path)));
      setLoading(false);
    })();
  }, []);

  const vehicleMap = useMemo(() => Object.fromEntries(vehicles.map(v => [v.id, v])), [vehicles]);
  const visibleVehicles = vehicles.filter(v => showHidden || !v.hidden_at);
  const policiesOf = vid => policies.filter(p => p.vehicle_id === vid && (showHidden || !p.hidden_at));
  const filesOf = pid => files.filter(f => f.policy_id === pid && (showHidden || !f.hidden_at));
  const constructionPolicies = policies.filter(p => p.kind === "construction" && (showHidden || !p.hidden_at));
  // 事故のときの連絡先: 表示中の保険だけ(隠した車の保険は出さない)
  const contactPolicies = policies.filter(p => !p.hidden_at && (p.kind === "construction" || (vehicleMap[p.vehicle_id] && !vehicleMap[p.vehicle_id].hidden_at)));
  const hiddenCount = vehicles.filter(v => v.hidden_at).length + policies.filter(p => p.hidden_at).length + files.filter(f => f.hidden_at).length;
  const worstExpiry = vid => policiesOf(vid).filter(p => !p.hidden_at).map(p => expiryInfo(p.expires_on)).filter(Boolean).sort((a, b) => b.rank - a.rank)[0] || null;

  // ===== 車 =====
  const openVehicleModal = v => setVModal(v
    ? { id: v.id, name: v.name || "", plate: v.plate || "", user_note: v.user_note || "", photo_path: v.photo_path || null, file: null, preview: photoUrls[v.photo_path] || "" }
    : { id: null, name: "", plate: "", user_note: "", photo_path: null, file: null, preview: "", policyFiles: [] });

  // 「車を追加」の画面で、保険証券の控え(PDF・写真)を選ぶ。使えない種類・大きすぎるものは、ここで断る
  const pickPolicyFiles = list => {
    const ok = [];
    const bad = [];
    for (const f of list) {
      const ext = fileExt(f.name) || extOfType(f.type);
      if (!INSURANCE_FILE_TYPES[ext]) bad.push(`${f.name}: PDFか写真(jpg・png・heic)を選んでください`);
      else if (f.size > INSURANCE_FILE_MAX_SIZE) bad.push(`${f.name}: 30MBを超えています`);
      else ok.push(f);
    }
    if (ok.length) setVModal(prev => ({ ...prev, policyFiles: [...(prev.policyFiles || []), ...ok] }));
    if (bad.length) alert(`追加できなかったファイルがあります。\n\n${bad.join("\n")}`);
  };
  // 選んだファイルを、保存する前に、そのまま開いて確かめる
  const previewLocalFile = f => {
    const url = URL.createObjectURL(f);
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
  };

  const saveVehicle = async () => {
    const m = vModal;
    if (!m.name.trim()) { alert("車の名前を入れてください(例: ハイエース 1号車)"); return; }
    setBusy("vehicle");
    try {
      const id = m.id || crypto.randomUUID();
      let photoPath = m.photo_path || null;
      if (m.file) {
        const blob = await resizeImage(m.file);
        const path = `vehicles/${id}/${crypto.randomUUID()}.${extOfType(blob.type)}`;
        const { error: upErr } = await supabase.storage.from(INSURANCE_BUCKET).upload(path, blob, { contentType: blob.type || "image/jpeg", upsert: false });
        if (upErr) throw new Error(describeError(upErr, "写真のアップロード"));
        photoPath = path;
      }
      const row = { name: m.name.trim(), plate: m.plate.trim() || null, user_note: m.user_note.trim() || null, photo_path: photoPath, updated_at: new Date().toISOString() };
      const q = m.id
        ? supabase.from("vehicles").update(row).eq("id", id).select()
        : supabase.from("vehicles").insert([{ id, ...row, sort_order: vehicles.length }]).select();
      const { data, error } = await q;
      if (error) throw new Error(describeError(error, "車の保存"));
      const saved = data?.[0] || { id, ...row };
      setVehicles(prev => (m.id ? prev.map(v => (v.id === id ? { ...v, ...saved } : v)) : [...prev, saved]));
      if (photoPath) { const map = await signedUrlMap([photoPath]); setPhotoUrls(prev => ({ ...prev, ...map })); }
      if (!m.id) setVSel(id); // 新しく足した車は、そのまま開いて見せる
      // 新しい車に証券の控えを一緒に入れたとき: 保険の入れ物を作って、そこに控えを付ける(中身はあとから入力できる)。
      // 車はもう保存できているので、ここで失敗しても、画面は閉じて、車のカードから入れ直してもらう
      const policyFiles = !m.id ? (m.policyFiles || []) : [];
      if (policyFiles.length) {
        try {
          const policy = await addPlaceholderPolicy(id);
          await uploadPolicyFiles(policy, policyFiles, { keepBusy: true });
        } catch (e) {
          alert(`車は保存できました。\nでも、証券の控えの追加でうまくいかなかったところがあります。\n\n${e.message}\n\n車をタップして、保険のカードから追加し直してください。`);
        }
      }
      setVModal(null);
    } catch (e) { alert(e.message); }
    setBusy("");
  };

  // ===== 保険 =====
  const blankPolicy = (kind, vehicleId) => ({ id: null, kind, vehicle_id: vehicleId || null, title: "", company: "", policy_no: "", accident_phone: "", agent_name: "", agent_phone: "", starts_on: "", expires_on: "", coverage_note: "", note: "" });
  // 証券の控えは、かならず「保険」にひもづく。車を追加するときに控えだけ先に入れた場合は、
  // 名前だけの保険(中身は、あとから「✏️ 編集」で入れる)を作って、そこに付ける
  const addPlaceholderPolicy = async vehicleId => {
    const row = { id: crypto.randomUUID(), kind: "vehicle", vehicle_id: vehicleId, title: "保険証券(内容はこれから入力)", sort_order: policies.length, updated_at: new Date().toISOString() };
    const { data, error } = await supabase.from("insurance_policies").insert([row]).select();
    if (error) throw new Error(describeError(error, "保険の保存"));
    const saved = data?.[0] || row;
    setPolicies(prev => [...prev, saved]);
    return saved;
  };
  const openPolicyModal = p => setPModal(p
    ? { id: p.id, kind: p.kind, vehicle_id: p.vehicle_id, title: p.title || "", company: p.company || "", policy_no: p.policy_no || "", accident_phone: p.accident_phone || "", agent_name: p.agent_name || "", agent_phone: p.agent_phone || "", starts_on: p.starts_on || "", expires_on: p.expires_on || "", coverage_note: p.coverage_note || "", note: p.note || "" }
    : null);

  const savePolicy = async () => {
    const m = pModal;
    if (!m.title.trim()) { alert("保険の名前を入れてください(例: 任意保険)"); return; }
    setBusy("policy");
    try {
      const row = {
        kind: m.kind, vehicle_id: m.kind === "vehicle" ? m.vehicle_id : null,
        title: m.title.trim(), company: m.company.trim() || null, policy_no: m.policy_no.trim() || null,
        accident_phone: m.accident_phone.trim() || null, agent_name: m.agent_name.trim() || null, agent_phone: m.agent_phone.trim() || null,
        starts_on: m.starts_on || null, expires_on: m.expires_on || null,
        coverage_note: m.coverage_note.trim() || null, note: m.note.trim() || null, updated_at: new Date().toISOString(),
      };
      const q = m.id
        ? supabase.from("insurance_policies").update(row).eq("id", m.id).select()
        : supabase.from("insurance_policies").insert([{ ...row, sort_order: policies.length }]).select();
      const { data, error } = await q;
      if (error) throw new Error(describeError(error, "保険の保存"));
      const saved = data?.[0];
      if (saved) setPolicies(prev => (m.id ? prev.map(p => (p.id === saved.id ? saved : p)) : [...prev, saved]));
      setPModal(null);
    } catch (e) { alert(e.message); }
    setBusy("");
  };

  // 証券の控え(PDF・写真)を追加。まとめて何枚でも選べる
  // keepBusy: 「車を追加」の保存の途中から呼ぶとき、保存中の表示を切らないための印
  const uploadPolicyFiles = async (policy, list, { keepBusy = false } = {}) => {
    if (!keepBusy) setBusy(`file-${policy.id}`);
    const failed = [];
    for (const f of list) {
      try {
        const ext = fileExt(f.name) || extOfType(f.type);
        if (!INSURANCE_FILE_TYPES[ext]) throw new Error("PDFか写真(jpg・png・heic)を選んでください");
        if (f.size > INSURANCE_FILE_MAX_SIZE) throw new Error("30MBを超えています");
        const path = `policies/${policy.id}/${crypto.randomUUID()}.${ext}`;
        const { error: upErr } = await supabase.storage.from(INSURANCE_BUCKET).upload(path, f, { contentType: INSURANCE_FILE_TYPES[ext], upsert: false });
        if (upErr) throw new Error(describeError(upErr, "ファイルのアップロード"));
        const { data, error } = await supabase.from("insurance_files").insert([{ policy_id: policy.id, storage_path: path, original_name: f.name, size: f.size, content_type: f.type || INSURANCE_FILE_TYPES[ext] }]).select();
        if (error) throw new Error(describeError(error, "ファイルの記録"));
        if (data?.[0]) setFiles(prev => [...prev, data[0]]);
      } catch (e) { failed.push(`${f.name}: ${e.message}`); }
    }
    if (!keepBusy) setBusy("");
    if (failed.length) alert(`追加できなかったファイルがあります。\n\n${failed.join("\n")}`);
  };

  // ===== 非表示(消さずに隠す。あとで元に戻せる) =====
  const TABLES = { vehicle: "vehicles", policy: "insurance_policies", file: "insurance_files" };
  const setHidden = async (type, id, hide) => {
    const hidden_at = hide ? new Date().toISOString() : null;
    const { error } = await supabase.from(TABLES[type]).update({ hidden_at }).eq("id", id);
    if (error) { alert(describeError(error, hide ? "非表示" : "元に戻す")); return; }
    const apply = prev => prev.map(x => (x.id === id ? { ...x, hidden_at } : x));
    if (type === "vehicle") setVehicles(apply);
    if (type === "policy") setPolicies(apply);
    if (type === "file") setFiles(apply);
  };
  const askHide = (type, id, name) => setConf({
    msg: `「${name}」を非表示にします。\n消えるのではなく、隠れるだけです。\n画面の下の「非表示のものを見る」から元に戻せます。`,
    onOk: async () => { setConf(null); await setHidden(type, id, true); },
  });

  // ===== 事故のときの手順 =====
  const openManualModal = () => setMModal({
    sections: manual.sections.map(s => ({ id: s.id, group: manualGroupOf(s), icon: s.icon || "📌", title: s.title || "", stepsText: (s.steps || []).join("\n") })),
  });
  const saveManual = async () => {
    const next = {
      contacts: manual.contacts || "", // 画面には出さなくなったが、前に保存した内容は消さずに残す
      sections: mModal.sections
        .map(s => ({ id: s.id, group: s.group || "both", icon: s.icon || "📌", title: s.title.trim(), steps: s.stepsText.split("\n").map(x => x.trim()).filter(Boolean) }))
        .filter(s => s.title || s.steps.length),
    };
    setBusy("manual");
    const { error } = await supabase.from("home_settings").upsert({ id: INSURANCE_MANUAL_KEY, value: next, updated_at: new Date().toISOString() });
    setBusy("");
    if (error) { alert(describeError(error, "手順の保存")); return; }
    setManual(next);
    setMModal(null);
  };

  const tabBtn = (id, label) => (
    <button key={id} onClick={() => setTab(id)} style={{ padding: "8px 14px", borderRadius: 8, border: "none", background: tab === id ? NAVY : "#E2E8F0", color: tab === id ? "#fff" : "#475569", fontWeight: 700, cursor: "pointer", fontSize: 13 }}>{label}</button>
  );

  const setupNotice = (
    <div style={{ ...card, background: "#FFFBEB", border: "1px solid #FDE68A" }}>
      <div style={{ fontWeight: 800, color: "#92400E", marginBottom: 6 }}>🛠 車と保険の登録は、いま準備中です</div>
      <div style={{ fontSize: 13, color: "#78350F", lineHeight: 1.7 }}>管理者がデータの入れ物を作ると、ここから登録できるようになります。それまでは「事故のとき」の手順だけ見られます。</div>
      <div style={{ fontSize: 11, color: "#A16207", marginTop: 6 }}>(管理者向け: supabase/migrations/20261130_insurance_vehicles.sql を実行し、保存場所 insurance-files を作成)</div>
    </div>
  );

  const renderEmergency = () => {
    const isPolicy = emTab === "policy";
    const isCar = emTab === "car";
    const sections = manual.sections.filter(sec => ["both", isCar ? "car" : "work"].includes(manualGroupOf(sec)));
    const kindRows = kind => contactPolicies.filter(p => p.kind === kind);
    // 保険1件の見出し(車の保険は「車の名前(ナンバー) ／ 保険の名前」、工事保険は保険の名前)
    const policyTitle = p => {
      const v = vehicleMap[p.vehicle_id];
      return v ? `🚗 ${v.name}${v.plate ? `(${v.plate})` : ""} ／ ${p.title}` : `🏗️ ${p.title}`;
    };
    const callButtons = p => (
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <TelButton label="事故受付" phone={p.accident_phone} />
        {p.agent_phone && <TelButton label={p.agent_name ? `代理店 ${p.agent_name}` : "代理店"} phone={p.agent_phone} color="#475569" />}
        {!p.accident_phone && <button onClick={() => openPolicyModal(p)} style={{ ...smallBtn("#F3F4F6", "#2563EB"), padding: "4px 10px" }}>登録する →</button>}
      </div>
    );
    // 事故の画面用: 保険会社の名前と電話ボタンだけ。同じ保険会社・代理店の電話は、車ごとに並べず「事故受付」と「代理店」の1組にまとめる。
    // 保険会社の名前は、1組だけでも必ず出す(どこの保険の電話か、すぐ分かるように)。代理店にロゴがあれば、それも出す
    const quickList = rows => {
      const groups = [];
      for (const p of rows) {
        if (!p.accident_phone && !p.agent_phone) continue;
        const key = [p.company || "", p.accident_phone || "", p.agent_name || "", p.agent_phone || ""].join("|");
        if (!groups.some(g => g.key === key)) groups.push({ key, p });
      }
      if (groups.length === 0) {
        return (
          <div style={{ fontSize: 13, color: "#9CA3AF", marginTop: 6, lineHeight: 1.7 }}>
            事故受付の電話番号が、まだ登録されていません。{" "}
            <button onClick={() => openPolicyModal(rows[0])} style={{ ...smallBtn("#F3F4F6", "#2563EB"), padding: "4px 10px" }}>登録する →</button>
          </div>
        );
      }
      return groups.map(({ key, p }) => (
        <div key={key} style={{ marginTop: 10 }}>
          {(p.company || groups.length > 1) && <div style={{ fontSize: 15, fontWeight: 800, color: NAVY, marginBottom: 6, lineHeight: 1.4 }}>🏢 {p.company || p.title}</div>}
          <AgentLogo name={p.agent_name} style={{ marginBottom: 8 }} />
          {callButtons(p)}
        </div>
      ));
    };
    // 「保険・証券確認」用: 証券番号・満期・証券の控えまで、全部出す形
    const fullRow = p => {
      const pf = files.filter(f => f.policy_id === p.id && !f.hidden_at);
      return (
        <div key={p.id} style={{ border: "1px solid #E5E7EB", borderRadius: 10, padding: 10, marginTop: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
            <div style={{ fontWeight: 800, fontSize: 14, color: NAVY }}>{policyTitle(p)}</div>
            <ExpiryBadge expiresOn={p.expires_on} />
          </div>
          <div style={{ fontSize: 13, color: "#374151", lineHeight: 1.8, marginBottom: 6 }}>
            {p.company && <div>🏢 {p.company}</div>}
            {p.policy_no && <div>証券番号: <b style={{ fontSize: 15, letterSpacing: 0.5 }}>{p.policy_no}</b></div>}
            {p.expires_on && <div>満期: {fullDay(p.expires_on)}</div>}
          </div>
          <AgentLogo name={p.agent_name} style={{ maxWidth: 280, marginBottom: 8 }} />
          {callButtons(p)}
          <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
            {pf.map(f => (
              <button key={f.id} onClick={() => openInsuranceFile(f.storage_path)} title={f.original_name} style={{ textAlign: "left", background: "#EFF6FF", border: "1px solid #BFDBFE", color: "#1D4ED8", borderRadius: 8, padding: "8px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {/\.pdf$/i.test(f.original_name) ? "📄" : "🖼️"} 証券の控えを開く: {f.original_name}
              </button>
            ))}
            {pf.length === 0 && <div style={{ fontSize: 11, color: "#9CA3AF" }}>証券の控えは、まだ置いてありません({p.kind === "vehicle" ? "「🚗 車両」" : "「🏗️ 工事保険」"}から追加できます)</div>}
          </div>
        </div>
      );
    };
    // 準備中 / 読み込み中 / 登録なし / 一覧 の出し分け
    // renderAll を渡したときは、1件ずつではなく、全部まとめて作る(事故の画面の電話)
    const listOf = (rows, render, emptyText, renderAll) => {
      if (setupNeeded) return <div style={{ fontSize: 13, color: "#9CA3AF", marginTop: 6 }}>準備中です。</div>;
      if (loading) return <div style={{ fontSize: 13, color: "#9CA3AF", marginTop: 6 }}>読み込み中...</div>;
      if (rows.length === 0) return <div style={{ fontSize: 13, color: "#9CA3AF", marginTop: 6, lineHeight: 1.7 }}>{emptyText}</div>;
      return renderAll ? renderAll(rows) : rows.map(render);
    };
    const pickBtn = (key, icon, title, sub) => (
      <button key={key} onClick={() => setEmTab(key)} style={{ flex: 1, minWidth: 0, padding: "12px 4px", borderRadius: 12, border: emTab === key ? `2px solid ${NAVY}` : "2px solid #E5E7EB", background: emTab === key ? NAVY : "#fff", color: emTab === key ? "#fff" : "#1F2937", cursor: "pointer", textAlign: "center" }}>
        <div style={{ fontSize: 22 }}>{icon}</div>
        <div style={{ fontWeight: 800, fontSize: 13, marginTop: 2, lineHeight: 1.3 }}>{title}</div>
        {sub && <div style={{ fontSize: 10, opacity: 0.8, marginTop: 2 }}>{sub}</div>}
      </button>
    );
    return (
      <>
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          {pickBtn("car", "🚗", "車の事故", "手順と電話")}
          {pickBtn("work", "🏗️", "工事の事故", "手順と電話")}
          {pickBtn("policy", "📄", "保険・証券確認", "番号と控え")}
        </div>

        {isPolicy ? (
          <>
            <div style={card}>
              <div style={{ fontWeight: 800, color: NAVY }}>🚗 車の保険</div>
              {listOf(kindRows("vehicle"), fullRow, "まだ登録がありません。「🚗 車両」で車と保険を登録すると、ここに出ます。")}
            </div>
            <div style={card}>
              <div style={{ fontWeight: 800, color: NAVY }}>🏗️ 工事保険</div>
              {listOf(kindRows("construction"), fullRow, "まだ登録がありません。「🏗️ 工事保険」で保険を登録すると、ここに出ます。")}
            </div>
            <div style={{ fontSize: 11, color: "#6B7280", lineHeight: 1.6 }}>車や保険の追加・変更、証券の控えの追加は、上の「🚗 車両」「🏗️ 工事保険」からできます。</div>
          </>
        ) : (
          <>
            <div style={card}>
              <div style={{ fontWeight: 800, color: NAVY }}>{isCar ? "📞 車の保険の事故受付(タップで電話)" : "📞 工事保険の事故受付(タップで電話)"}</div>
              {listOf(kindRows(isCar ? "vehicle" : "construction"), null, isCar ? "まだ登録がありません。「🚗 車両」で保険を登録すると、ここに連絡先が出ます。" : "まだ登録がありません。「🏗️ 工事保険」で保険を登録すると、ここに連絡先が出ます。", quickList)}
            </div>

            {sections.map(sec => (
              <div key={sec.id} style={card}>
                <div style={{ fontWeight: 800, color: NAVY, fontSize: 15, borderBottom: "2px solid #E0F2FE", paddingBottom: 8, marginBottom: 10 }}>{sec.icon || "📌"} {sec.title}</div>
                {(sec.steps || []).map((st, i) => (
                  <div key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start", marginBottom: 10 }}>
                    <div style={{ width: 26, height: 26, borderRadius: "50%", background: NAVY, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 800, flexShrink: 0 }}>{i + 1}</div>
                    <TelText text={st} style={{ fontSize: 14, lineHeight: 1.7, color: "#1F2937", paddingTop: 2 }} />
                  </div>
                ))}
              </div>
            ))}
            {sections.length === 0 && <div style={{ ...card, fontSize: 13, color: "#9CA3AF" }}>この事故の手順は、まだありません。✏️から足せます。</div>}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <div style={{ fontSize: 11, color: "#6B7280", lineHeight: 1.6, flex: 1, minWidth: 200 }}>この手順は基本の雛形です。会社のルールや保険の約款に合わせて、書き換えてください。</div>
              <button onClick={openManualModal} style={smallBtn("#F3F4F6", "#374151")}>✏️ 手順を編集</button>
            </div>
          </>
        )}
      </>
    );
  };

  // 車1台の詳細(写真・ナンバー・メモ・保険・証券の控え)
  const renderVehicleDetail = v => {
    const worst = worstExpiry(v.id);
    const photo = photoUrls[v.photo_path];
    return (
      <div style={{ ...card, padding: 0, overflow: "hidden", opacity: v.hidden_at ? 0.6 : 1 }}>
        {photo && <img src={photo} alt={v.name} onClick={() => window.open(photo, "_blank")} style={{ width: "100%", height: 190, objectFit: "cover", display: "block", cursor: "pointer", background: "#E5E7EB" }} />}
        <div style={{ padding: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div style={{ fontWeight: 800, fontSize: 17, color: "#1F2937" }}>{v.name}</div>
            {worst && worst.level !== "ok" && <span style={{ background: worst.bg, color: worst.color, border: `1px solid ${worst.border}`, borderRadius: 6, padding: "2px 8px", fontSize: 11, fontWeight: 800 }}>保険の満期に注意</span>}
            {v.hidden_at && <span style={{ fontSize: 11, color: "#6B7280" }}>(非表示)</span>}
          </div>
          <div style={{ display: "inline-block", marginTop: 8, border: "2px solid #1F2937", borderRadius: 8, padding: "3px 14px", fontWeight: 800, fontSize: 18, letterSpacing: 1.5, color: "#1F2937", background: "#fff" }}>{v.plate || "ナンバー未登録"}</div>
          {v.user_note && <div style={{ fontSize: 14, color: "#1F2937", marginTop: 10, whiteSpace: "pre-wrap", wordBreak: "break-word", lineHeight: 1.6 }}>👤 {v.user_note}</div>}
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            {v.hidden_at
              ? <button onClick={() => setHidden("vehicle", v.id, false)} style={smallBtn("#F0FDF4", "#166534")}>元に戻す</button>
              : <>
                <button onClick={() => openVehicleModal(v)} style={smallBtn("#F3F4F6", "#374151")}>✏️ 車の情報を編集</button>
                <button onClick={() => askHide("vehicle", v.id, v.name)} style={smallBtn("#FFF7ED", "#9A3412")}>🙈 非表示</button>
              </>}
          </div>
          {policiesOf(v.id).map(p => policyCard(p))}
          {!v.hidden_at && <button onClick={() => setPModal(blankPolicy("vehicle", v.id))} style={{ ...smallBtn("#EFF6FF", "#1D4ED8"), width: "100%", marginTop: 12, padding: 10 }}>＋ この車の保険を追加</button>}
        </div>
      </div>
    );
  };

  const renderVehicles = () => {
    if (setupNeeded) return setupNotice;
    const sel = visibleVehicles.find(v => v.id === vSel) || null;
    // 同じ車をもう一度タップすると閉じる(画面は勝手に動かさない)
    const pickVehicle = id => setVSel(vSel === id ? null : id);
    return (
      <>
        <button onClick={() => openVehicleModal(null)} style={{ ...smallBtn("#E07B39"), width: "100%", padding: 12, fontSize: 14, marginBottom: 12 }}>＋ 車を追加</button>
        {visibleVehicles.length === 0 && !loading && (
          <div style={{ ...card, textAlign: "center", color: "#9CA3AF", padding: 28 }}>
            <div style={{ fontSize: 36, marginBottom: 8 }}>🚗</div>
            まだ車が登録されていません
          </div>
        )}
        {visibleVehicles.length > 0 && (
          <>
            <div style={{ fontSize: 12, color: "#6B7280", marginBottom: 8 }}>車をタップすると、写真・ナンバー・保険・証券の控えが出ます</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10, marginBottom: 12 }}>
              {visibleVehicles.map(v => {
                const active = v.id === vSel;
                const worst = worstExpiry(v.id);
                const photo = photoUrls[v.photo_path];
                return (
                  <button key={v.id} onClick={() => pickVehicle(v.id)} style={{ padding: 0, overflow: "hidden", textAlign: "left", cursor: "pointer", minWidth: 0, background: active ? "#EEF4FA" : "#fff", borderRadius: 12, border: active ? `2px solid ${NAVY}` : "2px solid #E5E7EB", opacity: v.hidden_at ? 0.6 : 1 }}>
                    {photo
                      ? <img src={photo} alt="" style={{ width: "100%", height: 80, objectFit: "cover", display: "block", background: "#E5E7EB" }} />
                      : <div style={{ height: 80, background: "#EEF2F7", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 34 }}>🚗</div>}
                    <div style={{ padding: "8px 10px" }}>
                      <div style={{ fontWeight: 800, fontSize: 14, color: active ? NAVY : "#1F2937", lineHeight: 1.3, wordBreak: "break-word" }}>{v.name}</div>
                      <div style={{ fontSize: 11, color: "#6B7280", marginTop: 2 }}>{v.plate || "ナンバー未登録"}</div>
                      {v.user_note && <div style={{ fontSize: 11, color: "#374151", marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>👤 {v.user_note.split("\n")[0]}</div>}
                      {worst && worst.level !== "ok" && <div style={{ display: "inline-block", marginTop: 4, background: worst.bg, color: worst.color, border: `1px solid ${worst.border}`, borderRadius: 6, padding: "1px 6px", fontSize: 10, fontWeight: 800 }}>満期に注意</div>}
                      {v.hidden_at && <div style={{ fontSize: 10, color: "#6B7280", marginTop: 4 }}>(非表示)</div>}
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
        {sel && renderVehicleDetail(sel)}
      </>
    );
  };

  const policyCard = p => (
    <PolicyCard key={p.id} policy={p} files={filesOf(p.id)} busy={busy}
      onEdit={openPolicyModal} onHide={x => askHide("policy", x.id, x.title)} onUnhide={x => setHidden("policy", x.id, false)}
      onUpload={uploadPolicyFiles} onHideFile={f => askHide("file", f.id, f.original_name)} onUnhideFile={f => setHidden("file", f.id, false)} />
  );

  const renderConstruction = () => {
    if (setupNeeded) return setupNotice;
    return (
      <>
        <button onClick={() => setPModal(blankPolicy("construction", null))} style={{ ...smallBtn("#E07B39"), width: "100%", padding: 12, fontSize: 14, marginBottom: 12 }}>＋ 工事保険を追加</button>
        {constructionPolicies.length === 0 && !loading && (
          <div style={{ ...card, textAlign: "center", color: "#9CA3AF", padding: 28 }}>
            <div style={{ fontSize: 36, marginBottom: 8 }}>🏗️</div>
            まだ工事保険が登録されていません
          </div>
        )}
        {constructionPolicies.map(p => <div key={p.id} style={card}>{policyCard(p)}</div>)}
      </>
    );
  };

  const set = (setter, k) => e => setter(prev => ({ ...prev, [k]: e.target.value }));
  const suggestions = pModal?.kind === "construction" ? CONSTRUCTION_POLICY_SUGGESTIONS : VEHICLE_POLICY_SUGGESTIONS;

  return (
    <div style={{ fontFamily: "'Hiragino Sans','Yu Gothic',sans-serif", background: "#F0F4F8", minHeight: "100vh", ...pp }}>
      {isPC && (cust.showSidebar !== false) && <PCSidebar cust={cust} tileConf={tileConf} pjs={pjs} cos={cos} pending={pending} page="insurance" nav={nav} setModal={() => {}} setEc={() => {}} SB_W={SB_W} submittedQuotes={submittedQuotes} />}
      {isPC && (cust.showRightPanel !== false) && <PCRightPanel rpOpen={rpOpen} setRpOpen={setRpOpen} pjs={pjs} tks={tks} finFiles={finFiles} tmplFiles={tmplFiles} fishWeather={fishWeather} nav={nav} setAiInput={() => {}} RP_W={RP_W} wonQuotes={wonQuotes} submittedQuotes={submittedQuotes} />}
      {(cust.showLauncher !== false) && <FloatLauncher links={links} isPC={isPC} nav={nav} />}

      <Hdr title="🛡️ 保険・車両" back={() => nav("home")} />

      <div style={{ padding: isPC ? "14px 0" : 14, maxWidth: 860, margin: "0 auto" }}>
        <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
          {tabBtn("emergency", "🚨 事故のとき")}
          {tabBtn("vehicles", `🚗 車両${setupNeeded ? "" : `(${vehicles.filter(v => !v.hidden_at).length})`}`)}
          {tabBtn("construction", `🏗️ 工事保険${setupNeeded ? "" : `(${policies.filter(p => p.kind === "construction" && !p.hidden_at).length})`}`)}
        </div>

        {loadErr && <div style={{ ...card, background: "#FEF2F2", color: "#991B1B", fontSize: 13, whiteSpace: "pre-wrap" }}>{loadErr}</div>}
        {tab === "emergency" && renderEmergency()}
        {tab === "vehicles" && renderVehicles()}
        {tab === "construction" && renderConstruction()}

        {!setupNeeded && hiddenCount > 0 && (
          <div style={{ textAlign: "center", padding: "10px 0 80px" }}>
            <button onClick={() => setShowHidden(s => !s)} style={{ background: "none", border: "none", color: "#6B7280", fontSize: 12, textDecoration: "underline", cursor: "pointer" }}>
              {showHidden ? "非表示のものを隠す" : `🙈 非表示のものを見る(${hiddenCount}件)`}
            </button>
          </div>
        )}
        {(setupNeeded || hiddenCount === 0) && <div style={{ height: 80 }} />}
      </div>

      {vModal && (
        <Modal title={vModal.id ? "車の情報を編集" : "車を追加"} onClose={() => setVModal(null)} onSave={busy === "vehicle" ? undefined : saveVehicle}>
          <Guard>
          <Field label="車の名前・車種(必須)" placeholder="例: ハイエース 1号車" value={vModal.name} onChange={set(setVModal, "name")} />
          <Field label="ナンバー" placeholder="例: 多摩 400 あ 12-34" value={vModal.plate} onChange={set(setVModal, "plate")} />
          <div style={{ marginBottom: 10 }}>
            <div style={labelStyle}>👤 乗っている人・メモ(置き場所なども書けるよ)</div>
            <AutoTextarea minRows={2} placeholder={"例: 山田(主に使う)\n事務所裏に駐車"} value={vModal.user_note} onChange={set(setVModal, "user_note")} />
          </div>
          <div style={{ marginBottom: 14 }}>
            <div style={labelStyle}>車の写真(ナンバーが見えると、見分けやすいよ)</div>
            {vModal.preview && <img src={vModal.preview} alt="" style={{ width: "100%", maxHeight: 200, objectFit: "cover", borderRadius: 10, marginBottom: 8, display: "block" }} />}
            <label style={{ ...smallBtn("#EFF6FF", "#1D4ED8"), display: "inline-block" }}>
              {vModal.preview ? "📷 写真を変更する" : "📷 写真をとる・えらぶ"}
              <input type="file" accept="image/*" style={{ display: "none" }}
                onChange={e => { const f = e.target.files?.[0]; if (f) setVModal(prev => ({ ...prev, file: f, preview: URL.createObjectURL(f) })); e.target.value = ""; }} />
            </label>
          </div>
          {!vModal.id && (
            <div style={{ marginBottom: 14, borderTop: "1px dashed #E5E7EB", paddingTop: 12 }}>
              <div style={labelStyle}>📄 保険証券の控え(PDF・写真。あとからでもOK)</div>
              {(vModal.policyFiles || []).map((f, i) => (
                <div key={`${f.name}-${i}`} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6, minWidth: 0 }}>
                  <button type="button" onClick={() => previewLocalFile(f)} title="タップして中身を確かめる" style={{ flex: 1, minWidth: 0, textAlign: "left", background: "#EFF6FF", border: "1px solid #BFDBFE", color: "#1D4ED8", borderRadius: 8, padding: "7px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {/\.pdf$/i.test(f.name) ? "📄" : "🖼️"} {f.name}
                  </button>
                  <button type="button" onClick={() => setVModal(prev => ({ ...prev, policyFiles: prev.policyFiles.filter((_, j) => j !== i) }))} title="この選択をやめる" style={{ background: "#F3F4F6", border: "none", borderRadius: "50%", width: 28, height: 28, cursor: "pointer", fontSize: 13, color: "#6B7280", flexShrink: 0 }}>✕</button>
                </div>
              ))}
              <label style={{ ...smallBtn("#0E7490"), display: "inline-block", opacity: busy === "vehicle" ? 0.5 : 1 }}>
                ＋ 証券ファイルを選ぶ
                <input type="file" multiple accept="application/pdf,image/*" disabled={busy === "vehicle"} style={{ display: "none" }}
                  onChange={e => { const list = [...e.target.files]; e.target.value = ""; if (list.length) pickPolicyFiles(list); }} />
              </label>
              <div style={{ fontSize: 11, color: "#6B7280", marginTop: 6, lineHeight: 1.6 }}>
                選んで保存すると、この車の保険の入れ物も一緒にできて、そこに控えが付きます。保存したあと、車をタップすると、控えをそのまま開いて見られます。中身(保険会社・証券番号・満期など)は、保険のカードの「✏️ 編集」から入れられます。
              </div>
            </div>
          )}
          {busy === "vehicle" && <div style={{ textAlign: "center", fontSize: 12, color: "#6B7280", marginBottom: 8 }}>{(vModal.policyFiles || []).length ? "保存中...(ファイルが大きいと、少しかかります。閉じずに待ってね)" : "保存中..."}</div>}
          </Guard>
        </Modal>
      )}

      {pModal && (
        <Modal title={pModal.id ? "保険を編集" : pModal.kind === "vehicle" ? `保険を追加(${vehicleMap[pModal.vehicle_id]?.name || "車"})` : "工事保険を追加"} onClose={() => setPModal(null)} onSave={busy === "policy" ? undefined : savePolicy}>
          <Guard>
          <Field label="保険の名前(必須)" placeholder={pModal.kind === "vehicle" ? "例: 任意保険" : "例: 請負業者賠償責任保険"} value={pModal.title} onChange={set(setPModal, "title")} />
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "-4px 0 10px" }}>
            {suggestions.map(s => <button key={s} type="button" onClick={() => setPModal(prev => ({ ...prev, title: s }))} style={{ ...smallBtn("#F3F4F6", "#374151"), padding: "4px 10px", fontSize: 11 }}>{s}</button>)}
          </div>
          <Field label="保険会社" value={pModal.company} onChange={set(setPModal, "company")} />
          <Field label="証券番号" value={pModal.policy_no} onChange={set(setPModal, "policy_no")} />
          <Field label="事故受付の電話番号(タップで電話できるようになる)" type="tel" placeholder="例: 0120-000-000" value={pModal.accident_phone} onChange={set(setPModal, "accident_phone")} />
          <Field label="代理店・担当者の名前" value={pModal.agent_name} onChange={set(setPModal, "agent_name")} />
          <Field label="代理店・担当者の電話番号" type="tel" value={pModal.agent_phone} onChange={set(setPModal, "agent_phone")} />
          <div style={{ display: "flex", gap: 10 }}>
            <div style={{ flex: 1, minWidth: 0 }}><Field label="保険期間の開始日" type="date" value={pModal.starts_on} onChange={set(setPModal, "starts_on")} /></div>
            <div style={{ flex: 1, minWidth: 0 }}><Field label="満期日(近づくと目立つ)" type="date" value={pModal.expires_on} onChange={set(setPModal, "expires_on")} /></div>
          </div>
          <div style={{ marginBottom: 10 }}>
            <div style={labelStyle}>補償内容のメモ(対人・対物・車両・免責など)</div>
            <AutoTextarea minRows={3} value={pModal.coverage_note} onChange={set(setPModal, "coverage_note")} />
          </div>
          <div style={{ marginBottom: 14 }}>
            <div style={labelStyle}>その他のメモ</div>
            <AutoTextarea minRows={2} value={pModal.note} onChange={set(setPModal, "note")} />
          </div>
          {!pModal.id && <div style={{ fontSize: 11, color: "#6B7280", marginBottom: 10 }}>証券の控え(PDF・写真)は、保存したあと、保険のカードから追加できます。</div>}
          </Guard>
        </Modal>
      )}

      {mModal && (
        <Modal title="事故のときの手順を編集" onClose={() => setMModal(null)} onSave={busy === "manual" ? undefined : saveManual}>
          <Guard>
          {mModal.sections.map((s, i) => (
            <div key={s.id} style={{ border: "1px solid #E5E7EB", borderRadius: 10, padding: 10, marginBottom: 12 }}>
              <Field label="見出し" value={s.title} onChange={e => setMModal(prev => ({ ...prev, sections: prev.sections.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) }))} />
              <div style={{ marginBottom: 10 }}>
                <div style={labelStyle}>どの事故のときに出す手順？</div>
                <select value={s.group} onChange={e => setMModal(prev => ({ ...prev, sections: prev.sections.map((x, j) => (j === i ? { ...x, group: e.target.value } : x)) }))} style={{ ...areaStyle, resize: "none" }}>
                  <option value="car">🚗 車の事故</option>
                  <option value="work">🏗️ 工事中の事故</option>
                  <option value="both">どちらにも出す</option>
                </select>
              </div>
              <div style={labelStyle}>手順(1行が1つの手順)</div>
              <AutoTextarea minRows={7} value={s.stepsText} onChange={e => setMModal(prev => ({ ...prev, sections: prev.sections.map((x, j) => (j === i ? { ...x, stepsText: e.target.value } : x)) }))} />
              <div style={{ textAlign: "right", marginTop: 6 }}>
                <button onClick={() => setMModal(prev => ({ ...prev, sections: prev.sections.filter((_, j) => j !== i) }))} style={{ ...smallBtn("#FFF7ED", "#9A3412"), padding: "4px 10px" }}>この手順のまとまりをはずす</button>
              </div>
            </div>
          ))}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
            <button onClick={() => setMModal(prev => ({ ...prev, sections: [...prev.sections, { id: `s${Date.now()}`, group: emTab === "work" ? "work" : "car", icon: "📌", title: "", stepsText: "" }] }))} style={smallBtn("#EFF6FF", "#1D4ED8")}>＋ 手順のまとまりを足す</button>
            <button onClick={() => setConf({
              msg: "手順を、最初の雛形に戻します。\n(まだ保存はされません。「保存する」を押すまで、いまの手順は残ります)",
              okLabel: "雛形に戻す", okColor: "#E07B39",
              onOk: () => { setConf(null); setMModal(prev => ({ ...prev, sections: DEFAULT_INSURANCE_MANUAL.sections.map(s => ({ id: s.id, group: s.group, icon: s.icon, title: s.title, stepsText: s.steps.join("\n") })) })); },
            })} style={smallBtn("#F3F4F6", "#374151")}>雛形に戻す</button>
          </div>
          </Guard>
        </Modal>
      )}

      {conf && <Confirm msg={conf.msg} onCancel={() => setConf(null)} onOk={conf.onOk} okLabel={conf.okLabel || "非表示にする"} okColor={conf.okColor || "#E07B39"} />}
    </div>
  );
}
