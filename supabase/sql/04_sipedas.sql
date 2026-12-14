-- ============================================================================
-- SUPER APP SOBAT BK -- LANGKAH 4 -- SIPEDAS (kehadiran)
-- Jalankan di Supabase > SQL Editor (tempel seluruh isi, klik Run). Gabungan file asli dalam urutan teruji.
-- ============================================================================

-- ######## dari: PENTING/07_schema_sipedas.sql ########
-- ============================================================
-- SCHEMA: sipedas  (Aplikasi ke-4: Absensi)
--
-- SENGAJA TIDAK membuat tabel Sekolah, Kelas, Siswa, atau Petugas
-- di sini -- semua itu SUDAH ADA sebagai data induk di schema
-- biodata_siswa (aplikasi ke-1) dan diambil langsung dari sana lewat
-- Edge Function (lihat sipedas-api/index.ts), supaya nama siswa,
-- data sekolah, data kelas, dan akun login guru cuma ada SATU
-- sumber kebenaran, tidak dobel di banyak aplikasi.
--
-- Yang benar-benar baru & spesifik utk absensi cuma 3 tabel:
--   1. tahun_ajar  -- daftar tahun ajaran+semester dgn status aktif
--                     (beda dgn biodata_siswa.config yg cuma simpan
--                      1 nilai aktif, absensi butuh riwayat banyak baris)
--   2. absen        -- rekap kehadiran per kelas per tanggal
--   3. token        -- sesi login (mekanisme sama seperti sebelumnya)
-- ============================================================

create schema if not exists sipedas;

-- ------------------------------------------------------------
-- 1. TAHUN AJAR
-- ------------------------------------------------------------
create table if not exists sipedas.tahun_ajar (
  id            bigint generated always as identity primary key,
  tahun_ajaran  text not null,              -- '2025/2026'
  semester      text not null,              -- 'Ganjil' / 'Genap'
  status_aktif  boolean not null default false,
  created_at    timestamptz default now()
);

-- ------------------------------------------------------------
-- 2. ABSEN (1 baris = 1 kelas + 1 tanggal, semua siswa dlm 1 kelas
-- itu disimpan sbg JSON di kolom data_kehadiran -- persis logika
-- lama di BACKEND.js, cuma nama kolom diperjelas di sini).
--
-- id_kelas menunjuk ke biodata_siswa.list_kelas(id) -- FK lintas
-- schema, aman & didukung penuh oleh Postgres.
-- ------------------------------------------------------------
create table if not exists sipedas.absen (
  id_absen        text primary key,               -- 'ABS-<timestamp>', dikirim dari frontend
  tanggal         date not null,
  id_tahun_ajar   bigint references sipedas.tahun_ajar(id),
  semester        text,
  id_kelas        bigint not null references biodata_siswa.list_kelas(id),
  data_kehadiran  jsonb not null,                  -- [{nisn, status, ket}, ...] semua siswa 1 kelas
  label           text default 'REKAP KELAS',
  id_petugas      text,                            -- nama_petugas (teks bebas, sesuai logika lama)
  created_at      timestamptz default now(),
  updated_at      timestamptz default now()
);

create unique index if not exists uq_absen_tanggal_kelas
  on sipedas.absen (tanggal, id_kelas);
-- Anti-dobel di level DATABASE (bukan cuma di kode Edge Function):
-- kombinasi tanggal + kelas cuma boleh punya 1 baris rekap.

create or replace function sipedas.touch_updated_at()
returns trigger as $$
begin
  new.updated_at := now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_touch_absen on sipedas.absen;
create trigger trg_touch_absen
before update on sipedas.absen
for each row execute function sipedas.touch_updated_at();

-- ------------------------------------------------------------
-- 3. TOKEN SESI LOGIN
-- ------------------------------------------------------------
create table if not exists sipedas.token (
  token       text primary key,
  id_petugas  bigint not null,     -- merujuk ke biodata_siswa.guru(id), tanpa FK formal
                                    -- (guru bisa dihapus/nonaktif tanpa terhambat FK sesi lama)
  expires     timestamptz not null,
  created_at  timestamptz default now()
);

create index if not exists idx_token_expires on sipedas.token (expires);

-- ------------------------------------------------------------
-- 4. RLS: kunci semua tabel dari akses langsung (anon/authenticated),
-- semua akses WAJIB lewat Edge Function (service_role, bypass RLS).
-- Sama persis pola yang sudah dipakai di schema biodata_siswa.
-- ------------------------------------------------------------
alter table sipedas.tahun_ajar enable row level security;
alter table sipedas.absen      enable row level security;
alter table sipedas.token      enable row level security;
-- Sengaja TIDAK dibuat policy apa pun -> default deny all utk anon/authenticated.

-- ------------------------------------------------------------
-- 5. IZIN AKSES (setara 2__IZIN_JALAN.sql punya biodata_siswa)
-- ------------------------------------------------------------
grant usage on schema sipedas to anon, authenticated, service_role;
grant all on all tables in schema sipedas to anon, authenticated, service_role;
grant all on all sequences in schema sipedas to anon, authenticated, service_role;

alter default privileges in schema sipedas
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema sipedas
  grant all on sequences to anon, authenticated, service_role;

-- ------------------------------------------------------------
-- 6. Pastikan service_role (dipakai Edge Function sipedas-api) boleh
-- BACA data induk lintas-schema. Ini SEHARUSNYA sudah otomatis didapat
-- dari "grant all on all tables in schema biodata_siswa to ... service_role"
-- di 2__IZIN_JALAN.sql, tapi baris ini aman dijalankan ulang (idempotent)
-- kalau-kalau grant lama belum mencakup tabel yang baru ditambah belakangan.
-- ------------------------------------------------------------
grant usage on schema biodata_siswa to service_role;
grant select on biodata_siswa.config, biodata_siswa.list_kelas,
  biodata_siswa.data_guru, biodata_siswa.siswa, biodata_siswa.guru
  to service_role;
