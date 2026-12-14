-- LANGKAH 18: chat konsultasi per baris + beranda Guru BK. Aman dijalankan ulang.
create table if not exists sobat_bk.konsultasi_pesan (
  id bigint generated always as identity primary key,
  id_konsultasi text not null references sobat_bk.konsultasi on delete cascade,
  dari text not null, nama text, pesan text not null,
  waktu timestamptz not null default now());
create index if not exists ix_pesan_k on sobat_bk.konsultasi_pesan (id_konsultasi, id);
create table if not exists sobat_bk.guru_dilihat (username text primary key, waktu timestamptz not null);
alter table sobat_bk.laporan add column if not exists created_at timestamptz default now();
alter table sobat_bk.booking add column if not exists created_at timestamptz default now();
alter table sobat_bk.izin    add column if not exists created_at timestamptz default now();
alter table sobat_bk.saran   add column if not exists created_at timestamptz default now();
alter table sobat_bk.konsultasi_pesan enable row level security;
alter table sobat_bk.guru_dilihat enable row level security;
revoke all on sobat_bk.konsultasi_pesan, sobat_bk.guru_dilihat from anon, authenticated;
grant all on sobat_bk.konsultasi_pesan, sobat_bk.guru_dilihat to service_role;
-- Salin chat lama (kolom data_json lama dibiarkan sebagai cadangan)
insert into sobat_bk.konsultasi_pesan (id_konsultasi, dari, nama, pesan, waktu)
select k.id_konsultasi, coalesce(c.m->>'dari','siswa'), c.m->>'nama', coalesce(c.m->>'pesan',''),
       coalesce((c.m->>'waktu')::timestamptz, now())
from sobat_bk.konsultasi k
cross join lateral jsonb_array_elements(
  case when k.data_json like '{%' then coalesce(k.data_json::jsonb->'riwayat_chat','[]') else '[]' end
) with ordinality c(m, n)
where not exists (select 1 from sobat_bk.konsultasi_pesan p where p.id_konsultasi = k.id_konsultasi)
order by k.id_konsultasi, c.n;
notify pgrst, 'reload schema';
