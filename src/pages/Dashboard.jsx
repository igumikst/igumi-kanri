import { Hdr } from "../components/UI";
import { PCSidebar, PCRightPanel, FloatLauncher } from "../components/Layout";
import DashboardPC from "../components/DashboardPC";
import { visibleProjects } from "../lib/projectMerge";

export default function Dashboard({ pjs, wonQuotes, submittedQuotes, cos, tks, links, cust, isPC, pp, nav, rpOpen, setRpOpen, finFiles, tmplFiles, fishWeather, tileConf, SB_W, RP_W, branches, salesReps, crews, embedded }) {
  const pending = (tks || []).filter(t => !t.done);
  const coMap = Object.fromEntries((cos || []).map(c => [c.id, c]));
  const branchMap = Object.fromEntries((branches || []).map(b => [b.id, b]));
  // 発注済み/未発注は見積の状態だけで判断する(第8弾テーマ3)。案件のstatusは使わない
  const wonProjectIds = new Set((wonQuotes || []).map(q => q.project_id));
  const submittedProjectIds = new Set((submittedQuotes || []).map(q => q.project_id));
  // registeredAt: 進行中・発注待ち・受注率などの期間の基準は「対応日」(無ければ登録日)。
  // 2026-09-01以降の条件(PROJECT_STATS_SINCE)は、DashboardPC側で適用する。
  // 統合済み(統合元になって隠れた)案件は、集計から除く(テーマ32)
  const jobs = visibleProjects(pjs).map(p => {
    const sell = Number(p.amount) || 0;
    const gp = Number(p.gp) || 0;
    return {
      id: p.id,
      name: p.name || "（無題）",
      kind: p.kind || p.workType || p.category || "未設定",
      owner: p.salesRep || "未設定",
      ownerKey: p.salesRepId || p.salesRep || "unknown",
      hasWon: wonProjectIds.has(p.id),
      hasSubmitted: submittedProjectIds.has(p.id),
      sell,
      cost: gp > 0 ? sell - gp : null,
      registeredAt: p.respondedAt || p.created_at,
      clientId: p.clientId || "",
      clientName: (p.clientId && coMap[p.clientId]?.name) || "",
      branchId: p.branchId || "",
      branchName: (p.branchId && branchMap[p.branchId]?.name) || "",
    };
  });

  // 売上合計・粗利合計・粗利率・完工件数は、見積ごとのcompleted_on基準で振り分ける(第8弾ステップ2)。
  // 担当者・取引先・営業所は、見積の所属する案件から引く
  const pjMap = Object.fromEntries((pjs || []).map(p => [p.id, p]));
  const crewMap = Object.fromEntries((crews || []).map(c => [c.id, c]));
  const completedQuotes = (wonQuotes || []).map(q => {
    const p = pjMap[q.project_id];
    return {
      id: q.id,
      projectId: q.project_id,
      sell: Number(q.total_amount) || 0,
      gp: Number(q.gross_profit) || 0,
      completedOn: q.completed_on || null,
      ownerKey: p?.salesRepId || p?.salesRep || "unknown",
      owner: p?.salesRep || "未設定",
      clientId: p?.clientId || "",
      branchId: p?.branchId || "",
      // 粗利の確定・班(第8弾テーマ21)。粗利率は確定分のみで計算するため、確定済みかどうかを運ぶ
      profitConfirmed: !!q.profit_confirmed,
      crewId: q.crew_id || "",
      crewName: (q.crew_id && crewMap[q.crew_id]?.name) || "",
      // 班別集計の内訳(どの見積の数字か)を出すための表示用。集計には使わない
      projectName: p?.name || "",
      title: q.title || "",
      createdAt: q.created_at || "", // 内訳に「作成日→完工日」を出すための表示用
    };
  }).filter(q => q.completedOn);

  return (
    <div style={{ fontFamily: "'Hiragino Sans','Yu Gothic',sans-serif", background: "#F0F4F8", minHeight: embedded ? "100%" : "100vh", ...(embedded ? {} : pp) }}>
      {!embedded && isPC && (cust.showSidebar !== false) && <PCSidebar cust={cust} tileConf={tileConf} pjs={pjs} cos={cos} pending={pending} page="dashboard" nav={nav} setModal={() => {}} setEc={() => {}} SB_W={SB_W} submittedQuotes={submittedQuotes} />}
      {!embedded && isPC && (cust.showRightPanel !== false) && <PCRightPanel rpOpen={rpOpen} setRpOpen={setRpOpen} pjs={pjs} tks={tks} finFiles={finFiles} tmplFiles={tmplFiles} fishWeather={fishWeather} nav={nav} setAiInput={() => {}} RP_W={RP_W} wonQuotes={wonQuotes} submittedQuotes={submittedQuotes} />}
      {!embedded && (cust.showLauncher !== false) && <FloatLauncher links={links} isPC={isPC} nav={nav} />}
      {!embedded && <Hdr title="🧭 ダッシュボード" back={() => nav("home")} />}
      <DashboardPC jobs={jobs} completedQuotes={completedQuotes} showTitle={!!embedded} branches={branches} salesReps={salesReps} crews={crews} />
      {!embedded && (
        <div style={{ textAlign: "center", padding: "4px 0 24px" }}>
          <button onClick={() => nav("dashboardsettings")} style={{ background: "none", border: "none", color: "#9CA3AF", fontSize: 12, textDecoration: "underline", cursor: "pointer" }}>⚙ 表示の設定</button>
        </div>
      )}
    </div>
  );
}
