import { useState, useRef, useEffect } from "react";
import { PCSidebar, PCRightPanel, FloatLauncher } from "../components/Layout";
import { Modal, Inp, LineIcon } from "../components/UI";
import AiAssistModal from "../components/AiAssistModal";
import { supabase } from "../lib/supabase";
import { HOMEPAGE_URL, BLOG_LIST_URL, PROJECT_STATS_SINCE, STORAGE_LIMIT_MB } from "../lib/constants";
import { visibleProjects } from "../lib/projectMerge";
import { useAuth } from "../lib/authContext";
import { canAccessPage } from "../lib/permissions";

const NAVY = "#122a4a";
const SCHEDULE_BLUE = "#1a56a0";
const BG = "#eef1f6";

const CAT_COLOR_MAP = {
  "現調": "#3b82f6", "調査": "#22c55e", "工事": "#a78bfa",
  "打ち合わせ": "#06b6d4", "緊急当番": "#ef4444", "事務": "#94a3b8",
  "外出": "#a16207", "他社": "#c4a484", "休み": "#f87171", "その他": "#e879f9", "サイボウズ": "#0F766E",
};
const getCatColor = (sc) => sc.color || CAT_COLOR_MAP[sc.category] || (sc.source === "cybozu" ? "#0F766E" : "#6b7280");

const toJstDateKey = (isoOrDate) => {
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
};

const fmtBlogDate = (dateStr) => {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("ja-JP", { year: "numeric", month: "long", day: "numeric" });
};

const fmtMailDate = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

const Pill = ({ children, onClick }) => (
  <button
    onClick={(e) => { e.stopPropagation(); onClick?.(e); }}
    style={{ padding: "5px 10px", borderRadius: 20, border: "1px solid rgba(0,0,0,0.08)", background: "rgba(255,255,255,0.85)", fontSize: 11, fontWeight: 700, color: "#374151", cursor: "pointer", whiteSpace: "nowrap" }}
  >
    {children}
  </button>
);

export default function Home({ pjs, submittedQuotes, wonQuotes, cos, tks, links, cust, tileConf, tileEdit, setTileEdit, saveTileConf, saveCustomize, weather, weekWeather, fishWeather, isPC, pp, nav, setModal, setEc, ec, rpOpen, setRpOpen, finFiles, tmplFiles, SB_W, RP_W, boardPosts, calls, setCalls }) {
  const { me } = useAuth(); // 権限がないタイルは、ホームに出さない
  const [editTile, setEditTile] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [pwModal, setPwModal] = useState(false);
  const [akPwModal, setAkPwModal] = useState(false);
  const [pwInput, setPwInput] = useState("");
  const [akPwInput, setAkPwInput] = useState("");
  const [pwErr, setPwErr] = useState("");
  const [akPwErr, setAkPwErr] = useState("");
  const [finUnlocked, setFinUnlocked] = useState(false);
  const [savedPw, setSavedPw] = useState(null);
  const [pwLoaded, setPwLoaded] = useState(false);
  const [showStorage, setShowStorage] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [calBase, setCalBase] = useState(0);
  const [weekSchedules, setWeekSchedules] = useState([]);
  const [todaySchedules, setTodaySchedules] = useState([]);
  const [detailSc, setDetailSc] = useState(null);
  const [blogPosts, setBlogPosts] = useState([]);
  const [mails, setMails] = useState([]);
  const [mailLoading, setMailLoading] = useState(true);
  const [mailError, setMailError] = useState("");
  const [mailRefreshing, setMailRefreshing] = useState(false);
  const [mailLoadingMore, setMailLoadingMore] = useState(false);
  const [mailTotal, setMailTotal] = useState(0);
  const [mailDetail, setMailDetail] = useState(null);
  const [mailDetailLoading, setMailDetailLoading] = useState(false);
  const [aiAssist, setAiAssist] = useState(null);
  const [isWidePC, setIsWidePC] = useState(() => typeof window !== "undefined" && window.innerWidth >= 1024);
  const touchStartX = useRef(null);
  const touchStartY = useRef(null);

  useEffect(() => {
    const onResize = () => setIsWidePC(window.innerWidth >= 1024);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const pending = tks.filter(t => !t.done);
  // 進行中案件の期間の基準は「対応日」(無ければ登録日)。
  // 進行中 = 未発注(発注前の見積がある案件)。案件のstatusは使わない(第8弾テーマ3)
  const submittedProjectIds = new Set((submittedQuotes || []).map(q => q.project_id));
  // 統合済み(統合元になって隠れた)案件は、件数・集計から除く(テーマ32)
  const activePjsAll = visibleProjects(pjs);
  const active = activePjsAll.filter(p => (p.respondedAt || p.created_at || "") >= PROJECT_STATS_SINCE && submittedProjectIds.has(p.id));
  const pendingCalls = (calls || []).filter(c => c.status === "未対応");
  const pendingCallsCount = pendingCalls.length;
  const todayLabel = new Date().toLocaleDateString("ja-JP", { month: "long", day: "numeric", weekday: "short" });

  const tiles = tileConf.filter(t => (t.visible || tileEdit) && canAccessPage(me, t.key)).map(t => ({
    ...t,
    sub: t.key === "projects" ? `${active.length}件進行中` : t.key === "companies" ? `${cos.length}社登録` : t.key === "tasks" ? `未完了 ${pending.length}件` : t.sub
  }));

  const finMB = finFiles.reduce((s, f) => s + (f.size || 0), 0) / 1024 / 1024;
  const tmplMB = tmplFiles.reduce((s, f) => s + (f.size || 0), 0) / 1024 / 1024;
  const totalMB = finMB + tmplMB;
  const storageP = Math.min((totalMB / STORAGE_LIMIT_MB) * 100, 100);
  const storageBarP = storageP > 0 ? Math.max(storageP, 1.5) : 0;
  const storageCol = storageP > 80 ? "#EF4444" : storageP > 50 ? "#F59E0B" : "#059669";
  const fmtMB = mb => mb < 1 ? `${(mb * 1024).toFixed(0)}KB` : `${mb.toFixed(1)}MB`;

  useEffect(() => {
    const fetch7Days = async () => {
      const now = new Date();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, "0");
      const d = String(now.getDate()).padStart(2, "0");
      const todayStr = `${y}-${m}-${d}`;
      const end = new Date(now); end.setDate(now.getDate() + 6); end.setHours(23, 59, 59);
      const [{ data }, cybozuRes] = await Promise.all([
        supabase
          .from("schedules").select("*")
          .gte("start_at", `${todayStr}T00:00:00`)
          .lte("start_at", end.toISOString())
          .order("start_at"),
        fetch("/api/cybozu-calendar").then(r => r.json()).catch(() => ({ events: [] })),
      ]);
      const local = data || [];
      const remote = (Array.isArray(cybozuRes?.events) ? cybozuRes.events : []).filter((ev) => {
        const key = ev.date_key || toJstDateKey(ev.start_at);
        return key >= todayStr;
      });
      const merged = [...local, ...remote].sort((a, b) => String(a.start_at).localeCompare(String(b.start_at)));
      setWeekSchedules(merged);
      setTodaySchedules(merged.filter(sc => (sc.date_key || toJstDateKey(sc.start_at)) === todayStr));
    };
    fetch7Days();
  }, []);

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlLang = html.lang;
    const prevHtmlTranslate = html.getAttribute("translate");
    const prevBodyTranslate = body.getAttribute("translate");

    html.lang = "ja";
    html.setAttribute("translate", "no");
    body.setAttribute("translate", "no");

    let meta = document.querySelector('meta[name="google"][content="notranslate"]');
    let addedMeta = false;
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "google";
      meta.content = "notranslate";
      document.head.appendChild(meta);
      addedMeta = true;
    }

    return () => {
      html.lang = prevHtmlLang;
      if (prevHtmlTranslate != null) html.setAttribute("translate", prevHtmlTranslate);
      else html.removeAttribute("translate");
      if (prevBodyTranslate != null) body.setAttribute("translate", prevBodyTranslate);
      else body.removeAttribute("translate");
      if (addedMeta) meta.remove();
    };
  }, []);

  useEffect(() => {
    (async () => {
      const applyPosts = (rows) => {
        setBlogPosts(rows.map((p, i) => ({
          id: p.id || p.url || String(i),
          title: p.title,
          url: p.url,
          thumbnail_url: p.thumbnail_url || null,
          published_at: p.published_at,
        })));
      };

      try {
        const res = await fetch("/api/blog-feed");
        if (res.ok) {
          const json = await res.json();
          if (json.posts?.length) {
            applyPosts(json.posts);
            return;
          }
        }
      } catch (_) { /* fall through to Supabase */ }

      const { data, error } = await supabase
        .from("blog_posts")
        .select("id, title, url, thumbnail_url, published_at")
        .order("published_at", { ascending: false })
        .order("sort_order", { ascending: true })
        .limit(3);
      if (!error && data?.length) applyPosts(data);
    })();
  }, []);

  function getDayKey(offset = 0) {
    const d = new Date(); d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function getScForDay(offset) {
    const key = getDayKey(offset);
    return weekSchedules.filter(sc => (sc.date_key || toJstDateKey(sc.start_at)) === key);
  }

  const formatTime = (isoStr) => {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };

  const formatTimeRange = (sc) => {
    if (sc.all_day) return "終日";
    const s = formatTime(sc.start_at);
    const e = sc.end_at ? formatTime(sc.end_at) : "";
    return e ? `${s}-${e}` : s;
  };

  const refreshCalls = async () => {
    setRefreshing(true);
    const { data } = await supabase.from("calls").select("*").order("received_at", { ascending: false });
    if (data) setCalls(data);
    setRefreshing(false);
  };

  const fetchMails = async (isRefresh = false) => {
    if (isRefresh) setMailRefreshing(true);
    else setMailLoading(true);
    setMailError("");
    try {
      const res = await fetch("/api/mail-feed?limit=5&offset=0");
      const json = await res.json();
      if (json.error && !json.mails?.length) {
        setMails([]);
        setMailTotal(0);
        setMailError("メールを取得できませんでした");
      } else {
        setMails(json.mails || []);
        setMailTotal(json.total ?? (json.mails?.length || 0));
        if (!json.mails?.length && json.error) {
          setMailError("メールを取得できませんでした");
        }
      }
    } catch (_) {
      setMails([]);
      setMailTotal(0);
      setMailError("メールを取得できませんでした");
    } finally {
      setMailLoading(false);
      setMailRefreshing(false);
    }
  };

  const loadMoreMails = async () => {
    setMailLoadingMore(true);
    try {
      const res = await fetch(`/api/mail-feed?limit=5&offset=${mails.length}`);
      const json = await res.json();
      if (json.mails?.length) {
        setMails(prev => [...prev, ...json.mails]);
      }
      if (json.total != null) setMailTotal(json.total);
    } catch (_) {
      /* keep current list */
    } finally {
      setMailLoadingMore(false);
    }
  };

  const openMailDetail = async (mail) => {
    setMailDetail({ ...mail, body: "" });
    setMailDetailLoading(true);
    try {
      const res = await fetch(`/api/mail-feed?full=true&uid=${mail.uid}`);
      const json = await res.json();
      if (json.mail) setMailDetail(json.mail);
      else setMailDetail(prev => prev ? { ...prev, body: "本文を取得できませんでした" } : null);
    } catch (_) {
      setMailDetail(prev => prev ? { ...prev, body: "本文を取得できませんでした" } : null);
    } finally {
      setMailDetailLoading(false);
    }
  };

  useEffect(() => {
    fetchMails();
  }, []);

  const loadPw = async () => {
    if (pwLoaded) return savedPw;
    const { data } = await supabase.from("home_settings").select("value").eq("id", "finance_password").single();
    const pw = data?.value?.password || null;
    setSavedPw(pw); setPwLoaded(true); return pw;
  };

  const handleFinanceClick = async () => {
    const pw = await loadPw();
    if (!pw || finUnlocked) { nav("finance"); }
    else { setPwModal(true); setPwInput(""); setPwErr(""); }
  };

  const handleAiKnowledgeClick = async () => {
    const pw = await loadPw();
    if (!pw || finUnlocked) { nav("aiknowledge"); }
    else { setAkPwModal(true); setAkPwInput(""); setAkPwErr(""); }
  };

  const handleUnlock = () => {
    if (pwInput === savedPw) { setFinUnlocked(true); setPwModal(false); setPwInput(""); nav("finance"); }
    else setPwErr("パスワードが違います");
  };

  const handleAkUnlock = () => {
    if (akPwInput === savedPw) { setFinUnlocked(true); setAkPwModal(false); setAkPwInput(""); nav("aiknowledge"); }
    else setAkPwErr("パスワードが違います");
  };

  const openChatGPT = () => {
    window.location.href = "chatgpt://";
    setTimeout(() => { window.open("https://chatgpt.com", "_blank"); }, 1500);
  };

  const openMailInbox = () => {
    const ua = navigator.userAgent || "";
    const isIOS = /iPad|iPhone|iPod/.test(ua);
    const isAndroid = /Android/.test(ua);
    let appOpened = false;

    const onVisibilityChange = () => {
      if (document.hidden) appOpened = true;
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    const cleanup = () => document.removeEventListener("visibilitychange", onVisibilityChange);

    const tryFallback = (url) => {
      setTimeout(() => {
        cleanup();
        if (!appOpened && !document.hidden) {
          window.location.href = url;
        }
      }, 800);
    };

    if (isIOS) {
      window.location.href = "ms-outlook://emails/inbox";
      tryFallback("message://");
      return;
    }

    if (isAndroid) {
      window.location.href = "ms-outlook://emails/inbox";
      tryFallback("intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.APP_EMAIL;end");
      return;
    }

    window.location.href = "ms-outlook://emails/inbox";
    setTimeout(() => {
      cleanup();
      if (!appOpened && !document.hidden) {
        window.open("https://outlook.office.com/mail/inbox", "_blank");
      }
    }, 1500);
  };

  const openAiAssist = (mode, context) => {
    setAiAssist({ mode, context });
  };

  const handleTileClick = (t) => {
    if (t.key === "chatgpt") { openChatGPT(); return; }
    if (t.key === "report") { window.open("/report.html", "_blank"); return; }
    if (t.key === "proposal") { window.location.assign("/proposal.html"); return; }
    if (t.key === "finance") { handleFinanceClick(); return; }
    nav(t.key);
  };

  const drawerNav = (action) => {
    setDrawerOpen(false);
    action();
  };

  const handleTouchStart = (e) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const HOME_PAGE_COUNT = 3;
  const HOME_PAGE_INDEX = 1;
  const SCHEDULE_PAGE_INDEX = 0;
  const handleTouchEnd = (e) => {
    if (touchStartX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    const dy = e.changedTouches[0].clientY - touchStartY.current;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 50) {
      if (dx < 0) {
        if (currentPage < HOME_PAGE_COUNT - 1) setCurrentPage(p => p + 1);
        else window.dispatchEvent(new CustomEvent("igumi-swipe-edge", { detail: "next" }));
      } else if (dx > 0) {
        if (currentPage > 0) setCurrentPage(p => p - 1);
        else window.dispatchEvent(new CustomEvent("igumi-swipe-edge", { detail: "prev" }));
      }
    }
    touchStartX.current = null;
    touchStartY.current = null;
  };

  const IgumiHeader = () => (
    <div style={{ background: NAVY, color: "#fff", position: "sticky", top: 0, zIndex: 50 }}>
      <div style={{ padding: "14px 16px 10px", display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 900, fontSize: 22, letterSpacing: 0.5, lineHeight: 1.1 }}>IGUMI OS</div>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.65)", marginTop: 3 }}>{cust.name || "株式会社IGUMI"}</div>
        </div>
        {weather && (
          <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 13, color: "rgba(255,255,255,0.9)" }}>
            <span>{weather.icon}</span>
            <span style={{ fontWeight: 700 }}>{weather.temp}°C</span>
          </div>
        )}
        <button onClick={() => nav("calls")} style={{ position: "relative", background: "rgba(255,255,255,0.12)", border: "none", color: "#fff", borderRadius: 10, padding: "8px 10px", fontSize: 18, cursor: "pointer", lineHeight: 1 }}>
          🔔
          {pendingCallsCount > 0 && (
            <span style={{ position: "absolute", top: 2, right: 2, minWidth: 16, height: 16, borderRadius: 8, background: "#ef4444", color: "#fff", fontSize: 10, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 4px" }}>
              {pendingCallsCount > 9 ? "9+" : pendingCallsCount}
            </span>
          )}
        </button>
        <button onClick={() => setDrawerOpen(true)} style={{ background: "rgba(255,255,255,0.12)", border: "none", color: "#fff", borderRadius: 10, padding: "8px 10px", fontSize: 18, cursor: "pointer", lineHeight: 1 }}>☰</button>
      </div>
      <div style={{ padding: "0 16px 10px", fontSize: 11, color: "rgba(255,255,255,0.6)" }}>
        {todayLabel} · 案件 {activePjsAll.length}件 · 未対応電話 {pendingCallsCount}件
      </div>
    </div>
  );

  const ScheduleCalendar = () => {
    const WD_JP = ["日", "月", "火", "水", "木", "金", "土"];
    const days = [0, 1, 2, 3].map(i => {
      const d = new Date(); d.setDate(d.getDate() + calBase + i);
      return d;
    });
    return (
      <div style={{ background: "#fff", borderRadius: 16, marginBottom: 16, boxShadow: "0 2px 12px rgba(0,0,0,0.08)", overflow: "hidden" }}>
        <div style={{ background: SCHEDULE_BLUE, padding: "9px 12px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ color: "#fff", fontWeight: 800, fontSize: 14 }}>📅 スケジュール</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <button onClick={() => setCalBase(b => Math.max(0, b - 4))} disabled={calBase === 0}
              style={{ background: "rgba(255,255,255,0.2)", border: "none", color: calBase === 0 ? "rgba(255,255,255,0.3)" : "#fff", borderRadius: 5, padding: "2px 8px", fontSize: 12, cursor: calBase === 0 ? "default" : "pointer" }}>◀</button>
            <button onClick={() => setCalBase(b => b + 4)}
              style={{ background: "rgba(255,255,255,0.2)", border: "none", color: "#fff", borderRadius: 5, padding: "2px 8px", fontSize: 12, cursor: "pointer" }}>▶</button>
            <button onClick={() => nav("schedule")} style={{ background: "rgba(255,255,255,0.2)", border: "none", color: "#fff", borderRadius: 5, padding: "2px 8px", fontSize: 11, cursor: "pointer" }}>全て →</button>
            <button onClick={() => nav("schedule")} style={{ background: "#fff", border: "none", color: SCHEDULE_BLUE, borderRadius: 5, padding: "2px 8px", fontSize: 11, cursor: "pointer", fontWeight: 700 }}>＋</button>
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr" }}>
          {days.map((d, i) => {
            const offset = calBase + i;
            const isToday = offset === 0;
            const isSun = d.getDay() === 0;
            const isSat = d.getDay() === 6;
            const daySchs = getScForDay(offset);
            return (
              <div key={i} style={{ borderRight: i < 3 ? "1px solid #e5e7eb" : "none" }}>
                <div style={{ textAlign: "center", padding: "6px 2px", borderBottom: "1px solid #e5e7eb", background: isToday ? "#eff6ff" : "#f8fafc" }}>
                  <div style={{ fontSize: 9, color: isSun ? "#dc2626" : isSat ? "#2563eb" : "#6b7280", fontWeight: 600 }}>{WD_JP[d.getDay()]}</div>
                  <div style={{ width: 22, height: 22, borderRadius: "50%", margin: "2px auto", background: isToday ? SCHEDULE_BLUE : "transparent", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: isToday ? "#fff" : isSun ? "#dc2626" : isSat ? "#2563eb" : "#1f2937" }}>{d.getDate()}</span>
                  </div>
                </div>
                <div style={{ padding: "0", maxHeight: 220, overflowY: "auto", background: isSun ? "#fff5f5" : isSat ? "#f0f7ff" : "#fff" }}>
                  {daySchs.map((sc) => {
                    const raw = String(sc.title || "");
                    const prefixes = ["現調", "調査", "工事", "報告済", "他社", "休み", "事務", "その他", "外出", "打ち合わせ", "緊急当番"];
                    let cat = sc.category || "その他";
                    let title = raw;
                    for (const p of prefixes) {
                      if (raw.startsWith(p + ":") || raw.startsWith(p + "：")) {
                        cat = p === "報告済" ? "工事" : p;
                        title = raw.slice(p.length + 1).trim();
                        break;
                      }
                    }
                    const color = CAT_COLOR_MAP[cat] || getCatColor(sc);
                    const fmtT = (iso) => {
                      if (!iso) return "";
                      const d = new Date(iso);
                      if (Number.isNaN(d.getTime())) return "";
                      const parts = new Intl.DateTimeFormat("en-GB", {
                        timeZone: "Asia/Tokyo", hour: "numeric", minute: "2-digit", hour12: false,
                      }).formatToParts(d);
                      const h = parts.find((p) => p.type === "hour")?.value?.replace(/^0/, "") || "0";
                      const m = parts.find((p) => p.type === "minute")?.value || "00";
                      return `${h}:${m}`;
                    };
                    return (
                      <div key={sc.id} onClick={() => setDetailSc(sc)}
                        style={{ borderBottom: "1px solid #e8e8e8", padding: "4px 3px 5px", cursor: "pointer", background: cat === "休み" ? "#fff1f2" : "transparent" }}>
                        {!sc.all_day && (
                          <div style={{ fontSize: 8, color: "#222", fontWeight: 600, lineHeight: 1.2, marginBottom: 2 }}>
                            {(() => {
                              const t = fmtT(sc.start_at);
                              const e = sc.end_at ? fmtT(sc.end_at) : "";
                              return e && e !== t ? `${t}-${e}` : t;
                            })()}
                          </div>
                        )}
                        <div style={{ display: "flex", gap: 3, flexWrap: "wrap", alignItems: "flex-start" }}>
                          <span style={{ background: color, color: "#fff", borderRadius: 2, padding: "0 4px", fontSize: 8, fontWeight: 800, flexShrink: 0, lineHeight: 1.5 }}>{cat}</span>
                          <span style={{ fontSize: 9, color: "#2563eb", fontWeight: 700, lineHeight: 1.35, wordBreak: "break-all", textDecoration: "underline", textUnderlineOffset: 1 }}>{title || raw}</span>
                        </div>
                      </div>
                    );
                  })}
                  <button onClick={() => nav("schedule")} style={{ width: "100%", background: "none", border: "none", borderTop: "1px solid #e8e8e8", color: "#22c55e", fontSize: 14, padding: "3px 0", cursor: "pointer", fontWeight: 700 }}>＋</button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const FeatureCard = ({ icon, title, desc, bg, accent, onCardClick, pills, extraLink }) => (
    <div onClick={onCardClick} style={{ background: bg, borderRadius: 14, padding: "14px 16px", marginBottom: 10, cursor: "pointer", boxShadow: "0 2px 8px rgba(0,0,0,0.04)", borderLeft: `4px solid ${accent}` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
        <span style={{ fontSize: 26 }}>{icon}</span>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 800, fontSize: 15, color: "#1f2937" }}>{title}</div>
          <div style={{ fontSize: 11, color: "#6b7280", marginTop: 2 }}>{desc}</div>
        </div>
        <span style={{ fontSize: 18, color: "#9ca3af" }}>›</span>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        {pills}
        {extraLink}
      </div>
    </div>
  );

  const SideDrawer = () => {
    if (!drawerOpen) return null;
    const sectionTitle = { fontSize: 10, fontWeight: 800, color: "rgba(255,255,255,0.45)", letterSpacing: 1, marginBottom: 8, marginTop: 16, textTransform: "uppercase" };
    const item = (label, action, extra) => (
      <button key={label} onClick={action} style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "11px 4px", background: "none", border: "none", borderBottom: "1px solid rgba(255,255,255,0.08)", color: "#fff", fontSize: 14, fontWeight: 600, cursor: "pointer", textAlign: "left" }}>
        <span style={{ flex: 1 }}>{label}</span>
        {extra}
        <span style={{ color: "rgba(255,255,255,0.35)", fontSize: 12 }}>›</span>
      </button>
    );
    return (
      <>
        <div onClick={() => setDrawerOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 300 }} />
        <div style={{ position: "fixed", top: 0, right: 0, bottom: 0, width: 280, background: NAVY, zIndex: 301, overflowY: "auto", padding: "20px 18px 40px", boxShadow: "-4px 0 24px rgba(0,0,0,0.2)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <div style={{ fontWeight: 900, fontSize: 18, color: "#fff" }}>メニュー</div>
            <button onClick={() => setDrawerOpen(false)} style={{ background: "rgba(255,255,255,0.12)", border: "none", color: "#fff", borderRadius: 8, width: 32, height: 32, fontSize: 16, cursor: "pointer" }}>✕</button>
          </div>
          <div style={sectionTitle}>メインメニュー</div>
          {item("🏠 ホーム", () => drawerNav(() => setCurrentPage(HOME_PAGE_INDEX)))}
          {item("📅 スケジュール", () => drawerNav(() => setCurrentPage(SCHEDULE_PAGE_INDEX)))}
          {item("📸 報告書作成", () => drawerNav(() => window.open("/report.html", "_blank")))}
          {item("📝 見積書作成", () => drawerNav(() => nav("estimate")))}
          {item("📋 案件", () => drawerNav(() => nav("projects")))}
          {item("✅ タスク", () => drawerNav(() => nav("tasks")))}
          {item("🏢 取引先", () => drawerNav(() => nav("companies")))}
          {item("📌 掲示板", () => drawerNav(() => nav("board")))}
          {item("📞 電話受付", () => drawerNav(() => nav("calls")))}
          {item("📦 報告書保管箱", () => drawerNav(() => nav("reports")))}
          <div style={sectionTitle}>外部ツール・サービス</div>
          {item("📧 メール", () => drawerNav(() => window.open("https://mail.google.com", "_blank")))}
          {item("🏗 コンクルー", () => drawerNav(() => window.open("https://conkuru.jp", "_blank")))}
          {item("💰 freee会計", () => drawerNav(() => window.open("https://secure.freee.co.jp", "_blank")))}
          {item("📁 Google Drive", () => drawerNav(() => window.open("https://drive.google.com", "_blank")))}
          {item("📅 Googleカレンダー", () => drawerNav(() => window.open("https://calendar.google.com", "_blank")))}
          <div style={sectionTitle}>社内限定</div>
          {item("🔒 財務/書類", () => drawerNav(() => handleFinanceClick()), savedPw ? <span style={{ fontSize: 12 }}>{finUnlocked ? "🔓" : "🔒"}</span> : null)}
          {item("🔒 AIナレッジ", () => drawerNav(() => handleAiKnowledgeClick()), savedPw ? <span style={{ fontSize: 12 }}>{finUnlocked ? "🔓" : "🔒"}</span> : null)}
          <div style={sectionTitle}>設定・その他</div>
          {item("🤖 AI補助", () => drawerNav(() => nav("ai")))}
          {item("🎣 釣り情報", () => drawerNav(() => nav("fishing")))}
          {item("⚓ ベルーガ", () => drawerNav(() => nav("beluga")))}
          {item("📗 使い方", () => drawerNav(() => nav("usermanual")))}
          {item("⚙️ 設定", () => drawerNav(() => nav("settings")))}
        </div>
      </>
    );
  };

  const ScheduleSwipePage = () => (
    <div style={{ padding: "16px 16px 30px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, fontSize: 12, fontWeight: 600 }}>
        <span style={{ flex: 1 }} />
        <button onClick={() => setCurrentPage(HOME_PAGE_INDEX)} style={{ background: "none", border: "none", color: "#64748B", fontSize: 12, fontWeight: 600, cursor: "pointer", padding: 0 }}>ホームへ →</button>
      </div>
      <ScheduleCalendar />
      {todaySchedules.length > 0 && (
        <div style={{ marginTop: 4 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#374151", marginBottom: 8 }}>今日の予定</div>
          <div style={{ background: "#fff", borderRadius: 14, overflow: "hidden", boxShadow: "0 2px 8px rgba(0,0,0,0.06)" }}>
            {todaySchedules.map((sc, i) => (
              <div key={sc.id} onClick={() => setDetailSc(sc)}
                style={{ padding: "12px 14px", borderBottom: i < todaySchedules.length - 1 ? "1px solid #F3F4F6" : "none", cursor: "pointer", display: "flex", gap: 10, alignItems: "flex-start" }}>
                <div style={{ width: 4, alignSelf: "stretch", borderRadius: 2, background: getCatColor(sc), flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 2 }}>
                    <span style={{ background: getCatColor(sc), color: "#fff", borderRadius: 4, padding: "1px 6px", fontSize: 10, fontWeight: 700 }}>{sc.source === "cybozu" ? "サイボウズ" : sc.category}</span>
                    {!sc.all_day && (
                      <span style={{ fontSize: 11, color: "#6b7280", fontWeight: 600 }}>
                        {formatTime(sc.start_at)}{sc.end_at ? `–${formatTime(sc.end_at)}` : ""}
                      </span>
                    )}
                    {sc.all_day && <span style={{ fontSize: 11, color: "#6b7280", fontWeight: 600 }}>終日</span>}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 14, color: "#1f2937" }}>{sc.title}</div>
                  {sc.assignees?.[0] && <div style={{ fontSize: 11, color: "#9CA3AF", marginTop: 2 }}>{sc.assignees[0]}</div>}
                </div>
                <span style={{ color: "#9ca3af", fontSize: 14 }}>›</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <button
        onClick={() => nav("schedule")}
        style={{ width: "100%", marginTop: 16, padding: "14px 0", background: SCHEDULE_BLUE, color: "#fff", border: "none", borderRadius: 12, fontSize: 14, fontWeight: 800, cursor: "pointer", boxShadow: "0 4px 12px rgba(26,86,160,0.25)" }}
      >
        📅 スケジュールを詳しく見る・編集する
      </button>
    </div>
  );

  // ノート見積作成のカードは、一旦非表示(2026-11-30 虎生の指示)。コードは残してあるので、戻すときは true にする
  const SHOW_NOTE_QUOTE_CARD = false;

  const NewHomePage = () => (
    <div style={{ padding: "16px 16px 30px" }}>
      <FeatureCard
        icon="📸" title="報告書作成" desc="現場の記録を作成・管理します" bg="#e8f7f0" accent="#22a06b"
        onCardClick={() => window.open("/report.html", "_blank")}
        pills={[
          <Pill key="m" onClick={() => openAiAssist("mentor", "report")}>🧭 AIメンター</Pill>,
          <Pill key="r" onClick={() => openAiAssist("review", "report")}>🛡️ AIレビュー</Pill>,
        ]}
        extraLink={
          <button
            key="archive"
            onClick={(e) => { e.stopPropagation(); nav("reports"); }}
            style={{ padding: "5px 10px", borderRadius: 20, border: "1px solid rgba(0,0,0,0.08)", background: "rgba(255,255,255,0.85)", fontSize: 11, fontWeight: 700, color: "#1a56a0", cursor: "pointer", whiteSpace: "nowrap" }}
          >
            📦 保管箱
          </button>
        }
      />
      <FeatureCard
        icon="📝" title="見積書作成" desc="見積書の作成・管理を行います" bg="#fef3e8" accent="#e8862e"
        onCardClick={() => nav("estimate")}
        pills={[
          <Pill key="m" onClick={() => openAiAssist("mentor", "estimate")}>🧭 AIメンター</Pill>,
          <Pill key="r" onClick={() => openAiAssist("review", "estimate")}>🛡️ AIレビュー</Pill>,
        ]}
      />
      {SHOW_NOTE_QUOTE_CARD && (
        <FeatureCard
          icon="📝" title="ノート見積作成" desc="現調ノートを貼ると、見積の下書きを作ります(AI)" bg="#fdf1e7" accent="#E07B39"
          onCardClick={() => nav("noteQuote")}
          pills={[
            <Pill key="n" onClick={() => nav("noteQuote")}>📋 ノートを貼る</Pill>,
          ]}
        />
      )}
      <FeatureCard
        icon="🔧" title="復旧工事の概算 🚧作成中" desc="作成中です。まだ使わないでください" bg="#fdf6e7" accent="#D97706"
        onCardClick={() => nav("gaisan")}
        pills={[
          <Pill key="o" onClick={() => nav("gaisan")}>💰 概算を出す</Pill>,
        ]}
      />
      <FeatureCard
        icon="🛡️" title="保険・車両" desc="事故のときの連絡先・保険証券の控え・車の情報" bg="#e6f4f7" accent="#0E7490"
        onCardClick={() => nav("insurance")}
        pills={[
          <Pill key="i" onClick={() => nav("insurance")}>🚨 事故のときはこちら</Pill>,
        ]}
      />
      <FeatureCard
        icon="🏠" title="ホームページ" desc="公式サイトを見る" bg="#f0ecfa" accent="#7c5cd6"
        onCardClick={() => window.open(HOMEPAGE_URL, "_blank")}
        pills={[
          <Pill key="l" onClick={() => window.open(HOMEPAGE_URL, "_blank")}>ホームページを見る</Pill>,
        ]}
      />

      {blogPosts.length > 0 && (
        <div style={{ marginBottom: 18 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#374151" }}>最新のブログ記事</div>
            <button onClick={() => window.open(BLOG_LIST_URL, "_blank")} style={{ fontSize: 11, color: "#6366F1", background: "none", border: "none", cursor: "pointer", fontWeight: 600 }}>すべて見る →</button>
          </div>
          <div style={{ background: "#fff", borderRadius: 14, overflow: "hidden", boxShadow: "0 2px 8px rgba(0,0,0,0.06)" }}>
            {blogPosts.map((post, i) => (
              <div key={post.id} onClick={() => window.open(post.url, "_blank")} style={{ padding: "12px 16px", borderBottom: i < blogPosts.length - 1 ? "1px solid #F3F4F6" : "none", cursor: "pointer", display: "flex", alignItems: "center", gap: 12 }}>
                <div style={{ width: 86, height: 64, borderRadius: 8, overflow: "hidden", flexShrink: 0, background: "#e5e7eb" }}>
                  {post.thumbnail_url ? (
                    <img src={post.thumbnail_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                  ) : null}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13, color: "#1F2937", overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{post.title}</div>
                  <div style={{ fontSize: 11, color: "#9CA3AF", marginTop: 4 }}>{fmtBlogDate(post.published_at)}</div>
                </div>
                <div style={{ fontSize: 12, color: "#9CA3AF", flexShrink: 0 }}>›</div>
              </div>
            ))}
          </div>
        </div>
      )}

    </div>
  );

  const OldHomePage = () => (
    <div style={{ padding: "14px 14px 30px" }}>
      {calls && calls.length > 0 && (
        <div style={{ background: "linear-gradient(135deg, #1e3a5f, #2563eb)", borderRadius: 14, padding: "14px 18px", marginBottom: 16, boxShadow: "0 4px 12px rgba(37,99,235,0.25)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <div onClick={() => nav("calls")} style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", flex: 1 }}>
              <span style={{ fontSize: 20 }}>📞</span>
              <span style={{ color: "#fff", fontWeight: 800, fontSize: 15 }}>電話受付案件</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button onClick={refreshCalls} style={{ background: "rgba(255,255,255,0.15)", border: "none", color: "#fff", borderRadius: 8, padding: "4px 10px", fontSize: 14, cursor: "pointer" }}>{refreshing ? "⏳" : "🔄"}</button>
              <span onClick={() => nav("calls")} style={{ color: "rgba(255,255,255,0.6)", fontSize: 12, cursor: "pointer" }}>一覧を見る →</span>
            </div>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            {[
              { label: "未対応", color: "#ef4444", bg: "rgba(239,68,68,0.15)", count: calls.filter(c => c.status === "未対応").length },
              { label: "対応中", color: "#f59e0b", bg: "rgba(245,158,11,0.15)", count: calls.filter(c => c.status === "対応中").length },
              { label: "完了", color: "#10b981", bg: "rgba(16,185,129,0.15)", count: calls.filter(c => c.status === "完了").length },
            ].map(s => (
              <div key={s.label} style={{ flex: 1, background: s.bg, borderRadius: 10, padding: "8px 0", textAlign: "center" }}>
                <div style={{ fontSize: 20, fontWeight: 900, color: s.color }}>{s.count}</div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.7)", marginTop: 2 }}>{s.label}</div>
              </div>
            ))}
          </div>
          {calls.filter(c => c.status === "未対応").length > 0 && (
            <div onClick={() => nav("calls")} style={{ marginTop: 10, background: "rgba(239,68,68,0.1)", borderRadius: 8, padding: "8px 12px", cursor: "pointer" }}>
              {calls.filter(c => c.status === "未対応").slice(0, 1).map(c => (
                <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 11, background: "#ef4444", color: "#fff", borderRadius: 4, padding: "1px 6px", fontWeight: 700 }}>🔴 未対応</span>
                  <span style={{ fontSize: 12, color: "rgba(255,255,255,0.9)", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.company_name}｜{c.property_name}｜{c.ai_summary}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div style={{ background: "linear-gradient(135deg, #1e3a5f, #2563eb)", borderRadius: 14, padding: "14px 18px", marginBottom: 16, boxShadow: "0 4px 12px rgba(37,99,235,0.25)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1 }}>
            <span style={{ fontSize: 20 }}>📧</span>
            <span style={{ color: "#fff", fontWeight: 800, fontSize: 15 }}>メール</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button onClick={() => fetchMails(true)} style={{ background: "rgba(255,255,255,0.15)", border: "none", color: "#fff", borderRadius: 8, padding: "4px 10px", fontSize: 14, cursor: "pointer" }}>{mailRefreshing ? "⏳" : "🔄"}</button>
            <button onClick={openMailInbox} style={{ background: "rgba(255,255,255,0.15)", border: "none", color: "#fff", borderRadius: 8, padding: "4px 10px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>メールを開く</button>
          </div>
        </div>

        {mailLoading ? (
          <div style={{ color: "rgba(255,255,255,0.8)", fontSize: 13, textAlign: "center", padding: "12px 0" }}>取得中...</div>
        ) : mailError ? (
          <div style={{ color: "rgba(255,255,255,0.8)", fontSize: 13, textAlign: "center", padding: "12px 0" }}>{mailError}</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {mails.map((mail, i) => (
              <div key={mail.uid || `${mail.date}-${mail.subject}-${i}`} onClick={() => openMailDetail(mail)} style={{ background: "rgba(255,255,255,0.1)", borderRadius: 10, padding: "10px 12px", cursor: "pointer" }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{mail.subject}</div>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 4 }}>
                  <span style={{ fontSize: 11, color: "rgba(255,255,255,0.75)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{mail.from}</span>
                  <span style={{ fontSize: 10, color: "rgba(255,255,255,0.55)", flexShrink: 0 }}>{fmtMailDate(mail.date)}</span>
                </div>
                {mail.snippet && (
                  <div style={{ fontSize: 11, color: "rgba(255,255,255,0.65)", marginTop: 6, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", lineHeight: 1.4 }}>{mail.snippet}</div>
                )}
              </div>
            ))}
            {mails.length < mailTotal && (
              <button
                onClick={loadMoreMails}
                disabled={mailLoadingMore}
                style={{ width: "100%", background: "rgba(255,255,255,0.12)", border: "none", color: "#fff", borderRadius: 10, padding: "10px 0", fontSize: 12, fontWeight: 700, cursor: mailLoadingMore ? "default" : "pointer", opacity: mailLoadingMore ? 0.7 : 1 }}
              >
                {mailLoadingMore ? "読み込み中..." : "もっと見る"}
              </button>
            )}
          </div>
        )}
      </div>

      {boardPosts.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#9CA3AF" }}>📣 社内掲示板</div>
            <button onClick={() => nav("board")} style={{ fontSize: 11, color: cust.c1, background: "none", border: "none", cursor: "pointer", fontWeight: 700 }}>すべて見る →</button>
          </div>
          <div style={{ background: "#fff", borderRadius: 14, overflow: "hidden", boxShadow: "0 2px 8px rgba(0,0,0,0.07)" }}>
            {boardPosts.slice(0, 3).map((post, i) => {
              const CAT_COLOR = { "業務連絡": "#1D4ED8", "スケジュール": "#166534", "緊急連絡": "#DC2626", "その他": "#374151" };
              const CAT_BG = { "業務連絡": "#EFF6FF", "スケジュール": "#F0FDF4", "緊急連絡": "#FEF2F2", "その他": "#F9FAFB" };
              return (
                <div key={post.id} onClick={() => nav("board")} style={{ padding: "12px 16px", borderBottom: i < Math.min(boardPosts.length, 3) - 1 ? "1px solid #F3F4F6" : "none", cursor: "pointer" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                    <span style={{ background: CAT_BG[post.category] || "#F9FAFB", color: CAT_COLOR[post.category] || "#374151", borderRadius: 6, padding: "1px 7px", fontSize: 10, fontWeight: 700 }}>{post.category}</span>
                    <span style={{ fontSize: 11, color: "#9CA3AF" }}>{post.author}</span>
                  </div>
                  <div style={{ fontSize: 13, color: "#1F2937", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{post.content}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "#9CA3AF" }}>DB一覧</div>
        <button onClick={() => { if (tileEdit) { saveTileConf(tileConf); } setTileEdit(!tileEdit); }} style={{ fontSize: 11, fontWeight: 700, color: tileEdit ? "#E07B39" : "#9CA3AF", background: "none", border: "none", cursor: "pointer" }}>
          {tileEdit ? "✅ 完了" : "✏️ 並び替え・編集"}
        </button>
      </div>

      {!tileEdit && (
        <div style={{ background: "#fff", borderRadius: 14, overflow: "hidden", boxShadow: "0 2px 8px rgba(0,0,0,0.07)", marginBottom: 20 }}>
          {tiles.filter(t => t.visible).map((t, i, arr) => (
            <button key={t.key} onClick={() => handleTileClick(t)}
              style={{ width: "100%", display: "flex", alignItems: "center", gap: 14, padding: "13px 18px", background: "none", border: "none", borderBottom: i < arr.length - 1 ? "1px solid #F3F4F6" : "none", cursor: "pointer", textAlign: "left" }}>
              <div style={{ width: 4, height: 36, borderRadius: 2, background: t.color, flexShrink: 0 }} />
              {t.key === "linesettings" ? <LineIcon size={22} /> : <span style={{ fontSize: 22, flexShrink: 0 }}>{t.icon}</span>}
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: "#1F2937", display: "flex", alignItems: "center", gap: 6 }}>
                  {t.label}
                  {t.key === "finance" && savedPw && <span style={{ fontSize: 12 }}>{finUnlocked ? "🔓" : "🔒"}</span>}
                </div>
                <div style={{ fontSize: 11, color: "#9CA3AF", marginTop: 1 }}>{t.sub}</div>
              </div>
              <div style={{ fontSize: 14, color: "#D1D5DB" }}>›</div>
            </button>
          ))}
        </div>
      )}

      {tileEdit && (
        <div style={{ background: "#fff", borderRadius: 14, overflow: "hidden", boxShadow: "0 2px 8px rgba(0,0,0,0.07)", marginBottom: 20 }}>
          {tiles.map((t, i) => (
            <div key={t.key} style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 16px", borderBottom: i < tiles.length - 1 ? "1px solid #F3F4F6" : "none", opacity: t.visible ? 1 : 0.45 }}>
              <div style={{ width: 4, height: 32, borderRadius: 2, background: t.color, flexShrink: 0 }} />
              {t.key === "linesettings" ? <LineIcon size={20} /> : <span style={{ fontSize: 20, flexShrink: 0 }}>{t.icon}</span>}
              <div style={{ flex: 1, fontWeight: 700, fontSize: 13, color: "#1F2937" }}>{t.label}</div>
              <div style={{ display: "flex", gap: 4 }}>
                <button onClick={() => { const pi = tileConf.findIndex(x => x.key === t.key); if (pi > 0) { const n = [...tileConf]; [n[pi], n[pi - 1]] = [n[pi - 1], n[pi]]; saveTileConf(n); } }} style={{ background: "#F3F4F6", border: "none", borderRadius: 4, padding: "3px 8px", fontSize: 12, cursor: "pointer" }}>↑</button>
                <button onClick={() => { const pi = tileConf.findIndex(x => x.key === t.key); if (pi < tileConf.length - 1) { const n = [...tileConf]; [n[pi], n[pi + 1]] = [n[pi + 1], n[pi]]; saveTileConf(n); } }} style={{ background: "#F3F4F6", border: "none", borderRadius: 4, padding: "3px 8px", fontSize: 12, cursor: "pointer" }}>↓</button>
                <button onClick={() => setEditTile({ ...t })} style={{ background: "#EFF6FF", border: "none", borderRadius: 4, padding: "3px 8px", fontSize: 11, color: "#1A3A5C", cursor: "pointer" }}>✏️</button>
                <button onClick={() => saveTileConf(tileConf.map(x => x.key === t.key ? { ...x, visible: !x.visible } : x))} style={{ background: t.visible ? "#FEF2F2" : "#F0FDF4", border: "none", borderRadius: 4, padding: "3px 8px", fontSize: 11, cursor: "pointer" }}>{t.visible ? "🙈" : "👁"}</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={{ marginTop: 24 }}>
        <button onClick={() => setShowStorage(p => !p)} style={{ width: "100%", background: "none", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "8px 0" }}>
          <span style={{ fontSize: 11, color: "#C4C4C4" }}>📦 Storage {fmtMB(totalMB)} / 100GB</span>
          <span style={{ fontSize: 10, color: "#C4C4C4" }}>{showStorage ? "▲" : "▼"}</span>
        </button>
        {showStorage && (
          <div style={{ background: "#fff", borderRadius: 12, padding: "12px 16px", boxShadow: "0 2px 8px rgba(0,0,0,0.06)", marginTop: 4 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: "#374151" }}>ストレージ使用量</span>
              <span style={{ fontSize: 12, fontWeight: 700, color: storageCol }}>{storageP.toFixed(1)}%</span>
            </div>
            <div style={{ background: "#E5E7EB", borderRadius: 4, height: 8, overflow: "hidden", marginBottom: 10 }}>
              <div style={{ width: `${storageBarP}%`, height: "100%", background: storageCol, borderRadius: 4, transition: "width 0.5s" }} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#6B7280" }}>
              <span>📂 財務　{fmtMB(finMB)}</span>
              <span>📋 雛形　{fmtMB(tmplMB)}</span>
            </div>
            <div style={{ textAlign: "center", marginTop: 8, fontSize: 11, color: "#9CA3AF" }}>合計 {fmtMB(totalMB)} / 100GB</div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div translate="no" className="notranslate" style={{ fontFamily: "'Hiragino Sans','Yu Gothic',sans-serif", background: currentPage === HOME_PAGE_INDEX ? BG : "#F0F4F8", minHeight: "100vh", ...pp }}>
      {isPC && (cust.showSidebar !== false) && <PCSidebar cust={cust} tileConf={tileConf} pjs={pjs} cos={cos} pending={pending} page="home" nav={nav} setModal={setModal} setEc={setEc} SB_W={SB_W} submittedQuotes={submittedQuotes} />}
      {isPC && (cust.showRightPanel !== false) && <PCRightPanel rpOpen={rpOpen} setRpOpen={setRpOpen} pjs={pjs} tks={tks} finFiles={finFiles} tmplFiles={tmplFiles} fishWeather={fishWeather} nav={nav} setAiInput={() => {}} RP_W={RP_W} wonQuotes={wonQuotes} submittedQuotes={submittedQuotes} />}
      {(cust.showLauncher !== false) && <FloatLauncher links={links} isPC={isPC} nav={nav} />}

      {!isPC && <IgumiHeader />}

      <div onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd} style={{ overflow: "hidden", position: "relative" }}>
        <div style={{ display: "flex", transform: `translateX(-${currentPage * 100}%)`, transition: "transform 0.3s ease", willChange: "transform" }}>
          <div style={{ minWidth: "100%", width: "100%" }}>
            <ScheduleSwipePage />
          </div>
          <div style={{ minWidth: "100%", width: "100%" }}>
            <NewHomePage />
          </div>
          <div style={{ minWidth: "100%", width: "100%" }}>
            <OldHomePage />
          </div>
        </div>
      </div>

      {isWidePC && currentPage < HOME_PAGE_COUNT - 1 && (
        <button
          onClick={() => setCurrentPage(p => Math.min(HOME_PAGE_COUNT - 1, p + 1))}
          aria-label="次の画面へ"
          style={{
            position: "fixed",
            right: isPC && rpOpen ? (RP_W || 220) + 16 : 20,
            top: "50%",
            transform: "translateY(-50%)",
            zIndex: 90,
            width: 44,
            height: 44,
            borderRadius: "50%",
            border: "none",
            background: "rgba(26,58,92,0.55)",
            color: "#fff",
            fontSize: 18,
            fontWeight: 800,
            cursor: "pointer",
            boxShadow: "0 2px 10px rgba(0,0,0,0.18)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          ▶
        </button>
      )}
      {isWidePC && currentPage > 0 && (
        <button
          onClick={() => setCurrentPage(p => Math.max(0, p - 1))}
          aria-label="前の画面へ"
          style={{
            position: "fixed",
            left: isPC ? (SB_W || 180) + 16 : 20,
            top: "50%",
            transform: "translateY(-50%)",
            zIndex: 90,
            width: 44,
            height: 44,
            borderRadius: "50%",
            border: "none",
            background: "rgba(26,58,92,0.55)",
            color: "#fff",
            fontSize: 18,
            fontWeight: 800,
            cursor: "pointer",
            boxShadow: "0 2px 10px rgba(0,0,0,0.18)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          ◀
        </button>
      )}

      <div style={{ display: "flex", justifyContent: "center", gap: 6, paddingBottom: 16, marginTop: -10, position: "relative", zIndex: 5 }}>
        {Array.from({ length: HOME_PAGE_COUNT }, (_, i) => (
          <div key={i} onClick={() => setCurrentPage(i)} style={{ width: i === currentPage ? 20 : 8, height: 8, borderRadius: 4, background: i === currentPage ? NAVY : "#D1D5DB", cursor: "pointer", transition: "all 0.3s" }} />
        ))}
      </div>

      <SideDrawer />

      {detailSc && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 600, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
          onClick={() => setDetailSc(null)}>
          <div style={{ background: "#fff", borderRadius: 16, width: "100%", maxWidth: 400, boxShadow: "0 20px 60px rgba(0,0,0,0.25)", overflow: "hidden" }}
            onClick={e => e.stopPropagation()}>
            <div style={{ background: getCatColor(detailSc), padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ background: "rgba(255,255,255,0.25)", color: "#fff", borderRadius: 4, padding: "1px 8px", fontSize: 11, fontWeight: 700 }}>{detailSc.category}</span>
                <span style={{ color: "#fff", fontWeight: 700, fontSize: 14 }}>{detailSc.title}</span>
              </div>
              <button onClick={() => setDetailSc(null)} style={{ background: "none", border: "none", color: "#fff", fontSize: 20, cursor: "pointer" }}>✕</button>
            </div>
            <div style={{ padding: 0 }}>
              {[
                { label: "日時", value: detailSc.all_day
                  ? detailSc.start_at?.slice(0, 10)
                  : `${detailSc.start_at?.slice(0, 10)} ${formatTime(detailSc.start_at)}${detailSc.end_at ? ` 〜 ${formatTime(detailSc.end_at)}` : ""}` },
                { label: "記入者", value: detailSc.assignees?.[0] || "―" },
                { label: "対応予定業者", value: detailSc.location?.startsWith("対応：") ? detailSc.location.replace("対応：", "") : "―" },
                { label: "メモ", value: detailSc.memo || "―" },
              ].map((row, i) => (
                <div key={i} style={{ display: "flex", alignItems: "flex-start", borderBottom: "1px solid #f1f5f9", padding: "11px 16px", gap: 12 }}>
                  <div style={{ width: 80, flexShrink: 0, fontSize: 12, fontWeight: 600, color: "#6b7280", paddingTop: 1 }}>{row.label}</div>
                  <div style={{ flex: 1, fontSize: 13, color: "#1f2937", wordBreak: "break-all" }}>{row.value}</div>
                </div>
              ))}
            </div>
            <div style={{ padding: "12px 16px", display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button onClick={() => { setDetailSc(null); nav("schedule"); }}
                style={{ padding: "8px 16px", background: SCHEDULE_BLUE, color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                編集する
              </button>
              <button onClick={() => setDetailSc(null)}
                style={{ padding: "8px 14px", background: "#f1f5f9", color: "#374151", border: "none", borderRadius: 8, fontSize: 13, cursor: "pointer" }}>
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}

      {pwModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 500, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#fff", borderRadius: 16, padding: 24, width: 300, boxSizing: "border-box" }}>
            <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4, color: "#1F2937" }}>🔒 財務・書類管理</div>
            <div style={{ fontSize: 12, color: "#9CA3AF", marginBottom: 16 }}>パスワードを入力してください</div>
            <input type="password" value={pwInput} autoFocus
              onChange={e => { setPwInput(e.target.value); setPwErr(""); }}
              onKeyDown={e => e.key === "Enter" && handleUnlock()}
              placeholder="パスワード"
              style={{ width: "100%", padding: "12px 14px", borderRadius: 10, border: pwErr ? "2px solid #DC2626" : "1.5px solid #E5E7EB", fontSize: 15, boxSizing: "border-box", marginBottom: 4, color: "#1F2937", background: "#fff", outline: "none" }} />
            {pwErr && <div style={{ color: "#DC2626", fontSize: 12, marginBottom: 8 }}>{pwErr}</div>}
            <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
              <button onClick={() => { setPwModal(false); setPwInput(""); setPwErr(""); }} style={{ flex: 1, padding: 12, background: "#F3F4F6", border: "none", borderRadius: 10, fontWeight: 700, cursor: "pointer", color: "#374151" }}>キャンセル</button>
              <button onClick={handleUnlock} style={{ flex: 1, padding: 12, background: NAVY, color: "#fff", border: "none", borderRadius: 10, fontWeight: 800, cursor: "pointer" }}>開く</button>
            </div>
          </div>
        </div>
      )}

      {akPwModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 500, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#fff", borderRadius: 16, padding: 24, width: 300, boxSizing: "border-box" }}>
            <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4, color: "#1F2937" }}>🔒 AIナレッジ管理</div>
            <div style={{ fontSize: 12, color: "#9CA3AF", marginBottom: 16 }}>パスワードを入力してください</div>
            <input type="password" value={akPwInput} autoFocus
              onChange={e => { setAkPwInput(e.target.value); setAkPwErr(""); }}
              onKeyDown={e => e.key === "Enter" && handleAkUnlock()}
              placeholder="パスワード"
              style={{ width: "100%", padding: "12px 14px", borderRadius: 10, border: akPwErr ? "2px solid #DC2626" : "1.5px solid #E5E7EB", fontSize: 15, boxSizing: "border-box", marginBottom: 4, color: "#1F2937", background: "#fff", outline: "none" }} />
            {akPwErr && <div style={{ color: "#DC2626", fontSize: 12, marginBottom: 8 }}>{akPwErr}</div>}
            <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
              <button onClick={() => { setAkPwModal(false); setAkPwInput(""); setAkPwErr(""); }} style={{ flex: 1, padding: 12, background: "#F3F4F6", border: "none", borderRadius: 10, fontWeight: 700, cursor: "pointer", color: "#374151" }}>キャンセル</button>
              <button onClick={handleAkUnlock} style={{ flex: 1, padding: 12, background: NAVY, color: "#fff", border: "none", borderRadius: 10, fontWeight: 800, cursor: "pointer" }}>開く</button>
            </div>
          </div>
        </div>
      )}

      {aiAssist && (
        <AiAssistModal
          mode={aiAssist.mode}
          context={aiAssist.context}
          onClose={() => setAiAssist(null)}
        />
      )}

      {mailDetail && (
        <div
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 700, display: "flex", alignItems: "flex-end" }}
          onClick={() => setMailDetail(null)}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: "20px 20px 0 0",
              width: "100%",
              maxHeight: "85vh",
              display: "flex",
              flexDirection: "column",
              boxShadow: "0 -4px 24px rgba(0,0,0,0.15)",
              boxSizing: "border-box",
              overflow: "hidden",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ background: "#1a56a0", color: "#fff", padding: "14px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
              <div style={{ fontWeight: 800, fontSize: 15 }}>📧 メール詳細</div>
              <button onClick={() => setMailDetail(null)} style={{ background: "rgba(255,255,255,0.2)", border: "none", color: "#fff", borderRadius: 8, width: 32, height: 32, fontSize: 16, cursor: "pointer" }}>✕</button>
            </div>
            <div style={{ flex: 1, overflowY: "auto", padding: "16px", background: "#f5f7f9", color: "#1f2937" }}>
              <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 12, lineHeight: 1.5 }}>{mailDetail.subject}</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16, fontSize: 12, color: "#6b7280" }}>
                <span>{mailDetail.from}</span>
                <span>·</span>
                <span>{fmtMailDate(mailDetail.date)}</span>
              </div>
              {mailDetailLoading ? (
                <div style={{ textAlign: "center", padding: "24px 0", color: "#9ca3af", fontSize: 13 }}>読み込み中...</div>
              ) : (
                <div style={{ background: "#fff", borderRadius: 12, padding: "14px 16px", fontSize: 14, lineHeight: 1.7, whiteSpace: "pre-wrap", wordBreak: "break-word", boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
                  {mailDetail.body || "（本文なし）"}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {editTile && (<Modal title="タイルを編集" onClose={() => setEditTile(null)} onSave={() => { saveTileConf(tileConf.map(t => t.key === editTile.key ? editTile : t)); setEditTile(null); }}>
        <Inp label="アイコン" value={editTile.icon} onChange={e => setEditTile({ ...editTile, icon: e.target.value })} />
        <Inp label="ラベル名" value={editTile.label} onChange={e => setEditTile({ ...editTile, label: e.target.value })} />
        <div style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 11, color: "#6B7280", marginBottom: 6 }}>カラー</div>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <input type="color" value={editTile.color} onChange={e => setEditTile({ ...editTile, color: e.target.value })} style={{ width: 48, height: 36, borderRadius: 8, border: "1.5px solid #E5E7EB", cursor: "pointer", padding: 2 }} />
            <div style={{ flex: 1, height: 36, borderRadius: 8, background: editTile.color }} />
          </div>
        </div>
      </Modal>)}
    </div>
  );
}
