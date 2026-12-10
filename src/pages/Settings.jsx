import { Hdr, LineIcon } from "../components/UI";
import { PCSidebar, PCRightPanel, FloatLauncher } from "../components/Layout";
import { useAuth } from "../lib/authContext";

// 今後ここに設定項目を追加していく想定(第8弾テーマ26-2b)
const SETTINGS_ITEMS = [
  {
    key: "linesettings",
    icon: <LineIcon size={24} />,
    label: "LINE通知設定",
    sub: "キーワード・スタッフ管理・プッシュ通知(テスト)",
  },
  {
    key: "assigneesettings",
    icon: <span style={{ fontSize: 24 }}>👤</span>,
    label: "担当者の管理",
    sub: "名前の追加・削除",
  },
  {
    key: "dashboardsettings",
    icon: <span style={{ fontSize: 24 }}>📊</span>,
    label: "ダッシュボードの表示設定",
    sub: "項目のオン・オフ、レイアウト、明るさ",
  },
  {
    key: "notepassphrase",
    icon: <span style={{ fontSize: 24 }}>🔑</span>,
    label: "見積作成パスワードを設定",
    sub: "ノート見積作成の合言葉の設定・変更(マスターキーが必要)",
  },
];

export default function Settings({ isPC, pp, nav, rpOpen, setRpOpen, SB_W, RP_W, cust, pjs, submittedQuotes, wonQuotes, cos, tks, finFiles, tmplFiles, tileConf }) {
  const pending = (tks || []).filter(t => !t.done);
  const { me, signOut } = useAuth(); // ログインなしで開いているとき(切り替え前)は me が null

  return (
    <div style={{ fontFamily: "'Hiragino Sans','Yu Gothic',sans-serif", background: "#F0F4F8", minHeight: "100vh", ...pp }}>
      {isPC && <PCSidebar nav={nav} page="settings" cust={cust} SB_W={SB_W} pjs={pjs || []} cos={cos || []} pending={pending} tileConf={tileConf || []} setModal={() => {}} setEc={() => {}} submittedQuotes={submittedQuotes} />}
      {isPC && <PCRightPanel rpOpen={rpOpen} setRpOpen={setRpOpen} RP_W={RP_W} nav={nav} cust={cust} pjs={pjs || []} tks={tks || []} finFiles={finFiles || []} tmplFiles={tmplFiles || []} fishWeather={null} setAiInput={() => {}} wonQuotes={wonQuotes || []} submittedQuotes={submittedQuotes} />}
      {!isPC && <FloatLauncher nav={nav} cust={cust} links={[]} isPC={isPC} />}

      <Hdr title="⚙️ 設定" back={() => nav("home")} />

      <div style={{ maxWidth: 720, margin: "0 auto", padding: isPC ? "32px 24px" : "16px 12px" }}>
        {me && (
          <div style={{ background: "#fff", borderRadius: 14, boxShadow: "0 1px 4px rgba(0,0,0,0.08)", padding: "14px 18px", marginBottom: 14, display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ fontSize: 24 }}>🔐</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 14, color: "#1F2937" }}>{me.display_name} さんでログイン中</div>
              <div style={{ fontSize: 11, color: "#9CA3AF", marginTop: 2 }}>{me.role === "admin" ? "管理者" : "一般"}</div>
            </div>
            <button
              onClick={() => { if (window.confirm("ログアウトしますか?\n次に入るときは、名前とパスワードがもう一度いります。")) signOut(); }}
              style={{ padding: "8px 14px", borderRadius: 8, border: "1.5px solid #E5E7EB", background: "#fff", color: "#6B7280", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
            >ログアウト</button>
          </div>
        )}
        <div style={{ background: "#fff", borderRadius: 14, overflow: "hidden", boxShadow: "0 1px 4px rgba(0,0,0,0.08)" }}>
          {SETTINGS_ITEMS.map((item, i) => (
            <button
              key={item.key}
              onClick={() => nav(item.key)}
              style={{ width: "100%", display: "flex", alignItems: "center", gap: 14, padding: "16px 18px", background: "none", border: "none", borderBottom: i < SETTINGS_ITEMS.length - 1 ? "1px solid #F3F4F6" : "none", cursor: "pointer", textAlign: "left" }}
            >
              {item.icon}
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: "#1F2937" }}>{item.label}</div>
                <div style={{ fontSize: 11, color: "#9CA3AF", marginTop: 2 }}>{item.sub}</div>
              </div>
              <div style={{ fontSize: 14, color: "#D1D5DB" }}>›</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
