-- 19: tambah pilihan "NI PPPK" dan samakan jabatan kepala. Jalankan sekali di SQL Editor.
alter table biodata_siswa.guru drop constraint if exists guru_status_id_check;
alter table biodata_siswa.guru add constraint guru_status_id_check
  check (status_id in ('NIP', 'NI PPPK', 'NIY', 'NUPTK'));

alter table biodata_siswa.data_guru drop constraint if exists data_guru_status_id_check;
alter table biodata_siswa.data_guru add constraint data_guru_status_id_check
  check (status_id in ('NIP', 'NI PPPK', 'NIY', 'NUPTK'));

-- Sekolah berjenis Madrasah yang jabatannya masih bawaan lama ikut disesuaikan.
update biodata_siswa.config set value = 'Kepala Madrasah'
where key = 'KEPSEK_JABATAN'
  and coalesce(trim(value), '') in ('', 'Kepala Sekolah')
  and exists (select 1 from biodata_siswa.config
              where key = 'JENIS_KEPALA' and value = 'Kepala Madrasah');
