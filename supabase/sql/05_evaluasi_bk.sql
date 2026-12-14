-- ============================================================================
-- SUPER APP SOBAT BK -- LANGKAH 5 -- RUANG EVALUASI BK (+ data awal layanan)
-- Jalankan di Supabase > SQL Editor (tempel seluruh isi, klik Run). Gabungan file asli dalam urutan teruji.
-- ============================================================================

-- ######## dari: PENTING/09_schema_evaluasi_bk.sql ########
-- ============================================================
-- MIGRASI 9: SCHEMA evaluasi_bk (aplikasi "Ruang Evaluasi BK")
-- ============================================================
-- PRINSIP: sheet lama "Sekolah", "Admin", "Siswa", "Guru" TIDAK dibuat
-- ulang sebagai tabel di sini. Data itu SUDAH ADA di schema
-- biodata_siswa (aplikasi ke-3), jadi cukup dijembatani lewat VIEW:
--   Sekolah -> biodata_siswa.config          (v_sekolah)
--   Admin   -> biodata_siswa.guru            (v_admin)   [akun login Guru BK]
--   Siswa   -> biodata_siswa.v_siswa_shared  (v_siswa)   [view yg sudah ada]
--   Guru    -> biodata_siswa.data_guru       (v_guru)    [master list guru]
--
-- Hanya tabel yang MEMANG khusus milik Ruang Evaluasi BK yang dibuat
-- di sini: Layanan, Eval_Proses, Eval_Hasil, Hasil_Isian, Token,
-- Catatan_Laporan, Kalender_Akademik, Kelas_JP, Alokasi_Layanan,
-- Setting_Modul, Minggu_Efektif_Manual.
-- ============================================================

-- ------------------------------------------------------------
-- 0. Penyesuaian KECIL di biodata_siswa (bukan tabel baru) supaya
--    data yang dibutuhkan Ruang Evaluasi BK lengkap:
--    a) key config "NAMA_BK" belum ada (sheet lama "Sekolah" punya
--       kolom "Bimbingan Konseling", dipakai di kop cetakan PDF)
--    Catatan: kolom "Mapel" sheet lama "Guru" TIDAK dibuatkan kolom baru --
--    diisi dari kolom jabatan yang sudah ada di data_guru (lihat v_guru
--    di bawah), supaya tidak ada data ganda yang harus diisi dua kali.
-- ------------------------------------------------------------
insert into biodata_siswa.config (key, value) values
  ('NAMA_BK', 'Bimbingan dan Konseling')
on conflict (key) do nothing;

-- ------------------------------------------------------------
-- 1. SCHEMA BARU
-- ------------------------------------------------------------
create schema if not exists evaluasi_bk;

-- ------------------------------------------------------------
-- 2. VIEW JEMBATAN ke biodata_siswa (READ-ONLY dari sisi aplikasi ini;
--    perubahan Sekolah/Admin/Siswa/Guru tetap lewat aplikasi Biodata Siswa)
-- ------------------------------------------------------------

-- "Sekolah": dipivot dari key-value config jadi satu baris dengan nama
-- kolom PascalCase yang SAMA PERSIS dengan sheet lama, supaya frontend
-- (script.js) tidak perlu diubah.
create or replace view evaluasi_bk.v_sekolah as
select
  max(value) filter (where key = 'HEADER_1')     as "Pemerintah",
  max(value) filter (where key = 'HEADER_2')     as "Instansi",
  max(value) filter (where key = 'NAMA_SEKOLAH') as "Nama Sekolah",
  max(value) filter (where key = 'NAMA_BK')      as "Bimbingan Konseling",
  max(value) filter (where key = 'ALAMAT')       as "Alamat",
  max(value) filter (where key = 'KEPSEK_NAMA')  as "Nama Kepsek",
  max(value) filter (where key = 'KEPSEK_ID_NUMBER') as "NIP",
  max(value) filter (where key = 'LOGO_KIRI')    as "Logo Kiri",
  max(value) filter (where key = 'LOGO_KANAN')   as "Logo Kanan",
  max(value) filter (where key = 'KOTA')         as "Asal Kota"
from biodata_siswa.config;

-- "Admin": akun login Guru BK -> pakai akun yang sama dengan aplikasi
-- Biodata Siswa (biodata_siswa.guru), TIDAK bikin tabel akun terpisah.
create or replace view evaluasi_bk.v_admin as
select
  username    as "Username",
  password    as "Password",
  nama_guru   as "Nama Guru BK",
  nip         as "NIP",
  kelamin     as "Jenis Kelamin",
  role        as "Role"        -- ADMIN / GURU, dipakai untuk isSuperAdmin di Edge Function
from biodata_siswa.guru;

-- "Siswa": pakai view bersama yang sudah ada (kolom sudah dibatasi,
-- tidak expose 43 kolom biodata sensitif).
create or replace view evaluasi_bk.v_siswa as
select
  nama_lengkap as "Nama Siswa",
  nisn         as "NISN",
  jenis_kelamin as "Kelamin",
  kelas        as "Kelas"
from biodata_siswa.v_siswa_shared;

-- "Guru": master list guru/wali kelas (bukan akun login).
-- Kolom "Mapel" sengaja diambil dari jabatan (bukan kolom terpisah),
-- atas permintaan user supaya tidak ada data ganda yang harus diisi
-- dua kali di dua tempat.
create or replace view evaluasi_bk.v_guru as
select
  nama      as "Nama Guru",
  id_number as "NIP",
  kelamin   as "Kelamin",
  jabatan   as "Mapel",
  kelas     as "Walikelas"     -- terisi kalau guru ybs wali kelas, kosong jika bukan
from biodata_siswa.data_guru;

-- ------------------------------------------------------------
-- 3. TABEL KHUSUS Ruang Evaluasi BK (setara sheet lama)
-- ------------------------------------------------------------

create table if not exists evaluasi_bk.layanan (
  id_layanan       text primary key,
  nama_layanan     text not null,
  target_evaluator text,          -- mis. "Siswa" atau "Guru,Kepsek,Ortu,Pengawas"
  komponen         text           -- salah satu dari 4 komponen POP BK
);

create table if not exists evaluasi_bk.eval_proses (
  id             bigint generated always as identity primary key,
  id_pernyataan  text,
  id_layanan     text references evaluasi_bk.layanan(id_layanan) on update cascade,
  pernyataan     text
);

create table if not exists evaluasi_bk.eval_hasil (
  id             bigint generated always as identity primary key,
  id_pernyataan  text,
  id_layanan     text references evaluasi_bk.layanan(id_layanan) on update cascade,
  pernyataan     text
);

create table if not exists evaluasi_bk.hasil_isian (
  id             bigint generated always as identity primary key,
  waktu          timestamptz default now(),
  token          text,
  role           text,
  nama_evaluator text,
  tipe_evaluasi  text,           -- "Proses" / "Hasil"
  id_layanan     text,
  s1 numeric, s2 numeric, s3 numeric, s4 numeric, s5 numeric,
  s6 numeric, s7 numeric, s8 numeric, s9 numeric, s10 numeric,
  total_skor     numeric,
  saran          text,
  target_guru    text            -- Guru BK yang dinilai
);

create table if not exists evaluasi_bk.token (
  token       text primary key,
  status      text default 'Aktif',
  keterangan  text
);

create table if not exists evaluasi_bk.catatan_laporan (
  id                  bigint generated always as identity primary key,
  id_layanan          text,
  tipe_evaluasi       text,
  teks_analisis       text,
  teks_tindak_lanjut  text,
  unique (id_layanan, tipe_evaluasi)
);

create table if not exists evaluasi_bk.kalender_akademik (
  id_kegiatan     uuid primary key default gen_random_uuid(),
  tahun_ajaran    text,
  tanggal_mulai   date,
  tanggal_selesai date,
  jenis_kegiatan  text,
  semester        text
);

create table if not exists evaluasi_bk.kelas_jp (
  kelas             text primary key,
  jp_bk_minggu      numeric default 2,
  guru_bk_pengampu  text default ''
);

create table if not exists evaluasi_bk.alokasi_layanan (
  id           bigint generated always as identity primary key,
  tahun_ajaran text,
  semester     text,
  komponen     text,     -- termasuk baris sentinel '__JAM_WAJIB_MINGGU__'
  persentase   numeric,
  id_layanan   text,
  jam_alokasi  numeric,
  guru_bk      text default ''
);

create table if not exists evaluasi_bk.setting_modul (
  tahun_ajaran         text primary key,
  mode_minggu_efektif  text default 'Otomatis'
    check (mode_minggu_efektif in ('Otomatis', 'Manual'))
);

create table if not exists evaluasi_bk.minggu_efektif_manual (
  id                    bigint generated always as identity primary key,
  tahun_ajaran          text,
  bulan                 text,
  tahun                 text,
  semester              text,
  minggu_total          int default 0,
  minggu_tidak_efektif  int default 0
);

-- ------------------------------------------------------------
-- 4. Seed data awal (setara data default di setupDatabase())
-- ------------------------------------------------------------
insert into evaluasi_bk.layanan (id_layanan, nama_layanan, target_evaluator, komponen) values
  ('L01', 'Konseling Individu', 'Siswa', 'Layanan Responsif'),
  ('L02', 'Konseling Kelompok', 'Siswa', 'Layanan Responsif'),
  ('L03', 'Bimbingan Kelompok', 'Siswa', 'Layanan Dasar'),
  ('L04', 'Klasikal', 'Siswa', 'Layanan Dasar'),
  ('L05', 'Konsultasi', 'Siswa', 'Layanan Responsif'),
  ('L06', 'Konferensi Kasus', 'Siswa', 'Layanan Responsif'),
  ('L07', 'Alih Tangan Kasus', 'Siswa', 'Layanan Responsif'),
  ('L08', 'Mediasi', 'Siswa', 'Layanan Responsif'),
  ('L09', 'Advokasi', 'Siswa', 'Peminatan dan Perencanaan Individual'),
  ('L10', 'Kunjungan Rumah', 'Siswa', 'Layanan Responsif'),
  ('L11', 'Kolaborasi', 'Siswa', 'Dukungan Sistem'),
  ('L12', 'Kelas Besar', 'Siswa', 'Layanan Dasar'),
  ('L13', 'Program BK', 'Guru,Kepsek,Ortu,Pengawas', 'Dukungan Sistem'),
  ('L14', 'Layanan BK Umum', 'Guru,Kepsek,Ortu,Pengawas', 'Dukungan Sistem'),
  ('L15', 'Pribadi Guru BK', 'Guru,Kepsek,Ortu,Pengawas', 'Dukungan Sistem')
on conflict (id_layanan) do nothing;

-- Catatan: data pernyataan Eval_Proses & Eval_Hasil TETAP harus diisi
-- manual (sama seperti pesan setupDatabase() dulu: "silakan copy-paste
-- data pernyataan secara manual"). Contoh cara import lewat SQL:
--   insert into evaluasi_bk.eval_proses (id_pernyataan, id_layanan, pernyataan)
--   values ('P1', 'L01', 'Isi pernyataan di sini'), (...);

-- ------------------------------------------------------------
-- 5. RLS: kunci semua tabel BARU dari anon/authenticated (default deny),
--    persis pola yang sudah dipakai di biodata_siswa. Semua akses wajib
--    lewat Edge Function (service_role, bypass RLS otomatis).
-- ------------------------------------------------------------
alter table evaluasi_bk.layanan               enable row level security;
alter table evaluasi_bk.eval_proses            enable row level security;
alter table evaluasi_bk.eval_hasil             enable row level security;
alter table evaluasi_bk.hasil_isian            enable row level security;
alter table evaluasi_bk.token                  enable row level security;
alter table evaluasi_bk.catatan_laporan        enable row level security;
alter table evaluasi_bk.kalender_akademik      enable row level security;
alter table evaluasi_bk.kelas_jp               enable row level security;
alter table evaluasi_bk.alokasi_layanan        enable row level security;
alter table evaluasi_bk.setting_modul          enable row level security;
alter table evaluasi_bk.minggu_efektif_manual  enable row level security;
-- Sengaja TIDAK dibuat policy apa pun -> default deny all untuk anon/authenticated.

-- ------------------------------------------------------------
-- 6. IZIN AKSES (setara 2_IZIN_JALAN.sql, dikhususkan untuk schema ini)
-- ------------------------------------------------------------
grant usage on schema evaluasi_bk to anon, authenticated, service_role;

grant all on all tables in schema evaluasi_bk to anon, authenticated, service_role;
grant all on all sequences in schema evaluasi_bk to anon, authenticated, service_role;

alter default privileges in schema evaluasi_bk
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema evaluasi_bk
  grant all on sequences to anon, authenticated, service_role;

-- View jembatan: cukup select, dan hanya untuk service_role (dipakai
-- Edge Function). anon/authenticated tetap tidak dapat apa-apa karena
-- RLS di tabel sumber (biodata_siswa.*) sudah default-deny.
grant select on evaluasi_bk.v_sekolah to service_role;
grant select on evaluasi_bk.v_admin   to service_role;
grant select on evaluasi_bk.v_siswa   to service_role;
grant select on evaluasi_bk.v_guru    to service_role;

-- ######## dari: PENTING/migrasi_data_layanan.sql ########
-- ============================================================
-- MIGRASI DATA: evaluasi_bk.layanan
-- Sumber: RUANG_EVALUASI_MASTER_-_Layanan.csv (data ASLI dari sheet lama)
-- ------------------------------------------------------------
-- Data ini BERBEDA dari seed default di 09_schema_evaluasi_bk.sql,
-- jadi kalau seed sudah sempat dijalankan, script ini akan memperbaikinya
-- (pakai ON CONFLICT DO UPDATE, aman dijalankan berkali-kali):
--   - L04  "Klasikal" -> "Bimbingan Klasikal"
--   - L09  "Advokasi" komponen: Peminatan dan Perencanaan Individual -> Layanan Responsif
--   - L11  "Kolaborasi" komponen: Dukungan Sistem -> Layanan Responsif
--   - L12  "Kelas Besar" -> "Kelas Besar/Lintas Kelas"
--   - L13  "Program BK" -> "Program Bimbingan dan Konseling"
--   - L14  "Layanan BK Umum" -> "Kegiatan BK Secara Umum"
--   - L15  "Pribadi Guru BK" -> "Administrasi BK dan Pribadi Guru BK"
--   - L16-L21 BARU (tidak ada di seed) -- layanan yang sama tapi masuk
--     komponen "Peminatan dan Perencanaan Individual"
-- ============================================================

insert into evaluasi_bk.layanan (id_layanan, nama_layanan, target_evaluator, komponen) values
  ('L01', 'Konseling Individu', 'Siswa', 'Layanan Responsif'),
  ('L02', 'Konseling Kelompok', 'Siswa', 'Layanan Responsif'),
  ('L03', 'Bimbingan Kelompok', 'Siswa', 'Layanan Dasar'),
  ('L04', 'Bimbingan Klasikal', 'Siswa', 'Layanan Dasar'),
  ('L05', 'Konsultasi', 'Siswa', 'Layanan Responsif'),
  ('L06', 'Konferensi Kasus', 'Siswa', 'Layanan Responsif'),
  ('L07', 'Alih Tangan Kasus', 'Siswa', 'Layanan Responsif'),
  ('L08', 'Mediasi', 'Siswa', 'Layanan Responsif'),
  ('L09', 'Advokasi', 'Siswa', 'Layanan Responsif'),
  ('L10', 'Kunjungan Rumah', 'Siswa', 'Layanan Responsif'),
  ('L11', 'Kolaborasi', 'Siswa', 'Layanan Responsif'),
  ('L12', 'Kelas Besar/Lintas Kelas', 'Siswa', 'Layanan Dasar'),
  ('L13', 'Program Bimbingan dan Konseling', 'Guru,Kepsek,Ortu,Pengawas', 'Dukungan Sistem'),
  ('L14', 'Kegiatan BK Secara Umum', 'Guru,Kepsek,Ortu,Pengawas', 'Dukungan Sistem'),
  ('L15', 'Administrasi BK dan Pribadi Guru BK', 'Guru,Kepsek,Ortu,Pengawas', 'Dukungan Sistem'),
  ('L16', 'Konseling Individu', 'Siswa', 'Peminatan dan Perencanaan Individual'),
  ('L17', 'Bimbingan Klasikal', 'Siswa', 'Peminatan dan Perencanaan Individual'),
  ('L18', 'Bimbingan Kelompok', 'Siswa', 'Peminatan dan Perencanaan Individual'),
  ('L19', 'Kelas Besar/Lintas Kelas', 'Siswa', 'Peminatan dan Perencanaan Individual'),
  ('L20', 'Konsultasi', 'Siswa', 'Peminatan dan Perencanaan Individual'),
  ('L21', 'Kolaborasi', 'Siswa', 'Peminatan dan Perencanaan Individual')
on conflict (id_layanan) do update set
  nama_layanan     = excluded.nama_layanan,
  target_evaluator = excluded.target_evaluator,
  komponen         = excluded.komponen;

-- ######## dari: PENTING/migrasi_data_eval_proses.sql ########
-- ============================================================
-- MIGRASI DATA: evaluasi_bk.eval_proses
-- Sumber: RUANG_EVALUASI_MASTER_-_Eval_Proses.csv
-- 150 baris pernyataan (L01-L15 x 10 butir)
-- ------------------------------------------------------------
-- Tabel ini TIDAK punya unique constraint di id_pernyataan (hanya
-- 'id' bigint identity sebagai primary key), jadi supaya aman
-- dijalankan berkali-kali tanpa duplikat, insert memakai guard
-- NOT EXISTS berdasarkan id_pernyataan.
-- ============================================================

insert into evaluasi_bk.eval_proses (id_pernyataan, id_layanan, pernyataan)
select v.id_pernyataan, v.id_layanan, v.pernyataan
from (values
  ('L01_P1', 'L01', 'Konselor menunjukkan sikap empati dan penerimaan tanpa syarat selama sesi berlangsung'),
  ('L01_P2', 'L01', 'Konselor mampu menciptakan suasana aman dan nyaman sehingga saya bebas bercerita'),
  ('L01_P3', 'L01', 'Konselor mendengarkan dengan penuh perhatian tanpa memotong pembicaraan saya'),
  ('L01_P4', 'L01', 'Konselor membantu saya mengenali dan memahami akar permasalahan yang saya hadapi'),
  ('L01_P5', 'L01', 'Teknik atau metode yang digunakan konselor selama sesi terasa tepat dan efektif'),
  ('L01_P6', 'L01', 'Konselor bersikap netral dan tidak menghakimi pernyataan atau tindakan saya'),
  ('L01_P7', 'L01', 'Pertanyaan-pertanyaan yang diajukan konselor membantu saya menemukan sudut pandang baru'),
  ('L01_P8', 'L01', 'Konselor bersama saya merumuskan tujuan dan langkah solusi yang jelas serta realistis'),
  ('L01_P9', 'L01', 'Waktu dan durasi sesi konseling dikelola dengan baik dan efisien oleh konselor'),
  ('L01_P10', 'L01', 'Secara keseluruhan proses konseling berjalan secara profesional dan sesuai harapan'),
  ('L02_P1', 'L02', 'Konselor/pemimpin kelompok mampu menciptakan suasana awal yang akrab dan mencairkan kebekuan'),
  ('L02_P2', 'L02', 'Konselor bersikap adil dan memberikan kesempatan yang sama bagi setiap anggota untuk berbicara'),
  ('L02_P3', 'L02', 'Konselor mampu mengelola dinamika kelompok dengan baik saat terjadi perbedaan pendapat'),
  ('L02_P4', 'L02', 'Anggota kelompok saling mendengarkan dan menghormati ketika ada yang sedang bercerita'),
  ('L02_P5', 'L02', 'Setiap anggota kelompok merasa aman dan bebas mengekspresikan perasaannya tanpa takut dihakimi'),
  ('L02_P6', 'L02', 'Konselor membantu kelompok fokus pada topik utama dan tujuan yang ingin dicapai bersama'),
  ('L02_P7', 'L02', 'Aturan kelompok (seperti menjaga kerahasiaan dan saling menghargai) ditaati oleh seluruh anggota'),
  ('L02_P8', 'L02', 'Konselor memberikan respon atau umpan balik yang netral dan tidak memihak salah satu anggota'),
  ('L02_P9', 'L02', 'Proses diskusi kelompok berhasil menumbuhkan rasa saling mendukung (solidaritas) antar anggota'),
  ('L02_P10', 'L02', 'Sesi konseling kelompok berjalan tepat waktu dan setiap tahapan prosesnya terstruktur dengan baik'),
  ('L03_P1', 'L03', 'Topik atau materi yang dibahas dalam bimbingan kelompok sangat menarik dan sesuai dengan kebutuhan kami'),
  ('L03_P2', 'L03', 'Konselor/guru BK menyampaikan materi atau informasi dengan jelas dan mudah dipahami'),
  ('L03_P3', 'L03', 'Media atau alat bantu yang digunakan (jika ada) mempermudah pemahaman terhadap materi'),
  ('L03_P4', 'L03', 'Konselor mampu menghidupkan suasana kelompok sehingga diskusi tidak terasa membosankan'),
  ('L03_P5', 'L03', 'Seluruh anggota kelompok terlibat aktif dalam memberikan tanggapan, ide, atau pertanyaan'),
  ('L03_P6', 'L03', 'Konselor menghargai setiap pendapat yang disampaikan oleh anggota kelompok'),
  ('L03_P7', 'L03', 'Dinamika kelompok berjalan dengan tertib dan saling menghormati satu sama lain'),
  ('L03_P8', 'L03', 'Konselor membantu kelompok menarik kesimpulan atau manfaat yang jelas dari topik yang dibahas'),
  ('L03_P9', 'L03', 'Waktu pelaksanaan bimbingan kelompok efektif dan setiap tahapan berjalan secara terstruktur'),
  ('L03_P10', 'L03', 'Secara keseluruhan, kegiatan bimbingan kelompok ini memberikan wawasan baru yang bermanfaat bagi saya'),
  ('L04_P1', 'L04', 'Guru BK/Konselor menyampaikan materi layanan dengan suara yang jelas dan artikulasi yang baik'),
  ('L04_P2', 'L04', 'Materi yang disampaikan sangat relevan, menarik, dan sesuai dengan kebutuhan peserta didik saat ini'),
  ('L04_P3', 'L04', 'Metode penyampaian materi (seperti ceramah, diskusi, atau games) bervariasi dan tidak membosankan'),
  ('L04_P4', 'L04', 'Media pembelajaran yang digunakan (seperti PowerPoint, video, atau pamflet) menarik dan memperjelas materi'),
  ('L04_P5', 'L04', 'Guru BK mampu mengkondisikan dan mengelola kelas dengan baik sehingga suasana tetap kondusif'),
  ('L04_P6', 'L04', 'Peserta didik diberikan kesempatan yang luas untuk bertanya, berpendapat, atau merespon materi'),
  ('L04_P7', 'L04', 'Guru BK menunjukkan sikap yang ramah, terbuka, dan antusias selama memberikan layanan di kelas'),
  ('L04_P8', 'L04', 'Penjelasan Guru BK mudah dipahami dan membantu peserta didik menemukan solusi atau pandangan baru'),
  ('L04_P9', 'L04', 'Alokasi waktu layanan dikelola dengan baik mulai dari pembukaan, inti, hingga penutup'),
  ('L04_P10', 'L04', 'Secara keseluruhan, kegiatan layanan klasikal ini menciptakan interaksi yang aktif antara Guru BK dan peserta didik'),
  ('L05_P1', 'L05', 'Konselor/Konsultan menyambut kehadiran saya (siswa/orang tua) dengan ramah dan terbuka'),
  ('L05_P2', 'L05', 'Konselor memberikan perhatian penuh dan mendengarkan keluhan atau keperluan saya dengan sabar'),
  ('L05_P3', 'L05', 'Konselor menunjukkan sikap netral, tidak menghakimi, dan menghargai sudut pandang saya'),
  ('L05_P4', 'L05', 'Pihak konselor mampu memahami dengan cepat inti dari permasalahan atau kebutuhan yang saya sampaikan'),
  ('L05_P5', 'L05', 'Informasi, saran, atau edukasi yang diberikan konselor sangat jelas, logis, dan mudah dipahami'),
  ('L05_P6', 'L05', 'Konselor melibatkan saya secara aktif dalam mendiskusikan alternatif solusi atau langkah tindak lanjut'),
  ('L05_P7', 'L05', 'Suasana dan tempat pelaksanaan konsultasi terasa aman, nyaman, dan terjaga kerahasiaannya'),
  ('L05_P8', 'L05', 'Konselor menunjukkan penguasaan masalah dan profesionalisme yang tinggi selama sesi berlangsung'),
  ('L05_P9', 'L05', 'Waktu pelaksanaan konsultasi berjalan dengan efisien dan tepat sasaran sesuai kebutuhan saya'),
  ('L05_P10', 'L05', 'Secara keseluruhan, layanan konsultasi ini memberikan kejelasan dan membantu saya menentukan langkah terbaik kedepan'),
  ('L06_P1', 'L06', 'Seluruh pihak yang diundang (guru, manajemen sekolah, ahli, atau orang tua) hadir dan terlibat aktif dalam pembahasan'),
  ('L06_P2', 'L06', 'Pimpinan konferensi kasus mampu mengarahkan jalannya pertemuan secara terstruktur dan profesional'),
  ('L06_P3', 'L06', 'Pemaparan data dan informasi mengenai kasus siswa disampaikan secara objektif, akurat, dan komprehensif'),
  ('L06_P4', 'L06', 'Setiap peserta konferensi diberikan kesempatan yang sama untuk menyampaikan pandangan atau rekomendasi'),
  ('L06_P5', 'L06', 'Suasana pertemuan berjalan kondusif, tertib, dan fokus pada pemecahan masalah (solusi) untuk siswa'),
  ('L06_P6', 'L06', 'Aspek kerahasiaan data siswa (confidentiality) ditekankan bersama dan dijaga dengan baik oleh seluruh peserta'),
  ('L06_P7', 'L06', 'Pertemuan berhasil mengintegrasikan berbagai sudut pandang (akademik, perilaku, psikologis) menjadi satu pemahaman utuh'),
  ('L06_P8', 'L06', 'Konferensi kasus berhasil merumuskan rencana tindakan (action plan) dan pembagian peran yang jelas bagi setiap pihak'),
  ('L06_P9', 'L06', 'Waktu pelaksanaan konferensi kasus dikelola dengan efisien dan tepat waktu sesuai dengan agenda yang direncanakan'),
  ('L06_P10', 'L06', 'Secara keseluruhan, konferensi kasus ini menghasilkan rekomendasi terbaik dan langkah tindak lanjut yang realistis demi membantu siswa'),
  ('L07_P1', 'L07', 'Prosedur alih tangan kasus ke pihak ahli (psikolog, dokter, konselor lain, dll.) dijelaskan secara transparan kepada siswa atau orang tua'),
  ('L07_P2', 'L07', 'Konselor membantu menyiapkan dokumen, data, atau catatan perkembangan kasus siswa secara lengkap dan rapi sebelum dialihkan'),
  ('L07_P3', 'L07', 'Konselor melakukan komunikasi dan koordinasi yang baik dengan pihak ahli yang menerima alih tangan kasus tersebut'),
  ('L07_P4', 'L07', 'Keputusan alih tangan kasus diambil berdasarkan pertimbangan kebutuhan mendesak siswa dan keterbatasan wewenang konselor'),
  ('L07_P5', 'L07', 'Siswa atau orang tua merasa dilibatkan dan dimintai persetujuan (informed consent) sebelum proses alih tangan kasus dilakukan'),
  ('L07_P6', 'L07', 'Proses peralihan penanganan dari konselor ke pihak ahli berjalan dengan cepat, lancar, dan tanpa kendala birokrasi'),
  ('L07_P7', 'L07', 'Konselor tetap menunjukkan kepedulian dengan memantau perkembangan awal setelah siswa dialihkan ke pihak ahli'),
  ('L07_P8', 'L07', 'Informasi mengenai alasan dan tujuan alih tangan kasus disampaikan dengan bahasa yang santun sehingga tidak membuat siswa/orang tua cemas'),
  ('L07_P9', 'L07', 'Kerahasiaan data pribadi siswa tetap dijaga dengan aman selama proses pengiriman berkas atau informasi ke pihak penerima kasus'),
  ('L07_P10', 'L07', 'Secara keseluruhan, proses alih tangan kasus ini dilakukan secara profesional demi kepentingan terbaik dan pemulihan siswa'),
  ('L08_P1', 'L08', 'Konselor/Mediator bersikap netral dan tidak memihak kepada salah satu pihak yang sedang berselisih'),
  ('L08_P2', 'L08', 'Mediator mampu menciptakan suasana pertemuan yang tenang dan mengendalikan ketegangan antar pihak'),
  ('L08_P3', 'L08', 'Setiap pihak yang terlibat diberikan waktu dan kesempatan yang sama untuk menyampaikan kronologi atau pendapatnya'),
  ('L08_P4', 'L08', 'Mediator mendengarkan argumen dari kedua belah pihak secara objektif tanpa melakukan interupsi yang tidak perlu'),
  ('L08_P5', 'L08', 'Mediator berhasil memfasilitasi komunikasi yang macet menjadi lebih terbuka dan saling mendengarkan'),
  ('L08_P6', 'L08', 'Fokus pembicaraan diarahkan pada pencarian solusi bersama, bukan pada saling menyalahkan atau mencari siapa yang salah'),
  ('L08_P7', 'L08', 'Aturan main mediasi (seperti tidak boleh memotong pembicaraan dan saling menghormati) ditegakkan dengan baik oleh mediator'),
  ('L08_P8', 'L08', 'Mediator membantu para pihak memahami sudut pandang dan kepentingan satu sama lain secara lebih jernih'),
  ('L08_P9', 'L08', 'Pertemuan mediasi berhasil merumuskan kesepakatan damai atau jalan tengah yang disetujui dan ditandatangani bersama tanpa paksaan'),
  ('L08_P10', 'L08', 'Secara keseluruhan, proses mediasi berjalan secara profesional, adil, dan efisien dalam menyelesaikan konflik yang terjadi'),
  ('L09_P1', 'L09', 'Konselor menunjukkan keberpihakan dan kepedulian yang tinggi terhadap hak-hak siswa yang perlu dibela'),
  ('L09_P2', 'L09', 'Konselor melakukan telaah atau analisis yang mendalam terhadap masalah atau ketidakadilan yang dihadapi oleh siswa'),
  ('L09_P3', 'L09', 'Konselor membangun komunikasi yang santun namun tegas dengan pihak-pihak terkait (guru, sekolah, atau pihak luar) untuk menyelesaikan masalah'),
  ('L09_P4', 'L09', 'Langkah-langkah advokasi yang direncanakan oleh konselor didiskusikan dan disetujui terlebih dahulu oleh siswa atau orang tua'),
  ('L09_P5', 'L09', 'Konselor mampu menyampaikan argumen dan data pendukung secara objektif untuk meyakinkan pihak pengambil keputusan'),
  ('L09_P6', 'L09', 'Proses pembelaan atau advokasi yang dilakukan tetap menjaga nama baik dan kehormatan diri siswa serta keluarga'),
  ('L09_P7', 'L09', 'Konselor bersikap responsif dan cepat bertindak ketika ada indikasi pelanggaran terhadap hak atau kenyamanan belajar siswa'),
  ('L09_P8', 'L09', 'Konselor memfasilitasi pertemuan atau mediasi antara siswa/orang tua dengan pihak yang berwenang secara kondusif'),
  ('L09_P9', 'L09', 'Setiap hambatan atau tantangan yang muncul selama proses advokasi dikomunikasikan secara transparan kepada siswa atau orang tua'),
  ('L09_P10', 'L09', 'Secara keseluruhan, tindakan advokasi yang dilakukan konselor berhasil membuka jalan penyelesaian yang adil bagi siswa'),
  ('L10_P1', 'L10', 'Konselor/Guru BK melakukan konfirmasi dan menyepakati waktu kunjungan terlebih dahulu bersama orang tua/keluarga siswa'),
  ('L10_P2', 'L10', 'Konselor menyampaikan maksud dan tujuan kunjungan rumah dengan bahasa yang sopan dan mudah dipahami'),
  ('L10_P3', 'L10', 'Kehadiran konselor disambut dengan baik, terbuka, dan penuh penerimaan oleh pihak keluarga siswa'),
  ('L10_P4', 'L10', 'Konselor menunjukkan sikap empati, ramah, dan menghargai kondisi serta situasi rumah keluarga siswa'),
  ('L10_P5', 'L10', 'Konselor mampu membangun komunikasi dan interaksi yang akrab dengan orang tua atau anggota keluarga yang hadir'),
  ('L10_P6', 'L10', 'Wawancara atau diskusi mengenai kondisi siswa mengalir secara natural tanpa membuat pihak keluarga merasa diinterogasi'),
  ('L10_P7', 'L10', 'Konselor dan orang tua berhasil bertukar informasi secara objektif mengenai perkembangan dan hambatan siswa di sekolah maupun di rumah'),
  ('L10_P8', 'L10', 'Pertemuan kunjungan rumah berhasil merumuskan kerja sama atau kesepakatan nyata antara sekolah dan orang tua dalam mendampingi siswa'),
  ('L10_P9', 'L10', 'Konselor memastikan dan menekankan bahwa segala informasi yang diperoleh selama kunjungan rumah akan dijaga kerahasiaannya'),
  ('L10_P10', 'L10', 'Secara keseluruhan, pelaksanaan kunjungan rumah berjalan secara efektif, tepat waktu, dan memberikan pemahaman yang lebih mendalam bagi konselor'),
  ('L11_P1', 'L11', 'Konselor dan mitra kolaborasi memiliki persepsi serta pemahaman yang sama mengenai tujuan bantuan yang akan diberikan kepada siswa'),
  ('L11_P2', 'L11', 'Komunikasi dan koordinasi antar pihak yang terlibat dalam kolaborasi berjalan dengan lancar, terbuka, dan intensif'),
  ('L11_P3', 'L11', 'Setiap pihak dalam kolaborasi memahami dan menjalankan peran serta tanggung jawabnya masing-masing secara konsekuen'),
  ('L11_P4', 'L11', 'Konselor dan mitra saling menghargai keahlian, sudut pandang, dan masukan yang diberikan selama proses kerja sama'),
  ('L11_P5', 'L11', 'Perencanaan program atau tindakan untuk siswa disusun bersama secara matang, realistis, dan terstruktur'),
  ('L11_P6', 'L11', 'Proses pengambilan keputusan dalam kolaborasi dilakukan secara musyawarah dan mengutamakan kepentingan terbaik siswa'),
  ('L11_P7', 'L11', 'Pembagian data atau informasi terkait perkembangan siswa dilakukan secara proporsional dan tetap menjaga asas kerahasiaan'),
  ('L11_P8', 'L11', 'Setiap hambatan yang muncul di lapangan didiskusikan bersama untuk menemukan solusi atau penyesuaian strategi dengan cepat'),
  ('L11_P9', 'L11', 'Waktu dan jadwal pertemuan koordinasi kolaborasi disepakati bersama dan berjalan dengan disiplin serta efisien'),
  ('L11_P10', 'L11', 'Secara keseluruhan, kerja sama tim (kolaborasi) ini berjalan solid, profesional, dan berdampak positif bagi penanganan siswa'),
  ('L12_P1', 'L12', 'Konselor/Guru BK menyampaikan materi dengan volume suara dan artikulasi yang jelas hingga terdengar oleh seluruh peserta di ruangan'),
  ('L12_P2', 'L12', 'Materi yang disajikan bersifat umum, menarik, dan sangat relevan dengan kebutuhan seluruh angkatan atau lintas kelas yang hadir'),
  ('L12_P3', 'L12', 'Metode penyampaian materi (seperti seminar, bimbingan klasikal gabungan, atau talkshow) dikemas secara interaktif dan tidak menjemukan'),
  ('L12_P4', 'L12', 'Media visual atau teknologi yang digunakan (seperti proyektor besar, sound system, atau video) berfungsi dengan baik dan mendukung penyajian materi'),
  ('L12_P5', 'L12', 'Konselor bersama tim mampu mengondisikan, menertibkan, dan mengelola jumlah peserta yang besar sehingga suasana tetap kondusif'),
  ('L12_P6', 'L12', 'Panitia atau konselor memberikan ruang dan kesempatan bagi perwakilan tiap kelas untuk bertanya atau memberikan tanggapan'),
  ('L12_P7', 'L12', 'Konselor menunjukkan antusiasme dan energi yang tinggi sehingga mampu mempertahankan fokus perhatian peserta yang jumlahnya banyak'),
  ('L12_P8', 'L12', 'Pengaturan tata letak ruangan, tempat duduk, dan fasilitas pendukung lainnya nyaman bagi para peserta lintas kelas'),
  ('L12_P9', 'L12', 'Alokasi waktu untuk setiap sesi (pemaparan, tanya jawab, dan ice breaking) dikelola secara disiplin dan tepat waktu'),
  ('L12_P10', 'L12', 'Secara keseluruhan, layanan kelas besar ini berhasil menyampaikan informasi penting secara massal dengan efektif dan terstruktur'),
  ('L13_P1', 'L13', 'Program layanan BK yang disusun berbasis pada analisis kebutuhan (need assessment) peserta didik yang akurat dan faktual'),
  ('L13_P2', 'L13', 'Struktur dan komponen program (layanan dasar, peminatan/perencanaan individual, responsif, dan dukungan sistem) disusun secara sistematis'),
  ('L13_P3', 'L13', 'Konselor/Guru BK menunjukkan dokumen administrasi dan perencanaan layanan yang lengkap, rapi, serta berkala'),
  ('L13_P4', 'L13', 'Pelaksanaan layanan BK di lapangan berjalan konsisten dan sesuai dengan jadwal serta kalender program yang telah direncanakan'),
  ('L13_P5', 'L13', 'Konselor/Guru BK mampu mengelola alokasi anggaran dan fasilitas pendukung layanan secara efektif dan bertanggung jawab'),
  ('L13_P6', 'L13', 'Koordinasi dan kolaborasi yang dibangun Konselor/Guru BK dengan pihak sekolah (Kepala Sekolah, Wali Kelas, Guru Mapel) berjalan harmonis'),
  ('L13_P7', 'L13', 'Konselor/Guru BK secara aktif mengikuti kegiatan pengembangan keprofesian berkelanjutan (MGBK, seminar, atau pelatihan) untuk meningkatkan kualitas layanan'),
  ('L13_P8', 'L13', 'Proses pemantauan dan pencatatan perkembangan siswa (buku kasus, kartu konseling, atau basis data) dilakukan secara tertib dan akuntabel'),
  ('L13_P9', 'L13', 'Konselor/Guru BK menunjukkan profesionalisme, integritas, dan kepatuhan yang tinggi terhadap kode etik profesi bimbingan dan konseling'),
  ('L13_P10', 'L13', 'Secara keseluruhan, pelaksanaan program BK menunjukkan akuntabilitas yang baik dan berkontribusi nyata terhadap pencapaian mutu pendidikan di sekolah'),
  ('L14_P1', 'L14', 'Kegiatan layanan BK dirancang dan dilaksanakan berdasarkan hasil analisis kebutuhan peserta didik yang nyata'),
  ('L14_P2', 'L14', 'Konselor/Guru BK menyampaikan informasi mengenai jenis-jenis layanan BK secara jelas kepada seluruh peserta didik'),
  ('L14_P3', 'L14', 'Pelaksanaan berbagai kegiatan layanan BK berjalan secara terjadwal, konsisten, dan terstruktur dengan baik'),
  ('L14_P4', 'L14', 'Fasilitas, sarana, dan prasarana pendukung kegiatan layanan BK dimanfaatkan secara optimal untuk kenyamanan siswa'),
  ('L14_P5', 'L14', 'Konselor/Guru BK menunjukkan sikap yang ramah, terbuka, dan mudah ditemui oleh siswa yang membutuhkan bantuan'),
  ('L14_P6', 'L14', 'Setiap kegiatan layanan yang diberikan mampu mendorong partisipasi aktif dan antusiasme dari peserta didik'),
  ('L14_P7', 'L14', 'Hubungan kerja sama antara Guru BK dengan pihak terkait (orang tua, guru, manajemen sekolah) terjalin dengan sangat baik'),
  ('L14_P8', 'L14', 'Proses pencatatan, pelaporan, dan dokumentasi setiap kegiatan layanan BK dilakukan secara tertib dan rapi'),
  ('L14_P9', 'L14', 'Konselor/Guru BK selalu menjaga kerahasiaan data dan asas profesionalisme dalam setiap kegiatan layanan yang diberikan'),
  ('L14_P10', 'L14', 'Secara keseluruhan, rangkaian kegiatan layanan BK yang diselenggarakan mampu memfasilitasi perkembangan optimal peserta didik'),
  ('L15_P1', 'L15', 'Guru BK memiliki dan menyusun dokumen administrasi (propro, prota, promes, silabus, RPLBK) secara lengkap dan sistematis'),
  ('L15_P2', 'L15', 'Pencatatan data siswa, buku kasus, dan dokumentasi hasil layanan (konseling, kelompok, dll.) diarsipkan dengan rapi dan berbasis IT/digital'),
  ('L15_P3', 'L15', 'Laporan pelaksanaan program (lapelprog) serta evaluasi hasil layanan disusun secara berkala, akurat, dan tepat waktu'),
  ('L15_P4', 'L15', 'Guru BK tertib dalam mengelola presensi, agenda kerja harian, dan jurnalisasi aktivitas layanan bimbingan konseling'),
  ('L15_P5', 'L15', 'Penyediaan dan pembaruan data papan bimbingan atau instrumen asesmen dilakukan secara periodik dan informatif'),
  ('L15_P6', 'L15', 'Guru BK menampilkan kepribadian yang mantap, stabil, dewasa, dan bertindak sesuai dengan norma hukum serta sosial'),
  ('L15_P7', 'L15', 'Guru BK menunjukkan sikap ramah, peduli, dan empati yang tinggi dalam berinteraksi dengan seluruh warga sekolah'),
  ('L15_P8', 'L15', 'Guru BK berpenampilan rapi, berwibawa, dan mampu menjadi teladan (role model) yang baik bagi para peserta didik'),
  ('L15_P9', 'L15', 'Guru BK menunjukkan integritas, kedisiplinan kerja yang tinggi, dan memegang teguh asas kerahasiaan kode etik profesi'),
  ('L15_P10', 'L15', 'Guru BK menunjukkan keterbukaan terhadap kritik dan saran dari atasan/pengawas demi peningkatan mutu pelayanan bimbingan konseling')
) as v(id_pernyataan, id_layanan, pernyataan)
where not exists (
  select 1 from evaluasi_bk.eval_proses e where e.id_pernyataan = v.id_pernyataan
);

-- ######## dari: PENTING/migrasi_data_eval_hasil.sql ########
-- ============================================================
-- MIGRASI DATA: evaluasi_bk.eval_hasil
-- Sumber: RUANG_EVALUASI_MASTER_-_Eval_Hasil.csv
-- 150 baris pernyataan (L01-L15 x 10 butir)
-- ------------------------------------------------------------
-- Tabel ini TIDAK punya unique constraint di id_pernyataan (hanya
-- 'id' bigint identity sebagai primary key), jadi supaya aman
-- dijalankan berkali-kali tanpa duplikat, insert memakai guard
-- NOT EXISTS berdasarkan id_pernyataan.
-- ============================================================

insert into evaluasi_bk.eval_hasil (id_pernyataan, id_layanan, pernyataan)
select v.id_pernyataan, v.id_layanan, v.pernyataan
from (values
  ('L01_H1', 'L01', 'Saya merasa beban pikiran atau emosi negatif saya berkurang setelah mengikuti sesi konseling'),
  ('L01_H2', 'L01', 'Saya memperoleh pemahaman baru yang lebih mendalam mengenai akar permasalahan yang saya hadapi'),
  ('L01_H3', 'L01', 'Saya mampu mengenali potensi, kelebihan, maupun kelemahan diri saya dengan lebih objektif'),
  ('L01_H4', 'L01', 'Saya berhasil merumuskan langkah-langkah atau rencana tindakan yang jelas untuk mengatasi masalah saya'),
  ('L01_H5', 'L01', 'Saya merasa lebih percaya diri dan termotivasi untuk menghadapi perubahan atau situasi yang sulit'),
  ('L01_H6', 'L01', 'Saya dapat mengendalikan emosi dan merespon situasi penuh tekanan dengan cara yang lebih positif'),
  ('L01_H7', 'L01', 'Terdapat perubahan perilaku ke arah yang lebih baik dan produktif dalam kehidupan sehari-hari saya'),
  ('L01_H8', 'L01', 'Saya mampu mengambil keputusan secara mandiri tanpa bergantung penuh pada orang lain'),
  ('L01_H9', 'L01', 'Hubungan interpersonal saya dengan orang-orang di sekitar (keluarga, teman, guru) menjadi lebih baik'),
  ('L01_H10', 'L01', 'Secara keseluruhan, saya merasa layanan konseling ini memberikan dampak positif yang nyata bagi kehidupan saya'),
  ('L02_H1', 'L02', 'Saya merasa beban pikiran atau emosi negatif saya berkurang setelah berbagi cerita di dalam kelompok'),
  ('L02_H2', 'L02', 'Saya memperoleh pemahaman dan sudut pandang baru setelah mendengarkan pengalaman dari anggota kelompok lain'),
  ('L02_H3', 'L02', 'Saya menyadari bahwa saya tidak sendirian dalam menghadapi permasalahan yang serupa'),
  ('L02_H4', 'L02', 'Saya berhasil merumuskan rencana tindakan yang jelas berdasarkan masukan positif dari anggota kelompok dan konselor'),
  ('L02_H5', 'L02', 'Saya merasa lebih percaya diri untuk berinteraksi dan mengemukakan pendapat di depan orang banyak'),
  ('L02_H6', 'L02', 'Saya menjadi lebih mampu berempati dan menghargai perbedaan pandangan orang lain dalam kehidupan sehari-hari'),
  ('L02_H7', 'L02', 'Terdapat perubahan perilaku ke arah yang lebih positif setelah menerapkan hasil diskusi kelompok'),
  ('L02_H8', 'L02', 'Saya merasa mendapatkan dukungan moral (solidaritas) yang kuat dari sesama anggota kelompok untuk berubah'),
  ('L02_H9', 'L02', 'Saya mampu mengambil keputusan yang lebih bijak terkait masalah yang sedang saya hadapi'),
  ('L02_H10', 'L02', 'Secara keseluruhan, keikutsertaan dalam konseling kelompok ini memberikan dampak positif yang nyata bagi diri saya'),
  ('L03_H1', 'L03', 'Saya memperoleh pengetahuan dan wawasan baru yang mendalam terkait topik yang dibahas dalam kelompok'),
  ('L03_H2', 'L03', 'Saya memahami pentingnya menerapkan informasi yang didapat dari bimbingan kelompok dalam kehidupan sehari-hari'),
  ('L03_H3', 'L03', 'Saya mampu mengenali sikap atau perilaku diri saya yang perlu diperbaiki setelah mengikuti kegiatan ini'),
  ('L03_H4', 'L03', 'Saya merasa termotivasi untuk mengembangkan potensi diri berdasarkan materi yang telah didiskusikan'),
  ('L03_H5', 'L03', 'Saya memiliki keterampilan baru (seperti komunikasi, manajemen waktu, dll.) sesuai dengan tema bimbingan'),
  ('L03_H6', 'L03', 'Saya menjadi lebih berani dan percaya diri dalam menyampaikan pendapat di depan orang lain'),
  ('L03_H7', 'L03', 'Saya mampu menyusun rencana atau langkah konkret untuk masa depan berdasarkan arahan dari kelompok'),
  ('L03_H8', 'L03', 'Saya dapat menentukan pilihan atau mengambil keputusan dengan lebih mantap terkait topik yang dibahas'),
  ('L03_H9', 'L03', 'Terjadi perubahan sikap atau cara berpikir saya ke arah yang lebih positif setelah kegiatan bimbingan selesai'),
  ('L03_H10', 'L03', 'Secara keseluruhan, materi dan hasil diskusi dalam bimbingan kelompok ini sangat bermanfaat bagi perkembangan diri saya'),
  ('L04_H1', 'L04', 'Saya memperoleh pengetahuan, pemahaman, dan wawasan baru yang bermanfaat dari materi yang disampaikan di kelas'),
  ('L04_H2', 'L04', 'Saya memahami dengan jelas pentingnya materi layanan tersebut bagi kehidupan dan masa depan saya'),
  ('L04_H3', 'L04', 'Saya mampu mengidentifikasi perilaku atau kebiasaan saya yang perlu diperbaiki berdasarkan materi kelas'),
  ('L04_H4', 'L04', 'Saya merasa termotivasi untuk menerapkan nilai-nilai atau tips positif dari materi tersebut dalam kehidupan sehari-hari'),
  ('L04_H5', 'L04', 'Saya memiliki gambaran atau pandangan yang lebih jelas dalam menentukan pilihan atau mengambil keputusan'),
  ('L04_H6', 'L04', 'Saya merasa lebih percaya diri untuk menghadapi tantangan (akademik/pribadi/sosial/karir) setelah mengikuti layanan ini'),
  ('L04_H7', 'L04', 'Saya mampu menyusun langkah atau rencana kegiatan konkret untuk mengembangkan potensi diri saya'),
  ('L04_H8', 'L04', 'Terjadi perubahan sikap atau cara berpikir saya ke arah yang lebih positif setelah menerima layanan klasikal'),
  ('L04_H9', 'L04', 'Saya dapat membagikan atau mendiskusikan informasi yang saya dapatkan ini dengan teman atau keluarga'),
  ('L04_H10', 'L04', 'Secara keseluruhan, materi yang diberikan di kelas sangat membantu pemecahan masalah atau pengembangan diri saya'),
  ('L05_H1', 'L05', 'Saya memperoleh kejelasan, pemahaman, dan informasi yang akurat terkait permasalahan yang dikonsultasikan'),
  ('L05_H2', 'L05', 'Beban pikiran, kecemasan, atau Kebingungan yang saya rasakan berkurang setelah mendapatkan layanan konsultasi'),
  ('L05_H3', 'L05', 'Saya mampu melihat akar permasalahan dari sudut pandang yang lebih luas, objektif, dan positif'),
  ('L05_H4', 'L05', 'Saya berhasil mendapatkan alternatif solusi atau strategi yang konkret untuk mengatasi situasi yang dihadapi'),
  ('L05_H5', 'L05', 'Saya merasa lebih percaya diri dan siap dalam mengambil keputusan atau tindakan selanjutnya'),
  ('L05_H6', 'L05', 'Terjadi peningkatan pemahaman atau komunikasi yang lebih baik antara pihak orang tua dan siswa di rumah'),
  ('L05_H7', 'L05', 'Saya mampu menyusun rencana langkah tindak lanjut yang realistis untuk mendukung perkembangan siswa'),
  ('L05_H8', 'L05', 'Saya merasa memiliki bekal pengetahuan atau pola asuh/pola belajar yang lebih efektif dari sebelumnya'),
  ('L05_H9', 'L05', 'Terdapat perubahan sikap atau perilaku ke arah yang lebih positif pada siswa setelah konsultasi dilakukan'),
  ('L05_H10', 'L05', 'Secara keseluruhan, hasil dari layanan konsultasi ini memberikan dampak yang sangat membantu dan memuaskan bagi saya'),
  ('L06_H1', 'L06', 'Semua pihak yang hadir memiliki pemahaman yang sama dan mendalam mengenai akar masalah siswa'),
  ('L06_H2', 'L06', 'Data dan informasi dari berbagai pihak berhasil disatukan sehingga menghasilkan gambaran kondisi siswa yang utuh'),
  ('L06_H3', 'L06', 'Konferensi kasus berhasil merumuskan rekomendasi atau rencana tindakan yang konkret dan terstruktur untuk membantu siswa'),
  ('L06_H4', 'L06', 'Setiap pihak yang terlibat menyepakati pembagian peran dan tanggung jawab yang jelas dalam proses pendampingan siswa'),
  ('L06_H5', 'L06', 'Beban psikologis atau kebingungan pihak orang tua berkurang karena mendapat dukungan penuh dari sekolah'),
  ('L06_H6', 'L06', 'Siswa mendapatkan kepastian penanganan yang adil dan bijaksana berdasarkan keputusan bersama'),
  ('L06_H7', 'L06', 'Terjalin komitmen dan kerja sama yang lebih kuat serta sinkron antara pihak rumah dan pihak sekolah'),
  ('L06_H8', 'L06', 'Konferensi kasus berhasil mengidentifikasi dan mengantisipasi hambatan lebih lanjut pada diri siswa'),
  ('L06_H9', 'L06', 'Pihak sekolah dan orang tua memperoleh alternatif solusi atau rujukan ahli yang tepat sesuai kebutuhan kasus'),
  ('L06_H10', 'L06', 'Secara keseluruhan hasil konferensi kasus memberikan arah penyelesaian masalah yang jelas demi kepentingan terbaik siswa'),
  ('L07_H1', 'L07', 'Siswa mendapatkan penanganan dan bantuan yang lebih tepat serta spesifik dari ahli yang kompeten di bidangnya'),
  ('L07_H2', 'L07', 'Akar permasalahan siswa yang kompleks berhasil didiagnosis secara lebih profesional oleh ahli rujukan'),
  ('L07_H3', 'L07', 'Beban psikologis atau hambatan berat yang dialami siswa berangsur-angsur berkurang setelah ditangani oleh ahli'),
  ('L07_H4', 'L07', 'Orang tua mendapatkan kejelasan dan arahan penanganan yang lebih akurat terkait kondisi khusus yang dialami anaknya'),
  ('L07_H5', 'L07', 'Terdapat perkembangan atau perubahan perilaku yang signifikan ke arah yang lebih positif pada diri siswa'),
  ('L07_H6', 'L07', 'Kerja sama dan jalur komunikasi antara Guru BK, orang tua, dan ahli rujukan terjalin dengan sangat baik'),
  ('L07_H7', 'L07', 'Siswa dan orang tua merasa puas dan terbantu dengan proses rekomendasi alih tangan kasus yang diberikan oleh sekolah'),
  ('L07_H8', 'L07', 'Guru BK mendapatkan laporan atau rekomendasi balik yang jelas dari ahli sebagai dasar pendampingan lanjutan di sekolah'),
  ('L07_H9', 'L07', 'Kasus atau masalah kritis siswa dapat tertangani dengan aman dan profesional tanpa melanggar batas wewenang Guru BK'),
  ('L07_H10', 'L07', 'Secara keseluruhan proses alih tangan kasus ini berhasil memberikan solusi terbaik dan memulihkan kondisi siswa'),
  ('L08_H1', 'L08', 'Pihak-pihak yang berselisih berhasil meredakan ketegangan, emosi, dan kesalahpahaman di antara mereka'),
  ('L08_H2', 'L08', 'Masing-masing pihak memperoleh pemahaman yang objektif mengenai duduk perkara dan sudut pandang pihak lain'),
  ('L08_H3', 'L08', 'Kedua belah pihak secara sukarela menyepakati solusi atau jalan tengah yang menguntungkan semua pihak (win-win solution)'),
  ('L08_H4', 'L08', 'Terjalin kembali hubungan komunikasi yang baik, sehat, dan saling menghormati di antara pihak yang bermediasi'),
  ('L08_H5', 'L08', 'Pihak-pihak yang terlibat berkomitmen untuk saling memaafkan dan tidak memperpanjang konflik di masa depan'),
  ('L08_H6', 'L08', 'Tercapai kesepakatan tertulis atau lisan yang jelas mengenai hak dan kewajiban masing-masing pihak setelah mediasi'),
  ('L08_H7', 'L08', 'Rasa aman, nyaman, dan harmonis dalam lingkungan belajar atau interaksi sosial kembali tercipta'),
  ('L08_H8', 'L08', 'Para pihak yang berselisih merasa diperlakukan secara adil, netral, dan tidak memihak oleh Guru BK selama proses mediasi'),
  ('L08_H9', 'L08', 'Kedua belah pihak menyadari kesalahan masing-masing dan belajar bagaimana cara menyelesaikan konflik secara damai'),
  ('L08_H10', 'L08', 'Secara keseluruhan layanan mediasi ini berhasil menyelesaikan perselisihan dengan tuntas dan mengembalikan kedamaian'),
  ('L09_H1', 'L09', 'Hak-hak siswa yang sebelumnya terhambat atau dirugikan berhasil dipulihkan kembali dengan baik'),
  ('L09_H2', 'L09', 'Siswa terhindar dari perlakuan diskriminatif, salah paham, atau ketidakadilan di lingkungan sekolah'),
  ('L09_H3', 'L09', 'Terciptanya kebijakan atau keputusan sekolah yang lebih ramah, adil, dan berpihak pada kepentingan terbaik siswa'),
  ('L09_H4', 'L09', 'Siswa kembali mendapatkan kesempatan yang sama untuk mengikuti kegiatan belajar atau ujian tanpa hambatan'),
  ('L09_H5', 'L09', 'Pihak-pihak terkait (guru, manajemen, atau teman) memahami kondisi objektif siswa dan menghentikan stigma negatif'),
  ('L09_H6', 'L09', 'Siswa merasa mendapatkan perlindungan, rasa aman, dan dukungan moral yang kuat dari Guru BK'),
  ('L09_H7', 'L09', 'Orang tua siswa merasa terbantu karena aspirasi dan hak anaknya tersampaikan dengan baik kepada pihak sekolah'),
  ('L09_H8', 'L09', 'Siswa menjadi lebih percaya diri karena merasa dihargai dan diperlakukan secara adil di sekolah'),
  ('L09_H9', 'L09', 'Terbangunnya kesepakatan atau solusi alternatif yang menyelamatkan keberlanjutan studi dan masa depan siswa'),
  ('L09_H10', 'L09', 'Secara keseluruhan layanan advokasi ini berhasil menyelesaikan hambatan sistemik atau keadilan yang dihadapi oleh siswa'),
  ('L10_H1', 'L10', 'Guru BK mendapatkan gambaran dan data yang akurat mengenai kondisi keluarga, lingkungan rumah, serta latar belakang siswa'),
  ('L10_H2', 'L10', 'Terungkapnya faktor penyebab utama dari permasalahan siswa yang selama ini tidak terdeteksi di lingkungan sekolah'),
  ('L10_H3', 'L10', 'Terjalinnya hubungan silaturahmi, komunikasi, dan saling pengertian yang lebih erat antara pihak sekolah dan orang tua'),
  ('L10_H4', 'L10', 'Orang tua memahami dengan jelas kondisi, perkembangan, atau hambatan yang dihadapi anaknya selama berada di sekolah'),
  ('L10_H5', 'L10', 'Tercapainya komitmen dan kesepakatan bersama antara orang tua dan Guru BK dalam melakukan pengawasan serta pembimbingan siswa'),
  ('L10_H6', 'L10', 'Orang tua merasa diperhatikan dan terbantu oleh pihak sekolah dalam mencari solusi atas permasalahan putra-putrinya'),
  ('L10_H7', 'L10', 'Terdapat perubahan perilaku dan motivasi yang positif pada diri siswa setelah dilakukan kunjungan rumah'),
  ('L10_H8', 'L10', 'Siswa merasa lebih didukung karena adanya sinergi dan perhatian yang selaras antara orang tua dan guru di sekolah'),
  ('L10_H9', 'L10', 'Orang tua mendapatkan edukasi atau arahan mengenai pola asuh dan penyediaan fasilitas belajar yang lebih kondusif di rumah'),
  ('L10_H10', 'L10', 'Secara keseluruhan kegiatan kunjungan rumah ini berhasil menciptakan kerja sama yang efektif demi keberhasilan studi siswa'),
  ('L11_H1', 'L11', 'Terjalinnya sinergi dan komunikasi yang intensif antara Guru BK dengan pihak terkait dalam menangani kebutuhan siswa'),
  ('L11_H2', 'L11', 'Pihak mitra kolaborasi memberikan kontribusi nyata dalam bentuk data, keahlian, atau fasilitas yang mendukung layanan BK'),
  ('L11_H3', 'L11', 'Permasalahan siswa dapat diselesaikan secara lebih cepat, komprehensif, dan efektif melalui penanganan lintas fungsi'),
  ('L11_H4', 'L11', 'Terciptanya kesepahaman dan pembagian peran yang jelas antara Guru BK dengan guru mata pelajaran, wali kelas, atau orang tua'),
  ('L11_H5', 'L11', 'Siswa mendapatkan program pengayaan atau bimbingan yang lebih variatif hasil dari kerja sama sekolah dengan instansi luar'),
  ('L11_H6', 'L11', 'Meningkatnya kepedulian dan keterlibatan aktif seluruh warga sekolah dalam mendukung keberhasilan program bimbingan konseling'),
  ('L11_H7', 'L11', 'Orang tua merasa lebih tenang dan terbantu karena penanganan anak mereka didukung oleh tim atau pihak-pihak yang berkompeten'),
  ('L11_H8', 'L11', 'Terwujudnya program pencegahan masalah (seperti sosialisasi bahaya narkoba, perundungan, dll.) yang sukses berkat kemitraan yang kuat'),
  ('L11_H9', 'L11', 'Terdapat perubahan perilaku atau peningkatan prestasi siswa yang signifikan dampak dari konsistensi pengawasan bersama'),
  ('L11_H10', 'L11', 'Secara keseluruhan kegiatan kolaborasi ini berhasil mengoptimalkan seluruh potensi lingkungan demi perkembangan terbaik siswa'),
  ('L12_H1', 'L12', 'Saya memperoleh informasi dan wawasan baru yang sangat penting terkait topik yang disampaikan dalam forum besar'),
  ('L12_H2', 'L12', 'Saya memahami relevansi materi yang disampaikan dengan kebutuhan pengembangan diri atau perencanaan karir saya'),
  ('L12_H3', 'L12', 'Saya merasa termotivasi untuk menerapkan poin-poin positif dari pemateri dalam kehidupan dan kegiatan belajar sehari-hari'),
  ('L12_H4', 'L12', 'Saya mampu mengidentifikasi peluang atau tantangan masa depan berdasarkan materi lintas kelas yang telah diikuti'),
  ('L12_H5', 'L12', 'Saya mendapatkan kejelasan mengenai aturan, program sekolah, atau informasi eksternal (seperti perkuliahan/dunia kerja)'),
  ('L12_H6', 'L12', 'Saya merasa lebih percaya diri dalam menentukan target atau langkah konkret untuk mencapai tujuan akademik dan pribadi'),
  ('L12_H7', 'L12', 'Saya dapat bertukar pikiran atau mendapatkan inspirasi dari sudut pandang teman-teman di luar kelas saya sendiri'),
  ('L12_H8', 'L12', 'Terjadi perubahan cara berpikir atau sikap saya ke arah yang lebih positif setelah mengikuti kegiatan massal ini'),
  ('L12_H9', 'L12', 'Saya merasa terinspirasi oleh materi atau tokoh pembicara yang dihadirkan dalam layanan kelas besar tersebut'),
  ('L12_H10', 'L12', 'Secara keseluruhan materi dalam bimbingan lintas kelas ini sangat berdampak positif bagi perluasan wawasan dan masa depan saya'),
  ('L13_H1', 'L13', 'Program BK terbukti efektif menurunkan angka pelanggaran kedisiplinan dan kasus membolos di lingkungan sekolah'),
  ('L13_H2', 'L13', 'Terjadi peningkatan pemahaman siswa secara signifikan terkait perencanaan karir dan kelanjutan studi ke jenjang berikutnya'),
  ('L13_H3', 'L13', 'Layanan BK berhasil memfasilitasi penyelesaian konflik antar siswa secara damai sehingga menciptakan iklim sekolah yang kondusif'),
  ('L13_H4', 'L13', 'Program BK berkontribusi nyata dalam meningkatkan motivasi belajar dan capaian prestasi akademik maupun non-akademik siswa'),
  ('L13_H5', 'L13', 'Asas kerahasiaan dan kode etik profesi terjaga dengan sangat baik sehingga membangun kepercayaan yang tinggi dari warga sekolah'),
  ('L13_H6', 'L13', 'Siswa yang mengalami hambatan perkembangan atau masalah psikologis berhasil dipulihkan kemampuannya melalui layanan konseling'),
  ('L13_H7', 'L13', 'Terwujudnya sinergi dan kolaborasi yang harmonis antara Guru BK, wali kelas, guru mata pelajaran, dan orang tua dalam mendampingi siswa'),
  ('L13_H8', 'L13', 'Program BK berhasil membekali siswa dengan karakter positif, regulasi emosi yang baik, serta kemampuan adaptasi yang tinggi'),
  ('L13_H9', 'L13', 'Hasil evaluasi dan laporan pelaksanaan program (lapelprog) dimanfaatkan secara optimal sebagai dasar perbaikan program BK di tahun berikutnya'),
  ('L13_H10', 'L13', 'Secara keseluruhan program BK memberikan dampak yang nyata, terukur, dan diakui manfaatnya oleh seluruh pemangku kepentingan di sekolah'),
  ('L14_H1', 'L14', 'Seluruh jenis layanan BK yang diselenggarakan terbukti efektif dalam memfasilitasi tugas perkembangan kemandirian siswa'),
  ('L14_H2', 'L14', 'Guru BK mampu mengintegrasikan instrumen asesmen kebutuhan (AKPD) secara tepat ke dalam perencanaan dan pelaksanaan layanan umum'),
  ('L14_H3', 'L14', 'Pelaksanaan berbagai format layanan (klasikal, kelompok, individual) berjalan secara konsisten sesuai dengan program tahunan yang disepakati'),
  ('L14_H4', 'L14', 'Layanan BK secara umum berhasil menekan angka retensi, kasus drop out, serta masalah perilaku menyimpang di sekolah'),
  ('L14_H5', 'L14', 'Guru BK menunjukkan respons yang cepat, profesional, dan akuntabel dalam menindaklanjuti berbagai kasus umum siswa'),
  ('L14_H6', 'L14', 'Terdapat dokumentasi, instrumen evaluasi proses, dan evaluasi hasil yang lengkap serta valid untuk setiap jenis layanan yang diberikan'),
  ('L14_H7', 'L14', 'Layanan BK berhasil membangun kesadaran kolektif warga sekolah mengenai pentingnya kesehatan mental dan kesejahteraan psikologis siswa'),
  ('L14_H8', 'L14', 'Terjadi peningkatan kepuasan dan kepercayaan dari pihak orang tua terhadap mutu pelayanan bimbingan konseling di sekolah'),
  ('L14_H9', 'L14', 'Guru BK secara konsisten melakukan analisis hasil evaluasi layanan sebagai dasar perbaikan mutu (tindak lanjut) secara berkala'),
  ('L14_H10', 'L14', 'Secara keseluruhan penyelenggaraan layanan BK umum dinilai sukses, memiliki akuntabilitas tinggi, dan memberikan kontribusi besar bagi mutu sekolah'),
  ('L15_H1', 'L15', 'Guru BK menyusun program tahunan dan bulanan secara sistematis berbasis hasil asesmen kebutuhan siswa yang valid'),
  ('L15_H2', 'L15', 'Seluruh dokumen administrasi layanan (RPL, instrumen, dan jurnal harian) tertata dengan rapi, mutakhir, dan mudah diakses'),
  ('L15_H3', 'L15', 'Laporan pelaksanaan program (lapelprog) serta analisis hasil evaluasi disajikan secara akuntabel, berkala, dan tepat waktu'),
  ('L15_H4', 'L15', 'Guru BK mengelola data dan rekam jejak perkembangan siswa secara rahasia, aman, dan terorganisir dengan sangat baik'),
  ('L15_H5', 'L15', 'Guru BK menampilkan kepribadian yang hangat, ramah, dan empati sehingga menciptakan rasa aman bagi warga sekolah'),
  ('L15_H6', 'L15', 'Guru BK menunjukkan sikap profesional, objektif, dan konsisten dalam menjaga kode etik serta asas kerahasiaan bimbingan konseling'),
  ('L15_H7', 'L15', 'Guru BK memiliki stabilitas emosi yang baik, sabar, dan senantiasa menjadi teladan perilaku positif di lingkungan sekolah'),
  ('L15_H8', 'L15', 'Guru BK menunjukkan integritas tinggi, kedisiplinan kerja, dan tanggung jawab penuh terhadap seluruh tugas administrasi serta layanan'),
  ('L15_H9', 'L15', 'Guru BK bersikap terbuka terhadap kritik, adaptif terhadap perkembangan digital, dan aktif meningkatkan kompetensi profesionalnya'),
  ('L15_H10', 'L15', 'Secara keseluruhan kelengkapan administrasi dan kematangan kepribadian Guru BK sangat menunjang efektivitas dan citra positif layanan di sekolah')
) as v(id_pernyataan, id_layanan, pernyataan)
where not exists (
  select 1 from evaluasi_bk.eval_hasil e where e.id_pernyataan = v.id_pernyataan
);
