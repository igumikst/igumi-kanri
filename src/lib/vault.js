import { supabase } from "./supabase";

// データ保管庫のファイルを置く Storage のバケット(非公開。公開URLは作らない)
export const VAULT_BUCKET = "vault-files";
// 1ファイルあたりの上限(50MB。Supabase の標準の上限に合わせる)
export const VAULT_FILE_MAX_SIZE = 50 * 1024 * 1024;
// 最初に作る、おすすめのフォルダ
export const VAULT_STARTER_FOLDERS = ["保険証券", "ロゴデータ", "その他"];

export const vaultExt = name => (String(name || "").match(/\.([a-zA-Z0-9]+)$/)?.[1] || "").toLowerCase();

// 拡張子から、ファイルの絵文字を決める
export const vaultIcon = name => {
  const ext = vaultExt(name);
  if (ext === "pdf") return "📕";
  if (["jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "svg"].includes(ext)) return "🖼";
  if (["ai", "eps", "psd", "indd"].includes(ext)) return "🎨";
  if (["xls", "xlsx", "xlsm", "csv"].includes(ext)) return "📊";
  if (["doc", "docx", "txt"].includes(ext)) return "📄";
  if (["zip", "rar", "7z"].includes(ext)) return "🗜";
  return "📎";
};

export const vaultSize = bytes => {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)}MB`;
  return `${Math.max(1, Math.round(n / 1024))}KB`;
};

// ファイルを開く(download を渡すと、元のファイル名で保存する)。署名付きURL(2分だけ有効)を作って使う
export async function openVaultFile(path, downloadName) {
  // ポップアップブロックを避けるため、開くときはクリック直後に先にタブを開いておく
  const win = downloadName ? null : window.open("about:blank", "_blank");
  const { data, error } = await supabase.storage.from(VAULT_BUCKET).createSignedUrl(path, 120, downloadName ? { download: downloadName } : undefined);
  if (error) { win?.close(); alert("ファイルを開けませんでした: " + error.message); return; }
  if (win) win.location.href = data.signedUrl;
  else window.location.href = data.signedUrl;
}

// プレビュー(小さい画像)を出せるファイルか。ブラウザで表示できる種類だけ(ai・psd などは絵文字のまま)
export const vaultIsImage = name => ["jpg", "jpeg", "png", "gif", "webp", "svg", "heic", "heif"].includes(vaultExt(name));

// プレビュー用の署名付きURL(1時間だけ有効)を、まとめて作る。{ 保存名: URL } を返す
export async function vaultThumbUrls(paths, seconds = 3600) {
  const uniq = [...new Set((paths || []).filter(Boolean))];
  if (!uniq.length) return {};
  const { data, error } = await supabase.storage.from(VAULT_BUCKET).createSignedUrls(uniq, seconds);
  if (error || !data) return {};
  return Object.fromEntries(data.filter(d => d.signedUrl && d.path).map(d => [d.path, d.signedUrl]));
}
