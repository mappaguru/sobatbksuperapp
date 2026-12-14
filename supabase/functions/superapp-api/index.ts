// ============================================================================
// superapp-api -- LOGIN TERPUSAT untuk SUPER APP SOBAT BK
// Deploy:  supabase functions deploy superapp-api --no-verify-jwt
//
// POST JSON:
//   { action:"identitas" }                           -> { status, identitas }  (publik, dari Ruang Data)
//   { action:"login",  username, password }          -> { status, user, token }
//   { action:"cek",    username, token }             -> { status, user }
//   { action:"logout", token }                       -> { status }
//   { action:"ganti_password", username, token, password_lama, password_baru }
//
// Password diverifikasi di database (bcrypt) lewat biodata_siswa.login_guru().
// "token" = token SSO acak (disimpan di DB hanya dalam bentuk SHA-256, 12 jam).
// Aplikasi-aplikasi anak memakai token itu sebagai password: "sso:<token>".
// ============================================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { db: { schema: "biodata_siswa" } });

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS } });

async function loginGuru(username: string, password: string) {
  const { data, error } = await db.rpc("login_guru", { p_username: username ?? "", p_password: password ?? "" });
  if (error) throw error;
  return Array.isArray(data) && data.length ? data[0] : null;
}

function publicUser(g: Record<string, any>) {
  return {
    username: g.username, nama: g.nama_guru, nip: g.nip, mapel: g.mapel,
    role: g.role || "ADMIN", status_id: g.status_id || "NIP", kelamin: g.kelamin || "",
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ status: "error", message: "Gunakan POST" }, 405);

  let b: Record<string, any>;
  try { b = await req.json(); } catch { return json({ status: "error", message: "Body bukan JSON" }, 400); }

  try {
    switch (b.action) {
      case "identitas": {
        // PUBLIK (dipakai halaman login sebelum ada sesi). Hanya key identitas sekolah,
        // sumbernya satu: Ruang Data (biodata_siswa.config, menu Pengaturan).
        const { data, error } = await db.from("config").select("key,value")
          .in("key", ["NAMA_SEKOLAH", "ALAMAT", "HEADER_1", "HEADER_2", "LOGO_KIRI", "LOGO_KANAN", "KOTA", "TAHUN_PELAJARAN", "SEMESTER", "HEADER_3", "ALAMAT_2", "JUDUL_BK", "KEPSEK_JABATAN", "KEPSEK_STATUS_ID", "JENIS_KEPALA"]);
        if (error) throw error;
        const c: Record<string, string> = {};
        for (const r of data ?? []) c[r.key] = r.value ?? "";
        const { data: ta } = await db.from("tahun_ajaran").select("id_tahun").order("id_tahun");
        return json({ status: "success", identitas: {
          tahun: c.TAHUN_PELAJARAN ?? "", semester: c.SEMESTER ?? "",
          header3: c.HEADER_3 ?? "", alamat2: c.ALAMAT_2 ?? "", judul_bk: c.JUDUL_BK ?? "",
          jabatan_kepsek: c.KEPSEK_JABATAN ?? "", status_kepsek: c.KEPSEK_STATUS_ID ?? "", jenis_kepala: c.JENIS_KEPALA ?? "",
          daftar_tahun: (ta ?? []).map((t) => t.id_tahun).join(","),
          nama: c.NAMA_SEKOLAH ?? "", alamat: c.ALAMAT ?? "", header1: c.HEADER_1 ?? "",
          header2: c.HEADER_2 ?? "", kota: c.KOTA ?? "",
          logo_kiri: c.LOGO_KIRI ?? "", logo_kanan: c.LOGO_KANAN ?? "",
        } });
      }
      case "login": {
        const g = await loginGuru(b.username, b.password);
        if (!g) return json({ status: "error", message: "Username atau password salah (atau akun terkunci sementara)." });
        const { data: token, error } = await db.rpc("buat_sso_token", { p_username: g.username });
        if (error) throw error;
        return json({ status: "success", user: publicUser(g), token });
      }
      case "cek": {
        const g = await loginGuru(b.username, "sso:" + (b.token ?? ""));
        return g ? json({ status: "success", user: publicUser(g) })
                 : json({ status: "error", message: "Sesi berakhir, silakan login lagi." });
      }
      case "statistik": {
        // Khusus guru yang sudah login; hanya mengirim angka rekap, bukan data siswa.
        const g = await loginGuru(b.username, "sso:" + (b.token ?? ""));
        if (!g) return json({ status: "error", message: "Sesi berakhir, silakan login lagi." });
        const kelas = new Set<string>();
        let laki = 0, perempuan = 0, total = 0;
        for (let dari = 0; ; dari += 1000) {
          const { data, error } = await db.from("siswa").select("kelas,jenis_kelamin").order("id").range(dari, dari + 999);
          if (error) throw error;
          for (const r of data ?? []) {
            const k = String(r.kelas ?? "").trim().toUpperCase();
            if (/LULUS|ALUMNI|PINDAH|KELUAR/.test(k)) continue;
            total++;
            if (k) kelas.add(k);
            const jk = String(r.jenis_kelamin ?? "").trim().toUpperCase();
            if (jk.startsWith("L")) laki++; else if (jk.startsWith("P")) perempuan++;
          }
          if ((data ?? []).length < 1000) break;
        }
        return json({ status: "success", statistik: { kelas: kelas.size, laki, perempuan, total, kosong: total - laki - perempuan } });
      }
      case "ringkasan": {
        const g = await loginGuru(b.username, "sso:" + (b.token ?? ""));
        if (!g) return json({ status: "error", message: "Sesi berakhir, silakan login lagi." });
        const saya = String(g.username);
        // Tanggal hari ini menurut WITA (UTC+8)
        const hari = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
        const bulan = hari.slice(0, 7);
        const hitung = { count: "exact" as const, head: true };
        const sobat = db.schema("sobat_bk"), siap = db.schema("siap_bk");

        // Hanya baris yang ditujukan ke guru ini (id_guru ada di data_json)
        const milikSaya = async (tabel: string, status: string) => {
          let n = 0;
          for (let dari = 0; ; dari += 1000) {
            const { data, error } = await sobat.from(tabel).select("data_json").eq("status", status).range(dari, dari + 999);
            if (error) return null;
            for (const r of data ?? []) {
              try { if (JSON.parse(r.data_json ?? "{}").id_guru === saya) n++; } catch { /* lewati */ }
            }
            if ((data ?? []).length < 1000) return n;
          }
        };
        const LAYANAN: [string, string, string][] = [
          ["Individu", "7_Layanan_Individu", "Tanggal_Layanan"], ["Kelompok", "8_Layanan_Kelompok", "Tanggal_Layanan"],
          ["Bimbingan kelompok", "9_Bimbingan_Kelompok", "Tanggal_Layanan"], ["Konsultasi", "10_Konsultasi", "Tanggal_Layanan"],
          ["Klasikal", "11_Layanan_Klasikal", "Tanggal"], ["Konferensi kasus", "12_Konferensi_Kasus", "Tanggal_Layanan"],
          ["Alih tangan kasus", "13_Alih_Tangan_Kasus", "Tanggal_Layanan"], ["Mediasi", "14_Mediasi", "Tanggal_Layanan"],
          ["Advokasi", "15_Advokasi", "Tanggal_Layanan"], ["Dukungan sistem", "16_Dukungan_Sistem", "Tanggal_Kegiatan"],
          ["Catatan anekdot", "17_Catatan_Anekdot", "Tanggal_Layanan"], ["Kunjungan rumah", "18_Kunjungan_Rumah", "Tanggal_Layanan"],
          ["Kolaborasi", "21_Layanan_Kolaborasi", "Tanggal_Layanan"], ["Lintas kelas", "22_Layanan_Lintas_Kelas", "Tanggal_Kegiatan"],
        ];
        // Pelanggaran & prestasi: terlihat oleh semua guru BK
        const catatan = async (tabel: string, kolom: string) => {
          const [j, d] = await Promise.all([
            siap.from(tabel).select("ID_Unik", hitung).like("Tanggal_Layanan", bulan + "%"),
            siap.from(tabel).select(`Nama_Siswa,Kelas,Tanggal_Layanan,${kolom}`)
              .order("Tanggal_Layanan", { ascending: false, nullsFirst: false }).limit(5),
          ]);
          if (j.error || d.error) return null;
          return { jumlah: j.count ?? 0, daftar: ((d.data ?? []) as unknown as Record<string, string>[]).map((r) => (
            { nama: r.Nama_Siswa ?? "", kelas: r.Kelas ?? "", ket: r[kolom] ?? "", tanggal: r.Tanggal_Layanan ?? "" })) };
        };

        const [absen, booking, konsultasi, izin, laporan, pelanggaran, prestasi, layanan] = await Promise.all([
          db.schema("sipedas").from("absen").select("data_kehadiran").eq("tanggal", hari),
          milikSaya("booking", "Menunggu"),
          milikSaya("konsultasi", "Aktif"),
          milikSaya("izin", "Masuk"),
          sobat.from("laporan").select("id_laporan", hitung).eq("status", "Masuk"),
          catatan("19_Catatan_Pelanggaran", "Jenis_Pelanggaran"),
          catatan("20_Catatan_Prestasi", "Nama_Prestasi"),
          Promise.all(LAYANAN.map(async ([nama, t, k]) => {
            const r = await siap.from(t).select(k, hitung).eq("Created_By", saya).like(k, bulan + "%");
            return { nama, n: r.error ? null : r.count ?? 0 };
          })),
        ]);
        const rekap = absen.error ? [] : (absen.data ?? []) as { data_kehadiran: { status?: string }[] }[];
        const tidakHadir = rekap.reduce((n, r) =>
          n + (r.data_kehadiran ?? []).filter((x) => ["Izin", "Sakit", "Alpa"].includes(x.status ?? "")).length, 0);
        return json({ status: "success", ringkasan: {
          absen: rekap.length ? tidakHadir : null, kelasTerisi: rekap.length,
          booking, konsultasi, izin, laporan: laporan.error ? null : laporan.count ?? 0,
          layanan: layanan.some((x) => x.n === null) ? null : layanan.filter((x) => x.n! > 0),
          pelanggaran, prestasi,
        } });
      }
      case "guru_bk": {
        const g = await loginGuru(b.username, "sso:" + (b.token ?? ""));
        if (!g) return json({ status: "error", message: "Sesi berakhir, silakan login lagi." });
        const [a, p] = await Promise.all([
          db.from("guru").select("username,nama_guru,nip,kelamin,status_id").order("nama_guru"),
          db.schema("sobat_bk").from("profil_guru").select("*"),
        ]);
        if (a.error || p.error) throw (a.error || p.error);
        const kecil = (x: unknown) => String(x ?? "").toLowerCase();
        const profil = new Map((p.data ?? []).map((r) => [kecil(r.username), r]));
        // username & password sengaja tidak ikut dikirim
        const data = (a.data ?? []).map((r) => {
          const x: Record<string, any> = profil.get(kecil(r.username)) ?? {};
          return {
            saya: kecil(r.username) === kecil(g.username), aktif: x.status_akun !== "Nonaktif",
            nama: r.nama_guru ?? "", nip: r.nip ?? "", status_id: r.status_id || "NIP", kelamin: r.kelamin || x.jenis_kelamin || "",
            tempat_lahir: x.tempat_lahir, tanggal_lahir: x.tanggal_lahir, agama: x.agama, alamat: x.alamat_lengkap,
            wa: x.no_wa, email: x.email, pendidikan: x.pendidikan_terakhir, foto: x.url_foto_profil,
          };
        }).filter((r) => r.saya || r.aktif);
        return json({ status: "success", data });
      }
      case "logout": {
        await db.rpc("cabut_sso_token", { p_token: b.token ?? "" });
        return json({ status: "success" });
      }
      case "ganti_password": {
        const baru = String(b.password_baru ?? "");
        if (baru.length < 6) return json({ status: "error", message: "Password baru minimal 6 karakter." });
        const sesi = await loginGuru(b.username, "sso:" + (b.token ?? ""));
        if (!sesi) return json({ status: "error", message: "Sesi tidak valid, silakan login ulang." });
        const lama = await loginGuru(b.username, b.password_lama);
        if (!lama) return json({ status: "error", message: "Password lama salah." });
        // trigger zz_hash_password otomatis men-hash nilai ini
        const { error } = await db.from("guru").update({ password: baru }).eq("id", lama.id);
        if (error) throw error;
        return json({ status: "success", message: "Password berhasil diganti." });
      }
      default:
        return json({ status: "error", message: "Action tidak dikenal" }, 400);
    }
  } catch (e) {
    return json({ status: "error", message: String((e as Error)?.message ?? e) });
  }
});