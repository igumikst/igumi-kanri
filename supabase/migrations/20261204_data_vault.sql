-- データ保管庫(2026-12-04)
-- 保険証券・ロゴデータなど、大事なファイルをフォルダに分けて置いておく場所。
-- ※ このSQLは Claude Code では実行していません。Supabase の SQL Editor で実行してください。
-- 前提: Storage にバケット「vault-files」(非公開 = Public をオフ)を作成済みであること(手順は報告を参照)
-- 既存のテーブル・データは変更しません。

-- 1) フォルダ(階層にできる。parent_id が空なら一番上のフォルダ)
create table if not exists public.vault_folders (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.vault_folders(id) on delete restrict,
  name text not null,
  sort_order integer not null default 0,
  hidden_at timestamptz,             -- 「非表示」にした日時(消さずに隠す。空なら表示中)
  created_at timestamptz not null default now()
);
create index if not exists vault_folders_parent_id_idx on public.vault_folders (parent_id);

-- 2) ファイルの記録(Storage の保存名と、元のファイル名)
create table if not exists public.vault_files (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid not null references public.vault_folders(id) on delete restrict,
  storage_path text not null unique,
  original_name text not null,
  size bigint,
  content_type text,
  hidden_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists vault_files_folder_id_idx on public.vault_files (folder_id);

-- 3) アプリ(ログインなし = anon)からは、読む・追加する・変更する(非表示・名前変更)だけ。
--    削除はできない(消してしまう事故を防ぐ。本当に消すときは Supabase の画面から)
alter table public.vault_folders enable row level security;
drop policy if exists "vault_folders_select" on public.vault_folders;
create policy "vault_folders_select" on public.vault_folders for select to anon, authenticated using (true);
drop policy if exists "vault_folders_insert" on public.vault_folders;
create policy "vault_folders_insert" on public.vault_folders for insert to anon, authenticated with check (true);
drop policy if exists "vault_folders_update" on public.vault_folders;
create policy "vault_folders_update" on public.vault_folders for update to anon, authenticated using (true) with check (true);

alter table public.vault_files enable row level security;
drop policy if exists "vault_files_select" on public.vault_files;
create policy "vault_files_select" on public.vault_files for select to anon, authenticated using (true);
drop policy if exists "vault_files_insert" on public.vault_files;
create policy "vault_files_insert" on public.vault_files for insert to anon, authenticated with check (true);
drop policy if exists "vault_files_update" on public.vault_files;
create policy "vault_files_update" on public.vault_files for update to anon, authenticated using (true) with check (true);

-- 4) Storage「vault-files」バケットの権限: アップロードと、署名付きURLの作成(読み取り)だけ許可する
--    公開URLは作らない(バケットは非公開)。削除・上書きは許可しない
drop policy if exists "vault_files_bucket_insert" on storage.objects;
create policy "vault_files_bucket_insert" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'vault-files');
drop policy if exists "vault_files_bucket_select" on storage.objects;
create policy "vault_files_bucket_select" on storage.objects for select to anon, authenticated
  using (bucket_id = 'vault-files');

-- ===== 実行後の確認(読むだけ) =====
-- select table_name from information_schema.tables where table_schema = 'public' and table_name in ('vault_folders', 'vault_files') order by 1;   -- 2行出ること
-- select tablename, policyname, cmd from pg_policies where tablename in ('vault_folders', 'vault_files') order by 1, 3;   -- 各テーブル select / insert / update の3つ(delete は無いこと)
-- select name, public from storage.buckets where name = 'vault-files';   -- public が false であること

-- ===== 元に戻す場合(参考。入れたデータも消えます) =====
-- drop policy if exists "vault_files_bucket_insert" on storage.objects;
-- drop policy if exists "vault_files_bucket_select" on storage.objects;
-- drop table if exists public.vault_files;
-- drop table if exists public.vault_folders;
