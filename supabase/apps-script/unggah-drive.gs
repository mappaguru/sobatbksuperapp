/**
 * SOBAT BK -- Apps Script KHUSUS UNGGAH ke Google Drive.
 *
 * Hanya dipanggil oleh edge function Supabase `sobat-bk-api` (setelah sesi diperiksa).
 * Siapa pun tanpa kunci rahasia ditolak, jadi Drive Anda tidak bisa dipenuhi orang asing.
 *
 * PASANG (sekali saja):
 *  1. Buka script.google.com -> Proyek baru -> tempel seluruh isi file ini.
 *  2. Project Settings (ikon roda gigi) -> Script Properties -> tambahkan:
 *        SECRET    = (kata acak panjang, mis. 32+ karakter)  <- sama persis dengan UPLOAD_SECRET di Supabase
 *        FOLDER_ID = (ID folder Drive tujuan; ambil dari URL folder: .../folders/<ID>)
 *  3. Deploy -> New deployment -> Type: Web app
 *        Execute as: Me   |   Who has access: Anyone
 *     Salin URL web app -> isikan ke Supabase secret UPLOAD_SCRIPT_URL.
 *  4. Jalankan fungsi `uji` sekali dari editor untuk memberi izin Drive.
 *  Setiap mengubah kode: Deploy -> Manage deployments -> Edit -> New version.
 */

function doPost(e) {
  try {
    var props = PropertiesService.getScriptProperties();
    var secret = props.getProperty('SECRET');
    var folderId = props.getProperty('FOLDER_ID');
    if (!secret || !folderId) return json_({ status: 'error', message: 'Script Properties SECRET / FOLDER_ID belum diisi.' });

    var b = JSON.parse(e.postData.contents);
    if (!b || b.secret !== secret) return json_({ status: 'error', message: 'Tidak berwenang.' });

    // Hapus (pindah ke tempat sampah) berkas yang tidak dipakai lagi. HANYA berkas di folder ini.
    if (b.aksi === 'hapus') {
      var ids = (b.ids || []).slice(0, 50), dibuang = 0;
      for (var i = 0; i < ids.length; i++) {
        try {
          var f = DriveApp.getFileById(String(ids[i]));
          var parents = f.getParents(), didalam = false;
          while (parents.hasNext()) { if (parents.next().getId() === folderId) { didalam = true; break; } }
          if (didalam) { f.setTrashed(true); dibuang++; }
        } catch (er) { /* berkas sudah tidak ada: abaikan */ }
      }
      return json_({ status: 'success', dibuang: dibuang });
    }

    var mime = String(b.mimeType || 'application/octet-stream');
    var nama = String(b.fileName || ('berkas_' + Date.now())).replace(/[\\\/:*?"<>|]+/g, '_').substring(0, 120);
    var bytes = Utilities.base64Decode(String(b.base64Data || ''));
    if (!bytes.length) return json_({ status: 'error', message: 'Berkas kosong.' });
    if (bytes.length > 5 * 1024 * 1024) return json_({ status: 'error', message: 'Berkas terlalu besar (maks 5 MB).' });
    // (batas lebih ketat per jenis -- gambar ~200 KB, PDF 1 MB -- diperiksa oleh edge function)

    var folder = DriveApp.getFolderById(folderId);
    var file = folder.createFile(Utilities.newBlob(bytes, mime, nama));
    if (b.oleh) file.setDescription('Diunggah oleh: ' + String(b.oleh).substring(0, 60));
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    var id = file.getId();
    // Format tautan yang sudah dikenali aplikasi (fixDriveUrl): .../file/d/<ID>/view
    return json_({ status: 'success', id: id, url: 'https://drive.google.com/file/d/' + id + '/view' });
  } catch (err) {
    return json_({ status: 'error', message: String(err && err.message || err) });
  }
}

// Tes manual dari editor: memberi izin akses Drive dan memastikan folder dapat dibuka.
function uji() {
  var folderId = PropertiesService.getScriptProperties().getProperty('FOLDER_ID');
  Logger.log('Folder: ' + DriveApp.getFolderById(folderId).getName());
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
