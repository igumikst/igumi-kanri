import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { Hdr } from "../components/UI";

// ベルーガ(船の管理・釣行日誌)。画面の本体は public/beluga/index.html(同じ場所から配信)で、
// ここでは、保存先(Supabase)との橋渡し(belugaAdapter)を用意して、その画面を iframe で開く。
// 保存: テーブル beluga_docs(削除は deleted の印を付けて隠すだけ)・Storage バケット beluga-photos(非公開)
// 遊漁船は、既存の「釣り情報」ページの登録(fishBoats)をそのまま読む
const BUCKET = "beluga-photos";

// 親(App)から最新の nav・遊漁船の一覧を受け取る入れ物(画面は1つだけ開くので、1つで足りる)
const ctx = { nav: () => {}, boats: [] };

function makeAdapter() {
  const urls = new Map(); // 写真の保存名 → 表示用URL
  return {
    async load() {
      const { data, error } = await supabase.from("beluga_docs").select("col,id,data").limit(5000);
      if (error) return { error: error.message };
      return { rows: data || [] };
    },
    async put(col, id, data) {
      const { error } = await supabase.from("beluga_docs").upsert({ col, id, data, updated_at: new Date().toISOString() });
      return error ? { error: error.message } : {};
    },
    async del(col, id, old) {
      const { error } = await supabase.from("beluga_docs").upsert({ col, id, data: { ...(old || {}), deleted: true }, updated_at: new Date().toISOString() });
      return error ? { error: error.message } : {};
    },
    async upload(blob) {
      const path = `${crypto.randomUUID()}.jpg`;
      const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
      if (error) throw error;
      urls.set(path, URL.createObjectURL(blob));
      return path;
    },
    async sign(paths) {
      const need = [...new Set(paths)].filter(p => !urls.has(p));
      if (!need.length) return;
      const { data } = await supabase.storage.from(BUCKET).createSignedUrls(need, 86400);
      (data || []).forEach(d => { if (d.signedUrl) urls.set(d.path, d.signedUrl); });
    },
    urlFor: p => urls.get(p) || "",
    charters: () => ctx.boats || [],
    openFishing: () => ctx.nav("fishing"),
  };
}

export default function Beluga({ nav, fishBoats }) {
  const [adapter] = useState(() => makeAdapter());
  useEffect(() => { ctx.nav = nav; ctx.boats = fishBoats; });
  useEffect(() => {
    window.belugaAdapter = adapter;
    return () => { delete window.belugaAdapter; };
  }, [adapter]);

  return (
    <div style={{ fontFamily: "'Hiragino Sans','Yu Gothic',sans-serif", background: "#F0F4F8", height: "100dvh", display: "flex", flexDirection: "column" }}>
      <Hdr title="⚓ ベルーガ" back={() => nav("home")} />
      <iframe title="ベルーガ" src="/beluga/index.html" allow="geolocation; screen-wake-lock" style={{ flex: 1, width: "100%", border: 0, minHeight: 0 }} />
    </div>
  );
}
