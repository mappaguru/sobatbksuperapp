-- ============================================================================
-- SUPER APP SOBAT BK -- LANGKAH 10: LOGIN TERPUSAT (HASH PASSWORD) + SSO
-- ----------------------------------------------------------------------------
-- Jalankan SEKALI di Supabase > SQL Editor. Aman dijalankan ulang.
--
-- Isi:
--  1. pgcrypto + trigger: password guru & siswa OTOMATIS di-hash (bcrypt) setiap
--     kali di-insert/update, jadi edge function lama (tambah guru, reset
--     password, ganti password, siswa=NISN) tidak perlu diubah menulis hash.
--  2. Migrasi password lama (plaintext) -> hash.
--  3. login_guru() / login_siswa(): satu-satunya pintu verifikasi password
--     (juga menerima token SSO "sso:xxxx" dari Super App).
--  4. Token SSO (hanya disimpan dalam bentuk hash SHA-256, kedaluwarsa 12 jam).
--  5. Pembatas percobaan login (8x gagal / 10 menit / username).
--
-- Catatan: TIDAK memakai Supabase Auth. Hanya hash di tabel guru/siswa.
-- ============================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- Edge function memakai service_role: pastikan ia boleh masuk ke schema ini.
grant usage on schema biodata_siswa to service_role;
grant usage on schema extensions    to service_role;

-- ---------------------------------------------------------------- 1. TABEL BANTU
create table if not exists biodata_siswa.sso_token (
  token_hash  text primary key,
  username    text not null,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
create index if not exists idx_sso_token_exp on biodata_siswa.sso_token (expires_at);

create table if not exists biodata_siswa.login_gagal (
  id        bigint generated always as identity primary key,
  username  text not null,
  waktu     timestamptz not null default now()
);
create index if not exists idx_login_gagal on biodata_siswa.login_gagal (lower(username), waktu);

-- Tabel-tabel ini rahasia: tidak boleh disentuh anon/authenticated.
alter table biodata_siswa.sso_token   enable row level security;
alter table biodata_siswa.login_gagal enable row level security;
revoke all on biodata_siswa.sso_token, biodata_siswa.login_gagal from anon, authenticated;

-- ---------------------------------------------------------------- 2. TRIGGER HASH
create or replace function biodata_siswa.hash_password_trg()
returns trigger
language plpgsql
set search_path = biodata_siswa, extensions, public
as $$
begin
  -- sudah berbentuk bcrypt ($2a$/$2b$/$2y$) -> biarkan
  if new.password is not null and new.password <> ''
     and new.password !~ '^\$2[aby]\$[0-9]{2}\$' then
    new.password := extensions.crypt(new.password, extensions.gen_salt('bf', 10));
  end if;
  return new;
end $$;

-- Nama berawalan "zz_" supaya jalan SETELAH trigger sync_siswa_credentials
-- (yang mengisi password = NISN) -- urutan trigger BEFORE itu alfabetis.
drop trigger if exists zz_hash_password on biodata_siswa.guru;
create trigger zz_hash_password
  before insert or update on biodata_siswa.guru
  for each row execute function biodata_siswa.hash_password_trg();

drop trigger if exists zz_hash_password on biodata_siswa.siswa;
create trigger zz_hash_password
  before insert or update on biodata_siswa.siswa
  for each row execute function biodata_siswa.hash_password_trg();

-- ---------------------------------------------------------------- 3. MIGRASI DATA LAMA
-- (trigger di atas yang meng-hash; baris yang sudah hash dilewati)
update biodata_siswa.guru  set password = password where password !~ '^\$2[aby]\$[0-9]{2}\$';
update biodata_siswa.siswa set password = password where password is not null and password !~ '^\$2[aby]\$[0-9]{2}\$';

-- ---------------------------------------------------------------- 4. LOGIN GURU
create or replace function biodata_siswa.login_guru(p_username text, p_password text)
returns setof biodata_siswa.guru
language plpgsql
security definer
set search_path = biodata_siswa, extensions, public
as $$
declare
  r      biodata_siswa.guru;
  ok     boolean := false;
  gagal  int;
  via_sso boolean;
begin
  p_username := btrim(coalesce(p_username, ''));
  p_password := coalesce(p_password, '');
  if p_username = '' or p_password = '' then return; end if;

  -- pembatas brute-force
  select count(*) into gagal from login_gagal
   where lower(username) = lower(p_username) and waktu > now() - interval '10 minutes';
  if gagal >= 8 then return; end if;

  select * into r from guru where lower(username) = lower(p_username) limit 1;
  if not found then
    insert into login_gagal(username) values (p_username);
    return;
  end if;

  via_sso := left(p_password, 4) = 'sso:';

  if via_sso then
    ok := exists (
      select 1 from sso_token t
       where t.token_hash = encode(extensions.digest(substr(p_password, 5), 'sha256'), 'hex')
         and lower(t.username) = lower(r.username)
         and t.expires_at > now());
  elsif r.password ~ '^\$2[aby]\$[0-9]{2}\$' then
    ok := r.password = extensions.crypt(p_password, r.password);
  else
    -- masa transisi: password lama belum sempat ter-hash -> cocokkan lalu hash sekarang
    ok := r.password is not null and r.password = p_password;
    if ok then update guru set password = p_password where id = r.id; end if;
  end if;

  if not ok then
    insert into login_gagal(username) values (p_username);
    return;
  end if;

  if not via_sso then
    delete from login_gagal where lower(username) = lower(p_username);
  end if;
  r.password := null;
  return next r;
end $$;

-- ---------------------------------------------------------------- 5. LOGIN SISWA
create or replace function biodata_siswa.login_siswa(p_username text, p_password text)
returns setof biodata_siswa.siswa
language plpgsql
security definer
set search_path = biodata_siswa, extensions, public
as $$
declare
  r     biodata_siswa.siswa;
  ok    boolean := false;
  gagal int;
begin
  p_username := btrim(coalesce(p_username, ''));
  p_password := coalesce(p_password, '');
  if p_username = '' or p_password = '' then return; end if;

  select count(*) into gagal from login_gagal
   where lower(username) = lower(p_username) and waktu > now() - interval '10 minutes';
  if gagal >= 8 then return; end if;

  select * into r from siswa where username = p_username limit 1;
  if not found then
    insert into login_gagal(username) values (p_username);
    return;
  end if;

  if r.password ~ '^\$2[aby]\$[0-9]{2}\$' then
    ok := r.password = extensions.crypt(p_password, r.password);
  else
    ok := r.password is not null and r.password = p_password;
    if ok then update siswa set password = p_password where nisn = r.nisn; end if;
  end if;

  if not ok then
    insert into login_gagal(username) values (p_username);
    return;
  end if;

  delete from login_gagal where lower(username) = lower(p_username);
  r.password := null;
  return next r;
end $$;

-- ---------------------------------------------------------------- 6. TOKEN SSO
-- Dipanggil HANYA oleh edge function superapp-api SETELAH login_guru() sukses.
create or replace function biodata_siswa.buat_sso_token(p_username text)
returns text
language plpgsql
security definer
set search_path = biodata_siswa, extensions, public
as $$
declare t text;
begin
  delete from sso_token where expires_at < now();
  t := encode(extensions.gen_random_bytes(32), 'hex');
  insert into sso_token(token_hash, username, expires_at)
  values (encode(extensions.digest(t, 'sha256'), 'hex'), p_username, now() + interval '12 hours');
  return t;
end $$;

create or replace function biodata_siswa.cabut_sso_token(p_token text)
returns void
language sql
security definer
set search_path = biodata_siswa, extensions, public
as $$
  delete from sso_token where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
$$;

-- Hanya service_role (edge function) yang boleh memanggil fungsi-fungsi ini.
revoke all on function biodata_siswa.login_guru(text, text)   from public, anon, authenticated;
revoke all on function biodata_siswa.login_siswa(text, text)  from public, anon, authenticated;
revoke all on function biodata_siswa.buat_sso_token(text)     from public, anon, authenticated;
revoke all on function biodata_siswa.cabut_sso_token(text)    from public, anon, authenticated;
grant execute on function biodata_siswa.login_guru(text, text)  to service_role;
grant execute on function biodata_siswa.login_siswa(text, text) to service_role;
grant execute on function biodata_siswa.buat_sso_token(text)    to service_role;
grant execute on function biodata_siswa.cabut_sso_token(text)   to service_role;
grant all on biodata_siswa.sso_token, biodata_siswa.login_gagal to service_role;
