-- ============================================================================
-- SUPER APP SOBAT BK -- LANGKAH 7 -- PINTAR BK (RPLBK)
-- Jalankan di Supabase > SQL Editor (tempel seluruh isi, klik Run). Gabungan file asli dalam urutan teruji.
-- ============================================================================

-- ######## dari: PENTING/09_schema_rplbk.sql ########
-- ============================================================
-- SCHEMA: rplbk  (aplikasi ke-6: Generator RPLBK AI)
-- ============================================================
-- PRINSIP: schema ini HANYA berisi tabel yang memang milik
-- aplikasi RPLBK, yaitu Database_RPLBK.
--
-- 2 "sheet" lain di BACKEND.js lama -- DATA_SEKOLAH, DATA_GURU --
-- SENGAJA TIDAK dibuatkan tabel di sini. Dari BACKEND.js, keduanya
-- cuma pernah DIBACA (loginUser & getInitialData), tidak pernah
-- ditulis dari app ini. Edge Function akan meracik keduanya
-- on-the-fly dari biodata_siswa.guru dan biodata_siswa.config,
-- supaya data guru & data sekolah tetap 1 sumber kebenaran
-- (dikelola lewat app Biodata Siswa), TIDAK dobel-input di sini.
-- ============================================================

create schema if not exists rplbk;

-- ------------------------------------------------------------
-- 1. DATABASE_RPLBK
-- Kolom dibuat PERSIS sama urutan & nama-logisnya dengan sheet
-- DATABASE_RPLBK lama supaya gampang mapping.
-- ('JSON_DATA' lama = gabungan data input form + hasil AI,
--  disimpan sbg jsonb di sini supaya bisa di-query kalau perlu.)
-- ------------------------------------------------------------
create table if not exists rplbk.database_rplbk (
  id                  bigint generated always as identity primary key,
  id_rpl              text unique not null,        -- "RPL-<timestamp>", dulu kolom A
  waktu_isi           timestamptz default now(),    -- dulu kolom "Timestamp"
  guru_pembuat        text,
  tahun_ajaran        text,
  semester            text,
  topik               text,
  kelas               text,
  durasi              text,
  dimensi             text,          -- dulu di-join koma di Apps Script, dipertahankan sbg text
  karakteristik       text,          -- dulu di-join koma di Apps Script, dipertahankan sbg text
  json_data           jsonb not null default '{}'::jsonb,
  created_at          timestamptz default now()
);

create index if not exists idx_database_rplbk_guru on rplbk.database_rplbk (guru_pembuat);
create index if not exists idx_database_rplbk_id_rpl on rplbk.database_rplbk (id_rpl);

-- ------------------------------------------------------------
-- 2. Tambahan config di schema INDUK (biodata_siswa) untuk field
-- "Unit Kerja" yang dulu ada di DATA_SEKOLAH tapi belum punya
-- rumah di biodata_siswa.config -- TERNYATA sudah ada dari
-- migrasi psikotes (BIMBINGAN_KONSELING), jadi baris ini aman
-- dijalankan berkali-kali (on conflict do nothing) dan tidak
-- akan menimpa isian yang sudah ada / membuat duplikat.
-- ------------------------------------------------------------
insert into biodata_siswa.config (key, value) values
  ('BIMBINGAN_KONSELING', 'Bimbingan dan Konseling')
on conflict (key) do nothing;

-- ------------------------------------------------------------
-- 3. RLS: sama seperti schema lain -- deny all utk anon/authenticated,
-- semua akses wajib lewat Edge Function (service_role, bypass RLS).
-- ------------------------------------------------------------
alter table rplbk.database_rplbk enable row level security;

-- ######## dari: PENTING/10_izin_jalan_rplbk.sql ########
-- Izinkan akses ke schema rplbk
grant usage on schema rplbk to anon, authenticated, service_role;

-- Izinkan akses ke semua tabel yang sudah ada di schema itu
grant all on all tables in schema rplbk to anon, authenticated, service_role;
grant all on all sequences in schema rplbk to anon, authenticated, service_role;

-- Supaya tabel yang dibuat SETELAH ini juga otomatis dapat izin yang sama
alter default privileges in schema rplbk
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema rplbk
  grant all on sequences to anon, authenticated, service_role;

-- Catatan: service_role SUDAH punya akses penuh ke schema biodata_siswa
-- (di-grant lewat 2_IZIN_JALAN.sql yang lama), jadi Edge Function
-- rplbk-api BISA baca biodata_siswa.guru / .config tanpa perlu
-- grant tambahan apa pun.
