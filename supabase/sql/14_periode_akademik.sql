-- PERIODE AKADEMIK: Ruang Data = sumber tunggal tahun ajaran & semester.
-- Jalankan di SQL Editor setelah 01-13. Aman dijalankan ulang.

-- 1) Selamatkan tahun yang sudah ada di SIPEDAS & SIAP BK ke tabel induk
insert into biodata_siswa.tahun_ajaran (id_tahun, nama_tahun, status)
select t, t, 'Nonaktif' from (
  select trim(tahun_ajaran) as t from sipedas.tahun_ajar
  union select trim("Daftar_Tahun_Ajaran") from siap_bk."25_Ref_Tahun_Ajaran"
  union select trim(value) from biodata_siswa.config where key = 'TAHUN_PELAJARAN'
) x where t ~ '^\d{4}/\d{4}$'
on conflict (id_tahun) do nothing;

-- 2) Sebarkan isi Ruang Data ke tabel aplikasi lain
create or replace function biodata_siswa.sinkron_periode()
returns void language plpgsql security definer set search_path = '' as $$
declare
  th  text;
  smt text;
begin
  select trim(value) into th  from biodata_siswa.config where key = 'TAHUN_PELAJARAN';
  select trim(value) into smt from biodata_siswa.config where key = 'SEMESTER';

  if th ~ '^\d{4}/\d{4}$' then
    insert into biodata_siswa.tahun_ajaran (id_tahun, nama_tahun, status)
    values (th, th, 'Nonaktif') on conflict (id_tahun) do nothing;
    update biodata_siswa.tahun_ajaran set status = 'Nonaktif' where status = 'Aktif' and id_tahun <> th;
    update biodata_siswa.tahun_ajaran set status = 'Aktif' where id_tahun = th;
  end if;

  -- SIPEDAS: tiap tahun punya Ganjil & Genap (id lama tidak berubah)
  insert into sipedas.tahun_ajar (tahun_ajaran, semester)
  select m.id_tahun, s.smt
  from biodata_siswa.tahun_ajaran m cross join (values ('Ganjil'), ('Genap')) s(smt)
  where not exists (select 1 from sipedas.tahun_ajar t
                    where trim(t.tahun_ajaran) = m.id_tahun and t.semester = s.smt);
  update sipedas.tahun_ajar
     set status_aktif = coalesce(trim(tahun_ajaran) = th and semester = smt, false)
   where true;

  -- SIAP BK: daftar tahun ajaran
  insert into siap_bk."25_Ref_Tahun_Ajaran" ("Daftar_Tahun_Ajaran")
  select m.id_tahun from biodata_siswa.tahun_ajaran m
  where not exists (select 1 from siap_bk."25_Ref_Tahun_Ajaran" r
                    where trim(r."Daftar_Tahun_Ajaran") = m.id_tahun);
end $$;

-- 3) Otomatis jalan setiap Pengaturan berubah
create or replace function biodata_siswa.trg_sinkron_periode()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.key in ('TAHUN_PELAJARAN', 'SEMESTER') then
    perform biodata_siswa.sinkron_periode();
  end if;
  return new;
end $$;

drop trigger if exists trg_config_periode on biodata_siswa.config;
create trigger trg_config_periode after insert or update on biodata_siswa.config
for each row execute function biodata_siswa.trg_sinkron_periode();

-- 4) Hapus tahun yang salah ketik (ditolak bila aktif / sudah dipakai absen)
create or replace function biodata_siswa.hapus_tahun_ajaran(p_tahun text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from biodata_siswa.config where key = 'TAHUN_PELAJARAN' and trim(value) = p_tahun) then
    raise exception 'Tahun ajaran yang sedang aktif tidak bisa dihapus';
  end if;
  if exists (select 1 from sipedas.absen a join sipedas.tahun_ajar t on t.id = a.id_tahun_ajar
             where trim(t.tahun_ajaran) = p_tahun) then
    raise exception 'Tahun ajaran sudah dipakai data absen';
  end if;
  delete from sipedas.tahun_ajar where trim(tahun_ajaran) = p_tahun;
  delete from siap_bk."25_Ref_Tahun_Ajaran" where trim("Daftar_Tahun_Ajaran") = p_tahun;
  delete from biodata_siswa.tahun_ajaran where id_tahun = p_tahun;
end $$;

revoke all on function biodata_siswa.sinkron_periode() from public, anon, authenticated;
grant execute on function biodata_siswa.sinkron_periode() to service_role;
revoke all on function biodata_siswa.hapus_tahun_ajaran(text) from public, anon, authenticated;
grant execute on function biodata_siswa.hapus_tahun_ajaran(text) to service_role;

select biodata_siswa.sinkron_periode();
notify pgrst, 'reload schema';
