-- 保険・車両マニュアル(2026-11-30)
-- 車の情報(車種・ナンバー・写真)、保険(車・工事)、保険証券の控えファイルの記録。
-- ※ このSQLは Claude Code では実行していません。Supabase の SQL Editor で実行してください。
-- 前提: Storage にバケット「insurance-files」(非公開 = Public をオフ)を作成済みであること(手順は報告を参照)
-- 既存のテーブル・データは変更しません。事故のときの手順マニュアルは home_settings(insurance_manual)に保存するので、SQLは不要です。

-- 1) 車
create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  name text not null,                -- 車の呼び名・車種(例: ハイエース 1号車)
  plate text,                        -- ナンバー
  user_note text,                    -- 主に使う人・置き場所などのメモ
  photo_path text,                   -- 車の写真(Storage上の保存名)
  sort_order integer not null default 0,
  hidden_at timestamptz,             -- 「非表示」にした日時(消さずに隠す。空なら表示中)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2) 保険(車の保険 = kind 'vehicle' / 工事保険 = kind 'construction')
create table if not exists public.insurance_policies (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('vehicle', 'construction')),
  vehicle_id uuid references public.vehicles(id) on delete cascade,
  title text not null,               -- 例: 任意保険 / 自賠責保険 / 請負業者賠償責任保険
  company text,                      -- 保険会社
  policy_no text,                    -- 証券番号
  accident_phone text,               -- 事故受付の電話番号
  agent_name text,                   -- 代理店・担当者
  agent_phone text,                  -- 代理店・担当者の電話番号
  starts_on date,                    -- 保険期間の開始日
  expires_on date,                   -- 満期日(近づくと画面で目立たせる)
  coverage_note text,                -- 補償内容のメモ
  note text,                         -- その他のメモ
  sort_order integer not null default 0,
  hidden_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- 車の保険は車に必ず紐づく。工事保険は車に紐づかない
  constraint insurance_policies_kind_vehicle check (
    (kind = 'vehicle' and vehicle_id is not null) or (kind = 'construction' and vehicle_id is null)
  )
);
create index if not exists insurance_policies_vehicle_id_idx on public.insurance_policies (vehicle_id);

-- 3) 保険証券の控えファイル(PDF・写真)。Storage の保存名と、元のファイル名
create table if not exists public.insurance_files (
  id uuid primary key default gen_random_uuid(),
  policy_id uuid not null references public.insurance_policies(id) on delete cascade,
  storage_path text not null unique,
  original_name text not null,
  size bigint,
  content_type text,
  hidden_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists insurance_files_policy_id_idx on public.insurance_files (policy_id);

-- 4) アプリ(ログインなし = anon)からは、読む・追加する・変更する(非表示にするのも変更)だけ。
--    削除はできない(消してしまう事故を防ぐ。本当に消すときは Supabase の画面から)
alter table public.vehicles enable row level security;
drop policy if exists "vehicles_select" on public.vehicles;
create policy "vehicles_select" on public.vehicles for select to anon, authenticated using (true);
drop policy if exists "vehicles_insert" on public.vehicles;
create policy "vehicles_insert" on public.vehicles for insert to anon, authenticated with check (true);
drop policy if exists "vehicles_update" on public.vehicles;
create policy "vehicles_update" on public.vehicles for update to anon, authenticated using (true) with check (true);

alter table public.insurance_policies enable row level security;
drop policy if exists "insurance_policies_select" on public.insurance_policies;
create policy "insurance_policies_select" on public.insurance_policies for select to anon, authenticated using (true);
drop policy if exists "insurance_policies_insert" on public.insurance_policies;
create policy "insurance_policies_insert" on public.insurance_policies for insert to anon, authenticated with check (true);
drop policy if exists "insurance_policies_update" on public.insurance_policies;
create policy "insurance_policies_update" on public.insurance_policies for update to anon, authenticated using (true) with check (true);

alter table public.insurance_files enable row level security;
drop policy if exists "insurance_files_select" on public.insurance_files;
create policy "insurance_files_select" on public.insurance_files for select to anon, authenticated using (true);
drop policy if exists "insurance_files_insert" on public.insurance_files;
create policy "insurance_files_insert" on public.insurance_files for insert to anon, authenticated with check (true);
drop policy if exists "insurance_files_update" on public.insurance_files;
create policy "insurance_files_update" on public.insurance_files for update to anon, authenticated using (true) with check (true);

-- 5) Storage「insurance-files」バケットの権限: アップロードと、署名付きURLの作成(読み取り)だけ許可する
--    公開URLは作らない(バケットは非公開)。削除・上書きは許可しない
drop policy if exists "insurance_files_bucket_insert" on storage.objects;
create policy "insurance_files_bucket_insert" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'insurance-files');
drop policy if exists "insurance_files_bucket_select" on storage.objects;
create policy "insurance_files_bucket_select" on storage.objects for select to anon, authenticated
  using (bucket_id = 'insurance-files');

-- ===== 実行後の確認(読むだけ) =====
-- select table_name from information_schema.tables where table_schema = 'public' and table_name in ('vehicles', 'insurance_policies', 'insurance_files') order by 1;   -- 3行出ること
-- select tablename, policyname, cmd from pg_policies where tablename in ('vehicles', 'insurance_policies', 'insurance_files') order by 1, 3;   -- 各テーブル select / insert / update の3つ(delete は無いこと)
-- select name, public from storage.buckets where name = 'insurance-files';   -- public が false であること

-- ===== 元に戻す場合(参考。入れたデータも消えます) =====
-- drop policy if exists "insurance_files_bucket_insert" on storage.objects;
-- drop policy if exists "insurance_files_bucket_select" on storage.objects;
-- drop table if exists public.insurance_files;
-- drop table if exists public.insurance_policies;
-- drop table if exists public.vehicles;
