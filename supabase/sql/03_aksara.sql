-- ============================================================================
-- SUPER APP SOBAT BK -- LANGKAH 3 -- AKSARA (persuratan)
-- Jalankan di Supabase > SQL Editor (tempel seluruh isi, klik Run). Gabungan file asli dalam urutan teruji.
-- ============================================================================

-- ######## dari: PENTING/06_schema_aksara.sql ########
-- ============================================================
-- SCHEMA: aksara
-- Migrasi aplikasi AKSARA (Surat, SK, Tracking Surat Masuk/Keluar)
-- dari Google Apps Script + Sheets ke Supabase.
--
-- Skema ini SENGAJA tidak menyimpan ulang data siswa, wali kelas,
-- maupun Kepala Sekolah -- itu semua sudah ada di schema
-- biodata_siswa dan dipakai bersama (lihat catatan di tiap tabel).
-- ============================================================

create schema if not exists aksara;

-- ------------------------------------------------------------
-- 1. LOGIN: TIDAK ADA tabel users di sini.
-- Atas permintaan sahabat, login aplikasi AKSARA memakai akun yang SAMA
-- dengan aplikasi Biodata Siswa -> tabel biodata_siswa.guru.
-- Jadi satu akun guru = otomatis bisa login ke kedua aplikasi.
--
-- Login di Edge Function AKSARA cukup:
--   select id, nama_guru, nip, status_id, role
--   from biodata_siswa.guru
--   where username = $1 and password = $2;
--
-- (Sama persis dengan cara aplikasi Biodata Siswa mengecek login sekarang.
-- Kalau nanti passwordnya mau di-hash, cukup diubah SEKALI di
-- biodata_siswa.guru -- otomatis berlaku untuk kedua aplikasi.)
--
-- Konsekuensi: SEMUA guru yang punya akun akan bisa login ke AKSARA,
-- termasuk yang bukan Guru BK. Kalau sahabat mau batasi (misal cuma role
-- tertentu yang boleh buka AKSARA), itu tinggal dicek di kolom `role`
-- pada tabel biodata_siswa.guru saat login, bukan di database.
-- ------------------------------------------------------------

-- ------------------------------------------------------------
-- 2. CONFIG (identitas sekolah versi ringkas untuk kop surat)
-- CATATAN: NAMA_SEKOLAH, ALAMAT, LOGO_KIRI, LOGO_KANAN, KOTA,
-- TAHUN_PELAJARAN, SEMESTER, dan data Kepala Sekolah SUDAH ADA
-- di biodata_siswa.config -- jangan diisi ulang di sini.
-- Tabel ini HANYA untuk key yang memang khas aplikasi AKSARA
-- (kalau nanti ternyata semuanya bisa dari biodata_siswa.config,
-- tabel ini boleh dikosongkan / tidak dipakai sama sekali).
-- ------------------------------------------------------------
create table if not exists aksara.config (
  key     text primary key,
  value   text
);

-- ------------------------------------------------------------
-- 3. SURAT (setara DB_Surat)
-- ID dibuat di frontend pakai Date.now(), makanya bigint biasa,
-- BUKAN identity/serial.
-- ------------------------------------------------------------
create table if not exists aksara.surat (
  id              bigint primary key,
  tanggal_update  timestamptz default now(),
  jenis_surat     text,
  nama_siswa      text,
  nomor_surat     text,
  data_json       jsonb not null default '{}'::jsonb,
  created_by      text,   -- username pembuat (dari currentUser.username)
  last_edited_by  text,
  created_at      timestamptz default now()
);

create or replace function aksara.touch_tanggal_update()
returns trigger as $$
begin
  new.tanggal_update := now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_touch_surat on aksara.surat;
create trigger trg_touch_surat
before update on aksara.surat
for each row execute function aksara.touch_tanggal_update();

-- ------------------------------------------------------------
-- 4. SK TEMPLATE (setara DB_Template_SK)
-- ------------------------------------------------------------
create table if not exists aksara.sk_template (
  id             bigint generated always as identity primary key,
  kategori_sk    text not null,
  judul_sk       text,
  menimbang      text,
  mengingat      text,
  memperhatikan  text,
  sumber_dana    text,
  created_at     timestamptz default now(),
  updated_at     timestamptz default now()
);

drop trigger if exists trg_touch_sk_template on aksara.sk_template;
create trigger trg_touch_sk_template
before update on aksara.sk_template
for each row execute function biodata_siswa.touch_updated_at();

-- Data default, setara defaultTemplates di SETUP_DATABASE() lama.
insert into aksara.sk_template (kategori_sk, judul_sk, menimbang, mengingat, memperhatikan, sumber_dana)
select * from (values
  (
    'SK Panitia Ujian / Asesmen',
    E'KEPUTUSAN KEPALA UPT SPF SMP NEGERI 16 MAKASSAR\nNOMOR: ...\nTENTANG\nPEMBENTUKAN PANITIA PELAKSANA ASESMEN SUMATIF\nTAHUN PELAJARAN 2025/2026',
    E'a. Bahwa dalam rangka memperlancar pelaksanaan Asesmen Sumatif di UPT SPF SMP Negeri 16 Makassar, perlu dibentuk sebuah panitia pelaksana.\nb. Bahwa nama-nama yang tercantum dalam lampiran keputusan ini dianggap mampu dan memenuhi syarat untuk melaksanakan tugas tersebut.\nc. Bahwa berdasarkan pertimbangan poin a dan b, perlu ditetapkan dengan Surat Keputusan Kepala Sekolah.',
    E'1. Undang-Undang Nomor 20 Tahun 2003 tentang Sistem Pendidikan Nasional.\n2. Peraturan Pemerintah Nomor 4 Tahun 2022 tentang Standar Nasional Pendidikan.\n3. Peraturan Menteri Pendidikan, Kebudayaan, Riset, dan Teknologi Nomor 21 Tahun 2022 tentang Standar Penilaian Pendidikan.',
    E'1. Kalender Pendidikan UPT SPF SMP Negeri 16 Makassar.\n2. Rencana Kerja dan Anggaran Sekolah (RKAS) UPT SPF SMP Negeri 16 Makassar.\n3. Hasil Rapat Dewan Guru UPT SPF SMP Negeri 16 Makassar tanggal ...',
    'Segala biaya yang timbul akibat diterbitkannya keputusan ini dibebankan pada anggaran Dana BOS Reguler UPT SPF SMP Negeri 16 Makassar Tahun Anggaran 2026.'
  ),
  (
    'SK Panitia PPDB',
    E'KEPUTUSAN KEPALA UPT SPF SMP NEGERI 16 MAKASSAR\nNOMOR: ...\nTENTANG\nPEMBENTUKAN PANITIA PENERIMAAN PESERTA DIDIK BARU (PPDB)\nTAHUN PELAJARAN 2026/2027',
    E'a. Bahwa dalam rangka memperlancar pelaksanaan Penerimaan Peserta Didik Baru (PPDB) di UPT SPF SMP Negeri 16 Makassar, perlu dibentuk sebuah panitia pelaksana.\nb. Bahwa nama-nama yang tercantum dalam lampiran keputusan ini dianggap mampu dan memenuhi syarat untuk melaksanakan tugas tersebut.\nc. Bahwa berdasarkan pertimbangan poin a dan b, perlu ditetapkan dengan Surat Keputusan Kepala Sekolah.',
    E'1. Undang-Undang Nomor 20 Tahun 2003 tentang Sistem Pendidikan Nasional.\n2. Peraturan Menteri Pendidikan dan Kebudayaan Nomor 1 Tahun 2021 tentang Penerimaan Peserta Didik Baru.\n3. Peraturan Walikota Makassar tentang Petunjuk Teknis PPDB.',
    E'1. Kalender Pendidikan UPT SPF SMP Negeri 16 Makassar.\n2. Hasil Rapat Dewan Guru UPT SPF SMP Negeri 16 Makassar tanggal ...',
    'Segala biaya yang timbul akibat diterbitkannya keputusan ini dibebankan pada anggaran Dana BOS Reguler UPT SPF SMP Negeri 16 Makassar Tahun Anggaran 2026.'
  )
) as v(kategori_sk, judul_sk, menimbang, mengingat, memperhatikan, sumber_dana)
where not exists (select 1 from aksara.sk_template);

-- ------------------------------------------------------------
-- 5. SURAT KELUAR (tracking, setara DB_Surat_Keluar)
-- ------------------------------------------------------------
create table if not exists aksara.surat_keluar (
  id_surat        text primary key,   -- format lama: "TRK-<timestamp>"
  no_resi         text,
  tanggal_buat    timestamptz default now(),
  nama_pemohon    text,
  jenis_surat     text,
  status          text,
  no_hp           text,
  link_pdf        text,
  keterangan      text,
  updated_at      timestamptz default now()
);

drop trigger if exists trg_touch_surat_keluar on aksara.surat_keluar;
create trigger trg_touch_surat_keluar
before update on aksara.surat_keluar
for each row execute function biodata_siswa.touch_updated_at();

-- ------------------------------------------------------------
-- 6. SURAT MASUK (tracking, setara DB_Surat_Masuk)
-- ------------------------------------------------------------
create table if not exists aksara.surat_masuk (
  id_surat          text primary key,
  no_surat_asal     text,
  tanggal_terima    timestamptz default now(),
  asal_instansi     text,
  nama_pembawa      text,
  perihal           text,
  status            text,
  tindak_lanjut     text,
  no_hp_pengirim    text,
  updated_at        timestamptz default now()
);

drop trigger if exists trg_touch_surat_masuk on aksara.surat_masuk;
create trigger trg_touch_surat_masuk
before update on aksara.surat_masuk
for each row execute function biodata_siswa.touch_updated_at();

-- ------------------------------------------------------------
-- 7. RLS: kunci semua tabel, sama seperti pola biodata_siswa.
-- Semua akses wajib lewat Edge Function (service_role, bypass RLS).
-- ------------------------------------------------------------
alter table aksara.config       enable row level security;
alter table aksara.surat        enable row level security;
alter table aksara.sk_template  enable row level security;
alter table aksara.surat_keluar enable row level security;
alter table aksara.surat_masuk  enable row level security;
-- Sengaja tidak dibuat policy apa pun -> default deny all untuk anon/authenticated.

-- ------------------------------------------------------------
-- CATATAN PEMAKAIAN DATA BERSAMA (tidak perlu tabel/izin baru,
-- karena Edge Function selalu pakai service_role yang otomatis
-- bypass RLS dan sudah dapat izin schema biodata_siswa dari
-- 2_IZIN_JALAN.sql sebelumnya):
--
--   Login guru   -> select ... from biodata_siswa.guru
--                     where username = $1 and password = $2  (lihat bagian 1)
--   Data siswa   -> select ... from biodata_siswa.v_siswa_shared
--   Wali kelas   -> select nama, id_number, kelamin, kelas
--                     from biodata_siswa.data_guru where kelas is not null
--   Kepala Sekolah & identitas sekolah (kop surat)
--                -> select value from biodata_siswa.config
--                     where key in ('NAMA_SEKOLAH','ALAMAT','LOGO_KIRI',
--                       'LOGO_KANAN','KOTA','TAHUN_PELAJARAN','SEMESTER',
--                       'KEPSEK_NAMA','KEPSEK_STATUS_ID','KEPSEK_ID_NUMBER',
--                       'KEPSEK_JABATAN','JENIS_KEPALA')
-- ------------------------------------------------------------

-- ######## dari: PENTING/07_izin_jalan_aksara.sql ########
-- Izinkan akses ke schema aksara
grant usage on schema aksara to anon, authenticated, service_role;

-- Izinkan akses ke semua tabel yang sudah ada di schema itu
grant all on all tables in schema aksara to anon, authenticated, service_role;
grant all on all sequences in schema aksara to anon, authenticated, service_role;

-- Supaya tabel yang dibuat SETELAH ini juga otomatis dapat izin yang sama
alter default privileges in schema aksara
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema aksara
  grant all on sequences to anon, authenticated, service_role;

-- Catatan: RLS di setiap tabel aksara (lihat 06_schema_aksara.sql) tetap
-- menolak anon/authenticated walau grant di atas luas -- grant ini hanya
-- syarat teknis, RLS-lah yang benar-benar mengunci akses langsung.
-- Edge Function (pakai service_role key) otomatis bypass RLS.
