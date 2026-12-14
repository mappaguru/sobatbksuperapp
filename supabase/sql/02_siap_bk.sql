-- ============================================================================
-- SUPER APP SOBAT BK -- LANGKAH 2 -- SIAP BK
-- Jalankan di Supabase > SQL Editor (tempel seluruh isi, klik Run). Gabungan file asli dalam urutan teruji.
-- ============================================================================

-- ######## dari: PENTING/07_schema_siap_bk.sql ########
-- ============================================================
-- MIGRASI 7: Schema siap_bk -- pemindahan backend "SIAP BK PRO"
-- dari Google Apps Script + Google Sheets ke Supabase Postgres.
--
-- Filosofi: SAMA seperti biodata_siswa, disimpan di schema sendiri
-- (siap_bk) supaya tidak tabrakan nama dengan 7 aplikasi lain dalam
-- satu project Supabase yang sama.
--
-- PENTING -- "3_Data_Siswa" TIDAK dibuat sebagai tabel di sini.
-- Sesuai permintaan: biodata_siswa jadi MASTER DATA siswa untuk semua
-- aplikasi. Di bawah, "3_Data_Siswa" dibuat sebagai VIEW yang membaca
-- langsung dari biodata_siswa.v_siswa_shared -- artinya SIAP BK tidak
-- punya salinan data siswa sendiri lagi; begitu data di aplikasi
-- Biodata diedit, SIAP BK otomatis ikut ter-update.
--
-- Nama tabel & kolom SENGAJA dibuat identik dengan SHEET_NAMES &
-- header di BACKEND.js/Excel master (pakai quoted identifier huruf
-- besar/garis-bawah persis), supaya Edge Function bisa generik --
-- 1 config sheet -> table map dipakai ulang, seperti dbStructure asli.
-- ============================================================

create schema if not exists siap_bk;

-- ------------------------------------------------------------
-- 1_Data_Sekolah -- BUKAN tabel, tapi VIEW ke master data
-- biodata_siswa.config (key-value). Sesuai permintaan: SIAP BK tidak
-- punya salinan data sekolah/kop surat sendiri lagi -- sebelumnya
-- tabel ini SELALU KOSONG (cuma diisi id=1 tanpa nilai apa pun),
-- makanya kop surat di cetakan SIAP BK tidak pernah terbaca. Sekarang
-- ditarik langsung dari Pengaturan Biodata Siswa yang memang sudah
-- diisi Kepsek/Kop Surat/Tahun Ajaran, dst.
--
-- JUDUL_BK adalah key BARU di biodata_siswa.config (belum ada di
-- migrasi 03), ditambahkan di bawah supaya field "Bimbingan_Konseling"
-- (judul di kop surat, mis. "BIMBINGAN DAN KONSELING") punya sumber.
-- ------------------------------------------------------------
insert into biodata_siswa.config (key, value) values
  ('JUDUL_BK', 'BIMBINGAN DAN KONSELING')
on conflict (key) do nothing;

-- Guard: kalau "1_Data_Sekolah" pernah ter-deploy sebagai TABEL (versi lama
-- migrasi ini), hapus dulu -- soalnya "create or replace view" tidak bisa
-- menimpa objek yang bukan view. Kalau belum pernah ada / sudah view,
-- blok ini tidak melakukan apa-apa (aman di-run berkali-kali).
do $$
begin
  if exists (
    select 1 from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'siap_bk' and c.relname = '1_Data_Sekolah' and c.relkind = 'r'
  ) then
    execute 'drop table siap_bk."1_Data_Sekolah" cascade';
  end if;
end $$;

create or replace view siap_bk."1_Data_Sekolah" as
select
  1::smallint as id,
  max(value) filter (where key = 'HEADER_1')       as "Pemerintah",
  max(value) filter (where key = 'HEADER_2')       as "Instansi",
  max(value) filter (where key = 'NAMA_SEKOLAH')   as "Nama_Sekolah",
  max(value) filter (where key = 'JUDUL_BK')       as "Bimbingan_Konseling",
  max(value) filter (where key = 'ALAMAT')         as "Alamat",
  max(value) filter (where key = 'KEPSEK_NAMA')    as "Nama_Kepsek",
  max(value) filter (where key = 'KEPSEK_ID_NUMBER') as "NIP_Kepsek",
  max(value) filter (where key = 'TAHUN_PELAJARAN') as "Tahun_Ajaran_Aktif",
  max(value) filter (where key = 'SEMESTER')       as "Semester_Aktif",
  null::text                                       as "Logo_Sekolah_URL",
  max(value) filter (where key = 'LOGO_KIRI')      as "Logo_Kiri_URL",
  max(value) filter (where key = 'LOGO_KANAN')     as "Logo_Kanan_URL",
  now()                                             as updated_at
from biodata_siswa.config;
-- Catatan: edit kop surat/data sekolah lewat menu Pengaturan di
-- aplikasi Biodata Siswa (tabel biodata_siswa.config), bukan lagi
-- dari SIAP BK.

-- ------------------------------------------------------------
-- 2_Data_Guru_BK -- BUKAN tabel, tapi VIEW ke master data
-- biodata_siswa.guru. Sesuai permintaan: SIAP BK tidak punya salinan
-- akun guru sendiri lagi -- login Guru BK di SIAP BK memakai akun yang
-- sama persis dengan akun Guru BK di aplikasi Biodata Siswa (1 akun,
-- 1 password, dipakai bersama). Kalau data guru diedit/ditambah di
-- Biodata Siswa, SIAP BK otomatis ikut ter-update -- persis pola
-- "3_Data_Siswa" di bawah.
-- ------------------------------------------------------------

-- Guard yang sama seperti "1_Data_Sekolah" di atas -- aman kalau
-- "2_Data_Guru_BK" pernah ter-deploy sebagai tabel di migrasi lama.
do $$
begin
  if exists (
    select 1 from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'siap_bk' and c.relname = '2_Data_Guru_BK' and c.relkind = 'r'
  ) then
    execute 'drop table siap_bk."2_Data_Guru_BK" cascade';
  end if;
end $$;

create or replace view siap_bk."2_Data_Guru_BK" as
select
  username  as "Username",
  password  as "Password",
  nama_guru as "Nama_Lengkap",
  nip       as "NIP",
  role      as "Role"
from biodata_siswa.guru;
-- Catatan: akun guru dibuat/diedit dari aplikasi Biodata Siswa (tabel
-- biodata_siswa.guru), bukan lagi dari SIAP BK.

-- ------------------------------------------------------------
-- 3_Data_Siswa -- BUKAN tabel, tapi VIEW ke master data biodata_siswa.
-- Kolom & tipe dibuat cocok dengan bentuk lama supaya Edge Function
-- & frontend tidak perlu tahu bedanya.
-- ------------------------------------------------------------
create or replace view siap_bk."3_Data_Siswa" as
select
  nisn         as "NISN",
  nama_lengkap as "Nama_Siswa",
  jenis_kelamin as "Jenis_Kelamin",
  kelas        as "Kelas"
from biodata_siswa.v_siswa_shared;

-- ------------------------------------------------------------
-- Tabel referensi sederhana (1 kolom teks)
-- ------------------------------------------------------------
create table if not exists siap_bk."4_Ref_Pendekatan" (
  id bigint generated always as identity primary key,
  "Nama_Pendekatan" text not null
);
create table if not exists siap_bk."5_Ref_Teknik" (
  id bigint generated always as identity primary key,
  "Nama_Teknik" text not null
);
create table if not exists siap_bk."6_Ref_Aspek" (
  id bigint generated always as identity primary key,
  "Nama_Aspek" text not null
);
create table if not exists siap_bk."25_Ref_Tahun_Ajaran" (
  id bigint generated always as identity primary key,
  "Daftar_Tahun_Ajaran" text not null
);
create table if not exists siap_bk."23_Ref_Jenis_Pelanggaran" (
  id bigint generated always as identity primary key,
  "Jenis_Pelanggaran" text not null
);

-- ------------------------------------------------------------
-- 24_Ref_Bentuk_Pelanggaran -- pasangan Jenis + Bentuk
-- ------------------------------------------------------------
create table if not exists siap_bk."24_Ref_Bentuk_Pelanggaran" (
  id bigint generated always as identity primary key,
  "Jenis_Pelanggaran" text not null,
  "Bentuk_Pelanggaran" text not null
);

-- ------------------------------------------------------------
-- TABEL LAYANAN (20 tabel) -- semua punya pola sama:
-- ID_Unik (text, dipakai frontend utk edit/hapus), Created_By (username
-- pemilik data, dipakai filter privasi), sisanya sesuai header Excel.
-- ------------------------------------------------------------
create table if not exists siap_bk."7_Layanan_Individu" (
  "ID_Unik" text primary key default gen_random_uuid()::text,
  "Created_By" text not null,
  "Tanggal_Layanan" text,
  "Konseling_Ke" text,
  "Tahun_Ajar" text,
  "Semester" text,
  "Durasi" text,
  "Ruang" text,
  "Nama_Siswa" text,
  "Kelas" text,
  "NISN" text,
  "Komponen_Layanan" text,
  "Bidang_Bimbingan" text,
  "Identifikasi_Masalah" text,
  "Penjelasan_Masalah" text,
  "Pendekatan" text,
  "Teknik_Konseling" text,
  "Aspek_Layanan" text,
  "Alternatif_Pemecahan" text,
  "Hasil" text,
  "Status_Konseling" text,
  created_at timestamptz default now()
);
create index if not exists idx_7_layanan_individu_created_by on siap_bk."7_Layanan_Individu" ("Created_By");

create table if not exists siap_bk."8_Layanan_Kelompok" (
  "ID_Unik" text primary key default gen_random_uuid()::text,
  "Created_By" text not null,
  "Tanggal_Layanan" text,
  "Tahun_Ajar" text,
  "Semester" text,
  "Durasi" text,
  "Tempat" text,
  "Anggota_Kelompok_Siswa" text,
  "Komponen_Layanan" text,
  "Bidang_Layanan" text,
  "Identifikasi_Masalah" text,
  "Pendekatan" text,
  "Teknik_Konseling" text,
  "Aspek_Layanan" text,
  "Penyebab_Masalah" text,
  "Alternatif_Pemecahan" text,
  "Hasil" text,
  "Status_Proses" text,
  created_at timestamptz default now()
);
create index if not exists idx_8_layanan_kelompok_created_by on siap_bk."8_Layanan_Kelompok" ("Created_By");

create table if not exists siap_bk."9_Bimbingan_Kelompok" (
  "ID_Unik" text primary key default gen_random_uuid()::text,
  "Created_By" text not null,
  "Tanggal_Layanan" text,
  "Tahun_Ajar" text,
  "Semester" text,
  "Durasi" text,
  "Tempat" text,
  "Anggota_Kelompok_Siswa" text,
  "Komponen_Layanan" text,
  "Bidang_Layanan" text,
  "Aspek_Layanan" text,
  "Topik_Layanan" text,
  "Tujuan_Layanan" text,
  "Eksperientasi_Awal" text,
  "Identifikasi" text,
  "Analisis" text,
  "Generalisasi" text,
  "Status_Proses" text,
  created_at timestamptz default now()
);
create index if not exists idx_9_bimbingan_kelompok_created_by on siap_bk."9_Bimbingan_Kelompok" ("Created_By");

create table if not exists siap_bk."10_Konsultasi" (
  "ID_Unik" text primary key default gen_random_uuid()::text,
  "Created_By" text not null,
  "Tanggal_Layanan" text,
  "Tahun_Ajar" text,
  "Semester" text,
  "Durasi" text,
  "Tempat" text,
  "Nama_Konsulti" text,
  "Status_Konsulti" text,
  "Nama_Konsultan_GuruBK" text,
  "Komponen_Layanan" text,
  "Bidang_Bimbingan" text,
  "Uraian_Topik" text,
  "Hasil_Konsultasi" text,
  "Tindak_Lanjut" text,
  created_at timestamptz default now()
);
create index if not exists idx_10_konsultasi_created_by on siap_bk."10_Konsultasi" ("Created_By");

create table if not exists siap_bk."11_Layanan_Klasikal" (
  "ID_Unik" text primary key default gen_random_uuid()::text,
  "Created_By" text not null,
  "Tanggal" text,
  "Tahun_Ajar" text,
  "Semester" text,
  "Sasaran_Layanan" text,
  "Jumlah_Peserta" text,
  "Durasi" text,
  "Tempat" text,
  "Komponen_Layanan" text,
  "Topik_Layanan" text,
  "Bidang_Layanan" text,
  "Metode_Layanan" text,
  "Media_Sumber" text,
  "Tujuan_Layanan" text,
  "Aspek_Layanan" text,
  "Capaian_Layanan" text,
  "Evaluasi_Tindak_Lanjut" text,
  "Dokumentasi_Link" text,
  created_at timestamptz default now()
);
create index if not exists idx_11_layanan_klasikal_created_by on siap_bk."11_Layanan_Klasikal" ("Created_By");

create table if not exists siap_bk."12_Konferensi_Kasus" (
  "ID_Unik" text primary key default gen_random_uuid()::text,
  "Created_By" text not null,
  "Tanggal_Layanan" text,
  "Tahun_Ajar" text,
  "Semester" text,
  "Durasi" text,
  "Komponen_Layanan" text,
  "Bidang_Bimbingan" text,
  "Nama_Siswa" text,
  "Kelas" text,
  "NISN" text,
  "Pihak_Terlibat" text,
  "Deskripsi_Kasus" text,
  "Tempat_Pertemuan" text,
  "Hasil_Keputusan" text,
  "Tindak_Lanjut" text,
  created_at timestamptz default now()
);
create index if not exists idx_12_konferensi_kasus_created_by on siap_bk."12_Konferensi_Kasus" ("Created_By");

create table if not exists siap_bk."13_Alih_Tangan_Kasus" (
  "ID_Unik" text primary key default gen_random_uuid()::text,
  "Created_By" text not null,
  "Tanggal_Layanan" text,
  "Tahun_Ajar" text,
  "Semester" text,
  "Komponen_Layanan" text,
  "Bidang_Bimbingan" text,
  "Durasi" text,
  "Nama_Siswa" text,
  "Kelas" text,
  "NISN" text,
  "Pihak_Penerima" text,
  "Alamat_Penerima" text,
  "Alasan_Rujukan" text,
  "Dokumen_Penyerta" text,
  "Hasil_Rujukan" text,
  "Status_Rujukan" text,
  created_at timestamptz default now()
);
create index if not exists idx_13_alih_tangan_kasus_created_by on siap_bk."13_Alih_Tangan_Kasus" ("Created_By");

create table if not exists siap_bk."14_Mediasi" (
  "ID_Unik" text primary key default gen_random_uuid()::text,
  "Created_By" text not null,
  "Tanggal_Layanan" text,
  "Tahun_Ajar" text,
  "Semester" text,
  "Durasi" text,
  "Tempat" text,
  "Komponen_Layanan" text,
  "Bidang_Bimbingan" text,
  "Nama_Siswa_1" text,
  "Kelas_1" text,
  "Nama_Siswa_2" text,
  "Kelas_2" text,
  "Pokok_Masalah" text,
  "Hasil_Kesepakatan" text,
  "Status_Mediasi" text,
  created_at timestamptz default now()
);
create index if not exists idx_14_mediasi_created_by on siap_bk."14_Mediasi" ("Created_By");

create table if not exists siap_bk."15_Advokasi" (
  "ID_Unik" text primary key default gen_random_uuid()::text,
  "Created_By" text not null,
  "Tanggal_Layanan" text,
  "Tahun_Ajar" text,
  "Semester" text,
  "Durasi" text,
  "Tempat" text,
  "Komponen_Layanan" text,
  "Bidang_Bimbingan" text,
  "Nama_Siswa" text,
  "Kelas" text,
  "NISN" text,
  "Pihak_Terkait" text,
  "Kronologi_Masalah" text,
  "Bentuk_Advokasi" text,
  "Hasil_Advokasi" text,
  "Status_Advokasi" text,
  created_at timestamptz default now()
);
create index if not exists idx_15_advokasi_created_by on siap_bk."15_Advokasi" ("Created_By");

create table if not exists siap_bk."16_Dukungan_Sistem" (
  "ID_Unik" text primary key default gen_random_uuid()::text,
  "Created_By" text not null,
  "Tanggal_Kegiatan" text,
  "Tahun_Ajar" text,
  "Semester" text,
  "Komponen_Layanan" text,
  "Nama_Kegiatan" text,
  "Penyelenggara" text,
  "Peran_GuruBK" text,
  "Tempat" text,
  "Durasi" text,
  "Deskripsi_Kegiatan" text,
  "Hasil_Kegiatan" text,
  created_at timestamptz default now()
);
create index if not exists idx_16_dukungan_sistem_created_by on siap_bk."16_Dukungan_Sistem" ("Created_By");

create table if not exists siap_bk."17_Catatan_Anekdot" (
  "ID_Unik" text primary key default gen_random_uuid()::text,
  "Created_By" text not null,
  "Tanggal_Layanan" text,
  "Tahun_Ajar" text,
  "Semester" text,
  "Waktu_Kejadian" text,
  "Tempat_Kejadian" text,
  "Nama_Siswa" text,
  "Kelas" text,
  "NISN" text,
  "Pihak_Lain" text,
  "Deskripsi_Peristiwa" text,
  "Tafsiran_Analisis" text,
  "Tindak_Lanjut" text,
  "Status_Kasus" text,
  created_at timestamptz default now()
);
create index if not exists idx_17_catatan_anekdot_created_by on siap_bk."17_Catatan_Anekdot" ("Created_By");

create table if not exists siap_bk."18_Kunjungan_Rumah" (
  "ID_Unik" text primary key default gen_random_uuid()::text,
  "Created_By" text not null,
  "Tanggal_Layanan" text,
  "Tahun_Ajar" text,
  "Semester" text,
  "Waktu_Kunjungan" text,
  "Nama_Siswa" text,
  "Kelas" text,
  "NISN" text,
  "Alamat_Kunjungan" text,
  "Pihak_Keluarga" text,
  "Tujuan_Kunjungan" text,
  "Kondisi_Lingkungan" text,
  "Hasil_Wawancara" text,
  "Kesepakatan" text,
  "Tindak_Lanjut" text,
  "Link_Dokumentasi" text,
  "Status_Kunjungan" text,
  created_at timestamptz default now()
);
create index if not exists idx_18_kunjungan_rumah_created_by on siap_bk."18_Kunjungan_Rumah" ("Created_By");

create table if not exists siap_bk."19_Catatan_Pelanggaran" (
  "ID_Unik" text primary key default gen_random_uuid()::text,
  "Created_By" text not null,
  "Tanggal_Layanan" text,
  "Tahun_Ajar" text,
  "Semester" text,
  "Nama_Siswa" text,
  "Kelas" text,
  "NISN" text,
  "Jenis_Pelanggaran" text,
  "Bentuk_Pelanggaran" text,
  "Penjelasan_Pelanggaran" text,
  "Tindak_Lanjut" text,
  "Status_Pembinaan" text,
  created_at timestamptz default now()
);
create index if not exists idx_19_catatan_pelanggaran_created_by on siap_bk."19_Catatan_Pelanggaran" ("Created_By");

create table if not exists siap_bk."20_Catatan_Prestasi" (
  "ID_Unik" text primary key default gen_random_uuid()::text,
  "Created_By" text not null,
  "Tanggal_Layanan" text,
  "Tahun_Ajar" text,
  "Semester" text,
  "Nama_Siswa" text,
  "Kelas" text,
  "NISN" text,
  "Nama_Prestasi" text,
  "Tingkat" text,
  "Penyelenggara" text,
  "Link_Sertifikat" text,
  created_at timestamptz default now()
);
create index if not exists idx_20_catatan_prestasi_created_by on siap_bk."20_Catatan_Prestasi" ("Created_By");

create table if not exists siap_bk."21_Layanan_Kolaborasi" (
  "ID_Unik" text primary key default gen_random_uuid()::text,
  "Created_By" text not null,
  "Tanggal_Layanan" text,
  "Tahun_Ajar" text,
  "Semester" text,
  "Durasi" text,
  "Tempat" text,
  "Nama_Siswa" text,
  "Kelas" text,
  "NISN" text,
  "Komponen_Layanan" text,
  "Bidang_Bimbingan" text,
  "Pihak_Mitra" text,
  "Tujuan_Kolaborasi" text,
  "Topik_Bahasan" text,
  "Pembagian_Peran" text,
  "Hasil_Kolaborasi" text,
  "Tindak_Lanjut" text,
  "Status_Kolaborasi" text,
  created_at timestamptz default now()
);
create index if not exists idx_21_layanan_kolaborasi_created_by on siap_bk."21_Layanan_Kolaborasi" ("Created_By");

create table if not exists siap_bk."22_Layanan_Lintas_Kelas" (
  "ID_Unik" text primary key default gen_random_uuid()::text,
  "Created_By" text not null,
  "Tanggal_Kegiatan" text,
  "Tahun_Ajar" text,
  "Semester" text,
  "Durasi" text,
  "Tempat" text,
  "Komponen_Layanan" text,
  "Bidang_Bimbingan" text,
  "Sasaran_Kelas" text,
  "Jumlah_Peserta" text,
  "Pemateri_Narasumber" text,
  "Topik_Tema_Kegiatan" text,
  "Tujuan_Kegiatan" text,
  "Metode_Layanan" text,
  "Media_Alat" text,
  "Evaluasi_Proses" text,
  "Evaluasi_Hasil" text,
  "Tindak_Lanjut" text,
  "Link_Dokumentasi" text,
  "Status_Pelaksanaan" text,
  created_at timestamptz default now()
);
create index if not exists idx_22_layanan_lintas_kelas_created_by on siap_bk."22_Layanan_Lintas_Kelas" ("Created_By");

-- ------------------------------------------------------------
-- RLS: kunci semua tabel & view dari akses langsung anon/authenticated,
-- persis pola biodata_siswa. Semua akses WAJIB lewat Edge Function
-- (service_role, bypass RLS otomatis).
-- ------------------------------------------------------------
alter table siap_bk."4_Ref_Pendekatan" enable row level security;
alter table siap_bk."5_Ref_Teknik" enable row level security;
alter table siap_bk."6_Ref_Aspek" enable row level security;
alter table siap_bk."25_Ref_Tahun_Ajaran" enable row level security;
alter table siap_bk."23_Ref_Jenis_Pelanggaran" enable row level security;
alter table siap_bk."24_Ref_Bentuk_Pelanggaran" enable row level security;
alter table siap_bk."7_Layanan_Individu" enable row level security;
alter table siap_bk."8_Layanan_Kelompok" enable row level security;
alter table siap_bk."9_Bimbingan_Kelompok" enable row level security;
alter table siap_bk."10_Konsultasi" enable row level security;
alter table siap_bk."11_Layanan_Klasikal" enable row level security;
alter table siap_bk."12_Konferensi_Kasus" enable row level security;
alter table siap_bk."13_Alih_Tangan_Kasus" enable row level security;
alter table siap_bk."14_Mediasi" enable row level security;
alter table siap_bk."15_Advokasi" enable row level security;
alter table siap_bk."16_Dukungan_Sistem" enable row level security;
alter table siap_bk."17_Catatan_Anekdot" enable row level security;
alter table siap_bk."18_Kunjungan_Rumah" enable row level security;
alter table siap_bk."19_Catatan_Pelanggaran" enable row level security;
alter table siap_bk."20_Catatan_Prestasi" enable row level security;
alter table siap_bk."21_Layanan_Kolaborasi" enable row level security;
alter table siap_bk."22_Layanan_Lintas_Kelas" enable row level security;
-- Catatan: "1_Data_Sekolah", "2_Data_Guru_BK" dan "3_Data_Siswa" adalah VIEW,
-- RLS-nya mengikuti
-- RLS tabel induk (biodata_siswa.guru & biodata_siswa.siswa) yang sudah
-- dikunci di migrasi 01 (deny all utk anon/authenticated).

-- ------------------------------------------------------------
-- GRANT -- sama pola dengan 2_IZIN_JALAN.sql
-- ------------------------------------------------------------
grant usage on schema siap_bk to anon, authenticated, service_role;
grant all on all tables in schema siap_bk to anon, authenticated, service_role;
grant all on all sequences in schema siap_bk to anon, authenticated, service_role;
alter default privileges in schema siap_bk
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema siap_bk
  grant all on sequences to anon, authenticated, service_role;

-- Edge Function SIAP BK butuh baca biodata_siswa.v_siswa_shared & biodata_siswa.guru
-- lintas-schema (siswa lewat view publik, guru langsung ke tabel induknya
-- karena view "2_Data_Guru_BK" di atas butuh akses baca ke situ).
grant usage on schema biodata_siswa to service_role;
grant select on biodata_siswa.v_siswa_shared to service_role;
grant select on biodata_siswa.guru to service_role;
grant select on biodata_siswa.config to service_role;

-- ######## dari: PENTING/6_Ref_Aspek_rows.sql ########
INSERT INTO siap_bk."6_Ref_Aspek" ("Nama_Aspek") VALUES
  ('Landasan Hidup Religius'),
  ('Landasan Perilaku Etis'),
  ('Kematangan Emosi'),
  ('Kematangan Intelektual'),
  ('Tanggung Jawab Sosial'),
  ('Kesadaran Gender'),
  ('Pengembangan Pribadi'),
  ('Perilaku Kewirausahaan'),
  ('Wawasan dan Kesiapan Karir'),
  ('Kematangan Hubungan Teman Sebaya'),
  ('Kematangan untuk Menikah dan Berkeluarga');

-- ######## dari: PENTING/pelanggaran.sql ########
INSERT INTO siap_bk."24_Ref_Bentuk_Pelanggaran" ("Jenis_Pelanggaran", "Bentuk_Pelanggaran") VALUES
('Pelanggaran Kedisiplinan', 'Datang terlambat ke sekolah atau terlambat masuk ke dalam kelas setelah bel tanda pelajaran dimulai berbunyi.'),
('Pelanggaran Kedisiplinan', 'Membolos sekolah, tidak mengikuti jam pelajaran tertentu, atau meninggalkan lingkungan sekolah tanpa izin tertulis dari guru piket.'),
('Pelanggaran Kedisiplinan', 'Tidak hadir sekolah tanpa mengirimkan surat izin resmi dari orang tua atau surat keterangan sakit dari dokter.'),
('Pelanggaran Kedisiplinan', 'Menghindari kegiatan wajib sekolah seperti upacara bendera hari Senin, senam bersama, atau pembiasaan keagamaan.'),
('Pelanggaran Kedisiplinan', 'Terlambat atau sengaja tidak mengumpulkan tugas dan Pekerjaan Rumah (PR) yang sudah ditentukan batas waktunya.'),
('Pelanggaran Kedisiplinan', 'Membawa barang non-edukatif yang mengganggu konsentrasi belajar seperti kartu remi, mainan, atau buku komik.'),
('Pelanggaran Kedisiplinan', 'Menunda-nunda kembali ke kelas setelah bel tanda istirahat selesai dikumandangkan.'),
('Pelanggaran Kedisiplinan', 'Sengaja bersembunyi di UKS, kantin, atau perpustakaan saat kegiatan belajar di kelas sedang berlangsung.'),
('Pelanggaran Kedisiplinan', 'Menolak menghadiri jam pelajaran tambahan atau kegiatan pengayaan khusus menjelang ujian.'),
('Pelanggaran Kedisiplinan', 'Memalsukan alasan ketidakhadiran di kelas untuk menghindari mata pelajaran tertentu yang tidak disukai.'),
('Pelanggaran Kerapian', 'Memakai seragam yang tidak sesuai jadwal hariannya atau memodifikasi potongan baju dan celana menjadi terlalu ketat.'),
('Pelanggaran Kerapian', 'Menggunakan seragam dengan atribut tidak lengkap seperti tanpa dasi, tanpa ikat pinggang hitam standar, atau tanpa logo OSIS.'),
('Pelanggaran Kerapian', 'Mengeluarkan baju dari celana atau rok bagi peserta didik yang diwajibkan untuk memasukkannya.'),
('Pelanggaran Kerapian', 'Memakai sepatu atau kaos kaki yang warna dan modelnya menyimpang dari ketentuan resmi sekolah.'),
('Pelanggaran Kerapian', 'Memelihara rambut gondrong melewati batas kerah baju, telinga, atau alis mata khusus bagi siswa laki-laki.'),
('Pelanggaran Kerapian', 'Mewarnai rambut dengan menggunakan cat rambut buatan yang warnanya tidak alami.'),
('Pelanggaran Kerapian', 'Menggunakan perhiasan emas berlebihan, memakai tindik bagi siswa laki-laki, memakai gelang non-edukatif, atau memiliki tato.'),
('Pelanggaran Kerapian', 'Memakai kosmetik riasan wajah yang mencolok atau mewarnai kuku dengan kutek ke sekolah.'),
('Pelanggaran Kerapian', 'Menggunakan lensa kontak (softlens) berwarna mencolok yang tidak bertujuan untuk alat bantu penglihatan medis.'),
('Pelanggaran Kerapian', 'Memakai pakaian dalam atau kaos pelapis (singlet) yang warnanya sangat kontras dengan seragam sekolah putih.'),
('Pelanggaran Ketertiban', 'Membuat kegaduhan, keributan, atau bersuara bising di dalam kelas sehingga mengganggu jalannya pelajaran.'),
('Pelanggaran Ketertiban', 'Membawa kendaraan bermotor ke sekolah tanpa memiliki SIM atau memarkir kendaraan di luar area yang ditentukan.'),
('Pelanggaran Ketertiban', 'Mengoperasikan telepon genggam atau gadget saat jam pelajaran untuk kepentingan pribadi tanpa instruksi dari guru.'),
('Pelanggaran Ketertiban', 'Makan atau minum di dalam ruang kelas ketika proses belajar mengajar sedang berlangsung.'),
('Pelanggaran Ketertiban', 'Mencoret-coret, menggores, atau merusak meja, kursi, dinding, pintu toilet, dan fasilitas sekolah lainnya.'),
('Pelanggaran Ketertiban', 'Membawa, menyimpan, atau menyebarkan media bermuatan pornografi dan SARA baik dalam bentuk cetak maupun digital.'),
('Pelanggaran Ketertiban', 'Mengendarai sepeda motor di area halaman atau koridor sekolah dengan kecepatan tinggi yang membahayakan.'),
('Pelanggaran Ketertiban', 'Melakukan transaksi jual beli barang pribadi secara ilegal di dalam kelas saat jam efektif belajar.'),
('Pelanggaran Ketertiban', 'Menyalakan petasan, kembang api, atau membuat asap tebal yang memicu kepanikan di lingkungan sekolah.'),
('Pelanggaran Ketertiban', 'Berkerumun menghalangi jalan masuk atau tangga sekolah sehingga mengganggu sirkulasi warga sekolah lainnya.'),
('Pelanggaran Etika dan Sopan Santun', 'Menggunakan tutur kata yang kasar, kotor, atau mengejek saat berbicara kepada guru, staf sekolah, maupun sesama teman.'),
('Pelanggaran Etika dan Sopan Santun', 'Mengintimidasi, mengucilkan, mengejek fisik, atau melakukan perundungan siber (cyberbullying) kepada sesama siswa.'),
('Pelanggaran Etika dan Sopan Santun', 'Melawan, membentak, atau menolak instruksi dan nasihat mendidik dari guru secara terang-terangan.'),
('Pelanggaran Etika dan Sopan Santun', 'Menyontek, bekerja sama memberikan jawaban ilegal, atau meniru karya orang lain saat pelaksanaan ujian.'),
('Pelanggaran Etika dan Sopan Santun', 'Terlibat dalam perkelahian fisik, pemukulan, atau menjadi provokator terjadinya tawuran pelajar.'),
('Pelanggaran Etika dan Sopan Santun', 'Berpacaran dengan menunjukkan kemesraan yang berlebihan atau melanggar norma kesusilaan di area sekolah.'),
('Pelanggaran Etika dan Sopan Santun', 'Meludah di depan orang lain atau menunjukkan gestur tubuh yang menantang dan meremehkan guru.'),
('Pelanggaran Etika dan Sopan Santun', 'Menyebarkan rahasia atau aib pribadi teman sekelas dengan tujuan mempermalukan korbannya.'),
('Pelanggaran Etika dan Sopan Santun', 'Melakukan plagiarisme atau menyalin utuh tugas milik teman lalu diklaim sebagai hasil pekerjaan sendiri.'),
('Pelanggaran Etika dan Sopan Santun', 'Bersikap acuh tak acuh dan tidak memberi salam ketika berpapasan dengan tamu dinas sekolah.'),
('Pelanggaran Kebersihan', 'Membuang bungkus makanan, botol plastik, atau kertas di laci meja, lantai kelas, koridor, dan lapangan sekolah.'),
('Pelanggaran Kebersihan', 'Sengaja tidak melaksanakan kewajiban piket kebersihan kelas yang sudah dijadwalkan bersama.'),
('Pelanggaran Kebersihan', 'Mengotori toilet sekolah seperti tidak menyiram setelah digunakan atau membuang sampah pembalut ke dalam kloset.'),
('Pelanggaran Kebersihan', 'Meninggalkan sisa makanan dan plastik jajanan di area kantin atau taman sekolah setelah jam istirahat selesai.'),
('Pelanggaran Kebersihan', 'Meludah sembarangan di lantai lantai kelas atau koridor, serta menempelkan bekas permen karet di bawah meja.'),
('Pelanggaran Kebersihan', 'Merusak ekosistem sekolah dengan sengaja memetik bunga hias atau menginjak rumput taman yang dilarang.'),
('Pelanggaran Kebersihan', 'Menimbun sampah kertas bekas di dalam laci meja kelas hingga menjadi sarang serangga dan berbau.'),
('Pelanggaran Kebersihan', 'Membuang sisa minuman manis di lantai atau tangga sekolah sehingga membuat area tersebut menjadi lengket.'),
('Pelanggaran Kebersihan', 'Mengotori kaca jendela kelas dengan bekas telapak tangan yang sengaja ditempelkan secara kotor.'),
('Pelanggaran Kebersihan', 'Tidak merapikan kembali peralatan makan kantin ke tempat penampungan yang sudah disediakan penjual.'),
('Pelanggaran Administrasi Sekolah', 'Menunda-nunda penyelesaian administrasi keuangan sekolah tanpa adanya konfirmasi atau kejelasan dari orang tua.'),
('Pelanggaran Administrasi Sekolah', 'Memalsukan tanda tangan orang tua, wali, atau guru pada surat izin sakit, surat pernyataan, dan buku penghubung.'),
('Pelanggaran Administrasi Sekolah', 'Menyembunyikan surat panggilan orang tua atau surat edaran resmi sekolah sehingga informasi tidak sampai ke rumah.'),
('Pelanggaran Administrasi Sekolah', 'Mengubah angka nilai pada kertas ujian yang sudah dinilai atau memanipulasi catatan dokumen resmi sekolah.'),
('Pelanggaran Administrasi Sekolah', 'Terlambat mengembalikan buku pinjaman perpustakaan atau menghilangkannya tanpa laporan pertanggungjawaban.'),
('Pelanggaran Administrasi Sekolah', 'Menghilangkan rapot, kartu pelajar, atau buku penghubung BK secara berulang-ulang tanpa alasan logis.'),
('Pelanggaran Administrasi Sekolah', 'Mengisi data diri palsu pada formulir pendaftaran kegiatan ekstrakurikuler atau organisasi sekolah.'),
('Pelanggaran Administrasi Sekolah', 'Mengabaikan panggilan tertulis dari pihak bimbingan konseling (BK) untuk proses pembinaan.'),
('Pelanggaran Administrasi Sekolah', 'Menggunakan fasilitas laboratorium atau aula sekolah tanpa membuat surat permohonan izin resmi.'),
('Pelanggaran Administrasi Sekolah', 'Mengambil jatah formulir atau brosur informasi sekolah melebihi batas yang diperbolehkan untuk kepentingan pribadi.'),
('Pelanggaran Keamanan Digital dan Siber (IT)', 'Mengunggah status, foto, atau video di media sosial yang mengandung unsur fitnah dan hoaks yang merusak nama baik sekolah.'),
('Pelanggaran Keamanan Digital dan Siber (IT)', 'Memanfaatkan jaringan Wi-Fi sekolah untuk mengakses situs judi online, game terlarang, atau konten dewasa.'),
('Pelanggaran Keamanan Digital dan Siber (IT)', 'Meretas, mengubah secara ilegal, atau menyabotase sistem aplikasi absensi digital dan database nilai milik sekolah.'),
('Pelanggaran Keamanan Digital dan Siber (IT)', 'Mengambil foto atau merekam video warga sekolah secara diam-diam untuk dijadikan bahan ejekan di media sosial.'),
('Pelanggaran Keamanan Digital dan Siber (IT)', 'Menggunakan aliran listrik sekolah untuk mengisi daya perangkat non-belajar seperti vape atau pod tanpa izin.'),
('Pelanggaran Keamanan Digital dan Siber (IT)', 'Mengoordinasikan aksi negatif atau merundung siswa lain melalui grup obrolan rahasia di platform digital.'),
('Pelanggaran Keamanan Digital dan Siber (IT)', 'Membuat akun media sosial palsu dengan menggunakan identitas, logo, atau nama guru sekolah tanpa izin resmi.'),
('Pelanggaran Keamanan Digital dan Siber (IT)', 'Mengirimkan pesan teror, spam, atau stiker tidak senonoh ke nomor kontak WhatsApp milik bapak ibu guru.'),
('Pelanggaran Keamanan Digital dan Siber (IT)', 'Menyebarluaskan tautan (link) berbahaya atau virus yang dapat merusak perangkat komputer di jaringan sekolah.'),
('Pelanggaran Keamanan Digital dan Siber (IT)', 'Melakukan kecurangan saat ujian daring dengan cara membuka tab pencarian lain secara ilegal di luar aplikasi ujian.'),
('Pelanggaran Berat / Hukum dan Napza', 'Membawa, menyimpan, atau mengisap rokok konvensional maupun rokok elektrik (vape) di dalam lingkungan sekolah.'),
('Pelanggaran Berat / Hukum dan Napza', 'Mengonsumsi, mengedarkan, atau berada di bawah pengaruh minuman keras dan obat-obatan terlarang (Napza).'),
('Pelanggaran Berat / Hukum dan Napza', 'Membawa senjata tajam, senjata api, atau bahan peledak seperti petasan yang dapat membahayakan keselamatan jiwa warga sekolah.'),
('Pelanggaran Berat / Hukum dan Napza', 'Mencuri uang kas kelas, mengambil barang inventaris sekolah, atau mencopet barang pribadi milik teman.'),
('Pelanggaran Berat / Hukum dan Napza', 'Terlibat dalam taruhan judi kartu secara fisik maupun aplikasi judi online lewat telepon genggam di sekolah.'),
('Pelanggaran Berat / Hukum dan Napza', 'Meminta uang atau barang secara paksa dengan disertai ancaman kekerasan fisik kepada siswa lain.'),
('Pelanggaran Berat / Hukum dan Napza', 'Melakukan tindakan pelecehan seksual baik secara fisik maupun verbal kepada warga sekolah.'),
('Pelanggaran Berat / Hukum dan Napza', 'Menjadi promotor, kurir, atau agen perantara dalam jaringan perdagangan zat terlarang di lingkungan pelajar.'),
('Pelanggaran Berat / Hukum dan Napza', 'Melakukan pemalsuan stempel resmi sekolah untuk keuntungan finansial pribadi atau kelompok tertentu.'),
('Pelanggaran Berat / Hukum dan Napza', 'Terlibat dalam jaringan prostitusi remaja atau tindakan kriminal jalanan yang meresahkan masyarakat.'),
('Pelanggaran Fasilitas Khusus', 'Membawa makanan atau minuman berwarna ke dalam ruang laboratorium komputer, laboratorium IPA, dan perpustakaan.'),
('Pelanggaran Fasilitas Khusus', 'Mengoperasikan alat praktikum secara sembarangan di luar prosedur sehingga menyebabkan alat laboratorium rusak atau pecah.'),
('Pelanggaran Fasilitas Khusus', 'Mengubah pengaturan sistem dasar atau menginstal aplikasi game ilegal pada perangkat komputer milik sekolah.'),
('Pelanggaran Fasilitas Khusus', 'Merobek halaman buku referensi, mencoret-coret lembar pustaka, atau menyembunyikan buku milik perpustakaan sekolah.'),
('Pelanggaran Fasilitas Khusus', 'Membuat gaduh atau mengobrol dengan suara keras yang mengganggu ketenangan pengguna lain di ruang perpustakaan.'),
('Pelanggaran Fasilitas Khusus', 'Menukar komponen perangkat keras (seperti mouse, keyboard, atau kabel) milik komputer laboratorium ke komputer lain.'),
('Pelanggaran Fasilitas Khusus', 'Membawa pulang alat praktikum sains atau buku perpustakaan tanpa melalui prosedur peminjaman resmi.'),
('Pelanggaran Fasilitas Khusus', 'Menyalahgunakan ruang UKS untuk tempat tidur siang bagi siswa yang tidak sedang sakit.'),
('Pelanggaran Fasilitas Khusus', 'Sengaja merusak alat olahraga sekolah seperti merobek jaring net, memecahkan papan basket, atau mengempeskan bola.'),
('Pelanggaran Fasilitas Khusus', 'Mengunci ruang kelas atau laboratorium dari dalam saat jam istirahat untuk melakukan tindakan terlarang.'),
('Pelanggaran Atribut di Luar Lingkungan Sekolah', 'Berada di warung, kafe, atau rental game pada jam efektif belajar dengan masih mengenakan atribut seragam sekolah.'),
('Pelanggaran Atribut di Luar Lingkungan Sekolah', 'Melakukan aksi coret-coret pada fasilitas publik dengan menuliskan nama sekolah atau inisial geng sekolah.'),
('Pelanggaran Atribut di Luar Lingkungan Sekolah', 'Mengendarai sepeda motor secara ugal-ugalan, menggunakan knalpot bising, atau terlibat aksi balap liar saat berseragam.'),
('Pelanggaran Atribut di Luar Lingkungan Sekolah', 'Menjadi anggota aktif atau memimpin kelompok geng liar anak sekolah yang kegiatannya mengarah pada tindakan negatif.'),
('Pelanggaran Atribut di Luar Lingkungan Sekolah', 'Melakukan tindakan yang melanggar ketertiban umum di lingkungan masyarakat sekitar sekolah dengan masih menggunakan seragam.'),
('Pelanggaran Atribut di Luar Lingkungan Sekolah', 'Terlibat perkelahian dengan pemuda kampung atau pelajar dari institusi lain di luar area dan jam sekolah.'),
('Pelanggaran Atribut di Luar Lingkungan Sekolah', 'Mengunggah konten video asusila atau perkelahian di jalanan umum dengan masih memperlihatkan logo seragam sekolah.'),
('Pelanggaran Atribut di Luar Lingkungan Sekolah', 'Menjual atribut resmi sekolah (seperti bet, topi, atau jaket almamater) kepada pihak luar yang tidak bertanggung jawab.'),
('Pelanggaran Atribut di Luar Lingkungan Sekolah', 'Nongkrong hingga larut malam di tempat umum sambil merokok dan meminum miras dengan tetap memakai seragam sekolah.'),
('Pelanggaran Atribut di Luar Lingkungan Sekolah', 'Membuat keributan di angkutan umum atau merusak fasilitas transportasi publik saat jam pulang sekolah.'),
('Pelanggaran Hak Kekayaan Intelektual dan Integritas Akademik', 'Melakukan plagiarisme secara utuh dengan menyalin tugas, laporan praktikum, atau karya tulis milik teman lalu mengeklaimnya sebagai milik sendiri.'),
('Pelanggaran Hak Kekayaan Intelektual dan Integritas Akademik', 'Menggunakan jasa joki tugas berbayar baik dari kakak kelas maupun pihak luar untuk menyelesaikan evaluasi akademis sekolah.'),
('Pelanggaran Hak Kekayaan Intelektual dan Integritas Akademik', 'Membawa atau menyembunyikan catatan kecil, buku materi, atau menyalin lembar jawaban teman pada saat pelaksanaan ujian semester.'),
('Pelanggaran Hak Kekayaan Intelektual dan Integritas Akademik', 'Membocorkan atau menyebarluaskan soal-soal ujian rahasia sekolah ke grup obrolan sebelum jadwal ujian dimulai.'),
('Pelanggaran Hak Kekayaan Intelektual dan Integritas Akademik', 'Mengambil, menggandakan, atau memperjualbelikan file dokumen perangkat pembelajaran milik guru tanpa izin tertulis.'),
('Pelanggaran Regulasi Kegiatan Ekstrakurikuler dan Organisasi (OSIS)', 'Menyalahgunakan nama besar atau logo resmi organisasi sekolah untuk mengadakan kegiatan penarikan dana liar di luar sekolah.'),
('Pelanggaran Regulasi Kegiatan Ekstrakurikuler dan Organisasi (OSIS)', 'Mengabaikan instruksi pembina ekstrakurikuler serta sengaja tidak menghadiri latihan rutin tanpa memberikan alasan yang logis.'),
('Pelanggaran Regulasi Kegiatan Ekstrakurikuler dan Organisasi (OSIS)', 'Menggunakan ruang sekretariat organisasi atau gudang seni sebagai tempat berkumpul ilegal di luar jam operasional resmi.'),
('Pelanggaran Regulasi Kegiatan Ekstrakurikuler dan Organisasi (OSIS)', 'Mengadakan acara makrab, pelantikan anggota, atau orientasi lapangan tanpa membuat proposal dan mengantongi izin tertulis dari Kepala Sekolah.'),
('Pelanggaran Regulasi Kegiatan Ekstrakurikuler dan Organisasi (OSIS)', 'Memanfaatkan inventaris peralatan milik organisasi sekolah (seperti kamera, pengeras suara, atau tenda) untuk kepentingan pribadi di luar agenda resmi.'),
('Pelanggaran Protokol Kesehatan, Keselamatan, dan Keamanan Kerja (K3)', 'Mengabaikan penggunaan alat pelindung diri wajib (seperti jas lab, masker, atau sarung tangan) saat melakukan praktikum berbahaya di laboratorium IPA.'),
('Pelanggaran Protokol Kesehatan, Keselamatan, dan Keamanan Kerja (K3)', 'Sengaja menyembunyikan kondisi penyakit menular yang diderita sehingga berpotensi membahayakan kesehatan warga sekolah lainnya.'),
('Pelanggaran Protokol Kesehatan, Keselamatan, dan Keamanan Kerja (K3)', 'Mempermainkan tombol darurat, alat pemadam api ringan (APAR), atau menyabotase kotak perlengkapan P3K yang ada di koridor sekolah.'),
('Pelanggaran Protokol Kesehatan, Keselamatan, dan Keamanan Kerja (K3)', 'Melakukan tindakan berbahaya seperti memanjat pagar pembatas lantai atas, bergelantungan di jendela, atau bermain di area renovasi bangunan sekolah.'),
('Pelanggaran Protokol Kesehatan, Keselamatan, dan Keamanan Kerja (K3)', 'Menolak mengikuti prosedur evakuasi darurat atau simulasi bencana alam yang sedang diselenggarakan oleh pihak sekolah.'),
('Pelanggaran Terkait Diskriminasi, Perundungan Relasional, dan Eksklusi Sosial', 'Membentuk kelompok eksklusif atau kubu tertentu yang bertujuan untuk mengucilkan, mendiskriminasi, atau menjauhi siswa lain secara sosial.'),
('Pelanggaran Terkait Diskriminasi, Perundungan Relasional, dan Eksklusi Sosial', 'Menolak bekerja sama atau berada dalam satu kelompok belajar dengan siswa tertentu berdasarkan latar belakang suku, agama, ras, atau status sosial ekonominya.'),
('Pelanggaran Terkait Diskriminasi, Perundungan Relasional, dan Eksklusi Sosial', 'Menyebarkan rumor palsu atau melakukan pembunuhan karakter (character assassination) di lingkungan kelas agar seorang siswa dibenci oleh teman-temannya.'),
('Pelanggaran Terkait Diskriminasi, Perundungan Relasional, dan Eksklusi Sosial', 'Menggunakan bahasa isyarat, tatapan mata intimidatif, atau gestur tubuh merendahkan yang bertujuan untuk membuat siswa lain merasa tidak nyaman di kelas.'),
('Pelanggaran Terkait Diskriminasi, Perundungan Relasional, dan Eksklusi Sosial', 'Memanfaatkan pengaruh atau jabatan di organisasi sekolah untuk menekan, mengintimidasi, atau mempersulit ruang gerak siswa yang tidak disukai.'),
('Pelanggaran Akuntabilitas Keuangan Kelas dan Logistik Siswa', 'Menyalahgunakan atau menggunakan uang kas kelas, uang iuran kegiatan, atau dana duka untuk kepentingan hiburan pribadi pengurus.'),
('Pelanggaran Akuntabilitas Keuangan Kelas dan Logistik Siswa', 'Memungut biaya, denda, atau iuran liar di luar kesepakatan resmi forum kelas dan tanpa sepengetahuan wali kelas.'),
('Pelanggaran Akuntabilitas Keuangan Kelas dan Logistik Siswa', 'Menahan, menunda, atau tidak menyalurkan barang bantuan sosial, kompensasi, atau logistik yang seharusnya diberikan kepada siswa yang berhak.'),
('Pelanggaran Akuntabilitas Keuangan Kelas dan Logistik Siswa', 'Membuat laporan keuangan palsu atau memanipulasi nota belanja dalam laporan pertanggungjawaban kegiatan kelas atau organisasi.'),
('Pelanggaran Akuntabilitas Keuangan Kelas dan Logistik Siswa', 'Menyembunyikan, menimbun, atau memonopoli penggunaan alat tulis kantor dan modul belajar gratis yang disediakan oleh sekolah untuk seluruh siswa.'),
('Pelanggaran Etika dan Sopan Santun', 'Membawa atau membuat gambar,majalah dewasa/pornografi.'),
('Pelanggaran Kedisiplinan', 'Memanjat pagar atau tembok sekolah untuk keluar atau masuk tanpa izin.'),
('Pelanggaran Program Makan Gizi Gratis (MBG)', 'Mengambil jatah makanan teman.'),
('Pelanggaran Program Makan Gizi Gratis (MBG)', 'Membuang makanan atau tidak tertib saat pembagian MBG.'),
('Pelanggaran Program Makan Gizi Gratis (MBG)', 'Merusak ompreng atau tempat makan MBG.');

-- ######## dari: SIAP BK 3.0 TERBARU/08_kegiatan_non_bk.sql ########
-- ============================================================
-- MIGRASI 8: Tabel "26_Kegiatan_NonBK" -- kegiatan Guru BK di luar
-- tupoksi layanan BK (piket, wali kelas, pembina ekskul, kepanitiaan,
-- tugas tambahan lain). Tetap perlu dicatat sebagai bukti fisik
-- (mis. untuk e-Kinerja/PMM/SKP), tapi TIDAK dihitung sebagai
-- "layanan BK" -- sengaja diberi nomor 26 (bukan 23-25, sudah
-- dipakai tabel referensi) supaya tidak bentrok.
-- ============================================================

create table if not exists siap_bk."26_Kegiatan_NonBK" (
  "ID_Unik" text primary key default gen_random_uuid()::text,
  "Created_By" text not null,
  "Tanggal_Kegiatan" text,
  "Tahun_Ajar" text,
  "Semester" text,
  "Jenis_Kegiatan" text,
  "Nama_Kegiatan" text,
  "Peran_Tugas" text,
  "Tempat" text,
  "Durasi" text,
  "Deskripsi_Kegiatan" text,
  "Hasil_Kegiatan" text,
  "Link_Bukti" text,
  created_at timestamptz default now()
);
create index if not exists idx_26_kegiatan_nonbk_created_by on siap_bk."26_Kegiatan_NonBK" ("Created_By");

alter table siap_bk."26_Kegiatan_NonBK" enable row level security;

grant all on siap_bk."26_Kegiatan_NonBK" to anon, authenticated, service_role;
