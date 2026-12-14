-- 20: SIAP BK menerima status nomor & jabatan kepala. Jalankan sekali di SQL Editor.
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
  now()                                             as updated_at,
  max(value) filter (where key = 'HEADER_3')       as "Header_3",
  max(value) filter (where key = 'ALAMAT_2')       as "Alamat_2",
  max(value) filter (where key = 'KEPSEK_STATUS_ID') as "Status_ID_Kepsek",
  max(value) filter (where key = 'KEPSEK_JABATAN')   as "Jabatan_Kepsek",
  max(value) filter (where key = 'JENIS_KEPALA')     as "Jenis_Kepala"
from biodata_siswa.config;

notify pgrst, 'reload schema';
