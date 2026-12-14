// supabase/functions/sipedas-api/index.ts
//
// Pengganti doPost() di BACKEND.js (Apps Script) untuk Aplikasi Absensi
// (SIPEDAS, aplikasi ke-4). Kontrak input/output SENGAJA dibuat identik
// dengan Apps Script lama -- terima POST { action, ...params }, balas
// { success, message, data } -- supaya script.js DI FRONTEND TIDAK PERLU
// diubah sama sekali, kecuali ganti nilai API_URL.
//
// PENTING -- SUMBER DATA:
//   Sekolah, Kelas, Siswa       -> dibaca LANGSUNG dari schema biodata_siswa
//                                   (aplikasi induk), TIDAK disimpan dobel di sini.
//   Login (Petugas)             -> pakai akun yang sama dgn biodata_siswa.guru.
//   Tahun_Ajar, Absen, Token    -> baru, disimpan di schema sipedas.
//
// Deploy:
//   supabase functions deploy sipedas-api --no-verify-jwt

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// Client default terikat ke schema "sipedas" (tabel milik aplikasi ini sendiri).
const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  db: { schema: "sipedas" },
});
// Dipakai khusus untuk baca data induk lintas-schema.
const biodata = () => supabase.schema("biodata_siswa");

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}
function ok(message: string, data: unknown = []) {
  return json({ success: true, message, data });
}
function fail(message: string, data: unknown = []) {
  return json({ success: false, message, data });
}

// Sheet yang boleh dibaca tamu tanpa token (sama seperti BACKEND.js).
const SHEET_PUBLIK = ["Sekolah", "Kelas", "Siswa", "Absen", "Tahun_Ajar"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  let payload: Record<string, any> = {};
  try {
    payload = await req.json();
  } catch {
    return fail("Body bukan JSON valid");
  }
  const action = payload.action;

  try {
    if (action === "login") {
      return await prosesLogin(payload.username, payload.password);
    }

    // Data Sekolah publik, dipakai halaman login -- boleh tanpa token.
    if (action === "read" && payload.sheetName === "Sekolah") {
      return await bacaSheet("Sekolah");
    }

    // Tamu boleh baca sheet publik tanpa token.
    if (action === "read" && payload.guest === true && SHEET_PUBLIK.includes(payload.sheetName)) {
      const res = await bacaSheet(payload.sheetName);
      // Tamu tidak boleh melihat nomor HP
      const teks = await res.text();
      return new Response(JSON.stringify(JSON.parse(teks), (k, v) => k.startsWith("hp_") ? undefined : v), { status: res.status, headers: res.headers });
    }

    // Selain pengecualian di atas, WAJIB token valid.
    const token = payload.token || "";
    const idPetugas = await validasiToken(token);
    if (!idPetugas) return fail("Sesi tidak valid. Silakan login ulang.");

    // Blokir akses langsung ke data akun & sesi.
    if (payload.sheetName === "Petugas" || payload.sheetName === "Token") {
      return fail("Akses ditolak.");
    }

    if (action === "read") return await bacaSheet(payload.sheetName);
    if (action === "insert") return await insertSheet(payload.sheetName, payload.data);
    if (action === "update") {
      return await updateSheet(payload.sheetName, payload.idColumnIndex, payload.idValue, payload.newData);
    }
    if (action === "delete") {
      return await deleteSheet(payload.sheetName, payload.idColumnIndex, payload.idValue);
    }
    if (action === "cleanup_absen_duplikat") return await bersihkanDuplikat(payload.simulasi === true);

    return fail("Aksi tidak dikenali.");
  } catch (err) {
    return fail("Terjadi kesalahan: " + (err as Error).message);
  }
});

// -------------------------------------------------------------------------
// LOGIN & TOKEN (akun dari biodata_siswa.guru, sesi disimpan di sipedas.token)
// -------------------------------------------------------------------------
async function prosesLogin(username: string, password: string) {
  let guru: any = null;
  try { guru = await loginGuruRpc(supabase, username, password); }
  catch (e) { return fail(String((e as Error)?.message ?? e)); }
  if (!guru) return fail("Username atau password salah.");

  const token = buatToken();
  const expires = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();

  await bersihkanTokenKadaluarsa();
  await supabase.from("token").insert({ token, id_petugas: guru.id, expires });

  return ok("Login berhasil.", [{
    token,
    id_petugas: guru.id,
    nama_petugas: guru.nama_guru,
    nip: guru.nip,
    // ASUMSI: field "status" dulu dipakai sbg JABATAN di cetakan
    // (lihat script.js -> userAktif.status || 'Guru'). Tabel guru tidak
    // punya kolom jabatan tersendiri, jadi sementara dipetakan ke "mapel".
    // Ganti ke sumber lain (mis. biodata_siswa.data_guru.jabatan, dicari
    // berdasarkan nama) kalau ini kurang pas.
    status: guru.mapel || "Guru",
    Role: guru.role,
  }]);
}

async function validasiToken(token: string): Promise<number | null> {
  if (!token) return null;
  const { data } = await supabase.from("token").select("id_petugas,expires").eq("token", token).maybeSingle();
  if (!data) return null;
  if (new Date(data.expires) < new Date()) {
    await supabase.from("token").delete().eq("token", token);
    return null;
  }
  return data.id_petugas;
}

function buatToken() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let t = "";
  for (let i = 0; i < 32; i++) t += chars.charAt(Math.floor(Math.random() * chars.length));
  return t;
}

async function bersihkanTokenKadaluarsa() {
  await supabase.from("token").delete().lt("expires", new Date().toISOString());
}

// -------------------------------------------------------------------------
// BACA DATA (dispatch per "sheetName", meniru readData() Apps Script lama)
// -------------------------------------------------------------------------
async function bacaSheet(sheetName: string) {
  switch (sheetName) {
    case "Sekolah": return await bacaSekolah();
    case "Kelas": return await bacaKelas();
    case "Siswa": return await bacaSiswa();
    case "Tahun_Ajar": return await bacaTahunAjar();
    case "Absen": return await bacaAbsen();
    default: return fail("Sheet tidak ditemukan.");
  }
}

// Data sekolah diambil dari biodata_siswa.config (key-value), disusun ulang
// jadi 1 baris obyek supaya bentuknya sama seperti sheet "Sekolah" dulu.
async function bacaSekolah() {
  const { data, error } = await biodata().from("config").select("key,value");
  if (error) return fail(error.message);

  const cfg: Record<string, string> = {};
  (data ?? []).forEach((r: any) => (cfg[r.key] = r.value ?? ""));

  const row = {
    Pemerintah: cfg.HEADER_1 || "",
    Instansi: cfg.HEADER_2 || "",
    sekolah: cfg.NAMA_SEKOLAH || "",
    alamat: cfg.ALAMAT || "",
    kepsek: cfg.KEPSEK_NAMA || "",
    NIP: cfg.KEPSEK_ID_NUMBER || "",
    logo_kiri: cfg.LOGO_KIRI || "",
    logo_kanan: cfg.LOGO_KANAN || "",
  };
  return ok("Data berhasil diambil.", [row]);
}

// Kelas = biodata_siswa.list_kelas, wali kelas & NIP diisi dari
// biodata_siswa.data_guru (baris guru yang kolom "kelas"-nya cocok).
async function bacaKelas() {
  const { data: kelasList, error } = await biodata()
    .from("list_kelas").select("id,nama_kelas").order("urutan");
  if (error) return fail(error.message);

  const { data: guruList } = await biodata().from("data_guru").select("nama,id_number,kelas");
  const waliMap: Record<string, { nama: string; id_number: string | null }> = {};
  (guruList ?? []).forEach((g: any) => { if (g.kelas) waliMap[g.kelas] = g; });

  const result = (kelasList ?? []).map((k: any) => ({
    id_kelas: k.id,
    nama_kelas: k.nama_kelas,
    nama_wali_kelas: waliMap[k.nama_kelas]?.nama || "",
    nip: waliMap[k.nama_kelas]?.id_number || "",
  }));
  return ok("Data berhasil diambil.", result);
}

// Siswa = biodata_siswa.siswa (hanya yang status_sekolah = Aktif),
// id_kelas dipetakan dari nama kelas (teks) -> id list_kelas.
async function bacaSiswa() {
  const { data: siswaList, error } = await biodata()
    .from("siswa")
    .select("nisn,nama_lengkap,kelas,jenis_kelamin,no_hp_siswa,no_hp_ayah,no_hp_ibu,no_hp_wali")
    .eq("status_sekolah", "Aktif");
  if (error) return fail(error.message);

  const { data: kelasList } = await biodata().from("list_kelas").select("id,nama_kelas");
  const idMap: Record<string, number> = {};
  (kelasList ?? []).forEach((k: any) => (idMap[k.nama_kelas] = k.id));

  const result = (siswaList ?? []).map((s: any) => ({
    nisn: s.nisn,
    nama_siswa: s.nama_lengkap,
    id_kelas: idMap[s.kelas] ?? null,
    kelamin: s.jenis_kelamin,
    hp_siswa: s.no_hp_siswa,
    hp_ayah: s.no_hp_ayah,
    hp_ibu: s.no_hp_ibu,
    hp_wali: s.no_hp_wali,
  }));
  return ok("Data berhasil diambil.", result);
}

async function bacaTahunAjar() {
  const { data, error } = await supabase.from("tahun_ajar").select("*").order("id");
  if (error) return fail(error.message);
  const result = (data ?? []).map((r: any) => ({
    id_tahun_ajar: r.id,
    tahun_ajaran: r.tahun_ajaran,
    semester: r.semester,
    // Frontend baca ini sbg TEKS lewat ta.status_aktif.toLowerCase() === 'aktif',
    // jadi kolom boolean di DB diterjemahkan ke teks "Aktif"/"Nonaktif" di sini.
    status_aktif: r.status_aktif ? "Aktif" : "Nonaktif",
  }));
  return ok("Data berhasil diambil.", result);
}

// PENTING: kolom "status" di hasil ini SENGAJA diisi dgn string JSON
// kehadiran (bukan label), dan "keterangan" diisi label -- persis
// kebiasaan lama yang dibaca script.js lewat JSON.parse(row.status).
async function bacaAbsen() {
  const { data, error } = await supabase.from("absen").select("*").order("tanggal", { ascending: false });
  if (error) return fail(error.message);
  const result = (data ?? []).map((r: any) => ({
    id_absen: r.id_absen,
    tanggal: r.tanggal,
    id_tahun_ajar: r.id_tahun_ajar,
    semester: r.semester,
    id_kelas: r.id_kelas,
    nisn: "JSON_DATA",
    status: typeof r.data_kehadiran === "string" ? r.data_kehadiran : JSON.stringify(r.data_kehadiran),
    keterangan: r.label,
    id_petugas: r.id_petugas,
  }));
  return ok("Data berhasil diambil.", result);
}

// -------------------------------------------------------------------------
// TULIS DATA -- hanya "Absen" yang benar-benar dipakai frontend untuk
// insert/update (dicek lagi di script.js -- Sekolah/Kelas/Siswa/Tahun_Ajar
// cuma pernah dibaca, tidak pernah ditulis dari sini). Kalau nanti ada
// menu admin utk kelola Tahun_Ajar, tinggal tambah case baru di sini.
// -------------------------------------------------------------------------
async function insertSheet(sheetName: string, dataArray: any[]) {
  if (sheetName !== "Absen") return fail(`Insert ke sheet "${sheetName}" tidak didukung di sini.`);
  return await simpanAbsen(dataArray, false);
}

async function updateSheet(sheetName: string, _idColumnIndex: number, idValue: string, newDataArray: any[]) {
  if (sheetName !== "Absen") return fail(`Update ke sheet "${sheetName}" tidak didukung di sini.`);
  return await simpanAbsen(newDataArray, true, idValue);
}

async function deleteSheet(sheetName: string, _idColumnIndex: number, idValue: string) {
  if (sheetName !== "Absen") return fail(`Delete di sheet "${sheetName}" tidak didukung di sini.`);
  const { error } = await supabase.from("absen").delete().eq("id_absen", idValue);
  if (error) return fail(error.message);
  return ok("Data berhasil dihapus.");
}

// dataArray urutan persis dari script.js -> simpanAbsen():
// [id_absen, tanggal, id_tahun_ajar, semester, id_kelas, 'JSON_DATA', jsonString, 'REKAP KELAS', nama_petugas]
async function simpanAbsen(dataArray: any[], isUpdate: boolean, idLama?: string) {
  const [id_absen, tanggal, id_tahun_ajar, semester, id_kelas, , jsonString, label, id_petugas] = dataArray;

  let dataKehadiran: unknown;
  try {
    dataKehadiran = JSON.parse(jsonString);
  } catch {
    return fail("Format data kehadiran tidak valid.");
  }

  const row = {
    id_absen,
    tanggal,
    id_tahun_ajar: id_tahun_ajar || null,
    semester,
    id_kelas,
    data_kehadiran: dataKehadiran,
    label: label || "REKAP KELAS",
    id_petugas,
  };

  // Anti-dobel: 1 kombinasi tanggal+kelas cuma boleh 1 baris rekap
  // (dijamin juga oleh unique index di DB, ini cuma supaya id_absen lama tetap dipakai).
  const { data: existing } = await supabase
    .from("absen").select("id_absen")
    .eq("tanggal", tanggal).eq("id_kelas", id_kelas).maybeSingle();

  if (existing && existing.id_absen !== id_absen) {
    // Sudah ada rekap utk tanggal+kelas ini -> update baris itu, pertahankan id_absen lama.
    const { error } = await supabase.from("absen").update(row).eq("id_absen", existing.id_absen);
    if (error) return fail(error.message);
    return ok("Data absen untuk kelas & tanggal ini sudah ada, otomatis diperbarui (bukan dobel).");
  }

  if (isUpdate && idLama) {
    const { error } = await supabase.from("absen").update(row).eq("id_absen", idLama);
    if (error) return fail(error.message);
    return ok("Data berhasil diupdate.");
  }

  const { error } = await supabase.from("absen").insert(row);
  if (error) return fail(error.message);
  return ok("Data berhasil ditambahkan.");
}

// -------------------------------------------------------------------------
// BERSIHKAN DUPLIKAT LAMA -- di skema baru duplikat tanggal+kelas sudah
// dicegah oleh unique index, jadi fungsi ini praktis tidak akan pernah
// menemukan apa-apa lagi. Tetap disediakan supaya tombol lama di frontend
// tidak error, dan berguna sekali saja saat migrasi data historis.
// -------------------------------------------------------------------------
async function bersihkanDuplikat(simulasi: boolean) {
  const { data, error } = await supabase
    .from("absen").select("id_absen,tanggal,id_kelas,id_petugas")
    .order("tanggal").order("id_kelas");
  if (error) return fail(error.message);

  const kelompok: Record<string, any[]> = {};
  (data ?? []).forEach((r: any) => {
    const key = `${r.tanggal}|${r.id_kelas}`;
    (kelompok[key] ??= []).push(r);
  });

  const ringkasan: string[] = [];
  const dihapusId: string[] = [];
  for (const key in kelompok) {
    const daftar = kelompok[key];
    if (daftar.length <= 1) continue;
    const dipertahankan = daftar[daftar.length - 1];
    const dihapus = daftar.slice(0, daftar.length - 1);
    ringkasan.push(
      `Kombinasi ${key}: ditemukan ${daftar.length} baris. Dipertahankan id_absen: ${dipertahankan.id_absen}. ` +
      `Akan dihapus: ${dihapus.map((d) => d.id_absen).join(", ")}`
    );
    dihapus.forEach((d) => dihapusId.push(d.id_absen));
  }

  if (dihapusId.length === 0) return ok("Tidak ditemukan data absen yang dobel. Data sudah bersih.", []);
  if (simulasi) return ok("MODE SIMULASI (belum ada yang dihapus).", ringkasan);

  const { error: delErr } = await supabase.from("absen").delete().in("id_absen", dihapusId);
  if (delErr) return fail(delErr.message);
  return ok(`Pembersihan selesai. ${dihapusId.length} baris duplikat berhasil dihapus.`, ringkasan);
}

// ============================================================================
// LOGIN TERPUSAT (password ter-hash) -- fungsi SQL ada di supabase/sql/01_hash_login_sso.sql
// Password TIDAK pernah dibandingkan di sini; dicek di database lewat bcrypt.
// Param `password` boleh berupa "sso:<token>" dari Super App.
// ============================================================================
async function loginGuruRpc(client: any, username: string, password: string) {
  const { data, error } = await client.schema("biodata_siswa").rpc("login_guru", {
    p_username: username ?? "", p_password: password ?? "",
  });
  if (error) throw error;
  return Array.isArray(data) && data.length ? data[0] : null;
}
async function loginSiswaRpc(client: any, username: string, password: string) {
  const { data, error } = await client.schema("biodata_siswa").rpc("login_siswa", {
    p_username: username ?? "", p_password: password ?? "",
  });
  if (error) throw error;
  return Array.isArray(data) && data.length ? data[0] : null;
}
