-- ============================================================================
-- SUPER APP SOBAT BK -- LANGKAH 6 -- PERSONA EDU (psikotes)
-- Jalankan di Supabase > SQL Editor (tempel seluruh isi, klik Run). Gabungan file asli dalam urutan teruji.
-- ============================================================================

-- ######## dari: PENTING/07_schema_psikotes.sql ########
-- ============================================================
-- SCHEMA: psikotes  (aplikasi ke-5: PersonaEdu-Pro)
-- ============================================================
-- PRINSIP: schema ini HANYA berisi tabel yang memang milik
-- aplikasi psikotes (Master_Tes, Bank_Soal, Norma_Interpretasi,
-- Jawaban_Mentah, Rekap_Hasil_Akhir, Database_Token).
--
-- 3 "sheet" lain di BACKEND.js lama -- Akun_Guru, Master_Siswa,
-- Profil_Sekolah -- SENGAJA TIDAK dibuatkan tabel di sini.
-- Dari log script.js, ketiganya cuma pernah DIBACA, tidak pernah
-- ditulis dari app ini. Jadi biodata_siswa dijadikan INDUK:
-- Edge Function akan meracik ketiganya on-the-fly dari
-- biodata_siswa.guru, biodata_siswa.v_siswa_shared, dan
-- biodata_siswa.config -- supaya guru/siswa/data sekolah tetap
-- 1 sumber kebenaran (dikelola lewat app Biodata Siswa),
-- tidak dobel-input di app ini.
-- ============================================================

create schema if not exists psikotes;

-- ------------------------------------------------------------
-- 1. MASTER_TES
-- ------------------------------------------------------------
create table if not exists psikotes.master_tes (
  id_tes            text primary key,          -- T01, T02, dst
  nama_tes          text not null,
  deskripsi_singkat text,
  jumlah_soal       int
);

insert into psikotes.master_tes (id_tes, nama_tes, deskripsi_singkat, jumlah_soal) values
  ('T01', 'Tes Minat Karir RIASEC', 'Mengukur minat karir berdasarkan tipologi Holland', 42),
  ('T02', 'Tes Bakat / Potensi Dominan', 'Memetakan potensi kecerdasan majemuk', 54),
  ('T03', 'Tes Gaya Belajar', 'Mengukur kecenderungan visual, auditori, atau kinestetik', 30),
  ('T04', 'Tes Kepribadian Non-Klinis', 'Melihat trait kepribadian dasar', 50),
  ('T05', 'Tes Kebiasaan & Sikap Belajar', 'Mengevaluasi rutinitas dan motivasi akademik', 40)
on conflict (id_tes) do nothing;

-- ------------------------------------------------------------
-- 2. BANK_SOAL
-- ------------------------------------------------------------
create table if not exists psikotes.bank_soal (
  id_soal           text primary key,
  id_tes            text references psikotes.master_tes(id_tes),
  nomor_soal        text,
  teks_pertanyaan   text,
  opsi_a            text,
  opsi_b            text,
  opsi_c            text,
  opsi_d            text,
  opsi_e            text,
  kategori_skor     text
);

-- ------------------------------------------------------------
-- 3. NORMA_INTERPRETASI
-- ------------------------------------------------------------
create table if not exists psikotes.norma_interpretasi (
  id                  bigint generated always as identity primary key,
  id_tes              text references psikotes.master_tes(id_tes),
  kategori_hasil      text,
  deskripsi_singkat   text,
  saran_pengembangan  text
);

-- ------------------------------------------------------------
-- 4. JAWABAN_MENTAH (log jawaban mentah, 1 baris per percobaan tes)
-- Kolom dibuat PERSIS sama urutan & nama-logisnya dengan
-- kolomJawabanMentah di BACKEND.js supaya gampang mapping.
-- ------------------------------------------------------------
create table if not exists psikotes.jawaban_mentah (
  id                    bigint generated always as identity primary key,
  waktu_isi             text,   -- kolom "Timestamp" lama (dibiarkan text, format id-ID dari toLocaleString)
  nisn                  text,
  nama_siswa            text,
  jenis_kelamin         text,
  kelas                 text,
  tahun_ajaran          text,
  semester              text,
  id_tes                text,
  waktu_penyelesaian    text,
  dimensi_1             text,
  dimensi_2             text,
  dimensi_3             text,
  dimensi_4             text,
  dimensi_5             text,
  jawaban               text[] not null default '{}',  -- Jawaban_1..Jawaban_54, disimpan sbg array text
  created_at            timestamptz default now()
);

create index if not exists idx_jawaban_mentah_nisn on psikotes.jawaban_mentah (nisn);
create index if not exists idx_jawaban_mentah_id_tes on psikotes.jawaban_mentah (id_tes);

-- ------------------------------------------------------------
-- 5. REKAP_HASIL_AKHIR (1 baris per NISN+Tes, hasil skor akhir)
-- Nama kolom Skor_C / Skor_E / Skor_A di sheet lama dipakai 2x
-- (RIASEC & Kepribadian) -- di sini dibedakan pakai akhiran _kep
-- supaya tidak tabrakan nama kolom.
-- ------------------------------------------------------------
create table if not exists psikotes.rekap_hasil_akhir (
  id                          bigint generated always as identity primary key,
  nisn                        text not null,
  nama_siswa                  text,
  jenis_kelamin               text,
  kelas                       text,
  tahun_ajaran                text,
  semester                    text,
  total_waktu_penyelesaian    text,
  -- T01 RIASEC
  skor_r                      numeric,
  skor_i                      numeric,
  skor_a                      numeric,
  skor_s                      numeric,
  skor_e                      numeric,
  skor_c                      numeric,
  dominan_riasec              text,
  -- T02 BAKAT
  skor_ling                   numeric,
  skor_log                    numeric,
  skor_spas                   numeric,
  skor_kin                    numeric,
  skor_mus                    numeric,
  skor_inter                  numeric,
  skor_intra                  numeric,
  skor_nat                    numeric,
  skor_eks                    numeric,
  dominan_bakat                text,
  -- T03 GAYA BELAJAR
  skor_visual                 numeric,
  skor_auditori               numeric,
  skor_kinestetik             numeric,
  dominan_gayabelajar         text,
  -- T04 KEPRIBADIAN (akhiran _kep supaya tidak tabrakan dgn RIASEC)
  skor_o_kep                  numeric,
  skor_c_kep                  numeric,
  skor_e_kep                  numeric,
  skor_a_kep                  numeric,
  skor_n_kep                  numeric,
  dominan_kepribadian         text,
  -- T05 KEBIASAAN BELAJAR
  keb_manajemen_waktu         numeric,
  keb_motivasi_presensi       numeric,
  keb_konsentrasi_strategi    numeric,
  keb_regulasi_digital        numeric,
  keb_kecemasan_integritas    numeric,
  total_skor_kebiasaan        numeric,
  kategori_kebiasaan          text,
  created_at                  timestamptz default now()
);

create index if not exists idx_rekap_hasil_nisn on psikotes.rekap_hasil_akhir (nisn);

-- ------------------------------------------------------------
-- 6. DATABASE_TOKEN
-- ------------------------------------------------------------
create table if not exists psikotes.database_token (
  tipe_token   text primary key,
  kode_token   text
);

insert into psikotes.database_token (tipe_token, kode_token) values
  ('TOKEN_TES_UMUM', 'TES123')
on conflict (tipe_token) do nothing;

-- ------------------------------------------------------------
-- 7. Tambahan config di schema INDUK (biodata_siswa) untuk field
-- "Bimbingan_Konseling" yang dulu ada di Profil_Sekolah tapi
-- belum punya rumah di biodata_siswa.config.
-- Aman dijalankan berkali-kali (on conflict do nothing), dan tidak
-- akan menimpa isian yang sudah ada.
-- ------------------------------------------------------------
insert into biodata_siswa.config (key, value) values
  ('BIMBINGAN_KONSELING', 'Bimbingan dan Konseling')
on conflict (key) do nothing;
-- Catatan: kalau mau field ini juga bisa diedit lewat menu Pengaturan
-- app Biodata Siswa, tambahkan 'BIMBINGAN_KONSELING' ke array
-- CONFIG_EDITABLE_KEYS di EDGENYA.ts.

-- ------------------------------------------------------------
-- 8. RLS: sama seperti biodata_siswa -- deny all utk anon/authenticated,
-- semua akses wajib lewat Edge Function (service_role, bypass RLS).
-- ------------------------------------------------------------
alter table psikotes.master_tes          enable row level security;
alter table psikotes.bank_soal           enable row level security;
alter table psikotes.norma_interpretasi  enable row level security;
alter table psikotes.jawaban_mentah      enable row level security;
alter table psikotes.rekap_hasil_akhir   enable row level security;
alter table psikotes.database_token      enable row level security;

-- ######## dari: PENTING/08_izin_jalan_psikotes.sql ########
-- Izinkan akses ke schema psikotes
grant usage on schema psikotes to anon, authenticated, service_role;

-- Izinkan akses ke semua tabel yang sudah ada di schema itu
grant all on all tables in schema psikotes to anon, authenticated, service_role;
grant all on all sequences in schema psikotes to anon, authenticated, service_role;

-- Supaya tabel yang dibuat SETELAH ini juga otomatis dapat izin yang sama
alter default privileges in schema psikotes
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema psikotes
  grant all on sequences to anon, authenticated, service_role;

-- Catatan: service_role SUDAH punya akses penuh ke schema biodata_siswa
-- (di-grant lewat 2_IZIN_JALAN.sql yang lama), jadi Edge Function
-- psikotes-api BISA baca biodata_siswa.guru / .config / .v_siswa_shared
-- tanpa perlu grant tambahan apa pun.
