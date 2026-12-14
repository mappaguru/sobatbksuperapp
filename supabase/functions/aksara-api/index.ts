// ============================================================
// EDGE FUNCTION: aksara-api
// Pengganti BACKEND.js (Google Apps Script) untuk aplikasi AKSARA.
// Dipasang di Supabase, jalan pakai service_role key (bypass RLS).
//
// CARA DEPLOY (dari terminal, folder project Supabase sahabat):
//   supabase functions deploy aksara-api
//
// SECRET yang wajib diisi dulu (supabase.com/dashboard > Edge Functions > Secrets,
// atau `supabase secrets set NAMA=nilai`):
//   GROQ_API_KEY   -> key baru dari console.groq.com (JANGAN pakai key lama yang
//                      sempat tertulis langsung di BACKEND.js, itu sudah harus di-revoke)
// SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY otomatis tersedia di Edge Function,
// tidak perlu diisi manual.
//
// SYARAT DI DASHBOARD: schema "aksara" dan "biodata_siswa" harus ada di daftar
// Settings > API > Exposed schemas (biodata_siswa harusnya sudah, karena aplikasi
// Ruang Data Sekolah juga sudah pakai PostgREST/supabase-js ke schema itu).
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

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

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// Dua "pintu" ke schema yang berbeda, satu koneksi project yang sama.
const dbAksara = createClient(supabaseUrl, serviceRoleKey, { db: { schema: "aksara" } });
const dbBiodata = createClient(supabaseUrl, serviceRoleKey, { db: { schema: "biodata_siswa" } });

function ok(data: unknown) {
  return new Response(JSON.stringify({ status: "success", data }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
function okMsg(message: string, extra: Record<string, unknown> = {}) {
  return new Response(JSON.stringify({ status: "success", message, ...extra }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
function fail(message: string, statusCode = 400) {
  return new Response(JSON.stringify({ status: "error", message }), {
    status: statusCode,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// ------------------------------------------------------------
// GET DATA (setara doGet lama)
// ------------------------------------------------------------
async function handleGetData() {
  const [
    { data: letters, error: eLetters },
    { data: configRows, error: eConfig },
    { data: siswa, error: eSiswa },
    { data: guru, error: eGuru },
    { data: skTemplates, error: eSk },
    { data: suratKeluar, error: eKeluar },
    { data: suratMasuk, error: eMasuk },
  ] = await Promise.all([
    dbAksara.from("surat").select("*").order("id", { ascending: false }),
    dbBiodata.from("config").select("key,value"),
    dbBiodata.from("v_siswa_shared").select("nisn,nama_lengkap,kelas,jenis_kelamin"),
    dbBiodata.from("data_guru").select("nama,status_id,id_number,jabatan,pangkat,golongan,kelamin,kelas"),
    dbAksara.from("sk_template").select("*").order("id"),
    dbAksara.from("surat_keluar").select("*").order("tanggal_buat", { ascending: false }),
    dbAksara.from("surat_masuk").select("*").order("tanggal_terima", { ascending: false }),
  ]);

  const firstError = eLetters || eConfig || eSiswa || eGuru || eSk || eKeluar || eMasuk;
  if (firstError) return fail(firstError.message, 500);

  // config: ubah baris key/value jadi objek gampang dipakai frontend
  const cfg: Record<string, string> = {};
  for (const row of configRows ?? []) cfg[row.key] = row.value ?? "";

  const school = {
    pemerintah: cfg.HEADER_1 || "",
    instansi: cfg.HEADER_2 || "",
    namaSekolah: cfg.NAMA_SEKOLAH || "",
    alamat: cfg.ALAMAT || "",
    logoKiri: cfg.LOGO_KIRI || "",
    logoKanan: cfg.LOGO_KANAN || "",
    kota: cfg.KOTA || "",
    tahunPelajaran: cfg.TAHUN_PELAJARAN || "",
    semester: cfg.SEMESTER || "",
    // Identitas Kepala Sekolah -- diambil langsung dari biodata_siswa.config
    // (diisi lewat menu Pengaturan > Kepala Sekolah di aplikasi Ruang Data Sekolah),
    // dipakai sebagai default penandatangan di form-form surat AKSARA.
    kepsekNama: cfg.KEPSEK_NAMA || "",
    kepsekNip: cfg.KEPSEK_ID_NUMBER || "",
    kepsekStatusId: cfg.KEPSEK_STATUS_ID || "NIP",
    kepsekJabatan: cfg.KEPSEK_JABATAN || cfg.JENIS_KEPALA || "Kepala Sekolah",
    kepsekPangkat: cfg.KEPSEK_PANGKAT || "",
    kepsekGolongan: cfg.KEPSEK_GOLONGAN || "",
  };

  // students: dipetakan balik ke nama header lama (NISN, Nama Lengkap, dst)
  // supaya script.js lama nggak perlu ubah cara baca field.
  const students = (siswa ?? []).map((s) => ({
    NISN: s.nisn,
    "Nama Lengkap": s.nama_lengkap,
    Kelas: s.kelas,
    "Jenis Kelamin": s.jenis_kelamin,
  }));

  // classes (wali kelas): ambil dari data_guru yang kolom kelasnya terisi
  const classes = (guru ?? [])
    .filter((g) => g.kelas)
    .map((g) => ({
      "Nama Kelas": g.kelas,
      "Nama Wali Kelas": g.nama,
      "NIP Wali Kelas": g.id_number,
      "Status Wali Kelas": g.status_id || "NIP",
    }));

  // officials (pejabat): Kepala Sekolah dari biodata_siswa.config, DIGABUNG
  // dengan seluruh guru di biodata_siswa.data_guru (pakai jabatan/pangkat/golongan
  // masing-masing) -- supaya dropdown "Pilih Pejabat" di AKSARA otomatis ikut
  // menu Data Guru di aplikasi Ruang Data Sekolah, tidak perlu diinput dua kali.
  const officialsKepsek = cfg.KEPSEK_NAMA
    ? [
        {
          "Nama Pejabat": cfg.KEPSEK_NAMA,
          NIP: cfg.KEPSEK_ID_NUMBER || "",
          Status: cfg.KEPSEK_STATUS_ID || "NIP",
          Pangkat: cfg.KEPSEK_PANGKAT || "",
          Golongan: cfg.KEPSEK_GOLONGAN || "",
          Jabatan: cfg.KEPSEK_JABATAN || cfg.JENIS_KEPALA || "Kepala Sekolah",
        },
      ]
    : [];

  const officialsGuru = (guru ?? [])
    // Kepsek yang sama kadang juga ada di data_guru (kalau nama identik) --
    // dihindari supaya tidak dobel di dropdown.
    .filter((g) => !cfg.KEPSEK_NAMA || g.nama !== cfg.KEPSEK_NAMA)
    .map((g) => ({
      "Nama Pejabat": g.nama,
      NIP: g.id_number || "",
      Status: g.status_id || "NIP",
      Pangkat: g.pangkat || "",
      Golongan: g.golongan || "",
      Jabatan: g.jabatan || (g.kelas ? `Wali Kelas ${g.kelas}` : "Guru"),
    }));

  const officials = [...officialsKepsek, ...officialsGuru];

  // surat keluar/masuk: dipetakan balik ke nama header lama
  const mapKeluar = (r: Record<string, unknown>) => ({
    "ID Surat": r.id_surat,
    "No. Resi": r.no_resi,
    "Tanggal Buat": r.tanggal_buat,
    "Jam Update": r.updated_at,
    "Nama Pemohon": r.nama_pemohon,
    "Jenis Surat": r.jenis_surat,
    Status: r.status,
    "No. HP": r.no_hp,
    "Link PDF": r.link_pdf,
    Keterangan: r.keterangan,
  });
  const mapMasuk = (r: Record<string, unknown>) => ({
    "ID Surat": r.id_surat,
    "No. Surat Asal": r.no_surat_asal,
    "Tanggal Terima": r.tanggal_terima,
    "Jam Update": r.updated_at,
    "Asal Instansi": r.asal_instansi,
    "Nama Pembawa": r.nama_pembawa,
    Perihal: r.perihal,
    Status: r.status,
    "Tindak Lanjut": r.tindak_lanjut,
    "No. HP Pengirim": r.no_hp_pengirim,
  });

  // sk_template: dipetakan balik ke nama header lama (Title Case),
  // karena script.js membaca t['Kategori SK'], t['Judul SK'], dst -
  // bukan t.kategori_sk / t.judul_sk seperti nama kolom di database.
  const mapSkTemplate = (r: Record<string, unknown>) => ({
    "Kategori SK": r.kategori_sk,
    "Judul SK": r.judul_sk,
    Menimbang: r.menimbang,
    Mengingat: r.mengingat,
    Memperhatikan: r.memperhatikan,
    "Sumber Dana": r.sumber_dana,
  });

  return ok({
    letters: (letters ?? []).map((l) => l.data_json),
    school,
    students,
    classes,
    officials,
    skTemplates: (skTemplates ?? []).map(mapSkTemplate),
    suratKeluar: (suratKeluar ?? []).map(mapKeluar),
    suratMasuk: (suratMasuk ?? []).map(mapMasuk),
  });
}

// ------------------------------------------------------------
// LOGIN: pakai akun biodata_siswa.guru (sesuai permintaan sahabat),
// BUKAN tabel users terpisah.
// ------------------------------------------------------------
async function handleLogin(payload: { username?: string; password?: string }) {
  const { username, password } = payload || {};
  if (!username || !password) return fail("Username dan password wajib diisi");

  let user: any = null;
  try { user = await loginGuruRpc(dbBiodata, username, password); }
  catch (e) { return fail(String((e as Error)?.message ?? e), 500); }
  if (!user) return fail("Username atau Password Salah!");

  // Bentuk balasan disamakan dengan format lama ({status, user: {...}})
  // supaya LoginView di script.js tidak perlu diubah strukturnya.
  return new Response(
    JSON.stringify({
      status: "success",
      user: {
        username: user.username,
        nama: user.nama_guru,
        nip: user.nip,
        status_id: user.status_id,
        role: user.role,
        kelamin: user.kelamin,
      },
    }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
}

// ------------------------------------------------------------
// SURAT
// ------------------------------------------------------------
async function handleSaveLetter(letterData: Record<string, unknown>) {
  if (!letterData?.id) return fail("ID surat wajib ada");
  const row = {
    id: letterData.id,
    jenis_surat: letterData.type ?? null,
    nama_siswa: letterData.namaSiswa ?? null,
    nomor_surat: letterData.nomorSurat ?? null,
    data_json: letterData,
    created_by: letterData.createdBy ?? null,
    last_edited_by: letterData.lastEditedBy ?? null,
  };
  const { error } = await dbAksara.from("surat").upsert(row, { onConflict: "id" });
  if (error) return fail(error.message, 500);
  return okMsg("Surat disimpan");
}

async function handleDeleteLetter(id: number | string) {
  if (!id) return fail("ID wajib diisi");
  const { error } = await dbAksara.from("surat").delete().eq("id", id);
  if (error) return fail(error.message, 500);
  return okMsg("Surat dihapus");
}

// ------------------------------------------------------------
// SAVE SCHOOL DATA -> tulis ke biodata_siswa.config (sumber tunggal),
// BUKAN ke aksara.config.
// ------------------------------------------------------------
async function handleSaveSchoolData(schoolData: Record<string, unknown>) {
  const map: Record<string, string> = {
    pemerintah: "HEADER_1",
    instansi: "HEADER_2",
    namaSekolah: "NAMA_SEKOLAH",
    alamat: "ALAMAT",
    logoKiri: "LOGO_KIRI",
    logoKanan: "LOGO_KANAN",
    kota: "KOTA",
    tahunPelajaran: "TAHUN_PELAJARAN",
    semester: "SEMESTER",
  };
  const rows = Object.entries(map)
    .filter(([field]) => schoolData[field] !== undefined)
    .map(([field, key]) => ({ key, value: String(schoolData[field] ?? "") }));

  if (rows.length === 0) return okMsg("Tidak ada perubahan");

  const { error } = await dbBiodata.from("config").upsert(rows, { onConflict: "key" });
  if (error) return fail(error.message, 500);
  return okMsg("Identitas Sekolah Berhasil Disimpan!");
}

// ------------------------------------------------------------
// AI (Groq) — key sekarang dari secret, bukan hardcode
// ------------------------------------------------------------
async function handleGenerateAIText(payload: { fieldName?: string; letterType?: string; keyword?: string }) {
  const apiKey = Deno.env.get("GROQ_API_KEY");
  if (!apiKey) return fail("GROQ_API_KEY belum diset di secret Edge Function", 500);

  const systemPrompt =
    "Anda adalah Guru Bimbingan dan Konseling (BK) di Indonesia. Tugas Anda merangkai kata kunci acak menjadi kalimat Bahasa Indonesia yang sangat baku, natural, dan sesuai EYD untuk surat resmi sekolah. Gunakan istilah yang lazim di dunia pendidikan (misal: 'bolos', 'terlambat', 'tindakan merokok', 'berkelahi'). JANGAN gunakan terjemahan kaku dari bahasa Inggris.\n\nATURAN MUTLAK: JANGAN ada sapaan. JANGAN ada penjelasan. JANGAN pakai tanda kutip. LANGSUNG berikan kalimat akhir.\n\nCONTOH 1:\nInput: telat dan rokok depan sekolah\nOutput: Siswa yang bersangkutan terbukti sering datang terlambat dan tertangkap melakukan tindakan merokok di depan lingkungan sekolah.\n\nCONTOH 2:\nInput: berkelahi kelas jam istirahat\nOutput: Terlibat tindak kekerasan atau perkelahian dengan sesama siswa di dalam ruang kelas pada saat jam istirahat.";

  const userPrompt = `Buatkan kalimat formal untuk kolom '${payload.fieldName}' pada dokumen '${payload.letterType}'.\n\nKata kunci: ${payload.keyword}`;

  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "llama-3.1-8b-instant",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.3,
      max_tokens: 1024,
      top_p: 1,
      stream: false,
    }),
  });
  const json = await res.json();
  if (json.choices?.length > 0) {
    let result = json.choices[0].message.content.trim();
    result = result.replace(/^["']|["']$/g, "");
    // Bentuk balasan disamakan dengan format lama ({status, result})
    // supaya bagian AI di script.js (result.result) tidak perlu diubah.
    return new Response(JSON.stringify({ status: "success", result }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  return fail("Groq API Error: " + (json.error?.message || "Unknown error"), 500);
}

// ------------------------------------------------------------
// TRACKING SURAT KELUAR / MASUK
// ------------------------------------------------------------
async function handleSaveTrackingData(type: "keluar" | "masuk", dataObj: Record<string, unknown>) {
  const id = (dataObj["ID Surat"] as string) || `TRK-${Date.now()}`;

  if (type === "keluar") {
    const row = {
      id_surat: id,
      no_resi: dataObj["No. Resi"] ?? null,
      nama_pemohon: dataObj["Nama Pemohon"] ?? null,
      jenis_surat: dataObj["Jenis Surat"] ?? null,
      status: dataObj["Status"] ?? null,
      no_hp: dataObj["No. HP"] ?? null,
      link_pdf: dataObj["Link PDF"] ?? null,
      keterangan: dataObj["Keterangan"] ?? null,
    };
    const { error } = await dbAksara.from("surat_keluar").upsert(row, { onConflict: "id_surat" });
    if (error) return fail(error.message, 500);
  } else {
    const row = {
      id_surat: id,
      no_surat_asal: dataObj["No. Surat Asal"] ?? null,
      asal_instansi: dataObj["Asal Instansi"] ?? null,
      nama_pembawa: dataObj["Nama Pembawa"] ?? null,
      perihal: dataObj["Perihal"] ?? null,
      status: dataObj["Status"] ?? null,
      tindak_lanjut: dataObj["Tindak Lanjut"] ?? null,
      no_hp_pengirim: dataObj["No. HP Pengirim"] ?? null,
    };
    const { error } = await dbAksara.from("surat_masuk").upsert(row, { onConflict: "id_surat" });
    if (error) return fail(error.message, 500);
  }

  return okMsg("Data Tracking Berhasil Diamankan!", { id });
}

// ------------------------------------------------------------
// ROUTER
// ------------------------------------------------------------
layani("login", (i) => i.action !== "login", async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    if (req.method === "GET") {
      return await handleGetData();
    }

    // catatan: action "uploadBerkas" SENGAJA tidak ditangani di sini.
    // Arsip PDF tetap pakai Apps Script + Google Drive yang lama --
    // panggil URL /exec lama itu langsung dari frontend khusus untuk aksi ini.
    const { action, payload } = await req.json();

    switch (action) {
      case "getData":
        return await handleGetData();
      case "login":
        return await handleLogin(payload);
      case "saveLetter":
        return await handleSaveLetter(payload);
      case "deleteLetter":
        return await handleDeleteLetter(payload?.id);
      case "saveSchoolData":
        return await handleSaveSchoolData(payload);
      case "generateAIText":
        return await handleGenerateAIText(payload);
      case "saveTrackingData":
        return await handleSaveTrackingData(payload?.type, payload?.dataObj);
      default:
        return fail("Action tidak dikenal: " + action);
    }
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err), 500);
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
