// supabase/functions/rplbk-api/index.ts
//
// Pengganti doGet()/doPost() di BACKEND.js (Apps Script) untuk aplikasi
// Generator RPLBK AI (aplikasi ke-6). Kontrak SENGAJA dibuat identik
// dengan yang lama:
//   POST { action:"login", username, password }
//   POST { action:"getInitialData" }
//   POST { action:"generateRPLBK", data: {...} }
//   POST { action:"getHistory" }
//   POST { action:"getTopicRecommendations", data: {...} }
//   POST { action:"deleteRPLBK", id }
// supaya script.js TIDAK PERLU diubah sama sekali, cukup ganti API_URL.
//
// PENTING -- pola INDUK:
// "DATA_SEKOLAH" dan "DATA_GURU" TIDAK punya tabel sendiri di schema
// rplbk. Dari BACKEND.js, keduanya cuma pernah dibaca (loginUser &
// getInitialData), tidak pernah ditulis dari app ini -- jadi di sini
// diracik on-the-fly dari schema biodata_siswa (guru, config), yang
// berarti data guru & data sekolah tetap 1 sumber kebenaran: dikelola
// lewat app Ruang Data Sekolah, bukan didobel-input di app ini.
//
// PENTING -- KEAMANAN:
// GEMINI_API_KEY yang dulu di-hardcode langsung di BACKEND.js (dan
// akan terlihat siapa saja yang buka source-nya) di sini WAJIB
// disimpan sebagai Secret, BUKAN ditulis langsung di kode:
//   supabase secrets set GEMINI_API_KEY=xxxxxxxx --project-ref <ref>
//
// Deploy:
//   supabase functions deploy rplbk-api --no-verify-jwt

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
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY")!;
const GEMINI_MODEL = "gemini-3.1-flash-lite"; // sama dgn BACKEND.js lama

// Default schema rplbk (tabel milik app ini).
const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  db: { schema: "rplbk" },
});
// Akses baca ke schema INDUK biodata_siswa (guru, config).
// service_role otomatis bypass RLS, dan sudah di-grant penuh lewat
// 2_IZIN_JALAN.sql yang lama -- tidak perlu grant tambahan.
const induk = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  db: { schema: "biodata_siswa" },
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

// ============================================================
// SEKOLAH & GURU DARI INDUK (biodata_siswa) -- read-only
// ============================================================

// --- login: dulu loginUser() baca sheet DATA_GURU ---
async function loginUser(username: string, password: string) {
  const data = await loginGuruRpc(induk, username, password);
  if (!data) return { status: "failed", message: "Username atau Password salah" };
  return { status: "success", nama: data.nama_guru, nip: data.nip, role: "Guru BK" };
}

// --- getInitialData: dulu baca baris ke-2 sheet DATA_SEKOLAH ---
async function getInitialData() {
  const { data, error } = await induk.from("config").select("key, value");
  if (error) throw error;
  const cfg: Record<string, string> = {};
  for (const row of data ?? []) cfg[row.key] = row.value ?? "";

  return {
    status: "success",
    sekolah: {
      pemerintah: cfg.HEADER_1 ?? "",
      instansi: cfg.HEADER_2 ?? "",
      nama: cfg.NAMA_SEKOLAH ?? "",
      unit: cfg.BIMBINGAN_KONSELING ?? "Bimbingan dan Konseling",
      alamat: cfg.ALAMAT ?? "",
      kepsek: cfg.KEPSEK_NAMA ?? "",
      nip_kepsek: cfg.KEPSEK_ID_NUMBER ?? "",
      logo_kiri: cfg.LOGO_KIRI ?? "",
      logo_kanan: cfg.LOGO_KANAN ?? "",
    },
  };
}

// ============================================================
// SHEET LOKAL (schema rplbk)
// ============================================================

async function getHistoryRPL() {
  const { data, error } = await db
    .from("database_rplbk")
    .select("id_rpl, waktu_isi, guru_pembuat, tahun_ajaran, semester, topik, kelas, durasi, dimensi, json_data")
    .order("id", { ascending: false }); // terbaru dulu, sama seperti perilaku lama
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id_rpl,
    tanggal: r.waktu_isi,
    guru: r.guru_pembuat,
    tahun: r.tahun_ajaran,
    semester: r.semester,
    topik: r.topik,
    kelas: r.kelas,
    durasi: r.durasi,
    dimensi: r.dimensi,
    json: r.json_data,
  }));
}

async function deleteRPLBK(id: string) {
  if (!id) return { status: "error", message: "ID tidak valid" };
  const { data, error } = await db.from("database_rplbk").delete().eq("id_rpl", id).select("id_rpl");
  if (error) throw error;
  if (!data || data.length === 0) return { status: "error", message: "Data tidak ditemukan" };
  return { status: "success", message: "Data berhasil dihapus" };
}

// ============================================================
// GEMINI AI
// ============================================================

async function callGemini(prompt: string) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;
  const payload = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { response_mime_type: "application/json" },
  };
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const jsonResult = await res.json();
  if (!jsonResult.candidates) throw new Error("Gagal generate konten AI");
  return JSON.parse(jsonResult.candidates[0].content.parts[0].text);
}

async function getTopicRecommendations(data: Record<string, any>) {
  const prompt = `
    Berikan 5 ide topik layanan BK yang menarik, relevan, dan psikologis untuk siswa ${data.kelas} di Semester ${data.semester}.
    Output hanya JSON array string sederhana. Contoh: ["Topik 1", "Topik 2"]
  `;
  try {
    const topics = await callGemini(prompt);
    return { status: "success", data: topics };
  } catch (e) {
    return { status: "error", message: String((e as Error)?.message ?? e) };
  }
}

// Prompt WAJIB sama persis dengan BACKEND.js lama supaya hasil AI konsisten.
function buildRplbkPrompt(data: Record<string, any>) {
  return `
    Bertindaklah sebagai Konselor Profesional dan Ahli Penyusun Modul Bimbingan dan Konseling. Buat RPLBK Lengkap & LKPD sesuai Kurikulum Merdeka, pendekatan Pembelajaran Mendalam (Deep Learning) dengan 3 PRINSIP: Berkesadaran (mindful), Bermakna (meaningful), Menggembirakan (joyful); dan 3 PENGALAMAN BELAJAR: Memahami, Mengaplikasi, Merefleksi.
    Topik: ${data.topik}
    Sasaran: ${data.kelas}

    ACUAN:
    1. Fase Perkembangan: Tentukan "fase" siswa (A, B, C, D, E, atau F) berdasarkan Kelas sasaran.

    2. ARKA (Langkah Kegiatan) — WAJIB mengacu eksplisit ke kerangka Pembelajaran Mendalam. Untuk SETIAP tahap (aktifitas, refleksi, konsep, aplikasi), tentukan:
       - "prinsip": pilih SATU dari (Berkesadaran / Bermakna / Menggembirakan) yang PALING dominan di tahap tsb.
       - "pengalaman_belajar": pilih SATU dari (Memahami / Mengaplikasi / Merefleksi) yang paling sesuai peran tahap tsb dalam proses belajar siswa.
       - "langkah": array berisi kegiatan yang SANGAT DETAIL, PRAKTIS, dan BERBOBOT, ditulis sebagai poin bernomor ("1. ...", "2. ...", dst — jangan digabung jadi satu paragraf panjang). Jelaskan spesifik apa yang diucapkan/dilakukan Guru BK dan ekspektasi respon siswa pada tiap poin. Tahap boleh berisi banyak poin (minimal 5-8 poin per tahap) agar benar-benar lengkap dan siap pakai, tidak perlu diringkas.
       Detail per tahap:
       - AKTIFITAS (Pendahuluan): mulai dari salam, doa, presensi, apersepsi. WAJIB sertakan 1 poin berisi judul & cara main Ice Breaking singkat (5 menit) yang relevan dengan topik agar suasana menggembirakan.
       - REFLEKSI: minimal 2 pertanyaan pemantik yang merangsang nalar kritis siswa tentang topik, ditulis sebagai poin.
       - KONSEP: langkah penyampaian materi (brainstorming, ceramah interaktif, diskusi, dll) secara bertahap. WAJIB sertakan 1 poin Ice Breaking (5 menit) kedua yang relevan dengan tahap Konsep.
       - APLIKASI (Penutup): bentuk kegiatan simulasi/penugasan/komitmen tindakan nyata siswa, ditutup dengan poin salam penutup kegiatan.

    3. Capaian dan Aspek Perkembangan: Analisis topik dan kelas, buat spesifik: 1) Aspek perkembangan sesuai fase, 2) Deskripsi Capaian Layanan, dan 3) Internalisasi Tujuan (Pengenalan, Akomodasi, Tindakan).

    4. Diferensiasi Pembelajaran: Jelaskan secara singkat dan aplikatif strategi untuk tipe Visual, Auditori, dan Kinestetik dalam 1 paragraf padat.

    5. Penguatan 7 Jurus BK Hebat: Pilih MAKSIMAL 2 dari 7 Jurus (Kenali Potensi, Kelola Emosi, Tumbuhkan Resiliensi, Jaga Konsistensi, Jalin Koneksi, Bangun Kolaborasi, Menata Situasi) yang paling relevan dengan materi ini. Untuk MASING-MASING jurus terpilih, jelaskan LENGKAP dalam 4 bagian:
       - "nama": nama jurus.
       - "definisi": 1-2 kalimat definisi/inti jurus tersebut.
       - "implementasi": penjelasan konkret dan spesifik cara jurus ini diterapkan nyata di kegiatan layanan ini (kaitkan dengan langkah ARKA di atas).
       - "manfaat": dampak/manfaat yang diharapkan bagi siswa dari penerapan jurus ini.

    6. Metode: Metode dan Teknik Layanan harus spesifik (misal: Project Based, Diskusi Kelompok, dll) dan sesuai topik.

    7. Media & Alat: Media dan Alat harus jelas dan sesuai topik (misal: PPT Interaktif, Video pendek, Sticky Notes).

    8. Materi Layanan: Buatlah materi yang KOMPREHENSIF, MENDALAM, dan BERBOBOT. TIDAK PERLU dibatasi satu halaman — boleh panjang dan lebih dari satu halaman jika topiknya memang butuh penjelasan mendalam, yang penting terstruktur rapi per sub-judul. Susun dalam beberapa sub-judul ("materi_layanan" berupa array, boleh lebih dari 3 sub-judul jika perlu) dengan paragraf deskriptif yang mengalir. Gunakan bahasa formal profesional (seperti tulisan Guru BK berpengalaman yang siap dibaca Pengawas/Kepsek). Sertakan minimal 1 studi kasus atau contoh situasi nyata di kalangan siswa. Cantumkan "Sumber Referensi Terbaru:" di bagian akhir materi.

    9. LKPD: Buat 3 pertanyaan reflektif mendalam untuk siswa yang menyentuh ranah afektif.

    10. Tindak Lanjut: Buat 3-4 poin rencana tindak lanjut (follow up) pasca layanan yang konkret.

    11. Ringkasan Evaluasi: Buat MAKSIMAL 5 poin ringkasan "proses" dan 5 poin "hasil".

    12. Instrumen Angket: Buat TEPAT 10 pernyataan detail untuk "angket_proses" (Diisi oleh Guru BK) dan TEPAT 10 pernyataan untuk "angket_hasil" (Diisi oleh siswa).

    JSON Template Wajib (Jangan ubah key, jangan ubah tipe data):
    {
      "fase": "Fase ...",
      "capaian_dan_aspek": {
        "aspek_perkembangan": "",
        "capaian_layanan": "",
        "internalisasi": { "pengenalan": "", "akomodasi": "", "tindakan": "" }
      },
      "metode": "", "media_alat": "",
      "diferensiasi_layanan": "",
      "tujuh_jurus_bk": [
        { "nama": "", "definisi": "", "implementasi": "", "manfaat": "" },
        { "nama": "", "definisi": "", "implementasi": "", "manfaat": "" }
      ],
      "langkah_arka": {
        "aktifitas": { "prinsip": "Menggembirakan", "pengalaman_belajar": "Memahami", "langkah": ["1. ...", "2. ..."] },
        "refleksi": { "prinsip": "Berkesadaran", "pengalaman_belajar": "Merefleksi", "langkah": ["1. ...", "2. ..."] },
        "konsep": { "prinsip": "Bermakna", "pengalaman_belajar": "Memahami", "langkah": ["1. ...", "2. ..."] },
        "aplikasi": { "prinsip": "Bermakna", "pengalaman_belajar": "Mengaplikasi", "langkah": ["1. ...", "2. ..."] }
      },
      "materi_layanan": [{"judul": "Sub Judul", "isi": "Penjelasan detail..."}],
      "evaluasi": { "proses": ["Poin 1", "Poin 2", "Poin 3", "Poin 4", "Poin 5"], "hasil": ["Poin 1", "Poin 2", "Poin 3", "Poin 4", "Poin 5"] },
      "tindak_lanjut": ["Poin 1", "Poin 2"],
      "lkpd": { 
         "judul": "Judul Menarik", 
         "petunjuk": "Kalimat instruksi pengerjaan...", 
         "soal": ["Pertanyaan refleksi 1", "Pertanyaan 2"] 
      },
      "angket_proses": ["Pernyataan 1", "Pernyataan 2", "Pernyataan 3", "Pernyataan 4", "Pernyataan 5", "Pernyataan 6", "Pernyataan 7", "Pernyataan 8", "Pernyataan 9", "Pernyataan 10"],
      "angket_hasil": ["Pernyataan 1", "Pernyataan 2", "Pernyataan 3", "Pernyataan 4", "Pernyataan 5", "Pernyataan 6", "Pernyataan 7", "Pernyataan 8", "Pernyataan 9", "Pernyataan 10"]
    }
  `;
}

async function generateRPLBK(data: Record<string, any>) {
  try {
    const prompt = buildRplbkPrompt(data);
    const parsedRPL = await callGemini(prompt);

    // MERGE: Masukkan data input (Tempat, Rasional, dll dari Frontend) ke dalam JSON
    // agar bisa di-reuse lengkap -- sama seperti fullData di BACKEND.js lama.
    const fullData = { ...parsedRPL, ...data };

    const row = {
      id_rpl: "RPL-" + Date.now(),
      guru_pembuat: data.guruNama ?? "",
      tahun_ajaran: data.tahun ?? "",
      semester: data.semester ?? "",
      topik: data.topik ?? "",
      kelas: String(data.kelas ?? ""), // dipaksa Teks, setara setNumberFormat('@') dulu
      durasi: data.durasi ?? "",
      dimensi: Array.isArray(data.dimensi) ? data.dimensi.join(", ") : (data.dimensi ?? ""),
      karakteristik: Array.isArray(data.karakteristik) ? data.karakteristik.join(", ") : (data.karakteristik ?? ""),
      json_data: fullData,
    };

    const { error } = await db.from("database_rplbk").insert(row);
    if (error) throw error;

    return { status: "success", data: parsedRPL };
  } catch (e) {
    return { status: "error", message: String((e as Error)?.message ?? e) };
  }
}

// ============================================================
// SERVER
// ============================================================
layani("login", (i) => i.action !== "login" && i.method === "POST", async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  if (req.method === "GET") {
    return new Response("RPLBK API Online.", { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return json({ status: "error", message: "Method tidak didukung" }, 405);
  }

  try {
    let body: Record<string, any> = {};
    try {
      body = await req.json();
    } catch {
      return json({ status: "error", message: "Body bukan JSON valid" }, 400);
    }

    switch (body.action) {
      case "login":
        return json(await loginUser(body.username, body.password));
      case "getInitialData":
        return json(await getInitialData());
      case "generateRPLBK":
        return json(await generateRPLBK(body.data ?? {}));
      case "getHistory":
        return json({ status: "success", data: await getHistoryRPL() });
      case "getTopicRecommendations":
        return json(await getTopicRecommendations(body.data ?? {}));
      case "deleteRPLBK":
        return json(await deleteRPLBK(body.id));
      default:
        return json({ status: "error", message: "Invalid Action" });
    }
  } catch (error) {
    return json({ status: "error", message: String((error as Error)?.message ?? error) });
  }
});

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
