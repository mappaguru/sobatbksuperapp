-- ============================================================================
-- SUPER APP SOBAT BK -- LANGKAH 1 -- SCHEMA BIODATA SISWA (induk: akun guru, data siswa, config). WAJIB PERTAMA.
-- Jalankan di Supabase > SQL Editor (tempel seluruh isi, klik Run). Gabungan file asli dalam urutan teruji.
-- ============================================================================

-- ######## dari: PENTING/01_schema BIODATA SISWA.sql ########
-- ============================================================
-- SCHEMA: biodata_siswa
-- Setara dengan 4 sheet: DATA_GURU, DATA_SISWA, REQ_UPDATE, DATA_CONFIG
-- Dipisah dalam schema sendiri supaya nanti gampang digabung dengan
-- 7 aplikasi lain dalam 1 project Supabase yang sama tanpa tabrakan nama.
-- ============================================================

create schema if not exists biodata_siswa;

-- ------------------------------------------------------------
-- 1. TABEL GURU (setara SHEET_GURU)
-- ------------------------------------------------------------
create table if not exists biodata_siswa.guru (
  id            bigint generated always as identity primary key,
  username      text unique not null,
  password      text not null,   -- TODO: idealnya di-hash, lihat catatan di bawah
  nama_guru     text,
  nip           text,
  mapel         text,
  role          text default 'ADMIN',
  created_at    timestamptz default now()
);

-- Data awal, setara dengan baris admin default di setupDatabase()
insert into biodata_siswa.guru (username, password, nama_guru, nip, mapel, role)
values ('admin', 'admin123', 'Budi Santoso, S.Pd', '198001012005011001', 'BK', 'ADMIN')
on conflict (username) do nothing;

-- ------------------------------------------------------------
-- 2. TABEL SISWA (setara SHEET_SISWA, 43 kolom)
-- ------------------------------------------------------------
create table if not exists biodata_siswa.siswa (
  id                      bigint generated always as identity primary key,
  username                text,               -- auto = NISN (lihat trigger di bawah)
  password                text,               -- auto = NISN (lihat trigger di bawah)
  nisn                    text unique not null,
  nama_lengkap            text,
  kelas                   text,
  foto_url                text,
  nama_panggilan          text,
  tempat_lahir            text,
  tanggal_lahir           text,
  jenis_kelamin           text,
  agama                   text,
  anak_ke                 text,
  dari_bersaudara         text,
  alamat_siswa            text,
  tinggal_bersama         text,
  no_hp_siswa             text,
  gol_darah               text,
  riwayat_penyakit        text,
  riwayat_pengobatan      text,
  tinggi_badan            text,
  berat_badan             text,
  hobi                    text,
  minat                   text,
  hal_disukai             text,
  hal_tidak_disukai       text,
  cita_cita               text,
  riwayat_tinggal_kelas   text,
  status_sekolah          text default 'Aktif',
  nama_ayah               text,
  pek_ayah                text,
  penghasilan_ayah        text,
  alamat_ayah             text,
  no_hp_ayah              text,
  nama_ibu                text,
  pek_ibu                 text,
  penghasilan_ibu         text,
  alamat_ibu              text,
  no_hp_ibu               text,
  status_anak             text,
  nama_wali               text,
  alamat_wali             text,
  no_hp_wali              text,
  hubungan_wali           text,
  created_at              timestamptz default now(),
  updated_at              timestamptz default now()
);

-- Dulu Username & Password diisi otomatis oleh formula QUERY yang rapuh
-- (bisa #REF! kalau tertabrak write). Ini diganti trigger Postgres yang
-- FUNGSINYA SAMA PERSIS (username = password = NISN, ikut berubah kalau
-- NISN diubah) tapi jauh lebih aman & tidak akan pernah rusak.
create or replace function biodata_siswa.sync_siswa_credentials()
returns trigger as $$
begin
  new.username := new.nisn;
  new.password := new.nisn;
  new.updated_at := now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_sync_siswa_credentials on biodata_siswa.siswa;
create trigger trg_sync_siswa_credentials
before insert or update of nisn on biodata_siswa.siswa
for each row execute function biodata_siswa.sync_siswa_credentials();

-- Data dummy, setara "Data Dummy 1" di setupDatabase()
insert into biodata_siswa.siswa (
  nisn, nama_lengkap, kelas, nama_panggilan, tempat_lahir, tanggal_lahir,
  jenis_kelamin, agama, anak_ke, dari_bersaudara, alamat_siswa, tinggal_bersama,
  no_hp_siswa, gol_darah, riwayat_penyakit, riwayat_pengobatan, tinggi_badan,
  berat_badan, hobi, cita_cita, status_sekolah, nama_ayah, pek_ayah,
  penghasilan_ayah, alamat_ayah, no_hp_ayah, nama_ibu, pek_ibu, penghasilan_ibu,
  alamat_ibu, no_hp_ibu, status_anak
) values (
  '12345', 'Siswa Contoh 1', 'X IPA 1', 'Siswa', 'Jakarta', '2006-01-01',
  'Laki-laki', 'Islam', '1', '2', 'Jl. Contoh', 'Ortu',
  '08123', 'O', '-', '-', '160',
  '50', 'Bola', 'Polisi', 'Aktif', 'Ayah A', 'Wiraswasta',
  '5000000', 'Sama', '081', 'Ibu A', 'IRT', '0',
  'Sama', '082', 'Kandung'
) on conflict (nisn) do nothing;

-- ------------------------------------------------------------
-- 3. TABEL REQUEST UPDATE (setara SHEET_REQ)
-- ------------------------------------------------------------
create table if not exists biodata_siswa.req_update (
  id                  bigint generated always as identity primary key,
  waktu               timestamptz default now(),
  nisn_pemohon        text,
  nama_siswa          text,
  data_perubahan      jsonb not null default '{}'::jsonb,
  status              text default 'PENDING',   -- PENDING / DISETUJUI / DITOLAK
  alasan_guru         text
);

-- ------------------------------------------------------------
-- 4. TABEL CONFIG (setara SHEET_CONFIG, dipecah jadi 2 tabel rapi)
-- ------------------------------------------------------------
create table if not exists biodata_siswa.config (
  key     text primary key,
  value   text
);

insert into biodata_siswa.config (key, value) values
  ('HEADER_1', 'PEMERINTAH PROVINSI CONTOH'),
  ('HEADER_2', 'DINAS PENDIDIKAN'),
  ('NAMA_SEKOLAH', 'SMA NEGERI 1 MAJU JAYA'),
  ('ALAMAT', 'Jl. Pendidikan No. 1, Kota Pelajar'),
  ('LOGO_KIRI', 'https://via.placeholder.com/100/0000FF/FFFFFF?text=LOGO'),
  ('LOGO_KANAN', 'https://via.placeholder.com/100/FF0000/FFFFFF?text=WURI')
on conflict (key) do nothing;

create table if not exists biodata_siswa.list_kelas (
  id          bigint generated always as identity primary key,
  nama_kelas  text not null,
  urutan      int default 0
);

insert into biodata_siswa.list_kelas (nama_kelas, urutan) values
  ('X IPA 1', 1), ('X IPA 2', 2), ('XI IPA 1', 3), ('XI IPA 2', 4),
  ('XII IPA 1', 5), ('XII IPA 2', 6), ('XII IPS 1', 7), ('XII IPS 2', 8)
on conflict do nothing;

-- ------------------------------------------------------------
-- 5. RLS: kunci semua tabel dari akses langsung (anon/authenticated key).
-- Semua akses WAJIB lewat Edge Function (pakai service_role key di server),
-- persis seperti sekarang: siswa/guru tidak pernah menyentuh Sheet langsung,
-- selalu lewat doPost() di Apps Script.
-- ------------------------------------------------------------
alter table biodata_siswa.guru        enable row level security;
alter table biodata_siswa.siswa       enable row level security;
alter table biodata_siswa.req_update  enable row level security;
alter table biodata_siswa.config      enable row level security;
alter table biodata_siswa.list_kelas  enable row level security;
-- Sengaja TIDAK dibuat policy apa pun -> default deny all untuk anon/authenticated.
-- service_role (dipakai Edge Function) otomatis bypass RLS.

-- ------------------------------------------------------------
-- 6. STORAGE bucket untuk foto siswa (pengganti Google Drive folder)
-- ------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('foto-siswa', 'foto-siswa', true)
on conflict (id) do nothing;

-- Bucket public read (supaya <img src> di frontend langsung jalan seperti
-- link Drive sebelumnya), tapi WRITE (upload/hapus) hanya lewat service_role
-- di Edge Function -> tidak ada policy insert/update untuk anon.
create policy "Public read foto siswa"
on storage.objects for select
using (bucket_id = 'foto-siswa');

-- ######## dari: PENTING/03_pengaturan_kepsek_sekolah.sql ########
-- ============================================================
-- MIGRASI 3: Data Kepala Sekolah/Madrasah, data sekolah tambahan,
-- dan status identitas dinamis (NIP / NUPTK / NIY) untuk
-- Kepala Sekolah maupun Guru BK.
--
-- Semua nilai ini menjadi DEFAULT yang dipakai otomatis di semua
-- cetakan PDF (Biodata Siswa, dst) dan bisa diedit lewat menu
-- "Pengaturan" di frontend tanpa perlu migrasi lagi, karena
-- disimpan di tabel biodata_siswa.config yang sudah ada (key-value).
-- ============================================================

-- ------------------------------------------------------------
-- 1. GURU (BK): tambah kolom status identitas.
-- Menentukan apakah yang tercetak di tanda tangan "NIP.", "NUPTK.",
-- atau "NIY." -- dipilih sendiri oleh masing-masing guru di menu
-- Pengaturan > Identitas Guru BK.
-- ------------------------------------------------------------
alter table biodata_siswa.guru
  add column if not exists status_id text not null default 'NIP';

alter table biodata_siswa.guru
  drop constraint if exists guru_status_id_check;
alter table biodata_siswa.guru
  add constraint guru_status_id_check check (status_id in ('NIP', 'NUPTK', 'NIY'));

comment on column biodata_siswa.guru.status_id is
  'Jenis identitas guru yang aktif: NIP / NUPTK / NIY. Menentukan label yang tercetak di tanda tangan PDF.';

-- ------------------------------------------------------------
-- 2. CONFIG tambahan (data sekolah, zona waktu, jenis pimpinan,
-- dan data Kepala Sekolah/Madrasah). on conflict do nothing supaya
-- aman dijalankan berkali-kali dan tidak menimpa data yang sudah
-- diisi lewat menu Pengaturan.
-- ------------------------------------------------------------
insert into biodata_siswa.config (key, value) values
  -- Data sekolah tambahan
  ('KOTA',              'Kota Pelajar'),      -- dipakai di baris "Kota, tanggal ..." pada cetakan
  ('ZONA_WAKTU',        'WIB'),               -- WIB / WITA / WIT
  ('JENIS_KEPALA',      'Kepala Sekolah'),    -- 'Kepala Sekolah' atau 'Kepala Madrasah' -> dinamis di cetakan

  -- Data Kepala Sekolah / Kepala Madrasah (satu orang, dinamis jabatannya lewat JENIS_KEPALA)
  ('KEPSEK_NAMA',       ''),
  ('KEPSEK_STATUS_ID',  'NIP'),               -- NIP / NUPTK / NIY -> dinamis label di cetakan
  ('KEPSEK_ID_NUMBER',  ''),                  -- nomor NIP/NUPTK/NIY kepala sekolah
  ('KEPSEK_JABATAN',    'Kepala Sekolah'),    -- jabatan resmi (boleh berbeda redaksi, mis. "Plt. Kepala Sekolah")
  ('KEPSEK_PANGKAT',    ''),
  ('KEPSEK_GOLONGAN',   ''),
  ('KEPSEK_KELAMIN',    'Laki-laki')
on conflict (key) do nothing;

-- Catatan: Data BK (guru yang login) memakai kolom nama_guru, nip, status_id
-- di tabel biodata_siswa.guru yang sudah ada (status_id ditambahkan di atas),
-- BUKAN di tabel config, karena setiap akun guru punya identitasnya sendiri-sendiri.

-- ######## dari: PENTING/04_data_guru_tapel_semester.sql ########
-- ============================================================
-- MIGRASI 4:
-- 1. Jenis kelamin untuk akun Guru BK (guru)
-- 2. Tabel DATA GURU terpisah: daftar guru/wali kelas
--    (Nama, NIP/NUPTK/NIY, Kelamin, Kelas jika wali kelas)
-- 3. Data Tahun Pelajaran & Semester (default di config)
-- ============================================================

-- ------------------------------------------------------------
-- 1. GURU (akun BK yang login): tambah kolom jenis kelamin.
-- ------------------------------------------------------------
alter table biodata_siswa.guru
  add column if not exists kelamin text not null default 'Laki-laki';

alter table biodata_siswa.guru
  drop constraint if exists guru_kelamin_check;
alter table biodata_siswa.guru
  add constraint guru_kelamin_check check (kelamin in ('Laki-laki', 'Perempuan'));

-- ------------------------------------------------------------
-- 2. DATA GURU (master list guru/wali kelas -- BUKAN akun login,
-- murni data referensi untuk ditampilkan/dicetak, mis. wali kelas
-- di kop surat/format lain).
-- ------------------------------------------------------------
create table if not exists biodata_siswa.data_guru (
  id            bigint generated always as identity primary key,
  nama          text not null,
  status_id     text not null default 'NIP',   -- NIP / NUPTK / NIY
  id_number     text,                            -- nomor sesuai status_id
  kelamin       text not null default 'Laki-laki',
  kelas         text,                            -- diisi jika guru ybs adalah wali kelas, kosong jika bukan
  created_at    timestamptz default now(),
  updated_at    timestamptz default now()
);

alter table biodata_siswa.data_guru
  drop constraint if exists data_guru_status_id_check;
alter table biodata_siswa.data_guru
  add constraint data_guru_status_id_check check (status_id in ('NIP', 'NUPTK', 'NIY'));

alter table biodata_siswa.data_guru
  drop constraint if exists data_guru_kelamin_check;
alter table biodata_siswa.data_guru
  add constraint data_guru_kelamin_check check (kelamin in ('Laki-laki', 'Perempuan'));

create or replace function biodata_siswa.touch_updated_at()
returns trigger as $$
begin
  new.updated_at := now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_touch_data_guru on biodata_siswa.data_guru;
create trigger trg_touch_data_guru
before update on biodata_siswa.data_guru
for each row execute function biodata_siswa.touch_updated_at();

-- RLS: sama seperti tabel lain di schema ini, kunci total dari anon/authenticated,
-- semua akses wajib lewat Edge Function (service_role, bypass RLS otomatis).
alter table biodata_siswa.data_guru enable row level security;

-- Catatan: grant akses tabel baru ini OTOMATIS didapat lewat
-- "alter default privileges" yang sudah dijalankan di file 2_IZIN_JALAN.sql,
-- jadi tidak perlu grant ulang secara manual.

-- ------------------------------------------------------------
-- 3. CONFIG tambahan: Tahun Pelajaran & Semester (dipakai sebagai
-- default di cetakan, bisa diedit lewat menu Pengaturan).
-- ------------------------------------------------------------
insert into biodata_siswa.config (key, value) values
  ('TAHUN_PELAJARAN', '2025/2026'),
  ('SEMESTER',         'Ganjil')      -- 'Ganjil' atau 'Genap'
on conflict (key) do nothing;

-- ######## dari: PENTING/05_view_siswa_shared.sql ########
-- ============================================================
-- VIEW BERSAMA: dipakai 7 aplikasi lain untuk baca data siswa
-- Hanya expose kolom yang memang dibutuhkan lintas-aplikasi,
-- BUKAN semua 43 kolom biodata sensitif (kesehatan, penghasilan
-- ortu, dll tetap hanya bisa diakses lewat aplikasi Biodata ini).
-- ============================================================

create or replace view biodata_siswa.v_siswa_shared as
select
  nisn,
  nama_lengkap,
  kelas,
  jenis_kelamin,                                   -- "Laki-laki" / "Perempuan"
  case
    when jenis_kelamin ilike 'laki%' then 'L'
    when jenis_kelamin ilike 'perempuan%' then 'P'
    else null
  end as jenis_kelamin_singkat,                    -- "L" / "P"
  foto_url,
  status_sekolah,                                  -- Aktif / Keluar / Pindah / Lulus
  nama_ayah,
  no_hp_ayah,
  nama_ibu,
  no_hp_ibu,
  nama_wali,
  no_hp_wali,
  hubungan_wali
from biodata_siswa.siswa;

-- Izinkan schema & view ini dibaca (SELECT saja) oleh service_role
-- (dipakai Edge Function 7 aplikasi lain). Tidak ada izin insert/update/delete
-- di view ini -- data siswa cuma bisa diubah lewat aplikasi Biodata (approval flow).
grant usage on schema biodata_siswa to service_role;
grant select on biodata_siswa.v_siswa_shared to service_role;

-- ######## dari: PENTING/06_tambah_jabatan_pangkat_golongan.sql ########
-- ============================================================
-- MIGRASI 6: Tambah kolom Jabatan, Pangkat, Golongan
-- ke tabel biodata_siswa.data_guru (master list guru/wali kelas)
-- ============================================================

alter table biodata_siswa.data_guru
  add column if not exists jabatan  text,   -- mis. "Guru Mata Pelajaran", "Wali Kelas", "Wakil Kepala Sekolah"
  add column if not exists pangkat  text,   -- mis. "Pembina", "Penata Tk. I" (kosongkan jika PPPK/non-PNS tanpa pangkat)
  add column if not exists golongan text;   -- mis. "IV/a", "III/d"

comment on column biodata_siswa.data_guru.jabatan  is 'Jabatan guru, mis. Guru Mapel / Wali Kelas / Wakil Kepala Sekolah dsb.';
comment on column biodata_siswa.data_guru.pangkat  is 'Pangkat guru (khusus PNS), boleh kosong untuk PPPK/Non-ASN.';
comment on column biodata_siswa.data_guru.golongan is 'Golongan/ruang guru, mis. IV/a, III/d (boleh kosong).';

-- Catatan: grant akses kolom baru ini otomatis ikut tabel yang sudah di-grant
-- lewat "alter default privileges" di 2_IZIN_JALAN.sql, tidak perlu grant ulang.

-- ######## dari: PENTING/07_role_akses_guru_bk.sql ########
-- ============================================================
-- MIGRASI 7: Kunci nilai kolom role di tabel guru (ADMIN / GURU)
--
-- Kolom "role" sebenarnya SUDAH ADA sejak migrasi awal (01_schema),
-- default-nya 'ADMIN'. Migrasi ini cuma menambahkan constraint agar
-- nilainya konsisten cuma dua pilihan: ADMIN (akses penuh) atau
-- GURU (guru BK biasa -- lihat data siswa saja, edit profil sendiri).
-- ============================================================

alter table biodata_siswa.guru
  drop constraint if exists guru_role_check;
alter table biodata_siswa.guru
  add constraint guru_role_check check (role in ('ADMIN', 'GURU'));

-- ------------------------------------------------------------
-- CATATAN PEMAKAIAN
-- ------------------------------------------------------------
-- 1. Semua akun guru yang SUDAH ADA sekarang otomatis tetap 'ADMIN'
--    (sesuai default kolom), jadi tidak ada yang mendadak kehilangan akses.
--
-- 2. Untuk menurunkan sebuah akun jadi Guru BK biasa (read-only),
--    jalankan manual salah satu contoh berikut:
--
--    update biodata_siswa.guru set role = 'GURU' where username = 'username_guru_biasa';
--
-- 3. Mulai sekarang, akun BARU sebaiknya dibuat lewat menu
--    "Data Guru BK" di aplikasi (fitur baru, khusus Admin) supaya
--    role-nya bisa langsung dipilih (ADMIN / GURU) dari form,
--    bukan lewat SQL manual lagi.
-- ============================================================

-- ######## dari: PENTING/08_Tahun Ajar.sql ########
-- ============================================================
-- MIGRASI 8: Tabel TAHUN AJARAN (master, dipakai BERSAMA lintas aplikasi)
--
-- Kenapa ditambahkan di sini (schema biodata_siswa), bukan di schema
-- aplikasi AUM sendiri?
-- Karena aplikasi AUM butuh DAFTAR tahun ajaran (histori + status aktif),
-- bukan cuma satu nilai "tahun ajaran aktif sekarang" seperti yang sudah
-- ada di biodata_siswa.config (key TAHUN_PELAJARAN/SEMESTER). Supaya AUM
-- (dan aplikasi lain nanti) TIDAK PUNYA tabel tahun ajaran sendiri-sendiri
-- yang bisa saling tidak sinkron, datanya dipusatkan di sini.
-- ============================================================

create table if not exists biodata_siswa.tahun_ajaran (
  id_tahun    text primary key,      -- mis. '2025/2026' (dipakai apa adanya sebagai ID, sesuai kebiasaan sheet lama)
  nama_tahun  text not null,         -- label tampilan, biasanya sama dengan id_tahun
  status      text not null default 'Nonaktif',  -- 'Aktif' / 'Nonaktif'
  created_at  timestamptz default now()
);

alter table biodata_siswa.tahun_ajaran
  drop constraint if exists tahun_ajaran_status_check;
alter table biodata_siswa.tahun_ajaran
  add constraint tahun_ajaran_status_check check (status in ('Aktif', 'Nonaktif'));

-- Hanya boleh ada SATU tahun ajaran yang 'Aktif' pada satu waktu.
create unique index if not exists uq_tahun_ajaran_aktif
  on biodata_siswa.tahun_ajaran ((status))
  where status = 'Aktif';

-- Seed dari nilai config yang sudah ada, supaya konsisten dengan data yang
-- sudah diisi lewat menu Pengaturan Biodata Siswa. Aman dijalankan berkali-kali.
insert into biodata_siswa.tahun_ajaran (id_tahun, nama_tahun, status)
select value, value, 'Aktif'
from biodata_siswa.config
where key = 'TAHUN_PELAJARAN' and value is not null and value <> ''
on conflict (id_tahun) do nothing;

-- RLS: sama seperti tabel lain di schema ini -- default deny, akses cuma
-- lewat Edge Function pakai service_role (bypass RLS otomatis).
alter table biodata_siswa.tahun_ajaran enable row level security;

-- Catatan: grant akses tabel baru ini OTOMATIS didapat lewat
-- "alter default privileges" yang sudah dijalankan di 2_IZIN_JALAN.sql.

-- ######## dari: PENTING/BARU/08_pengaturan_kelas.sql ########
-- ============================================================
-- MIGRASI 8: Dukungan menu Pengaturan > Manajemen Kelas
--
-- Tabel biodata_siswa.list_kelas sudah ada sejak migrasi 01, tapi
-- belum ada constraint unik di nama_kelas (dulu cuma dibaca, tidak
-- pernah di-CRUD dari frontend). Migrasi ini menambahkan constraint
-- itu supaya tidak ada nama kelas ganda saat admin mulai bisa
-- tambah/ubah/hapus kelas sendiri lewat menu Pengaturan.
-- ============================================================

alter table biodata_siswa.list_kelas
  drop constraint if exists list_kelas_nama_kelas_key;
alter table biodata_siswa.list_kelas
  add constraint list_kelas_nama_kelas_key unique (nama_kelas);

-- Catatan: grant akses tabel ini sudah otomatis ada lewat
-- "alter default privileges" di 2_IZIN_JALAN.sql, tidak perlu grant ulang.
-- Tidak perlu policy RLS tambahan -- tabel ini sudah RLS enable-default-deny
-- sejak migrasi 01, semua akses tetap wajib lewat Edge Function (service_role).

-- ######## dari: PENTING/2. IZIN JALAN.sql ########
-- Izinkan akses ke schema biodata_siswa
grant usage on schema biodata_siswa to anon, authenticated, service_role;

-- Izinkan akses ke semua tabel yang sudah ada di schema itu
grant all on all tables in schema biodata_siswa to anon, authenticated, service_role;
grant all on all sequences in schema biodata_siswa to anon, authenticated, service_role;

-- Supaya tabel yang dibuat SETELAH ini juga otomatis dapat izin yang sama
alter default privileges in schema biodata_siswa
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema biodata_siswa
  grant all on sequences to anon, authenticated, service_role;
