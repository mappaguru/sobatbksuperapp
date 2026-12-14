// supabase/functions/sobat-bk-api/index.ts
//
// Pengganti Google Apps Script untuk portal SOBAT-BK. Kontrak SENGAJA sama dengan skrip lama:
//   POST (body JSON)  { action, sheet, data, idField, idValue, ... }
//   balasan           { status: "success" | "error", message, data, user }
//
// Siapa boleh apa:
//   - Guru   : akun Ruang Data (login lewat SSO Super App atau username+password). Sesi = token.
//   - Siswa  : akun Ruang Data (NISN + sandi). Tidak mendaftar.
//   - Orang tua: satu-satunya yang mendaftar (NISN anak + nomor HP, PIN opsional).
//   - Pengunjung: hanya boleh membaca konten publik, mengirim testimoni & pertanyaan (QnA).
// Konsultasi hanya dapat dibaca pemiliknya (orang tua/siswa) dan guru yang dituju.
// Gambar & berkas TIDAK disimpan di Supabase: diteruskan ke Apps Script khusus unggah (Google Drive).
//
// Env (Supabase -> Edge Functions -> Secrets):
//   UPLOAD_SCRIPT_URL  alamat web app Apps Script unggah (lihat supabase/apps-script/unggah-drive.gs)
//   UPLOAD_SECRET      kunci rahasia yang sama dengan di Apps Script
//
// Deploy:  supabase functions deploy sobat-bk-api --no-verify-jwt

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const KEY_SB = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const opsi = { auth: { persistSession: false } };
const db = createClient(URL_SB, KEY_SB, { ...opsi, db: { schema: "sobat_bk" } });
const dbInduk = createClient(URL_SB, KEY_SB, { ...opsi, db: { schema: "biodata_siswa" } });

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-sesi, x-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function balas(obj: Record<string, unknown>) {
  return new Response(JSON.stringify(obj), { status: 200, headers: { ...CORS, "Content-Type": "application/json" } });
}
const ok = (extra: Record<string, unknown> = {}) => balas({ status: "success", ...extra });
const gagal = (message: string, code = "") => balas({ status: "error", success: false, message, ...(code ? { code } : {}) });
const SESI_HABIS = () => gagal("Sesi berakhir. Silakan masuk kembali.", "SESI_HABIS");
const DILARANG = () => gagal("Anda tidak memiliki akses untuk tindakan ini.", "DILARANG");

// ============================================================ PETA SHEET -> TABEL
type Sheet = { t: string; h: string[] };
const SHEETS: Record<string, Sheet> = {
  "Guru": { t: "profil_guru", h: ["username", "nama_lengkap", "nip_nuptk", "tempat_lahir", "tanggal_lahir", "jenis_kelamin", "agama", "alamat_lengkap", "no_wa", "email", "pendidikan_terakhir", "url_foto_profil", "status_akun"] },
  "Aplikasi": { t: "aplikasi", h: ["id_aplikasi", "nama_aplikasi", "deskripsi", "url_aplikasi", "url_ikon", "mode_buka", "status"] },
  "Portal": { t: "portal", h: ["id_portal", "nama_layanan", "deskripsi", "url_layanan", "url_ikon", "mode_buka", "status"] },
  "Media Ajar": { t: "media_ajar", h: ["id_media", "nama_rplbk", "deskripsi", "url_media", "url_cover", "diupload_oleh", "tanggal_upload", "status"] },
  "Video": { t: "video", h: ["id_video", "judul_video", "deskripsi", "url_youtube", "url_thumbnail", "ditambahkan_oleh", "status"] },
  "Berita": { t: "berita", h: ["id_berita", "judul_berita", "kategori_berita", "isi_berita", "url_gambar_cover", "penulis", "tanggal_publikasi", "status"] },
  "Karya": { t: "karya", h: ["id_karya", "judul_karya", "kategori_karya", "isi_deskripsi_karya", "url_gambar_karya", "pembuat_karya", "tanggal_upload", "status"] },
  "Foto Galeri": { t: "foto_galeri", h: ["id_galeri", "judul_foto", "keterangan_foto", "url_foto", "tanggal_upload", "status"] },
  "Testimoni": { t: "testimoni", h: ["id_testimoni", "nama_pengirim", "peran", "isi_testimoni", "tanggal_kirim", "status_tampil"] },
  "QnA": { t: "qna", h: ["id_qna", "nama_penanya", "pertanyaan", "jawaban", "tanggal_tanya", "tanggal_jawab", "status_tampil"] },
  "Pengguna": { t: "pengguna", h: ["id_pengguna", "username", "data_json", "status", "tanggal_daftar"] },
  "Laporan": { t: "laporan", h: ["id_laporan", "id_pengguna", "status", "tanggal_lapor", "data_json"] },
  "Konsultasi": { t: "konsultasi", h: ["id_konsultasi", "id_pengguna", "status", "tanggal_mulai", "tanggal_update", "data_json"] },
  "Booking": { t: "booking", h: ["id_booking", "id_pengguna", "status", "tanggal_booking", "data_json"] },
  "Saran": { t: "saran", h: ["id_saran", "id_pengguna", "status", "tanggal_kirim", "data_json"] },
  "Izin": { t: "izin", h: ["id_izin", "id_pengguna", "status", "tanggal_izin", "data_json"] },
  "Pengumuman": { t: "pengumuman", h: ["id_pengumuman", "judul_pengumuman", "deskripsi_pengumuman", "tanggal_mulai", "tanggal_berakhir", "url_link", "mode_buka", "status"] },
  "Pengaturan": { t: "pengaturan", h: ["id_pengaturan", "kunci_pengaturan", "nilai_pengaturan", "deskripsi_pengaturan"] },
};
const AWALAN_ID: Record<string, string> = { Aplikasi: "APL", Portal: "PTL", "Media Ajar": "MDA", Video: "VID", Berita: "BRT", Karya: "KRY", "Foto Galeri": "GLR", Testimoni: "TST", QnA: "QNA", Pengumuman: "PGM", Pengaturan: "PGT", Pengguna: "PGN" };
function idBaru(sheet: string) {
  const tgl = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const acak = crypto.randomUUID().replace(/-/g, "").slice(0, 5).toUpperCase();
  return `${AWALAN_ID[sheet] ?? "ID"}-${tgl}-${acak}`;
}
const LAYANAN = ["Laporan", "Konsultasi", "Booking", "Saran", "Izin"];          // milik pengguna
const PUBLIK_KIRIM = ["Testimoni", "QnA"];                                        // pengunjung boleh kirim
const GURU_PUBLIK = ["username", "nama_lengkap", "nip_nuptk", "jenis_kelamin", "pendidikan_terakhir", "url_foto_profil", "status_akun"];

// ============================================================ SESI
type Sesi = { tipe: "guru" | "siswa" | "ortu"; username: string; id_pengguna: string | null; role: string };
async function sesiDari(req: Request): Promise<Sesi | null> {
  const token = req.headers.get("x-sesi") ?? "";
  if (token.length < 16) return null;
  const { data, error } = await db.rpc("sesi_sobat", { p_token: token });
  if (error || !data?.[0]) return null;
  return data[0] as Sesi;
}

// ============================================================ UTIL
async function ambilSemua(tabel: string, kolom: string, saring?: (q: any) => any) {
  const out: any[] = [];
  for (let dari = 0; ; dari += 1000) {
    let q = db.from(tabel).select(kolom).range(dari, dari + 999);
    if (saring) q = saring(q);
    const { data, error } = await q;
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
function pilih(h: string[], obj: Record<string, unknown>) {
  const row: Record<string, unknown> = {};
  for (const k of h) if (obj && Object.prototype.hasOwnProperty.call(obj, k)) row[k] = obj[k] == null ? "" : String(obj[k]);
  return row;
}
function dj(s: unknown): any { try { return JSON.parse(String(s ?? "{}")) ?? {}; } catch { return {}; } }
const normHp = (p: unknown) => {
  const d = String(p ?? "").replace(/\D/g, "");
  if (!d) return "";
  return d.startsWith("62") ? d : d.startsWith("0") ? "62" + d.slice(1) : d.startsWith("8") ? "62" + d : d;
};
// Konsultasi hanya untuk guru yang dituju (id_guru = username guru)
const untukGuru = (row: any, s: Sesi) => dj(row.data_json).id_guru === s.username;

// ============================================================ KEAMANAN, CHAT, SINYAL
const PER_GURU = ["Konsultasi", "Booking", "Izin"];           // hanya guru yang dituju
const TAK_TEPERCAYA = [...LAYANAN, ...PUBLIK_KIRIM, "Pengguna"]; // berisi teks dari siswa/ortu/pengunjung
const GANTI: Record<string, string> = { "<": "‹", ">": "›", '"': "”", "'": "’", "&": "＆" };
function bersih(v: any, k = ""): any {
  if (k === "data_json") return JSON.stringify(bersih(dj(v)));
  if (Array.isArray(v)) return v.map((x) => bersih(x));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([a, x]) => [a, bersih(x, a)]));
  if (typeof v !== "string") return v;
  if (k.startsWith("url")) return /^https:\/\/[^\s<>"'&\\]*$/.test(v) ? v : "";
  return v.replace(/[<>"'&]/g, (c) => GANTI[c]);
}
async function kanal(nama: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(KEY_SB + nama));
  return "sb-" + [...new Uint8Array(h)].slice(0, 16).map((x) => x.toString(16).padStart(2, "0")).join("");
}
// sinyal KOSONG: isi data tetap diambil lewat fungsi ini
async function sinyal(...nama: string[]) {
  const kerja = (async () => {
    try {
      const messages = await Promise.all(nama.map(async (n) => ({ topic: await kanal(n), event: "ubah", payload: {} })));
      await fetch(`${URL_SB}/realtime/v1/api/broadcast`, { method: "POST",
        headers: { apikey: KEY_SB, Authorization: `Bearer ${KEY_SB}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messages }) });
    } catch { /* cadangan: pengecekan berkala */ }
  })();
  const er = (globalThis as any).EdgeRuntime;
  if (er?.waitUntil) er.waitUntil(kerja); else await kerja;
}
const sinyalBaris = (row: any) => sinyal("u:" + row.id_pengguna, "g:" + (dj(row.data_json).id_guru || "*"));

async function pasangChat(rows: any[]) {
  const map: Record<string, any[]> = {};
  for (let i = 0; i < rows.length; i += 100) {
    const ids = rows.slice(i, i + 100).map((r) => r.id_konsultasi);
    const pesan = await ambilSemua("konsultasi_pesan", "id,id_konsultasi,dari,nama,pesan,waktu", (q) => q.in("id_konsultasi", ids).order("id"));
    for (const p of pesan) (map[p.id_konsultasi] ??= []).push(p);
  }
  return rows.map((r) => ({ ...r, data_json: JSON.stringify({ ...dj(r.data_json), riwayat_chat: map[r.id_konsultasi] ?? [] }) }));
}
async function kirimPesan(b: any, s: Sesi | null) {
  if (!s) return SESI_HABIS();
  const row = await ambilBaris("Konsultasi", "id_konsultasi", b.id);
  if (!row) return gagal("Sesi konsultasi tidak ditemukan.");
  const tolak = await izinUbah("Konsultasi", row, s);
  if (tolak) return tolak;
  if (row.status !== "Aktif") return gagal("Sesi konsultasi sudah ditutup.");
  const guru = s.tipe === "guru", pesan = String(b.pesan ?? "").trim().slice(0, guru ? 2000 : 500);
  if (!pesan) return gagal("Pesan kosong.");
  if (!guru) {
    const { count } = await db.from("konsultasi_pesan").select("id", { count: "exact", head: true }).eq("id_konsultasi", b.id);
    if ((count ?? 0) >= 21) return gagal("Batas pesan sesi ini tercapai.");
  }
  const j = dj(row.data_json);
  const { error } = await db.from("konsultasi_pesan").insert({ id_konsultasi: b.id, dari: guru ? "guru" : "siswa",
    nama: guru ? j.nama_guru : j.nama_pengguna, pesan: bersih(pesan) });
  if (error) return gagal(error.message);
  await db.from("konsultasi").update({ tanggal_update: new Date().toISOString() }).eq("id_konsultasi", b.id);
  await sinyalBaris(row);
  return ok();
}
async function ringkasan(s: Sesi) {
  const milik = (r: any) => untukGuru(r, s);
  const ambil = async (sheet: string, status: string, kolom = "status") =>
    await ambilSemua(SHEETS[sheet].t, "*", (q) => q.eq(kolom, status));
  const konsul = (await pasangChat((await ambil("Konsultasi", "Aktif")).filter(milik)))
    .filter((r) => dj(r.data_json).riwayat_chat.at(-1)?.dari === "siswa");
  const { data: d } = await db.from("guru_dilihat").select("waktu").eq("username", s.username).maybeSingle();
  const sejak = d?.waktu ?? new Date(Date.now() - 7 * 864e5).toISOString();
  const grup: [string, string, any[]][] = [
    ["Konsultasi", "Konsultasi menunggu balasan", konsul],
    ["Laporan", "Laporan baru", await ambil("Laporan", "Masuk")],
    ["Booking", "Booking menunggu", (await ambil("Booking", "Menunggu")).filter(milik)],
    ["Izin", "Izin menunggu", (await ambil("Izin", "Masuk")).filter(milik)],
    ["Saran", "Saran baru", await ambil("Saran", "Masuk")],
    ["QnA", "Pertanyaan QnA", await ambil("QnA", "Pending", "status_tampil")],
    ["Testimoni", "Testimoni", await ambil("Testimoni", "Pending", "status_tampil")],
    ["Pengguna", "Ortu menunggu verifikasi", await ambil("Pengguna", "Nonaktif")],
    ["Pengguna", "Pendaftar baru", await ambilSemua("pengguna", "*", (q) => q.gt("created_at", sejak))],
  ];
  const aktivitas = grup.flatMap(([sheet, label, rows]) => rows.map((r) => {
    const j = dj(r.data_json);
    return { sheet, label, nama: bersih(String(j.nama_pengguna ?? j.nama ?? j.nama_pengirim ?? r.nama_penanya ?? r.nama_pengirim ?? "")),
      waktu: r.tanggal_update || r.created_at || r.tanggal_tanya || r.tanggal_kirim || "" };
  })).sort((a, b) => String(b.waktu).localeCompare(String(a.waktu))).slice(0, 8);
  return ok({ kartu: grup.map(([sheet, label, rows]) => ({ sheet, label, jumlah: rows.length })), aktivitas });
}

// ============================================================ READ
async function baca(sheet: string, s: Sesi | null, id = "") {
  const cfg = SHEETS[sheet];
  if (!cfg) return gagal(`Sheet '${sheet}' tidak ditemukan.`);
  let h = cfg.h;

  if (sheet === "Pengguna") {
    if (!s) return SESI_HABIS();
    const rows = await ambilSemua(cfg.t, h.join(","), s.tipe === "guru" ? undefined : (q) => q.eq("id_pengguna", s.id_pengguna));
    return ok({ data: bersih(rows) });
  }
  if (LAYANAN.includes(sheet)) {
    if (!s) return SESI_HABIS();
    let rows = await ambilSemua(cfg.t, h.join(","), s.tipe === "guru" ? undefined : (q) => q.eq("id_pengguna", s.id_pengguna));
    if (PER_GURU.includes(sheet) && s.tipe === "guru") rows = rows.filter((r) => untukGuru(r, s));
    if (sheet === "Konsultasi") rows = await pasangChat(id ? rows.filter((r) => r.id_konsultasi === id) : rows);
    return ok({ data: bersih(rows) });
  }
  if (sheet === "Guru") {
    if (s?.tipe === "guru") return ok({ data: await ambilSemua(cfg.t, h.join(",")) });
    const rows = await ambilSemua(cfg.t, GURU_PUBLIK.join(","), (q) => q.eq("status_akun", "Aktif"));
    return ok({ data: rows });
  }
  // konten publik: pengunjung hanya melihat yang aktif / tampil
  let rows = await ambilSemua(cfg.t, h.join(","));
  if (s?.tipe !== "guru") {
    if (h.includes("status")) rows = rows.filter((r) => r.status === "Aktif");
    if (h.includes("status_tampil")) rows = rows.filter((r) => r.status_tampil === "Tampil");
  }
  return ok({ data: TAK_TEPERCAYA.includes(sheet) ? bersih(rows) : rows });
}

// ============================================================ CREATE
async function buat(sheet: string, data: Record<string, any>, s: Sesi | null) {
  const cfg = SHEETS[sheet];
  if (!cfg) return gagal(`Sheet '${sheet}' tidak ditemukan.`);
  let row = pilih(cfg.h, data ?? {});
  if (sheet !== "Guru" && !row[cfg.h[0]]) row[cfg.h[0]] = idBaru(sheet);   // ID otomatis bila kosong

  if (PUBLIK_KIRIM.includes(sheet) && s?.tipe !== "guru") {
    // pengunjung: selalu masuk antrean persetujuan, tidak bisa mengisi jawaban
    row.status_tampil = "Pending";
    if (sheet === "QnA") { row.jawaban = ""; row.tanggal_jawab = ""; }
    if (String(row.nama_penanya ?? row.nama_pengirim ?? "").length > 120 ||
        String(row.pertanyaan ?? row.isi_testimoni ?? "").length > 2000) return gagal("Teks terlalu panjang.");
  } else if (LAYANAN.includes(sheet)) {
    if (!s) return SESI_HABIS();
    if (s.tipe !== "guru") row.id_pengguna = s.id_pengguna;          // dipaksa milik sendiri
  } else {
    if (s?.tipe !== "guru") return s ? DILARANG() : SESI_HABIS();
  }

  if (sheet === "Guru") {
    if (s?.role !== "ADMIN") return gagal("Hanya Admin yang dapat menambah profil guru.");
    const { data: g } = await dbInduk.from("guru").select("username").eq("username", String(row.username ?? "")).maybeSingle();
    if (!g) return gagal("Akun guru ini belum ada di Ruang Data SOBAT BK. Buat akun gurunya di Ruang Data lebih dulu.");
    row.username = g.username;
  }
  if (sheet === "Pengguna") {
    const j = dj(row.data_json);
    (row as any).nisn = String(row.username ?? "");
    (row as any).no_hp_norm = normHp(j.no_hp);
  }

  let awal = "";
  if (s?.tipe !== "guru" && TAK_TEPERCAYA.includes(sheet)) {
    row = bersih(row);
    if (LAYANAN.includes(sheet)) {
      row.status = sheet === "Konsultasi" ? "Aktif" : sheet === "Booking" ? "Menunggu" : "Masuk";
      const j = dj(row.data_json);
      for (const k of ["tanggapan_guru", "catatan_guru", "alasan_tolak", "tanggal_konfirmasi", "jam_konfirmasi", "tanggal_proses", "ditutup_oleh", "alasan_tutup"]) if (k in j) j[k] = "";
      row.data_json = JSON.stringify(j);
    }
  }
  if (sheet === "Konsultasi") {
    const j = dj(row.data_json);
    awal = String(j.riwayat_chat?.[0]?.pesan ?? "").slice(0, 500);
    delete j.riwayat_chat;
    row.data_json = JSON.stringify(j);
  }
  const { error } = await db.from(cfg.t).insert(row);
  if (error) return gagal(error.code === "23505" ? "Data dengan ID tersebut sudah ada." : error.message);
  if (awal) await db.from("konsultasi_pesan").insert({ id_konsultasi: row.id_konsultasi, dari: "siswa", nama: dj(row.data_json).nama_pengguna, pesan: awal });
  if (LAYANAN.includes(sheet)) await sinyalBaris(row);
  else if (PUBLIK_KIRIM.includes(sheet)) await sinyal("g:*");
  return ok({ message: "Data baru berhasil ditambahkan." });
}

// ============================================================ UPDATE / DELETE
async function ambilBaris(sheet: string, idField: string, idValue: unknown) {
  const cfg = SHEETS[sheet];
  if (!cfg.h.includes(idField)) return null;
  const { data } = await db.from(cfg.t).select(cfg.h.join(",")).eq(idField, idValue as string).maybeSingle();
  return data as any;
}
async function izinUbah(sheet: string, row: any, s: Sesi | null): Promise<Response | null> {
  if (!s) return SESI_HABIS();
  if (s.tipe === "guru") {
    if (PER_GURU.includes(sheet) && !untukGuru(row, s)) return DILARANG();
    if (sheet === "Guru" && s.role !== "ADMIN" && row.username !== s.username) return DILARANG();
    return null;
  }
  // orang tua / siswa: hanya baris layanan miliknya sendiri
  if (LAYANAN.includes(sheet) && row.id_pengguna === s.id_pengguna) return null;
  return DILARANG();
}

async function ubah(sheet: string, idField: string, idValue: unknown, data: Record<string, any>, s: Sesi | null) {
  const cfg = SHEETS[sheet];
  if (!cfg) return gagal(`Sheet '${sheet}' tidak ditemukan.`);
  if (!idField || !cfg.h.includes(idField)) return gagal("Kolom identitas tidak valid.");
  const lama = await ambilBaris(sheet, idField, idValue);
  if (!lama) return gagal(`Data identitas ${idValue} tidak ditemukan.`);
  const tolak = await izinUbah(sheet, lama, s);
  if (tolak) return tolak;

  let row = pilih(cfg.h, data ?? {});
  delete row[cfg.h[0]];                                 // kunci utama tidak diubah
  if (sheet === "Guru") for (const k of Object.keys(row)) if (k !== "status_akun") delete row[k];   // data guru diubah di Ruang Data Sekolah
  if (s!.tipe !== "guru") delete row.id_pengguna;       // pengguna tidak bisa memindahkan kepemilikan
  if (s!.tipe !== "guru") {          // siswa/ortu HANYA boleh membatalkan konsultasi/booking sendiri
    if (!["Konsultasi", "Booking"].includes(sheet) || row.status !== "Dibatalkan") return DILARANG();
    row = { status: "Dibatalkan" };
    if (sheet === "Konsultasi") Object.assign(row, { tanggal_update: new Date().toISOString(),
      data_json: JSON.stringify({ ...dj(lama.data_json), ditutup_oleh: "Siswa", alasan_tutup: "Dibatalkan oleh siswa" }) });
  }
  if (sheet === "Konsultasi" && row.data_json) { const j = dj(row.data_json); delete j.riwayat_chat; row.data_json = JSON.stringify(j); }
  if (sheet === "Pengguna" && "data_json" in row) (row as any).no_hp_norm = normHp(dj(row.data_json).no_hp);
  if (!Object.keys(row).length) return gagal("Tidak ada kolom yang dapat diubah.");

  const { error } = await db.from(cfg.t).update(row).eq(idField, idValue as string);
  if (error) return gagal(error.message);
  if (LAYANAN.includes(sheet)) await sinyalBaris({ ...lama, ...row });
  const dulu = idDrive(lama), kini = idDrive({ ...lama, ...row });
  await buangDrive([...dulu].filter((i) => !kini.has(i)));            // berkas yang diganti
  return ok({ message: "Data berhasil diperbarui." });
}

async function hapus(sheet: string, idField: string, idValue: unknown, s: Sesi | null) {
  const cfg = SHEETS[sheet];
  if (!cfg) return gagal(`Sheet '${sheet}' tidak ditemukan.`);
  if (!idField || !cfg.h.includes(idField)) return gagal("Kolom identitas tidak valid.");
  const lama = await ambilBaris(sheet, idField, idValue);
  if (!lama) return gagal(`Data dengan ${idField} = ${idValue} tidak ditemukan.`);
  const tolak = await izinUbah(sheet, lama, s);
  if (tolak) return tolak;
  if (s!.tipe !== "guru") return DILARANG();
  if (s!.tipe === "guru" && sheet === "Guru" && s!.role !== "ADMIN") return DILARANG();
  const { error } = await db.from(cfg.t).delete().eq(idField, idValue as string);
  if (error) return gagal(error.message);
  await buangDrive([...idDrive(lama)]);
  return ok({ message: `Data identitas ${idValue} berhasil dihapus.` });
}

// ============================================================ BERKAS DRIVE YANG TAK TERPAKAI
const POLA_DRIVE = /drive\.google\.com\/file\/d\/([\w-]{20,})/g;
function idDrive(baris: Record<string, unknown> | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const v of Object.values(baris ?? {})) {
    if (typeof v !== "string") continue;
    for (const m of v.matchAll(POLA_DRIVE)) out.add(m[1]);
  }
  return out;
}
// Pindahkan ke tempat sampah Drive (bisa dipulihkan 30 hari). Apps Script hanya menyentuh berkas di foldernya sendiri.
async function buangDrive(ids: string[]) {
  const urlSkrip = Deno.env.get("UPLOAD_SCRIPT_URL"), rahasia = Deno.env.get("UPLOAD_SECRET");
  if (!ids.length || !urlSkrip || !rahasia) return;
  const kerja = (async () => {
    try {
      await fetch(urlSkrip, { method: "POST", redirect: "follow", headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ secret: rahasia, aksi: "hapus", ids }) });
    } catch { /* gagal membuang berkas tidak boleh menggagalkan simpan/hapus data */ }
  })();
  const er = (globalThis as any).EdgeRuntime;
  if (er?.waitUntil) er.waitUntil(kerja); else await kerja;
}

// ============================================================ UNGGAH -> Apps Script -> Google Drive
const MIME_BOLEH = new Set([
  "image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf",
  "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);
// batas ukuran berkas (base64 = ~1,34x ukuran asli). Gambar sudah dikompres < 200 KB di browser.
const MAKS_B64_GAMBAR = 450_000;   // ~330 KB
const MAKS_B64_PDF = 1_400_000;    // ~1 MB
const MAKS_B64_LAIN = 7_000_000;   // ~5 MB

async function unggah(b: any, s: Sesi | null) {
  if (!s) return SESI_HABIS();
  const urlSkrip = Deno.env.get("UPLOAD_SCRIPT_URL"), rahasia = Deno.env.get("UPLOAD_SECRET");
  if (!urlSkrip || !rahasia) return gagal("Penyimpanan Google Drive belum diatur (UPLOAD_SCRIPT_URL / UPLOAD_SECRET).");
  const mime = String(b.mimeType ?? ""), data = String(b.base64Data ?? "");
  if (!MIME_BOLEH.has(mime)) return gagal("Jenis berkas tidak diizinkan.");
  if (!data) return gagal("Berkas kosong.");
  const batas = mime.startsWith("image/") ? MAKS_B64_GAMBAR : mime === "application/pdf" ? MAKS_B64_PDF : MAKS_B64_LAIN;
  if (data.length > batas) {
    return gagal(mime === "application/pdf" ? "PDF melebihi 1 MB. Kecilkan PDF atau gunakan tautan." : "Ukuran berkas terlalu besar.");
  }
  const nama = String(b.fileName ?? "berkas").replace(/[^\w.\- ]+/g, "_").slice(0, 100) || "berkas";
  try {
    const r = await fetch(urlSkrip, {
      method: "POST", redirect: "follow", headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ secret: rahasia, fileName: `${Date.now()}_${nama}`, mimeType: mime, base64Data: data, oleh: s.username }),
    });
    const j = await r.json();
    if (j?.status === "success" && j.url) return ok({ url: j.url, id: j.id ?? "" });
    return gagal(j?.message || "Gagal menyimpan ke Google Drive.");
  } catch (e) {
    return gagal("Tidak dapat menghubungi penyimpanan Google Drive: " + (e as Error).message);
  }
}

// ============================================================ LOGIN
async function profilGuru(g: any) {
  let { data: p } = await db.from("profil_guru").select("*").eq("username", g.username).maybeSingle();
  if (!p) {
    const baru = { username: g.username, nama_lengkap: g.nama_guru ?? g.username, nip_nuptk: g.nip ?? "", status_akun: "Aktif" };
    await db.from("profil_guru").insert(baru);
    p = { ...baru };
  }
  return p;
}
async function loginGuru(b: any) {
  const { data, error } = await dbInduk.rpc("login_guru", { p_username: b.username ?? "", p_password: b.password ?? "" });
  const g = data?.[0];
  if (error || !g) return gagal("Username atau password salah (atau akun terkunci sementara).");
  const p = await profilGuru(g);
  if (p.status_akun === "Nonaktif") return gagal("Akun dinonaktifkan.");
  const { data: token } = await dbInduk.rpc("buat_sso_token", { p_username: g.username });
  return ok({ user: { ...p, role: g.role ?? "GURU" }, sesi_token: token });
}
async function loginSiswa(b: any) {
  const { data, error } = await dbInduk.rpc("login_siswa", { p_username: b.username ?? "", p_password: b.password ?? "" });
  const sw = data?.[0];
  if (error || !sw) return gagal("NISN atau kata sandi salah (atau akun terkunci sementara).");
  const { data: user } = await db.rpc("sinkron_siswa", { p_nisn: sw.nisn });
  const { data: token } = await dbInduk.rpc("buat_sso_token", { p_username: sw.username });
  return ok({ user: bersih(user), sesi_token: token });
}
async function loginOrtu(b: any) {
  const { data, error } = await db.rpc("login_ortu", { p_nisn: b.username ?? b.nisn ?? "", p_nohp: b.no_hp ?? "", p_pin: b.pin ?? "" });
  if (error) return gagal(error.message);
  if (!data?.ok) return gagal(data?.message ?? "Gagal masuk.", data?.code ?? "");
  return ok({ user: bersih(data.user), ...(data.token ? { sesi_token: data.token } : {}) });
}
async function daftarOrtu(b: any) {
  const { data, error } = await db.rpc("daftar_ortu", { p_nisn: b.username ?? b.nisn ?? "", p_nama: b.nama ?? "", p_nohp: b.no_hp ?? "", p_hubungan: b.hubungan ?? "" });
  if (error) return gagal(error.message);
  if (!data?.ok) return gagal(data?.message ?? "Pendaftaran gagal.");
  await sinyal("g:*");
  return ok({ message: data.message, aktif: !!data.aktif, nama_siswa: data.nama_siswa });
}

// ============================================================ ROUTER
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return gagal("Metode tidak didukung.");
  let b: any;
  try { b = JSON.parse(await req.text()); } catch { return gagal("Format JSON tidak valid."); }
  const aksi = String(b?.action ?? "");

  try {
    // --- tanpa sesi
    if (aksi === "login_guru") return await loginGuru(b);
    if (aksi === "login_siswa") return await loginSiswa(b);
    if (aksi === "login") return await loginOrtu(b);
    if (aksi === "register") return await daftarOrtu(b);

    const s = await sesiDari(req);
    switch (aksi) {
      case "read": return await baca(String(b.sheet ?? ""), s, String(b.idValue ?? ""));
      case "kirim_pesan": return await kirimPesan(b, s);
      case "kanal": {
        if (!s) return SESI_HABIS();
        const n = s.tipe === "guru" ? ["g:" + s.username, "g:*"] : ["u:" + s.id_pengguna];
        return ok({ data: await Promise.all(n.map(kanal)) });
      }
      case "ringkasan": return s?.tipe === "guru" ? await ringkasan(s) : DILARANG();
      case "tandai_dilihat": {
        if (s?.tipe !== "guru") return DILARANG();
        await db.from("guru_dilihat").upsert({ username: s.username, waktu: new Date().toISOString() });
        return ok();
      }
      case "create": return await buat(String(b.sheet ?? ""), b.data, s);
      case "update": return await ubah(String(b.sheet ?? ""), b.idField, b.idValue, b.data, s);
      case "delete": return await hapus(String(b.sheet ?? ""), b.idField, b.idValue, s);
      case "upload": return await unggah(b, s);
      case "atur_pin": {
        if (!s || s.tipe !== "ortu") return DILARANG();
        const { data, error } = await db.rpc("atur_pin", { p_id: s.id_pengguna, p_pin_lama: b.pin_lama ?? "", p_pin_baru: b.pin_baru ?? "" });
        if (error) return gagal(error.message);
        return data?.ok ? ok({ message: data.message, punya_pin: data.punya_pin }) : gagal(data?.message ?? "Gagal menyimpan PIN.");
      }
      case "reset_pin": {
        if (!s || s.tipe !== "guru") return s ? DILARANG() : SESI_HABIS();
        await db.rpc("reset_pin", { p_id: String(b.id_pengguna ?? "") });
        return ok({ message: "PIN orang tua direset." });
      }
      case "daftar_akun_guru": {                       // untuk dropdown tambah profil guru (khusus Admin)
        if (!s) return SESI_HABIS();
        if (s.tipe !== "guru" || s.role !== "ADMIN") return DILARANG();
        const { data: akun } = await dbInduk.from("guru").select("username,nama_guru,nip").order("nama_guru");
        const sudah = new Set((await ambilSemua("profil_guru", "username")).map((r) => String(r.username).toLowerCase()));
        return ok({ data: (akun ?? []).filter((a: any) => !sudah.has(String(a.username).toLowerCase())) });
      }
      case "buang_berkas": {                           // membersihkan unggahan yatim bila simpan gagal (khusus guru)
        if (!s) return SESI_HABIS();
        if (s.tipe !== "guru") return DILARANG();
        const ids = new Set<string>();
        for (const u of Array.isArray(b.urls) ? b.urls : []) for (const m of String(u).matchAll(POLA_DRIVE)) ids.add(m[1]);
        await buangDrive([...ids]);
        return ok();
      }
      case "logout": return ok();
      default: return gagal("Action tidak dikenali.");
    }
  } catch (e) {
    return gagal("Kesalahan server: " + (e as Error).message);
  }
});
