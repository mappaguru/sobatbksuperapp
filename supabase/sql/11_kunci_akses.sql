-- ============================================================================
-- LANGKAH 11 (WAJIB) -- KUNCI AKSES DATABASE & BERI IZIN KE SERVICE_ROLE
-- ----------------------------------------------------------------------------
-- Masalah: file "IZIN JALAN" lama memberi `grant all ... to anon` pada semua tabel.
-- Kunci anon (sb_publishable_...) tertanam di kode web, jadi SIAPA PUN bisa membuka
-- https://<project>.supabase.co/rest/v1/... dan membaca/menulis data siswa
-- (jika schema tersebut ter-expose di Settings > API > Exposed schemas).
--
-- Semua aplikasi hanya memanggil Edge Function (yang memakai service_role), sehingga
-- anon & authenticated TIDAK perlu akses apa pun. Skrip ini mencabutnya.
--
-- JALANKAN TERAKHIR (setelah langkah 1-10). Juga memberi izin ke service_role yang dipakai edge function.
-- Jika ada yang rusak: jalankan blok "ROLLBACK" di paling bawah (dalam komentar).
-- ============================================================================
do $$
declare s text;
begin
  foreach s in array array['biodata_siswa','siap_bk','aksara','sipedas','evaluasi_bk','psikotes','rplbk','aum']
  loop
    if exists (select 1 from pg_namespace where nspname = s) then
      execute format('revoke all on all tables    in schema %I from anon, authenticated', s);
      execute format('revoke all on all sequences in schema %I from anon, authenticated', s);
      execute format('revoke all on all functions in schema %I from anon, authenticated', s);
      execute format('alter default privileges in schema %I revoke all on tables    from anon, authenticated', s);
      execute format('alter default privileges in schema %I revoke all on sequences from anon, authenticated', s);
      execute format('alter default privileges in schema %I revoke all on functions from anon, authenticated', s);
      execute format('revoke usage on schema %I from anon, authenticated', s);
      execute format('grant usage on schema %I to service_role', s);
      execute format('grant all on all tables    in schema %I to service_role', s);
      execute format('grant all on all sequences in schema %I to service_role', s);
      execute format('grant execute on all functions in schema %I to service_role', s);
      raise notice 'Terkunci: %', s;
    end if;
  end loop;
end $$;

-- ROLLBACK (hanya bila perlu; mengembalikan akses lama yang longgar):
-- do $$ declare s text; begin
--   foreach s in array array['biodata_siswa','siap_bk','aksara','sipedas','evaluasi_bk','psikotes','rplbk','aum'] loop
--     if exists (select 1 from pg_namespace where nspname = s) then
--       execute format('grant usage on schema %I to anon, authenticated', s);
--       execute format('grant all on all tables in schema %I to anon, authenticated', s);
--     end if; end loop; end $$;
