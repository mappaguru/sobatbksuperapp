Berikut langkahnya satu per satu. Urutan saya sedikit ubah dari komentar di file: izin Drive diberikan sebelum deploy, supaya tidak error.

A. Siapkan folder Drive

Buka drive.google.com dan buat folder baru, misalnya "SOBAT BK Galeri".
Buka folder itu. Di kolom alamat browser, salin bagian setelah /folders/. Contoh: https://drive.google.com/drive/folders/1AbCdEfGh... maka ID-nya adalah 1AbCdEfGh.... Itulah FOLDER_ID.

B. Buat Apps Script

Buka script.google.com, klik Proyek baru (New project).
Hapus semua kode bawaan, lalu tempel seluruh isi supabase/apps-script/unggah-drive.gs. Klik ikon simpan.
Beri nama proyek, misalnya "SOBAT BK Unggah".

C. Isi dua Script Properties

Di menu kiri klik ikon roda gigi (Project Settings).
Gulir ke bawah sampai Script Properties, klik Add script property.
Tambahkan dua baris:
SECRET = kata acak panjang, minimal 32 karakter, campuran huruf dan angka. Contoh: k8Zp3xQ9mT2vL7nW4cR6yB1dF5hJ0sA2. Buat sendiri, jangan pakai contoh ini, dan catat karena akan dipakai lagi di langkah E.
FOLDER_ID = ID folder dari langkah A.
Klik Save script properties.

D. Beri izin Drive dengan fungsi uji

Kembali ke editor kode (ikon < > di menu kiri).
Di bagian atas, pilih fungsi uji pada dropdown, lalu klik Run.
Google akan meminta izin. Klik Review permissions, pilih akun Google Anda, lalu Advanced → Go to ... (unsafe) → Allow. Peringatan "unsafe" itu normal karena skrip buatan sendiri.
Di bagian log akan tertulis Folder: <nama folder Anda>. Itu tandanya sambungan ke Drive berhasil.

E. Deploy sebagai Web app

Klik Deploy (kanan atas) → New deployment.
Klik ikon roda gigi di samping "Select type", pilih Web app.
Isi:
Execute as: Me (akun Anda)
Who has access: Anyone
Klik Deploy. Salin Web app URL yang muncul, bentuknya https://script.google.com/macros/s/.../exec.

"Anyone" aman di sini karena skrip menolak permintaan yang tidak membawa SECRET yang benar.

F. Isi secrets di Supabase

Buka dashboard Supabase → Edge Functions → Secrets (atau Project Settings → Edge Functions).
Tambahkan dua secret:
UPLOAD_SCRIPT_URL = Web app URL dari langkah E.
UPLOAD_SECRET = kata acak yang sama persis dengan SECRET di langkah C.
Deploy ulang function sobat-bk-api supaya membaca secret itu.

G. Uji
Buka SOBAT-BK sebagai guru, tambah Berita atau Foto Galeri, lalu unggah gambar kecil. Kalau berhasil, file muncul di folder Drive Anda dan gambarnya tampil di aplikasi.

Beberapa catatan:

Kalau nanti Anda mengubah kode Apps Script, buat versi baru: Deploy → Manage deployments → ikon pensil → Version: New version → Deploy. URL-nya tetap sama.
Kalau muncul pesan "Penyimpanan Google Drive belum diatur", berarti salah satu secret di Supabase belum terisi atau function belum di-deploy ulang.
Kalau muncul "Tidak berwenang", isi SECRET di Apps Script dan UPLOAD_SECRET di Supabase berbeda. Cek ada spasi tambahan di depan atau belakang.