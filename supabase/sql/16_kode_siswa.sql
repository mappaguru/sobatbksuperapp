-- Kode login siswa. Jalankan sekali di SQL Editor (aman diulang).
create table if not exists biodata_siswa.kode_siswa (
  nisn text primary key references biodata_siswa.siswa(nisn) on update cascade on delete cascade,
  kode text not null
);
alter table biodata_siswa.kode_siswa enable row level security;
revoke all on biodata_siswa.kode_siswa from anon, authenticated;
grant all on biodata_siswa.kode_siswa to service_role;

-- Password TIDAK lagi kembali ke NISN bila siswa sudah punya kode
create or replace function biodata_siswa.sync_siswa_credentials()
returns trigger language plpgsql as $$
begin
  new.username := new.nisn;
  if tg_op = 'INSERT' then
    new.password := new.nisn;
  elsif new.nisn is distinct from old.nisn
    and not exists (select 1 from biodata_siswa.kode_siswa k where k.nisn = old.nisn) then
    new.password := new.nisn;
  end if;
  new.updated_at := now();
  return new;
end $$;

-- Atur satu kode (password di-hash otomatis oleh trigger zz_hash_password)
create or replace function biodata_siswa.atur_kode_siswa(p_nisn text, p_kode text)
returns void language plpgsql security definer set search_path = '' as $$
declare k text := upper(btrim(p_kode));
begin
  if length(k) < 6 then raise exception 'Kode minimal 6 karakter'; end if;
  update biodata_siswa.siswa set password = k where nisn = p_nisn;
  if not found then raise exception 'Siswa tidak ditemukan'; end if;
  insert into biodata_siswa.kode_siswa values (p_nisn, k)
    on conflict (nisn) do update set kode = excluded.kode;
  delete from biodata_siswa.login_gagal where username = p_nisn;
end $$;

-- Kode acak 6 karakter untuk satu kelas; p_semua = true mengganti yang sudah ada
create or replace function biodata_siswa.acak_kode_kelas(p_kelas text, p_semua boolean default false)
returns int language plpgsql security definer set search_path = '' as $$
declare r record; k text; n int := 0; b bytea;
  h constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  for r in select s.nisn from biodata_siswa.siswa s
    where s.kelas = p_kelas and s.status_sekolah = 'Aktif'
      and (p_semua or not exists (select 1 from biodata_siswa.kode_siswa x where x.nisn = s.nisn))
  loop
    b := extensions.gen_random_bytes(6); k := '';
    for i in 0..5 loop k := k || substr(h, get_byte(b, i) % 32 + 1, 1); end loop;
    perform biodata_siswa.atur_kode_siswa(r.nisn, k);
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function biodata_siswa.atur_kode_siswa(text,text), biodata_siswa.acak_kode_kelas(text,boolean) from public, anon, authenticated;
grant execute on function biodata_siswa.atur_kode_siswa(text,text), biodata_siswa.acak_kode_kelas(text,boolean) to service_role;
notify pgrst, 'reload schema';
