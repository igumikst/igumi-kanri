// この画面を見る権限がないときに出す画面(段階②)
const FONT = "'Hiragino Sans','Yu Gothic',sans-serif";

export default function NoAccess({ nav }) {
  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#F0F4F8", fontFamily: FONT, padding: 16, boxSizing: "border-box" }}>
      <div style={{ width: "100%", maxWidth: 360, background: "#fff", borderRadius: 16, boxShadow: "0 4px 24px rgba(26,58,92,0.12)", padding: "28px 22px", textAlign: "center", boxSizing: "border-box" }}>
        <div style={{ fontSize: 34, marginBottom: 8 }}>🔒</div>
        <div style={{ fontWeight: 800, fontSize: 16, color: "#1A3A5C", marginBottom: 8 }}>この画面は、管理者だけが見られるよ</div>
        <div style={{ fontSize: 12, color: "#6B7280", lineHeight: 1.7, marginBottom: 18 }}>見る必要があるときは、管理者に聞いてね。</div>
        <button onClick={() => nav("home")}
          style={{ width: "100%", padding: "12px 0", borderRadius: 10, border: "none", background: "#1A3A5C", color: "#fff", fontWeight: 800, fontSize: 14, cursor: "pointer", fontFamily: FONT }}>
          ホームに戻る
        </button>
      </div>
    </div>
  );
}
