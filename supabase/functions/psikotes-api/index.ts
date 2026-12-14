// supabase/functions/psikotes-api/index.ts
//
// Pengganti doGet()/doPost() di BACKEND.js (Apps Script) untuk aplikasi
// PersonaEdu-Pro. Kontrak SENGAJA dibuat identik dengan yang lama:
//   GET  ?action=read&sheetName=X        -> { status, data: [[...], [...]] }
//   POST { action:"insert", sheetName, data: [...] }
//   POST { action:"delete_siswa", nisn, id_tes }
//   POST { action:"update_token", tipe_token, kode_token }
// supaya script.js TIDAK PERLU diubah sama sekali, cukup ganti API_URL.
//
// PENTING -- pola INDUK:
// "Akun_Guru", "Master_Siswa", "Profil_Sekolah" TIDAK punya tabel sendiri
// di schema psikotes. Dari log script.js, ketiganya cuma pernah dibaca,
// tidak pernah ditulis dari app ini -- jadi di sini diracik on-the-fly
// dari schema biodata_siswa (guru, v_siswa_shared, config), yang berarti
// guru/siswa/data sekolah tetap 1 sumber kebenaran: dikelola lewat app
// Ruang Data Sekolah, bukan didobel-input di app ini.
//
// Deploy:
//   supabase functions deploy psikotes-api --no-verify-jwt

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

// Default schema psikotes (tabel milik app ini).
const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  db: { schema: "psikotes" },
});
// Akses baca ke schema INDUK biodata_siswa (guru, siswa, config).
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

const ID_TES_VALID = ["T01", "T02", "T03", "T04", "T05"];

// ============================================================
// SHEET VIRTUAL DARI INDUK (biodata_siswa) -- read-only
// ============================================================

// --- Akun_Guru: [Username, Password, Nama_Guru, NIP, Status, No_HP, Hak_Akses]
async function getAkunGuru() {
  const { data, error } = await induk.from("guru").select("username, password, nama_guru, nip, role");
  if (error) throw error;
  return (data ?? []).map((g) => [
    g.username, "", g.nama_guru, g.nip,   // kolom password SENGAJA kosong (dicek server: aksi login_guru)
    "Aktif",   // biodata_siswa.guru tidak punya kolom status aktif/nonaktif -> semua akun dianggap aktif
    "",        // biodata_siswa.guru tidak punya kolom No_HP
    g.role,
  ]);
}

// --- Master_Siswa: [Username, Password, Nama_Lengkap, NISN, Jenis_Kelamin, Kelas,
//                     Status_RIASEC, Status_Bakat, Status_GayaBelajar, Status_Kepribadian, Status_Kebiasaan]
// Status_X dihitung dari psikotes.rekap_hasil_akhir (bukan dari biodata_siswa).
async function getMasterSiswa() {
  const [{ data: siswa, error: e1 }, { data: rekap, error: e2 }] = await Promise.all([
    induk.from("v_siswa_shared").select("nisn, nama_lengkap, kelas, jenis_kelamin, status_sekolah"),
    db.from("rekap_hasil_akhir").select("nisn, dominan_riasec, dominan_bakat, dominan_gayabelajar, dominan_kepribadian, kategori_kebiasaan"),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;

  // Ringkas status tes per NISN (ada minimal 1 baris rekap dgn kolom dominan terisi -> "Selesai")
  const statusPerNisn: Record<string, { riasec: boolean; bakat: boolean; gaya: boolean; kepribadian: boolean; kebiasaan: boolean }> = {};
  for (const r of rekap ?? []) {
    const s = statusPerNisn[r.nisn] ?? { riasec: false, bakat: false, gaya: false, kepribadian: false, kebiasaan: false };
    if (r.dominan_riasec) s.riasec = true;
    if (r.dominan_bakat) s.bakat = true;
    if (r.dominan_gayabelajar) s.gaya = true;
    if (r.dominan_kepribadian) s.kepribadian = true;
    if (r.kategori_kebiasaan) s.kebiasaan = true;
    statusPerNisn[r.nisn] = s;
  }

  return (siswa ?? [])
    .filter((s) => (s.status_sekolah ?? "Aktif") === "Aktif")
    .map((s) => {
      const st = statusPerNisn[s.nisn] ?? { riasec: false, bakat: false, gaya: false, kepribadian: false, kebiasaan: false };
      return [
        s.nisn, s.nisn, s.nama_lengkap, s.nisn, s.jenis_kelamin, s.kelas,
        st.riasec ? "Selesai" : "Belum",
        st.bakat ? "Selesai" : "Belum",
        st.gaya ? "Selesai" : "Belum",
        st.kepribadian ? "Selesai" : "Belum",
        st.kebiasaan ? "Selesai" : "Belum",
      ];
    });
}

// --- Profil_Sekolah: [Pemerintah, Instansi, Sekolah, Bimbingan_Konseling, Alamat,
//                       Tahun_Ajaran, Semester, Kepala_Sekolah, NIP, Logo_Kiri, Logo_Kanan]
async function getProfilSekolah() {
  const { data, error } = await induk.from("config").select("key, value");
  if (error) throw error;
  const cfg: Record<string, string> = {};
  for (const row of data ?? []) cfg[row.key] = row.value ?? "";

  return [[
    cfg.HEADER_1 ?? "",
    cfg.HEADER_2 ?? "",
    cfg.NAMA_SEKOLAH ?? "",
    cfg.BIMBINGAN_KONSELING ?? "Bimbingan dan Konseling",
    cfg.ALAMAT ?? "",
    cfg.TAHUN_PELAJARAN ?? "",
    cfg.SEMESTER ?? "",
    cfg.KEPSEK_NAMA ?? "",
    cfg.KEPSEK_ID_NUMBER ?? "",
    cfg.LOGO_KIRI ?? "",
    cfg.LOGO_KANAN ?? "",
  ]];
}

// ============================================================
// SHEET LOKAL (schema psikotes)
// ============================================================

async function getMasterTes() {
  const { data, error } = await db.from("master_tes").select("id_tes, nama_tes, deskripsi_singkat, jumlah_soal").order("id_tes");
  if (error) throw error;
  return (data ?? []).map((r) => [r.id_tes, r.nama_tes, r.deskripsi_singkat, r.jumlah_soal]);
}

async function getBankSoal() {
  const { data, error } = await db.from("bank_soal")
    .select("id_soal, id_tes, nomor_soal, teks_pertanyaan, opsi_a, opsi_b, opsi_c, opsi_d, opsi_e, kategori_skor")
    .order("id_tes").order("nomor_soal");
  if (error) throw error;
  return (data ?? []).map((r) => [
    r.id_soal, r.id_tes, r.nomor_soal, r.teks_pertanyaan,
    r.opsi_a, r.opsi_b, r.opsi_c, r.opsi_d, r.opsi_e, r.kategori_skor,
  ]);
}

async function getNormaInterpretasi() {
  const { data, error } = await db.from("norma_interpretasi").select("id_tes, kategori_hasil, deskripsi_singkat, saran_pengembangan").order("id_tes");
  if (error) throw error;
  return (data ?? []).map((r) => [r.id_tes, r.kategori_hasil, r.deskripsi_singkat, r.saran_pengembangan]);
}

async function getJawabanMentah() {
  const { data, error } = await db.from("jawaban_mentah")
    .select("waktu_isi, nisn, nama_siswa, jenis_kelamin, kelas, tahun_ajaran, semester, id_tes, waktu_penyelesaian, dimensi_1, dimensi_2, dimensi_3, dimensi_4, dimensi_5, jawaban")
    .order("id");
  if (error) throw error;
  return (data ?? []).map((r) => {
    const jwb = Array.isArray(r.jawaban) ? [...r.jawaban] : [];
    while (jwb.length < 54) jwb.push("");
    return [
      r.waktu_isi, r.nisn, r.nama_siswa, r.jenis_kelamin, r.kelas, r.tahun_ajaran, r.semester,
      r.id_tes, r.waktu_penyelesaian, r.dimensi_1, r.dimensi_2, r.dimensi_3, r.dimensi_4, r.dimensi_5,
      ...jwb,
    ];
  });
}

const REKAP_COLUMNS = [
  "nisn", "nama_siswa", "jenis_kelamin", "kelas", "tahun_ajaran", "semester", "total_waktu_penyelesaian",
  "skor_r", "skor_i", "skor_a", "skor_s", "skor_e", "skor_c", "dominan_riasec",
  "skor_ling", "skor_log", "skor_spas", "skor_kin", "skor_mus", "skor_inter", "skor_intra", "skor_nat", "skor_eks", "dominan_bakat",
  "skor_visual", "skor_auditori", "skor_kinestetik", "dominan_gayabelajar",
  "skor_o_kep", "skor_c_kep", "skor_e_kep", "skor_a_kep", "skor_n_kep", "dominan_kepribadian",
  "keb_manajemen_waktu", "keb_motivasi_presensi", "keb_konsentrasi_strategi", "keb_regulasi_digital",
  "keb_kecemasan_integritas", "total_skor_kebiasaan", "kategori_kebiasaan",
] as const;

async function getRekapHasilAkhir() {
  const { data, error } = await db.from("rekap_hasil_akhir").select(REKAP_COLUMNS.join(", ")).order("id");
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => REKAP_COLUMNS.map((c) => r[c] ?? ""));
}

async function getDatabaseToken() {
  const { data, error } = await db.from("database_token").select("tipe_token, kode_token");
  if (error) throw error;
  return (data ?? []).map((r) => [r.tipe_token, r.kode_token]);
}

// ============================================================
// ACTION: read
// ============================================================
async function readSheet(sheetName: string) {
  switch (sheetName) {
    case "Akun_Guru": return await getAkunGuru();
    case "Master_Siswa": return await getMasterSiswa();
    case "Profil_Sekolah": return await getProfilSekolah();
    case "Master_Tes": return await getMasterTes();
    case "Bank_Soal": return await getBankSoal();
    case "Norma_Interpretasi": return await getNormaInterpretasi();
    case "Jawaban_Mentah": return await getJawabanMentah();
    case "Rekap_Hasil_Akhir": return await getRekapHasilAkhir();
    case "Database_Token": return await getDatabaseToken();
    default: throw new Error(`Sheet tidak dikenal: ${sheetName}`);
  }
}

// ============================================================
// ACTION: insert (dipakai untuk Jawaban_Mentah & Rekap_Hasil_Akhir)
// ============================================================
async function insertRow(sheetName: string, dataArray: unknown[]) {
  if (!Array.isArray(dataArray)) throw new Error("data harus berupa array");

  if (sheetName === "Jawaban_Mentah") {
    const row = {
      waktu_isi: dataArray[0] ?? "",
      nisn: dataArray[1] ?? "",
      nama_siswa: dataArray[2] ?? "",
      jenis_kelamin: dataArray[3] ?? "",
      kelas: dataArray[4] ?? "",
      tahun_ajaran: dataArray[5] ?? "",
      semester: dataArray[6] ?? "",
      id_tes: dataArray[7] ?? "",
      waktu_penyelesaian: dataArray[8] ?? "",
      dimensi_1: dataArray[9] ?? "",
      dimensi_2: dataArray[10] ?? "",
      dimensi_3: dataArray[11] ?? "",
      dimensi_4: dataArray[12] ?? "",
      dimensi_5: dataArray[13] ?? "",
      jawaban: dataArray.slice(14, 68).map((v) => (v === undefined || v === null ? "" : String(v))),
    };
    const { error } = await db.from("jawaban_mentah").insert(row);
    if (error) throw error;
    return;
  }

  if (sheetName === "Rekap_Hasil_Akhir") {
    const row: Record<string, unknown> = {};
    REKAP_COLUMNS.forEach((col, i) => {
      const v = dataArray[i];
      row[col] = v === "" || v === undefined ? null : v;
    });
    const { error } = await db.from("rekap_hasil_akhir").insert(row);
    if (error) throw error;
    return;
  }

  throw new Error(`Insert ke sheet "${sheetName}" tidak didukung dari app ini`);
}

// ============================================================
// ACTION: delete_siswa (hapus jawaban & rekap 1 siswa, per-tes atau ALL)
// ============================================================
const DOMINAN_COLUMN_BY_TES: Record<string, string> = {
  T01: "dominan_riasec",
  T02: "dominan_bakat",
  T03: "dominan_gayabelajar",
  T04: "dominan_kepribadian",
  T05: "kategori_kebiasaan",
};

async function deleteSiswa(nisn: string, idTes: string) {
  if (!nisn) throw new Error("NISN wajib diisi");
  const target = idTes || "ALL";

  if (target === "ALL") {
    const { error: e1 } = await db.from("jawaban_mentah").delete().eq("nisn", nisn);
    if (e1) throw e1;
    const { error: e2 } = await db.from("rekap_hasil_akhir").delete().eq("nisn", nisn);
    if (e2) throw e2;
    return;
  }

  if (!ID_TES_VALID.includes(target)) throw new Error("ID Tes tidak valid");

  const { error: e1 } = await db.from("jawaban_mentah").delete().eq("nisn", nisn).eq("id_tes", target);
  if (e1) throw e1;

  const col = DOMINAN_COLUMN_BY_TES[target];
  const { error: e2 } = await db.from("rekap_hasil_akhir").delete().eq("nisn", nisn).not(col, "is", null);
  if (e2) throw e2;
}

// ============================================================
// ACTION: update_token
// ============================================================
async function updateToken(tipeToken: string, kodeToken: string) {
  if (!tipeToken) throw new Error("Tipe token wajib diisi");
  const { error } = await db.from("database_token").upsert(
    { tipe_token: tipeToken, kode_token: kodeToken ?? "" },
    { onConflict: "tipe_token" },
  );
  if (error) throw error;
}

// ============================================================
// SERVER
// ============================================================
layani("login_guru", (i) => i.action !== "login_guru", async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  try {
    if (req.method === "GET") {
      const url = new URL(req.url);
      const action = url.searchParams.get("action");
      const sheetName = url.searchParams.get("sheetName");
      if (action === "read" && sheetName) {
        const data = await readSheet(sheetName);
        return json({ status: "success", data });
      }
      return json({ status: "error", message: "Parameter tidak valid." });
    }

    if (req.method === "POST") {
      let body: Record<string, any> = {};
      try {
        body = await req.json();
      } catch {
        return json({ status: "error", message: "Body bukan JSON valid" }, 400);
      }

      if (body.action === "login_guru") {
        const g = await loginGuruRpc(induk, body.username, body.password);
        return g
          ? json({ status: "success", data: [g.username, g.nama_guru, g.nip, g.role] })
          : json({ status: "error", message: "Username atau Password salah." });
      }
      if (body.action === "insert") {
        await insertRow(body.sheetName, body.data);
        return json({ status: "success", message: "Data berhasil disimpan." });
      }
      if (body.action === "delete_siswa") {
        await deleteSiswa(body.nisn, body.id_tes || "ALL");
        return json({ status: "success" });
      }
      if (body.action === "update_token") {
        await updateToken(body.tipe_token, body.kode_token);
        return json({ status: "success", message: "Token berhasil diperbarui." });
      }
      return json({ status: "error", message: "Action tidak dikenal" });
    }

    return json({ status: "error", message: "Method tidak didukung" }, 405);
  } catch (error) {
    return json({ status: "error", message: String((error as Error)?.message ?? error) });
  }
}, aksesSiswa);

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

// Siswa: hanya dengan token kelas dari guru, dan hanya data kelasnya.
async function aksesSiswa(req: Request, _i: unknown, token: string) {
  const q = new URL(req.url).searchParams;
  const baca = async (n: string): Promise<any[]> => (await readSheet(n)) as any[];
  const tokens = await baca("Database_Token");
  const kelas = new Set(tokens.filter((t) => token && t[0] !== "TOKEN_TES_UMUM" && t[1] === token).map((t) => t[0]));
  const siswa = async () => (await baca("Master_Siswa")).filter((r) => kelas.has(r[5]));

  if (req.method === "GET") {
    if (q.get("action") !== "read") return null;
    const n = q.get("sheetName") ?? "";
    const ok = (data: unknown) => json({ status: "success", data });
    if (n === "Profil_Sekolah") return ok(await baca(n));
    if (!kelas.size) {
      // Sebelum token benar: hanya daftar nama kelas
      if (n === "Master_Siswa") {
        const daftar = [...new Set((await baca(n)).map((r) => r[5]))];
        return ok(daftar.map((k) => ["", "", "", "", "", k, "", "", "", "", ""]));
      }
      return ok([]);
    }
    if (n === "Akun_Guru") return ok([]);
    if (n === "Database_Token") return ok(tokens.filter((t) => kelas.has(t[0]) || t[0] === "TOKEN_TES_UMUM"));
    if (n === "Master_Siswa") return ok(await siswa());
    if (["Master_Tes", "Bank_Soal", "Norma_Interpretasi"].includes(n)) return ok(await baca(n));
    if (n === "Jawaban_Mentah" || n === "Rekap_Hasil_Akhir") {
      const nisn = new Set((await siswa()).map((r) => String(r[3])));
      const kolom = n === "Jawaban_Mentah" ? 1 : REKAP_COLUMNS.indexOf("nisn");
      return ok((await baca(n)).filter((r) => nisn.has(String(r[kolom]))));
    }
    return null;
  }

  if (!kelas.size) return null;
  const b = await req.clone().json();
  if (b.action !== "insert" || !Array.isArray(b.data)) return null;
  const kolom = b.sheetName === "Jawaban_Mentah" ? 1 : b.sheetName === "Rekap_Hasil_Akhir" ? REKAP_COLUMNS.indexOf("nisn") : -1;
  if (kolom < 0 || !(await siswa()).some((r) => String(r[3]) === String(b.data[kolom]))) return null;
  await insertRow(b.sheetName, b.data);
  return json({ status: "success", message: "Data berhasil disimpan." });
}