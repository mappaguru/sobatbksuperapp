-- ============================================================================
-- LANGKAH 17 -- SOBAT-BK (Portal Layanan BK) pindah dari Google Sheets ke Supabase
-- ----------------------------------------------------------------------------
-- Jalankan SEKALI di SQL Editor SETELAH file 01-16. Aman dijalankan ulang.
-- Setelah itu: Settings -> API -> Exposed schemas -> tambahkan  sobat_bk
--
-- Prinsip:
--  * Guru  = akun Ruang Data (biodata_siswa.guru). Tabel profil_guru hanya profil tambahan.
--  * Siswa = akun Ruang Data (NISN / sandi). Tidak mendaftar.
--  * Orang tua = satu-satunya yang mendaftar, memakai NISN anak. Nomor HP dicocokkan dengan
--    data ayah/ibu/wali di Ruang Data (cocok -> langsung Aktif; tidak cocok -> menunggu guru).
--    Orang tua boleh memasang PIN pengaman (disimpan sebagai hash bcrypt).
--  * Gambar/berkas TIDAK disimpan di Supabase, hanya tautan Google Drive (teks).
-- ============================================================================

create schema if not exists sobat_bk;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ----------------------------------------------------------------- 1. TABEL
create table if not exists sobat_bk.profil_guru (
  username text primary key,                 -- = biodata_siswa.guru.username
  nama_lengkap text, nip_nuptk text, tempat_lahir text, tanggal_lahir text,
  jenis_kelamin text, agama text, alamat_lengkap text, no_wa text, email text,
  pendidikan_terakhir text, url_foto_profil text,
  status_akun text default 'Aktif'
);

create table if not exists sobat_bk.aplikasi (
  id_aplikasi text primary key, nama_aplikasi text, deskripsi text, url_aplikasi text,
  url_ikon text, mode_buka text, status text);
create table if not exists sobat_bk.portal (
  id_portal text primary key, nama_layanan text, deskripsi text, url_layanan text,
  url_ikon text, mode_buka text, status text);
create table if not exists sobat_bk.media_ajar (
  id_media text primary key, nama_rplbk text, deskripsi text, url_media text, url_cover text,
  diupload_oleh text, tanggal_upload text, status text);
create table if not exists sobat_bk.video (
  id_video text primary key, judul_video text, deskripsi text, url_youtube text,
  url_thumbnail text, ditambahkan_oleh text, status text);
create table if not exists sobat_bk.berita (
  id_berita text primary key, judul_berita text, kategori_berita text, isi_berita text,
  url_gambar_cover text, penulis text, tanggal_publikasi text, status text);
create table if not exists sobat_bk.karya (
  id_karya text primary key, judul_karya text, kategori_karya text, isi_deskripsi_karya text,
  url_gambar_karya text, pembuat_karya text, tanggal_upload text, status text);
create table if not exists sobat_bk.foto_galeri (
  id_galeri text primary key, judul_foto text, keterangan_foto text, url_foto text,
  tanggal_upload text, status text);
create table if not exists sobat_bk.testimoni (
  id_testimoni text primary key, nama_pengirim text, peran text, isi_testimoni text,
  tanggal_kirim text, status_tampil text);
create table if not exists sobat_bk.qna (
  id_qna text primary key, nama_penanya text, pertanyaan text, jawaban text,
  tanggal_tanya text, tanggal_jawab text, status_tampil text);
create table if not exists sobat_bk.pengumuman (
  id_pengumuman text primary key, judul_pengumuman text, deskripsi_pengumuman text,
  tanggal_mulai text, tanggal_berakhir text, url_link text, mode_buka text, status text);
create table if not exists sobat_bk.pengaturan (
  id_pengaturan text primary key, kunci_pengaturan text, nilai_pengaturan text,
  deskripsi_pengaturan text);

-- Pengguna layanan (orang tua + siswa). Kolom di luar daftar "header" bersifat RAHASIA
-- (tidak pernah dikirim ke browser): nisn, no_hp_norm, pin_hash.
create table if not exists sobat_bk.pengguna (
  id_pengguna text primary key,              -- ORT-<nisn>-xxxxxx  /  SIS-<nisn>
  username text,                             -- = NISN anak
  data_json text,
  status text default 'Nonaktif',            -- Aktif / Nonaktif (menunggu verifikasi guru)
  tanggal_daftar text,
  nisn text, no_hp_norm text, pin_hash text,
  created_at timestamptz default now()
);
create unique index if not exists ux_pengguna_ortu on sobat_bk.pengguna (nisn, no_hp_norm) where no_hp_norm is not null and no_hp_norm <> '';
create index if not exists ix_pengguna_nisn on sobat_bk.pengguna (nisn);

create table if not exists sobat_bk.laporan (
  id_laporan text primary key, id_pengguna text, status text, tanggal_lapor text, data_json text);
create table if not exists sobat_bk.konsultasi (
  id_konsultasi text primary key, id_pengguna text, status text, tanggal_mulai text,
  tanggal_update text, data_json text);
create table if not exists sobat_bk.booking (
  id_booking text primary key, id_pengguna text, status text, tanggal_booking text, data_json text);
create table if not exists sobat_bk.saran (
  id_saran text primary key, id_pengguna text, status text, tanggal_kirim text, data_json text);
create table if not exists sobat_bk.izin (
  id_izin text primary key, id_pengguna text, status text, tanggal_izin text, data_json text);

create index if not exists ix_laporan_p on sobat_bk.laporan (id_pengguna);
create index if not exists ix_konsultasi_p on sobat_bk.konsultasi (id_pengguna);
create index if not exists ix_booking_p on sobat_bk.booking (id_pengguna);
create index if not exists ix_saran_p on sobat_bk.saran (id_pengguna);
create index if not exists ix_izin_p on sobat_bk.izin (id_pengguna);

-- Sesi orang tua (token acak; yang disimpan hanya hash SHA-256, kedaluwarsa 24 jam)
create table if not exists sobat_bk.sesi_ortu (
  token_hash text primary key,
  id_pengguna text not null,
  expires_at timestamptz not null
);
create index if not exists ix_sesi_ortu_exp on sobat_bk.sesi_ortu (expires_at);

-- ----------------------------------------------------------------- 2. KUNCI AKSES
-- Semua akses lewat edge function (service_role). anon/authenticated tidak boleh menyentuh.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'sobat_bk' loop
    execute format('alter table sobat_bk.%I enable row level security', t);
    execute format('revoke all on sobat_bk.%I from anon, authenticated', t);
    execute format('grant all on sobat_bk.%I to service_role', t);
  end loop;
end $$;
grant usage on schema sobat_bk to service_role;
grant usage on schema biodata_siswa to service_role;
revoke all on schema sobat_bk from anon, authenticated;

-- ----------------------------------------------------------------- 3. FUNGSI
-- Normalisasi nomor HP: 0812.. / +62812.. / 812.. -> 62812..
create or replace function sobat_bk.norm_hp(p text)
returns text language sql immutable as $$
  select case
    when d = '' then ''
    when left(d, 2) = '62' then d
    when left(d, 1) = '0' then '62' || substr(d, 2)
    when left(d, 1) = '8' then '62' || d
    else d end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x
$$;

-- Pendaftaran ORANG TUA. Kunci = NISN anak (harus ada di Ruang Data).
create or replace function sobat_bk.daftar_ortu(p_nisn text, p_nama text, p_nohp text, p_hubungan text)
returns json
language plpgsql security definer
set search_path = sobat_bk, biodata_siswa, extensions, public
as $$
declare s biodata_siswa.siswa; hp text; cocok boolean; idp text; st text;
begin
  p_nisn := btrim(coalesce(p_nisn, '')); p_nama := btrim(coalesce(p_nama, ''));
  hp := norm_hp(p_nohp);
  if p_nisn = '' or p_nama = '' or length(hp) < 10 then
    return json_build_object('ok', false, 'message', 'NISN, nama, dan nomor HP wajib diisi dengan benar.');
  end if;
  select * into s from biodata_siswa.siswa where nisn = p_nisn limit 1;
  if not found then
    return json_build_object('ok', false, 'message', 'NISN tidak ditemukan di data sekolah. Periksa kembali atau hubungi Guru BK.');
  end if;
  if exists (select 1 from sobat_bk.pengguna where nisn = p_nisn and no_hp_norm = hp) then
    return json_build_object('ok', false, 'message', 'Nomor HP ini sudah terdaftar untuk NISN tersebut. Silakan masuk.');
  end if;

  cocok := hp in (norm_hp(s.no_hp_ayah), norm_hp(s.no_hp_ibu), norm_hp(s.no_hp_wali));
  st := case when cocok then 'Aktif' else 'Nonaktif' end;
  idp := 'ORT-' || p_nisn || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 6);

  insert into sobat_bk.pengguna (id_pengguna, username, data_json, status, tanggal_daftar, nisn, no_hp_norm)
  values (idp, p_nisn,
          json_build_object('nama', p_nama, 'no_hp', btrim(coalesce(p_nohp, '')), 'status', 'Orang Tua',
                            'hubungan', coalesce(nullif(btrim(p_hubungan), ''), 'Orang Tua'),
                            'kelas', s.kelas, 'nama_siswa', s.nama_lengkap)::text,
          st, to_char(now() at time zone 'Asia/Makassar', 'YYYY-MM-DD'), p_nisn, hp);

  return json_build_object('ok', true, 'aktif', cocok, 'nama_siswa', s.nama_lengkap,
    'message', case when cocok then 'Pendaftaran berhasil. Nomor HP cocok dengan data sekolah, akun langsung aktif.'
                    else 'Pendaftaran berhasil. Nomor HP belum cocok dengan data sekolah, akun menunggu verifikasi Guru BK.' end);
end $$;

-- Membuat sesi orang tua (dipanggil dari login_ortu)
create or replace function sobat_bk.buat_sesi_ortu(p_id text)
returns text language plpgsql security definer
set search_path = sobat_bk, extensions, public
as $$
declare t text;
begin
  delete from sobat_bk.sesi_ortu where expires_at < now();
  t := encode(extensions.gen_random_bytes(32), 'hex');
  insert into sobat_bk.sesi_ortu (token_hash, id_pengguna, expires_at)
  values (encode(extensions.digest(t, 'sha256'), 'hex'), p_id, now() + interval '24 hours');
  return t;
end $$;

-- Login ORANG TUA: NISN + nomor HP (+ PIN bila sudah dipasang)
create or replace function sobat_bk.login_ortu(p_nisn text, p_nohp text, p_pin text)
returns json
language plpgsql security definer
set search_path = sobat_bk, biodata_siswa, extensions, public
as $$
declare r sobat_bk.pengguna; hp text; kunci text; gagal int; j jsonb; user_obj jsonb;
begin
  p_nisn := btrim(coalesce(p_nisn, '')); hp := norm_hp(p_nohp); p_pin := coalesce(p_pin, '');
  kunci := 'ortu:' || p_nisn;
  if p_nisn = '' or hp = '' then
    return json_build_object('ok', false, 'message', 'NISN dan nomor HP wajib diisi.');
  end if;

  select count(*) into gagal from biodata_siswa.login_gagal
   where lower(username) = lower(kunci) and waktu > now() - interval '10 minutes';
  if gagal >= 8 then
    return json_build_object('ok', false, 'message', 'Terlalu banyak percobaan gagal. Coba lagi dalam 10 menit.');
  end if;

  select * into r from sobat_bk.pengguna where nisn = p_nisn and no_hp_norm = hp limit 1;
  if not found then
    insert into biodata_siswa.login_gagal (username) values (kunci);
    return json_build_object('ok', false, 'message', 'NISN atau nomor HP tidak cocok dengan akun terdaftar.');
  end if;

  if r.pin_hash is not null and r.pin_hash <> '' then
    if p_pin = '' then
      return json_build_object('ok', false, 'code', 'PERLU_PIN', 'message', 'Akun ini dilindungi PIN. Masukkan PIN Anda.');
    end if;
    if r.pin_hash <> extensions.crypt(p_pin, r.pin_hash) then
      insert into biodata_siswa.login_gagal (username) values (kunci);
      return json_build_object('ok', false, 'code', 'PIN_SALAH', 'message', 'PIN salah.');
    end if;
  end if;

  delete from biodata_siswa.login_gagal where lower(username) = lower(kunci);

  j := coalesce(nullif(r.data_json, ''), '{}')::jsonb;
  user_obj := jsonb_build_object(
    'id_pengguna', r.id_pengguna, 'username', r.username, 'nama', j->>'nama',
    'status', r.status, 'peran', 'Orang Tua', 'kelas', j->>'kelas', 'nama_siswa', j->>'nama_siswa',
    'nisn', r.nisn, 'no_hp', j->>'no_hp', 'punya_pin', (r.pin_hash is not null and r.pin_hash <> ''));

  if r.status <> 'Aktif' then
    return json_build_object('ok', true, 'user', user_obj);       -- menunggu verifikasi: tanpa sesi
  end if;
  return json_build_object('ok', true, 'user', user_obj, 'token', sobat_bk.buat_sesi_ortu(r.id_pengguna));
end $$;

-- Pasang / ganti / hapus PIN. p_pin_baru kosong = hapus PIN.
create or replace function sobat_bk.atur_pin(p_id text, p_pin_lama text, p_pin_baru text)
returns json
language plpgsql security definer
set search_path = sobat_bk, extensions, public
as $$
declare r sobat_bk.pengguna;
begin
  select * into r from sobat_bk.pengguna where id_pengguna = p_id limit 1;
  if not found then return json_build_object('ok', false, 'message', 'Akun tidak ditemukan.'); end if;
  p_pin_baru := coalesce(p_pin_baru, '');
  if p_pin_baru <> '' and p_pin_baru !~ '^[0-9]{4,8}$' then
    return json_build_object('ok', false, 'message', 'PIN harus 4-8 angka.');
  end if;
  if r.pin_hash is not null and r.pin_hash <> '' then
    if coalesce(p_pin_lama, '') = '' or r.pin_hash <> extensions.crypt(p_pin_lama, r.pin_hash) then
      return json_build_object('ok', false, 'message', 'PIN lama salah.');
    end if;
  end if;
  update sobat_bk.pengguna
     set pin_hash = case when p_pin_baru = '' then null else extensions.crypt(p_pin_baru, extensions.gen_salt('bf', 10)) end
   where id_pengguna = p_id;
  return json_build_object('ok', true, 'punya_pin', p_pin_baru <> '',
    'message', case when p_pin_baru = '' then 'PIN dihapus.' else 'PIN berhasil disimpan.' end);
end $$;

-- Reset PIN oleh guru (orang tua lupa PIN)
create or replace function sobat_bk.reset_pin(p_id text)
returns void language sql security definer
set search_path = sobat_bk, public
as $$ update sobat_bk.pengguna set pin_hash = null where id_pengguna = p_id $$;

-- Baris pengguna untuk SISWA (akun dari Ruang Data) supaya layanan & tampilan guru tetap utuh.
create or replace function sobat_bk.sinkron_siswa(p_nisn text)
returns json
language plpgsql security definer
set search_path = sobat_bk, biodata_siswa, public
as $$
declare s biodata_siswa.siswa; idp text; dj text;
begin
  select * into s from biodata_siswa.siswa where nisn = p_nisn limit 1;
  if not found then return null; end if;
  idp := 'SIS-' || s.nisn;
  dj := json_build_object('nama', s.nama_lengkap, 'no_hp', coalesce(s.no_hp_siswa, ''), 'status', 'Siswa',
                          'kelas', s.kelas, 'nama_siswa', s.nama_lengkap)::text;
  insert into sobat_bk.pengguna (id_pengguna, username, data_json, status, tanggal_daftar, nisn)
  values (idp, s.nisn, dj, 'Aktif', to_char(now() at time zone 'Asia/Makassar', 'YYYY-MM-DD'), s.nisn)
  on conflict (id_pengguna) do update set data_json = excluded.data_json, username = excluded.username, nisn = excluded.nisn;
  return json_build_object('id_pengguna', idp, 'username', s.nisn, 'nama', s.nama_lengkap, 'status', 'Aktif',
    'peran', 'Siswa', 'kelas', s.kelas, 'nama_siswa', s.nama_lengkap, 'nisn', s.nisn, 'no_hp', coalesce(s.no_hp_siswa, ''));
end $$;

-- Pemeriksa sesi gabungan: guru / siswa (token SSO Ruang Data) atau orang tua (sesi_ortu)
create or replace function sobat_bk.sesi_sobat(p_token text)
returns table (tipe text, username text, id_pengguna text, role text)
language plpgsql security definer stable
set search_path = sobat_bk, biodata_siswa, extensions, public
as $$
declare idp text;
begin
  if p_token is null or length(p_token) < 16 then return; end if;

  return query
    select i.tipe, i.username,
           case when i.tipe = 'siswa' then 'SIS-' || i.username else null end,
           i.role
      from biodata_siswa.sesi_info(p_token) i limit 1;
  if found then return; end if;

  select s.id_pengguna into idp from sobat_bk.sesi_ortu s
   where s.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and s.expires_at > now() limit 1;
  if idp is null then return; end if;

  return query
    select 'ortu'::text, p.username::text, p.id_pengguna::text, 'ORTU'::text
      from sobat_bk.pengguna p where p.id_pengguna = idp and p.status = 'Aktif' limit 1;
end $$;

-- Hanya service_role (edge function) yang boleh memanggil fungsi-fungsi ini
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'sobat_bk' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

-- ----------------------------------------------------------------- 4. DATA AWAL
insert into sobat_bk.pengaturan (id_pengaturan, kunci_pengaturan, nilai_pengaturan, deskripsi_pengaturan) values
  ('PGT-1', 'nama_layanan', 'SOBAT BK', 'Nama layanan yang tampil di portal')
on conflict (id_pengaturan) do nothing;

notify pgrst, 'reload schema';
