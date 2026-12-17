// 画面ごとの権限(段階②)。「この人は、この画面を見ていい？」を答える。
// - ログインのスイッチ(VITE_LOGIN_REQUIRED)が無いとき(いまの本番)は、いままでどおり、全員が全部の画面を見られる
// - 管理者(admin)は、全部の画面を見られる
// - 一般(staff)は、名簿(staff.page_access)に true/false が書いてあればそれに従う。書いていない画面は、下の初期値に従う
import { LOGIN_REQUIRED } from "./auth";

// 一般の人に、初めから見せない画面(true = 見せない)。まずは「財務・書類管理」だけ。
// 金額(粗利・原価)まで隠すかは、まだ決まっていないので、ここには入れない
export const STAFF_HIDDEN_BY_DEFAULT = { finance: true };

// me: { role, page_access } か、ログインなしのとき null
export function canAccessPage(me, pageKey) {
  if (!LOGIN_REQUIRED) return true;
  if (me?.role === "admin") return true;
  const v = me?.page_access?.[pageKey];
  if (typeof v === "boolean") return v;
  return !STAFF_HIDDEN_BY_DEFAULT[pageKey];
}
