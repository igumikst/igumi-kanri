// ログイン(段階①)の共通ルール。
// ログインの本体は Supabase のログイン機能(Auth)。ログインID → 裏のID(メール形式)を名簿(staff)から引いて、パスワードで入る。
// 誕生日・暗証番号は、コードにも名簿にも置かない(Supabase Auth が、元に戻せない形で保管する)。
import { supabase } from "./supabase";

// ログインを必須にするか。Vercel の環境変数 VITE_LOGIN_REQUIRED が "1" のときだけ有効。
// 未設定なら、いままでどおりログインなしで開く(安全に段階的に切り替えるためのスイッチ)。
export const LOGIN_REQUIRED = import.meta.env.VITE_LOGIN_REQUIRED === "1";

// 協力業者用の入り口(/?tool=zairyo)は、OSのデータを読まない専用画面なので、ログイン不要
export function isOpenEntry() {
  return new URLSearchParams(window.location.search).get("tool") === "zairyo";
}

// 画面で入れたパスワードを、そのまま Supabase Auth に渡す(足したり挟んだりしない)。
// 「ログインで入れるパスワード = Supabase に登録するパスワード」にして、人を増やすときに迷わないようにする。
// 全角→半角にそろえて、前後の空白だけ取る。Supabase Auth のパスワードは6文字以上が条件。
// ※ 人を追加する側(段階③のサーバー)も、必ずこの関数と同じ処理にすること
export function toAuthSecret(raw) {
  return String(raw ?? "").normalize("NFKC").trim();
}

export const LOGIN_MESSAGES = {
  bad: "IDかパスワードが違います",
  network: "通信できませんでした。電波を確認して、もう一度ためしてね",
  inactive: "このアカウントは使えません。管理者に聞いてね",
};

// 自分の名簿(staff)の行を読む。error が true のときは、通信の失敗(ログアウト扱いにしない)
export async function fetchMyStaff(userId) {
  const { data, error } = await supabase
    .from("staff")
    .select("id,display_name,role,page_access,active")
    .eq("auth_user_id", userId)
    .maybeSingle();
  if (error) return { staff: null, error: true };
  return { staff: data || null, error: false };
}

// 名前+パスワードでログイン。成功したら { ok: true }、失敗したら { ok: false, reason: "bad" | "network" }
export async function signInWithName(name, pw) {
  const typedName = String(name ?? "").trim();
  if (!typedName || !String(pw ?? "").trim()) return { ok: false, reason: "bad" };
  const { data: email, error: lookupError } = await supabase.rpc("staff_login_email", { p_name: typedName });
  if (lookupError) return { ok: false, reason: "network" };
  if (!email) return { ok: false, reason: "bad" }; // 名前が無い・止めてある。理由は伏せる(名前の探りを防ぐ)
  const { error } = await supabase.auth.signInWithPassword({ email, password: toAuthSecret(pw) });
  if (error) {
    // 通信の失敗と、パスワード違いを分ける
    return { ok: false, reason: error.name === "AuthRetryableFetchError" ? "network" : "bad" };
  }
  return { ok: true };
}

export async function signOutStaff() {
  await supabase.auth.signOut();
}
