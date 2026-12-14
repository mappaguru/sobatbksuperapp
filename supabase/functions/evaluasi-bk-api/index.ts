// supabase/functions/evaluasi-bk-api/index.ts
//
// Pengganti doGet()/doPost() di BACKEND.js (Apps Script) untuk aplikasi
// "Ruang Evaluasi BK". Kontrak SENGAJA dibuat identik dengan Apps Script:
//   - GET  ?action=...&param=...   -> untuk semua aksi BACA (dulu doGet)
//   - POST { action, ...params }   -> untuk semua aksi SIMPAN (dulu doPost)
// supaya script.js di frontend TIDAK PERLU diubah selain GAS_URL-nya.
//
// PENTING: Sekolah / Admin (akun login Guru BK) / Siswa / Guru TIDAK
// punya tabel sendiri di sini -- semua dibaca lewat VIEW jembatan yang
// sudah dibuat di 09_schema_evaluasi_bk.sql (v_sekolah, v_admin, v_siswa,
// v_guru), yang aslinya bersumber dari schema biodata_siswa.
//
// Deploy:
//   supabase functions deploy evaluasi-bk-api --no-verify-jwt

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

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  db: { schema: "evaluasi_bk" },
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

const KOMPONEN_LAYANAN_LIST = [
  "Layanan Dasar", "Layanan Responsif", "Peminatan dan Perencanaan Individual", "Dukungan Sistem",
];
const KOMPONEN_PERSENTASE_DEFAULT: Record<string, number> = {
  "Layanan Dasar": 35, "Layanan Responsif": 25,
  "Peminatan dan Perencanaan Individual": 25, "Dukungan Sistem": 15,
};
const JAM_WAJIB_MINGGU_DEFAULT = 24;
const KOMPONEN_JAM_WAJIB_SENTINEL = "__JAM_WAJIB_MINGGU__";

// ------------------------------------------------------------
// MAPPING kolom DB (snake_case) -> key JSON PascalCase yang dipakai
// script.js (persis nama header sheet lama).
// ------------------------------------------------------------
function layananToFrontend(r: any) {
  return { ID_Layanan: r.id_layanan, Nama_Layanan: r.nama_layanan, Target_Evaluator: r.target_evaluator, Komponen: r.komponen };
}
function pernyataanToFrontend(r: any) {
  return { ID_Pernyataan: r.id_pernyataan, ID_Layanan: r.id_layanan, Pernyataan: r.pernyataan };
}
function catatanToFrontend(r: any) {
  return { ID_Layanan: r.id_layanan, Tipe_Evaluasi: r.tipe_evaluasi, Teks_Analisis: r.teks_analisis, Teks_Tindak_Lanjut: r.teks_tindak_lanjut };
}
function kalenderToFrontend(r: any) {
  return { ID_Kegiatan: r.id_kegiatan, Tahun_Ajaran: r.tahun_ajaran, Tanggal_Mulai: r.tanggal_mulai, Tanggal_Selesai: r.tanggal_selesai, Jenis_Kegiatan: r.jenis_kegiatan, Semester: r.semester };
}
function kelasJPToFrontend(r: any) {
  return { Kelas: r.kelas, JP_BK_Minggu: r.jp_bk_minggu, Guru_BK_Pengampu: r.guru_bk_pengampu };
}
function hasilIsianToFrontend(r: any) {
  return {
    ID: r.id, Timestamp: r.waktu, Token: r.token, Role: r.role, Nama_Evaluator: r.nama_evaluator,
    Tipe_Evaluasi: r.tipe_evaluasi, ID_Layanan: r.id_layanan,
    S1: r.s1, S2: r.s2, S3: r.s3, S4: r.s4, S5: r.s5,
    S6: r.s6, S7: r.s7, S8: r.s8, S9: r.s9, S10: r.s10,
    Total_Skor: r.total_skor, Saran: r.saran, Target_Guru_BK: r.target_guru,
  };
}

// ------------------------------------------------------------
// ROUTING
// ------------------------------------------------------------
layani("loginAdmin", (i) => !(i.action === "loginAdmin" || i.action === "checkToken"), async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  try {
    if (req.method === "GET") {
      const url = new URL(req.url);
      const p = url.searchParams;
      const action = p.get("action");

      switch (action) {
        case "checkToken":
          return json(await checkToken(p.get("token") || ""));
        case "getLayanan":
        case "getLayananKomponen":
          return json(await getLayanan());
        case "getPernyataan":
          return json(await getPernyataanByLayanan(p.get("idLayanan") || "", p.get("tipe") || ""));
        case "getUsers":
          return json(await getUsersByRole(p.get("role") || ""));
        case "getCatatanLaporan":
          return json(await getCatatanLaporan());
        case "getKalenderAkademik":
          return json(await getKalenderAkademik(p.get("tahunAjaran")));
        case "getKelasJP":
          await syncKelasJP();
          return json(await getKelasJP());
        case "hitungMingguEfektif":
          return json(await hitungMingguEfektif(p.get("tahunAjaran") || ""));
        case "getModeMingguEfektif": {
          const tahunAjaran = p.get("tahunAjaran") || "";
          return json({ tahunAjaran, mode: await getModeMingguEfektif(tahunAjaran) });
        }
        case "hitungJamEfektif":
          return json(await hitungJamEfektif(p.get("tahunAjaran") || "", p.get("namaGuru") || ""));
        case "getAlokasiLayanan":
          return json(await getAlokasiLayanan(p.get("tahunAjaran") || "", p.get("semester") || "", p.get("namaGuru") || ""));
        case "getTokenList":
          return json(await getTokenList());
        default:
          return json({ status: "error", message: "Action tidak ditemukan" });
      }
    }

    if (req.method === "POST") {
      let data: Record<string, any> = {};
      try {
        data = await req.json();
      } catch {
        return json({ status: "error", message: "Body bukan JSON valid" }, 400);
      }

      switch (data.action) {
        case "hapusIsian":
          return json(await hapusIsian(data.ids, req.headers.get("x-sesi") ?? ""));
        case "simpanCatatan":
          return json(await simpanCatatanLaporan(data));
        case "simpanKalenderAkademik":
          return json(await simpanKalenderAkademik(data));
        case "simpanKelasJP":
          return json(await simpanKelasJP(data));
        case "setModeMingguEfektif":
          return json(await setModeMingguEfektif(data));
        case "simpanMingguEfektifManual":
          return json(await simpanMingguEfektifManual(data));
        case "klaimKelasAsuhan":
          return json(await klaimKelasAsuhan(data));
        case "simpanKomponenLayanan":
          return json(await simpanKomponenLayanan(data));
        case "simpanAlokasiLayanan":
          return json(await simpanAlokasiLayanan(data));
        case "simpanToken":
          return json(await simpanToken(data));
        case "loginAdmin": {
          const g = await loginGuruRpc(supabase, data.username, data.password);
          if (!g) return json({ status: "error", message: "Username atau Password salah!" });
          return json({ status: "success", user: {
            Username: g.username, "Nama Guru BK": g.nama_guru, NIP: g.nip,
            "Jenis Kelamin": g.kelamin, Role: g.role } });
        }
        default:
          return json(await simpanHasilIsian(data));
      }
    }

    return json({ status: "error", message: "Method tidak didukung" }, 405);
  } catch (err) {
    return json({ status: "error", message: String(err) });
  }
}, aksesSiswa);

// ------------------------------------------------------------
// 1. TOKEN
// ------------------------------------------------------------

// Daftar token (menu "Kelola Token"). SENGAJA tidak dibatasi hanya
// Superadmin -- semua akun Guru BK yang login boleh membuat/mengubah/
// menghapus token evaluasi sendiri-sendiri, sesuai permintaan user.
async function getTokenList() {
  const { data, error } = await supabase.from("token").select("*").order("token");
  if (error) return { status: "error", message: error.message };
  return (data || []).map((r: any) => ({ Token: r.token, Status: r.status, Keterangan: r.keterangan }));
}

function generateTokenCode(): string {
  // Tanpa huruf/angka yang gampang ketuker (0/O, 1/I) supaya nyaman diketik manual oleh responden.
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

// data: { aksi: "tambah" | "ubah" | "hapus",
//         tokenLama (wajib untuk ubah/hapus -- kode token yang mau diubah/dihapus),
//         token (kode baru, opsional saat tambah -> auto-generate kalau kosong),
//         status ("Aktif"/"Nonaktif"), keterangan }
async function simpanToken(data: Record<string, any>) {
  if (data.aksi === "hapus") {
    const { error, count } = await supabase.from("token").delete({ count: "exact" }).eq("token", data.tokenLama);
    if (error) return { status: "error", message: error.message };
    if (!count) return { status: "error", message: "Token tidak ditemukan (mungkin sudah dihapus sebelumnya)." };
    return { status: "success", message: "Token berhasil dihapus." };
  }

  if (data.aksi === "ubah") {
    if (!data.tokenLama) return { status: "error", message: "Token yang mau diubah tidak diketahui." };
    const tokenBaru = data.token ? String(data.token).trim().toUpperCase() : String(data.tokenLama);

    if (tokenBaru !== String(data.tokenLama)) {
      const { data: bentrok } = await supabase.from("token").select("token").eq("token", tokenBaru).maybeSingle();
      if (bentrok) return { status: "error", message: `Kode token "${tokenBaru}" sudah dipakai, coba kode lain.` };
    }

    const payload: Record<string, any> = { token: tokenBaru };
    if (data.status !== undefined) payload.status = data.status;
    if (data.keterangan !== undefined) payload.keterangan = data.keterangan;

    const { error, count } = await supabase.from("token").update(payload, { count: "exact" }).eq("token", data.tokenLama);
    if (error) return { status: "error", message: error.message };
    if (!count) return { status: "error", message: "Token tidak ditemukan (mungkin sudah dihapus sebelumnya)." };
    return { status: "success", message: "Token berhasil diperbarui." };
  }

  // default: tambah
  let tokenBaru = data.token ? String(data.token).trim().toUpperCase() : "";
  if (!tokenBaru) tokenBaru = generateTokenCode();

  const { data: existing } = await supabase.from("token").select("token").eq("token", tokenBaru).maybeSingle();
  if (existing) return { status: "error", message: `Kode token "${tokenBaru}" sudah dipakai, coba kode lain.` };

  const { error } = await supabase.from("token").insert({
    token: tokenBaru, status: "Aktif", keterangan: data.keterangan || "",
  });
  if (error) return { status: "error", message: error.message };
  return { status: "success", message: "Token berhasil dibuat.", token: tokenBaru };
}

async function checkToken(inputToken: string) {
  const { data } = await supabase.from("token").select("*");
  const found = (data || []).find((row: any) =>
    String(row.token).trim().toUpperCase() === String(inputToken).trim().toUpperCase() &&
    String(row.status).trim().toUpperCase() === "AKTIF"
  );
  return found
    ? { valid: true, data: { Token: found.token, Status: found.status, Keterangan: found.keterangan } }
    : { valid: false, message: "Token tidak valid atau sudah kadaluarsa" };
}

// ------------------------------------------------------------
// 2. LAYANAN & PERNYATAAN
// ------------------------------------------------------------
async function getLayanan() {
  const { data, error } = await supabase.from("layanan").select("*").order("id_layanan");
  if (error) return { status: "error", message: error.message };
  return (data || []).map(layananToFrontend);
}

async function getPernyataanByLayanan(idLayanan: string, tipe: string) {
  const table = tipe === "Proses" ? "eval_proses" : "eval_hasil";
  const { data, error } = await supabase.from(table).select("*").eq("id_layanan", idLayanan);
  if (error) return { status: "error", message: error.message };
  return (data || []).map(pernyataanToFrontend);
}

// ------------------------------------------------------------
// 3. "getUsers" GENERIK -- pengganti getDataFromSheet(role), dipetakan
//    ke view/tabel yang sesuai. Sekolah/Admin/Siswa/Guru datang dari
//    view jembatan ke biodata_siswa (kolomnya sudah PascalCase persis
//    header lama lewat alias di SQL, jadi tidak perlu di-map lagi di sini).
// ------------------------------------------------------------
async function getUsersByRole(role: string) {
  if (role === "Sekolah") {
    const { data, error } = await supabase.from("v_sekolah").select("*").maybeSingle();
    if (error) return { status: "error", message: error.message };
    return data ? [data] : [];
  }
  if (role === "Admin") {
    const { data, error } = await supabase.from("v_admin").select("*");
    if (error) return { status: "error", message: error.message };
    // Hash/password TIDAK boleh dikirim ke browser. Login dicek di server (aksi "loginAdmin").
    return (data || []).map((r: Record<string, unknown>) => { const { Password: _pw, ...aman } = r; return aman; });
  }
  if (role === "Siswa") {
    const { data, error } = await supabase.from("v_siswa").select("*");
    if (error) return { status: "error", message: error.message };
    return data || [];
  }
  if (role === "Guru") {
    const { data, error } = await supabase.from("v_guru").select("*");
    if (error) return { status: "error", message: error.message };
    return data || [];
  }
  if (role === "Hasil_Isian") {
    const { data, error } = await ambilSemua(() => supabase.from("hasil_isian").select("*").order("id"));
    if (error) return { status: "error", message: error.message };
    return data.map(hasilIsianToFrontend);
  }
  if (role === "Catatan_Laporan") return await getCatatanLaporan();
  return [];
}

// Supabase membatasi jumlah baris per query, jadi diambil bertahap sampai habis.
async function ambilSemua(buatQuery: () => any): Promise<{ data: any[]; error: any }> {
  const semua: any[] = [];
  while (true) {
    const { data, error } = await buatQuery().range(semua.length, semua.length + 999);
    if (error) return { data: [], error };
    if (!data?.length) return { data: semua, error: null };
    semua.push(...data);
  }
}

async function getCatatanLaporan() {
  const { data, error } = await ambilSemua(() =>
    supabase.from("catatan_laporan").select("*").order("id_layanan").order("tipe_evaluasi"));
  if (error) return { status: "error", message: error.message };
  return data.map(catatanToFrontend);
}

// ------------------------------------------------------------
// 4. SIMPAN HASIL ISIAN (default POST, setara body doPost lama)
// ------------------------------------------------------------
async function simpanHasilIsian(data: Record<string, any>) {
  const skor = Array.isArray(data.skor) ? data.skor : [];
  const { error } = await supabase.from("hasil_isian").insert({
    token: data.token, role: data.role, nama_evaluator: data.namaEvaluator,
    tipe_evaluasi: data.tipeEvaluasi, id_layanan: data.idLayanan,
    s1: skor[0], s2: skor[1], s3: skor[2], s4: skor[3], s5: skor[4],
    s6: skor[5], s7: skor[6], s8: skor[7], s9: skor[8], s10: skor[9],
    total_skor: data.totalSkor, saran: data.saran, target_guru: data.targetGuru,
  });
  if (error) return { status: "error", message: error.message };
  return { status: "success", message: "Data evaluasi berhasil disimpan!" };
}

// ------------------------------------------------------------
// HAPUS ISIAN (satu / banyak). Superadmin: semua. Guru BK: hanya yang ditujukan kepadanya.
// ------------------------------------------------------------
async function hapusIsian(ids: unknown, token: string) {
  const daftar = (Array.isArray(ids) ? ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (!daftar.length) return { status: "error", message: "Tidak ada isian yang dipilih." };

  const { data: sesi } = await dbSesi.rpc("sesi_info", { p_token: token });
  if (sesi?.[0]?.tipe !== "guru") return { status: "error", message: "Sesi berakhir. Silakan login ulang." };
  const username = String(sesi[0].username);
  const superAdmin = username.toLowerCase().trim() === "superadmin";

  let namaGuru = "";
  if (!superAdmin) {
    const { data: g, error } = await supabase.from("v_admin").select('"Nama Guru BK"').eq("Username", username).maybeSingle();
    if (error || !g) return { status: "error", message: "Akun guru tidak ditemukan." };
    namaGuru = (g as any)["Nama Guru BK"] || "Guru BK";
  }

  let jumlah = 0;
  for (let i = 0; i < daftar.length; i += 200) {
    let q = supabase.from("hasil_isian").delete().in("id", daftar.slice(i, i + 200));
    if (!superAdmin) q = q.eq("target_guru", namaGuru);
    const { data, error } = await q.select("waktu");
    if (error) return { status: "error", message: error.message, deleted: jumlah };
    jumlah += data.length;
    if (data.length) {
      // catatan rapor per sesi disimpan dengan kunci waktu pengisian
      await supabase.from("catatan_laporan").delete().eq("tipe_evaluasi", "Rapor").in("id_layanan", data.map((r: any) => r.waktu));
    }
  }
  if (!jumlah) return { status: "error", message: "Tidak ada isian yang boleh Anda hapus.", deleted: 0 };
  return { status: "success", deleted: jumlah };
}

// ------------------------------------------------------------
// 5. CATATAN LAPORAN (Analisis & Tindak Lanjut)
// ------------------------------------------------------------
async function simpanCatatanLaporan(data: Record<string, any>) {
  const { error } = await supabase.from("catatan_laporan").upsert({
    id_layanan: data.idLayanan, tipe_evaluasi: data.tipeEvaluasi,
    teks_analisis: data.teksAnalisis, teks_tindak_lanjut: data.teksTindakLanjut,
  }, { onConflict: "id_layanan,tipe_evaluasi" });
  if (error) return { status: "error", message: error.message };
  return { status: "success", message: "Catatan analisis dan tindak lanjut berhasil disimpan!" };
}

// ------------------------------------------------------------
// 6. KALENDER AKADEMIK (CRUD)
// ------------------------------------------------------------
function tentukanSemester(tanggalStr: string): string {
  // Ambil bulan langsung dari string "YYYY-MM-DD" supaya tidak kena
  // pergeseran zona waktu seperti kalau parsing lewat `new Date(...)`.
  const bulan = parseInt(String(tanggalStr).split("-")[1], 10) - 1; // 0=Jan ... 11=Des
  return bulan >= 6 ? "Ganjil" : "Genap";
}

async function getKalenderAkademik(tahunAjaran: string | null) {
  let q = supabase.from("kalender_akademik").select("*");
  if (tahunAjaran) q = q.eq("tahun_ajaran", tahunAjaran);
  const { data, error } = await q;
  if (error) return { status: "error", message: error.message };
  return (data || []).map(kalenderToFrontend);
}

async function simpanKalenderAkademik(data: Record<string, any>) {
  if (data.aksi === "hapus") {
    const { error, count } = await supabase.from("kalender_akademik").delete({ count: "exact" }).eq("id_kegiatan", data.idKegiatan);
    if (error) return { status: "error", message: error.message };
    if (!count) return { status: "error", message: "Data tidak ditemukan (mungkin sudah dihapus sebelumnya)." };
    return { status: "success", message: "Data kalender akademik berhasil dihapus." };
  }

  const semester = tentukanSemester(data.tanggalMulai);

  if (data.aksi === "ubah") {
    const { error, count } = await supabase.from("kalender_akademik").update({
      tahun_ajaran: data.tahunAjaran, tanggal_mulai: data.tanggalMulai,
      tanggal_selesai: data.tanggalSelesai, jenis_kegiatan: data.jenisKegiatan, semester,
    }, { count: "exact" }).eq("id_kegiatan", data.idKegiatan);
    if (error) return { status: "error", message: error.message };
    if (!count) return { status: "error", message: "Data tidak ditemukan (mungkin sudah dihapus sebelumnya)." };
    return { status: "success", message: "Data kalender akademik berhasil diperbarui." };
  }

  const { error } = await supabase.from("kalender_akademik").insert({
    tahun_ajaran: data.tahunAjaran, tanggal_mulai: data.tanggalMulai,
    tanggal_selesai: data.tanggalSelesai, jenis_kegiatan: data.jenisKegiatan, semester,
  });
  if (error) return { status: "error", message: error.message };
  return { status: "success", message: "Data kalender akademik berhasil ditambahkan." };
}

// ------------------------------------------------------------
// 7. KELAS & JP BK PER MINGGU
// ------------------------------------------------------------
async function syncKelasJP() {
  const { data: siswaRows } = await supabase.from("v_siswa").select('"Kelas"');
  const kelasUnik = [...new Set((siswaRows || []).map((r: any) => r.Kelas).filter((k: any) => k))];

  const { data: existingRows } = await supabase.from("kelas_jp").select("kelas");
  const kelasSudahAda = new Set((existingRows || []).map((r: any) => String(r.kelas)));

  const kelasBaru = kelasUnik.filter((k) => !kelasSudahAda.has(String(k)));
  if (kelasBaru.length) {
    await supabase.from("kelas_jp").insert(
      kelasBaru.map((k) => ({ kelas: k, jp_bk_minggu: 2, guru_bk_pengampu: "" }))
    );
  }
}

async function getKelasJP() {
  const { data, error } = await supabase.from("kelas_jp").select("*").order("kelas");
  if (error) return { status: "error", message: error.message };
  return (data || []).map(kelasJPToFrontend);
}

async function simpanKelasJP(data: Record<string, any>) {
  const { data: rows } = await supabase.from("kelas_jp").select("*");
  const byKelas = new Map((rows || []).map((r: any) => [String(r.kelas), r]));
  const isSuperAdmin = !!data.isSuperAdmin;
  const requesterName = data.requesterName || "";
  const dilewati: string[] = [];

  for (const item of data.items || []) {
    const existing = byKelas.get(String(item.kelas));
    const pengampuSaatIni = existing ? String(existing.guru_bk_pengampu || "") : "";

    if (!isSuperAdmin && pengampuSaatIni !== requesterName) {
      dilewati.push(item.kelas);
      continue;
    }

    if (existing) {
      await supabase.from("kelas_jp").update({ jp_bk_minggu: item.jpMinggu }).eq("kelas", item.kelas);
    } else {
      await supabase.from("kelas_jp").insert({
        kelas: item.kelas, jp_bk_minggu: item.jpMinggu, guru_bk_pengampu: isSuperAdmin ? "" : requesterName,
      });
    }
  }

  const pesan = dilewati.length > 0
    ? `JP BK disimpan. ${dilewati.length} kelas dilewati karena bukan asuhan Anda: ${dilewati.join(", ")}`
    : "JP BK per kelas berhasil disimpan!";
  return { status: "success", message: pesan };
}

async function klaimKelasAsuhan(data: Record<string, any>) {
  const isSuperAdmin = !!data.isSuperAdmin;
  const requesterName = data.requesterName || "";
  const namaGuru = data.namaGuru || "";

  if (!isSuperAdmin && namaGuru !== "" && namaGuru !== requesterName) {
    return { status: "error", message: "Anda hanya boleh mengklaim kelas untuk diri sendiri." };
  }

  const { data: row } = await supabase.from("kelas_jp").select("*").eq("kelas", data.kelas).maybeSingle();
  if (!row) return { status: "error", message: "Kelas tidak ditemukan." };

  const pengampuSaatIni = String(row.guru_bk_pengampu || "");

  if (!isSuperAdmin) {
    if (namaGuru !== "" && pengampuSaatIni !== "" && pengampuSaatIni !== requesterName) {
      return { status: "error", message: `Kelas ini sudah diasuh oleh ${pengampuSaatIni}.` };
    }
    if (namaGuru === "" && pengampuSaatIni !== requesterName) {
      return { status: "error", message: "Anda hanya boleh melepas kelas asuhan Anda sendiri." };
    }
  }

  await supabase.from("kelas_jp").update({ guru_bk_pengampu: namaGuru }).eq("kelas", data.kelas);
  return { status: "success", message: namaGuru ? `Kelas ${data.kelas} berhasil diklaim.` : `Kelas ${data.kelas} berhasil dilepas.` };
}

// ------------------------------------------------------------
// 8. KOMPONEN LAYANAN (mapping Layanan -> 4 komponen)
// ------------------------------------------------------------
async function simpanKomponenLayanan(data: Record<string, any>) {
  for (const item of data.items || []) {
    await supabase.from("layanan").update({ komponen: item.komponen }).eq("id_layanan", item.idLayanan);
  }
  return { status: "success", message: "Komponen layanan berhasil diperbarui!" };
}

// ------------------------------------------------------------
// 9. PERHITUNGAN MINGGU EFEKTIF
// ------------------------------------------------------------
async function getModeMingguEfektif(tahunAjaran: string): Promise<string> {
  const { data } = await supabase.from("setting_modul").select("mode_minggu_efektif").eq("tahun_ajaran", tahunAjaran).maybeSingle();
  return data && String(data.mode_minggu_efektif).trim() === "Manual" ? "Manual" : "Otomatis";
}

async function setModeMingguEfektif(data: Record<string, any>) {
  const { error } = await supabase.from("setting_modul").upsert(
    { tahun_ajaran: data.tahunAjaran, mode_minggu_efektif: data.mode },
    { onConflict: "tahun_ajaran" }
  );
  if (error) return { status: "error", message: error.message };
  return { status: "success", message: "Mode Minggu Efektif diubah menjadi " + data.mode };
}

async function hitungMingguEfektifManual(tahunAjaran: string) {
  const { data: dataManual } = await supabase.from("minggu_efektif_manual").select("*").eq("tahun_ajaran", tahunAjaran);
  if (!dataManual || dataManual.length === 0) return null;

  const rincian = dataManual.map((row: any) => {
    const mingguTotal = Number(row.minggu_total) || 0;
    const mingguTidakEfektif = Number(row.minggu_tidak_efektif) || 0;
    return {
      bulan: row.bulan, tahun: row.tahun, semester: row.semester,
      mingguTotal, mingguTidakEfektif, mingguEfektif: mingguTotal - mingguTidakEfektif,
    };
  });

  const totalGanjil = rincian.filter((r) => r.semester === "Ganjil").reduce((s, r) => s + r.mingguEfektif, 0);
  const totalGenap = rincian.filter((r) => r.semester === "Genap").reduce((s, r) => s + r.mingguEfektif, 0);

  return {
    tahunAjaran, rincian,
    totalMingguEfektifGanjil: totalGanjil, totalMingguEfektifGenap: totalGenap,
    totalMingguEfektifTahun: totalGanjil + totalGenap, mode: "Manual",
  };
}

async function simpanMingguEfektifManual(data: Record<string, any>) {
  await supabase.from("minggu_efektif_manual").delete().eq("tahun_ajaran", data.tahunAjaran);
  const rows = (data.rincian || []).map((r: any) => ({
    tahun_ajaran: data.tahunAjaran, bulan: r.bulan, tahun: r.tahun, semester: r.semester,
    minggu_total: Number(r.mingguTotal) || 0, minggu_tidak_efektif: Number(r.mingguTidakEfektif) || 0,
  }));
  if (rows.length) {
    const { error } = await supabase.from("minggu_efektif_manual").insert(rows);
    if (error) return { status: "error", message: error.message };
  }
  return { status: "success", message: "Data Minggu Efektif manual berhasil disimpan!" };
}

// tglMulai/tglSelesai/hari sebagai Date murni UTC (jam 00:00 UTC) supaya
// perbandingan tanggal aman tanpa terpengaruh zona waktu server.
function utcDate(y: number, m: number, d: number) {
  return new Date(Date.UTC(y, m, d));
}
function addDaysUTC(d: Date, n: number) {
  return new Date(d.getTime() + n * 86400000);
}
function parseDateOnlyUTC(s: string) {
  const [y, m, d] = String(s).split("-").map((x) => parseInt(x, 10));
  return utcDate(y, (m || 1) - 1, d || 1);
}

async function hitungMingguEfektif(tahunAjaran: string) {
  const modeSetting = await getModeMingguEfektif(tahunAjaran);
  if (modeSetting === "Manual") {
    const hasilManual = await hitungMingguEfektifManual(tahunAjaran);
    if (hasilManual) return hasilManual;
  }

  const parts = String(tahunAjaran).split("/");
  const tahunAwal = parseInt(parts[0], 10);
  const tahunAkhir = parseInt(parts[1], 10);

  const tglMulai = utcDate(tahunAwal, 6, 1);    // 1 Juli tahunAwal
  const tglSelesai = utcDate(tahunAkhir, 5, 30); // 30 Juni tahunAkhir

  const { data: kalenderRows } = await supabase.from("kalender_akademik").select("*").eq("tahun_ajaran", tahunAjaran);
  const eventRanges = (kalenderRows || []).map((row: any) => ({
    mulai: parseDateOnlyUTC(row.tanggal_mulai), selesai: parseDateOnlyUTC(row.tanggal_selesai),
  }));

  function isTanggalNonKBM(tgl: Date) {
    return eventRanges.some((range) => tgl >= range.mulai && tgl <= range.selesai);
  }

  let cursor = new Date(tglMulai);
  const hariCursor = cursor.getUTCDay(); // 0=Minggu ... 6=Sabtu
  const mundur = hariCursor === 0 ? 6 : hariCursor - 1;
  cursor = addDaysUTC(cursor, -mundur);

  const hasilBulanan: Record<string, { mingguTotal: number; mingguTidakEfektif: number }> = {};

  while (cursor <= tglSelesai) {
    const hariDalamRentang: Date[] = [];
    for (let i = 0; i < 6; i++) { // Senin s/d Sabtu
      const hari = addDaysUTC(cursor, i);
      if (hari >= tglMulai && hari <= tglSelesai) hariDalamRentang.push(hari);
    }

    if (hariDalamRentang.length > 0) {
      const h0 = hariDalamRentang[0];
      const bulanKey = `${h0.getUTCFullYear()}-${String(h0.getUTCMonth() + 1).padStart(2, "0")}`;
      const semuaNonKBM = hariDalamRentang.every((h) => isTanggalNonKBM(h));

      if (!hasilBulanan[bulanKey]) hasilBulanan[bulanKey] = { mingguTotal: 0, mingguTidakEfektif: 0 };
      hasilBulanan[bulanKey].mingguTotal++;
      if (semuaNonKBM) hasilBulanan[bulanKey].mingguTidakEfektif++;
    }

    cursor = addDaysUTC(cursor, 7);
  }

  const namaBulan = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  const pad = (n: number) => (n < 10 ? "0" + n : "" + n);

  const urutanBulanKey: { key: string; semester: string }[] = [];
  for (let m = 6; m <= 11; m++) urutanBulanKey.push({ key: tahunAwal + "-" + pad(m + 1), semester: "Ganjil" });
  for (let m = 0; m <= 5; m++) urutanBulanKey.push({ key: tahunAkhir + "-" + pad(m + 1), semester: "Genap" });

  const rincian = urutanBulanKey.map(({ key, semester }) => {
    const d = hasilBulanan[key] || { mingguTotal: 0, mingguTidakEfektif: 0 };
    const mingguEfektif = d.mingguTotal - d.mingguTidakEfektif;
    const bulanNum = parseInt(key.split("-")[1], 10) - 1;
    return {
      bulan: namaBulan[bulanNum], tahun: key.split("-")[0], semester,
      mingguTotal: d.mingguTotal, mingguTidakEfektif: d.mingguTidakEfektif, mingguEfektif,
    };
  });

  const totalGanjil = rincian.filter((r) => r.semester === "Ganjil").reduce((s, r) => s + r.mingguEfektif, 0);
  const totalGenap = rincian.filter((r) => r.semester === "Genap").reduce((s, r) => s + r.mingguEfektif, 0);

  return {
    tahunAjaran, rincian,
    totalMingguEfektifGanjil: totalGanjil, totalMingguEfektifGenap: totalGenap,
    totalMingguEfektifTahun: totalGanjil + totalGenap, mode: modeSetting,
  };
}

// ------------------------------------------------------------
// 10. PERHITUNGAN JAM EFEKTIF BK
// ------------------------------------------------------------
async function hitungJamEfektif(tahunAjaran: string, namaGuru: string) {
  const mingguEfektif = await hitungMingguEfektif(tahunAjaran);

  let q = supabase.from("kelas_jp").select("*");
  if (namaGuru) q = q.eq("guru_bk_pengampu", namaGuru);
  const { data: kelasJPRows } = await q;

  const rincianKelas = (kelasJPRows || []).map((row: any) => {
    const jpMinggu = Number(row.jp_bk_minggu || 0);
    const jamEfektifGanjil = mingguEfektif.totalMingguEfektifGanjil * jpMinggu;
    const jamEfektifGenap = mingguEfektif.totalMingguEfektifGenap * jpMinggu;
    return {
      kelas: row.kelas, jpMinggu, jamEfektifGanjil, jamEfektifGenap,
      jamEfektifTahun: jamEfektifGanjil + jamEfektifGenap,
    };
  });

  const totalJamEfektifGanjil = rincianKelas.reduce((s, r) => s + r.jamEfektifGanjil, 0);
  const totalJamEfektifGenap = rincianKelas.reduce((s, r) => s + r.jamEfektifGenap, 0);

  return {
    tahunAjaran, namaGuru: namaGuru || "",
    totalMingguEfektifGanjil: mingguEfektif.totalMingguEfektifGanjil,
    totalMingguEfektifGenap: mingguEfektif.totalMingguEfektifGenap,
    rincianKelas, totalJamEfektifGanjil, totalJamEfektifGenap,
    totalJamEfektifTahun: totalJamEfektifGanjil + totalJamEfektifGenap,
  };
}

// ------------------------------------------------------------
// 11. DISTRIBUSI ALOKASI WAKTU 4 KOMPONEN LAYANAN
// ------------------------------------------------------------
async function getAlokasiLayanan(tahunAjaran: string, semester: string, namaGuru: string) {
  let qKelas = supabase.from("kelas_jp").select("*");
  if (namaGuru) qKelas = qKelas.eq("guru_bk_pengampu", namaGuru);
  const { data: kelasJPRows } = await qKelas;
  const rincianKelasKlasikal = (kelasJPRows || []).map((row: any) => ({ kelas: row.kelas, jpMinggu: Number(row.jp_bk_minggu || 0) }));
  const totalJamKlasikalMinggu = rincianKelasKlasikal.reduce((s, r) => s + r.jpMinggu, 0);

  const { data: dataAlokasi } = await supabase.from("alokasi_layanan").select("*")
    .eq("tahun_ajaran", tahunAjaran).eq("semester", semester).eq("guru_bk", namaGuru || "");
  const { data: dataLayanan } = await supabase.from("layanan").select("*");

  const barisJamWajib = (dataAlokasi || []).find((row: any) => row.komponen === KOMPONEN_JAM_WAJIB_SENTINEL);
  const jamWajibMinggu = barisJamWajib ? Number(barisJamWajib.persentase) : JAM_WAJIB_MINGGU_DEFAULT;

  const hasil = KOMPONEN_LAYANAN_LIST.map((komponen) => {
    const barisKomponen = (dataAlokasi || []).find((row: any) => row.komponen === komponen && !row.id_layanan);
    const persentase = barisKomponen ? Number(barisKomponen.persentase) : KOMPONEN_PERSENTASE_DEFAULT[komponen];
    const jamKomponen = jamWajibMinggu * (persentase / 100);
    const isDasar = komponen === "Layanan Dasar";

    const layananDalamKomponen = (dataLayanan || []).filter((l: any) => l.komponen === komponen);
    const rincianLayanan = layananDalamKomponen.map((l: any) => {
      const barisJam = (dataAlokasi || []).find((row: any) => row.id_layanan === l.id_layanan);
      return {
        idLayanan: l.id_layanan, namaLayanan: l.nama_layanan,
        jamAlokasi: barisJam && barisJam.jam_alokasi !== null && barisJam.jam_alokasi !== "" ? Number(barisJam.jam_alokasi) : "",
      };
    });

    return {
      komponen, persentase, jamKomponen,
      jamKlasikalMinggu: isDasar ? totalJamKlasikalMinggu : null,
      jamNonKlasikal: isDasar ? jamKomponen - totalJamKlasikalMinggu : null,
      rincianKelasKlasikal: isDasar ? rincianKelasKlasikal : [],
      rincianLayanan,
    };
  });

  const totalPersen = hasil.reduce((s, h) => s + h.persentase, 0);
  const totalJamKomponen = hasil.reduce((s, h) => s + h.jamKomponen, 0);

  return {
    tahunAjaran, semester, namaGuru: namaGuru || "", jamWajibMinggu,
    totalJamKlasikalMinggu, rincianKelasKlasikal, totalPersen, totalJamKomponen, data: hasil,
  };
}

async function simpanAlokasiLayanan(data: Record<string, any>) {
  const namaGuru = data.namaGuru || "";

  async function cariBaris(tahunAjaran: string, semester: string, komponen: string, idLayanan: string) {
    const { data: row } = await supabase.from("alokasi_layanan").select("id")
      .eq("tahun_ajaran", tahunAjaran).eq("semester", semester).eq("komponen", komponen)
      .eq("id_layanan", idLayanan || "").eq("guru_bk", namaGuru).maybeSingle();
    return row?.id ?? null;
  }

  if (data.jamWajibMinggu !== undefined && data.jamWajibMinggu !== null && data.jamWajibMinggu !== "") {
    const idJamWajib = await cariBaris(data.tahunAjaran, data.semester, KOMPONEN_JAM_WAJIB_SENTINEL, "");
    if (idJamWajib) {
      await supabase.from("alokasi_layanan").update({ persentase: data.jamWajibMinggu }).eq("id", idJamWajib);
    } else {
      await supabase.from("alokasi_layanan").insert({
        tahun_ajaran: data.tahunAjaran, semester: data.semester, komponen: KOMPONEN_JAM_WAJIB_SENTINEL,
        persentase: data.jamWajibMinggu, id_layanan: "", jam_alokasi: null, guru_bk: namaGuru,
      });
    }
  }

  for (const item of data.items || []) {
    const idKomponen = await cariBaris(data.tahunAjaran, data.semester, item.komponen, "");
    if (idKomponen) {
      await supabase.from("alokasi_layanan").update({ persentase: item.persentase }).eq("id", idKomponen);
    } else {
      await supabase.from("alokasi_layanan").insert({
        tahun_ajaran: data.tahunAjaran, semester: data.semester, komponen: item.komponen,
        persentase: item.persentase, id_layanan: "", jam_alokasi: null, guru_bk: namaGuru,
      });
    }

    for (const rincian of item.rincianLayanan || []) {
      if (rincian.jamAlokasi === "" || rincian.jamAlokasi === null || rincian.jamAlokasi === undefined) continue;
      const idLayananRow = await cariBaris(data.tahunAjaran, data.semester, item.komponen, rincian.idLayanan);
      if (idLayananRow) {
        await supabase.from("alokasi_layanan").update({ jam_alokasi: rincian.jamAlokasi }).eq("id", idLayananRow);
      } else {
        await supabase.from("alokasi_layanan").insert({
          tahun_ajaran: data.tahunAjaran, semester: data.semester, komponen: item.komponen,
          persentase: null, id_layanan: rincian.idLayanan, jam_alokasi: rincian.jamAlokasi, guru_bk: namaGuru,
        });
      }
    }
  }

  return { status: "success", message: "Distribusi alokasi layanan berhasil disimpan!" };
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

// Responden: hanya dengan token angket aktif.
async function aksesSiswa(req: Request, i: { action: string; method: string }, token: string) {
  const q = new URL(req.url).searchParams;
  const valid = async () => !!token && (await checkToken(token)).valid;
  if (req.method === "GET") {
    const a = q.get("action"), role = q.get("role") ?? "";
    if (a === "getUsers" && role === "Sekolah") return json(await getUsersByRole(role));
    if (!(await valid())) return null;
    if (a === "getLayanan" || a === "getLayananKomponen") return json(await getLayanan());
    if (a === "getPernyataan") return json(await getPernyataanByLayanan(q.get("idLayanan") || "", q.get("tipe") || ""));
    if (a === "getUsers" && ["Siswa", "Guru", "Admin"].includes(role)) return json(await getUsersByRole(role));
    return null;
  }
  // kirim isian angket: tanpa nama aksi khusus
  if (/^(simpan|set|klaim|hapus)/.test(i.action) || !(await valid())) return null;
  return json(await simpanHasilIsian(await req.clone().json()));
}
