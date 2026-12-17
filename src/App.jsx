import { useState, useEffect, useRef } from "react";
import { supabase } from "./lib/supabase";
import { DEFAULT_LINKS, DEFAULT_TILE_CONF, DEFAULT_CUST } from "./lib/constants";
import { Modal, Inp } from "./components/UI";
import { PCSidebar, PCRightPanel, FloatLauncher } from "./components/Layout";
import { consumeResumePage, rememberCurrentPage } from "./lib/androidResume";
import { installBackNav, goPage, savedBackPage } from "./lib/backNav";
import Home from "./pages/Home";
import Projects from "./pages/Projects";
import Companies from "./pages/Companies";
import Tasks from "./pages/Tasks";
import Links from "./pages/Links";
import Finance from "./pages/Finance";
import Templates from "./pages/Templates";
import Estimate from "./pages/Estimate";
import Analytics from "./pages/Analytics";
import AI from "./pages/AI";
import Board from "./pages/Board";
import Fishing from "./pages/Fishing";
import Beluga from "./pages/Beluga";
import AutoEdit from "./pages/AutoEdit";
import CallsPage from "./pages/CallsPage";
import BlockedNumbers from "./pages/BlockedNumbers";
import LineSettings from "./pages/LineSettings";
import Settings from "./pages/Settings";
import AssigneeSettings from "./pages/AssigneeSettings";
import DashboardSettings from "./pages/DashboardSettings";
import NotePassphraseSettings from "./pages/NotePassphraseSettings";
import SystemManual from "./pages/SystemManual";
import UserManual from "./pages/UserManual";
import Insurance from "./pages/Insurance";
import Vault from "./pages/Vault";
import Schedule from "./pages/Schedule";
import AiKnowledge from "./pages/AiKnowledge";
import Reports from "./pages/Reports";
import Dashboard from "./pages/Dashboard";
import SwipeHome from "./components/SwipeHome";
import NoAccess from "./components/NoAccess";
import { useAuth } from "./lib/authContext";
import { canAccessPage } from "./lib/permissions";
import Quotes from "./pages/Quotes";
import QuoteImport from "./pages/QuoteImport";
import NoteQuote from "./pages/NoteQuote";
import PriceAdmin from "./pages/PriceAdmin";
import WeeklyQuotes from "./pages/WeeklyQuotes";
import MaterialTotal from "./pages/MaterialTotal";
import GaisanCalc from "./pages/GaisanCalc";
import RoughEstimate from "./pages/RoughEstimate";

// 協力業社用の入り口(/?tool=zairyo)。この印があるときは、材料の合計額だけを表示して、
// OSの他のページ・データは一切読み込まない(報告書ツールのように、URLを渡して使ってもらう用)
const SOLO_TOOL = new URLSearchParams(window.location.search).get("tool");

// アプリを開いたときの、いちばん最初の画面。ベルーガ専用の入り口(/?page=beluga)ならベルーガ、PC(768px以上)なら案件管理、スマホならホーム。
// 戻るボタンの履歴(backNav)の「いちばん下の画面」としても使う
const defaultPage = () => (new URLSearchParams(window.location.search).get("page") === "beluga" ? "beluga" : window.innerWidth >= 768 ? "projects" : "home");

export default function App() {
  // アプリを開いた直後だけ、PC(isPCと同じ判定。768px以上)なら案件管理から始める(第8弾テーマ24)。
  // tel:発信からの復帰(consumeResumePage)があれば、それを優先する。次に、自動の再読み込みのあとは、履歴に残っている「いまの画面」(savedBackPage)を使う
  // この初期値はuseStateの初期化関数として一度だけ評価されるため、画面幅を後で変えても
  // 再評価されない(ユーザーがnav("home")を選んだ後に勝手にページが切り替わることもない)
  // ベルーガ専用の入り口(/?page=beluga)。ブックマークや仲間への共有用。この印があるときだけ、最初にベルーガを開く
  const { me } = useAuth(); // ログイン中の人(ログインのスイッチが無いときは null)
  const [page, setPage] = useState(() => consumeResumePage() || savedBackPage() || defaultPage());
  const [cos, setCos] = useState([]);
  const [pjs, setPjs] = useState([]);
  const [tks, setTks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [links, setLinks] = useState(DEFAULT_LINKS);
  const [finFiles, setFinFiles] = useState([]);
  const [finFolders, setFinFolders] = useState([]);
  const [tmplFiles, setTmplFiles] = useState([]);
  const [boardPosts, setBoardPosts] = useState([]);
  const [boardComments, setBoardComments] = useState([]);
  const [calls, setCalls] = useState([]);
  const [salesReps, setSalesReps] = useState([]);
  const [branches, setBranches] = useState([]);
  const [crews, setCrews] = useState([]);
  const [wonQuotes, setWonQuotes] = useState([]);
  const [submittedQuotes, setSubmittedQuotes] = useState([]);
  const [quoteProjectId, setQuoteProjectId] = useState(null);
  const [quoteImportCtx, setQuoteImportCtx] = useState(null); // { from: 戻り先のページ, projectId: 追加先の案件 }
  const [openQuoteId, setOpenQuoteId] = useState(null); // ノート見積作成から、登録した見積の編集画面を直接開くためのid
  const [openProjectId, setOpenProjectId] = useState(null); // 他の画面から、この案件の詳細を開いた状態でProjects画面に入るためのid
  const [cust, setCust] = useState(DEFAULT_CUST);
  const [ec, setEc] = useState({ ...DEFAULT_CUST });
  const [tileConf, setTileConf] = useState(DEFAULT_TILE_CONF);
  const [tileEdit, setTileEdit] = useState(false);
  const [modal, setModal] = useState(null);
  const [weather, setWeather] = useState(null);
  const [weekWeather, setWeekWeather] = useState(null);
  const [fishWeather, setFishWeather] = useState(null);
  const [fishBoats, setFishBoats] = useState([
    { id: "b1", name: "新勝丸", port: "外房・勝浦川津港", icon: "⚓", chowari: "https://www.chowari.jp/ship/01167/catch/", blog: "https://ameblo.jp/sinsho1963/", color: "#0284C7" },
    { id: "b2", name: "第三新生合同丸", port: "外房・鴨川漁港", icon: "🚢", chowari: "https://www.chowari.jp/ship/01329/catch/", blog: "https://godomaru.com/blog.php", color: "#059669" },
  ]);
  const [aiMsgs, setAiMsgs] = useState([]);
  const [aiInput, setAiInput] = useState("");
  const [isPC, setIsPC] = useState(() => window.innerWidth >= 768);
  const [rpOpen, setRpOpen] = useState(true);
  const SB_W = 180, RP_W = 220;

  useEffect(() => {
    fetch("https://api.open-meteo.com/v1/forecast?latitude=35.4437&longitude=139.6380&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=Asia%2FTokyo&forecast_days=7")
      .then(r => r.json())
      .then(d => {
        const code = d.current?.weather_code;
        const temp = Math.round(d.current?.temperature_2m);
        const icon = code === 0 ? "☀️" : code <= 2 ? "🌤" : code === 3 ? "☁️" : code <= 48 ? "🌫" : code <= 55 ? "🌦" : code <= 65 ? "🌧" : code <= 75 ? "🌨" : code <= 82 ? "🌦" : code <= 99 ? "⛈" : "🌡";
        const desc = code === 0 ? "快晴" : code <= 2 ? "晴れ" : code === 3 ? "曇り" : code <= 48 ? "霧" : code <= 55 ? "小雨" : code <= 65 ? "雨" : code <= 75 ? "雪" : code <= 82 ? "にわか雨" : code <= 99 ? "雷雨" : "不明";
        setWeather({ icon, temp, desc });
        if (d.daily) {
          const days = d.daily.time.map((t, i) => ({
            date: t,
            weekday: new Date(t).getDay(),
            code: d.daily.weather_code[i],
            max: Math.round(d.daily.temperature_2m_max[i]),
            min: Math.round(d.daily.temperature_2m_min[i]),
            rain: Math.round(d.daily.precipitation_sum[i] || 0),
          }));
          setWeekWeather(days);
        }
      }).catch(() => {});
  }, []);

  useEffect(() => {
    const h = () => setIsPC(window.innerWidth >= 768);
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, []);

  useEffect(() => { if (SOLO_TOOL !== "zairyo") loadAll(); }, []);
  // Androidの戻るボタン(ブラウザの戻る)で、前の画面に戻れるようにする。画面を移るたびに履歴を積む(lib/backNav.js)
  const firstPageRef = useRef(page);
  useEffect(() => {
    if (SOLO_TOOL === "zairyo") return undefined; // 協力業者用の専用画面は、画面が1つだけなので対象外
    return installBackNav({ initialPage: firstPageRef.current, rootPage: defaultPage(), onPage: p => { setPage(p); setModal(null); } });
  }, []);
  useEffect(() => { rememberCurrentPage(page); }, [page]); // 自動の再読み込みのあとも、見積書作成の画面に戻れるように、いまの画面を覚える

  useEffect(() => {
    if (page !== "fishing" || fishWeather) return;
    const degToDir = d => { const dirs = ["北", "北北東", "北東", "東北東", "東", "東南東", "南東", "南南東", "南", "南南西", "南西", "西南西", "西", "西北西", "北西", "北北西"]; return dirs[Math.round(d / 22.5) % 16]; };
    const wIcon = c => c === 0 ? "☀️" : c <= 2 ? "🌤" : c === 3 ? "☁️" : c <= 48 ? "🌫" : c <= 55 ? "🌦" : c <= 65 ? "🌧" : c <= 75 ? "🌨" : c <= 82 ? "🌦" : c <= 99 ? "⛈" : "🌡";
    const locs = [{ key: "yokosuka", name: "横須賀", lat: 35.28, lon: 139.67 }, { key: "sotobo", name: "外房（勝浦）", lat: 35.15, lon: 140.30 }];
    Promise.all(locs.map(async loc => {
      const [w, m] = await Promise.all([
        fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m&timezone=Asia%2FTokyo`).then(r => r.json()).catch(() => ({})),
        fetch(`https://marine-api.open-meteo.com/v1/marine?latitude=${loc.lat}&longitude=${loc.lon}&hourly=wave_height&timezone=Asia%2FTokyo&forecast_days=1`).then(r => r.json()).catch(() => ({})),
      ]);
      const h = new Date().getHours();
      return { ...loc, temp: Math.round(w.current?.temperature_2m ?? '--'), windSpeed: w.current?.wind_speed_10m?.toFixed(1) ?? '--', windDir: degToDir(w.current?.wind_direction_10m ?? 0), icon: wIcon(w.current?.weather_code ?? 0), wave: m.hourly?.wave_height?.[h]?.toFixed(1) ?? '--' };
    })).then(results => { const obj = {}; results.forEach(r => { obj[r.key] = r; }); setFishWeather(obj); });
  }, [page]);

  const loadAll = async () => {
    setLoading(true);
    const [pjRes, coRes, tkRes, ffRes, foldRes, hsRes, linksRes, tmplRes, bpRes, bcRes, callsRes, srRes, brRes, crRes, wqRes, sqRes] = await Promise.all([
      supabase.from("projects").select("*").order("updated_at", { ascending: false, nullsFirst: false }),
      supabase.from("companies").select("*").order("created_at", { ascending: true }),
      supabase.from("tasks").select("*").order("created_at", { ascending: false }),
     supabase.from("finance_files").select("id,item_id,year,month,name,type,size,url,path,created_at").order("created_at", { ascending: false }),
      supabase.from("finance_folders").select("*").order("sort_order", { ascending: true }),
      supabase.from("home_settings").select("*"),
      supabase.from("links").select("*").order("sort_order", { ascending: true }),
      supabase.from("template_files").select("id,cat_id,name,type,size,url,path,created_at").order("created_at", { ascending: false }),
      supabase.from("board_posts").select("*").order("created_at", { ascending: false }),
      supabase.from("board_comments").select("*").order("created_at", { ascending: true }),
      supabase.from("calls").select("*").order("received_at", { ascending: false }),
      supabase.from("sales_reps").select("*").then(r => r, e => ({ data: null, error: e })),
      supabase.from("company_branches").select("*").then(r => r, e => ({ data: null, error: e })),
      supabase.from("crews").select("*").eq("is_active", true).order("sort_order").then(r => r, e => ({ data: null, error: e })),
      // 完工済みの見積は全件、件数が少ないので軽く読む(ダッシュボード・右パネルの完工日基準の集計に使う)
      supabase.from("quotes").select("id,project_id,title,total_amount,gross_profit,completed_on,profit_confirmed,crew_id,created_at").eq("status", "won"),
      // 発注前(完工済みでない)見積も軽く読む(案件管理の「未発注」ソート・進行中の判定に使う。第8弾テーマ3)
      supabase.from("quotes").select("id,project_id").neq("status", "won"),
    ]);
    if (pjRes.data) setPjs(pjRes.data.map(p => ({ ...p, subIds: p.subcontractorIds || [], gp: p.grossProfit || 0, qDate: p.quoteDate || "" })));
    if (coRes.data) setCos(coRes.data.map(c => ({ ...c, contacts: c.contacts || [] })));
    if (tkRes.data) setTks(tkRes.data.map(t => ({ ...t, prio: t.priority || "mid" })));
    if (ffRes.data) setFinFiles(ffRes.data);
    if (foldRes.data) setFinFolders(foldRes.data);
    if (hsRes.data) {
      const tilesRow = hsRes.data.find(r => r.id === "tiles");
      const custRow = hsRes.data.find(r => r.id === "customize");
      if (tilesRow?.value && Array.isArray(tilesRow.value) && tilesRow.value.length > 0) {
        const saved = tilesRow.value;
        const savedKeys = new Set(saved.map(t => t.key));
        const merged = [...saved, ...DEFAULT_TILE_CONF.filter(t => !savedKeys.has(t.key))];
        setTileConf(merged);
      }
      if (custRow?.value && Object.keys(custRow.value).length > 0) { setCust(custRow.value); setEc(custRow.value); }
      const boatsRow = hsRes.data?.find(r => r.id === "fishing_boats");
      if (boatsRow?.value && Array.isArray(boatsRow.value) && boatsRow.value.length > 0) setFishBoats(boatsRow.value);
    }
    if (linksRes.data && linksRes.data.length > 0) setLinks(linksRes.data);
    if (tmplRes.data) setTmplFiles(tmplRes.data);
    if (bpRes.data) setBoardPosts(bpRes.data);
    if (bcRes.data) setBoardComments(bcRes.data);
    if (callsRes.data) setCalls(callsRes.data);
    if (srRes.data) setSalesReps(srRes.data);
    if (brRes.data) setBranches(brRes.data);
    if (crRes.data) setCrews(crRes.data);
    if (wqRes.data) setWonQuotes(wqRes.data);
    if (sqRes.data) setSubmittedQuotes(sqRes.data);
    setLoading(false);
  };

  const saveHomeSetting = async (id, value) => {
    await supabase.from("home_settings").upsert({ id, value, updated_at: new Date().toISOString() });
  };
  const saveTileConf = async (newConf) => { setTileConf(newConf); await saveHomeSetting("tiles", newConf); };
  const saveCustomize = async (newCust) => { setCust(newCust); await saveHomeSetting("customize", newCust); };
  const saveFishBoats = async (boats) => { setFishBoats(boats); await saveHomeSetting("fishing_boats", boats); };

  const nav = p => { goPage(p); setPage(p); setModal(null); };
  const pp = isPC ? { marginLeft: SB_W, marginRight: rpOpen ? RP_W : 32 } : {};
  const commonProps = { pjs, cos, tks, links, cust, isPC, pp, nav, rpOpen, setRpOpen, finFiles, tmplFiles, fishWeather, tileConf, SB_W, RP_W, salesReps, setSalesReps, branches, setBranches, crews, setCrews, wonQuotes, setWonQuotes, submittedQuotes, setSubmittedQuotes };
  const quoteProps = { ...commonProps, quoteProjectId, setPjs, setCos, setQuoteImportCtx, setOpenProjectId, openQuoteId, setOpenQuoteId };

  if (loading) return <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", fontFamily: "'Hiragino Sans',sans-serif", background: "#F0F4F8" }}><div style={{ textAlign: "center" }}><div style={{ fontSize: 32, marginBottom: 12 }}>⚡</div><div style={{ color: "#1A3A5C", fontWeight: 700 }}>読み込み中...</div></div></div>;

  if (modal === "cust") return (
    <Modal title="⚙ カスタマイズ" onClose={() => setModal(null)} onSave={() => { saveCustomize({ ...ec }); setModal(null); }}>
      <Inp label="会社名" value={ec.name} onChange={e => setEc({ ...ec, name: e.target.value })} />
      <Inp label="システム名" value={ec.sys} onChange={e => setEc({ ...ec, sys: e.target.value })} />
    </Modal>
  );

  if (SOLO_TOOL === "zairyo") return <MaterialTotal cust={cust} pp={{}} nav={null} solo />;
  if (page === "home") return (
    <SwipeHome
      dashboardOn="right"
      home={<Home {...commonProps} setPjs={setPjs} setCos={setCos} setTks={setTks} setLinks={setLinks} weather={weather} weekWeather={weekWeather} tileEdit={tileEdit} setTileEdit={setTileEdit} saveTileConf={saveTileConf} saveCustomize={saveCustomize} modal={modal} setModal={setModal} ec={ec} setEc={setEc} boardPosts={boardPosts} calls={calls} />}
      dashboard={<Dashboard {...commonProps} embedded />}
    />
  );
  if (page === "dashboard") return <Dashboard {...commonProps} />;
  if (page === "projects") return <Projects {...commonProps} setPjs={setPjs} setCos={setCos} setQuoteProjectId={setQuoteProjectId} setQuoteImportCtx={setQuoteImportCtx} openProjectId={openProjectId} setOpenProjectId={setOpenProjectId} />;
  if (page === "quotes") return <Quotes {...quoteProps} />;
  if (page === "quoteImport") return <QuoteImport {...commonProps} setPjs={setPjs} setCos={setCos} setQuoteProjectId={setQuoteProjectId} quoteImportCtx={quoteImportCtx} setOpenProjectId={setOpenProjectId} />;
  if (page === "noteQuote") return <NoteQuote {...commonProps} setPjs={setPjs} setCos={setCos} setQuoteProjectId={setQuoteProjectId} setOpenQuoteId={setOpenQuoteId} />;
  if (page === "priceadmin") return <PriceAdmin {...commonProps} />;
  if (page === "companies") return <Companies {...commonProps} setCos={setCos} />;
  if (page === "tasks") return <Tasks {...commonProps} setTks={setTks} />;
  if (page === "links") return <Links {...commonProps} setLinks={setLinks} />;
  if (page === "finance") return canAccessPage(me, "finance") ? <Finance {...commonProps} setFinFiles={setFinFiles} finFolders={finFolders} setFinFolders={setFinFolders} /> : <NoAccess nav={nav} />; // 権限がない人は、履歴・再読み込み・直接のURLで来ても入れない
  if (page === "templates") return <Templates {...commonProps} setTmplFiles={setTmplFiles} />;
  if (page === "estimate") return <Estimate {...commonProps} />;
  if (page === "weeklyquotes") return <WeeklyQuotes {...commonProps} setQuoteProjectId={setQuoteProjectId} setOpenQuoteId={setOpenQuoteId} setOpenProjectId={setOpenProjectId} />;
  if (page === "analytics") return <Analytics {...commonProps} />;
  if (page === "ai") return <AI {...commonProps} aiMsgs={aiMsgs} setAiMsgs={setAiMsgs} aiInput={aiInput} setAiInput={setAiInput} />;
  if (page === "board") return <Board {...commonProps} boardPosts={boardPosts} setBoardPosts={setBoardPosts} boardComments={boardComments} setBoardComments={setBoardComments} />;
  if (page === "beluga") return <Beluga nav={nav} fishBoats={fishBoats} />;
  if (page === "fishing") return <Fishing {...commonProps} fishBoats={fishBoats} saveFishBoats={saveFishBoats} />;
  if (page === "autoedit") return <AutoEdit {...commonProps} />;
  if (page === "calls") return <CallsPage {...commonProps} calls={calls} setCalls={setCalls} />;
  if (page === "blocked-numbers") return <BlockedNumbers {...commonProps} />;
  if (page === "materialtotal") return <MaterialTotal {...commonProps} />;
  if (page === "gaisan") return <GaisanCalc {...commonProps} />;
  if (page === "roughestimate") return <RoughEstimate {...commonProps} />;
  if (page === "linesettings") return <LineSettings {...commonProps} />;
  if (page === "settings") return <Settings {...commonProps} />;
  if (page === "assigneesettings") return <AssigneeSettings {...commonProps} />;
  if (page === "dashboardsettings") return <DashboardSettings {...commonProps} />;
  if (page === "notepassphrase") return <NotePassphraseSettings {...commonProps} />;
  if (page === "systemmanual") return <SystemManual {...commonProps} />;
  if (page === "usermanual") return <UserManual {...commonProps} />;
  if (page === "insurance") return <Insurance {...commonProps} />;
  if (page === "vault") return <Vault {...commonProps} />;
  if (page === "schedule") return <Schedule nav={nav} />;
  if (page === "aiknowledge") return <AiKnowledge {...commonProps} />;
  if (page === "reports") return <Reports {...commonProps} />;
  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#F0F4F8", fontFamily: "system-ui,sans-serif" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontWeight: 800, color: "#1A3A5C", marginBottom: 12 }}>ページが見つかりません</div>
        <button onClick={() => nav("home")} style={{ padding: "10px 18px", border: "none", borderRadius: 10, background: "#1A3A5C", color: "#fff", fontWeight: 700, cursor: "pointer" }}>ホームへ戻る</button>
      </div>
    </div>
  );
}