// supabase/functions/biodata-api/index.ts
//
// Pengganti doPost() di BACKEND.js (Apps Script). Kontrak input/output
// SENGAJA dibuat identik: terima POST { action, ...params }, balas JSON
// { status: "success"|"error", ... } -- supaya script.js di frontend
// TIDAK PERLU diubah selain URL-nya.
//
// Deploy:
//   supabase functions deploy biodata-api --no-verify-jwt
// (--no-verify-jwt supaya bisa dipanggil langsung seperti URL Apps Script
//  publik, tanpa header Authorization dari browser)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// service_role -> akses penuh ke semua tabel, setara Apps Script yang
// punya akses penuh ke Spreadsheet-nya sendiri. RLS di-bypass otomatis.
const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  db: { schema: "biodata_siswa" },
});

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

// Field DATA UTAMA yang hanya boleh diubah ADMIN -- persis FIELD_TERKUNCI_SISWA
const FIELD_TERKUNCI_SISWA = ["NISN", "Nama_Lengkap", "Kelas", "Status_Sekolah", "Jenis_Kelamin"];

// Key config yang boleh diubah lewat menu Pengaturan (whitelist, supaya tidak ada
// key sembarangan yang bisa disisipkan dari frontend).
const CONFIG_EDITABLE_KEYS = [
  "HEADER_1", "HEADER_2", "HEADER_3", "ALAMAT_2", "NAMA_SEKOLAH", "ALAMAT", "LOGO_KIRI", "LOGO_KANAN", "LOGO_KIRI_ASLI", "LOGO_KANAN_ASLI",
  "KOTA", "ZONA_WAKTU", "JENIS_KEPALA",
  "KEPSEK_NAMA", "KEPSEK_STATUS_ID", "KEPSEK_ID_NUMBER", "KEPSEK_JABATAN",
  "KEPSEK_PANGKAT", "KEPSEK_GOLONGAN", "KEPSEK_KELAMIN",
  "TAHUN_PELAJARAN", "SEMESTER",
];
const STATUS_ID_VALID = ["NIP", "NI PPPK", "NIY", "NUPTK"];

// Kolom DB (snake_case) <-> Key JSON yang dipakai frontend (PascalCase),
// supaya payload dari script.js tidak perlu diubah sama sekali.
const SISWA_COLUMN_MAP: Record<string, string> = {
  Username: "username", Password: "password", NISN: "nisn", Nama_Lengkap: "nama_lengkap",
  Kelas: "kelas", Foto_URL: "foto_url", Nama_Panggilan: "nama_panggilan",
  Tempat_Lahir: "tempat_lahir", Tanggal_Lahir: "tanggal_lahir", Jenis_Kelamin: "jenis_kelamin",
  Agama: "agama", Anak_Ke: "anak_ke", Dari_Bersaudara: "dari_bersaudara",
  Alamat_Siswa: "alamat_siswa", Tinggal_Bersama: "tinggal_bersama", No_HP_Siswa: "no_hp_siswa",
  Gol_Darah: "gol_darah", Riwayat_Penyakit: "riwayat_penyakit", Riwayat_Pengobatan: "riwayat_pengobatan",
  Tinggi_Badan: "tinggi_badan", Berat_Badan: "berat_badan", Hobi: "hobi", Minat: "minat",
  Hal_Disukai: "hal_disukai", Hal_Tidak_Disukai: "hal_tidak_disukai", Cita_Cita: "cita_cita",
  Riwayat_Tinggal_Kelas: "riwayat_tinggal_kelas", Status_Sekolah: "status_sekolah",
  Nama_Ayah: "nama_ayah", Pek_Ayah: "pek_ayah", Penghasilan_Ayah: "penghasilan_ayah",
  Alamat_Ayah: "alamat_ayah", No_HP_Ayah: "no_hp_ayah", Nama_Ibu: "nama_ibu", Pek_Ibu: "pek_ibu",
  Penghasilan_Ibu: "penghasilan_ibu", Alamat_Ibu: "alamat_ibu", No_HP_Ibu: "no_hp_ibu",
  Status_Anak: "status_anak", Nama_Wali: "nama_wali", Alamat_Wali: "alamat_wali",
  No_HP_Wali: "no_hp_wali", Hubungan_Wali: "hubungan_wali",
};
const REVERSE_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(SISWA_COLUMN_MAP).map(([k, v]) => [v, k])
);

function rowToFrontend(row: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [dbCol, val] of Object.entries(row)) {
    if (dbCol === "password") continue; // hash TIDAK dikirim ke browser
    out[REVERSE_MAP[dbCol] ?? dbCol] = val;
  }
  return out;
}
function frontendToRow(data: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(data)) {
    if (SISWA_COLUMN_MAP[key]) out[SISWA_COLUMN_MAP[key]] = val === undefined ? null : String(val);
  }
  return out;
}

// Verifikasi role ASLI dari DB (bukan dari klaim frontend) sebelum aksi sensitif.
async function requireAdmin(username?: string) {
  if (!username) throw new Error("Akses ditolak: sesi tidak valid, silakan login ulang");
  const { data } = await supabase.from("guru").select("role").eq("username", username).maybeSingle();
  if (!data || data.role !== "ADMIN") throw new Error("Akses ditolak: hanya Admin yang boleh melakukan aksi ini");
}


// ---------------------------------------------------------------------------
// SESI: semua aksi (kecuali login) WAJIB membawa token. Identitas & role diambil dari
// hasil pemeriksaan token di database, BUKAN dari kiriman browser.
// ---------------------------------------------------------------------------
const SESI_HABIS = { status: "error", code: "SESI_HABIS", message: "Sesi Anda berakhir. Silakan login ulang." };
type Sesi = { username: string; tipe: "guru" | "siswa"; role: string };

async function sesiInfo(token: unknown): Promise<Sesi | null> {
  const t = String(token ?? "");
  if (t.length < 16) return null;
  const { data, error } = await supabase.rpc("sesi_info", { p_token: t });
  if (error) throw error;
  return Array.isArray(data) && data.length ? (data[0] as Sesi) : null;
}

async function buatToken(username: string, password: string): Promise<string> {
  // Login lewat Super App: password = "sso:<token>" -> token yang sama dipakai terus.
  if (String(password).startsWith("sso:")) return String(password).slice(4);
  const { data, error } = await supabase.rpc("buat_sso_token", { p_username: username });
  if (error) throw error;
  return String(data);
}

// NISN milik siswa yang sedang login (username siswa dicocokkan ke tabel siswa).
async function nisnSiswa(username: string): Promise<string> {
  const { data } = await supabase.from("siswa").select("nisn").eq("username", username).maybeSingle();
  return data?.nisn ? String(data.nisn) : "";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  let params: Record<string, any> = {};
  try {
    params = await req.json();
  } catch {
    return json({ status: "error", message: "Body bukan JSON valid" }, 400);
  }
  const action = params.action;

  try {
    let sesi: Sesi | null = null;
    if (action === "get_config") {
      // Dipanggil juga SEBELUM login (dropdown kelas & nama sekolah) -> tanpa sesi hanya data minimal.
      sesi = await sesiInfo(params.token);
    } else if (action !== "login") {
      sesi = await sesiInfo(params.token);
      if (!sesi) return json(SESI_HABIS);
      params.username = sesi.username;                 // identitas dari server, bukan dari klien
    }
    const isGuru = sesi?.tipe === "guru";
    const wajibGuru = () => {
      if (!isGuru) throw new Error("Akses ditolak: hanya guru yang boleh melakukan aksi ini");
    };

    switch (action) {
      case "login":
        return json(await handleLogin(params.username, params.password));
      case "get_all_students":
        wajibGuru();
        return json(await getAllStudents());
      case "get_student_detail": {
        // Siswa hanya boleh melihat datanya sendiri.
        if (!isGuru && String(params.nisn) !== await nisnSiswa(sesi!.username)) {
          return json({ status: "error", message: "Akses ditolak: Anda hanya dapat melihat data sendiri." });
        }
        return json(await getStudentDetail(params.nisn));
      }
      case "submit_update_request": {
        // Guru biasa (non-ADMIN) tidak boleh mengajukan perubahan sama sekali.
        if (isGuru && sesi!.role !== "ADMIN") {
          return json({ status: "error", message: "Akses ditolak: Guru BK non-admin hanya bisa melihat data siswa." });
        }
        // Siswa hanya boleh mengajukan perubahan untuk dirinya sendiri.
        if (!isGuru && String(params.nisn_lama) !== await nisnSiswa(sesi!.username)) {
          return json({ status: "error", message: "Akses ditolak: Anda hanya dapat mengubah data sendiri." });
        }
        // role diambil dari sesi (bukan kiriman browser) supaya kolom terkunci tidak bisa dilewati.
        return json(await submitUpdateRequest(params.data, params.nisn_lama, isGuru ? sesi!.role : "SISWA"));
      }
      case "get_pending_requests":
        wajibGuru();
        return json(await getPendingRequests());
      case "approve_request":
        await requireAdmin(params.username);
        return json(await approveRequest(params.id_request, params.status, params.alasan));
      case "delete_student":
        await requireAdmin(params.username);
        return json(await deleteStudent(params.nisn));
      case "add_student":
        await requireAdmin(params.username);
        return json(await addStudent(params.data));
      case "get_dashboard_stats":
        wajibGuru();
        return json(await getDashboardStats());
      case "upload_foto":
        // Siswa hanya boleh mengunggah foto dirinya sendiri.
        if (!isGuru && String(params.nisn) !== await nisnSiswa(sesi!.username)) {
          return json({ status: "error", message: "Akses ditolak: Anda hanya dapat mengubah foto sendiri." });
        }
        return json(await uploadFoto(params.data, params.filename, params.nisn));
      case "get_config":
        return json(await getAppConfig(!!sesi));
      case "update_config":
        await requireAdmin(params.username);
        return json(await updateConfig(params.data));
      case "add_tahun_ajaran": {
        await requireAdmin(params.username);
        const th = String(params.tahun ?? "").trim();
        const m = th.match(/^(\d{4})\/(\d{4})$/);
        if (!m || Number(m[2]) !== Number(m[1]) + 1) return json({ status: "error", message: "Format harus seperti 2027/2028" });
        const { error } = await supabase.from("tahun_ajaran").insert({ id_tahun: th, nama_tahun: th });
        if (error) return json({ status: "error", message: error.code === "23505" ? "Tahun ajaran sudah ada" : error.message });
        const s = await supabase.rpc("sinkron_periode");
        // sebarkan tahun baru ke SIPEDAS & SIAP BK
        return json(s.error ? { status: "error", message: s.error.message } : { status: "success" });
      }
      case "delete_tahun_ajaran": {
        await requireAdmin(params.username);
        const { error } = await supabase.rpc("hapus_tahun_ajaran", { p_tahun: String(params.tahun ?? "") });
        return json(error ? { status: "error", message: error.message } : { status: "success" });
      }
      case "get_profil_guru": {
        wajibGuru();
        const { data, error } = await supabase.schema("sobat_bk").from("profil_guru").select("*").eq("username", params.username).maybeSingle();
        return json(error ? { status: "error", message: error.message } : { status: "success", data: data ?? {} });
      }
      case "upload_foto_guru":
        wajibGuru();   // params.username = pemilik token, jadi hanya foto sendiri
        return json(await uploadFotoGuru(params.username, String(params.foto ?? "")));
      case "update_guru_profile":
        wajibGuru();   // params.username sudah = pemilik token, jadi hanya bisa mengubah profil sendiri
        return json(await updateGuruProfile(params.username, params.data));
      case "bulk_add_students":
        await requireAdmin(params.username);
        return json(await bulkAddStudents(params.rows));
      case "get_teachers":
        wajibGuru();
        return json(await getTeachers());
      case "add_teacher":
        await requireAdmin(params.username);
        return json(await addTeacher(params.data));
      case "update_teacher":
        await requireAdmin(params.username);
        return json(await updateTeacher(params.id, params.data));
      case "delete_teacher":
        await requireAdmin(params.username);
        return json(await deleteTeacher(params.id));
      case "bulk_add_teachers":
        await requireAdmin(params.username);
        return json(await bulkAddTeachers(params.rows));
      case "get_kelas_list":
        await requireAdmin(params.username);
        return json(await getKelasList());
      case "add_kelas":
        await requireAdmin(params.username);
        return json(await addKelas(params.data));
      case "update_kelas":
        await requireAdmin(params.username);
        return json(await updateKelas(params.id, params.data));
      case "delete_kelas":
        await requireAdmin(params.username);
        return json(await deleteKelas(params.id));
      case "get_bk_accounts":
        wajibGuru();
        return json(await getBkAccounts());
      case "add_bk_account":
        await requireAdmin(params.username);
        return json(await addBkAccount(params.data));
      case "delete_bk_account":
        await requireAdmin(params.username);
        return json(await deleteBkAccount(params.id, params.username));
      case "reset_bk_password":
        await requireAdmin(params.username);
        return json(await resetBkPassword(params.id, params.new_password));
      case "get_kode_siswa": {
        await requireAdmin(params.username);
        const [s, k] = await Promise.all([
          supabase.from("siswa").select("nisn,nama_lengkap,kelas").eq("status_sekolah", "Aktif").order("nama_lengkap"),
          supabase.from("kode_siswa").select("nisn,kode"),
        ]);
        if (s.error || k.error) throw new Error((s.error || k.error)!.message);
        const peta = new Map((k.data ?? []).map((r: any) => [r.nisn, r.kode]));
        return json({ status: "success", data: (s.data ?? []).map((r: any) => ({ nisn: r.nisn, nama: r.nama_lengkap, kelas: r.kelas, kode: peta.get(r.nisn) ?? "" })) });
      }
      case "set_kode_siswa": {
        await requireAdmin(params.username);
        const abjad = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        const kode = String(params.kode ?? "").trim() ||
          Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => abjad[n % 32]).join("");
        const { error } = await supabase.rpc("atur_kode_siswa", { p_nisn: String(params.nisn), p_kode: kode });
        return json(error ? { status: "error", message: error.message } : { status: "success" });
      }
      case "acak_kode_siswa": {
        await requireAdmin(params.username);
        const { error } = await supabase.rpc("acak_kode_kelas", { p_kelas: String(params.kelas), p_semua: !!params.semua });
        return json(error ? { status: "error", message: error.message } : { status: "success" });
      }
      default:
        return json({ status: "error", message: "Action tidak dikenal" });
    }
  } catch (err) {
    return json({ status: "error", message: String(err) });
  }
});

// --- 1. LOGIN (guru dulu, lalu siswa -- sama urutan seperti Apps Script) ---
async function handleLogin(username: string, password: string) {
  const guru = await loginGuruRpc(supabase, username, password);
  if (guru) {
    return {
      status: "success", role: guru.role || "ADMIN", nama: guru.nama_guru, nip: guru.nip,
      username: guru.username, mapel: guru.mapel, status_id: guru.status_id || "NIP",
      kelamin: guru.kelamin || "Laki-laki",
      token: await buatToken(guru.username, password),
    };
  }

  const siswa = await loginSiswaRpc(supabase, username, String(password ?? "").trim().toUpperCase());
  if (siswa) {
    return { status: "success", role: "SISWA", nama: siswa.nama_lengkap, nisn: siswa.nisn, data: rowToFrontend(siswa),
             token: await buatToken(siswa.username, password) };
  }

  return { status: "error", message: "Login Gagal" };
}

// --- 2. GET ALL STUDENTS ---
async function getAllStudents() {
  const { data, error } = await supabase.from("siswa").select("*").order("id");
  if (error) return { status: "error", message: error.message };
  return { status: "success", data: data.map(rowToFrontend) };
}

// --- 3. GET STUDENT DETAIL ---
async function getStudentDetail(nisn: string) {
  const { data, error } = await supabase.from("siswa").select("*").eq("nisn", String(nisn)).maybeSingle();
  if (error) return { status: "error", message: error.message };
  if (!data) return { status: "error", message: "Siswa tidak ditemukan" };
  return { status: "success", data: rowToFrontend(data) };
}

// --- 4. SUBMIT UPDATE REQUEST (approval flow) ---
async function submitUpdateRequest(data: Record<string, any>, nisnLama: string, role: string) {
  const dataPerubahan = { ...data };
  if (role !== "ADMIN") {
    for (const f of FIELD_TERKUNCI_SISWA) delete dataPerubahan[f];
  }
  const { error } = await supabase.from("req_update").insert({
    nisn_pemohon: String(nisnLama),
    nama_siswa: data.Nama_Lengkap ?? null,
    data_perubahan: dataPerubahan,
    status: "PENDING",
  });
  if (error) return { status: "error", message: error.message };
  return { status: "success", message: "Permintaan perubahan terkirim, menunggu persetujuan." };
}

// --- 5. GET PENDING REQUESTS ---
async function getPendingRequests() {
  const { data, error } = await supabase
    .from("req_update").select("*").eq("status", "PENDING").order("id", { ascending: false });
  if (error) return { status: "error", message: error.message };
  return {
    status: "success",
    data: data.map((r) => ({
      id: r.id, waktu: r.waktu, nisn: r.nisn_pemohon, nama: r.nama_siswa, data_baru: r.data_perubahan,
    })),
  };
}

// --- 6. APPROVE / REJECT REQUEST (dengan anti-duplikasi NISN, setara logic asli) ---
async function approveRequest(idRequest: number, status: string, alasan: string) {
  const { data: reqRow, error: reqErr } = await supabase
    .from("req_update").select("*").eq("id", idRequest).maybeSingle();
  if (reqErr || !reqRow) return { status: "error", message: "Request tidak ditemukan" };

  if (status === "DISETUJUI") {
    const newData = reqRow.data_perubahan ?? {};
    const nisnBaru = newData.NISN;

    if (nisnBaru && String(nisnBaru) !== String(reqRow.nisn_pemohon)) {
      const { data: bentrok } = await supabase
        .from("siswa").select("id").eq("nisn", String(nisnBaru)).neq("nisn", reqRow.nisn_pemohon).maybeSingle();
      if (bentrok) {
        await supabase.from("req_update").update({
          status: "PENDING",
          alasan_guru: `Gagal: NISN baru (${nisnBaru}) sudah dipakai siswa lain.`,
        }).eq("id", idRequest);
        return { status: "error", message: `NISN baru (${nisnBaru}) sudah dipakai siswa lain. Permintaan dikembalikan ke status PENDING.` };
      }
    }

    const updatePayload = frontendToRow(newData);
    delete updatePayload.username; // ikut trigger, jangan ditimpa manual
    delete updatePayload.password;

    const { error: updErr } = await supabase
      .from("siswa").update(updatePayload).eq("nisn", reqRow.nisn_pemohon);
    if (updErr) return { status: "error", message: updErr.message };
  }

  await supabase.from("req_update").update({ status, alasan_guru: alasan ?? null }).eq("id", idRequest);
  return { status: "success", message: "Berhasil diproses: " + status };
}

// --- 7. DELETE STUDENT ---
async function deleteStudent(nisn: string) {
  const { error, count } = await supabase.from("siswa").delete({ count: "exact" }).eq("nisn", String(nisn));
  if (error) return { status: "error", message: error.message };
  if (!count) return { status: "error", message: "Tidak ditemukan" };
  return { status: "success", message: "Terhapus" };
}

// --- 8. ADD STUDENT ---
async function addStudent(dataObj: Record<string, any>) {
  const { data: existing } = await supabase.from("siswa").select("id").eq("nisn", String(dataObj.NISN)).maybeSingle();
  if (existing) return { status: "error", message: "NISN sudah ada!" };

  const { error } = await supabase.from("siswa").insert({
    nisn: String(dataObj.NISN || ""),
    nama_lengkap: String(dataObj.Nama_Lengkap || ""),
    kelas: String(dataObj.Kelas || ""),
    jenis_kelamin: String(dataObj.Jenis_Kelamin || ""),
    status_sekolah: "Aktif",
  });
  if (error) return { status: "error", message: error.message };
  return { status: "success", message: "Siswa ditambahkan" };
}

// --- 9. DASHBOARD STATS ---
async function getDashboardStats() {
  const { data, error } = await supabase.from("siswa").select("kelas, jenis_kelamin, status_sekolah");
  if (error) return { status: "error", message: error.message };

  let totalSiswa = 0, totalL = 0, totalP = 0;
  const kelasStats: Record<string, { nama: string; l: number; p: number; total: number }> = {};

  for (const row of data) {
    if (["Keluar", "Pindah", "Lulus"].includes(row.status_sekolah)) continue;
    totalSiswa++;
    const jk = String(row.jenis_kelamin || "").toLowerCase();
    const kelas = row.kelas || "Tanpa Kelas";
    if (jk.includes("laki")) totalL++; else if (jk.includes("perempuan")) totalP++;
    if (!kelasStats[kelas]) kelasStats[kelas] = { nama: kelas, l: 0, p: 0, total: 0 };
    kelasStats[kelas].total++;
    if (jk.includes("laki")) kelasStats[kelas].l++; else if (jk.includes("perempuan")) kelasStats[kelas].p++;
  }
  const listKelasStats = Object.values(kelasStats).sort((a, b) => a.nama.localeCompare(b.nama));
  return { status: "success", data: { total: totalSiswa, laki: totalL, perempuan: totalP, total_kelas: listKelasStats.length, detail_kelas: listKelasStats } };
}

// --- 10. UPLOAD FOTO (Supabase Storage, pengganti Google Drive) ---
async function uploadFoto(base64Data: string, filename: string, nisn: string) {
  try {
    const match = base64Data.match(/^data:(.+);base64,(.+)$/);
    if (!match) return { status: "error", message: "Format data foto tidak valid" };
    const contentType = match[1];
    const bytes = Uint8Array.from(atob(match[2]), (c) => c.charCodeAt(0));

    const path = `${nisn}/${filename}`;
    const { error: upErr } = await supabase.storage
      .from("foto-siswa")
      .upload(path, bytes, { contentType, upsert: true });
    if (upErr) return { status: "error", message: upErr.message };

    const { data: pub } = supabase.storage.from("foto-siswa").getPublicUrl(path);
    return { status: "success", url: pub.publicUrl };
  } catch (e) {
    return { status: "error", message: String(e) };
  }
}

// Foto Guru BK: JPEG maksimal 50 KB, satu berkas per guru (ditimpa, tidak menumpuk)
async function uploadFotoGuru(username: string, foto: string) {
  const b64 = foto.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/)?.[1];
  if (!b64 || b64.length > 70000) return { status: "error", message: "Foto harus JPEG maksimal 50 KB" };
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  if (bytes.length > 51200 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return { status: "error", message: "Foto harus JPEG maksimal 50 KB" };

  const g = await supabase.from("guru").select("id,nama_guru").eq("username", username).single();
  if (g.error) return { status: "error", message: g.error.message };
  const path = `guru/${g.data.id}.jpg`;
  const bucket = supabase.storage.from("foto-siswa");
  const up = await bucket.upload(path, bytes, { contentType: "image/jpeg", upsert: true });
  if (up.error) return { status: "error", message: up.error.message };
  const url = `${bucket.getPublicUrl(path).data.publicUrl}?v=${Date.now()}`;

  const p = await supabase.schema("sobat_bk").from("profil_guru")
    .upsert({ username, nama_lengkap: g.data.nama_guru ?? username, url_foto_profil: url }, { onConflict: "username" });
  if (p.error) return { status: "error", message: p.error.message };
  return { status: "success", url };
}

// --- 11. GET CONFIG ---
async function getAppConfig(sudahLogin = true) {
  const { data: configRows, error: e1 } = await supabase.from("config").select("*");
  const { data: kelasRows, error: e2 } = await supabase.from("list_kelas").select("nama_kelas").order("urutan");
  if (e1 || e2) return { status: "error", message: (e1 || e2)?.message };

  const config: Record<string, string> = {};
  // Tanpa login: hanya nama sekolah (cukup untuk halaman login). Selengkapnya butuh sesi.
  const BOLEH_PUBLIK = ["NAMA_SEKOLAH"];
  for (const r of configRows) if (sudahLogin || BOLEH_PUBLIK.includes(r.key)) config[r.key] = r.value;
  const { data: ta } = await supabase.from("tahun_ajaran").select("id_tahun").order("id_tahun");
  return { status: "success", config, tahunAjaran: (ta ?? []).map((t) => t.id_tahun), listKelas: kelasRows.map((k) => k.nama_kelas) };
}

// --- 12. UPDATE CONFIG (menu Pengaturan: data sekolah, zona waktu, data Kepala Sekolah/Madrasah) ---
async function updateConfig(data: Record<string, any>) {
  if (!data || typeof data !== "object") return { status: "error", message: "Data tidak valid" };

  if (data.KEPSEK_STATUS_ID && !STATUS_ID_VALID.includes(String(data.KEPSEK_STATUS_ID))) {
    return { status: "error", message: "STATUS_ID Kepala Sekolah harus NIP/NI PPPK/NIY/NUPTK" };
  }
  if (data.ZONA_WAKTU && !["WIB", "WITA", "WIT"].includes(String(data.ZONA_WAKTU))) {
    return { status: "error", message: "Zona waktu harus WIB/WITA/WIT" };
  }

  if (data.SEMESTER !== undefined && !["Ganjil", "Genap"].includes(String(data.SEMESTER))) {
    return { status: "error", message: "Semester harus Ganjil atau Genap" };
  }

  // LOGO KOP: logo kiri & kanan hanya DIAKTIFKAN (dibaca semua aplikasi lewat LOGO_KIRI/LOGO_KANAN)
  // bila keduanya terisi. Isian asli tetap disimpan di *_ASLI supaya logo tunggal tidak hilang.
  if (data.LOGO_KIRI !== undefined || data.LOGO_KANAN !== undefined) {
    const kiri = String(data.LOGO_KIRI ?? "").trim(), kanan = String(data.LOGO_KANAN ?? "").trim();
    if (kiri.length > 400_000 || kanan.length > 400_000) {
      return { status: "error", message: "Ukuran logo terlalu besar. Unggah ulang logo (maks. 100 KB)." };
    }
    data = { ...data, LOGO_KIRI_ASLI: kiri, LOGO_KANAN_ASLI: kanan,
             LOGO_KIRI: kiri && kanan ? kiri : "", LOGO_KANAN: kiri && kanan ? kanan : "" };
  }

  const rows = Object.entries(data)
    .filter(([key]) => CONFIG_EDITABLE_KEYS.includes(key))
    .map(([key, value]) => ({ key, value: value === undefined || value === null ? "" : String(value) }));

  if (!rows.length) return { status: "error", message: "Tidak ada data konfigurasi yang valid" };

  const { error } = await supabase.from("config").upsert(rows, { onConflict: "key" });
  if (error) return { status: "error", message: error.message };
  return { status: "success", message: "Pengaturan berhasil disimpan" };
}

// --- 13. UPDATE GURU PROFILE (identitas Guru BK yang sedang login: nama, NIP/NI PPPK/NIY/NUPTK,
// mapel, dan PASSWORD sendiri. Username SENGAJA tidak pernah diterima di sini -- kalau
// dikirim tetap diabaikan, supaya username tidak pernah bisa diubah lewat form profil.) ---
async function updateGuruProfile(username: string, data: Record<string, any>) {
  if (!username) return { status: "error", message: "Username tidak valid" };
  if (data?.status_id && !STATUS_ID_VALID.includes(String(data.status_id))) {
    return { status: "error", message: "Status identitas harus NIP/NI PPPK/NIY/NUPTK" };
  }
  if (data?.password !== undefined && data.password !== "" && String(data.password).length < 4) {
    return { status: "error", message: "Password baru minimal 4 karakter" };
  }

  const payload: Record<string, any> = {};
  if (data?.nama_guru !== undefined) payload.nama_guru = String(data.nama_guru);
  if (data?.nip !== undefined) payload.nip = String(data.nip);
  if (data?.status_id !== undefined) payload.status_id = String(data.status_id);
  if (data?.mapel !== undefined) payload.mapel = String(data.mapel);
  if (data?.kelamin !== undefined) payload.kelamin = String(data.kelamin);
  // Password baru cuma diproses kalau memang diisi (form frontend boleh dikosongkan
  // kalau tidak mau ganti password).
  if (data?.password !== undefined && String(data.password).trim() !== "") {
    payload.password = String(data.password);
  }

  if (!Object.keys(payload).length) return { status: "error", message: "Tidak ada perubahan untuk disimpan" };

  // profil tambahan disimpan di tabel yang dibaca Portal Layanan
  const profil: Record<string, any> = { username };
  for (const k of ["tempat_lahir", "tanggal_lahir", "agama", "alamat_lengkap", "no_wa", "email", "pendidikan_terakhir", "url_foto_profil"]) {
    if (data?.profil?.[k] !== undefined) profil[k] = String(data.profil[k]);
  }
  if (payload.nama_guru !== undefined) profil.nama_lengkap = payload.nama_guru;
  if (payload.nip !== undefined) profil.nip_nuptk = payload.nip;
  if (payload.kelamin !== undefined) profil.jenis_kelamin = payload.kelamin;
  const p = await supabase.schema("sobat_bk").from("profil_guru").upsert(profil, { onConflict: "username" });
  if (p.error) return { status: "error", message: p.error.message };

  const { error } = await supabase.from("guru").update(payload).eq("username", username);
  if (error) return { status: "error", message: error.message };
  return { status: "success", message: "Identitas Guru BK berhasil diperbarui", data: payload };
}

// --- 14. BULK ADD STUDENTS (import siswa massal dari Excel) ---
// Menerima array baris hasil parsing Excel di frontend (SheetJS), dengan key PascalCase
// yang sama seperti field form Tambah/Edit Siswa (mis. NISN, Nama_Lengkap, Kelas, dst),
// supaya template Excel-nya konsisten dengan seluruh aplikasi.
async function bulkAddStudents(rows: Record<string, any>[]) {
  if (!Array.isArray(rows) || !rows.length) return { status: "error", message: "Data Excel kosong atau tidak valid" };
  if (rows.length > 1000) return { status: "error", message: "Maksimal 1000 baris per proses import" };

  let inserted = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const raw of rows) {
    const nisn = String(raw.NISN ?? raw.nisn ?? "").trim();
    const nama = String(raw.Nama_Lengkap ?? raw.nama_lengkap ?? "").trim();

    if (!nisn) { skipped++; errors.push("Baris dilewati: NISN kosong"); continue; }
    if (!nama) { skipped++; errors.push(`NISN ${nisn}: Nama_Lengkap kosong, dilewati`); continue; }

    const { data: existing } = await supabase.from("siswa").select("id").eq("nisn", nisn).maybeSingle();
    if (existing) { skipped++; errors.push(`NISN ${nisn}: sudah ada, dilewati`); continue; }

    const row = frontendToRow(raw);
    row.nisn = nisn;
    row.nama_lengkap = nama;
    if (!row.status_sekolah) row.status_sekolah = "Aktif";

    const { error } = await supabase.from("siswa").insert(row);
    if (error) { skipped++; errors.push(`NISN ${nisn}: ${error.message}`); }
    else inserted++;
  }

  return { status: "success", inserted, skipped, errors: errors.slice(0, 50) };
}

// --- 15. DATA GURU (master list guru/wali kelas -- terpisah dari akun login) ---
async function getTeachers() {
  const { data, error } = await supabase.from("data_guru").select("*").order("nama");
  if (error) return { status: "error", message: error.message };
  return { status: "success", data };
}

async function addTeacher(d: Record<string, any>) {
  if (!d?.nama || !String(d.nama).trim()) return { status: "error", message: "Nama guru wajib diisi" };
  if (d.status_id && !STATUS_ID_VALID.includes(String(d.status_id))) {
    return { status: "error", message: "Status identitas harus NIP/NI PPPK/NIY/NUPTK" };
  }
  const { error } = await supabase.from("data_guru").insert({
    nama: String(d.nama).trim(),
    status_id: d.status_id ? String(d.status_id) : "NIP",
    id_number: d.id_number ? String(d.id_number) : "",
    jabatan: d.jabatan ? String(d.jabatan).trim() : null,
    pangkat: d.pangkat ? String(d.pangkat).trim() : null,
    golongan: d.golongan ? String(d.golongan).trim() : null,
    kelamin: d.kelamin ? String(d.kelamin) : "Laki-laki",
    kelas: d.kelas ? String(d.kelas) : null,
  });
  if (error) return { status: "error", message: error.message };
  return { status: "success", message: "Data guru ditambahkan" };
}

async function updateTeacher(id: number, d: Record<string, any>) {
  if (!id) return { status: "error", message: "ID tidak valid" };
  if (d?.status_id && !STATUS_ID_VALID.includes(String(d.status_id))) {
    return { status: "error", message: "Status identitas harus NIP/NI PPPK/NIY/NUPTK" };
  }
  const payload: Record<string, any> = {};
  if (d?.nama !== undefined) payload.nama = String(d.nama).trim();
  if (d?.status_id !== undefined) payload.status_id = String(d.status_id);
  if (d?.id_number !== undefined) payload.id_number = String(d.id_number);
  if (d?.jabatan !== undefined) payload.jabatan = d.jabatan ? String(d.jabatan).trim() : null;
  if (d?.pangkat !== undefined) payload.pangkat = d.pangkat ? String(d.pangkat).trim() : null;
  if (d?.golongan !== undefined) payload.golongan = d.golongan ? String(d.golongan).trim() : null;
  if (d?.kelamin !== undefined) payload.kelamin = String(d.kelamin);
  if (d?.kelas !== undefined) payload.kelas = d.kelas ? String(d.kelas) : null;

  if (!Object.keys(payload).length) return { status: "error", message: "Tidak ada perubahan untuk disimpan" };

  const { error } = await supabase.from("data_guru").update(payload).eq("id", id);
  if (error) return { status: "error", message: error.message };
  return { status: "success", message: "Data guru diperbarui" };
}

async function deleteTeacher(id: number) {
  if (!id) return { status: "error", message: "ID tidak valid" };
  const { error, count } = await supabase.from("data_guru").delete({ count: "exact" }).eq("id", id);
  if (error) return { status: "error", message: error.message };
  if (!count) return { status: "error", message: "Data tidak ditemukan" };
  return { status: "success", message: "Data guru dihapus" };
}

// --- 16. BULK ADD TEACHERS (import guru massal dari Excel) ---
// Kolom template: Nama, Status_ID (NIP/NI PPPK/NIY/NUPTK), Nomor_Identitas, Jabatan, Pangkat, Golongan, Kelamin, Kelas (opsional, jika wali kelas).
async function bulkAddTeachers(rows: Record<string, any>[]) {
  if (!Array.isArray(rows) || !rows.length) return { status: "error", message: "Data Excel kosong atau tidak valid" };
  if (rows.length > 1000) return { status: "error", message: "Maksimal 1000 baris per proses import" };

  let inserted = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const raw of rows) {
    const nama = String(raw.Nama ?? raw.nama ?? "").trim();
    if (!nama) { skipped++; errors.push("Baris dilewati: Nama kosong"); continue; }

    let statusId = String(raw.Status_ID ?? raw.status_id ?? "NIP").trim().toUpperCase();
    if (["PPPK", "NIPPPK", "NI-PPPK"].includes(statusId)) statusId = "NI PPPK";
    if (!STATUS_ID_VALID.includes(statusId)) statusId = "NIP";

    let kelamin = String(raw.Kelamin ?? raw.kelamin ?? "Laki-laki").trim();
    if (!["Laki-laki", "Perempuan"].includes(kelamin)) kelamin = "Laki-laki";

    const kelasVal = raw.Kelas ?? raw.kelas;
    const jabatanVal = raw.Jabatan ?? raw.jabatan;
    const pangkatVal = raw.Pangkat ?? raw.pangkat;
    const golonganVal = raw.Golongan ?? raw.golongan;

    const { error } = await supabase.from("data_guru").insert({
      nama,
      status_id: statusId,
      id_number: String(raw.Nomor_Identitas ?? raw.id_number ?? "").trim(),
      jabatan: jabatanVal ? String(jabatanVal).trim() : null,
      pangkat: pangkatVal ? String(pangkatVal).trim() : null,
      golongan: golonganVal ? String(golonganVal).trim() : null,
      kelamin,
      kelas: kelasVal ? String(kelasVal).trim() : null,
    });
    if (error) { skipped++; errors.push(`${nama}: ${error.message}`); }
    else inserted++;
  }

  return { status: "success", inserted, skipped, errors: errors.slice(0, 50) };
}

// --- 16b. PENGATURAN KELAS (menu Pengaturan > Manajemen Kelas) ---
// Kelola daftar list_kelas: tambah, ubah nama/urutan, hapus.
// Beda dari data_guru.kelas (nama wali kelas) -- ini yang jadi sumber
// dropdown "Kelas" di seluruh aplikasi (form siswa, filter, dsb).
async function getKelasList() {
  const { data: kelasRows, error: e1 } = await supabase
    .from("list_kelas").select("id, nama_kelas, urutan").order("urutan");
  if (e1) return { status: "error", message: e1.message };

  // Hitung jumlah siswa per kelas supaya admin tahu kelas mana yang
  // masih dipakai sebelum menghapus/mengubah namanya.
  const { data: siswaRows, error: e2 } = await supabase.from("siswa").select("kelas");
  if (e2) return { status: "error", message: e2.message };

  const counts: Record<string, number> = {};
  for (const s of siswaRows) if (s.kelas) counts[s.kelas] = (counts[s.kelas] || 0) + 1;

  const data = kelasRows.map((k) => ({ ...k, jumlah_siswa: counts[k.nama_kelas] || 0 }));
  return { status: "success", data };
}

async function addKelas(d: Record<string, any>) {
  const namaKelas = String(d?.nama_kelas ?? "").trim();
  if (!namaKelas) return { status: "error", message: "Nama kelas wajib diisi" };

  const { data: existing } = await supabase
    .from("list_kelas").select("id").ilike("nama_kelas", namaKelas).maybeSingle();
  if (existing) return { status: "error", message: "Nama kelas sudah ada" };

  let urutan = Number(d?.urutan);
  if (!Number.isFinite(urutan)) {
    const { data: maxRow } = await supabase
      .from("list_kelas").select("urutan").order("urutan", { ascending: false }).limit(1).maybeSingle();
    urutan = (maxRow?.urutan || 0) + 1;
  }

  const { error } = await supabase.from("list_kelas").insert({ nama_kelas: namaKelas, urutan });
  if (error) return { status: "error", message: error.message };
  return { status: "success", message: "Kelas ditambahkan" };
}

async function updateKelas(id: number, d: Record<string, any>) {
  if (!id) return { status: "error", message: "ID tidak valid" };

  const { data: current, error: eCur } = await supabase
    .from("list_kelas").select("nama_kelas").eq("id", id).maybeSingle();
  if (eCur || !current) return { status: "error", message: "Kelas tidak ditemukan" };

  const payload: Record<string, any> = {};
  const namaBaru = d?.nama_kelas !== undefined ? String(d.nama_kelas).trim() : undefined;

  if (namaBaru !== undefined) {
    if (!namaBaru) return { status: "error", message: "Nama kelas wajib diisi" };
    if (namaBaru.toLowerCase() !== current.nama_kelas.toLowerCase()) {
      const { data: dup } = await supabase
        .from("list_kelas").select("id").ilike("nama_kelas", namaBaru).neq("id", id).maybeSingle();
      if (dup) return { status: "error", message: "Nama kelas sudah ada" };
    }
    payload.nama_kelas = namaBaru;
  }
  if (d?.urutan !== undefined && Number.isFinite(Number(d.urutan))) payload.urutan = Number(d.urutan);

  if (!Object.keys(payload).length) return { status: "error", message: "Tidak ada perubahan untuk disimpan" };

  const { error } = await supabase.from("list_kelas").update(payload).eq("id", id);
  if (error) return { status: "error", message: error.message };

  // Rename kelas ikut memindahkan siswa yang masih memakai nama kelas lama,
  // supaya tidak ada siswa "menggantung" di kelas yang sudah tidak ada lagi.
  if (payload.nama_kelas && payload.nama_kelas !== current.nama_kelas) {
    await supabase.from("siswa").update({ kelas: payload.nama_kelas }).eq("kelas", current.nama_kelas);
  }

  return { status: "success", message: "Kelas diperbarui" };
}

async function deleteKelas(id: number) {
  if (!id) return { status: "error", message: "ID tidak valid" };

  const { data: current, error: eCur } = await supabase
    .from("list_kelas").select("nama_kelas").eq("id", id).maybeSingle();
  if (eCur || !current) return { status: "error", message: "Kelas tidak ditemukan" };

  const { count } = await supabase.from("siswa").select("id", { count: "exact", head: true }).eq("kelas", current.nama_kelas);
  if (count && count > 0) {
    return { status: "error", message: `Kelas masih dipakai oleh ${count} siswa. Pindahkan siswa ke kelas lain dulu sebelum menghapus.` };
  }

  const { error } = await supabase.from("list_kelas").delete().eq("id", id);
  if (error) return { status: "error", message: error.message };
  return { status: "success", message: "Kelas dihapus" };
}

// --- 17. DATA GURU BK (akun login tabel `guru`) ---
// Beda dengan data_guru (master referensi wali kelas): ini akun yang benar-benar
// bisa login ke aplikasi. Admin bisa lihat, tambah, dan hapus akun di sini.
async function getBkAccounts() {
  const { data, error } = await supabase
    .from("guru")
    .select("id, username, nama_guru, nip, mapel, role, status_id, kelamin")
    .order("nama_guru");
  if (error) return { status: "error", message: error.message };
  return { status: "success", data };
}

async function addBkAccount(d: Record<string, any>) {
  if (!d?.username || !String(d.username).trim()) return { status: "error", message: "Username wajib diisi" };
  if (!d?.password || !String(d.password).trim()) return { status: "error", message: "Password wajib diisi" };
  if (!d?.nama_guru || !String(d.nama_guru).trim()) return { status: "error", message: "Nama wajib diisi" };
  if (d.status_id && !STATUS_ID_VALID.includes(String(d.status_id))) {
    return { status: "error", message: "Status identitas harus NIP/NI PPPK/NIY/NUPTK" };
  }
  const { error } = await supabase.from("guru").insert({
    username: String(d.username).trim(),
    password: String(d.password),
    nama_guru: String(d.nama_guru).trim(),
    nip: d.nip ? String(d.nip) : null,
    mapel: d.mapel ? String(d.mapel) : "BK",
    role: d.role === "ADMIN" ? "ADMIN" : "GURU",
    status_id: d.status_id ? String(d.status_id) : "NIP",
    kelamin: d.kelamin ? String(d.kelamin) : "Laki-laki",
  });
  if (error) {
    if (String(error.message).toLowerCase().includes("duplicate")) return { status: "error", message: "Username sudah dipakai" };
    return { status: "error", message: error.message };
  }
  return { status: "success", message: "Akun Guru BK ditambahkan" };
}

async function deleteBkAccount(id: number, requesterUsername: string) {
  if (!id) return { status: "error", message: "ID tidak valid" };
  const { data: target } = await supabase.from("guru").select("username").eq("id", id).maybeSingle();
  if (target && target.username === requesterUsername) {
    return { status: "error", message: "Tidak bisa menghapus akun sendiri yang sedang login" };
  }
  const { error, count } = await supabase.from("guru").delete({ count: "exact" }).eq("id", id);
  if (error) return { status: "error", message: error.message };
  if (!count) return { status: "error", message: "Akun tidak ditemukan" };
  return { status: "success", message: "Akun Guru BK dihapus" };
}

// Admin reset password akun guru lain (mis. lupa password). Cuma kolom password yang
// disentuh -- username TIDAK PERNAH ikut berubah lewat fungsi ini.
async function resetBkPassword(id: number, newPassword: string) {
  if (!id) return { status: "error", message: "ID tidak valid" };
  if (!newPassword || String(newPassword).trim().length < 4) {
    return { status: "error", message: "Password baru minimal 4 karakter" };
  }
  const { error, count } = await supabase.from("guru").update({ password: String(newPassword) }, { count: "exact" }).eq("id", id);
  if (error) return { status: "error", message: error.message };
  if (!count) return { status: "error", message: "Akun tidak ditemukan" };
  return { status: "success", message: "Password berhasil direset" };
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