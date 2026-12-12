# SUPER APP SOBAT BK — Panduan Deploy (GitHub Pages + Supabase)

Satu website, satu login. 8 aplikasi guru dibuka di dalam shell (menu samping); satu kali login
langsung masuk ke semua aplikasi. Portal Layanan BK (publik) tetap punya login sendiri.

## URUTAN WAJIB (A → B → C → D, jangan dibalik)

### A. DATABASE SUPABASE BARU (dari nol) — kerjakan berurutan

**A1. Buat project** di supabase.com → New project. Catat: *Project URL* (mis. `https://abcd1234.supabase.co`)
dan *anon/publishable key* (Settings → API Keys).

**A2. Jalankan 12 file SQL di folder `supabase/sql/` — HARUS berurutan 01 → 12.**
Untuk tiap file: buka file → salin seluruh isinya → Supabase → **SQL Editor** → New query → tempel → **Run** → tunggu "Success" → lanjut file berikutnya.

| File | Isi |
|---|---|
| `01_biodata_siswa.sql` | **Wajib pertama.** Skema induk: akun guru, data siswa, pengaturan. (Error `schema "biodata_siswa" does not exist` = file ini belum dijalankan.) |
| `02_siap_bk.sql` … `08_aum.sql` | Skema tiap aplikasi (+ data awal bank soal AUM, layanan Evaluasi) |
| `09_data_siswa_OPSIONAL.sql` | Memuat 386 data siswa dari Google Sheets lama. Lewati bila ingin mulai kosong |
| `10_hash_login_sso.sql` | Password di-hash (bcrypt) + token login satu pintu |
| `11_kunci_akses.sql` | Menutup akses langsung `anon` dan memberi izin ke edge function |
| `12_sso_tidak_mengunci.sql` | Token SSO tidak dihitung sebagai login gagal (mencegah akun terkunci sendiri) |
| `15_sesi_token.sql` | Fungsi `sesi_info`: memeriksa token sesi untuk SIAP BK & Biodata. **Jalankan SEBELUM deploy ulang `siap-bk-api` dan `biodata-api`.** |

Akun awal: username `admin`, password `admin123` (otomatis ter-hash). **Segera ganti** setelah login pertama.

**A3. Expose schema ke API** (wajib, kalau terlewat semua aplikasi error "schema must be one of…"):
Supabase → **Settings → API → Exposed schemas** → tambahkan:
`biodata_siswa, siap_bk, aksara, sipedas, evaluasi_bk, psikotes, rplbk, aum` → Save.

**A4. Bila project Supabase Anda BARU**, cukup edit SATU file: `shared/config.js` -> isi `SUPABASE_URL`
dan `SUPABASE_ANON_KEY` dengan milik Anda. Semua aplikasi otomatis memakainya (tidak perlu mengubah `apps/*/script.js`).
Setelah itu naikkan `VERSION` di `sw.js` (mis. `superapp-v3`) agar cache lama di HP pengguna diganti.

### B. Deploy 9 edge function — folder `supabase/functions/`
Nama function = nama folder. Semuanya **tanpa verifikasi JWT** (sama seperti sebelumnya):

    supabase functions deploy superapp-api     --no-verify-jwt     # BARU
    supabase functions deploy biodata-api      --no-verify-jwt
    supabase functions deploy siap-bk-api      --no-verify-jwt
    supabase functions deploy aksara-api       --no-verify-jwt
    supabase functions deploy sipedas-api      --no-verify-jwt
    supabase functions deploy evaluasi-bk-api  --no-verify-jwt
    supabase functions deploy psikotes-api     --no-verify-jwt
    supabase functions deploy rplbk-api        --no-verify-jwt
    supabase functions deploy aum-api          --no-verify-jwt

Tanpa CLI: Supabase → Edge Functions → pilih function → Edit → tempel isi `index.ts` → Deploy.
(Untuk `superapp-api` pilih "Create new function" dengan nama persis `superapp-api`, lalu matikan
"Verify JWT".)

### C. Upload ke GitHub
1. github.com → **New repository** (mis. `sobat-bk`) → Public.
2. **Add file → Upload files** → seret ISI folder ini (`index.html`, `shell.css`, `shell.js`, `sw.js`,
   `manifest.json`, `.nojekyll`, folder `apps/`, `shared/`, `icons/`, `supabase/`). Commit.
   (GitHub web membatasi 100 file per unggahan; bila lebih, unggah dua tahap atau pakai GitHub Desktop.)
3. **Settings → Pages → Source: Deploy from a branch → `main` / `(root)` → Save.**
4. Tunggu 1–2 menit. Alamat: `https://<username>.github.io/sobat-bk/`
5. Di HP: buka alamat itu → menu browser → **Tambahkan ke layar utama** (PWA).

Semua tautan memakai alamat relatif, jadi berjalan di sub-folder GitHub Pages tanpa pengaturan tambahan.

### D. Cek cepat setelah deploy
- Buka alamat situs → login dengan akun guru → beranda menampilkan 9 kartu.
- Klik tiap aplikasi: harus langsung masuk tanpa meminta login lagi (butuh 3–8 detik).
- Login dengan password salah 8× → akun terkunci 10 menit (normal).
- Menu **Ganti password** (kiri bawah) → ganti password `admin` bawaan (`admin123`) **sekarang juga**.
- Siswa: `.../apps/biodata/` (login NISN/NISN seperti biasa), `.../apps/persona/`, `.../apps/aum/`.

## Identitas sekolah terpusat (Ruang Data)
Nama sekolah, logo, kota, dan kop semua aplikasi (termasuk halaman login) diambil dari satu sumber:
**Ruang Data SOBAT BK -> menu Pengaturan** (tabel `biodata_siswa.config`). Halaman login memanggil
`superapp-api` action `identitas` (publik, hanya data identitas) lewat `shared/identitas.js`.
Ubah di Pengaturan sekali -> semua aplikasi ikut berubah. Logo utama di layar login = LOGO_KANAN
(cadangan LOGO_KIRI). Tautan Google Drive otomatis diubah menjadi tautan gambar langsung.
**Deploy ulang `superapp-api`** setelah update ini.

## Cara kerja SSO (singkat)
Login di shell → server memeriksa hash → mengembalikan token acak (12 jam, di database hanya tersimpan hash SHA-256).
Saat sebuah aplikasi dibuka di dalam shell, `shared/sso.js` mengisi form login aplikasi tersebut dengan
`username` + `sso:<token>` lalu menekan tombol masuk. Password asli tidak pernah disimpan di browser.
Aplikasi yang dibuka sendiri (tidak di dalam shell) tidak terpengaruh — login manual tetap jalan.

## Yang diubah dari aplikasi lama
| Aplikasi | Perubahan |
|---|---|
| Semua edge function | Cek password lewat fungsi SQL `login_guru` (bcrypt), bukan `.eq("password", …)` |
| Persona Edu, AUM, Ruang Evaluasi | Login dipindah dari browser ke server; daftar akun tidak lagi memuat password |
| SIAP BK | Login dikirim via POST (sebelumnya password ada di URL) |
| Biodata, SIAP BK | Kolom password tidak lagi dikirim ke browser |
| Semua | Sisipan `sso.js` (hanya aktif di dalam shell) |

## Keterbatasan yang perlu Anda ketahui
- **Portal Layanan BK** (`apps/sobat-bk`) masih memakai Google Apps Script & login sendiri; belum digabung.
- **AUM** masih memakai API key `SobatBK16_Secret` yang terlihat di kode; sebaiknya diganti (env `AUM_API_KEY` di edge function + ubah `API_KEY` di `apps/aum/script.js`).
- **Persona Edu (siswa)**: login siswa masih NISN/NISN dan diperiksa di browser (perilaku lama, tidak diubah).
- **Sesi pada edge function:** SIAP BK dan Biodata sudah memeriksa TOKEN sesi di setiap aksi (identitas & role dari server). Aplikasi lain (Aksara, Sipedas-sebagian, Evaluasi, AUM, Persona, RPL-BK) masih berbasis username dan menyusul.
- Kode ini diuji dengan backend tiruan; uji pertama pada Supabase asli sebaiknya dilakukan oleh Anda mengikuti langkah 4.


## Pembaruan keamanan (token sesi) -- URUTAN DEPLOY
Lakukan berurutan agar pengguna tidak mengalami error:
1. **SQL:** jalankan `supabase/sql/15_sesi_token.sql` di SQL Editor.
2. **Frontend dulu:** unggah ke GitHub (`apps/siap-bk`, `apps/biodata`, `sw.js` dst.). Frontend baru tetap jalan dengan server lama.
3. **Edge function:** deploy ulang `siap-bk-api` dan `biodata-api` (juga `aksara-api`).
4. **Secret Groq:** buat kunci BARU di console.groq.com (cabut yang lama), lalu
   `supabase secrets set GROQ_API_KEY=xxxxxxxx`.
5. Pengguna yang sedang login akan diminta login ulang satu kali (normal). Masa sesi 12 jam.
6. Ganti password `admin` bawaan bila belum.


## Pembaruan: foto profil, logo kop, logo aplikasi
- **Foto profil siswa** otomatis dikompres di browser hingga di bawah **50 KB** sebelum diunggah.
- **Logo kiri & kanan** (Ruang Data -> Pengaturan) kini **diunggah langsung** (bukan tautan). Otomatis dikompres ke PNG di bawah **100 KB**,
  latar putih/polos di tepi dihapus (transparan; bisa dimatikan -> latar putih).
- Logo kop **hanya tampil di cetakan bila KEDUANYA terisi**. Logo tunggal tetap tersimpan (`LOGO_KIRI_ASLI` / `LOGO_KANAN_ASLI`), tidak hilang.
- **Logo aplikasi** (header, login, sidebar, portal) = logo SOBAT BK (`assets/logo-sobatbk.png`); logo sekolah hanya untuk kop cetak.
- **Wajib deploy ulang `biodata-api`** (menambah penanganan logo). Naikkan cache: `sw.js` sudah `superapp-v27`.
