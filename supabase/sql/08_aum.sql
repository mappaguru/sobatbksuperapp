-- ============================================================================
-- SUPER APP SOBAT BK -- LANGKAH 8 -- AUM ONLINE (+ bank soal & program layanan)
-- Jalankan di Supabase > SQL Editor (tempel seluruh isi, klik Run). Gabungan file asli dalam urutan teruji.
-- ============================================================================

-- ######## dari: PENTING/08_tahun_ajaran_shared.sql ########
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

-- ######## dari: PENTING/09_schema_AUM.sql ########
-- ============================================================
-- SCHEMA: aum  (pengganti Spreadsheet "CBT SOBAT BK" di BACKEND.js)
--
-- SENGAJA TIDAK ADA di sini: tabel Sekolah, Guru (akun login), Siswa,
-- Tahun Ajaran. Empat data itu sudah ada & dikelola di aplikasi Biodata
-- Siswa (schema biodata_siswa) -- AUM tinggal BACA lewat view (file 10),
-- tidak boleh py sendiri supaya tidak ada 2 sumber kebenaran yang bisa beda.
--
-- Semua ID di bawah (id_jenjang, id_tingkat, id_bidang, dst) sengaja
-- bertipe TEXT, bukan angka auto-increment -- supaya perilakunya identik
-- dengan versi Sheet lama (ID diisi manual/kode pendek oleh admin, mis.
-- "SMA", "X", "PTSDL", bukan angka acak).
-- ============================================================

create schema if not exists aum;

-- ------------------------------------------------------------
-- 1. JENJANG & TINGKAT KELAS
-- ------------------------------------------------------------
create table if not exists aum.jenjang (
  id_jenjang    text primary key,      -- mis. 'SMP', 'SMA', 'SMK'
  nama_jenjang  text not null
);

create table if not exists aum.tingkat_kelas (
  id_tingkat    text primary key,      -- mis. 'X', 'XI', 'XII'
  nama_tingkat  text not null,
  id_jenjang    text references aum.jenjang(id_jenjang) on update cascade
);

-- ------------------------------------------------------------
-- 2. BIDANG & BIDANG TES (struktur instrumen AUM)
-- ------------------------------------------------------------
create table if not exists aum.bidang (
  id_bidang    text primary key,       -- mis. 'PRIBADI', 'SOSIAL', 'BELAJAR', 'KARIR'
  nama_bidang  text not null
);

create table if not exists aum.bidang_tes (
  id_bidang_tes    text primary key,   -- mis. kode PTSDL / area spesifik
  nama_bidang_tes  text not null,
  id_bidang        text references aum.bidang(id_bidang) on update cascade
);

-- ------------------------------------------------------------
-- 3. PEMETAAN KELAS -> TINGKAT
-- Biodata Siswa cuma punya nama kelas bebas teks (mis. "XII IPS 2"),
-- sedangkan AUM butuh id_tingkat baku untuk mencocokkan Token/Bank Soal/
-- Program Layanan. Tabel ini jembatannya, diisi sekali oleh admin AUM
-- (lihat biodata_siswa.list_kelas untuk daftar kelas yang tersedia).
-- ------------------------------------------------------------
create table if not exists aum.pemetaan_kelas_tingkat (
  kelas       text primary key,        -- harus sama persis dengan biodata_siswa.siswa.kelas
  id_tingkat  text references aum.tingkat_kelas(id_tingkat) on update cascade
);

-- ------------------------------------------------------------
-- 4. TOKEN KELAS (akses ujian per kelas)
-- ------------------------------------------------------------
create table if not exists aum.token_kelas (
  token       text primary key,
  nama_kelas  text not null,
  id_tingkat  text references aum.tingkat_kelas(id_tingkat) on update cascade,
  id_jenjang  text references aum.jenjang(id_jenjang) on update cascade,
  id_tahun    text references biodata_siswa.tahun_ajaran(id_tahun) on update cascade,
  status      text default 'Aktif'
);

alter table aum.token_kelas
  drop constraint if exists token_kelas_status_check;
alter table aum.token_kelas
  add constraint token_kelas_status_check check (status in ('Aktif', 'Nonaktif'));

-- ------------------------------------------------------------
-- 5. BANK SOAL
-- ------------------------------------------------------------
create table if not exists aum.bank_soal (
  id_soal        text primary key default ('SOAL-' || extract(epoch from clock_timestamp())::bigint || '-' || floor(random()*10000)::int),
  id_bidang_tes  text references aum.bidang_tes(id_bidang_tes) on update cascade,
  id_tingkat     text references aum.tingkat_kelas(id_tingkat) on update cascade,
  teks_soal      text,
  opsi_jawaban   text
);

-- ------------------------------------------------------------
-- 6. LOG JAWABAN & HASIL SKORING
-- id_siswa di sini = NISN, mengacu ke biodata_siswa.siswa(nisn).
-- Data_Jawaban / Skor_Akhir / Rekomendasi sengaja tetap TEXT (bukan jsonb)
-- karena frontend (script.js) sudah JSON.stringify() sebelum kirim dan
-- JSON.parse() sendiri saat baca -- kalau diganti jsonb, script.js harus
-- diubah juga. Bisa dimigrasikan ke jsonb belakangan kalau perlu.
-- ------------------------------------------------------------
create table if not exists aum.log_jawaban (
  id_log      text primary key default ('LOG-' || extract(epoch from clock_timestamp())::bigint || '-' || floor(random()*10000)::int),
  id_tahun    text references biodata_siswa.tahun_ajaran(id_tahun) on update cascade,
  id_tingkat  text references aum.tingkat_kelas(id_tingkat) on update cascade,
  id_siswa    text references biodata_siswa.siswa(nisn) on update cascade,
  data_jawaban text,
  "timestamp" timestamptz default now()
);

create table if not exists aum.hasil_skoring (
  id_hasil      text primary key default ('HSL-' || extract(epoch from clock_timestamp())::bigint || '-' || floor(random()*10000)::int),
  id_siswa      text references biodata_siswa.siswa(nisn) on update cascade,
  id_tahun      text references biodata_siswa.tahun_ajaran(id_tahun) on update cascade,
  id_tingkat    text references aum.tingkat_kelas(id_tingkat) on update cascade,
  skor_akhir    text,
  rekomendasi   text,
  "timestamp"   timestamptz default now()
);

-- Satu siswa hanya boleh 1 hasil per tahun ajaran (sesuai logika lama:
-- dbHasil.some(h=>h.ID_Siswa===s.ID_Siswa && h.ID_Tahun===...) dipakai
-- untuk cek "sudah pernah tes belum").
create unique index if not exists uq_hasil_skoring_siswa_tahun
  on aum.hasil_skoring (id_siswa, id_tahun);

-- ------------------------------------------------------------
-- 7. PROGRAM LAYANAN (referensi rekomendasi per bidang tes + tingkat)
-- ------------------------------------------------------------
create table if not exists aum.program_layanan (
  id_layanan        text primary key default ('LYN-' || extract(epoch from clock_timestamp())::bigint || '-' || floor(random()*10000)::int),
  id_bidang_tes     text references aum.bidang_tes(id_bidang_tes) on update cascade,
  id_tingkat        text references aum.tingkat_kelas(id_tingkat) on update cascade,
  kategori          text,
  strategi_layanan  text,
  topik_materi      text,
  tujuan_layanan    text,
  metode            text,
  media             text,
  evaluasi          text
);

-- ------------------------------------------------------------
-- 8. LOG LOGIN GURU
-- username mengacu ke akun Guru BK yang sama dengan aplikasi Biodata
-- Siswa (biodata_siswa.guru.username) -- TIDAK ada tabel guru baru di sini.
-- ------------------------------------------------------------
create table if not exists aum.log_login_guru (
  id_log       text primary key default ('LOGIN-' || extract(epoch from clock_timestamp())::bigint || '-' || floor(random()*10000)::int),
  username     text references biodata_siswa.guru(username) on update cascade,
  waktu_login  timestamptz default now(),
  aktivitas    text
);

-- ------------------------------------------------------------
-- 9. PROGRAM SEMESTER
-- ------------------------------------------------------------
create table if not exists aum.program_semester (
  id_program      text primary key default ('PS-' || extract(epoch from clock_timestamp())::bigint || '-' || floor(random()*10000)::int),
  id_tingkat      text references aum.tingkat_kelas(id_tingkat) on update cascade,
  id_tahun        text references biodata_siswa.tahun_ajaran(id_tahun) on update cascade,
  komponen        text,
  kegiatan        text,
  topik           text,
  id_bidang_tes   text references aum.bidang_tes(id_bidang_tes) on update cascade,
  jul text, agu text, sep text, okt text, nov text, des text,
  jan text, feb text, mar text, apr text, mei text, jun text,
  timestamp_edit  timestamptz default now()
);

-- Dulu dicari lewat kombinasi Komponen+Kegiatan+Tingkat+Tahun (lihat
-- saveProgramSemester di BACKEND.js) supaya UPDATE, bukan INSERT baru
-- kalau baris yang sama sudah ada.
create unique index if not exists uq_program_semester_baris
  on aum.program_semester (id_tingkat, id_tahun, komponen, kegiatan);

-- ------------------------------------------------------------
-- 10. DASAR HUKUM & VISI MISI BK (konten statis cetakan program)
-- ------------------------------------------------------------
create table if not exists aum.dasar_hukum (
  id_dh   text primary key default ('DH-' || extract(epoch from clock_timestamp())::bigint || '-' || floor(random()*10000)::int),
  nomor   text,
  uraian  text
);

create table if not exists aum.visi_misi_bk (
  id_vm    text primary key default ('VM-' || extract(epoch from clock_timestamp())::bigint || '-' || floor(random()*10000)::int),
  visi     text,
  misi_1   text,
  misi_2   text,
  misi_3   text,
  misi_4   text,
  misi_5   text,
  tujuan   text
);

-- ------------------------------------------------------------
-- 11. RLS: kunci semua tabel AUM dari anon/authenticated, sama seperti
-- schema biodata_siswa. Semua akses wajib lewat Edge Function (service_role).
-- ------------------------------------------------------------
alter table aum.jenjang                 enable row level security;
alter table aum.tingkat_kelas           enable row level security;
alter table aum.bidang                  enable row level security;
alter table aum.bidang_tes              enable row level security;
alter table aum.pemetaan_kelas_tingkat  enable row level security;
alter table aum.token_kelas             enable row level security;
alter table aum.bank_soal               enable row level security;
alter table aum.log_jawaban             enable row level security;
alter table aum.hasil_skoring           enable row level security;
alter table aum.program_layanan         enable row level security;
alter table aum.log_login_guru          enable row level security;
alter table aum.program_semester        enable row level security;
alter table aum.dasar_hukum             enable row level security;
alter table aum.visi_misi_bk            enable row level security;
-- Tidak dibuat policy apa pun -> default deny all untuk anon/authenticated,
-- service_role (Edge Function) otomatis bypass RLS.

-- ######## dari: PENTING/10_views_shared_AUM.sql ########
-- ============================================================
-- VIEW BACA-SAJA di schema aum, sumber datanya 100% dari biodata_siswa.
-- Inilah jawaban dari "data sekolah, guru BK, tahun ajaran, siswa ambil
-- dari BIODATA_SISWA, tidak usah ada tampilannya di database AUM":
-- tidak ada tabel duplikat, cuma jendela (view) ke data yang sama.
--
-- Edit data Sekolah / Guru BK / Siswa / Tahun Ajaran HARUS lewat aplikasi
-- Biodata Siswa. Di Edge Function AUM (aum-api.ts), keempat "sheet" ini
-- ditandai readonly=true supaya action create/update/delete ditolak.
-- ============================================================

-- ------------------------------------------------------------
-- 1. v_sekolah -- setara sheet "Sekolah" (1 baris), dipivot dari
-- biodata_siswa.config (key-value) supaya bentuknya sama seperti dulu.
-- ------------------------------------------------------------
create or replace view aum.v_sekolah as
select
  (select value from biodata_siswa.config where key = 'HEADER_1')        as pemerintah,
  (select value from biodata_siswa.config where key = 'HEADER_2')        as instansi,
  (select value from biodata_siswa.config where key = 'NAMA_SEKOLAH')    as nama_sekolah,
  -- Nama_BK: tidak ada satu nilai tunggal di biodata_siswa (bisa lebih dari
  -- 1 akun Guru BK), jadi diambil nama guru BK ber-role ADMIN yang paling
  -- lama terdaftar sebagai representasi. Bebas disesuaikan kalau perlu.
  (select nama_guru from biodata_siswa.guru where role = 'ADMIN' order by created_at asc limit 1) as nama_bk,
  (select value from biodata_siswa.config where key = 'ALAMAT')          as alamat,
  (select value from biodata_siswa.config where key = 'LOGO_KIRI')       as logo_kiri,
  (select value from biodata_siswa.config where key = 'LOGO_KANAN')      as logo_kanan,
  (select value from biodata_siswa.config where key = 'KEPSEK_NAMA')     as nama_kepsek,
  (select value from biodata_siswa.config where key = 'KEPSEK_ID_NUMBER') as nip_kepsek;

-- ------------------------------------------------------------
-- 2. v_guru -- setara sheet "Guru" (akun login), kolom dibatasi persis
-- yang dulu dipakai BACKEND.js (Username, Password, Nama_Guru, NIP).
-- ------------------------------------------------------------
create or replace view aum.v_guru as
select
  username,
  password,
  nama_guru,
  nip
from biodata_siswa.guru;

-- ------------------------------------------------------------
-- 3. v_siswa -- setara sheet "Siswa". id_tingkat diambil lewat
-- aum.pemetaan_kelas_tingkat (lihat file 09). Hanya siswa berstatus
-- Aktif yang ditampilkan (siswa Keluar/Pindah/Lulus tidak perlu ikut tes).
-- ------------------------------------------------------------
create or replace view aum.v_siswa as
select
  s.nisn              as id_siswa,
  s.nama_lengkap       as nama_siswa,
  s.jenis_kelamin,
  s.kelas,
  m.id_tingkat
from biodata_siswa.siswa s
left join aum.pemetaan_kelas_tingkat m on m.kelas = s.kelas
where s.status_sekolah = 'Aktif';

-- ------------------------------------------------------------
-- 4. v_tahun_ajaran -- alias langsung ke biodata_siswa.tahun_ajaran,
-- disediakan supaya Edge Function AUM cukup query 1 schema (aum) saja
-- untuk semua "sheet", tanpa perlu client Supabase terpisah.
-- ------------------------------------------------------------
create or replace view aum.v_tahun_ajaran as
select id_tahun, nama_tahun, status
from biodata_siswa.tahun_ajaran;

-- Catatan: view otomatis "read-through" -- tidak menyimpan data sendiri,
-- selalu mengikuti data biodata_siswa saat itu juga. service_role (dipakai
-- Edge Function) bypass RLS jadi bisa baca lintas schema tanpa policy tambahan.

-- ######## dari: PENTING/11_izin_jalan_AUM.sql ########
-- ============================================================
-- IZIN AKSES untuk schema aum -- pola sama persis dengan
-- 2__IZIN_JALAN.sql yang sudah dipakai untuk biodata_siswa.
-- ============================================================

revoke all on all tables    in schema aum from anon, authenticated;
revoke all on all sequences in schema aum from anon, authenticated;
revoke usage on schema aum from anon, authenticated;
grant usage on schema aum to service_role;
grant all on all tables    in schema aum to service_role;
grant all on all sequences in schema aum to service_role;
alter default privileges in schema aum grant all on tables    to service_role;
alter default privileges in schema aum grant all on sequences to service_role;

-- Akses anon/authenticated sengaja dicabut; aplikasi hanya lewat Edge Function (service_role).

-- ######## dari: PENTING/12_TINGKATAN KELAS.sql ########
-- ============================================================
-- MIGRASI 12: Seed awal Jenjang / Tingkat Kelas / Pemetaan Kelas->Tingkat
--
-- Tujuan: mengisi otomatis aum.pemetaan_kelas_tingkat berdasarkan kelas
-- yang SUDAH ADA di biodata_siswa.list_kelas, supaya tidak perlu isi
-- manual satu-satu. Deteksi tingkat dari kata PERTAMA nama kelas
-- (mis. "XII IPS 2" -> tingkat "XII").
--
-- AMAN dijalankan berkali-kali (semua pakai on conflict do nothing).
-- SILAKAN SESUAIKAN id_jenjang ('SMA' di bawah) kalau sekolah Anda
-- SMP/SMK/MA -- ini cuma tebakan default dari contoh data yang ada.
-- ============================================================

-- 1. Jenjang default
insert into aum.jenjang (id_jenjang, nama_jenjang) values
  ('SMP', 'Sekolah Menengah Pertama')
on conflict (id_jenjang) do nothing;

-- 2. Tingkat Kelas -- daftar romawi umum VII..XII supaya sekaligus
-- menutup kemungkinan SMP (VII-IX) maupun SMA/SMK (X-XII). Yang tidak
-- kepakai di sekolah Anda boleh dihapus manual nanti, tidak masalah
-- kalau tersisa (tidak akan dipakai kalau tidak ada siswanya).
insert into aum.tingkat_kelas (id_tingkat, nama_tingkat, id_jenjang) values
  ('VII',  'Kelas VII',  'SMP'),
  ('VIII', 'Kelas VIII', 'SMP'),
  ('IX',   'Kelas IX',   'SMP'),
  ('X',    'Kelas X',    'SMP'),
  ('XI',   'Kelas XI',   'SMP'),
  ('XII',  'Kelas XII',  'SMP')
on conflict (id_tingkat) do nothing;

-- 3. Pemetaan otomatis: ambil AWALAN tiap nama_kelas di biodata_siswa.list_kelas,
-- lalu normalisasi ke id_tingkat romawi -- APAPUN gaya penulisan aslinya:
--   "XII IPS 2"  -> XII (sudah romawi, langsung dipakai)
--   "12 IPA 1"   -> XII (angka arab, dikonversi ke romawi)
--   "7A"         -> VII (angka arab nempel tanpa spasi, tetap kena regex)
--   "IX B"       -> IX
-- Kalau nama kelas Anda ternyata full angka arab semua (7,8,9,10,11,12),
-- skrip ini otomatis tetap jalan, tidak perlu diubah apa pun.
with awalan as (
  select
    lk.nama_kelas,
    -- ambil token angka arab di depan, ATAU token huruf romawi di depan
    coalesce(
      (regexp_match(lk.nama_kelas, '^\s*([0-9]+)'))[1],
      (regexp_match(lk.nama_kelas, '^\s*([IVX]+)\y'))[1]
    ) as token
  from biodata_siswa.list_kelas lk
),
normalisasi as (
  select
    nama_kelas,
    case token
      when '7'    then 'VII'
      when '8'    then 'VIII'
      when '9'    then 'IX'
      when '10'   then 'X'
      when '11'   then 'XI'
      when '12'   then 'XII'
      when 'VII'  then 'VII'
      when 'VIII' then 'VIII'
      when 'IX'   then 'IX'
      when 'X'    then 'X'
      when 'XI'   then 'XI'
      when 'XII'  then 'XII'
      else null
    end as id_tingkat
  from awalan
)
insert into aum.pemetaan_kelas_tingkat (kelas, id_tingkat)
select nama_kelas, id_tingkat
from normalisasi
where id_tingkat is not null
on conflict (kelas) do update set id_tingkat = excluded.id_tingkat;

-- 4. Cek hasil: kelas yang GAGAL kepetakan otomatis (perlu diisi manual).
-- Jalankan query ini setelah migrasi untuk lihat sisa PR-nya:
--
--   select nama_kelas from biodata_siswa.list_kelas lk
--   where not exists (
--     select 1 from aum.pemetaan_kelas_tingkat m where m.kelas = lk.nama_kelas
--   );
--
-- Untuk kelas yang gagal (misal nama kelas tidak diawali angka romawi
-- standar), isi manual, contoh:
--   insert into aum.pemetaan_kelas_tingkat (kelas, id_tingkat)
--   values ('Kelas Persiapan', 'X')
--   on conflict (kelas) do update set id_tingkat = excluded.id_tingkat;

-- ######## dari: PENTING/MASTER SOAL/14_seed_bank_soal_AUM_SMP.sql ########
-- ============================================================
-- MIGRASI 14: Seed Bank Soal AUM SMP
-- Sumber: AUM_ONLINE_-_Bank_Soal.csv
-- Bidang & Bidang Tes TIDAK diubah -- memakai 4 bidang (PRB/SOS/BLJ/KAR)
-- dan 12 bidang_tes yang sudah di-seed sebelumnya.
-- id_tingkat VII/VIII/IX harus sudah ada & id_jenjang-nya di-set ke 'SMP':
--   insert into aum.jenjang (id_jenjang, nama_jenjang) values ('SMP','Sekolah Menengah Pertama') on conflict do nothing;
--   update aum.tingkat_kelas set id_jenjang = 'SMP' where id_tingkat in ('VII','VIII','IX');
--
-- ID_Soal di CSV sudah berformat 'SMP-001'..'SMP-360', sesuai dengan id_tingkat
-- VII/VIII/IX (bukan lagi X/XI/XII seperti versi SMA sebelumnya).
-- Aman dijalankan berkali-kali.
-- ============================================================

-- 0a. Bidang (4 kategori induk)
insert into aum.bidang (id_bidang, nama_bidang) values
('PRB', 'Pribadi'), ('SOS', 'Sosial'), ('BLJ', 'Belajar'), ('KAR', 'Karir')
on conflict (id_bidang) do nothing;

-- 0b. Bidang Tes (12 sub-bidang)
insert into aum.bidang_tes (id_bidang_tes, nama_bidang_tes, id_bidang) values
('PRB-01', 'Jasmani & Kesehatan', 'PRB'),
('PRB-02', 'Kondisi Psikologis', 'PRB'),
('PRB-03', 'Agama & Spiritual', 'PRB'),
('SOS-01', 'Pergaulan Sosial', 'SOS'),
('SOS-02', 'Hubungan Keluarga', 'SOS'),
('SOS-03', 'Etika Digital', 'SOS'),
('BLJ-01', 'Prestasi & Akademik', 'BLJ'),
('BLJ-02', 'Kebiasaan & Motivasi Belajar', 'BLJ'),
('BLJ-03', 'Literasi & Cara Belajar', 'BLJ'),
('KAR-01', 'Eksplorasi Karier', 'KAR'),
('KAR-02', 'Perencanaan Masa Depan', 'KAR'),
('KAR-03', 'Kemandirian & Keputusan', 'KAR')
on conflict (id_bidang_tes) do update set nama_bidang_tes = excluded.nama_bidang_tes, id_bidang = excluded.id_bidang;

-- 0c. Jenjang SMP & Tingkat VII/VIII/IX
insert into aum.jenjang (id_jenjang, nama_jenjang) values
('SMP', 'Sekolah Menengah Pertama')
on conflict (id_jenjang) do nothing;

insert into aum.tingkat_kelas (id_tingkat, nama_tingkat, id_jenjang) values
('VII', 'VII', 'SMP'),
('VIII', 'VIII', 'SMP'),
('IX', 'IX', 'SMP')
on conflict (id_tingkat) do nothing;

insert into aum.bank_soal (id_soal, id_bidang_tes, id_tingkat, teks_soal, opsi_jawaban) values
('SMP-001', 'BLJ-01', 'VII', 'Saya merasa kesulitan memahami mata pelajaran di SMP karena jumlahnya lebih banyak daripada saat SD.', 'Ya/Tidak'),
('SMP-002', 'BLJ-01', 'VII', 'Nilai mata pelajaran eksakta (seperti Matematika/IPA) saya selalu jauh di bawah KKM.', 'Ya/Tidak'),
('SMP-003', 'BLJ-01', 'VII', 'Saya kesulitan menangkap penjelasan guru jika materinya terlalu cepat.', 'Ya/Tidak'),
('SMP-004', 'BLJ-01', 'VII', 'Pikiran saya sering mendadak kosong (blank) saat sedang mengerjakan soal ujian.', 'Ya/Tidak'),
('SMP-005', 'BLJ-01', 'VII', 'Saya takut bertanya kepada guru meskipun saya tidak mengerti pelajarannya.', 'Ya/Tidak'),
('SMP-006', 'BLJ-01', 'VII', 'Saya merasa beban PR dari sekolah terlalu banyak sehingga membuat saya kelelahan.', 'Ya/Tidak'),
('SMP-007', 'BLJ-01', 'VII', 'Saya sering merasa tegang atau takut jika berhadapan dengan guru mata pelajaran tertentu.', 'Ya/Tidak'),
('SMP-008', 'BLJ-01', 'VII', 'Prestasi belajar saya menurun drastis sejak masuk SMP.', 'Ya/Tidak'),
('SMP-009', 'BLJ-01', 'VII', 'Saya sulit menghafal materi pelajaran yang teksnya sangat panjang.', 'Ya/Tidak'),
('SMP-010', 'BLJ-01', 'VII', 'Saya sering mengandalkan sontekan atau jawaban teman saat ada ulangan.', 'Ya/Tidak'),
('SMP-011', 'BLJ-02', 'VII', 'Saya merasa sering kehilangan semangat atau motivasi untuk mengerjakan tugas-tugas sekolah.', 'Ya/Tidak'),
('SMP-012', 'BLJ-02', 'VII', 'Saya sering bolos pada jam mata pelajaran tertentu karena malas atau tidak suka gurunya.', 'Ya/Tidak'),
('SMP-013', 'BLJ-02', 'VII', 'Saya sama sekali tidak memiliki motivasi atau target juara di sekolah ini.', 'Ya/Tidak'),
('SMP-014', 'BLJ-02', 'VII', 'Saya belajar hanya kalau disuruh atau dimarahi oleh orang tua.', 'Ya/Tidak'),
('SMP-015', 'BLJ-02', 'VII', 'Saya sering mencari alasan pergi ke toilet/UKS berlama-lama untuk menghindari pelajaran di kelas.', 'Ya/Tidak'),
('SMP-016', 'BLJ-02', 'VII', 'Saya sering menunda mengerjakan PR sampai malam hari dan akhirnya tidak selesai.', 'Ya/Tidak'),
('SMP-017', 'BLJ-02', 'VII', 'Saya merasa malas mencatat materi yang ditulis guru di papan tulis.', 'Ya/Tidak'),
('SMP-018', 'BLJ-02', 'VII', 'Jika tugasnya terlalu sulit, saya lebih memilih tidak mengumpulkannya sama sekali.', 'Ya/Tidak'),
('SMP-019', 'BLJ-02', 'VII', 'Saya mudah terpengaruh oleh teman yang mengajak bercanda saat guru sedang menjelaskan.', 'Ya/Tidak'),
('SMP-020', 'BLJ-02', 'VII', 'Saya tidak memiliki jadwal belajar yang rutin di rumah.', 'Ya/Tidak'),
('SMP-021', 'BLJ-03', 'VII', 'Saya belum tahu cara membuat catatan atau merangkum pelajaran yang efektif.', 'Ya/Tidak'),
('SMP-022', 'BLJ-03', 'VII', 'Saya belum tahu bagaimana teknik membaca buku paket agar isinya cepat dimengerti.', 'Ya/Tidak'),
('SMP-023', 'BLJ-03', 'VII', 'Saya lebih memilih mencari jawaban instan di internet tanpa membaca materinya terlebih dahulu.', 'Ya/Tidak'),
('SMP-024', 'BLJ-03', 'VII', 'Catatan buku tulis saya sangat berantakan sehingga saya malas membacanya kembali.', 'Ya/Tidak'),
('SMP-025', 'BLJ-03', 'VII', 'Saya kesulitan menyusun kalimat saat diberi tugas membuat karangan atau makalah sederhana.', 'Ya/Tidak'),
('SMP-026', 'BLJ-03', 'VII', 'Saya sangat jarang atau bahkan tidak pernah mengunjungi perpustakaan sekolah untuk membaca buku.', 'Ya/Tidak'),
('SMP-027', 'BLJ-03', 'VII', 'Saya selalu bingung mulai dari mana jika disuruh mencari informasi untuk tugas sekolah.', 'Ya/Tidak'),
('SMP-028', 'BLJ-03', 'VII', 'Saya kesulitan mempresentasikan atau menjelaskan tugas di depan teman-teman kelas.', 'Ya/Tidak'),
('SMP-029', 'BLJ-03', 'VII', 'Saat kerja kelompok, saya lebih sering diam dan mengandalkan teman yang pintar.', 'Ya/Tidak'),
('SMP-030', 'BLJ-03', 'VII', 'Saya tidak tahu cara membuat peta konsep (mind map) untuk memudahkan hafalan pelajaran.', 'Ya/Tidak'),
('SMP-031', 'KAR-01', 'VII', 'Saya masih bingung memilih kegiatan ekstrakurikuler yang sesuai dengan bakat dan minat saya.', 'Ya/Tidak'),
('SMP-032', 'KAR-01', 'VII', 'Saya merasa belum menemukan bakat atau kemampuan khusus yang ada di dalam diri saya.', 'Ya/Tidak'),
('SMP-033', 'KAR-01', 'VII', 'Saya ikut kegiatan ekstrakurikuler hanya karena ikut-ikutan teman, bukan karena minat saya.', 'Ya/Tidak'),
('SMP-034', 'KAR-01', 'VII', 'Saya iri melihat teman-teman yang sudah punya hobi atau keahlian yang jelas.', 'Ya/Tidak'),
('SMP-035', 'KAR-01', 'VII', 'Saya tidak tahu informasi tentang berbagai macam profesi atau pekerjaan yang ada di luar sana.', 'Ya/Tidak'),
('SMP-036', 'KAR-01', 'VII', 'Saya takut mencoba kegiatan baru karena takut gagal atau ditertawakan.', 'Ya/Tidak'),
('SMP-037', 'KAR-01', 'VII', 'Saya merasa tidak ada pelajaran di sekolah yang sesuai dengan hal-hal yang saya sukai.', 'Ya/Tidak'),
('SMP-038', 'KAR-01', 'VII', 'Saya kesulitan menyebutkan 3 kelebihan yang saya miliki saat ini.', 'Ya/Tidak'),
('SMP-039', 'KAR-01', 'VII', 'Orang tua menganggap hobi atau minat saya tidak berguna untuk masa depan.', 'Ya/Tidak'),
('SMP-040', 'KAR-01', 'VII', 'Saya tidak punya sosok idola atau panutan positif yang menginspirasi saya.', 'Ya/Tidak'),
('SMP-041', 'KAR-02', 'VII', 'Saya belum punya gambaran sama sekali tentang cita-cita atau akan melanjutkan sekolah ke mana setelah SMP nanti.', 'Ya/Tidak'),
('SMP-042', 'KAR-02', 'VII', 'Saya belum memikirkan sama sekali apakah nanti setelah lulus SMP mau masuk SMA atau SMK.', 'Ya/Tidak'),
('SMP-043', 'KAR-02', 'VII', 'Cita-cita saya selalu berubah-ubah karena saya tidak yakin dengan kemampuan diri sendiri.', 'Ya/Tidak'),
('SMP-044', 'KAR-02', 'VII', 'Orang tua memaksa saya untuk memilih cita-cita atau sekolah lanjutan yang tidak saya sukai.', 'Ya/Tidak'),
('SMP-045', 'KAR-02', 'VII', 'Saya merasa khawatir masa depan saya akan suram karena nilai sekolah saya jelek.', 'Ya/Tidak'),
('SMP-046', 'KAR-02', 'VII', 'Saya bingung apa bedanya pendidikan di SMA dengan pendidikan di SMK.', 'Ya/Tidak'),
('SMP-047', 'KAR-02', 'VII', 'Saya tidak tahu syarat nilai atau persiapan apa saja yang dibutuhkan untuk masuk sekolah favorit nanti.', 'Ya/Tidak'),
('SMP-048', 'KAR-02', 'VII', 'Saya belum punya bayangan tentang jurusan sekolah apa yang cocok dengan kepribadian saya.', 'Ya/Tidak'),
('SMP-049', 'KAR-02', 'VII', 'Keadaan ekonomi keluarga membuat saya ragu apakah saya bisa melanjutkan sekolah yang tinggi.', 'Ya/Tidak'),
('SMP-050', 'KAR-02', 'VII', 'Saya merasa cita-cita yang saya impikan terlalu mustahil untuk dicapai.', 'Ya/Tidak'),
('SMP-051', 'KAR-03', 'VII', 'Saya masih sangat bergantung pada teman dalam mengambil keputusan, misalnya saat memilih tempat duduk atau kelompok belajar.', 'Ya/Tidak'),
('SMP-052', 'KAR-03', 'VII', 'Saya kesulitan mengambil keputusan sederhana, misalnya saat disuruh memilih tempat duduk atau jajan.', 'Ya/Tidak'),
('SMP-053', 'KAR-03', 'VII', 'Saya selalu bergantung pada orang tua untuk menyiapkan buku dan seragam sekolah setiap hari.', 'Ya/Tidak'),
('SMP-054', 'KAR-03', 'VII', 'Saya merasa tidak berani bertanggung jawab apabila tugas kelompok mendapatkan nilai jelek.', 'Ya/Tidak'),
('SMP-055', 'KAR-03', 'VII', 'Saya mudah goyah dan mengubah keputusan saya jika ada teman yang berkomentar negatif.', 'Ya/Tidak'),
('SMP-056', 'KAR-03', 'VII', 'Saya tidak tahu cara mengatur uang saku sekolah sehingga sering habis sebelum waktunya.', 'Ya/Tidak'),
('SMP-057', 'KAR-03', 'VII', 'Saya lebih suka diatur oleh orang lain daripada harus menentukan pilihan hidup saya sendiri.', 'Ya/Tidak'),
('SMP-058', 'KAR-03', 'VII', 'Saya takut menyampaikan pendapat berbeda saat berdiskusi di dalam kelas.', 'Ya/Tidak'),
('SMP-059', 'KAR-03', 'VII', 'Saya sering menutupi kegagalan saya dengan cara menyalahkan orang lain atau keadaan.', 'Ya/Tidak'),
('SMP-060', 'KAR-03', 'VII', 'Saya merasa masih seperti anak SD yang selalu butuh bantuan guru atau orang tua untuk menyelesaikan masalah.', 'Ya/Tidak'),
('SMP-061', 'PRB-01', 'VII', 'Saya sering merasa tidak enak badan sehingga membuat saya malas berangkat ke sekolah.', 'Ya/Tidak'),
('SMP-062', 'PRB-01', 'VII', 'Saya sering merasa pusing atau sakit perut saat berada di sekolah.', 'Ya/Tidak'),
('SMP-063', 'PRB-01', 'VII', 'Saya memiliki kebiasaan begadang yang membuat saya mengantuk di kelas.', 'Ya/Tidak'),
('SMP-064', 'PRB-01', 'VII', 'Saya sering jajan sembarangan sehingga pencernaan saya sering terganggu.', 'Ya/Tidak'),
('SMP-065', 'PRB-01', 'VII', 'Saya merasa memiliki kekurangan fisik yang membuat saya tidak percaya diri.', 'Ya/Tidak'),
('SMP-066', 'PRB-01', 'VII', 'Saya jarang berolahraga sehingga tubuh saya mudah lelah saat mengikuti kegiatan sekolah.', 'Ya/Tidak'),
('SMP-067', 'PRB-01', 'VII', 'Saya sering beralasan sakit (pura-pura sakit) agar bisa pulang cepat atau tidak masuk sekolah.', 'Ya/Tidak'),
('SMP-068', 'PRB-01', 'VII', 'Saya memiliki gangguan penglihatan atau pendengaran yang mengganggu saat belajar.', 'Ya/Tidak'),
('SMP-069', 'PRB-01', 'VII', 'Saya jarang sarapan sebelum berangkat ke sekolah sehingga kurang konsentrasi.', 'Ya/Tidak'),
('SMP-070', 'PRB-01', 'VII', 'Saya merasa berat badan saya terlalu kurus atau terlalu gemuk.', 'Ya/Tidak'),
('SMP-071', 'PRB-02', 'VII', 'Saya merasa cemas atau takut berlebihan saat harus beradaptasi dengan lingkungan sekolah yang baru.', 'Ya/Tidak'),
('SMP-072', 'PRB-02', 'VII', 'Saya sangat mudah marah atau tersinggung oleh ucapan orang lain.', 'Ya/Tidak'),
('SMP-073', 'PRB-02', 'VII', 'Saya sering merasa sedih atau murung tanpa alasan yang jelas.', 'Ya/Tidak'),
('SMP-074', 'PRB-02', 'VII', 'Saya sering merasa gugup dan gemetar jika disuruh maju ke depan kelas.', 'Ya/Tidak'),
('SMP-075', 'PRB-02', 'VII', 'Saya merasa diri saya banyak kekurangan dan tidak seberuntung teman-teman lain.', 'Ya/Tidak'),
('SMP-076', 'PRB-02', 'VII', 'Saya sulit melupakan kejadian memalukan atau kesalahan yang pernah saya buat.', 'Ya/Tidak'),
('SMP-077', 'PRB-02', 'VII', 'Saya sering merasa panik ketika menghadapi ujian atau ulangan dadakan.', 'Ya/Tidak'),
('SMP-078', 'PRB-02', 'VII', 'Saya sering menyalahkan diri sendiri apabila terjadi suatu masalah.', 'Ya/Tidak'),
('SMP-079', 'PRB-02', 'VII', 'Saya memiliki pengalaman buruk di masa lalu yang masih sering mengganggu pikiran saya.', 'Ya/Tidak'),
('SMP-080', 'PRB-02', 'VII', 'Saya kadang merasa ingin menyerah saat menghadapi masalah yang berat.', 'Ya/Tidak'),
('SMP-081', 'PRB-03', 'VII', 'Saya masih sering melalaikan ibadah di tengah kesibukan jadwal sekolah yang baru ini.', 'Ya/Tidak'),
('SMP-082', 'PRB-03', 'VII', 'Saya sering menunda atau meninggalkan ibadah wajib karena malas.', 'Ya/Tidak'),
('SMP-083', 'PRB-03', 'VII', 'Saya merasa pelajaran agama di sekolah sulit untuk saya terapkan di kehidupan sehari-hari.', 'Ya/Tidak'),
('SMP-084', 'PRB-03', 'VII', 'Saya sering tergoda untuk menyontek karena merasa tidak yakin dengan kemampuan sendiri.', 'Ya/Tidak'),
('SMP-085', 'PRB-03', 'VII', 'Saya merasa kurang bersyukur dengan apa yang keluarga saya miliki saat ini.', 'Ya/Tidak'),
('SMP-086', 'PRB-03', 'VII', 'Saya jarang membaca kitab suci agama saya.', 'Ya/Tidak'),
('SMP-087', 'PRB-03', 'VII', 'Saya kadang berbohong kepada guru atau orang tua untuk menutupi kesalahan.', 'Ya/Tidak'),
('SMP-088', 'PRB-03', 'VII', 'Saya merasa canggung atau malu jika harus memimpin doa di kelas.', 'Ya/Tidak'),
('SMP-089', 'PRB-03', 'VII', 'Saya sering mengucapkan kata-kata kasar atau kotor saat sedang kesal.', 'Ya/Tidak'),
('SMP-090', 'PRB-03', 'VII', 'Saya bingung bagaimana cara menolak ajakan teman yang bertentangan dengan ajaran agama.', 'Ya/Tidak'),
('SMP-091', 'SOS-01', 'VII', 'Saya pernah mengalami atau melihat teman yang diejek, di-bully, atau dimintai uang secara paksa di sekolah ini.', 'Ya/Tidak'),
('SMP-092', 'SOS-01', 'VII', 'Saya pernah dimintai uang secara paksa (dipalak) oleh teman sekelas atau kakak kelas.', 'Ya/Tidak'),
('SMP-093', 'SOS-01', 'VII', 'Saya sering merasa dikucilkan atau tidak diajak bergabung oleh kelompok teman di kelas.', 'Ya/Tidak'),
('SMP-094', 'SOS-01', 'VII', 'Saya sering diejek, dihina, atau dipanggil dengan nama yang tidak pantas oleh teman.', 'Ya/Tidak'),
('SMP-095', 'SOS-01', 'VII', 'Saya sulit memulai obrolan dengan teman baru di jenjang SMP ini.', 'Ya/Tidak'),
('SMP-096', 'SOS-01', 'VII', 'Saya pernah ikut-ikutan menjauhi seorang teman karena disuruh oleh teman lain.', 'Ya/Tidak'),
('SMP-097', 'SOS-01', 'VII', 'Saya merasa tertekan karena harus mengikuti gaya hidup teman agar bisa diterima bergaul.', 'Ya/Tidak'),
('SMP-098', 'SOS-01', 'VII', 'Saya sering bertengkar atau berselisih paham dengan teman di sekolah.', 'Ya/Tidak'),
('SMP-099', 'SOS-01', 'VII', 'Saya takut melaporkan tindakan nakal teman ke guru karena takut diancam.', 'Ya/Tidak'),
('SMP-100', 'SOS-01', 'VII', 'Saya lebih suka menyendiri di kelas daripada bergabung dengan teman-teman saat jam istirahat.', 'Ya/Tidak'),
('SMP-101', 'SOS-02', 'VII', 'Saya kadang datang terlambat ke sekolah karena kesulitan mengatur waktu bangun pagi di rumah.', 'Ya/Tidak'),
('SMP-102', 'SOS-02', 'VII', 'Saya sering datang terlambat ke sekolah karena urusan keluarga di rumah.', 'Ya/Tidak'),
('SMP-103', 'SOS-02', 'VII', 'Kondisi atau masalah di rumah sering membuat saya tidak fokus belajar di sekolah.', 'Ya/Tidak'),
('SMP-104', 'SOS-02', 'VII', 'Saya jarang menceritakan masalah sekolah kepada orang tua karena mereka terlalu sibuk.', 'Ya/Tidak'),
('SMP-105', 'SOS-02', 'VII', 'Saya merasa orang tua terlalu menuntut saya untuk mendapat nilai yang sempurna.', 'Ya/Tidak'),
('SMP-106', 'SOS-02', 'VII', 'Saya sering bertengkar dengan kakak atau adik di rumah.', 'Ya/Tidak'),
('SMP-107', 'SOS-02', 'VII', 'Saya merasa orang tua lebih membedakan atau pilih kasih terhadap saudara saya.', 'Ya/Tidak'),
('SMP-108', 'SOS-02', 'VII', 'Saya sering dimarahi dengan keras di rumah sehingga saya lebih nyaman berada di luar rumah.', 'Ya/Tidak'),
('SMP-109', 'SOS-02', 'VII', 'Orang tua saya kurang peduli dengan fasilitas atau kebutuhan sekolah saya.', 'Ya/Tidak'),
('SMP-110', 'SOS-02', 'VII', 'Hubungan yang kurang baik antara ayah dan ibu membuat saya stres dan malas sekolah.', 'Ya/Tidak'),
('SMP-111', 'SOS-03', 'VII', 'Saya merasa kesulitan membagi waktu antara bermain game/media sosial dengan waktu belajar.', 'Ya/Tidak'),
('SMP-112', 'SOS-03', 'VII', 'Saya pernah menjadi korban sindiran atau cyberbullying di grup WhatsApp atau media sosial.', 'Ya/Tidak'),
('SMP-113', 'SOS-03', 'VII', 'Saya sering bermain game online sampai larut malam sehingga sering tertidur di kelas.', 'Ya/Tidak'),
('SMP-114', 'SOS-03', 'VII', 'Saya merasa cemas atau insecure jika melihat postingan teman yang hidupnya terlihat lebih enak di media sosial.', 'Ya/Tidak'),
('SMP-115', 'SOS-03', 'VII', 'Saya sering berkomentar negatif atau memakai akun palsu di media sosial.', 'Ya/Tidak'),
('SMP-116', 'SOS-03', 'VII', 'Saya menghabiskan lebih dari 4 jam sehari hanya untuk scroll media sosial seperti TikTok/Instagram.', 'Ya/Tidak'),
('SMP-117', 'SOS-03', 'VII', 'Saya merasa sangat panik atau marah jika handphone saya disita.', 'Ya/Tidak'),
('SMP-118', 'SOS-03', 'VII', 'Saya pernah melihat atau membagikan konten yang tidak pantas (kekerasan/pornografi) di internet.', 'Ya/Tidak'),
('SMP-119', 'SOS-03', 'VII', 'Saya lebih berani berekspresi di dunia maya daripada di dunia nyata.', 'Ya/Tidak'),
('SMP-120', 'SOS-03', 'VII', 'Saya sering merasa terganggu oleh notifikasi HP saat sedang mencoba fokus belajar.', 'Ya/Tidak'),
('SMP-121', 'BLJ-01', 'VIII', 'Saya merasa kesulitan memahami mata pelajaran di kelas 8 karena materinya lebih kompleks daripada saat kelas 7.', 'Ya/Tidak'),
('SMP-122', 'BLJ-01', 'VIII', 'Nilai mata pelajaran eksakta (seperti Matematika/IPA) saya selalu jauh di bawah KKM.', 'Ya/Tidak'),
('SMP-123', 'BLJ-01', 'VIII', 'Saya kesulitan menangkap penjelasan guru jika materinya terlalu cepat.', 'Ya/Tidak'),
('SMP-124', 'BLJ-01', 'VIII', 'Pikiran saya sering mendadak kosong (blank) saat sedang mengerjakan soal ujian.', 'Ya/Tidak'),
('SMP-125', 'BLJ-01', 'VIII', 'Saya takut bertanya kepada guru meskipun saya tidak mengerti pelajarannya.', 'Ya/Tidak'),
('SMP-126', 'BLJ-01', 'VIII', 'Saya merasa beban PR dari sekolah terlalu banyak sehingga membuat saya kelelahan.', 'Ya/Tidak'),
('SMP-127', 'BLJ-01', 'VIII', 'Saya sering merasa tegang atau takut jika berhadapan dengan guru mata pelajaran tertentu.', 'Ya/Tidak'),
('SMP-128', 'BLJ-01', 'VIII', 'Prestasi belajar saya menurun drastis sejak naik ke kelas 8.', 'Ya/Tidak'),
('SMP-129', 'BLJ-01', 'VIII', 'Saya sulit menghafal materi pelajaran yang teksnya sangat panjang.', 'Ya/Tidak'),
('SMP-130', 'BLJ-01', 'VIII', 'Saya sering mengandalkan sontekan atau jawaban teman saat ada ulangan.', 'Ya/Tidak'),
('SMP-131', 'BLJ-02', 'VIII', 'Saya merasa sering kehilangan semangat atau motivasi untuk mengerjakan tugas-tugas sekolah.', 'Ya/Tidak'),
('SMP-132', 'BLJ-02', 'VIII', 'Saya sering bolos pada jam mata pelajaran tertentu karena malas atau tidak suka gurunya.', 'Ya/Tidak'),
('SMP-133', 'BLJ-02', 'VIII', 'Saya sama sekali tidak memiliki motivasi atau target juara di sekolah ini.', 'Ya/Tidak'),
('SMP-134', 'BLJ-02', 'VIII', 'Saya belajar hanya kalau disuruh atau dimarahi oleh orang tua.', 'Ya/Tidak'),
('SMP-135', 'BLJ-02', 'VIII', 'Saya sering mencari alasan pergi ke toilet/UKS berlama-lama untuk menghindari pelajaran di kelas.', 'Ya/Tidak'),
('SMP-136', 'BLJ-02', 'VIII', 'Saya sering menunda mengerjakan PR sampai malam hari dan akhirnya tidak selesai.', 'Ya/Tidak'),
('SMP-137', 'BLJ-02', 'VIII', 'Saya merasa malas mencatat materi yang ditulis guru di papan tulis.', 'Ya/Tidak'),
('SMP-138', 'BLJ-02', 'VIII', 'Jika tugasnya terlalu sulit, saya lebih memilih tidak mengumpulkannya sama sekali.', 'Ya/Tidak'),
('SMP-139', 'BLJ-02', 'VIII', 'Saya mudah terpengaruh oleh teman yang mengajak bercanda saat guru sedang menjelaskan.', 'Ya/Tidak'),
('SMP-140', 'BLJ-02', 'VIII', 'Saya tidak memiliki jadwal belajar yang rutin di rumah.', 'Ya/Tidak'),
('SMP-141', 'BLJ-03', 'VIII', 'Saya belum tahu cara membuat catatan atau merangkum pelajaran yang efektif.', 'Ya/Tidak'),
('SMP-142', 'BLJ-03', 'VIII', 'Saya belum tahu bagaimana teknik membaca buku paket agar isinya cepat dimengerti.', 'Ya/Tidak'),
('SMP-143', 'BLJ-03', 'VIII', 'Saya lebih memilih mencari jawaban instan di internet tanpa membaca materinya terlebih dahulu.', 'Ya/Tidak'),
('SMP-144', 'BLJ-03', 'VIII', 'Catatan buku tulis saya sangat berantakan sehingga saya malas membacanya kembali.', 'Ya/Tidak'),
('SMP-145', 'BLJ-03', 'VIII', 'Saya kesulitan menyusun kalimat saat diberi tugas membuat karangan atau makalah sederhana.', 'Ya/Tidak'),
('SMP-146', 'BLJ-03', 'VIII', 'Saya sangat jarang atau bahkan tidak pernah mengunjungi perpustakaan sekolah untuk membaca buku.', 'Ya/Tidak'),
('SMP-147', 'BLJ-03', 'VIII', 'Saya selalu bingung mulai dari mana jika disuruh mencari informasi untuk tugas sekolah.', 'Ya/Tidak'),
('SMP-148', 'BLJ-03', 'VIII', 'Saya kesulitan mempresentasikan atau menjelaskan tugas di depan teman-teman kelas.', 'Ya/Tidak'),
('SMP-149', 'BLJ-03', 'VIII', 'Saat kerja kelompok, saya lebih sering diam dan mengandalkan teman yang pintar.', 'Ya/Tidak'),
('SMP-150', 'BLJ-03', 'VIII', 'Saya tidak tahu cara membuat peta konsep (mind map) untuk memudahkan hafalan pelajaran.', 'Ya/Tidak'),
('SMP-151', 'KAR-01', 'VIII', 'Saya masih bingung memilih kegiatan ekstrakurikuler yang sesuai dengan bakat dan minat saya.', 'Ya/Tidak'),
('SMP-152', 'KAR-01', 'VIII', 'Saya merasa belum menemukan bakat atau kemampuan khusus yang ada di dalam diri saya.', 'Ya/Tidak'),
('SMP-153', 'KAR-01', 'VIII', 'Saya ikut kegiatan ekstrakurikuler hanya karena ikut-ikutan teman, bukan karena minat saya.', 'Ya/Tidak'),
('SMP-154', 'KAR-01', 'VIII', 'Saya iri melihat teman-teman yang sudah punya hobi atau keahlian yang jelas.', 'Ya/Tidak'),
('SMP-155', 'KAR-01', 'VIII', 'Saya tidak tahu informasi tentang berbagai macam profesi atau pekerjaan yang ada di luar sana.', 'Ya/Tidak'),
('SMP-156', 'KAR-01', 'VIII', 'Saya takut mencoba kegiatan baru karena takut gagal atau ditertawakan.', 'Ya/Tidak'),
('SMP-157', 'KAR-01', 'VIII', 'Saya merasa tidak ada pelajaran di sekolah yang sesuai dengan hal-hal yang saya sukai.', 'Ya/Tidak'),
('SMP-158', 'KAR-01', 'VIII', 'Saya kesulitan menyebutkan 3 kelebihan yang saya miliki saat ini.', 'Ya/Tidak'),
('SMP-159', 'KAR-01', 'VIII', 'Orang tua menganggap hobi atau minat saya tidak berguna untuk masa depan.', 'Ya/Tidak'),
('SMP-160', 'KAR-01', 'VIII', 'Saya tidak punya sosok idola atau panutan positif yang menginspirasi saya.', 'Ya/Tidak'),
('SMP-161', 'KAR-02', 'VIII', 'Saya belum punya gambaran sama sekali tentang cita-cita atau akan melanjutkan sekolah ke mana setelah SMP nanti.', 'Ya/Tidak'),
('SMP-162', 'KAR-02', 'VIII', 'Saya belum memikirkan sama sekali apakah nanti setelah lulus SMP mau masuk SMA atau SMK.', 'Ya/Tidak'),
('SMP-163', 'KAR-02', 'VIII', 'Cita-cita saya selalu berubah-ubah karena saya tidak yakin dengan kemampuan diri sendiri.', 'Ya/Tidak'),
('SMP-164', 'KAR-02', 'VIII', 'Orang tua memaksa saya untuk memilih cita-cita atau sekolah lanjutan yang tidak saya sukai.', 'Ya/Tidak'),
('SMP-165', 'KAR-02', 'VIII', 'Saya merasa khawatir masa depan saya akan suram karena nilai sekolah saya jelek.', 'Ya/Tidak'),
('SMP-166', 'KAR-02', 'VIII', 'Saya bingung apa bedanya pendidikan di SMA dengan pendidikan di SMK.', 'Ya/Tidak'),
('SMP-167', 'KAR-02', 'VIII', 'Saya tidak tahu syarat nilai atau persiapan apa saja yang dibutuhkan untuk masuk sekolah favorit nanti.', 'Ya/Tidak'),
('SMP-168', 'KAR-02', 'VIII', 'Saya belum punya bayangan tentang jurusan sekolah apa yang cocok dengan kepribadian saya.', 'Ya/Tidak'),
('SMP-169', 'KAR-02', 'VIII', 'Keadaan ekonomi keluarga membuat saya ragu apakah saya bisa melanjutkan sekolah yang tinggi.', 'Ya/Tidak'),
('SMP-170', 'KAR-02', 'VIII', 'Saya merasa cita-cita yang saya impikan terlalu mustahil untuk dicapai.', 'Ya/Tidak'),
('SMP-171', 'KAR-03', 'VIII', 'Saya masih sangat bergantung pada teman dalam mengambil keputusan, misalnya saat memilih tempat duduk atau kelompok belajar.', 'Ya/Tidak'),
('SMP-172', 'KAR-03', 'VIII', 'Saya kesulitan mengambil keputusan sederhana, misalnya saat disuruh memilih tempat duduk atau jajan.', 'Ya/Tidak'),
('SMP-173', 'KAR-03', 'VIII', 'Saya selalu bergantung pada orang tua untuk menyiapkan buku dan seragam sekolah setiap hari.', 'Ya/Tidak'),
('SMP-174', 'KAR-03', 'VIII', 'Saya merasa tidak berani bertanggung jawab apabila tugas kelompok mendapatkan nilai jelek.', 'Ya/Tidak'),
('SMP-175', 'KAR-03', 'VIII', 'Saya mudah goyah dan mengubah keputusan saya jika ada teman yang berkomentar negatif.', 'Ya/Tidak'),
('SMP-176', 'KAR-03', 'VIII', 'Saya tidak tahu cara mengatur uang saku sekolah sehingga sering habis sebelum waktunya.', 'Ya/Tidak'),
('SMP-177', 'KAR-03', 'VIII', 'Saya lebih suka diatur oleh orang lain daripada harus menentukan pilihan hidup saya sendiri.', 'Ya/Tidak'),
('SMP-178', 'KAR-03', 'VIII', 'Saya takut menyampaikan pendapat berbeda saat berdiskusi di dalam kelas.', 'Ya/Tidak'),
('SMP-179', 'KAR-03', 'VIII', 'Saya sering menutupi kegagalan saya dengan cara menyalahkan orang lain atau keadaan.', 'Ya/Tidak'),
('SMP-180', 'KAR-03', 'VIII', 'Saya merasa masih seperti anak kelas 7 yang selalu butuh bantuan guru atau orang tua untuk menyelesaikan masalah.', 'Ya/Tidak'),
('SMP-181', 'PRB-01', 'VIII', 'Saya sering merasa tidak enak badan sehingga membuat saya malas berangkat ke sekolah.', 'Ya/Tidak'),
('SMP-182', 'PRB-01', 'VIII', 'Saya sering merasa pusing atau sakit perut saat berada di sekolah.', 'Ya/Tidak'),
('SMP-183', 'PRB-01', 'VIII', 'Saya memiliki kebiasaan begadang yang membuat saya mengantuk di kelas.', 'Ya/Tidak'),
('SMP-184', 'PRB-01', 'VIII', 'Saya sering jajan sembarangan sehingga pencernaan saya sering terganggu.', 'Ya/Tidak'),
('SMP-185', 'PRB-01', 'VIII', 'Saya merasa memiliki kekurangan fisik yang membuat saya tidak percaya diri.', 'Ya/Tidak'),
('SMP-186', 'PRB-01', 'VIII', 'Saya jarang berolahraga sehingga tubuh saya mudah lelah saat mengikuti kegiatan sekolah.', 'Ya/Tidak'),
('SMP-187', 'PRB-01', 'VIII', 'Saya sering beralasan sakit (pura-pura sakit) agar bisa pulang cepat atau tidak masuk sekolah.', 'Ya/Tidak'),
('SMP-188', 'PRB-01', 'VIII', 'Saya memiliki gangguan penglihatan atau pendengaran yang mengganggu saat belajar.', 'Ya/Tidak'),
('SMP-189', 'PRB-01', 'VIII', 'Saya jarang sarapan sebelum berangkat ke sekolah sehingga kurang konsentrasi.', 'Ya/Tidak'),
('SMP-190', 'PRB-01', 'VIII', 'Saya merasa berat badan saya terlalu kurus atau terlalu gemuk.', 'Ya/Tidak'),
('SMP-191', 'PRB-02', 'VIII', 'Saya merasa cemas atau takut berlebihan saat harus beradaptasi dengan lingkungan sekolah yang baru.', 'Ya/Tidak'),
('SMP-192', 'PRB-02', 'VIII', 'Saya sangat mudah marah atau tersinggung oleh ucapan orang lain.', 'Ya/Tidak'),
('SMP-193', 'PRB-02', 'VIII', 'Saya sering merasa sedih atau murung tanpa alasan yang jelas.', 'Ya/Tidak'),
('SMP-194', 'PRB-02', 'VIII', 'Saya sering merasa gugup dan gemetar jika disuruh maju ke depan kelas.', 'Ya/Tidak'),
('SMP-195', 'PRB-02', 'VIII', 'Saya merasa diri saya banyak kekurangan dan tidak seberuntung teman-teman lain.', 'Ya/Tidak'),
('SMP-196', 'PRB-02', 'VIII', 'Saya sulit melupakan kejadian memalukan atau kesalahan yang pernah saya buat.', 'Ya/Tidak'),
('SMP-197', 'PRB-02', 'VIII', 'Saya sering merasa panik ketika menghadapi ujian atau ulangan dadakan.', 'Ya/Tidak'),
('SMP-198', 'PRB-02', 'VIII', 'Saya sering menyalahkan diri sendiri apabila terjadi suatu masalah.', 'Ya/Tidak'),
('SMP-199', 'PRB-02', 'VIII', 'Saya memiliki pengalaman buruk di masa lalu yang masih sering mengganggu pikiran saya.', 'Ya/Tidak'),
('SMP-200', 'PRB-02', 'VIII', 'Saya kadang merasa ingin menyerah saat menghadapi masalah yang berat.', 'Ya/Tidak'),
('SMP-201', 'PRB-03', 'VIII', 'Saya masih sering melalaikan ibadah di tengah kesibukan jadwal sekolah yang baru ini.', 'Ya/Tidak'),
('SMP-202', 'PRB-03', 'VIII', 'Saya sering menunda atau meninggalkan ibadah wajib karena malas.', 'Ya/Tidak'),
('SMP-203', 'PRB-03', 'VIII', 'Saya merasa pelajaran agama di sekolah sulit untuk saya terapkan di kehidupan sehari-hari.', 'Ya/Tidak'),
('SMP-204', 'PRB-03', 'VIII', 'Saya sering tergoda untuk menyontek karena merasa tidak yakin dengan kemampuan sendiri.', 'Ya/Tidak'),
('SMP-205', 'PRB-03', 'VIII', 'Saya merasa kurang bersyukur dengan apa yang keluarga saya miliki saat ini.', 'Ya/Tidak'),
('SMP-206', 'PRB-03', 'VIII', 'Saya jarang membaca kitab suci agama saya.', 'Ya/Tidak'),
('SMP-207', 'PRB-03', 'VIII', 'Saya kadang berbohong kepada guru atau orang tua untuk menutupi kesalahan.', 'Ya/Tidak'),
('SMP-208', 'PRB-03', 'VIII', 'Saya merasa canggung atau malu jika harus memimpin doa di kelas.', 'Ya/Tidak'),
('SMP-209', 'PRB-03', 'VIII', 'Saya sering mengucapkan kata-kata kasar atau kotor saat sedang kesal.', 'Ya/Tidak'),
('SMP-210', 'PRB-03', 'VIII', 'Saya bingung bagaimana cara menolak ajakan teman yang bertentangan dengan ajaran agama.', 'Ya/Tidak'),
('SMP-211', 'SOS-01', 'VIII', 'Saya pernah mengalami atau melihat teman yang diejek, di-bully, atau dimintai uang secara paksa di sekolah ini.', 'Ya/Tidak'),
('SMP-212', 'SOS-01', 'VIII', 'Saya pernah dimintai uang secara paksa (dipalak) oleh teman sekelas atau kakak kelas.', 'Ya/Tidak'),
('SMP-213', 'SOS-01', 'VIII', 'Saya sering merasa dikucilkan atau tidak diajak bergabung oleh kelompok teman di kelas.', 'Ya/Tidak'),
('SMP-214', 'SOS-01', 'VIII', 'Saya sering diejek, dihina, atau dipanggil dengan nama yang tidak pantas oleh teman.', 'Ya/Tidak'),
('SMP-215', 'SOS-01', 'VIII', 'Saya sulit memulai obrolan dengan teman baru di kelas 8 ini.', 'Ya/Tidak'),
('SMP-216', 'SOS-01', 'VIII', 'Saya pernah ikut-ikutan menjauhi seorang teman karena disuruh oleh teman lain.', 'Ya/Tidak'),
('SMP-217', 'SOS-01', 'VIII', 'Saya merasa tertekan karena harus mengikuti gaya hidup teman agar bisa diterima bergaul.', 'Ya/Tidak'),
('SMP-218', 'SOS-01', 'VIII', 'Saya sering bertengkar atau berselisih paham dengan teman di sekolah.', 'Ya/Tidak'),
('SMP-219', 'SOS-01', 'VIII', 'Saya takut melaporkan tindakan nakal teman ke guru karena takut diancam.', 'Ya/Tidak'),
('SMP-220', 'SOS-01', 'VIII', 'Saya lebih suka menyendiri di kelas daripada bergabung dengan teman-teman saat jam istirahat.', 'Ya/Tidak'),
('SMP-221', 'SOS-02', 'VIII', 'Saya kadang datang terlambat ke sekolah karena kesulitan mengatur waktu bangun pagi di rumah.', 'Ya/Tidak'),
('SMP-222', 'SOS-02', 'VIII', 'Saya sering datang terlambat ke sekolah karena urusan keluarga di rumah.', 'Ya/Tidak'),
('SMP-223', 'SOS-02', 'VIII', 'Kondisi atau masalah di rumah sering membuat saya tidak fokus belajar di sekolah.', 'Ya/Tidak'),
('SMP-224', 'SOS-02', 'VIII', 'Saya jarang menceritakan masalah sekolah kepada orang tua karena mereka terlalu sibuk.', 'Ya/Tidak'),
('SMP-225', 'SOS-02', 'VIII', 'Saya merasa orang tua terlalu menuntut saya untuk mendapat nilai yang sempurna.', 'Ya/Tidak'),
('SMP-226', 'SOS-02', 'VIII', 'Saya sering bertengkar dengan kakak atau adik di rumah.', 'Ya/Tidak'),
('SMP-227', 'SOS-02', 'VIII', 'Saya merasa orang tua lebih membedakan atau pilih kasih terhadap saudara saya.', 'Ya/Tidak'),
('SMP-228', 'SOS-02', 'VIII', 'Saya sering dimarahi dengan keras di rumah sehingga saya lebih nyaman berada di luar rumah.', 'Ya/Tidak'),
('SMP-229', 'SOS-02', 'VIII', 'Orang tua saya kurang peduli dengan fasilitas atau kebutuhan sekolah saya.', 'Ya/Tidak'),
('SMP-230', 'SOS-02', 'VIII', 'Hubungan yang kurang baik antara ayah dan ibu membuat saya stres dan malas sekolah.', 'Ya/Tidak'),
('SMP-231', 'SOS-03', 'VIII', 'Saya merasa kesulitan membagi waktu antara bermain game/media sosial dengan waktu belajar.', 'Ya/Tidak'),
('SMP-232', 'SOS-03', 'VIII', 'Saya pernah menjadi korban sindiran atau cyberbullying di grup WhatsApp atau media sosial.', 'Ya/Tidak'),
('SMP-233', 'SOS-03', 'VIII', 'Saya sering bermain game online sampai larut malam sehingga sering tertidur di kelas.', 'Ya/Tidak'),
('SMP-234', 'SOS-03', 'VIII', 'Saya merasa cemas atau insecure jika melihat postingan teman yang hidupnya terlihat lebih enak di media sosial.', 'Ya/Tidak'),
('SMP-235', 'SOS-03', 'VIII', 'Saya sering berkomentar negatif atau memakai akun palsu di media sosial.', 'Ya/Tidak'),
('SMP-236', 'SOS-03', 'VIII', 'Saya menghabiskan lebih dari 4 jam sehari hanya untuk scroll media sosial seperti TikTok/Instagram.', 'Ya/Tidak'),
('SMP-237', 'SOS-03', 'VIII', 'Saya merasa sangat panik atau marah jika handphone saya disita.', 'Ya/Tidak'),
('SMP-238', 'SOS-03', 'VIII', 'Saya pernah melihat atau membagikan konten yang tidak pantas (kekerasan/pornografi) di internet.', 'Ya/Tidak'),
('SMP-239', 'SOS-03', 'VIII', 'Saya lebih berani berekspresi di dunia maya daripada di dunia nyata.', 'Ya/Tidak'),
('SMP-240', 'SOS-03', 'VIII', 'Saya sering merasa terganggu oleh notifikasi HP saat sedang mencoba fokus belajar.', 'Ya/Tidak'),
('SMP-241', 'BLJ-01', 'IX', 'Saya merasa kesulitan memahami mata pelajaran di kelas 9 karena materinya lebih padat dan fokus pada persiapan ujian.', 'Ya/Tidak'),
('SMP-242', 'BLJ-01', 'IX', 'Nilai mata pelajaran eksakta (seperti Matematika/IPA) saya selalu jauh di bawah KKM.', 'Ya/Tidak'),
('SMP-243', 'BLJ-01', 'IX', 'Saya kesulitan menangkap penjelasan guru jika materinya terlalu cepat.', 'Ya/Tidak'),
('SMP-244', 'BLJ-01', 'IX', 'Pikiran saya sering mendadak kosong (blank) saat sedang mengerjakan soal ujian.', 'Ya/Tidak'),
('SMP-245', 'BLJ-01', 'IX', 'Saya takut bertanya kepada guru meskipun saya tidak mengerti pelajarannya.', 'Ya/Tidak'),
('SMP-246', 'BLJ-01', 'IX', 'Saya merasa beban PR dari sekolah terlalu banyak sehingga membuat saya kelelahan.', 'Ya/Tidak'),
('SMP-247', 'BLJ-01', 'IX', 'Saya sering merasa tegang atau takut jika berhadapan dengan guru mata pelajaran tertentu.', 'Ya/Tidak'),
('SMP-248', 'BLJ-01', 'IX', 'Prestasi belajar saya menurun drastis sejak naik ke kelas 9.', 'Ya/Tidak'),
('SMP-249', 'BLJ-01', 'IX', 'Saya sulit menghafal materi pelajaran yang teksnya sangat panjang.', 'Ya/Tidak'),
('SMP-250', 'BLJ-01', 'IX', 'Saya sering mengandalkan sontekan atau jawaban teman saat ada ulangan.', 'Ya/Tidak'),
('SMP-251', 'BLJ-02', 'IX', 'Saya merasa sering kehilangan semangat atau motivasi untuk mengerjakan tugas-tugas sekolah.', 'Ya/Tidak'),
('SMP-252', 'BLJ-02', 'IX', 'Saya sering bolos pada jam mata pelajaran tertentu karena malas atau tidak suka gurunya.', 'Ya/Tidak'),
('SMP-253', 'BLJ-02', 'IX', 'Saya sama sekali tidak memiliki motivasi atau target juara di sekolah ini.', 'Ya/Tidak'),
('SMP-254', 'BLJ-02', 'IX', 'Saya belajar hanya kalau disuruh atau dimarahi oleh orang tua.', 'Ya/Tidak'),
('SMP-255', 'BLJ-02', 'IX', 'Saya sering mencari alasan pergi ke toilet/UKS berlama-lama untuk menghindari pelajaran di kelas.', 'Ya/Tidak'),
('SMP-256', 'BLJ-02', 'IX', 'Saya sering menunda mengerjakan PR sampai malam hari dan akhirnya tidak selesai.', 'Ya/Tidak'),
('SMP-257', 'BLJ-02', 'IX', 'Saya merasa malas mencatat materi yang ditulis guru di papan tulis.', 'Ya/Tidak'),
('SMP-258', 'BLJ-02', 'IX', 'Jika tugasnya terlalu sulit, saya lebih memilih tidak mengumpulkannya sama sekali.', 'Ya/Tidak'),
('SMP-259', 'BLJ-02', 'IX', 'Saya mudah terpengaruh oleh teman yang mengajak bercanda saat guru sedang menjelaskan.', 'Ya/Tidak'),
('SMP-260', 'BLJ-02', 'IX', 'Saya tidak memiliki jadwal belajar yang rutin di rumah.', 'Ya/Tidak'),
('SMP-261', 'BLJ-03', 'IX', 'Saya belum tahu cara membuat catatan atau merangkum pelajaran yang efektif.', 'Ya/Tidak'),
('SMP-262', 'BLJ-03', 'IX', 'Saya belum tahu bagaimana teknik membaca buku paket agar isinya cepat dimengerti.', 'Ya/Tidak'),
('SMP-263', 'BLJ-03', 'IX', 'Saya lebih memilih mencari jawaban instan di internet tanpa membaca materinya terlebih dahulu.', 'Ya/Tidak'),
('SMP-264', 'BLJ-03', 'IX', 'Catatan buku tulis saya sangat berantakan sehingga saya malas membacanya kembali.', 'Ya/Tidak'),
('SMP-265', 'BLJ-03', 'IX', 'Saya kesulitan menyusun kalimat saat diberi tugas membuat karangan atau makalah sederhana.', 'Ya/Tidak'),
('SMP-266', 'BLJ-03', 'IX', 'Saya sangat jarang atau bahkan tidak pernah mengunjungi perpustakaan sekolah untuk membaca buku.', 'Ya/Tidak'),
('SMP-267', 'BLJ-03', 'IX', 'Saya selalu bingung mulai dari mana jika disuruh mencari informasi untuk tugas sekolah.', 'Ya/Tidak'),
('SMP-268', 'BLJ-03', 'IX', 'Saya kesulitan mempresentasikan atau menjelaskan tugas di depan teman-teman kelas.', 'Ya/Tidak'),
('SMP-269', 'BLJ-03', 'IX', 'Saat kerja kelompok, saya lebih sering diam dan mengandalkan teman yang pintar.', 'Ya/Tidak'),
('SMP-270', 'BLJ-03', 'IX', 'Saya tidak tahu cara membuat peta konsep (mind map) untuk memudahkan hafalan pelajaran.', 'Ya/Tidak'),
('SMP-271', 'KAR-01', 'IX', 'Saya masih bingung memilih kegiatan ekstrakurikuler yang sesuai dengan bakat dan minat saya.', 'Ya/Tidak'),
('SMP-272', 'KAR-01', 'IX', 'Saya merasa belum menemukan bakat atau kemampuan khusus yang ada di dalam diri saya.', 'Ya/Tidak'),
('SMP-273', 'KAR-01', 'IX', 'Saya ikut kegiatan ekstrakurikuler hanya karena ikut-ikutan teman, bukan karena minat saya.', 'Ya/Tidak'),
('SMP-274', 'KAR-01', 'IX', 'Saya iri melihat teman-teman yang sudah punya hobi atau keahlian yang jelas.', 'Ya/Tidak'),
('SMP-275', 'KAR-01', 'IX', 'Saya tidak tahu informasi tentang berbagai macam profesi atau pekerjaan yang ada di luar sana.', 'Ya/Tidak'),
('SMP-276', 'KAR-01', 'IX', 'Saya takut mencoba kegiatan baru karena takut gagal atau ditertawakan.', 'Ya/Tidak'),
('SMP-277', 'KAR-01', 'IX', 'Saya merasa tidak ada pelajaran di sekolah yang sesuai dengan hal-hal yang saya sukai.', 'Ya/Tidak'),
('SMP-278', 'KAR-01', 'IX', 'Saya kesulitan menyebutkan 3 kelebihan yang saya miliki saat ini.', 'Ya/Tidak'),
('SMP-279', 'KAR-01', 'IX', 'Orang tua menganggap hobi atau minat saya tidak berguna untuk masa depan.', 'Ya/Tidak'),
('SMP-280', 'KAR-01', 'IX', 'Saya tidak punya sosok idola atau panutan positif yang menginspirasi saya.', 'Ya/Tidak'),
('SMP-281', 'KAR-02', 'IX', 'Saya belum punya gambaran sama sekali tentang cita-cita atau akan melanjutkan sekolah ke mana setelah SMP nanti.', 'Ya/Tidak'),
('SMP-282', 'KAR-02', 'IX', 'Saya belum memikirkan sama sekali apakah nanti setelah lulus SMP mau masuk SMA atau SMK.', 'Ya/Tidak'),
('SMP-283', 'KAR-02', 'IX', 'Cita-cita saya selalu berubah-ubah karena saya tidak yakin dengan kemampuan diri sendiri.', 'Ya/Tidak'),
('SMP-284', 'KAR-02', 'IX', 'Orang tua memaksa saya untuk memilih cita-cita atau sekolah lanjutan yang tidak saya sukai.', 'Ya/Tidak'),
('SMP-285', 'KAR-02', 'IX', 'Saya merasa khawatir masa depan saya akan suram karena nilai sekolah saya jelek.', 'Ya/Tidak'),
('SMP-286', 'KAR-02', 'IX', 'Saya bingung apa bedanya pendidikan di SMA dengan pendidikan di SMK.', 'Ya/Tidak'),
('SMP-287', 'KAR-02', 'IX', 'Saya tidak tahu syarat nilai atau persiapan apa saja yang dibutuhkan untuk masuk sekolah favorit nanti.', 'Ya/Tidak'),
('SMP-288', 'KAR-02', 'IX', 'Saya belum punya bayangan tentang jurusan sekolah apa yang cocok dengan kepribadian saya.', 'Ya/Tidak'),
('SMP-289', 'KAR-02', 'IX', 'Keadaan ekonomi keluarga membuat saya ragu apakah saya bisa melanjutkan sekolah yang tinggi.', 'Ya/Tidak'),
('SMP-290', 'KAR-02', 'IX', 'Saya merasa cita-cita yang saya impikan terlalu mustahil untuk dicapai.', 'Ya/Tidak'),
('SMP-291', 'KAR-03', 'IX', 'Saya masih sangat bergantung pada teman dalam mengambil keputusan, misalnya saat memilih tempat duduk atau kelompok belajar.', 'Ya/Tidak'),
('SMP-292', 'KAR-03', 'IX', 'Saya kesulitan mengambil keputusan sederhana, misalnya saat disuruh memilih tempat duduk atau jajan.', 'Ya/Tidak'),
('SMP-293', 'KAR-03', 'IX', 'Saya selalu bergantung pada orang tua untuk menyiapkan buku dan seragam sekolah setiap hari.', 'Ya/Tidak'),
('SMP-294', 'KAR-03', 'IX', 'Saya merasa tidak berani bertanggung jawab apabila tugas kelompok mendapatkan nilai jelek.', 'Ya/Tidak'),
('SMP-295', 'KAR-03', 'IX', 'Saya mudah goyah dan mengubah keputusan saya jika ada teman yang berkomentar negatif.', 'Ya/Tidak'),
('SMP-296', 'KAR-03', 'IX', 'Saya tidak tahu cara mengatur uang saku sekolah sehingga sering habis sebelum waktunya.', 'Ya/Tidak'),
('SMP-297', 'KAR-03', 'IX', 'Saya lebih suka diatur oleh orang lain daripada harus menentukan pilihan hidup saya sendiri.', 'Ya/Tidak'),
('SMP-298', 'KAR-03', 'IX', 'Saya takut menyampaikan pendapat berbeda saat berdiskusi di dalam kelas.', 'Ya/Tidak'),
('SMP-299', 'KAR-03', 'IX', 'Saya sering menutupi kegagalan saya dengan cara menyalahkan orang lain atau keadaan.', 'Ya/Tidak'),
('SMP-300', 'KAR-03', 'IX', 'Saya merasa masih seperti adik kelas yang selalu butuh bantuan guru atau orang tua untuk menyelesaikan masalah.', 'Ya/Tidak'),
('SMP-301', 'PRB-01', 'IX', 'Saya sering merasa tidak enak badan sehingga membuat saya malas berangkat ke sekolah.', 'Ya/Tidak'),
('SMP-302', 'PRB-01', 'IX', 'Saya sering merasa pusing atau sakit perut saat berada di sekolah.', 'Ya/Tidak'),
('SMP-303', 'PRB-01', 'IX', 'Saya memiliki kebiasaan begadang yang membuat saya mengantuk di kelas.', 'Ya/Tidak'),
('SMP-304', 'PRB-01', 'IX', 'Saya sering jajan sembarangan sehingga pencernaan saya sering terganggu.', 'Ya/Tidak'),
('SMP-305', 'PRB-01', 'IX', 'Saya merasa memiliki kekurangan fisik yang membuat saya tidak percaya diri.', 'Ya/Tidak'),
('SMP-306', 'PRB-01', 'IX', 'Saya jarang berolahraga sehingga tubuh saya mudah lelah saat mengikuti kegiatan sekolah.', 'Ya/Tidak'),
('SMP-307', 'PRB-01', 'IX', 'Saya sering beralasan sakit (pura-pura sakit) agar bisa pulang cepat atau tidak masuk sekolah.', 'Ya/Tidak'),
('SMP-308', 'PRB-01', 'IX', 'Saya memiliki gangguan penglihatan atau pendengaran yang mengganggu saat belajar.', 'Ya/Tidak'),
('SMP-309', 'PRB-01', 'IX', 'Saya jarang sarapan sebelum berangkat ke sekolah sehingga kurang konsentrasi.', 'Ya/Tidak'),
('SMP-310', 'PRB-01', 'IX', 'Saya merasa berat badan saya terlalu kurus atau terlalu gemuk.', 'Ya/Tidak'),
('SMP-311', 'PRB-02', 'IX', 'Saya merasa cemas atau takut berlebihan saat harus beradaptasi dengan lingkungan sekolah yang baru.', 'Ya/Tidak'),
('SMP-312', 'PRB-02', 'IX', 'Saya sangat mudah marah atau tersinggung oleh ucapan orang lain.', 'Ya/Tidak'),
('SMP-313', 'PRB-02', 'IX', 'Saya sering merasa sedih atau murung tanpa alasan yang jelas.', 'Ya/Tidak'),
('SMP-314', 'PRB-02', 'IX', 'Saya sering merasa gugup dan gemetar jika disuruh maju ke depan kelas.', 'Ya/Tidak'),
('SMP-315', 'PRB-02', 'IX', 'Saya merasa diri saya banyak kekurangan dan tidak seberuntung teman-teman lain.', 'Ya/Tidak'),
('SMP-316', 'PRB-02', 'IX', 'Saya sulit melupakan kejadian memalukan atau kesalahan yang pernah saya buat.', 'Ya/Tidak'),
('SMP-317', 'PRB-02', 'IX', 'Saya sering merasa panik ketika menghadapi ujian atau ulangan dadakan.', 'Ya/Tidak'),
('SMP-318', 'PRB-02', 'IX', 'Saya sering menyalahkan diri sendiri apabila terjadi suatu masalah.', 'Ya/Tidak'),
('SMP-319', 'PRB-02', 'IX', 'Saya memiliki pengalaman buruk di masa lalu yang masih sering mengganggu pikiran saya.', 'Ya/Tidak'),
('SMP-320', 'PRB-02', 'IX', 'Saya kadang merasa ingin menyerah saat menghadapi masalah yang berat.', 'Ya/Tidak'),
('SMP-321', 'PRB-03', 'IX', 'Saya masih sering melalaikan ibadah di tengah kesibukan jadwal sekolah yang baru ini.', 'Ya/Tidak'),
('SMP-322', 'PRB-03', 'IX', 'Saya sering menunda atau meninggalkan ibadah wajib karena malas.', 'Ya/Tidak'),
('SMP-323', 'PRB-03', 'IX', 'Saya merasa pelajaran agama di sekolah sulit untuk saya terapkan di kehidupan sehari-hari.', 'Ya/Tidak'),
('SMP-324', 'PRB-03', 'IX', 'Saya sering tergoda untuk menyontek karena merasa tidak yakin dengan kemampuan sendiri.', 'Ya/Tidak'),
('SMP-325', 'PRB-03', 'IX', 'Saya merasa kurang bersyukur dengan apa yang keluarga saya miliki saat ini.', 'Ya/Tidak'),
('SMP-326', 'PRB-03', 'IX', 'Saya jarang membaca kitab suci agama saya.', 'Ya/Tidak'),
('SMP-327', 'PRB-03', 'IX', 'Saya kadang berbohong kepada guru atau orang tua untuk menutupi kesalahan.', 'Ya/Tidak'),
('SMP-328', 'PRB-03', 'IX', 'Saya merasa canggung atau malu jika harus memimpin doa di kelas.', 'Ya/Tidak'),
('SMP-329', 'PRB-03', 'IX', 'Saya sering mengucapkan kata-kata kasar atau kotor saat sedang kesal.', 'Ya/Tidak'),
('SMP-330', 'PRB-03', 'IX', 'Saya bingung bagaimana cara menolak ajakan teman yang bertentangan dengan ajaran agama.', 'Ya/Tidak'),
('SMP-331', 'SOS-01', 'IX', 'Saya pernah mengalami atau melihat teman yang diejek, di-bully, atau dimintai uang secara paksa di sekolah ini.', 'Ya/Tidak'),
('SMP-332', 'SOS-01', 'IX', 'Saya pernah dimintai uang secara paksa (dipalak) oleh teman sekelas atau kakak kelas.', 'Ya/Tidak'),
('SMP-333', 'SOS-01', 'IX', 'Saya sering merasa dikucilkan atau tidak diajak bergabung oleh kelompok teman di kelas.', 'Ya/Tidak'),
('SMP-334', 'SOS-01', 'IX', 'Saya sering diejek, dihina, atau dipanggil dengan nama yang tidak pantas oleh teman.', 'Ya/Tidak'),
('SMP-335', 'SOS-01', 'IX', 'Saya sulit memulai obrolan dengan teman baru di kelas 9 ini.', 'Ya/Tidak'),
('SMP-336', 'SOS-01', 'IX', 'Saya pernah ikut-ikutan menjauhi seorang teman karena disuruh oleh teman lain.', 'Ya/Tidak'),
('SMP-337', 'SOS-01', 'IX', 'Saya merasa tertekan karena harus mengikuti gaya hidup teman agar bisa diterima bergaul.', 'Ya/Tidak'),
('SMP-338', 'SOS-01', 'IX', 'Saya sering bertengkar atau berselisih paham dengan teman di sekolah.', 'Ya/Tidak'),
('SMP-339', 'SOS-01', 'IX', 'Saya takut melaporkan tindakan nakal teman ke guru karena takut diancam.', 'Ya/Tidak'),
('SMP-340', 'SOS-01', 'IX', 'Saya lebih suka menyendiri di kelas daripada bergabung dengan teman-teman saat jam istirahat.', 'Ya/Tidak'),
('SMP-341', 'SOS-02', 'IX', 'Saya kadang datang terlambat ke sekolah karena kesulitan mengatur waktu bangun pagi di rumah.', 'Ya/Tidak'),
('SMP-342', 'SOS-02', 'IX', 'Saya sering datang terlambat ke sekolah karena urusan keluarga di rumah.', 'Ya/Tidak'),
('SMP-343', 'SOS-02', 'IX', 'Kondisi atau masalah di rumah sering membuat saya tidak fokus belajar di sekolah.', 'Ya/Tidak'),
('SMP-344', 'SOS-02', 'IX', 'Saya jarang menceritakan masalah sekolah kepada orang tua karena mereka terlalu sibuk.', 'Ya/Tidak'),
('SMP-345', 'SOS-02', 'IX', 'Saya merasa orang tua terlalu menuntut saya untuk mendapat nilai yang sempurna.', 'Ya/Tidak'),
('SMP-346', 'SOS-02', 'IX', 'Saya sering bertengkar dengan kakak atau adik di rumah.', 'Ya/Tidak'),
('SMP-347', 'SOS-02', 'IX', 'Saya merasa orang tua lebih membedakan atau pilih kasih terhadap saudara saya.', 'Ya/Tidak'),
('SMP-348', 'SOS-02', 'IX', 'Saya sering dimarahi dengan keras di rumah sehingga saya lebih nyaman berada di luar rumah.', 'Ya/Tidak'),
('SMP-349', 'SOS-02', 'IX', 'Orang tua saya kurang peduli dengan fasilitas atau kebutuhan sekolah saya.', 'Ya/Tidak'),
('SMP-350', 'SOS-02', 'IX', 'Hubungan yang kurang baik antara ayah dan ibu membuat saya stres dan malas sekolah.', 'Ya/Tidak'),
('SMP-351', 'SOS-03', 'IX', 'Saya merasa kesulitan membagi waktu antara bermain game/media sosial dengan waktu belajar.', 'Ya/Tidak'),
('SMP-352', 'SOS-03', 'IX', 'Saya pernah menjadi korban sindiran atau cyberbullying di grup WhatsApp atau media sosial.', 'Ya/Tidak'),
('SMP-353', 'SOS-03', 'IX', 'Saya sering bermain game online sampai larut malam sehingga sering tertidur di kelas.', 'Ya/Tidak'),
('SMP-354', 'SOS-03', 'IX', 'Saya merasa cemas atau insecure jika melihat postingan teman yang hidupnya terlihat lebih enak di media sosial.', 'Ya/Tidak'),
('SMP-355', 'SOS-03', 'IX', 'Saya sering berkomentar negatif atau memakai akun palsu di media sosial.', 'Ya/Tidak'),
('SMP-356', 'SOS-03', 'IX', 'Saya menghabiskan lebih dari 4 jam sehari hanya untuk scroll media sosial seperti TikTok/Instagram.', 'Ya/Tidak'),
('SMP-357', 'SOS-03', 'IX', 'Saya merasa sangat panik atau marah jika handphone saya disita.', 'Ya/Tidak'),
('SMP-358', 'SOS-03', 'IX', 'Saya pernah melihat atau membagikan konten yang tidak pantas (kekerasan/pornografi) di internet.', 'Ya/Tidak'),
('SMP-359', 'SOS-03', 'IX', 'Saya lebih berani berekspresi di dunia maya daripada di dunia nyata.', 'Ya/Tidak'),
('SMP-360', 'SOS-03', 'IX', 'Saya sering merasa terganggu oleh notifikasi HP saat sedang mencoba fokus belajar.', 'Ya/Tidak')
on conflict (id_soal) do update set
  id_bidang_tes = excluded.id_bidang_tes,
  id_tingkat = excluded.id_tingkat,
  teks_soal = excluded.teks_soal,
  opsi_jawaban = excluded.opsi_jawaban;

-- ######## dari: PENTING/MASTER SOAL/15_seed_visi_misi_dasar_hukum_AUM.sql ########
-- ============================================================
-- MIGRASI 15: Seed data Visi Misi BK & Dasar Hukum AUM SMP
-- Sumber: AUM_SMP_-_Visi_Misi_BK.csv & AUM_SMP_-_Dasar_Hukum.csv
-- Aman dijalankan berkali-kali (on conflict do update).
-- ============================================================

-- 1. Visi Misi BK
insert into aum.visi_misi_bk (id_vm, visi, misi_1, misi_2, misi_3, misi_4, misi_5, tujuan)
values
('V1', 'Terwujudnya peserta didik yang mandiri, tangguh, dan berkarakter melalui layanan bimbingan dan konseling yang komprehensif guna mencapai perkembangan pribadi, sosial, belajar, dan karier secara optimal.', 'Menyelenggarakan layanan bimbingan dan konseling yang proaktif, terencana, dan berkelanjutan untuk memfasilitasi pencapaian tugas perkembangan peserta didik.', 'Mengembangkan ragam potensi, bakat, dan minat peserta didik agar mampu mengeksplorasi peluang dan mengambil keputusan secara mandiri.', 'Menerapkan tindakan preventif dan intervensi responsif secara tepat guna dalam membantu peserta didik mengentaskan hambatan personal, sosial, dan akademik.', 'Memberikan pendampingan peminatan dan perencanaan individual guna mempersiapkan kesiapan karier dan studi lanjut peserta didik secara terarah.', 'Membangun sinergi dan kolaborasi aktif bersama pendidik, orang tua, serta pemangku kepentingan demi menciptakan iklim perkembangan sekolah yang sehat dan kondusif.', '')
on conflict (id_vm) do update set
  visi = excluded.visi, misi_1 = excluded.misi_1, misi_2 = excluded.misi_2,
  misi_3 = excluded.misi_3, misi_4 = excluded.misi_4, misi_5 = excluded.misi_5,
  tujuan = excluded.tujuan;

-- 2. Dasar Hukum
insert into aum.dasar_hukum (id_dh, nomor, uraian)
values
('H1', '', 'Undang-Undang Nomor 20 Tahun 2003 Tentang Sistem Pendidikan Nasional, yang menegaskan pengakuan konselor sebagai salah satu kualifikasi pendidik yang berperan aktif dalam memfasilitasi perkembangan peserta didik secara optimal.'),
('H2', '', 'Permendikbud Nomor 111 Tahun 2014 Tentang Bimbingan dan Konseling pada Pendidikan Dasar dan Pendidikan Menengah, yang menjadi payung hukum utama penyelenggaraan layanan BK komprehensif, terencana, dan berkelanjutan di sekolah.'),
('H3', '', 'Permendiknas Nomor 27 Tahun 2008 Tentang Standar Kualifikasi Akademik dan Kompetensi Konselor, yang menetapkan kewajiban penguasaan empat kompetensi utama: pedagogik, kepribadian, sosial, dan profesional.'),
('H4', '', 'Peraturan Pemerintah Nomor 74 Tahun 2008 juncto PP Nomor 19 Tahun 2017 Tentang Guru, yang memuat landasan yuridis mengenai ekuivalensi beban kerja dan rasio pelayanan Guru Bimbingan dan Konseling/Konselor terhadap jumlah peserta didik.'),
('H5', '', 'Pedoman Operasional Penyelenggaraan (POP) BK Tahun 2016 Pedoman teknis operasional resmi dari Kementerian Pendidikan dan Kebudayaan yang memandu tahap perencanaan, pelaksanaan, hingga evaluasi program layanan BK di sekolah.')
on conflict (id_dh) do update set
  nomor = excluded.nomor, uraian = excluded.uraian;

-- ######## dari: PENTING/MASTER SOAL/17_seed_program_layanan_AUM_SMP.sql ########
-- ============================================================
-- MIGRASI 17: Seed Program Layanan AUM SMP
-- Sumber: AUM_ONLINE_-_Program_Layanan.csv
-- 144 baris program layanan (Layanan Dasar / Responsif / Peminatan /
-- Dukungan Sistem) untuk tingkat VII, VIII, IX.
--
-- id_bidang_tes & id_tingkat yang dipakai di sini merujuk ke data
-- yang sudah ada (bidang_tes dari migrasi 13, tingkat_kelas VII/VIII/IX
-- dari migrasi 14) -- tidak insert ulang di sini karena harusnya
-- sudah ada di database kamu.
--
-- Aman dijalankan berkali-kali (on conflict do update).
-- ============================================================

insert into aum.program_layanan (
  id_layanan, id_bidang_tes, id_tingkat, kategori,
  strategi_layanan, topik_materi, tujuan_layanan,
  metode, media, evaluasi
) values
('L-001', 'PRB-01', 'VII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Tubuh Sehat Pikiran Kuat', 'Mengedukasi peserta didik mengenai pentingnya menjaga keseimbangan nutrisi, aktivitas fisik, dan waktu istirahat untuk kesehatan remaja.', 'Kampanye edukasi persuasif melalui visualisasi kreatif.', 'Poster informatif & Video animasi kesehatan.', 'Pelacak Kebiasaan (Habit Tracker) untuk memantau kedisiplinan pola hidup peserta didik.'),
('L-002', 'PRB-01', 'VII', 'Layanan Responsif', 'Konseling Individual', 'Citra Tubuh dan Penerimaan Diri', 'Membantu peserta didik dalam membangun persepsi positif terhadap perubahan fisik selama masa pubertas guna meningkatkan rasa percaya diri.', 'Terapi Kognitif Perilaku (Cognitive Behavioral Therapy/CBT) untuk mengubah pola pikir negatif.', 'Cermin refleksi diri & Lembar kerja penerimaan.', 'Skala diri untuk mengukur tingkat kepercayaan diri.'),
('L-003', 'PRB-01', 'VII', 'Layanan Dasar', 'Bimbingan Kelompok', 'Kebiasaan Sehat di Awal SMP', 'Melatih peserta didik untuk menyusun dan mendisiplinkan jadwal harian yang mendukung pola hidup sehat di lingkungan sekolah baru.', 'Diskusi Kelompok Terarah (Focus Group Discussion/FGD) untuk berbagi kendala.', 'Lembar kerja (worksheet) untuk menyusun jadwal harian.', 'Ceklis harian untuk memantau target pola sehat.'),
('L-004', 'PRB-01', 'VII', 'Dukungan Sistem', 'Konsultasi', 'Pemantauan Kesehatan Awal', 'Mengintegrasikan data kesehatan peserta didik dari jenjang sebelumnya sebagai acuan layanan kesehatan di SMP.', 'Wawancara mendalam dengan peserta didik dan orang tua.', 'Buku kesehatan peserta didik sebagai catatan riwayat.', 'Kehadiran peserta didik di sekolah dalam kondisi sehat.'),
('L-005', 'PRB-02', 'VII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Kesehatan Mental', 'Memberikan pemahaman komprehensif kepada peserta didik mengenai pentingnya menjaga kesehatan mental dan cara mengenali emosi diri.', 'Nonton bareng dan diskusi reflektif.', 'Film pendek bertema kesehatan mental.', 'Kuesioner pemahaman dasar kesehatan mental.'),
('L-006', 'PRB-02', 'VII', 'Layanan Responsif', 'Konseling Individual', 'Manajemen Panik Adaptasi', 'Memberikan keterampilan praktis kepada peserta didik untuk menenangkan diri dan mengatasi kecemasan saat berada di lingkungan baru.', 'Teknik Kesadaran Penuh (Mindfulness) untuk relaksasi tubuh dan pikiran.', 'Audio relaksasi terpandu.', 'Penurunan tingkat stres melalui laporan skala diri.'),
('L-007', 'PRB-02', 'VII', 'Layanan Responsif', 'Konseling Kelompok', 'Kelompok Dukungan Sebaya bagi Peserta Didik Baru', 'Memfasilitasi peserta didik dalam mengelola perasaan rindu rumah serta memberikan dukungan emosional antar teman sebaya.', 'Terapi Kelompok (Group Therapy) untuk berbagi emosi.', 'Kartu perasaan sebagai alat bantu komunikasi.', 'Jurnal peserta didik mengenai perkembangan adaptasi.'),
('L-008', 'PRB-02', 'VII', 'Layanan Dasar', 'Bimbingan Lintas Kelas', 'Ekspresi Emosi Remaja', 'Mendorong peserta didik untuk berani mengungkapkan perasaan secara jujur dan sehat demi menciptakan lingkungan kelas yang saling menghargai.', 'Pameran karya seni ekspresi emosi.', 'Kertas ekspresi untuk media curhat.', 'Observasi perubahan iklim kelas yang lebih suportif.'),
('L-009', 'PRB-03', 'VII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Nilai Pancasila Sejak Dini', 'Membentuk karakter peserta didik yang memiliki prinsip ketuhanan serta kejujuran dalam berinteraksi di lingkungan sekolah.', 'Storytelling berbasis kisah inspiratif.', 'Video inspirasi tokoh teladan.', 'Observasi perilaku jujur di keseharian.'),
('L-010', 'PRB-03', 'VII', 'Layanan Responsif', 'Konseling Individual', 'Penanganan Kasus Menyontek', 'Mengajak peserta didik merefleksikan tindakan menyontek dan membangun komitmen untuk melakukan integritas akademik.', 'Terapi Realitas (Reality Therapy) dengan kontrak perilaku.', 'Instrumen kontrak perilaku tertulis.', 'Pemantauan akademik berkelanjutan.'),
('L-011', 'PRB-03', 'VII', 'Layanan Dasar', 'Bimbingan Kelompok', 'Remaja Berakhlak Mulia', 'Mengembangkan pemahaman peserta didik mengenai norma etika dan sopan santun yang berlaku di lingkungan SMP.', 'Diskusi kelompok tentang dilema moral.', 'Skenario kasus etika remaja.', 'Rubrik penilaian solusi etis peserta didik.'),
('L-012', 'PRB-03', 'VII', 'Dukungan Sistem', 'Kolaborasi', 'Integrasi Nilai Spiritual', 'Menyelaraskan pembiasaan ibadah harian peserta didik antara di rumah dan di sekolah agar terbentuk karakter religius.', 'Diskusi kolaboratif antara Guru BK dan Guru Agama.', 'Catatan anekdotal perkembangan perilaku.', 'Nilai sikap spiritual dalam rapor.'),
('L-013', 'SOS-01', 'VII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Mengenali dan Mencegah Perundungan (Bullying)', 'Melatih kepekaan peserta didik dalam mengidentifikasi perilaku bullying serta cara tegas dalam menolak tindakan perundungan tersebut.', 'Bermain Peran (Role Playing) situasi perundungan.', 'Skenario kasus untuk simulasi.', 'Praktik tegas dalam menolak bullying.'),
('L-014', 'SOS-01', 'VII', 'Layanan Responsif', 'Konseling Kelompok', 'Keadilan Restoratif Tahap Awal', 'Menyelesaikan perselisihan atau ejekan antar teman baru melalui proses dialog yang setara dan saling memaafkan.', 'Lingkaran Kejujuran (Circle of Truth) untuk mediasi konflik.', 'benda giliran bicara (talking piece) sebagai alat giliran bicara.', 'Laporan diri (self-report) perkembangan hubungan sosial peserta didik.'),
('L-015', 'SOS-01', 'VII', 'Layanan Responsif', 'Konseling Individual', 'Membangun Kepercayaan Diri dalam Berteman', 'Membantu peserta didik yang memiliki hambatan sosial/pemalu agar lebih percaya diri dalam memulai interaksi dengan teman sebaya.', 'Pendekatan Berpusat pada Klien (Client-Centered) yang empatik.', 'Skala percaya diri dalam bergaul.', 'Observasi peningkatan interaksi sosial.'),
('L-016', 'SOS-01', 'VII', 'Layanan Dasar', 'Bimbingan Kelompok', 'Memilih Lingkar Pertemanan Positif', 'Membimbing peserta didik dalam mengenali karakteristik pertemanan yang mendukung tumbuh kembang diri secara positif.', 'Permainan interaktif tentang pertemanan.', 'Lembar kerja analisis lingkar pertemanan.', 'Peta teman (sociogram) kelas.'),
('L-017', 'SOS-02', 'VII', 'Dukungan Sistem', 'Konsultasi', 'Transisi Pola Asuh SD-SMP', 'Menyamakan persepsi antara orang tua dan pihak sekolah mengenai dukungan bagi peserta didik dalam masa transisi SMP.', 'Konsultasi dua arah untuk menyamakan visi.', 'Dokumen data perkembangan anak.', 'Kehadiran orang tua dalam pertemuan.'),
('L-018', 'SOS-02', 'VII', 'Layanan Responsif', 'Konseling Individual', 'Mengatasi Masalah Keluarga agar Tetap Fokus Belajar', 'Memberikan strategi bagi peserta didik untuk menjaga fokus belajar di sekolah meskipun sedang menghadapi konflik di rumah.', 'Terapi Singkat Berfokus Solusi (Solution-Focused Brief Therapy).', 'Ruang konseling yang nyaman dan privat.', 'Skala stres untuk mengukur beban pikiran.'),
('L-019', 'SOS-02', 'VII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Remaja dan Keluarga', 'Meningkatkan keterampilan komunikasi peserta didik agar dapat menyampaikan keinginan dan kendala kepada orang tua dengan cara yang santun.', 'Simulasi percakapan peserta didik dan orang tua.', 'Video animasi tentang komunikasi keluarga.', 'Jurnal bakti untuk orang tua.'),
('L-020', 'SOS-02', 'VII', 'Layanan Responsif', 'Kunjungan Rumah (Home Visit)', 'Pemeriksaan Kondisi Awal Peserta Didik', 'Mengidentifikasi secara langsung faktor penghambat yang menyebabkan peserta didik tidak masuk sekolah guna mencari solusi bersama.', 'Wawancara kunjungan rumah (home visit).', 'Instrumen visit untuk data lapangan.', 'Laporan perkembangan kehadiran peserta didik.'),
('L-021', 'SOS-03', 'VII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Etika Berkomunikasi di Grup WhatsApp Kelas', 'Mengedukasi peserta didik mengenai tata krama, etika, dan penggunaan bahasa yang sopan dalam grup komunikasi digital kelas.', 'Pembelajaran Berbasis Proyek (Project-Based Learning) membuat aturan kelas.', 'Aturan tertulis di dinding kelas.', 'Evaluasi kualitas interaksi grup WA.'),
('L-022', 'SOS-03', 'VII', 'Layanan Responsif', 'Konseling Individual', 'Mengurangi Kebiasaan Bermain Gim', 'Mengubah perilaku kecanduan bermain gim menjadi disiplin diri agar peserta didik memiliki waktu istirahat yang cukup.', 'pendekatan perilaku (behavioral) manajemen perilaku.', 'Tabel waktu layar (screen time) harian.', 'Pengecekan durasi penggunaan HP secara rutin.'),
('L-023', 'SOS-03', 'VII', 'Layanan Dasar', 'Bimbingan Kelompok', 'Detoksifikasi Gawai secara Ringan', 'Melatih kemauan diri peserta didik untuk membatasi penggunaan gawai selama jam pelajaran agar perhatian lebih fokus pada materi.', 'Tantangan (challenge) kelompok untuk melatih kedisiplinan.', 'Papan skor keberhasilan detoks.', 'Testimoni perubahan fokus belajar.'),
('L-024', 'SOS-03', 'VII', 'Dukungan Sistem', 'Kolaborasi', 'Aturan Penggunaan Gawai bagi Anak Usia SMP', 'Memberikan panduan bagi orang tua mengenai pentingnya pengawasan penggunaan gawai dan jejak digital anak SMP.', 'Seminar edukatif untuk orang tua.', 'Presentasi mengenai bahaya dunia digital.', 'Angket pemahaman orang tua.'),
('L-025', 'BLJ-01', 'VII', 'Layanan Responsif', 'Konseling Individual', 'Kendala Mata Pelajaran Baru', 'Memberikan dukungan psikologis kepada peserta didik yang merasa kewalahan atau kesulitan dalam beradaptasi dengan mata pelajaran baru.', 'Konseling Singkat (Brief Counseling) untuk solusi instan.', 'Asesmen awal kesulitan mata pelajaran.', 'Peningkatan nilai mata pelajaran.'),
('L-026', 'BLJ-01', 'VII', 'Layanan Dasar', 'Bimbingan Kelompok', 'Menghentikan Kebiasaan Menunda Tugas', 'Membimbing peserta didik menerapkan keterampilan manajemen waktu agar terbiasa mengumpulkan tugas tepat pada waktunya.', 'Diskusi Kelompok Terarah (FGD) mengenai manajemen waktu.', 'Matriks waktu (prioritas tugas).', 'Tugas selesai tepat waktu.'),
('L-027', 'BLJ-01', 'VII', 'Dukungan Sistem', 'Kolaborasi', 'Pemantauan Pencapaian KKM di Awal Semester', 'Mengidentifikasi peserta didik yang belum mencapai standar belajar agar segera mendapatkan intervensi pembelajaran yang sesuai.', 'Rapat evaluasi bersama wali kelas.', 'Leger nilai peserta didik.', 'Grafik kenaikan nilai peserta didik.'),
('L-028', 'BLJ-01', 'VII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Teknik Belajar Efektif di SMP', 'Memberikan panduan mengenai teknik belajar dan strategi mengerjakan ujian yang efektif sesuai sistem di sekolah menengah.', 'Ceramah tentang metode belajar efektif.', 'Modul belajar SMP.', 'Try out kecil untuk simulasi ujian.'),
('L-029', 'BLJ-02', 'VII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Menemukan Motivasi Belajar', 'Membangun kesadaran peserta didik akan tujuan bersekolah agar semangat belajar meningkat di lingkungan sekolah baru.', 'Bedah film motivasi.', 'Video motivasi perjuangan.', 'Skala motivasi belajar peserta didik.'),
('L-030', 'BLJ-02', 'VII', 'Layanan Responsif', 'Konseling Kelompok', 'Mengatasi Rasa Malas Belajar', 'Memfasilitasi peserta didik dalam menemukan solusi kolektif guna mengatasi hambatan psikologis yang memicu rasa malas.', 'Terapi Seni (Art Therapy) sebagai media ekspresi.', 'Alat lukis dan media seni.', 'Rubrik emosi pasca sesi.'),
('L-031', 'BLJ-02', 'VII', 'Layanan Responsif', 'Konseling Individual', 'Mengatasi Perilaku Membolos di Awal Masuk Sekolah', 'Menemukan akar permasalahan yang mendasari perilaku bolos peserta didik agar dapat ditangani secara tepat dan preventif.', 'Wawancara mendalam mendalam untuk mencari akar masalah.', 'Skala motivasi sekolah.', 'Data kehadiran yang membaik.'),
('L-032', 'BLJ-02', 'VII', 'Layanan Peminatan', 'Bimbingan Lintas Kelas', 'Seminar Alumni', 'Memberikan wawasan nyata mengenai jenjang karier dan inspirasi kesuksesan melalui berbagi pengalaman dari alumni.', 'Seminar interaktif dengan alumni.', 'Pemanfaatan ruang aula sekolah.', 'Umpan balik (feedback) tertulis dari peserta didik.'),
('L-033', 'BLJ-03', 'VII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Mengenali Gaya Belajar', 'Membantu peserta didik mengenali preferensi cara belajar (Visual, Auditori, Read/Write, Kinestetik) agar dapat belajar lebih optimal.', 'Demonstrasi tipe gaya belajar.', 'Tes VARK (Visual, Auditory, Read, Kinesthetic).', 'Hasil tes profil belajar peserta didik.'),
('L-034', 'BLJ-03', 'VII', 'Layanan Dasar', 'Bimbingan Kelompok', 'Cara Membuat Catatan yang Efektif', 'Melatih peserta didik membuat ringkasan materi yang terstruktur dengan teknik Peta Pikiran (Mind Mapping) agar mudah dipahami dan diingat.', 'Praktik langsung membuat catatan kreatif.', 'Kertas plano dan alat tulis.', 'Mind map hasil buatan peserta didik.'),
('L-035', 'BLJ-03', 'VII', 'Layanan Dasar', 'Bimbingan Lintas Kelas', 'Literasi Perpustakaan', 'Mengarahkan peserta didik untuk memanfaatkan fasilitas perpustakaan sebagai sumber belajar utama dan pendukung literasi.', 'Praktik kunjungan lapangan ke perpus.', 'Buku perpustakaan sekolah.', 'Data cek kunjungan peserta didik.'),
('L-036', 'BLJ-03', 'VII', 'Dukungan Sistem', 'Kolaborasi', 'Gerakan Cinta Membaca', 'Menumbuhkan budaya baca peserta didik melalui program literasi yang terintegrasi dengan kegiatan akademik.', 'Proyek kolaborasi literasi.', 'Daftar buku wajib baca.', 'Peningkatan angka pinjam buku.'),
('L-037', 'KAR-01', 'VII', 'Layanan Peminatan', 'Bimbingan Klasikal', 'Eksplorasi Ekstrakurikuler', 'Membimbing peserta didik dalam memilih kegiatan ekstrakurikuler yang sesuai dengan bakat dan minat awal mereka di SMP.', 'Diskusi kelompok tentang jenis ekskul.', 'Brosur informasi ekstrakurikuler.', 'Data pilihan ekskul peserta didik.'),
('L-038', 'KAR-01', 'VII', 'Layanan Dasar', 'Bimbingan Kelompok', 'Cita-Cita Masa Kecil', 'Mengajak peserta didik untuk meninjau kembali minat dan impian masa kecil mereka sebagai langkah awal penentuan arah karier.', 'Permainan kartu profesi untuk refleksi.', 'Kartu profesi dan minat.', 'Peta impian/profesi masa depan.'),
('L-039', 'KAR-01', 'VII', 'Layanan Responsif', 'Konseling Individual', 'Mengenali Kelebihan Diri', 'Membantu peserta didik yang belum mengenali potensinya agar mampu mengidentifikasi kelebihan diri sebagai modal percaya diri.', 'Wawancara untuk menggali potensi.', 'Inventori diri (angket bakat).', 'Lembar profil bakat peserta didik.'),
('L-040', 'KAR-01', 'VII', 'Layanan Peminatan', 'Aplikasi Instrumentasi', 'Pemetaan Awal (RIASEC)', 'Memetakan profil bakat dan minat peserta didik secara ilmiah untuk dasar pengembangan diri selama di jenjang SMP.', 'Tes psikologis standar.', 'Lembar jawaban dan hasil tes.', 'Laporan profil bakat peserta didik.'),
('L-041', 'KAR-02', 'VII', 'Layanan Peminatan', 'Bimbingan Lintas Kelas', 'Pengenalan Profesi Umum', 'Memperluas cakrawala berpikir peserta didik mengenai berbagai jenis bidang profesi yang ada di dunia kerja masa kini.', 'Pameran karier/info profesi.', 'Brosur karier dari berbagai profesi.', 'Kuesioner wawasan karier.'),
('L-042', 'KAR-02', 'VII', 'Layanan Responsif', 'Konseling Individual', 'Impian Pribadi dan Harapan Orang Tua', 'Membantu peserta didik menyusun strategi komunikasi untuk menyelaraskan keinginan pribadi dengan harapan orang tua.', 'Wawancara mediasi kebutuhan.', 'Rencana studi mandiri.', 'Kesepakatan rencana masa depan.'),
('L-043', 'KAR-02', 'VII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Memahami Tujuan Belajar', 'Memberikan motivasi bagi peserta didik dengan menghubungkan aktivitas belajar di sekolah dengan pencapaian cita-cita masa depan.', 'Presentasi interaktif tentang karier.', 'PPT karier masa depan.', 'Lembar rencana studi peserta didik.'),
('L-044', 'KAR-02', 'VII', 'Dukungan Sistem', 'Konsultasi', 'Bakat Anak di Rumah', 'Menyelaraskan hasil pemetaan bakat di sekolah dengan observasi orang tua mengenai perilaku anak di rumah.', 'Mediasi antara data sekolah dan rumah.', 'Hasil psikotes peserta didik.', 'Komitmen orang tua mendukung bakat.'),
('L-045', 'KAR-03', 'VII', 'Layanan Responsif', 'Konseling Individual', 'Belajar Mengambil Keputusan', 'Melatih peserta didik untuk mandiri dalam mengambil keputusan terkait kebutuhan belajarnya dan bertanggung jawab atas risikonya.', 'Wawancara mendalam tentang pengambilan keputusan.', 'Pohon keputusan (decision tree).', 'Rencana aksi (action plan) kegiatan peserta didik.'),
('L-046', 'KAR-03', 'VII', 'Layanan Dasar', 'Bimbingan Kelompok', 'Berani Beda dari Teman', 'Menguatkan karakter peserta didik agar tetap memegang prinsip diri dan tidak terbawa arus perilaku negatif teman sebaya.', 'Problem solving melalui diskusi kasus.', 'Skenario kasus tekanan teman sebaya.', 'Bermain peran bersikap asertif.'),
('L-047', 'KAR-03', 'VII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Mengelola Uang Saku di Jenjang SMP', 'Mengajarkan keterampilan praktis dalam mengelola anggaran uang saku dan membiasakan diri untuk menabung sejak dini.', 'Simulasi pengelolaan uang.', 'Lembar anggaran bulanan.', 'Praktik menabung uang saku.'),
('L-048', 'KAR-03', 'VII', 'Layanan Responsif', 'Konseling Kelompok', 'Tanggung Jawab Diri', 'Membentuk sikap mandiri dan tanggung jawab peserta didik dalam menyelesaikan tugas serta kewajiban sebagai anggota kelompok.', 'pelatihan asertif (assertive training) dalam kelompok.', 'Refleksi diri/kelompok.', 'Ceklis kemandirian peserta didik.'),
('L-049', 'PRB-01', 'VIII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Pubertas dan Kebersihan Diri', 'Meningkatkan kesadaran peserta didik akan pentingnya higienitas diri selama masa pubertas untuk mencegah masalah kesehatan kulit dan bau badan.', 'Kampanye edukasi persuasif melalui penyampaian materi visual interaktif di kelas.', 'Poster edukasi kesehatan dan infografis mengenai protokol kebersihan remaja.', 'Jurnal kebiasaan harian untuk memantau konsistensi peserta didik dalam menerapkan pola kebersihan diri.'),
('L-050', 'PRB-01', 'VIII', 'Layanan Responsif', 'Konseling Individual', 'Rasa Tidak Percaya Diri terhadap Jerawat dan Kondisi Fisik', 'Membantu peserta didik membangun penerimaan diri (self-acceptance) terhadap perubahan fisik dan mengatasi perasaan rendah diri terkait kondisi kulit.', 'Terapi Kognitif Perilaku (Cognitive Behavioral Therapy/CBT) untuk merekonstruksi pola pikir negatif menjadi lebih objektif dan positif.', 'Lembar refleksi diri untuk mengidentifikasi potensi dan kelebihan diri di luar aspek fisik.', 'Skala kepercayaan diri (self-esteem scale) untuk mengukur perubahan persepsi peserta didik terhadap diri sendiri.'),
('L-051', 'PRB-01', 'VIII', 'Layanan Dasar', 'Bimbingan Kelompok', 'Bahaya Rokok dan Narkoba', 'Melatih keterampilan resistensi peserta didik untuk menolak tawaran zat adiktif dan memahami dampak jangka panjang bagi kesehatan.', 'Diskusi Kelompok Terarah (Focus Group Discussion/FGD) untuk menganalisis risiko nyata dan dampak sosial penyalahgunaan zat adiktif.', 'Video edukasi dokumenter tentang bahaya zat adiktif serta lembar studi kasus.', 'Tes pemahaman (post-test) untuk menguji penguasaan materi pencegahan.'),
('L-052', 'PRB-01', 'VIII', 'Dukungan Sistem', 'Kolaborasi', 'Pemeriksaan Kesehatan Rutin', 'Memastikan kesehatan fisik peserta didik terpantau secara medis untuk mendukung kelancaran proses belajar di sekolah.', 'Pemeriksaan kesehatan berkala (skrining) yang dilakukan oleh tenaga medis profesional.', 'Buku kesehatan peserta didik sebagai catatan riwayat medis dan pertumbuhan fisik.', 'Laporan medis komprehensif terkait status kesehatan peserta didik kelas 8 sebagai acuan tindak lanjut.'),
('L-053', 'PRB-02', 'VIII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Mengelola Emosi yang Tidak Stabil', 'Memberikan keterampilan praktis kepada peserta didik untuk meregulasi perubahan suasana hati (mood swing) yang fluktuatif akibat hormon.', 'Diskusi reflektif terbimbing tentang cara mengenali pemicu emosi dan teknik pernapasan menenangkan.', 'Film pendek bertema konflik emosi remaja dan media panduan regulasi diri.', 'Kuesioner refleksi untuk mengukur pemahaman peserta didik dalam mengelola emosi secara stabil.'),
('L-054', 'PRB-02', 'VIII', 'Layanan Responsif', 'Konseling Individual', 'Dinamika Hubungan Asmara Remaja', 'Memberikan ruang bimbingan bagi peserta didik untuk mengelola tekanan emosional akibat dinamika hubungan romansa remaja agar tidak mengganggu aktivitas.', 'Teknik Kesadaran Penuh (Mindfulness) untuk membantu peserta didik menenangkan pikiran dan fokus pada diri sendiri.', 'Ruang konseling privat yang nyaman untuk dialog empati dan pemahaman diri.', 'Skala pengukuran tingkat stres peserta didik untuk memantau penurunan tekanan psikologis.'),
('L-055', 'PRB-02', 'VIII', 'Layanan Responsif', 'Konseling Kelompok', 'Mengelola Marah', 'Melatih peserta didik menggunakan teknik manajemen amarah (anger management) agar mampu merespons konflik dengan lebih tenang.', 'Terapi Kelompok (Group Therapy) dengan teknik berbagi pengalaman dan simulasi respons emosional.', 'Kartu emosi sebagai alat bantu komunikasi dalam mengungkapkan perasaan secara verbal.', 'Jurnal kendali marah untuk memantau perkembangan peserta didik dalam meregulasi emosi di situasi sulit.'),
('L-056', 'PRB-02', 'VIII', 'Layanan Dasar', 'Bimbingan Lintas Kelas', 'Pekan Sehat Mental', 'Mengedukasi seluruh peserta didik mengenai pentingnya kesehatan mental dan membangun budaya saling peduli sebagai teman curhat yang suportif.', 'Pameran karya peserta didik bertema kesehatan mental dan sosialisasi program teman sebaya.', 'Poster ajakan peduli kesehatan mental dan materi visual tentang layanan curhat.', 'Observasi tingkat antusiasme peserta didik dalam partisipasi kegiatan dan iklim komunikasi kelas.'),
('L-057', 'PRB-03', 'VIII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Toleransi dan Keberagaman', 'Menanamkan sikap saling menghargai dan menghormati perbedaan latar belakang suku, agama, dan budaya di lingkungan sekolah.', 'Storytelling berbasis kisah inspiratif tentang persahabatan dalam keberagaman.', 'Video inspirasi bertema toleransi dan lembar kerja diskusi kelompok.', 'Observasi perilaku peserta didik dalam berinteraksi dengan teman yang berbeda latar belakang.'),
('L-058', 'PRB-03', 'VIII', 'Layanan Responsif', 'Konseling Individual', 'Etika Bertutur Kata yang Sopan', 'Memberikan terapi perilaku untuk menghentikan kebiasaan menggunakan kata-kata kurang pantas dalam berkomunikasi.', 'Terapi Realitas (Reality Therapy) dengan pendekatan penekanan pada konsekuensi logis dan tanggung jawab atas perilaku.', 'Kontrak perilaku tertulis sebagai komitmen peserta didik untuk menjaga tutur kata.', 'Pemantauan berkala oleh guru dan laporan teman sebaya mengenai perubahan tutur kata.'),
('L-059', 'PRB-03', 'VIII', 'Layanan Dasar', 'Bimbingan Kelompok', 'Integritas Remaja', 'Memperkuat karakter peserta didik agar berani menolak ajakan yang melanggar aturan, khususnya tindakan bolos sekolah.', 'Diskusi kelompok tentang dilema moral dan cara mencari solusi yang berintegritas.', 'Skenario kasus interaktif yang menguji keteguhan sikap peserta didik.', 'Rubrik penilaian solusi etis peserta didik dalam memecahkan masalah.'),
('L-060', 'PRB-03', 'VIII', 'Dukungan Sistem', 'Kolaborasi', 'Pembinaan Karakter', 'Menangani pelanggaran tata tertib secara edukatif agar peserta didik memahami nilai kedisiplinan dan tanggung jawab.', 'Rapat koordinasi terintegrasi antara Guru BK dan pihak Kesiswaan untuk penanganan kasus.', 'Catatan disiplin sebagai dasar dokumentasi dan pembinaan peserta didik.', 'Poin disiplin sebagai indikator perubahan perilaku jangka panjang.'),
('L-061', 'SOS-01', 'VIII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Tekanan Teman Sebaya (Peer Pressure)', 'Melatih peserta didik untuk memiliki pendirian yang kuat sehingga tidak mudah terpengaruh oleh tekanan kelompok atau geng negatif.', 'Bermain Peran (Role Playing) situasi tekanan teman sebaya untuk melatih keterampilan berkata tidak.', 'Skenario kasus yang relevan dengan kehidupan remaja kelas 8.', 'Praktik tegas dalam menyampaikan penolakan tanpa merusak hubungan sosial.'),
('L-062', 'SOS-01', 'VIII', 'Layanan Responsif', 'Konseling Kelompok', 'Mediasi Konflik Antarkelompok', 'Menghentikan permusuhan dan perselisihan antar-kelompok peserta didik melalui proses rekonsiliasi yang damai.', 'Keadilan Restoratif (Restorative Justice) untuk menciptakan pemahaman bersama atas kesalahan yang terjadi.', 'benda giliran bicara (talking piece) (benda penanda giliran bicara) untuk mengatur komunikasi yang tertib.', 'Laporan diri (self-report) dari peserta didik terkait perkembangan hubungan sosial pasca-mediasi.'),
('L-063', 'SOS-01', 'VIII', 'Layanan Responsif', 'Konseling Individual', 'Korban Pengucilan', 'Memberikan dukungan psikologis untuk memulihkan kepercayaan diri peserta didik yang mengalami pengucilan oleh teman sebaya.', 'Terapi Berpusat pada Klien (Client-Centered Therapy) untuk membangun kembali rasa berharga melalui empati mendalam.', 'Skala kepercayaan diri (pede) sebelum dan sesudah intervensi.', 'Observasi peningkatan keterlibatan peserta didik dalam interaksi sosial di kelas.'),
('L-064', 'SOS-01', 'VIII', 'Layanan Dasar', 'Bimbingan Kelompok', 'Solidaritas Tanpa Syarat', 'Membangun empati lintas kelompok agar tercipta rasa solidaritas yang inklusif di antara peserta didik.', 'Permainan dinamika kelompok untuk mengenali sifat teman secara menyenangkan.', 'Alat dinamika kelompok dan lembar analisis kesamaan antar-peserta didik.', 'Kekompakan kelompok dalam simulasi tugas yang mencerminkan rasa saling menghargai.'),
('L-065', 'SOS-02', 'VIII', 'Dukungan Sistem', 'Konsultasi', 'Dinamika Remaja Kelas 8', 'Menyamakan pemahaman antara orang tua dan sekolah mengenai tantangan perkembangan remaja kelas 8.', 'Konsultasi terstruktur antara Guru BK dengan orang tua/wali murid.', 'Dokumen perkembangan perilaku dan akademik anak sebagai bahan diskusi.', 'Kehadiran orang tua dalam pertemuan konsultasi dan komitmen pendampingan.'),
('L-066', 'SOS-02', 'VIII', 'Layanan Responsif', 'Konseling Individual', 'Pemberontakan di Rumah', 'Membantu peserta didik menjembatani hambatan komunikasi dengan orang tua agar konflik di rumah tidak berlarut.', 'Terapi Singkat Berfokus Solusi (Solution-Focused Brief Therapy) untuk mencari solusi efektif atas hambatan komunikasi.', 'Ruang BK yang aman untuk penggalian akar masalah komunikasi.', 'Skala konflik untuk memantau penurunan intensitas pertengkaran peserta didik dan orang tua.'),
('L-067', 'SOS-02', 'VIII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Menghargai Orang Tua', 'Menumbuhkan rasa syukur dan kesadaran peserta didik akan perjuangan orang tua dalam membiayai dan mendukung pendidikan mereka.', 'Simulasi refleksi diri tentang peran orang tua dalam kehidupan peserta didik.', 'Video animasi kisah inspiratif tentang pengorbanan orang tua.', 'Jurnal bakti sebagai bukti tugas refleksi peserta didik terhadap orang tua.'),
('L-068', 'SOS-02', 'VIII', 'Layanan Responsif', 'Kunjungan Rumah (Home Visit)', 'Pendampingan Kasus Berat', 'Melakukan kunjungan rumah untuk mengidentifikasi penyebab mendalam ketidakhadiran peserta didik dalam durasi panjang.', 'Wawancara mendalam dengan orang tua dan observasi lingkungan rumah.', 'Instrumen visit (laporan kunjungan) sebagai dokumen resmi data lapangan.', 'Laporan perkembangan kehadiran peserta didik pasca-kunjungan rumah.'),
('L-069', 'SOS-03', 'VIII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Cerdas Bermedia Sosial (Anti-Hoaks)', 'Mengembangkan literasi digital agar peserta didik mampu membedakan informasi benar dan hoaks di media sosial.', 'Pembelajaran Berbasis Proyek (Project-Based Learning) untuk membuat kampanye literasi digital di kelas.', 'Analisis jejak digital dan media perbandingan berita hoaks dengan fakta.', 'Kampanye karya peserta didik sebagai evaluasi pemahaman literasi digital.'),
('L-070', 'SOS-03', 'VIII', 'Layanan Responsif', 'Konseling Individual', 'Kecanduan Media Sosial dan Permainan Daring', 'Membantu peserta didik yang mengalami kecanduan media sosial untuk mengatur kembali durasi penggunaan gawai.', 'Modifikasi Perilaku (Behavioral Modification) untuk menyusun jadwal penggunaan gawai yang lebih sehat.', 'Tabel layar (screen time tracker) untuk memantau durasi penggunaan gawai harian.', 'Cek durasi secara rutin untuk memastikan penurunan ketergantungan gawai.'),
('L-071', 'SOS-03', 'VIII', 'Layanan Dasar', 'Bimbingan Kelompok', 'Pencegahan Perundungan Siber (Cyberbullying)', 'Mengedukasi peserta didik mengenai etika berinternet dan pencegahan tindakan bullying di dunia maya.', 'Diskusi kelompok tentang dampak hukum dan psikologis cyberbullying.', 'Cetakan konten media sosial untuk bahan diskusi/analisis etika.', 'Sikap bijak peserta didik dalam berkomentar di ruang digital.'),
('L-072', 'SOS-03', 'VIII', 'Dukungan Sistem', 'Kolaborasi', 'Pengawasan Gim pada Anak', 'Memberikan panduan kepada orang tua dalam memantau konten gim yang dimainkan anak.', 'Seminar edukatif tentang fitur kendali orang tua (parental control) dan pendampingan anak dalam bermain gim.', 'Presentasi mengenai bahaya konten gim dan panduan teknis pengaturan keamanan.', 'Angket umpan balik dari orang tua terkait pemahaman fitur keamanan digital.'),
('L-073', 'BLJ-01', 'VIII', 'Layanan Responsif', 'Konseling Individual', 'Evaluasi Penurunan Nilai Akademik', 'Menganalisis penyebab penurunan nilai akademik dan merancang rencana perbaikan.', 'Konseling Singkat (Brief Counseling) untuk mengidentifikasi hambatan belajar secara spesifik.', 'Rapor awal dan lembar catatan kesulitan belajar peserta didik.', 'Nilai akademik peserta didik yang menunjukkan peningkatan setelah intervensi.'),
('L-074', 'BLJ-01', 'VIII', 'Layanan Dasar', 'Bimbingan Kelompok', 'Manajemen Waktu Ekstrakurikuler', 'Membantu peserta didik menyeimbangkan antara tanggung jawab belajar dan keterlibatan dalam kegiatan ekstrakurikuler.', 'Diskusi Kelompok Terarah (FGD) mengenai skala prioritas dan teknik manajemen waktu.', 'Matriks waktu untuk merencanakan aktivitas belajar dan ekstrakurikuler.', 'Tugas-tugas sekolah yang terkumpul tepat waktu sesuai target.'),
('L-075', 'BLJ-01', 'VIII', 'Dukungan Sistem', 'Kolaborasi', 'Tutor Sebaya', 'Mengoptimalkan peran peserta didik berprestasi untuk membantu rekan kelasnya yang mengalami kesulitan belajar.', 'Koordinasi terstruktur antara guru mata pelajaran dan peserta didik tutor sebaya.', 'Jadwal tutor sebaya dan modul materi pelajaran yang dipelajari.', 'Grafik kenaikan nilai akademik peserta didik yang menjadi peserta tutor sebaya.'),
('L-076', 'BLJ-01', 'VIII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Strategi Menghafal secara Efektif', 'Memberikan teknik memorisasi (mnemonik) agar peserta didik lebih mudah mengingat materi hafalan.', 'Ceramah interaktif dan demonstrasi teknik menghafal secara efektif.', 'Modul belajar berisi contoh teknik memori yang mudah diterapkan.', 'Praktik langsung mengingat materi pelajaran dalam durasi tertentu.'),
('L-077', 'BLJ-02', 'VIII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Menjaga Konsistensi Semangat Belajar', 'Memotivasi peserta didik agar tetap konsisten menjaga semangat belajar meskipun mulai merasa jenuh di tengah semester.', 'Bedah film motivasi yang menggambarkan perjuangan menuju sukses.', 'Video motivasi tentang kegigihan untuk membangkitkan gairah belajar.', 'Skala motivasi peserta didik untuk mengukur tingkat komitmen belajar mereka.'),
('L-078', 'BLJ-02', 'VIII', 'Layanan Responsif', 'Konseling Kelompok', 'Kelelahan Mental akibat Tugas Proyek', 'Membantu peserta didik yang mengalami kelelahan mental akibat beban tugas Kurikulum Merdeka.', 'Terapi Seni (Art Therapy) untuk melepaskan stres melalui ekspresi kreatif.', 'Alat lukis dan media seni sebagai sarana relaksasi.', 'Rubrik penilaian emosi untuk mengukur penurunan kejenuhan.'),
('L-079', 'BLJ-02', 'VIII', 'Layanan Responsif', 'Konseling Individual', 'Konseling bagi Peserta Didik yang Sering Meninggalkan Kelas', 'Menggali akar permasalahan peserta didik yang sering kabur dari kelas saat jam pelajaran.', 'Wawancara mendalam mendalam dengan teknik non-direktif.', 'Buku kasus sebagai catatan riwayat perilaku dan alasan ketidakhadiran.', 'Kehadiran peserta didik yang stabil di kelas pasca-sesi konseling.'),
('L-080', 'BLJ-02', 'VIII', 'Layanan Peminatan', 'Bimbingan Lintas Kelas', 'Kelas Inspirasi Profesi', 'Memberikan gambaran nyata tentang dunia profesi melalui demonstrasi langsung.', 'Praktik langsung dan simulasi kerja sederhana untuk memperkenalkan profesi.', 'Alat peraga yang berkaitan dengan profesi yang didemonstrasikan.', 'Umpan balik (feedback) peserta didik mengenai wawasan karier pasca-kegiatan.'),
('L-081', 'BLJ-03', 'VIII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Peta Pikiran Tingkat Lanjut (Mind Mapping)', 'Melatih teknik pembuatan Peta Pikiran (Mind Mapping) yang lebih canggih untuk catatan materi pelajaran yang kompleks.', 'Demonstrasi pembuatan peta pikiran (mind map) tingkat lanjut secara sistematis.', 'Alat gambar dan kertas kerja untuk latihan membuat peta pikiran (mind map).', 'Hasil peta konsep yang disusun peserta didik untuk materi tertentu.'),
('L-082', 'BLJ-03', 'VIII', 'Layanan Dasar', 'Bimbingan Kelompok', 'Latihan Presentasi untuk Meningkatkan Kepercayaan Diri', 'Meningkatkan kepercayaan diri peserta didik saat berbicara di depan kelas melalui simulasi presentasi.', 'Praktik presentasi kelompok dengan umpan balik langsung.', 'Rubrik bicara untuk mengukur kemampuan komunikasi verbal peserta didik.', 'Peningkatan tingkat kepercayaan diri (pede) peserta didik saat tampil di depan kelas.'),
('L-083', 'BLJ-03', 'VIII', 'Layanan Dasar', 'Bimbingan Lintas Kelas', 'Menulis Esai Sederhana', 'Mengajarkan kemampuan dasar dalam menyusun laporan atau esai ilmiah sederhana.', 'Pelatihan menulis terstruktur dengan arahan guru.', 'Modul laporan sebagai panduan dasar menulis esai.', 'Hasil esai peserta didik yang dinilai berdasarkan struktur dan alur pikir.'),
('L-084', 'BLJ-03', 'VIII', 'Dukungan Sistem', 'Kolaborasi', 'Gerakan Literasi Sekolah', 'Membudayakan literasi melalui program wajib baca sebelum memulai KBM.', 'Proyek kolaborasi literasi lintas mata pelajaran.', 'Koleksi buku cerita dan jurnal bacaan peserta didik.', 'Jurnal baca sebagai bukti keterlibatan peserta didik dalam program literasi.'),
('L-085', 'KAR-01', 'VIII', 'Layanan Peminatan', 'Bimbingan Klasikal', 'Membedakan Potensi dan Hobi', 'Membantu peserta didik membedakan antara minat yang bersifat hobi dan minat yang berpotensi menjadi jalur karier.', 'Diskusi tentang minat dan bakat melalui lembar kerja RIASEC.', 'Lembar kerja RIASEC untuk memetakan kepribadian karier peserta didik.', 'Portofolio hasil pemetaan bakat dan minat peserta didik.'),
('L-086', 'KAR-01', 'VIII', 'Layanan Dasar', 'Bimbingan Kelompok', 'Peta Karier Masa Depan', 'Mendiskusikan perencanaan arah cita-cita dan profesi yang relevan dengan keinginan peserta didik.', 'Permainan interaktif menyusun jalur karier impian.', 'Kartu karier sebagai alat bantu visual perencanaan profesi.', 'Peta profesi yang dibuat secara mandiri oleh peserta didik.'),
('L-087', 'KAR-01', 'VIII', 'Layanan Responsif', 'Konseling Individual', 'Bakat yang Tidak Didukung', 'Memberikan ruang bagi peserta didik untuk mendiskusikan hambatan orang tua terhadap minat mereka (misalnya seni dibandingkan sains).', 'Wawancara konseling untuk mencari solusi solusi saling menguntungkan (win-win solution).', 'Inventori minat dan bakat sebagai bukti objektif potensi peserta didik.', 'Solusi rencana studi yang disepakati peserta didik dan orang tua.'),
('L-088', 'KAR-01', 'VIII', 'Layanan Peminatan', 'Aplikasi Instrumentasi', 'Bedah Hasil Psikotes', 'Membantu peserta didik memahami arah potensi berdasarkan hasil tes psikologis yang objektif.', 'Analisis mendalam hasil tes psikologi bersama peserta didik.', 'Hasil tes psikotes sebagai dokumen resmi profil potensi peserta didik.', 'Laporan profil potensi peserta didik untuk perencanaan karier selanjutnya.'),
('L-089', 'KAR-02', 'VIII', 'Layanan Peminatan', 'Bimbingan Lintas Kelas', 'Perbandingan SMA dan SMK', 'Memberikan gambaran perbedaan mendasar antara SMA dan SMK untuk menentukan arah pilihan sekolah lanjutan.', 'Presentasi mengenai karakteristik, tujuan, dan peluang lulusan SMA dan SMK.', 'Brosur informasi sekolah lanjutan sebagai bahan pertimbangan.', 'Kuesioner pilihan sekolah lanjutan peserta didik.'),
('L-090', 'KAR-02', 'VIII', 'Layanan Responsif', 'Konseling Individual', 'Kebimbangan dalam Memilih Jurusan', 'Membantu peserta didik mengatasi keraguan dalam menentukan jurusan sekolah atau karier yang tepat.', 'Wawancara terfokus untuk membantu pengambilan keputusan karier.', 'Rencana studi mandiri yang realistis sesuai minat bakat.', 'Keputusan mantap peserta didik mengenai rencana sekolah lanjutan.'),
('L-091', 'KAR-02', 'VIII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Mempersiapkan Nilai untuk Masuk SMA', 'Menanamkan kesadaran pentingnya menjaga performa nilai rapor untuk persyaratan masuk sekolah impian.', 'Presentasi pentingnya rekam jejak akademik (nilai rapor).', 'Grafik nilai rapor sebagai visualisasi pencapaian peserta didik.', 'Lembar rencana aksi untuk meningkatkan performa akademik.'),
('L-092', 'KAR-02', 'VIII', 'Dukungan Sistem', 'Konsultasi', 'Persiapan Finansial Studi', 'Memfasilitasi diskusi orang tua mengenai perencanaan biaya studi masa depan anak.', 'Mediasi antara rencana karier anak dan kemampuan finansial keluarga.', 'Anggaran rencana biaya pendidikan sekolah lanjutan.', 'Kesepakatan biaya pendidikan antara orang tua dan peserta didik.'),
('L-093', 'KAR-03', 'VIII', 'Layanan Responsif', 'Konseling Individual', 'Keberanian Menentukan Pilihan', 'Latihan bagi peserta didik untuk mengambil keputusan mandiri dan tidak selalu mengikuti pilihan teman.', 'Wawancara mendalam untuk mengasah logika pengambilan keputusan.', 'Pohon keputusan sebagai alat bantu visual dalam memilih opsi.', 'Rencana aksi (action plan) nyata untuk keputusan yang dipilih peserta didik.'),
('L-094', 'KAR-03', 'VIII', 'Layanan Dasar', 'Bimbingan Kelompok', 'Berpikir Desain untuk Remaja (Design Thinking)', 'Melatih peserta didik memecahkan masalah dalam kelompok menggunakan metode berpikir kreatif.', 'Problem Solving melalui simulasi Berpikir Desain (Design Thinking) dalam kelompok.', 'Skenario kasus yang membutuhkan solusi kreatif.', 'Bermain peran presentasi solusi masalah.'),
('L-095', 'KAR-03', 'VIII', 'Layanan Dasar', 'Bimbingan Klasikal', 'Jiwa Kewirausahaan', 'Membekali peserta didik dengan dasar kemandirian dan jiwa wirausaha di tingkat remaja.', 'Simulasi ide bisnis sederhana yang realistis bagi remaja.', 'Lembar anggaran rencana bisnis (business plan) sederhana.', 'Praktik bisnis nyata di lingkungan sekolah.'),
('L-096', 'KAR-03', 'VIII', 'Layanan Responsif', 'Konseling Kelompok', 'Latihan Tanggung Jawab', 'Melatih kelompok peserta didik agar lebih bertanggung jawab dan disiplin terhadap tugas kelompok.', 'pelatihan asertif (assertive training) untuk meningkatkan komitmen individu dalam kelompok.', 'Refleksi diri tentang peran anggota kelompok.', 'Ceklis kemandirian peserta didik dalam menyelesaikan tugas.'),
('L-097', 'PRB-01', 'IX', 'Layanan Dasar', 'Bimbingan Klasikal', 'Kesehatan Reproduksi', 'Memberikan pemahaman komprehensif mengenai reproduksi sehat dan tanggung jawab menjaga diri di masa remaja akhir.', 'Kampanye edukatif melalui presentasi data faktual tentang kesehatan reproduksi.', 'Infografis medis dan booklet kesehatan remaja.', 'Kuesioner pemahaman tentang kesehatan reproduksi.'),
('L-098', 'PRB-01', 'IX', 'Layanan Responsif', 'Konseling Individual', 'Citra Tubuh Positif', 'Membantu peserta didik mencapai penerimaan diri (self-acceptance) sepenuhnya sebagai persiapan menuju masa dewasa.', 'Terapi Kognitif Perilaku (CBT) untuk menyelaraskan pola pikir positif terhadap perubahan fisik.', 'Cermin refleksi dan lembar kerja afirmasi diri.', 'Skala kepuasan hidup untuk mengukur peningkatan rasa percaya diri.'),
('L-099', 'PRB-01', 'IX', 'Layanan Dasar', 'Bimbingan Kelompok', 'Risiko Perilaku Seksual di Usia Remaja', 'Menguatkan karakter peserta didik agar memiliki filter moral dalam pergaulan lawan jenis guna menghindari risiko perilaku menyimpang.', 'Diskusi Kelompok Terarah (FGD) interaktif mengenai dilema moral dan risiko kesehatan serta sosial.', 'Studi kasus nyata tentang dampak perilaku seks bebas.', 'Rubrik penilaian sikap (komitmen moral peserta didik).'),
('L-100', 'PRB-01', 'IX', 'Dukungan Sistem', 'Kolaborasi', 'Seminar Kesehatan Reproduksi', 'Menyelaraskan informasi medis yang akurat kepada peserta didik melalui narasumber ahli (dokter).', 'Seminar ahli (dokter) dengan sesi tanya jawab interaktif.', 'Presentasi medis dan alat peraga kesehatan.', 'Angket umpan balik peserta didik mengenai materi kesehatan.'),
('L-101', 'PRB-02', 'IX', 'Layanan Dasar', 'Bimbingan Klasikal', 'Kesiapan Mental Lulus', 'Menyiapkan mental peserta didik dalam menghadapi tantangan transisi dari SMP ke jenjang pendidikan selanjutnya.', 'Diskusi reflektif mengenai kesiapan mental menghadapi perubahan lingkungan.', 'Video dokumenter tentang kisah transisi jenjang pendidikan.', 'Skala kesiapan mental peserta didik menghadapi perubahan.'),
('L-102', 'PRB-02', 'IX', 'Layanan Responsif', 'Konseling Individual', 'Mengatasi Kecemasan Menghadapi Ujian Akhir', 'Memberikan strategi manajemen kecemasan agar peserta didik dapat menghadapi ujian sekolah dengan tenang dan fokus.', 'Kesadaran Penuh (Mindfulness) dan teknik relaksasi progresif untuk mengurangi kecemasan.', 'Audio relaksasi terpandu (guided meditation).', 'Pengukuran tingkat kecemasan sebelum dan sesudah intervensi.'),
('L-103', 'PRB-02', 'IX', 'Layanan Responsif', 'Konseling Kelompok', 'Resolusi Konflik Perpisahan', 'Membantu peserta didik memproses emosi perpisahan dengan teman sebaya agar tetap terjaga hubungan baik pasca-SMP.', 'Terapi Kelompok (Group Therapy) untuk berbagi perasaan perpisahan dan dukungan sosial.', 'Kartu apresiasi (ucapan terima kasih) antar anggota kelompok.', 'Refleksi tertulis tentang perkembangan emosi peserta didik.'),
('L-104', 'PRB-02', 'IX', 'Layanan Dasar', 'Bimbingan Lintas Kelas', 'Budaya Sekolah Suportif', 'Memupuk iklim kekeluargaan di kelas 9 sebagai kenangan terakhir dan dukungan semangat belajar.', 'Proyek kelas bersama (misalnya buku kenangan/proyek bakti kelas).', 'Media pameran foto kenangan atau karya kelas.', 'Observasi peningkatan kebersamaan dan kekompakan peserta didik.'),
('L-105', 'PRB-03', 'IX', 'Layanan Dasar', 'Bimbingan Klasikal', 'Etika dan Kedewasaan dalam Bersikap', 'Menanamkan nilai kedewasaan dalam bersikap agar peserta didik mampu bertanggung jawab atas tindakan di sekolah maupun luar sekolah.', 'Analisis kritis nilai-nilai kehidupan melalui diskusi klasikal.', 'Video pendek tentang tanggung jawab orang dewasa di masyarakat.', 'Observasi kedisiplinan dan tanggung jawab peserta didik di sekolah.'),
('L-106', 'PRB-03', 'IX', 'Layanan Responsif', 'Konseling Individual', 'Kasus Pelanggaran Norma', 'Memberikan arahan bagi peserta didik yang melanggar norma sekolah agar segera melakukan perubahan perilaku sebelum lulus.', 'Terapi Realitas (Reality Therapy) untuk menumbuhkan kesadaran diri atas konsekuensi perilaku.', 'Kontrak perilaku dan lembar evaluasi diri.', 'Laporan perkembangan perilaku dari wali kelas.'),
('L-107', 'PRB-03', 'IX', 'Layanan Dasar', 'Bimbingan Kelompok', 'Etika Pergaulan dengan Orang Dewasa', 'Membahas norma pergaulan yang lebih matang dalam berinteraksi dengan orang dewasa/masyarakat umum.', 'Diskusi simulasi situasi sosial di lingkungan masyarakat.', 'Skenario kasus interaksi sosial di masyarakat.', 'Penilaian rubrik etika saat simulasi sosial.'),
('L-108', 'PRB-03', 'IX', 'Dukungan Sistem', 'Kolaborasi', 'Integrasi Nilai Spiritual', 'Memperkokoh benteng moral peserta didik dengan nilai-nilai agama sebagai bekal menghadapi dunia luar setelah lulus.', 'Dialog interaktif dengan tokoh agama tentang pentingnya nilai spiritual.', 'Catatan anekdotal tentang perkembangan perilaku peserta didik.', 'Penilaian nilai sikap spiritual dalam buku rapor.'),
('L-109', 'SOS-01', 'IX', 'Layanan Dasar', 'Bimbingan Klasikal', 'Etika dunia Digital (Digital Citizenship)', 'Membekali peserta didik dengan pemahaman etika digital yang bertanggung jawab sebagai persiapan masuk ke lingkungan sosial yang lebih luas.', 'Simulasi analisis konsekuensi jejak digital di masa depan.', 'Infografis tentang jejak digital dan etika berinternet.', 'Evaluasi perubahan perilaku interaksi di media sosial.'),
('L-110', 'SOS-01', 'IX', 'Layanan Responsif', 'Konseling Kelompok', 'Rekonsiliasi Akhir', 'Menyelesaikan sisa-sisa konflik atau perselisihan yang mungkin masih ada antar-peserta didik sebelum perpisahan sekolah.', 'Keadilan Restoratif (Restorative Justice) melalui mediasi kelompok untuk perdamaian.', 'benda giliran bicara (talking piece) untuk memfasilitasi komunikasi yang jujur dan adil.', 'Laporan diri (self-report) perkembangan kedamaian antarpeserta didik.'),
('L-111', 'SOS-01', 'IX', 'Layanan Responsif', 'Konseling Individual', 'Keterampilan Sosial', 'Meningkatkan kepercayaan diri peserta didik yang merasa kurang mampu bersosialisasi agar lebih siap menghadapi lingkungan baru.', 'Pelatihan keterampilan sosial (social skills training) melalui bermain peran.', 'Skala kepercayaan diri dalam interaksi sosial.', 'Observasi keaktifan dalam kegiatan kelas.'),
('L-112', 'SOS-01', 'IX', 'Layanan Dasar', 'Bimbingan Kelompok', 'Kepemimpinan Remaja', 'Mengembangkan jiwa kepemimpinan peserta didik dalam mengorganisir kegiatan angkatan kelas 9.', 'Proyek simulasi memimpin kelompok untuk tujuan sosial.', 'Rubrik penilaian kepemimpinan (tegas, bijak, adil).', 'Evaluasi proyek kelompok yang dikelola peserta didik.'),
('L-113', 'SOS-02', 'IX', 'Dukungan Sistem', 'Konsultasi', 'Transisi Studi Lanjut', 'Membantu orang tua dalam memahami pola asuh remaja akhir yang mandiri saat memilih studi lanjut.', 'Konsultasi terarah mengenai pemahaman minat dan bakat anak.', 'Dokumen data bakat/minat anak dan opsi jalur pendidikan.', 'Angket umpan balik dukungan orang tua.'),
('L-114', 'SOS-02', 'IX', 'Layanan Responsif', 'Konseling Individual', 'Konflik Harapan Keluarga', 'Memberikan mediasi bagi peserta didik yang mengalami tekanan karena perbedaan pilihan pendidikan antara diri sendiri dan keluarga.', 'konseling berfokus solusi (solution-focused counseling) untuk menemukan titik temu harapan.', 'Lembar kerja perencanaan masa depan (karier impian).', 'Kesepakatan rencana masa depan yang disetujui peserta didik-keluarga.'),
('L-115', 'SOS-02', 'IX', 'Layanan Dasar', 'Bimbingan Klasikal', 'Bakti kepada Keluarga', 'Mengingatkan peserta didik akan pentingnya menjaga keharmonisan keluarga sebagai dukungan utama meraih kesuksesan.', 'Diskusi reflektif mengenai peran keluarga dalam kesuksesan diri.', 'Video animasi kisah sukses yang didukung keluarga.', 'Jurnal refleksi bakti peserta didik kepada orang tua.'),
('L-116', 'SOS-02', 'IX', 'Layanan Responsif', 'Kunjungan Rumah (Home Visit)', 'Pendampingan Akhir', 'Memastikan tidak ada hambatan peserta didik untuk mengikuti ujian akhir dan kelulusan.', 'Wawancara mendalam di rumah untuk solusi hambatan belajar.', 'Instrumen visit sebagai dokumen pendukung.', 'Laporan perkembangan kehadiran peserta didik menuju ujian.'),
('L-117', 'SOS-03', 'IX', 'Layanan Dasar', 'Bimbingan Klasikal', 'Etika Media Sosial Lanjut', 'Menanamkan kedewasaan dalam beretika di media sosial agar citra diri tetap positif di masa depan.', 'Diskusi kasus pelanggaran UU ITE di kalangan remaja.', 'Contoh kasus berita yang viral dan dampaknya bagi karier.', 'Observasi konten media sosial peserta didik (jika diizinkan).'),
('L-118', 'SOS-03', 'IX', 'Layanan Responsif', 'Konseling Individual', 'Detoksifikasi Media Sosial', 'Membantu peserta didik membatasi ketergantungan media sosial yang mengganggu fokus persiapan ujian.', 'pemantauan perilaku (behavioral monitoring) untuk disiplin diri di dunia digital.', 'Aplikasi pemantau durasi penggunaan gawai.', 'Penurunan durasi penggunaan gawai yang tercatat.'),
('L-119', 'SOS-03', 'IX', 'Layanan Dasar', 'Bimbingan Kelompok', 'Keamanan Data Pribadi', 'Meningkatkan kewaspadaan peserta didik dalam menjaga data pribadi dari kejahatan dunia maya.', 'Simulasi identifikasi upaya phishing (pencurian data)/pencurian data.', 'Panduan teknis pengaturan keamanan akun media sosial.', 'Tes kewaspadaan melalui simulasi keamanan.'),
('L-120', 'SOS-03', 'IX', 'Dukungan Sistem', 'Kolaborasi', 'Pendampingan Digital', 'Membekali orang tua dengan teknik pemantauan digital yang mendukung kemandirian anak.', 'Lokakarya edukasi orang tua mengenai literasi digital tingkat lanjut.', 'Panduan praktis pengaturan fitur keamanan perangkat.', 'Umpan balik orang tua setelah menerapkan pemantauan bijak.'),
('L-121', 'BLJ-01', 'IX', 'Layanan Responsif', 'Konseling Individual', 'Strategi Perbaikan Nilai', 'Memberikan rencana tindak lanjut bagi peserta didik untuk memperbaiki nilai guna syarat masuk sekolah lanjutan.', 'Teknik konseling direktif untuk merancang strategi belajar intensif.', 'Jadwal belajar intensif dan target nilai per mata pelajaran.', 'Peningkatan nilai rapor pada mata pelajaran target.'),
('L-122', 'BLJ-01', 'IX', 'Layanan Dasar', 'Bimbingan Kelompok', 'Manajemen Waktu Menghadapi Ujian', 'Melatih peserta didik membuat jadwal belajar yang efektif di masa persiapan ujian sekolah.', 'Diskusi Kelompok Terarah (FGD) tentang skala prioritas belajar menghadapi ujian.', 'Tabel rencana belajar mingguan (study schedule).', 'Tugas-tugas latihan soal selesai tepat waktu.'),
('L-123', 'BLJ-01', 'IX', 'Dukungan Sistem', 'Kolaborasi', 'Tutor Sebaya Intensif', 'Membentuk kelompok tutor sebaya yang berfokus pada pembahasan kisi-kisi ujian.', 'Koordinasi kelompok belajar intensif antar-peserta didik.', 'Modul latihan soal ujian nasional/sekolah.', 'Grafik progres kenaikan nilai hasil simulasi ujian.'),
('L-124', 'BLJ-01', 'IX', 'Layanan Dasar', 'Bimbingan Klasikal', 'Strategi Ujian Sekolah', 'Memberikan panduan cara mengerjakan soal ujian dengan strategi yang akurat dan efisien.', 'Bedah kisi-kisi ujian dan teknik mengerjakan soal sulit.', 'Paket latihan soal standar ujian.', 'Hasil try out atau latihan soal ujian sekolah.'),
('L-125', 'BLJ-02', 'IX', 'Layanan Dasar', 'Bimbingan Klasikal', 'Motivasi Sukses Kelulusan', 'Membangun gairah dan target kesuksesan pasca-SMP melalui penetapan tujuan yang jelas.', 'Bedah visi sukses dengan metode penetapan tujuan (goal setting) SMART.', 'Video profil inspiratif kesuksesan karier/studi.', 'Skala target kesuksesan peserta didik pasca-lulus.'),
('L-126', 'BLJ-02', 'IX', 'Layanan Responsif', 'Konseling Kelompok', 'Solusi Jenuh Belajar', 'Membantu kelompok peserta didik mengatasi kejenuhan belajar di masa persiapan ujian.', 'Terapi Seni (Art Therapy) atau relaksasi untuk penyegaran mental.', 'Alat ekspresi kreatif atau media relaksasi.', 'Rubrik evaluasi emosi (menurunnya tingkat stres).'),
('L-127', 'BLJ-02', 'IX', 'Layanan Responsif', 'Konseling Individual', 'Konsultasi Karier Akhir', 'Membantu peserta didik memantapkan pilihan sekolah lanjutan berdasarkan minat dan bakat yang terpetakan.', 'Wawancara mendalam untuk pengambilan keputusan akhir sekolah lanjutan.', 'Hasil asesmen minat/bakat untuk bahan pertimbangan.', 'Keputusan mantap peserta didik mengenai sekolah impian.'),
('L-128', 'BLJ-02', 'IX', 'Layanan Peminatan', 'Bimbingan Lintas Kelas', 'Seminar Masa Depan', 'Memberikan gambaran masa depan yang lebih luas melalui sharing alumni.', 'Diskusi interaktif dengan alumni yang sudah sukses di SMA/SMK/Kerja.', 'Profil karier dan testimoni kesuksesan alumni.', 'Kuesioner wawasan masa depan peserta didik.'),
('L-129', 'BLJ-03', 'IX', 'Layanan Dasar', 'Bimbingan Klasikal', 'Kecepatan dan Ketepatan Memahami Soal', 'Melatih ketepatan dalam memahami soal ujian yang panjang (Literasi tingkat lanjut).', 'Praktik membaca cepat dan analisis soal literasi tingkat tinggi.', 'Materi bacaan literasi kompleks untuk simulasi soal.', 'Tes kecepatan pemahaman dan ketepatan jawab soal.'),
('L-130', 'BLJ-03', 'IX', 'Layanan Dasar', 'Bimbingan Kelompok', 'Teknik Catatan Efektif', 'Melatih peserta didik membuat rangkuman ringkas untuk mempercepat hafalan materi ujian.', 'Workshop pembuatan catatan ringkas (lembar ringkasan (summary sheet)).', 'Buku teks dan lembar latihan rangkuman.', 'Kualitas ringkasan peserta didik untuk bahan belajar ujian.'),
('L-131', 'BLJ-03', 'IX', 'Layanan Dasar', 'Bimbingan Lintas Kelas', 'Analisis Soal HOTS (High Order Thinking Skills)', 'Mempertajam kemampuan analisis peserta didik dalam menjawab soal ujian tipe HOTS (High Order Thinking Skills).', 'Diskusi kritis mengenai masalah yang membutuhkan penalaran kompleks.', 'Contoh soal HOTS untuk latihan penalaran.', 'Nilai jawaban peserta didik dalam latihan soal HOTS.'),
('L-132', 'BLJ-03', 'IX', 'Dukungan Sistem', 'Kolaborasi', 'Ruang Belajar Ujian', 'Mengubah perpustakaan menjadi pusat belajar intensif untuk peserta didik kelas 9.', 'Proyek penataan perpustakaan sebagai area diskusi produktif.', 'Fasilitas perpustakaan dan buku-buku latihan ujian.', 'Tingkat pemanfaatan perpustakaan untuk belajar.'),
('L-133', 'KAR-01', 'IX', 'Layanan Peminatan', 'Bimbingan Klasikal', 'Pemantapan Minat Bakat', 'Memantapkan pilihan karier/sekolah berdasarkan data hasil pemetaan diri yang telah dilakukan selama di SMP.', 'Diskusi pemantapan melalui analisis profil diri peserta didik.', 'Dokumen profil bakat/minat (RIASEC).', 'Pilihan sekolah lanjutan yang mantap dan terencana.'),
('L-134', 'KAR-01', 'IX', 'Layanan Dasar', 'Bimbingan Kelompok', 'Rencana Karier', 'Mendiskusikan jalur karier setelah SMP secara lebih spesifik dan realistis.', 'Penyusunan peta karier jangka menengah (pasca-SMP).', 'Lembar kerja perencanaan karier masa depan.', 'Peta karier yang disusun peserta didik secara mandiri.'),
('L-135', 'KAR-01', 'IX', 'Layanan Responsif', 'Konseling Individual', 'Konflik Pilihan Karier', 'Mediasi bagi peserta didik yang ragu dalam memilih sekolah lanjutan agar pilihan mereka tepat dan sesuai potensi.', 'Konseling terstruktur untuk menyelesaikan kebimbangan pilihan.', 'Analisis komparatif pilihan sekolah/jurusan.', 'Keputusan final yang mantap dan objektif.'),
('L-136', 'KAR-01', 'IX', 'Layanan Peminatan', 'Aplikasi Instrumentasi', 'Finalisasi Profil Karier', 'Memberikan gambaran final profil bakat peserta didik sebagai acuan utama pemilihan sekolah lanjutan.', 'Interpretasi akhir hasil tes bakat/minat oleh konselor.', 'Dokumen hasil profil bakat/minat peserta didik.', 'Rencana strategis studi lanjut berdasarkan data.'),
('L-137', 'KAR-02', 'IX', 'Layanan Peminatan', 'Bimbingan Lintas Kelas', 'Sekolah Impian', 'Memperkenalkan berbagai sekolah lanjutan (SMA/SMK/MA) secara mendetail.', 'Sosialisasi sekolah-sekolah lanjutan oleh pihak terkait/BK.', 'Brosur, video profil, dan informasi jalur pendaftaran sekolah.', 'Kuesioner preferensi sekolah lanjutan peserta didik.'),
('L-138', 'KAR-02', 'IX', 'Layanan Responsif', 'Konseling Individual', 'Dilema Pilihan Sekolah', 'Memberikan ruang bagi peserta didik untuk memfinalisasi pilihan sekolah agar sesuai dengan rencana masa depan.', 'Pembinaan (coaching) untuk menyeimbangkan keinginan peserta didik dan kondisi objektif.', 'Lembar perencanaan studi lanjut.', 'Finalisasi pendaftaran sekolah lanjutan.'),
('L-139', 'KAR-02', 'IX', 'Layanan Dasar', 'Bimbingan Klasikal', 'Persiapan Masuk SMA/SMK', 'Mempersiapkan administrasi dan syarat-syarat pendaftaran sekolah lanjutan.', 'Workshop teknis pengisian formulir dan syarat sekolah lanjutan.', 'Panduan pendaftaran sekolah (juknis PPDB).', 'Kelengkapan dokumen pendaftaran peserta didik.'),
('L-140', 'KAR-02', 'IX', 'Dukungan Sistem', 'Konsultasi', 'Finalisasi Studi', 'Membantu orang tua membuat keputusan akhir terkait sekolah lanjutan anak.', 'Mediasi diskusi orang tua dan peserta didik terkait masa depan pendidikan.', 'Data nilai dan profil bakat peserta didik sebagai dasar.', 'Kesepakatan final sekolah tujuan anak.'),
('L-141', 'KAR-03', 'IX', 'Layanan Responsif', 'Konseling Individual', 'Pengambilan Keputusan', 'Melatih ketegasan peserta didik dalam mengambil keputusan penting terkait masa depannya sendiri.', 'Pembinaan (coaching) untuk teknik pengambilan keputusan (decision making).', 'Pohon keputusan sebagai alat bantu akhir.', 'Rencana aksi (action plan) pendaftaran sekolah/karier.'),
('L-142', 'KAR-03', 'IX', 'Layanan Dasar', 'Bimbingan Kelompok', 'Kemandirian Karier', 'Menguatkan karakter mandiri peserta didik dalam mencari informasi studi lanjut tanpa bergantung terus pada orang tua.', 'Simulasi pencarian informasi sekolah secara mandiri.', 'Lembar riset mandiri tentang sekolah lanjutan.', 'Kualitas informasi yang dikumpulkan peserta didik.'),
('L-143', 'KAR-03', 'IX', 'Layanan Dasar', 'Bimbingan Klasikal', 'Literasi Finansial Lanjut', 'Mengajarkan pengelolaan keuangan untuk persiapan biaya pendidikan selanjutnya.', 'Simulasi perencanaan dana pendidikan tingkat lanjutan.', 'Lembar kerja perencanaan dana sekolah.', 'Rencana alokasi dana pendidikan peserta didik.'),
('L-144', 'KAR-03', 'IX', 'Layanan Responsif', 'Konseling Kelompok', 'Latihan Tanggung Jawab', 'Melatih tanggung jawab peserta didik kelas 9 dalam menyelesaikan tugas akhir sebelum kelulusan.', 'Evaluasi dan penguatan komitmen peserta didik.', 'Refleksi diri tentang tanggung jawab tugas akhir.', 'Ceklis penyelesaian tugas akhir peserta didik.')

on conflict (id_layanan) do update set
  id_bidang_tes    = excluded.id_bidang_tes,
  id_tingkat       = excluded.id_tingkat,
  kategori         = excluded.kategori,
  strategi_layanan = excluded.strategi_layanan,
  topik_materi     = excluded.topik_materi,
  tujuan_layanan   = excluded.tujuan_layanan,
  metode           = excluded.metode,
  media            = excluded.media,
  evaluasi         = excluded.evaluasi;

-- ######## PEMETAAN KELAS OTOMATIS (perbaikan) ########
create or replace function aum.tingkat_dari_kelas(k text)
returns text language sql immutable as $$
  select case substring(regexp_replace(upper(trim(k)), '^KELAS\s*', '') from '^(VIII|VII|IX|7|8|9)')
    when '7' then 'VII' when 'VII' then 'VII'
    when '8' then 'VIII' when 'VIII' then 'VIII'
    when '9' then 'IX' when 'IX' then 'IX' end
$$;

create or replace function aum.petakan_kelas()
returns trigger language plpgsql security definer set search_path = '' as $$
declare k text := coalesce(to_jsonb(new)->>'nama_kelas', to_jsonb(new)->>'kelas');
begin
  if aum.tingkat_dari_kelas(k) is not null then
    insert into aum.pemetaan_kelas_tingkat (kelas, id_tingkat)
    values (k, aum.tingkat_dari_kelas(k)) on conflict (kelas) do nothing;
  end if;
  return new;
end $$;

drop trigger if exists trg_petakan_kelas on biodata_siswa.list_kelas;
create trigger trg_petakan_kelas after insert or update on biodata_siswa.list_kelas
  for each row execute function aum.petakan_kelas();
drop trigger if exists trg_petakan_kelas on biodata_siswa.siswa;
create trigger trg_petakan_kelas after insert or update of kelas on biodata_siswa.siswa
  for each row execute function aum.petakan_kelas();

insert into aum.pemetaan_kelas_tingkat (kelas, id_tingkat)
select kelas, aum.tingkat_dari_kelas(kelas) from (
  select nama_kelas as kelas from biodata_siswa.list_kelas
  union select kelas from biodata_siswa.siswa where kelas is not null
) x where aum.tingkat_dari_kelas(kelas) is not null
on conflict (kelas) do update set id_tingkat = excluded.id_tingkat;

notify pgrst, 'reload schema';