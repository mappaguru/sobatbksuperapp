// supabase/functions/aum-api/index.ts
//
// Pengganti doGet()/doPost() di BACKEND.js (Apps Script) untuk aplikasi
// CBT SOBAT BK / AUM. Kontrak input/output SENGAJA dibuat identik:
//   - action & sheet lewat query string (persis cara fetchAPI() di
//     script.js membangun URL-nya)
//   - payload lewat body JSON untuk create/update/delete/submit_ujian/
//     save_program_semester
//   - balasan { status: 200|400|404|500, message, data } (BUKAN
//     "success"/"error" seperti biodata-api, karena script.js AUM
//     mengecek `result.status !== 200`)
// Jadi script.js TIDAK PERLU diubah sama sekali, cukup ganti API_URL.
//
// PENTING -- inti permintaan migrasi ini:
// Sheet "Sekolah", "Guru", "Siswa", "Tahun Ajaran" TIDAK py tabel sendiri
// di sini. Semuanya dibaca read-only dari view aum.v_sekolah / v_guru /
// v_siswa / v_tahun_ajaran (lihat 10_views_shared_AUM.sql), yang aslinya
// bersumber dari schema biodata_siswa. Kalau ada yang mencoba create/
// update/delete ke 4 sheet itu lewat sini, ditolak dengan pesan jelas.
//
// Deploy:
//   supabase functions deploy aum-api --no-verify-jwt

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// ===== Penjaga sesi (jangan dihapus) =====
// Penjaga sesi bersama. Butuh SQL 15_sesi_token.sql.
const dbSesi = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { db: { schema: "biodata_siswa" } });
const HDR_SESI = "authorization, x-client-info, apikey, content-type, x-sesi, x-token";
type InfoSesi = { action: string; method: string; sheet: string };

function layani(
  login: string,                         // nama aksi login guru
  wajibGuru: (i: InfoSesi) => boolean,       // aksi mana yang wajib sesi guru
  handler: (req: Request) => Promise<Response>,
  siswa?: (req: Request, i: InfoSesi, token: string) => Promise<Response | null>,
) {
  Deno.serve(async (req) => {
    const q = new URL(req.url).searchParams;
    let body: any = {};
    if (req.method === "POST") { try { body = await req.clone().json(); } catch { /* kosong */ } }
    // gabungan yang sama dipakai untuk memeriksa: query + body
    const all = { ...Object.fromEntries(q), ...body };
    const actions = [q.get("action"), body?.action].filter(Boolean) as string[];
    const sheets = [q.get("sheet"), q.get("sheetName"), body?.sheet, body?.sheetName].filter(Boolean) as string[];
    const perlu = req.method !== "OPTIONS" && (actions.length ? actions : [""]).some((action) =>
      (sheets.length ? sheets : [""]).some((sheet) => wajibGuru({ action, sheet, method: req.method })));

    const balas = (data: unknown, res?: Response) => {
      const h = new Headers(res?.headers);
      h.set("Access-Control-Allow-Origin", "*");
      h.set("Access-Control-Allow-Headers", HDR_SESI);
      h.set("Content-Type", "application/json");
      return new Response(JSON.stringify(data), { status: res?.status ?? 200, headers: h });
    };

    if (perlu) {
      const { data, error } = await dbSesi.rpc("sesi_info", { p_token: req.headers.get("x-sesi") ?? "" });
      if (error || data?.[0]?.tipe !== "guru") {
        const izin = await siswa?.(req, { action: actions[0] ?? "", sheet: sheets[0] ?? "", method: req.method }, req.headers.get("x-token") ?? "");
        if (izin) return izin;
        return balas({ status: "error", success: false, code: "SESI_HABIS", message: "Sesi berakhir. Silakan logout lalu login ulang." });
      }
    }

    const res = await handler(req);
    if (req.method === "OPTIONS") {
      const h = new Headers(res.headers);
      h.set("Access-Control-Allow-Headers", HDR_SESI);
      return new Response("ok", { headers: h });
    }
    if (actions.includes(login) && res.ok) {
      const j = await res.clone().json().catch(() => null);
      if (j && j.status !== "error" && j.success !== false) {
        const p = all.payload ?? all;
        // password diverifikasi ulang di database sebelum token dibuat
        const { data } = await dbSesi.rpc("login_guru", { p_username: p.username ?? "", p_password: p.password ?? "" });
        if (data?.[0]) {
          const { data: token } = await dbSesi.rpc("buat_sso_token", { p_username: data[0].username });
          return balas({ ...j, sesi_token: token }, res);
        }
      }
    }
    return res;
  });
}
// ===== akhir penjaga sesi =====

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const API_KEY = Deno.env.get("AUM_API_KEY") ?? "SobatBK16_Secret"; // samakan dgn API_KEY lama, atau set via env

// service_role -> bypass RLS otomatis, setara akses penuh Apps Script ke Spreadsheet-nya.
// Default schema 'aum', tapi view v_sekolah/v_guru/v_siswa/v_tahun_ajaran di schema
// ini sudah "menembus" ke biodata_siswa, jadi 1 client ini cukup untuk semuanya.
const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  db: { schema: "aum" },
});

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function responseJSON(status: number, message: string, data: unknown) {
  return new Response(JSON.stringify({ status, message, data }), {
    status: 200, // HTTP-nya tetap 200 spy fetch() di frontend tidak melempar sebelum sempat baca body, sesuai perilaku Apps Script lama
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

// ------------------------------------------------------------
// PETA "SHEET" -> TABEL/VIEW ASLI (pengganti SHEET_SCHEMAS di BACKEND.js)
// headers: urutan & nama kolom PERSIS seperti dulu di Google Sheet, dipakai
// untuk terjemahan otomatis PascalCase (frontend) <-> snake_case (Postgres).
// Karena header lama sudah pakai underscore antar kata, cukup .toLowerCase().
// readonly: true -> sumber datanya biodata_siswa, tidak boleh ditulis dari sini.
// ------------------------------------------------------------
type SheetConfig = { table: string; headers: string[]; readonly?: boolean };

const SHEET_MAP: Record<string, SheetConfig> = {
  "Sekolah": {
    table: "v_sekolah",
    headers: ["Pemerintah", "Instansi", "Nama_Sekolah", "Nama_BK", "Alamat", "Logo_Kiri", "Logo_Kanan", "Nama_Kepsek", "NIP_Kepsek"],
    readonly: true,
  },
  "Guru": {
    table: "v_guru",
    headers: ["Username", "Nama_Guru", "NIP"],   // Password TIDAK dikirim ke browser
    readonly: true,
  },
  "Siswa": {
    table: "v_siswa",
    headers: ["ID_Siswa", "Nama_Siswa", "Jenis_Kelamin", "Kelas", "ID_Tingkat"],
    readonly: true,
  },
  "Tahun Ajaran": {
    table: "v_tahun_ajaran",
    headers: ["ID_Tahun", "Nama_Tahun", "Status"],
    readonly: true,
  },
  "Jenjang": { table: "jenjang", headers: ["ID_Jenjang", "Nama_Jenjang"] },
  "Tingkat Kelas": { table: "tingkat_kelas", headers: ["ID_Tingkat", "Nama_Tingkat", "ID_Jenjang"] },
  "Bidang": { table: "bidang", headers: ["ID_Bidang", "Nama_Bidang"] },
  "Bidang Tes": { table: "bidang_tes", headers: ["ID_Bidang_Tes", "Nama_Bidang_Tes", "ID_Bidang"] },
  "Token Kelas": { table: "token_kelas", headers: ["Token", "Nama_Kelas", "ID_Tingkat", "ID_Jenjang", "ID_Tahun", "Status"] },
  "Bank Soal": { table: "bank_soal", headers: ["ID_Soal", "ID_Bidang_Tes", "ID_Tingkat", "Teks_Soal", "Opsi_Jawaban"] },
  "Log Jawaban": { table: "log_jawaban", headers: ["ID_Log", "ID_Tahun", "ID_Tingkat", "ID_Siswa", "Data_Jawaban", "Timestamp"] },
  "Hasil Skoring": { table: "hasil_skoring", headers: ["ID_Hasil", "ID_Siswa", "ID_Tahun", "ID_Tingkat", "Skor_Akhir", "Rekomendasi", "Timestamp"] },
  "Program Layanan": {
    table: "program_layanan",
    headers: ["ID_Layanan", "ID_Bidang_Tes", "ID_Tingkat", "Kategori", "Strategi_Layanan", "Topik_Materi", "Tujuan_Layanan", "Metode", "Media", "Evaluasi"],
  },
  "Log Login Guru": { table: "log_login_guru", headers: ["ID_Log", "Username", "Waktu_Login", "Aktivitas"] },
  "Program Semester": {
    table: "program_semester",
    headers: [
      "ID_Program", "ID_Tingkat", "ID_Tahun", "Komponen", "Kegiatan", "Topik", "ID_Bidang_Tes",
      "Jul", "Agu", "Sep", "Okt", "Nov", "Des", "Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Timestamp_Edit",
    ],
  },
  "Dasar Hukum": { table: "dasar_hukum", headers: ["ID_DH", "Nomor", "Uraian"] },
  "Visi Misi BK": { table: "visi_misi_bk", headers: ["ID_VM", "Visi", "Misi_1", "Misi_2", "Misi_3", "Misi_4", "Misi_5", "Tujuan"] },
};

function toRow(headers: string[], obj: Record<string, unknown>) {
  const row: Record<string, unknown> = {};
  const known = new Set(headers.map((h) => h.toLowerCase()));
  for (const [key, val] of Object.entries(obj)) {
    const col = key.toLowerCase();
    if (known.has(col)) row[col] = val;
  }
  return row;
}
function fromRow(headers: string[], row: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  const colToHeader: Record<string, string> = {};
  headers.forEach((h) => (colToHeader[h.toLowerCase()] = h));
  for (const [col, val] of Object.entries(row)) {
    out[colToHeader[col] ?? col] = val;
  }
  return out;
}

layani("login_guru", (i) => i.action !== "login_guru", async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  const url = new URL(req.url);
  const key = url.searchParams.get("api_key");
  if (key !== API_KEY) return responseJSON(401, "Unauthorized: API Key salah atau tidak ditemukan.", null);

  const action = url.searchParams.get("action");

  try {
    // ACTION: READ (GET, tapi tetap dicek lewat query string spy sama seperti Apps Script)
    if (action === "read") {
      const sheet = url.searchParams.get("sheet") ?? "";
      return await readData(sheet);
    }

    if (req.method === "POST") {
      let payload: Record<string, any> = {};
      try {
        payload = await req.json();
      } catch {
        return responseJSON(400, "Bad Request: Format JSON tidak valid.", null);
      }

      if (action === "login_guru") {
        const g = await loginGuruRpc(supabase, payload.username, payload.password);
        return g
          ? responseJSON(200, "Login berhasil.", { Username: g.username, Nama_Guru: g.nama_guru, NIP: g.nip })
          : responseJSON(401, "Username atau Kata Sandi Salah.", null);
      }
      if (action === "create") return await createData(payload.sheet, payload.data);
      if (action === "update") return await updateData(payload.sheet, payload.id_column, payload.id_value, payload.data);
      if (action === "delete") return await deleteData(payload.sheet, payload.id_column, payload.id_value);
      if (action === "bulk_create") return await bulkCreateData(payload.sheet, payload.rows);
      if (action === "submit_ujian") return await submitUjian(payload);
      if (action === "save_program_semester") return await saveProgramSemester(payload);
    }

    return responseJSON(400, "Bad Request: Action tidak dikenali.", null);
  } catch (error) {
    return responseJSON(500, "Internal Server Error: " + (error as Error).message, null);
  }
}, aksesSiswa);

// ==========================================
// READ
// ==========================================
async function readData(sheetName: string) {
  const cfg = SHEET_MAP[sheetName];
  if (!cfg) return responseJSON(404, `Sheet '${sheetName}' tidak ditemukan.`, null);

  const { data, error } = await supabase.from(cfg.table).select("*");
  if (error) return responseJSON(500, error.message, null);
  if (!data || data.length === 0) return responseJSON(200, "Data kosong.", []);

  const out = data.map((row: Record<string, unknown>) => fromRow(cfg.headers, row));
  return responseJSON(200, "Data berhasil ditarik.", out);
}

// ==========================================
// CREATE / UPDATE / DELETE (generik, sheet-agnostic -- persis pola lama)
// ==========================================
async function createData(sheetName: string, dataObj: Record<string, any>) {
  const cfg = SHEET_MAP[sheetName];
  if (!cfg) return responseJSON(404, `Sheet '${sheetName}' tidak ditemukan.`, null);
  if (cfg.readonly) {
    return responseJSON(400, `Data '${sheetName}' dikelola dari aplikasi Ruang Data Sekolah, tidak bisa diubah dari AUM.`, null);
  }

  const row = toRow(cfg.headers, dataObj ?? {});
  const { error } = await supabase.from(cfg.table).insert(row);
  if (error) return responseJSON(500, error.message, null);
  return responseJSON(200, "Data baru berhasil ditambahkan.", dataObj);
}

// Import massal (dari Excel/paste di frontend) -- baris demi baris supaya
// error 1 baris tidak menggagalkan semuanya, dan admin tahu persis baris
// mana yang gagal.
async function bulkCreateData(sheetName: string, rows: Record<string, any>[]) {
  const cfg = SHEET_MAP[sheetName];
  if (!cfg) return responseJSON(404, `Sheet '${sheetName}' tidak ditemukan.`, null);
  if (cfg.readonly) {
    return responseJSON(400, `Data '${sheetName}' dikelola dari aplikasi Ruang Data Sekolah, tidak bisa diubah dari AUM.`, null);
  }
  if (!Array.isArray(rows) || !rows.length) return responseJSON(400, "Data import kosong atau tidak valid.", null);
  if (rows.length > 1000) return responseJSON(400, "Maksimal 1000 baris per proses import.", null);

  let inserted = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = toRow(cfg.headers, rows[i] ?? {});
    if (!Object.keys(row).length) { skipped++; errors.push(`Baris ${i + 2}: kosong/kolom tidak dikenali`); continue; }
    const { error } = await supabase.from(cfg.table).insert(row);
    if (error) { skipped++; errors.push(`Baris ${i + 2}: ${error.message}`); }
    else inserted++;
  }

  return responseJSON(200, `${inserted} baris berhasil diimpor, ${skipped} dilewati.`, { inserted, skipped, errors: errors.slice(0, 50) });
}

async function updateData(sheetName: string, idColumn: string, idValue: unknown, dataObj: Record<string, any>) {
  const cfg = SHEET_MAP[sheetName];
  if (!cfg) return responseJSON(404, `Sheet '${sheetName}' tidak ditemukan.`, null);
  if (cfg.readonly) {
    return responseJSON(400, `Data '${sheetName}' dikelola dari aplikasi Ruang Data Sekolah, tidak bisa diubah dari AUM.`, null);
  }
  if (!idColumn) return responseJSON(400, "Kolom identitas wajib diisi.", null);

  const col = idColumn.toLowerCase();
  const row = toRow(cfg.headers, dataObj ?? {});
  const { error, count } = await supabase.from(cfg.table).update(row, { count: "exact" }).eq(col, idValue);
  if (error) return responseJSON(500, error.message, null);
  if (!count) return responseJSON(404, `Data identitas ${idValue} tidak ditemukan.`, null);
  return responseJSON(200, "Data berhasil diperbarui.", dataObj);
}

async function deleteData(sheetName: string, idColumn: string, idValue: unknown) {
  const cfg = SHEET_MAP[sheetName];
  if (!cfg) return responseJSON(404, `Sheet '${sheetName}' tidak ditemukan.`, null);
  if (cfg.readonly) {
    return responseJSON(400, `Data '${sheetName}' dikelola dari aplikasi Ruang Data Sekolah, tidak bisa diubah dari AUM.`, null);
  }
  if (!idColumn) return responseJSON(400, "Kolom identitas wajib diisi.", null);

  const col = idColumn.toLowerCase();
  const { error, count } = await supabase.from(cfg.table).delete({ count: "exact" }).eq(col, idValue);
  if (error) return responseJSON(500, error.message, null);
  if (!count) return responseJSON(404, `Data dengan ${idColumn} = ${idValue} tidak ditemukan.`, null);
  return responseJSON(200, `Data identitas ${idValue} berhasil dihapus.`, null);
}

// ==========================================
// SUBMIT UJIAN (batch: log_jawaban + hasil_skoring)
// id_siswa = NISN, otomatis tervalidasi lewat foreign key ke
// biodata_siswa.siswa(nisn) -- kalau NISN tidak terdaftar, insert gagal.
// ==========================================
async function submitUjian(payload: Record<string, any>) {
  const lj = payload.log_jawaban;
  const hs = payload.hasil_skoring;

  if (lj) {
    const row: Record<string, unknown> = {
      id_tahun: lj.ID_Tahun || null,
      id_tingkat: lj.ID_Tingkat || null,
      id_siswa: lj.ID_Siswa || null,
      data_jawaban: lj.Data_Jawaban || "",
    };
    if (lj.ID_Log) row.id_log = lj.ID_Log;
    const { error } = await supabase.from("log_jawaban").insert(row);
    if (error) return responseJSON(500, "Gagal menyimpan log jawaban: " + error.message, null);
  }

  if (hs) {
    const row: Record<string, unknown> = {
      id_siswa: hs.ID_Siswa || null,
      id_tahun: hs.ID_Tahun || null,
      id_tingkat: hs.ID_Tingkat || null,
      skor_akhir: hs.Skor_Akhir || "",
      rekomendasi: hs.Rekomendasi || "",
    };
    if (hs.ID_Hasil) row.id_hasil = hs.ID_Hasil;
    // upsert: 1 siswa cuma boleh 1 hasil per tahun ajaran (lihat uq_hasil_skoring_siswa_tahun)
    const { error } = await supabase.from("hasil_skoring").upsert(row, { onConflict: "id_siswa,id_tahun" });
    if (error) return responseJSON(500, "Gagal menyimpan hasil skoring: " + error.message, null);
  }

  return responseJSON(200, "Sinkronisasi batch pengerjaan instrumen CBT berhasil direkam sekaligus ke server.", null);
}

// ==========================================
// SAVE PROGRAM SEMESTER (upsert per baris, key: tingkat+tahun+komponen+kegiatan)
// ==========================================
async function saveProgramSemester(payload: Record<string, any>) {
  const idTingkat = payload.ID_Tingkat;
  const idTahun = payload.ID_Tahun;
  const rows: Record<string, any>[] = payload.rows || [];

  if (!idTingkat || !idTahun || rows.length === 0) {
    return responseJSON(400, "Data tidak lengkap.", null);
  }

  const cfg = SHEET_MAP["Program Semester"];
  const dbRows = rows.map((r) => ({
    ...toRow(cfg.headers, r),
    id_tingkat: idTingkat,
    id_tahun: idTahun,
    timestamp_edit: new Date().toISOString(),
  }));

  const { error } = await supabase
    .from("program_semester")
    .upsert(dbRows, { onConflict: "id_tingkat,id_tahun,komponen,kegiatan" });

  if (error) return responseJSON(500, "Gagal menyimpan program: " + error.message, null);
  return responseJSON(200, `${rows.length} baris program berhasil disimpan.`, null);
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

// Siswa: hanya dengan token kelas yang diaktifkan guru, dan hanya data kelasnya.
async function aksesSiswa(req: Request, i: { action: string }, token: string) {
  const q = new URL(req.url).searchParams;
  const action = q.get("action"), sheet = q.get("sheet") ?? "";
  const isi = async (nama: string): Promise<any[]> => (await (await readData(nama)).json()).data ?? [];
  const kelas = token ? (await isi("Token Kelas")).find((t) => String(t.Token).toUpperCase() === token.toUpperCase() && t.Status === "Aktif") : null;
  if (action === "submit_ujian" && i.action === action) {
    if (!kelas) return null;
    const p = await req.clone().json();
    const boleh = (await isi("Siswa")).some((s) => s.ID_Siswa === p.log_jawaban?.ID_Siswa && s.ID_Siswa === p.hasil_skoring?.ID_Siswa && s.Kelas === kelas.Nama_Kelas);
    return boleh ? await submitUjian(p) : null;
  }
  if (action !== "read" || i.action !== "read") return null;
  if (["Guru", "Log Jawaban", "Log Login Guru"].includes(sheet)) return null;
  if (!kelas && sheet !== "Token Kelas") return null;
  let data = await isi(sheet);
  if (sheet === "Token Kelas") data = kelas ? [kelas] : data.map((t) => ({ ...t, Token: "" }));
  if (sheet === "Siswa") data = data.filter((s) => s.Kelas === kelas.Nama_Kelas);
  if (sheet === "Hasil Skoring") data = data.map((h) => ({ ID_Siswa: h.ID_Siswa, ID_Tahun: h.ID_Tahun, ID_Tingkat: h.ID_Tingkat }));
  return responseJSON(200, "OK", data);
}
