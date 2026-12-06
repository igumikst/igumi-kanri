-- ベルーガ(船の管理・釣行日誌)(2026-12-06)
-- 釣行・釣果・整備の記録・船の情報を入れる場所。写真は Storage に置く。
-- ※ このSQLは Claude Code では実行していません。Supabase の SQL Editor で実行してください。
-- 前提: Storage にバケット「beluga-photos」(非公開 = Public をオフ)を作成済みであること
-- 既存のテーブル・データは変更しません。

-- 1) 記録の入れ物(1行 = 1件。col は種類: trips=釣行 / catches=釣果 / maint=整備 / cfg=船の情報・設定)
create table if not exists public.beluga_docs (
  col text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (col, id)
);
create index if not exists beluga_docs_col_idx on public.beluga_docs (col);

-- 2) アプリ(ログインなし = anon)からは、読む・追加する・変更するだけ。
--    削除はできない(「消す」操作は、data の中に deleted = true を付けて隠すだけ。本当に消すときは Supabase の画面から)
alter table public.beluga_docs enable row level security;
drop policy if exists "beluga_docs_select" on public.beluga_docs;
create policy "beluga_docs_select" on public.beluga_docs for select to anon, authenticated using (true);
drop policy if exists "beluga_docs_insert" on public.beluga_docs;
create policy "beluga_docs_insert" on public.beluga_docs for insert to anon, authenticated with check (true);
drop policy if exists "beluga_docs_update" on public.beluga_docs;
create policy "beluga_docs_update" on public.beluga_docs for update to anon, authenticated using (true) with check (true);

-- 3) Storage「beluga-photos」バケットの権限: アップロードと、署名付きURLの作成(読み取り)だけ許可する
--    公開URLは作らない(バケットは非公開)。削除・上書きは許可しない
drop policy if exists "beluga_photos_bucket_insert" on storage.objects;
create policy "beluga_photos_bucket_insert" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'beluga-photos');
drop policy if exists "beluga_photos_bucket_select" on storage.objects;
create policy "beluga_photos_bucket_select" on storage.objects for select to anon, authenticated
  using (bucket_id = 'beluga-photos');

-- ===== 実行後の確認(読むだけ) =====
-- select table_name from information_schema.tables where table_schema = 'public' and table_name = 'beluga_docs';   -- 1行出ること
-- select policyname, cmd from pg_policies where tablename = 'beluga_docs' order by 2;   -- insert / select / update の3つ(delete は無いこと)
-- select name, public from storage.buckets where name = 'beluga-photos';   -- public が false であること

-- ===== 元に戻す場合(参考。入れたデータも消えます) =====
-- drop policy if exists "beluga_photos_bucket_insert" on storage.objects;
-- drop policy if exists "beluga_photos_bucket_select" on storage.objects;
-- drop table if exists public.beluga_docs;
