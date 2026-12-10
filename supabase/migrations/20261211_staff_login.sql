-- IGUMI OS ログイン・権限 段階①: 名簿(staff)テーブル
-- ※ このSQLは Claude Code では実行していません。Supabase の SQL Editor で実行してください。
-- 目的: 「だれがログインできるか」「管理者か一般か」「どの画面を見せるか」を入れる名簿を作る。
--      ログインの本体は Supabase のログイン機能(Auth)を使う。この名簿は、その人の「役割」と「見せる画面」を持つだけ。
-- 既存のテーブルは変更しません(この段階では、既存データの見え方は何も変わりません)。
-- 誕生日・暗証番号は、この名簿にもコードにも入れません(Supabase Auth が、元に戻せない形で保管します)。

-- 1) 名前を「比べる形」にそろえる関数(全角→半角、空白を除く、英字は小文字)
--    ログインのとき「虎生」「 虎生 」のような入力のゆれを吸収する
create or replace function public.staff_key(p text)
returns text
language sql
immutable
as $$
  select lower(regexp_replace(normalize(coalesce(p, ''), NFKC), '\s', '', 'g'))
$$;

-- 2) 名簿テーブル
--    auth_user_id : Supabase Auth のユーザー(ログイン本体)との紐づけ
--    login_key    : ログインで入力する名前(上の関数でそろえた形)。重複不可
--    auth_email   : Supabase Auth 側の裏のID。画面には出さない(名前から引くだけに使う)
--    role         : 'admin'(管理者・なんでもOK) / 'staff'(一般)
--    page_access  : 画面ごとの「見せる/見せない」。例 {"finance": false}。書いていない画面は、役割の初期値に従う
--    active       : false にすると、そのアカウントはログインしても使えない(削除せず止められる)
create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  login_key text not null unique,
  display_name text not null check (length(btrim(display_name)) between 1 and 40),
  auth_email text not null unique,
  role text not null default 'staff' check (role in ('admin', 'staff')),
  page_access jsonb not null default '{}'::jsonb check (jsonb_typeof(page_access) = 'object'),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3) 保存のたびに、login_key をそろえた形にして、updated_at を更新する
create or replace function public.staff_before_write()
returns trigger
language plpgsql
as $$
begin
  new.login_key := public.staff_key(new.login_key);
  if new.login_key = '' then
    raise exception 'ログインの名前が空です';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists staff_before_write on public.staff;
create trigger staff_before_write
  before insert or update on public.staff
  for each row execute function public.staff_before_write();

-- 4) 「いまログインしている人は、有効な管理者か?」を答える関数
--    security definer にして、名簿のルール(policy)の中から安全に呼べるようにする(ルールが自分自身を呼んで、無限ループになるのを防ぐ)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.staff
    where auth_user_id = auth.uid() and active and role = 'admin'
  )
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- 5) ログイン画面が「名前 → 裏のID」を引くための関数
--    ログイン前(anon)でも呼べる。返すのは裏のIDだけ(パスワードが無いと入れない)。止めたアカウントは返さない
create or replace function public.staff_login_email(p_name text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select auth_email from public.staff
  where login_key = public.staff_key(p_name) and active
  limit 1
$$;

revoke all on function public.staff_login_email(text) from public;
grant execute on function public.staff_login_email(text) to anon, authenticated;

-- 6) 名簿そのものの鍵(RLS)
--    anon(ログインしていない人): 名簿は一切読めない・書けない
--    authenticated(ログイン済み): 自分の行は読める。管理者は全員分を読み書きできる
alter table public.staff enable row level security;
revoke all on table public.staff from anon;
grant select, insert, update, delete on table public.staff to authenticated;
grant select, insert, update, delete on table public.staff to service_role;

drop policy if exists "staff_select_self_or_admin" on public.staff;
create policy "staff_select_self_or_admin" on public.staff
  for select to authenticated
  using (auth_user_id = auth.uid() or public.is_admin());

drop policy if exists "staff_insert_admin" on public.staff;
create policy "staff_insert_admin" on public.staff
  for insert to authenticated
  with check (public.is_admin());

drop policy if exists "staff_update_admin" on public.staff;
create policy "staff_update_admin" on public.staff
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "staff_delete_admin" on public.staff;
create policy "staff_delete_admin" on public.staff
  for delete to authenticated
  using (public.is_admin());

-- 実行後の確認(読むだけ)
-- select relrowsecurity from pg_class where oid = 'public.staff'::regclass;                      -- true
-- select policyname, cmd, roles from pg_policies where tablename = 'staff' order by policyname;  -- 4行
-- select public.staff_key(' 虎　生 ');                                                            -- 虎生(空白が消える)

-- 元に戻すとき(名簿が消えます。ログインは使えなくなりますが、Supabase Auth のユーザーは残ります)
-- drop table if exists public.staff;
-- drop function if exists public.staff_before_write();
-- drop function if exists public.staff_login_email(text);
-- drop function if exists public.is_admin();
-- drop function if exists public.staff_key(text);
