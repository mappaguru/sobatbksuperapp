// supabase/functions/siap-bk-api/index.ts
//
// Pengganti BACKEND.js (Apps Script) punya SIAP BK PRO. Kontrak input/output
// SENGAJA dibuat identik: terima { action, ...params } (query string ATAU
// body JSON, dua-duanya dibaca -- script.js frontend selalu mengirim di
// query string, dan untuk POST juga mengirim body JSON) -- balas JSON
// { status: "success"|"error", ... }. Jadi script.js TIDAK PERLU diubah,
// cukup ganti API_URL ke endpoint function ini.
//
// PENTING -- "3_Data_Siswa" di sini BUKAN tabel siap_bk, tapi VIEW yang
// membaca biodata_siswa.v_siswa_shared (lihat migrasi 07_schema_siap_bk.sql).
// Artinya SIAP BK tidak lagi punya salinan data siswa sendiri -- semua baca
// langsung ke master data aplikasi Ruang Data Sekolah.
//
// Deploy:
//   supabase functions deploy siap-bk-api --no-verify-jwt

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// note+++ API key Gemini TIDAK di-hardcode lagi seperti di BACKEND.js lama
// (itu bocor di source code!). Set lewat: supabase secrets set GEMINI_API_KEY=xxx
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  db: { schema: "siap_bk" },
});

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

// note+++ Persis dbStructure di BACKEND.js lama -- 1 sumber kebenaran dipakai
// generik oleh getData/saveData/updateData/deleteData/getDashboardStats,
// sama seperti versi Apps Script (bukan per-field hardcode kayak biodata-api).
const TABLE_STRUCTURE: Record<string, string[]> = {
  "1_Data_Sekolah": [
    "Pemerintah",
    "Instansi",
    "Nama_Sekolah",
    "Bimbingan_Konseling",
    "Alamat",
    "Nama_Kepsek",
    "NIP_Kepsek",
    "Tahun_Ajaran_Aktif",
    "Semester_Aktif",
    "Logo_Sekolah_URL",
    "Logo_Kiri_URL",
    "Logo_Kanan_URL",
    "Status_ID_Kepsek",
    "Jabatan_Kepsek",
    "Jenis_Kepala",
    "Header_3",
    "Alamat_2"
  ],
  "2_Data_Guru_BK": [
    "Username",
    "Nama_Lengkap",
    "NIP",
    "Role"
  ],
  "3_Data_Siswa": [
    "NISN",
    "Nama_Siswa",
    "Jenis_Kelamin",
    "Kelas"
  ],
  "4_Ref_Pendekatan": [
    "Nama_Pendekatan"
  ],
  "5_Ref_Teknik": [
    "Nama_Teknik"
  ],
  "6_Ref_Aspek": [
    "Nama_Aspek"
  ],
  "25_Ref_Tahun_Ajaran": [
    "Daftar_Tahun_Ajaran"
  ],
  "7_Layanan_Individu": [
    "ID_Unik",
    "Created_By",
    "Tanggal_Layanan",
    "Konseling_Ke",
    "Tahun_Ajar",
    "Semester",
    "Durasi",
    "Ruang",
    "Nama_Siswa",
    "Kelas",
    "NISN",
    "Komponen_Layanan",
    "Bidang_Bimbingan",
    "Identifikasi_Masalah",
    "Penjelasan_Masalah",
    "Pendekatan",
    "Teknik_Konseling",
    "Aspek_Layanan",
    "Alternatif_Pemecahan",
    "Hasil",
    "Status_Konseling"
  ],
  "8_Layanan_Kelompok": [
    "ID_Unik",
    "Created_By",
    "Tanggal_Layanan",
    "Tahun_Ajar",
    "Semester",
    "Durasi",
    "Tempat",
    "Anggota_Kelompok_Siswa",
    "Komponen_Layanan",
    "Bidang_Layanan",
    "Identifikasi_Masalah",
    "Pendekatan",
    "Teknik_Konseling",
    "Aspek_Layanan",
    "Penyebab_Masalah",
    "Alternatif_Pemecahan",
    "Hasil",
    "Status_Proses"
  ],
  "9_Bimbingan_Kelompok": [
    "ID_Unik",
    "Created_By",
    "Tanggal_Layanan",
    "Tahun_Ajar",
    "Semester",
    "Durasi",
    "Tempat",
    "Anggota_Kelompok_Siswa",
    "Komponen_Layanan",
    "Bidang_Layanan",
    "Aspek_Layanan",
    "Topik_Layanan",
    "Tujuan_Layanan",
    "Eksperientasi_Awal",
    "Identifikasi",
    "Analisis",
    "Generalisasi",
    "Status_Proses"
  ],
  "10_Konsultasi": [
    "ID_Unik",
    "Created_By",
    "Tanggal_Layanan",
    "Tahun_Ajar",
    "Semester",
    "Durasi",
    "Tempat",
    "Nama_Konsulti",
    "Status_Konsulti",
    "Nama_Konsultan_GuruBK",
    "Komponen_Layanan",
    "Bidang_Bimbingan",
    "Uraian_Topik",
    "Hasil_Konsultasi",
    "Tindak_Lanjut"
  ],
  "11_Layanan_Klasikal": [
    "ID_Unik",
    "Created_By",
    "Tanggal",
    "Tahun_Ajar",
    "Semester",
    "Sasaran_Layanan",
    "Jumlah_Peserta",
    "Durasi",
    "Tempat",
    "Komponen_Layanan",
    "Topik_Layanan",
    "Bidang_Layanan",
    "Metode_Layanan",
    "Media_Sumber",
    "Tujuan_Layanan",
    "Aspek_Layanan",
    "Capaian_Layanan",
    "Evaluasi_Tindak_Lanjut",
    "Dokumentasi_Link"
  ],
  "12_Konferensi_Kasus": [
    "ID_Unik",
    "Created_By",
    "Tanggal_Layanan",
    "Tahun_Ajar",
    "Semester",
    "Durasi",
    "Komponen_Layanan",
    "Bidang_Bimbingan",
    "Nama_Siswa",
    "Kelas",
    "NISN",
    "Pihak_Terlibat",
    "Deskripsi_Kasus",
    "Tempat_Pertemuan",
    "Hasil_Keputusan",
    "Tindak_Lanjut"
  ],
  "13_Alih_Tangan_Kasus": [
    "ID_Unik",
    "Created_By",
    "Tanggal_Layanan",
    "Tahun_Ajar",
    "Semester",
    "Komponen_Layanan",
    "Bidang_Bimbingan",
    "Durasi",
    "Nama_Siswa",
    "Kelas",
    "NISN",
    "Pihak_Penerima",
    "Alamat_Penerima",
    "Alasan_Rujukan",
    "Dokumen_Penyerta",
    "Hasil_Rujukan",
    "Status_Rujukan"
  ],
  "14_Mediasi": [
    "ID_Unik",
    "Created_By",
    "Tanggal_Layanan",
    "Tahun_Ajar",
    "Semester",
    "Durasi",
    "Tempat",
    "Komponen_Layanan",
    "Bidang_Bimbingan",
    "Nama_Siswa_1",
    "Kelas_1",
    "Nama_Siswa_2",
    "Kelas_2",
    "Pokok_Masalah",
    "Hasil_Kesepakatan",
    "Status_Mediasi"
  ],
  "15_Advokasi": [
    "ID_Unik",
    "Created_By",
    "Tanggal_Layanan",
    "Tahun_Ajar",
    "Semester",
    "Durasi",
    "Tempat",
    "Komponen_Layanan",
    "Bidang_Bimbingan",
    "Nama_Siswa",
    "Kelas",
    "NISN",
    "Pihak_Terkait",
    "Kronologi_Masalah",
    "Bentuk_Advokasi",
    "Hasil_Advokasi",
    "Status_Advokasi"
  ],
  "16_Dukungan_Sistem": [
    "ID_Unik",
    "Created_By",
    "Tanggal_Kegiatan",
    "Tahun_Ajar",
    "Semester",
    "Komponen_Layanan",
    "Nama_Kegiatan",
    "Penyelenggara",
    "Peran_GuruBK",
    "Tempat",
    "Durasi",
    "Deskripsi_Kegiatan",
    "Hasil_Kegiatan"
  ],
  "17_Catatan_Anekdot": [
    "ID_Unik",
    "Created_By",
    "Tanggal_Layanan",
    "Tahun_Ajar",
    "Semester",
    "Waktu_Kejadian",
    "Tempat_Kejadian",
    "Nama_Siswa",
    "Kelas",
    "NISN",
    "Pihak_Lain",
    "Deskripsi_Peristiwa",
    "Tafsiran_Analisis",
    "Tindak_Lanjut",
    "Status_Kasus"
  ],
  "18_Kunjungan_Rumah": [
    "ID_Unik",
    "Created_By",
    "Tanggal_Layanan",
    "Tahun_Ajar",
    "Semester",
    "Waktu_Kunjungan",
    "Nama_Siswa",
    "Kelas",
    "NISN",
    "Alamat_Kunjungan",
    "Pihak_Keluarga",
    "Tujuan_Kunjungan",
    "Kondisi_Lingkungan",
    "Hasil_Wawancara",
    "Kesepakatan",
    "Tindak_Lanjut",
    "Link_Dokumentasi",
    "Status_Kunjungan"
  ],
  "23_Ref_Jenis_Pelanggaran": [
    "Jenis_Pelanggaran"
  ],
  "24_Ref_Bentuk_Pelanggaran": [
    "Jenis_Pelanggaran",
    "Bentuk_Pelanggaran"
  ],
  "19_Catatan_Pelanggaran": [
    "ID_Unik",
    "Created_By",
    "Tanggal_Layanan",
    "Tahun_Ajar",
    "Semester",
    "Nama_Siswa",
    "Kelas",
    "NISN",
    "Jenis_Pelanggaran",
    "Bentuk_Pelanggaran",
    "Penjelasan_Pelanggaran",
    "Tindak_Lanjut",
    "Status_Pembinaan"
  ],
  "20_Catatan_Prestasi": [
    "ID_Unik",
    "Created_By",
    "Tanggal_Layanan",
    "Tahun_Ajar",
    "Semester",
    "Nama_Siswa",
    "Kelas",
    "NISN",
    "Nama_Prestasi",
    "Tingkat",
    "Penyelenggara",
    "Link_Sertifikat"
  ],
  "21_Layanan_Kolaborasi": [
    "ID_Unik",
    "Created_By",
    "Tanggal_Layanan",
    "Tahun_Ajar",
    "Semester",
    "Durasi",
    "Tempat",
    "Nama_Siswa",
    "Kelas",
    "NISN",
    "Komponen_Layanan",
    "Bidang_Bimbingan",
    "Pihak_Mitra",
    "Tujuan_Kolaborasi",
    "Topik_Bahasan",
    "Pembagian_Peran",
    "Hasil_Kolaborasi",
    "Tindak_Lanjut",
    "Status_Kolaborasi"
  ],
  "22_Layanan_Lintas_Kelas": [
    "ID_Unik",
    "Created_By",
    "Tanggal_Kegiatan",
    "Tahun_Ajar",
    "Semester",
    "Durasi",
    "Tempat",
    "Komponen_Layanan",
    "Bidang_Bimbingan",
    "Sasaran_Kelas",
    "Jumlah_Peserta",
    "Pemateri_Narasumber",
    "Topik_Tema_Kegiatan",
    "Tujuan_Kegiatan",
    "Metode_Layanan",
    "Media_Alat",
    "Evaluasi_Proses",
    "Evaluasi_Hasil",
    "Tindak_Lanjut",
    "Link_Dokumentasi",
    "Status_Pelaksanaan"
  ],
  "26_Kegiatan_NonBK": [
    "ID_Unik",
    "Created_By",
    "Tanggal_Kegiatan",
    "Tahun_Ajar",
    "Semester",
    "Jenis_Kegiatan",
    "Nama_Kegiatan",
    "Peran_Tugas",
    "Tempat",
    "Durasi",
    "Deskripsi_Kegiatan",
    "Hasil_Kegiatan",
    "Link_Bukti"
  ]
};

// Sheet layanan yang tampil di dashboard (persis DASHBOARD_SHEETS lama)
const DASHBOARD_SHEETS: string[] = [
  "7_Layanan_Individu",
  "8_Layanan_Kelompok",
  "9_Bimbingan_Kelompok",
  "10_Konsultasi",
  "11_Layanan_Klasikal",
  "12_Konferensi_Kasus",
  "13_Alih_Tangan_Kasus",
  "14_Mediasi",
  "15_Advokasi",
  "16_Dukungan_Sistem",
  "17_Catatan_Anekdot",
  "18_Kunjungan_Rumah",
  "19_Catatan_Pelanggaran",
  "20_Catatan_Prestasi",
  "21_Layanan_Kolaborasi",
  "22_Layanan_Lintas_Kelas",
  "26_Kegiatan_NonBK"
];

// Sheet publik: boleh dibaca semua guru BK, tapi tetap hanya boleh
// diubah/dihapus oleh pemiliknya (persis isPublik di BACKEND.js lama)
const PUBLIC_SHEETS = ["19_Catatan_Pelanggaran", "20_Catatan_Prestasi"];

const SISWA_SHEET = "3_Data_Siswa"; // VIEW ke biodata_siswa, read-only
const GURU_SHEET = "2_Data_Guru_BK"; // VIEW ke biodata_siswa.guru, read-only
const SEKOLAH_SHEET = "1_Data_Sekolah"; // VIEW ke biodata_siswa.config, read-only


// ---------------------------------------------------------------------------
// SESI: setiap aksi data WAJIB membawa token. Identitas (username) diambil dari
// hasil pemeriksaan token di database, BUKAN dari kiriman browser.
// ---------------------------------------------------------------------------
const AKSI_TERLINDUNGI = new Set([
  "getMetadata", "getData", "getDashboardStats", "askAI", "saveData", "updateData", "deleteData",
]);
const SESI_HABIS = { status: "error", code: "SESI_HABIS", message: "Sesi Anda berakhir. Silakan login ulang." };

async function sesiGuru(token: unknown): Promise<{ username: string; role: string } | null> {
  const t = String(token ?? "");
  if (t.length < 16) return null;
  const { data, error } = await supabase.schema("biodata_siswa").rpc("sesi_info", { p_token: t });
  if (error) throw error;
  const r = Array.isArray(data) && data.length ? data[0] : null;
  return r && r.tipe === "guru" ? { username: r.username, role: r.role } : null; // siswa TIDAK boleh masuk SIAP BK
}

async function buatToken(username: string, password: string): Promise<string> {
  // Login lewat Super App: password = "sso:<token>" -> token yang sama dipakai terus.
  if (String(password).startsWith("sso:")) return String(password).slice(4);
  const { data, error } = await supabase.schema("biodata_siswa").rpc("buat_sso_token", { p_username: username });
  if (error) throw error;
  return String(data);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  // note+++ Frontend (script.js) SELALU menaruh action & params di query
  // string, bahkan untuk request POST. Untuk POST dia JUGA mengirim body
  // JSON (payload lengkap termasuk object "values"). Jadi: mulai dari query
  // string, lalu timpa/lengkapi dengan body JSON kalau ada.
  const url = new URL(req.url);
  const params: Record<string, any> = Object.fromEntries(url.searchParams.entries());

  if (req.method === "POST") {
    try {
      const body = await req.json();
      Object.assign(params, body);
    } catch {
      // Body kosong/bukan JSON valid -- lanjut pakai query string saja
    }
  }

  const action = params.action;

  try {
    if (AKSI_TERLINDUNGI.has(action)) {
      const sesi = await sesiGuru(params.token);
      if (!sesi) return json(SESI_HABIS);
      params.username = sesi.username;                 // identitas dari server, bukan dari klien
      if (params.values && typeof params.values === "object") params.values.Created_By = sesi.username;
    }
    switch (action) {
      case "login":
        return json(await loginUser(params.username, params.password));
      case "getMetadata":
        return json(await getMetadata());
      case "getData":
        return json(await getDataLayanan(params.sheetName, params.username));
      case "getDashboardStats":
        return json(await getDashboardStatsAll(params.username));
      case "askAI":
        return json(await askGeminiAI(params.prompt, params.targetField));
      case "saveData":
        return json(await saveData(params));
      case "updateData":
        return json(await updateData(params));
      case "deleteData":
        return json(await deleteData(params));
      default:
        return json({ status: "ready", message: "API SIAP BK (Supabase) Siap Digunakan. Gunakan endpoint yang benar." });
    }
  } catch (err) {
    return json({ status: "error", message: String(err) });
  }
});

// --- 1. LOGIN ---
async function loginUser(username: string, password: string) {
  if (!username || !password) return { status: "error", message: "Username atau Password salah!" };

  const guru = await loginGuruRpc(supabase, username, password);

  if (!guru) return { status: "error", message: "Username atau Password salah!" };

  return {
    status: "success",
    data: {
      username: guru.username,
      nama: guru.nama_guru,
      nip: guru.nip,
      status_id: guru.status_id || "NIP",
      role: guru.role,
      token: await buatToken(guru.username, password),
    },
  };
}

// --- 2. METADATA (Data Sekolah, Siswa, Pendekatan, Teknik, Aspek, dst sekaligus) ---
async function getMetadata() {
  const [sekolahRes, siswaRes, pendekatanRes, teknikRes, aspekRes, jenisRes, bentukRes, tahunRes] =
    await Promise.all([
      supabase.from("1_Data_Sekolah").select("*").eq("id", 1).maybeSingle(),
      supabase.from(SISWA_SHEET).select("*"),
      supabase.from("4_Ref_Pendekatan").select('"Nama_Pendekatan"'),
      supabase.from("5_Ref_Teknik").select('"Nama_Teknik"'),
      supabase.from("6_Ref_Aspek").select('"Nama_Aspek"'),
      supabase.from("23_Ref_Jenis_Pelanggaran").select('"Jenis_Pelanggaran"'),
      supabase.from("24_Ref_Bentuk_Pelanggaran").select('"Jenis_Pelanggaran","Bentuk_Pelanggaran"'),
      supabase.from("25_Ref_Tahun_Ajaran").select('"Daftar_Tahun_Ajaran"'),
    ]);

  const s = sekolahRes.data || {};
  const objSekolah = {
    pemerintah: s["Pemerintah"], instansi: s["Instansi"], nama: s["Nama_Sekolah"],
    judul_bk: s["Bimbingan_Konseling"], alamat: s["Alamat"], kepsek: s["Nama_Kepsek"],
    nip_kepsek: s["NIP_Kepsek"], tahun_ajar: s["Tahun_Ajaran_Aktif"], semester: s["Semester_Aktif"],
    logo_url: s["Logo_Sekolah_URL"], logo_kiri: s["Logo_Kiri_URL"], logo_kanan: s["Logo_Kanan_URL"],
      status_kepsek: s["Status_ID_Kepsek"], jabatan_kepsek: s["Jabatan_Kepsek"], jenis_kepala: s["Jenis_Kepala"],
      header3: s["Header_3"], alamat2: s["Alamat_2"],
  };

  // note+++ Bentuk sama persis seperti getMetadata() lama: {nisn, nama, kelamin, kelas}
  const dataSiswa = (siswaRes.data || []).map((r: any) => ({
    nisn: r["NISN"], nama: r["Nama_Siswa"], kelamin: r["Jenis_Kelamin"], kelas: r["Kelas"],
  }));

  const dataBentuk = (bentukRes.data || []).map((r: any) => ({
    Jenis_Pelanggaran: (r["Jenis_Pelanggaran"] ?? "").toString().trim(),
    Bentuk_Pelanggaran: (r["Bentuk_Pelanggaran"] ?? "").toString().trim(),
  })).filter((x: any) => x.Jenis_Pelanggaran || x.Bentuk_Pelanggaran);

  return {
    status: "success",
    sekolah: objSekolah,
    siswa: dataSiswa,
    pendekatan: (pendekatanRes.data || []).map((r: any) => r["Nama_Pendekatan"]).filter(Boolean),
    teknik: (teknikRes.data || []).map((r: any) => r["Nama_Teknik"]).filter(Boolean),
    aspek: (aspekRes.data || []).map((r: any) => r["Nama_Aspek"]).filter(Boolean),
    jenisPelanggaran: (jenisRes.data || []).map((r: any) => r["Jenis_Pelanggaran"]).filter(Boolean),
    bentukPelanggaran: dataBentuk,
    tahunAjar: (tahunRes.data || []).map((r: any) => r["Daftar_Tahun_Ajaran"]).filter(Boolean),
  };
}

// --- 3. GET DATA LAYANAN (per sheet, filter privasi by username) ---
async function readSheetForUser(sheetName: string, username: string) {
  if (!TABLE_STRUCTURE[sheetName]) return [];
  let q = supabase.from(sheetName).select("*").order("created_at", { ascending: false });
  if (!PUBLIC_SHEETS.includes(sheetName)) {
    q = q.eq("Created_By", username);
  }
  const { data, error } = await q;
  if (error) return [];
  return data || [];
}

async function getDataLayanan(sheetName: string, username: string) {
  if (!TABLE_STRUCTURE[sheetName]) return { status: "error", message: "Sheet tidak ditemukan" };
  return { status: "success", data: await readSheetForUser(sheetName, username) };
}

// --- 4. DASHBOARD STATS (semua sheet layanan sekaligus, 1x panggilan) ---
async function getDashboardStatsAll(username: string) {
  const entries = await Promise.all(
    DASHBOARD_SHEETS.map(async (sheetName) => [sheetName, await readSheetForUser(sheetName, username)] as const)
  );
  return { status: "success", data: Object.fromEntries(entries) };
}

// Sheet yang sekarang VIEW ke aplikasi Ruang Data Sekolah (read-only dari SIAP BK) --
// dipakai bersama oleh saveData/updateData/deleteData supaya tidak diulang 3x.
const READONLY_SHEETS: Record<string, string> = {
  "25_Ref_Tahun_Ajaran": "Tahun ajaran diatur di Ruang Data (menu Pengaturan), tidak bisa diubah dari sini.",
  [SEKOLAH_SHEET]: "Data sekolah/kop surat kini master-nya di aplikasi Ruang Data Sekolah (menu Pengaturan), tidak bisa diubah dari sini.",
  [GURU_SHEET]: "Akun Guru BK kini master-nya di aplikasi Ruang Data Sekolah, tidak bisa diubah dari sini.",
  [SISWA_SHEET]: "Data siswa kini master-nya di aplikasi Ruang Data Sekolah, tidak bisa diubah dari sini.",
};

// --- 5. SAVE / UPDATE / DELETE (generik berdasarkan TABLE_STRUCTURE, persis header Excel) ---
async function saveData(params: Record<string, any>) {
  const sheetName = params.sheetName;
  if (READONLY_SHEETS[sheetName]) {
    return { status: "error", message: READONLY_SHEETS[sheetName] };
  }
  const headers = TABLE_STRUCTURE[sheetName];
  if (!headers) return { status: "error", message: "Sheet tujuan tidak ditemukan." };

  const values = params.values || {};
  const row: Record<string, any> = {};
  for (const h of headers) {
    if (h === "ID_Unik") continue; // biar default gen_random_uuid() yang isi
    row[h] = values[h] !== undefined ? String(values[h]) : "";
  }
  if (!row["Created_By"]) return { status: "error", message: "Created_By wajib diisi." };

  const { error } = await supabase.from(sheetName).insert(row);
  if (error) return { status: "error", message: error.message };
  return { status: "success", message: "Data berhasil disimpan!" };
}

async function updateData(params: Record<string, any>) {
  const sheetName = params.sheetName;
  if (READONLY_SHEETS[sheetName]) {
    return { status: "error", message: READONLY_SHEETS[sheetName] };
  }
  const headers = TABLE_STRUCTURE[sheetName];
  if (!headers) return { status: "error", message: "Sheet tujuan tidak ditemukan." };

  const { data: existing } = await supabase.from(sheetName).select('"Created_By"').eq("ID_Unik", params.id).maybeSingle();
  if (!existing) return { status: "error", message: "ID Data tidak ditemukan" };
  if (existing["Created_By"] !== params.username) {
    return { status: "error", message: "Anda tidak berhak mengubah data ini." };
  }

  const values = params.values || {};
  const row: Record<string, any> = {};
  for (const h of headers) {
    if (h === "ID_Unik" || h === "Created_By") continue; // tidak boleh diubah, persis logika lama
    if (values[h] !== undefined) row[h] = String(values[h]);
  }

  const { error } = await supabase.from(sheetName).update(row).eq("ID_Unik", params.id);
  if (error) return { status: "error", message: error.message };
  return { status: "success", message: "Data berhasil diperbarui!" };
}

async function deleteData(params: Record<string, any>) {
  const sheetName = params.sheetName;
  if (READONLY_SHEETS[sheetName]) {
    return { status: "error", message: READONLY_SHEETS[sheetName] };
  }
  if (!TABLE_STRUCTURE[sheetName]) return { status: "error", message: "Sheet tujuan tidak ditemukan." };

  const { data: existing } = await supabase.from(sheetName).select('"Created_By"').eq("ID_Unik", params.id).maybeSingle();
  if (!existing) return { status: "error", message: "Data tidak ditemukan." };
  if (existing["Created_By"] !== params.username) {
    return { status: "error", message: "Anda tidak berhak menghapus data ini." };
  }

  const { error } = await supabase.from(sheetName).delete().eq("ID_Unik", params.id);
  if (error) return { status: "error", message: error.message };
  return { status: "success", message: "Data dihapus." };
}

// --- 6. ASISTEN AI (GEMINI) -- logika persis sama, hanya API key dipindah ke secret ---
async function askGeminiAI(prompt: string, targetField?: string) {
  if (!GEMINI_API_KEY) {
    return { status: "error", message: "GEMINI_API_KEY belum diset di Supabase secrets." };
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${GEMINI_API_KEY}`;

  const fieldName = targetField ? targetField.replace(/_/g, " ") : "Solusi atau Saran";
  const systemInstruction =
    "Kamu adalah Guru BK senior dan konselor pendidikan profesional di SMP. Gunakan bahasa Indonesia yang baku, empatik, pedagogis, dan profesional. Jangan berikan salam pembuka/penutup, jangan gunakan format markdown bintang tebal.\n\n" +
    `TUGAS UTAMA:\nBerdasarkan Konteks/Masalah Siswa di bawah ini, berikan HANYA rumusan untuk mengisi kolom administrasi '${fieldName}'.\n` +
    "Aturan Ketat:\n" +
    `1. Jawab langsung to the point berupa poin-poin yang relevan HANYA dengan '${fieldName}'.\n` +
    `2. DILARANG KERAS membahas analisis, kronologi, atau bagian lain jika tidak diminta oleh judul kolom '${fieldName}'.\n` +
    "3. Buat kalimatnya siap di-copy-paste ke laporan administrasi resmi.";

  const payload = {
    contents: [{ parts: [{ text: `${systemInstruction}\n\nKonteks/Masalah Siswa:\n${prompt}` }] }],
  };

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();

    if (data.error) return { status: "error", message: "Google API Error: " + data.error.message };
    if (data.candidates?.length > 0) {
      return { status: "success", data: data.candidates[0].content.parts[0].text.trim() };
    }
    return { status: "error", message: "AI gagal menemukan jawaban. Coba perjelas masalahnya." };
  } catch (e) {
    return { status: "error", message: "Koneksi ke server AI terputus: " + String(e) };
  }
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