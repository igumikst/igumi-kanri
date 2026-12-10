import { useState, useEffect, useCallback, useMemo } from "react";
import { supabase } from "../lib/supabase";
import { LOGIN_REQUIRED, isOpenEntry, fetchMyStaff, signInWithName, signOutStaff, LOGIN_MESSAGES } from "../lib/auth";
import { AuthContext } from "../lib/authContext";

const FONT = "'Hiragino Sans','Yu Gothic',sans-serif";

const Shell = ({ children }) => (
  <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#F0F4F8", fontFamily: FONT, padding: 16, boxSizing: "border-box" }}>
    <div style={{ width: "100%", maxWidth: 360, background: "#fff", borderRadius: 16, boxShadow: "0 4px 24px rgba(26,58,92,0.12)", padding: "28px 22px", boxSizing: "border-box" }}>
      {children}
    </div>
  </div>
);

const Title = () => (
  <div style={{ textAlign: "center", marginBottom: 20 }}>
    <div style={{ fontSize: 34, marginBottom: 6 }}>🔐</div>
    <div style={{ fontWeight: 800, fontSize: 18, color: "#1A3A5C" }}>IGUMI OS</div>
    <div style={{ fontSize: 12, color: "#9CA3AF", marginTop: 4 }}>IDとパスワードを入れてね</div>
  </div>
);

const inputStyle = { width: "100%", boxSizing: "border-box", padding: "12px 14px", borderRadius: 10, border: "1.5px solid #E5E7EB", fontSize: 16, outline: "none", color: "#1F2937", fontFamily: FONT };
const labelStyle = { display: "block", fontSize: 12, fontWeight: 700, color: "#6B7280", marginBottom: 6 };

function LoginScreen({ notice, onDone }) {
  const [name, setName] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const res = await signInWithName(name, pw);
    if (!res.ok) {
      setError(LOGIN_MESSAGES[res.reason] || LOGIN_MESSAGES.bad);
      setBusy(false);
      return;
    }
    await onDone(); // 名簿を読んで、中に入る。失敗したら、この画面に戻ってくる
    setBusy(false);
  };

  return (
    <Shell>
      <Title />
      <form onSubmit={submit}>
        <label style={labelStyle} htmlFor="igumi-login-name">ログインID</label>
        <input id="igumi-login-name" name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          value={name} onChange={e => setName(e.target.value)} style={{ ...inputStyle, marginBottom: 14 }} />
        <label style={labelStyle} htmlFor="igumi-login-pw">パスワード</label>
        <input id="igumi-login-pw" name="current-password" type="password" autoComplete="current-password"
          value={pw} onChange={e => setPw(e.target.value)} style={{ ...inputStyle, marginBottom: 16 }} />
        {(error || notice) && (
          <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", color: "#B91C1C", borderRadius: 10, padding: "10px 12px", fontSize: 13, fontWeight: 600, marginBottom: 14 }}>
            {error || notice}
          </div>
        )}
        <button type="submit" disabled={busy || !name.trim() || !pw.trim()}
          style={{ width: "100%", padding: "13px 0", borderRadius: 10, border: "none", background: busy || !name.trim() || !pw.trim() ? "#9CA3AF" : "#1A3A5C", color: "#fff", fontWeight: 800, fontSize: 15, cursor: busy ? "default" : "pointer", fontFamily: FONT }}>
          {busy ? "確認中…" : "ログイン"}
        </button>
        <div style={{ fontSize: 11, color: "#9CA3AF", textAlign: "center", marginTop: 14, lineHeight: 1.6 }}>
          一度ログインすると、この端末はそのまま入れるよ。<br />入れないときは、管理者に聞いてね。
        </div>
      </form>
    </Shell>
  );
}

// アプリ全体を包んで、ログインしている人だけ中に入れる。
// VITE_LOGIN_REQUIRED が "1" でないとき(まだ切り替え前)や、協力業者用の入り口では、何もせずそのまま通す
export default function AuthGate({ children }) {
  const gateOn = LOGIN_REQUIRED && !isOpenEntry();
  const [status, setStatus] = useState(gateOn ? "checking" : "open"); // checking | login | retry | in | open
  const [me, setMe] = useState(null);
  const [notice, setNotice] = useState("");

  // いまの端末のログイン状態を調べて、画面を決める
  const check = useCallback(async () => {
    const { data, error } = await supabase.auth.getSession();
    if (error && error.name === "AuthRetryableFetchError") { setStatus("retry"); return; } // 電波が無いだけ。ログアウト扱いにしない
    const session = data?.session;
    if (!session) { setMe(null); setStatus("login"); return; }
    const { staff, error: staffError } = await fetchMyStaff(session.user.id);
    if (staffError) { setStatus("retry"); return; }
    if (!staff || !staff.active) {
      await signOutStaff();
      setMe(null);
      setNotice(LOGIN_MESSAGES.inactive);
      setStatus("login");
      return;
    }
    setNotice("");
    setMe(staff);
    setStatus("in");
  }, []);

  useEffect(() => {
    if (!gateOn) return undefined;
    (async () => { await check(); })(); // 開いた直後に、この端末のログイン状態を調べる
    // 別のタブ・端末の操作などでログアウトになったら、ログイン画面に戻す
    // (コールバックの中では、通信を待つ処理をしない。同期で状態を変えるだけ)
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") { setMe(null); setStatus("login"); }
    });
    return () => sub.subscription.unsubscribe();
  }, [gateOn, check]);

  const ctx = useMemo(() => ({ me, signOut: signOutStaff }), [me]);

  if (status === "open" || status === "in") return <AuthContext.Provider value={ctx}>{children}</AuthContext.Provider>;

  if (status === "checking") {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", fontFamily: FONT, background: "#F0F4F8" }}>
        <div style={{ textAlign: "center" }}><div style={{ fontSize: 32, marginBottom: 12 }}>🔐</div><div style={{ color: "#1A3A5C", fontWeight: 700 }}>確認中...</div></div>
      </div>
    );
  }

  if (status === "retry") {
    return (
      <Shell>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 34, marginBottom: 8 }}>📡</div>
          <div style={{ fontWeight: 800, fontSize: 16, color: "#1A3A5C", marginBottom: 8 }}>つながりませんでした</div>
          <div style={{ fontSize: 13, color: "#6B7280", lineHeight: 1.7, marginBottom: 18 }}>電波を確認して、もう一度ためしてね。<br />ログアウトはされてないよ。</div>
          <button onClick={() => { setStatus("checking"); check(); }}
            style={{ width: "100%", padding: "13px 0", borderRadius: 10, border: "none", background: "#1A3A5C", color: "#fff", fontWeight: 800, fontSize: 15, cursor: "pointer", fontFamily: FONT }}>
            もう一度ためす
          </button>
        </div>
      </Shell>
    );
  }

  return <LoginScreen notice={notice} onDone={check} />;
}
