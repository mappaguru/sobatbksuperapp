-- ============================================================================
-- LANGKAH 15 -- PEMERIKSA SESI (TOKEN) UNTUK EDGE FUNCTION
-- ----------------------------------------------------------------------------
-- Jalankan SEKALI di SQL Editor (setelah 10, 11, 12). Aman dijalankan ulang.
--
-- Tujuan: edge function tidak lagi mempercayai "username" kiriman browser. Browser
-- mengirim TOKEN sesi (yang sama dengan token SSO), server menanyakan siapa pemiliknya
-- lewat fungsi ini, lalu memakai username/role HASIL PEMERIKSAAN itu.
--
-- Mengembalikan 0 baris bila token tidak ada / kedaluwarsa / pemiliknya tidak dikenal.
--   tipe = 'guru'  -> username ada di biodata_siswa.guru  (role: ADMIN / GURU / ...)
--   tipe = 'siswa' -> username ada di biodata_siswa.siswa (role: SISWA)
-- ============================================================================
create or replace function biodata_siswa.sesi_info(p_token text)
returns table (username text, tipe text, role text)
language plpgsql
security definer
stable
set search_path = biodata_siswa, extensions, public
as $$
declare u text;
begin
  if p_token is null or length(p_token) < 16 then return; end if;
  select t.username into u from sso_token t
   where t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
     and t.expires_at > now()
   limit 1;
  if u is null then return; end if;

  return query
    select g.username::text, 'guru'::text, coalesce(g.role, 'GURU')::text
      from guru g where lower(g.username) = lower(u) limit 1;
  if found then return; end if;

  return query
    select s.username::text, 'siswa'::text, 'SISWA'::text
      from siswa s where s.username = u limit 1;
end $$;

revoke all on function biodata_siswa.sesi_info(text) from public, anon, authenticated;
grant execute on function biodata_siswa.sesi_info(text) to service_role;

notify pgrst, 'reload schema';
