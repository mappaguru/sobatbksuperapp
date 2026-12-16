// Formulir kosong Berita Acara Kunjungan Rumah (diisi tulis tangan di lapangan).
(() => {
  const logo = url => new Promise(res => {
    if (!url) return res(null);
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => { try { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); res(c.toDataURL('image/png')); } catch { res(null); } };
    im.onerror = () => res(null); im.src = url;
  });

  window.cetakFormulirHomeVisit = async function (sekolah, guru) {
    const I = window.SUPERAPP_IDENTITAS || {};
    const logos = Promise.all([logo(I.logo_kiri), logo(I.logo_kanan)]);
    const isi = await Swal.fire({ title: 'Formulir Kunjungan Rumah',
      html: '<input id="fh-nama" class="swal2-input" placeholder="Nama siswa (boleh kosong)"><input id="fh-kelas" class="swal2-input" placeholder="Kelas (boleh kosong)">',
      confirmButtonText: 'Tampilkan', showCancelButton: true, cancelButtonText: 'Batal',
      preConfirm: () => [document.getElementById('fh-nama').value.trim(), document.getElementById('fh-kelas').value.trim()] });
    if (!isi.isConfirmed) return;
    const [nama, kelas] = isi.value, [kiri, kanan] = await logos;
    const { jsPDF } = window.jspdf, doc = new jsPDF('p', 'mm', 'a4');
    const tulis = (t, x, y, o) => doc.text(String(t), x, y, o);
    const gaya = (g = 'normal', u = 11) => { doc.setFont(window.SUPERAPP_FONT, g); doc.setFontSize(u); };
    const titik = '..............................................';

    const yk = window.SUPERAPP_KOP(doc, { ...I, pemerintah: I.header1, instansi: I.header2 }, 105);
    if (kiri) doc.addImage(kiri, 'PNG', 18, 11, 22, 22);
    if (kanan) doc.addImage(kanan, 'PNG', 170, 11, 22, 22);
    doc.setLineWidth(0.8); doc.line(18, yk, 192, yk);
    let y = yk + 8;
    gaya('bold', 12); tulis('BERITA ACARA KUNJUNGAN RUMAH (HOME VISIT)', 105, y, { align: 'center' });
    y += 9; gaya();
    for (const [label, v] of [['Nama Siswa', nama], ['Kelas', kelas], ['Hari / Tanggal', ''], ['Waktu', ''], ['Alamat', ''], ['Pihak yang Ditemui', '']]) {
      tulis(label, 18, y); tulis(':', 62, y);
      if (v) tulis(v, 65, y, { maxWidth: 125 });
      doc.setLineWidth(0.1); doc.line(65, y + 1, 192, y + 1); y += 7;
    }
    for (const [judul, baris] of [['A. Gambaran Masalah / Tujuan Kunjungan', 4], ['B. Hasil Pembicaraan', 7], ['C. Rencana Tindak Lanjut (Kesepakatan)', 4]]) {
      y += 3; gaya('bold'); tulis(judul, 18, y); gaya();
      for (let i = 0; i < baris; i++) { y += 7; doc.line(18, y, 192, y); }
      y += 5;
    }
    y += 3;
    tulis(`${window.SUPERAPP_KOTA()}, ....................`, 120, y); tulis('Guru Bimbingan dan Konseling', 120, y + 5);
    tulis(guru?.nama || titik, 120, y + 26); tulis(`${guru?.status_id || 'NIP'}. ${guru?.nip || ''}`, 120, y + 31);

    doc.addPage(); gaya('bold', 12);
    tulis('LAMPIRAN DAFTAR HADIR', 105, 20, { align: 'center' });
    tulis('KUNJUNGAN RUMAH (HOME VISIT)', 105, 26, { align: 'center' });
    gaya(); tulis(`Nama Siswa : ${nama || titik}`, 18, 38); tulis(`Kelas : ${kelas || titik}`, 18, 45); tulis(`Hari / Tanggal : ${titik}`, 18, 52);
    const x = [18, 30, 92, 144, 192];
    for (let r = 0, yy = 58; r <= 8; r++) {
      const t = r ? 13 : 9;
      for (let k = 0; k < 4; k++) doc.rect(x[k], yy, x[k + 1] - x[k], t);
      if (r) tulis(r, 24, yy + 8, { align: 'center' });
      else { gaya('bold'); ['No', 'Nama Lengkap', 'Unsur / Jabatan', 'Tanda Tangan'].forEach((h, k) => tulis(h, (x[k] + x[k + 1]) / 2, yy + 6, { align: 'center' })); gaya(); }
      yy += t;
    }
    if (!window.open(URL.createObjectURL(doc.output('blob')), '_blank')) doc.save('Formulir_Kunjungan_Rumah.pdf');
  };
})();