-- ============================================================================
-- 12 -- Token SSO TIDAK lagi dihitung sebagai "login gagal" (dan tidak ikut terkunci).
-- Penyebab bug: token SSO kedaluwarsa/dicabut yang dicoba berulang oleh aplikasi anak
-- menambah hitungan gagal -> 8x -> akun admin terkunci 10 menit walau password benar.
-- Jalankan SEKALI di SQL Editor (aman diulang). Sesudah 10_hash_login_sso.sql & 11.
-- ============================================================================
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

  via_sso := left(p_password, 4) = 'sso:';

  -- pembatas brute-force: HANYA untuk login dengan password.
  -- Token SSO acak 256-bit (tak bisa ditebak), jadi tidak dihitung & tidak ikut terkunci.
  if not via_sso then
    select count(*) into gagal from login_gagal
     where lower(username) = lower(p_username) and waktu > now() - interval '10 minutes';
    if gagal >= 8 then return; end if;
  end if;

  select * into r from guru where lower(username) = lower(p_username) limit 1;
  if not found then
    if not via_sso then insert into login_gagal(username) values (p_username); end if;
    return;
  end if;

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
    if not via_sso then insert into login_gagal(username) values (p_username); end if;
    return;
  end if;

  if not via_sso then
    delete from login_gagal where lower(username) = lower(p_username);
  end if;
  r.password := null;
  return next r;
end $$;


revoke all on function biodata_siswa.login_guru(text, text) from public, anon, authenticated;
grant execute on function biodata_siswa.login_guru(text, text) to service_role;

-- buka kunci yang sedang berlaku
delete from biodata_siswa.login_gagal;
