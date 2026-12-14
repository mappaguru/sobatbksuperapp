// Cetak agenda ke PDF A4: kop dan font terpusat (shared/identitas.js), garis waktu, rekapan, analisis, tanda tangan.
let kepsek = {};
$('cetak').onclick = async () => {
  if (!siap) return pesan('Data masih dimuat, coba sebentar lagi.', 'gagal');
  $('c-periode').value = tampil;
  $('c-tanggal').value = tgl();
  $('dlg-cetak').showModal();
  try { kepsek = await api('identitas_cetak'); } catch (e) { pesan('Data Kepala Sekolah belum bisa diambil.', 'gagal'); }
  if (!$('c-tempat').value) $('c-tempat').value = kepsek.kota || (window.SUPERAPP_IDENTITAS || {}).kota || '';
};
$('c-tutup').onclick = () => $('dlg-cetak').close();

const gambarData = url => new Promise(ok => {
  if (!url) return ok(null);
  const im = new Image(); im.crossOrigin = 'anonymous';
  im.onload = () => { try { const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); ok(c.toDataURL('image/png')); } catch (e) { ok(null); } };
  im.onerror = () => ok(null); im.src = url;
});
// Font bawaan PDF tidak mengenal emoji, jadi karakter semacam itu dibuang
const bersih = t => String(t || '').replace(/[^\n\x20-\x7E\xA0-\xFF–—‘’“”•…]/g, '');
const terbanyak = daftar => Object.entries(daftar.reduce((h, k) => (h[k] = (h[k] || 0) + 1, h), {})).sort((a, b) => b[1] - a[1]);

async function buatPdf() {
  const periode = $('c-periode').value, bln = hari.slice(0, 7), sn = senin(hari);
  const isi = data.filter(a => periode === 'hari' ? a.tanggal === hari : periode === 'minggu' ? a.tanggal >= sn && a.tanggal <= geser(sn, 6) : a.tanggal.startsWith(bln));
  if (!isi.length) return pesan('Tidak ada agenda pada periode ini.', 'gagal');
  const panjang = t => format(t, { day: 'numeric', month: 'long', year: 'numeric' });
  const label = periode === 'hari' ? format(hari, { dateStyle: 'full' }) : periode === 'minggu' ? panjang(sn) + ' – ' + panjang(geser(sn, 6)) : format(hari, { month: 'long', year: 'numeric' });
  const I = window.SUPERAPP_IDENTITAS || {}, F = window.SUPERAPP_FONT || 'helvetica';
  const doc = new jspdf.jsPDF({ unit: 'mm', format: 'a4' }), M = 18, R = 192, CX = 105, BAWAH = 280;
  const [kiri, kanan] = await Promise.all([gambarData(I.logo_kiri), gambarData(I.logo_kanan)]);
  if (kiri) doc.addImage(kiri, 'PNG', M, 10, 22, 22);
  if (kanan) doc.addImage(kanan, 'PNG', R - 22, 10, 22, 22);
  let y = SUPERAPP_KOP(doc, { pemerintah: I.header1, instansi: I.header2, header3: I.header3, nama: I.nama, judul_bk: I.judul_bk, alamat: I.alamat, alamat2: I.alamat2, logo_kiri: kiri, logo_kanan: kanan }, CX);
  doc.setLineWidth(0.7); doc.line(M, y, R, y); doc.setLineWidth(0.2); doc.line(M, y + 1.3, R, y + 1.3);
  y += 10;

  const perlu = t => { if (y + t > BAWAH) { doc.addPage(); y = 20; } };
  const gaya = (ukuran, tebal = 'normal') => { doc.setFont(F, tebal); doc.setFontSize(ukuran); doc.setTextColor(0); };
  const potong = (t, w, ukuran, tebal) => { gaya(ukuran, tebal); return doc.splitTextToSize(bersih(t), w); };
  const paragraf = (t, x = M, ukuran = 10, tebal = 'normal') => potong(t, R - x, ukuran, tebal).forEach(b => { perlu(5); gaya(ukuran, tebal); doc.text(b, x, y); y += 5; });
  gaya(13, 'bold'); doc.text('AGENDA GURU BIMBINGAN DAN KONSELING', CX, y, { align: 'center' });
  gaya(10.5); doc.text(label, CX, y + 6, { align: 'center' }); y += 15;

  // ---------- garis waktu
  let lalu = '';
  for (const a of isi) {
    const x = M + 8;
    const siswa = a.siswa.map(s => inisial(s.nama) + (s.kelas ? ' (' + s.kelas + ')' : '')).join(', ');
    const blok = [
      ...potong(a.jenis + (a.judul ? ': ' + a.judul : ''), R - x, 10.5, 'bold').map(t => [t, 10.5, 'bold']),
      ...[['Siswa', siswa], ['Kelas sasaran', a.kelas], ['Pihak terlibat', a.pihak], ['Tempat', a.tempat]].filter(p => p[1])
        .flatMap(([k, v]) => potong(k + ': ' + v, R - x, 10).map(t => [t, 10])),
      ...($('c-catatan').checked && a.catatan ? potong('Catatan: ' + a.catatan, R - x - 4, 9.5).map(t => [t, 9.5, 'normal', true]) : [])
    ];
    const tinggi = 8 + blok.length * 5, judulHari = a.tanggal !== lalu;
    perlu(Math.min(tinggi + (judulHari ? 9 : 0), BAWAH - 20));
    if (judulHari) { gaya(11, 'bold'); doc.text(format(a.tanggal, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase(), M, y); y += 8; lalu = a.tanggal; }
    const garis = () => { doc.setDrawColor(30, 58, 138); doc.setLineWidth(0.5); doc.line(M + 2, y - 4, M + 2, y + 1); };
    garis(); doc.setFillColor(30, 58, 138); doc.circle(M + 2, y - 1.3, 1.4, 'F');
    gaya(11, 'bold'); doc.text(bersih(rentang(a)), x, y);
    gaya(9.5, 'italic'); doc.text(a.id_booking && !a.id ? 'Booking siswa' : a.status, R, y, { align: 'right' });
    y += 5;
    for (const [t, ukuran, tebal, kotak] of blok) {
      perlu(5); garis();
      if (kotak) { doc.setFillColor(241, 244, 249); doc.rect(x, y - 3.8, R - x, 5, 'F'); }
      gaya(ukuran, tebal); doc.text(t, kotak ? x + 2 : x, y); y += 5;
    }
    y += 4;
  }

  // ---------- rekapan
  const n = s => isi.filter(a => a.status === s).length, aktif = isi.filter(a => a.status !== 'Batal');
  const jenis = terbanyak(aktif.map(a => a.jenis));
  const judulBagian = t => { perlu(20); y += 3; gaya(11, 'bold'); doc.text(t, M, y); doc.setDrawColor(0); doc.setLineWidth(0.2); doc.line(M, y + 2, R, y + 2); y += 8; };
  judulBagian('REKAPAN');
  paragraf(`Total ${isi.length} kegiatan: ${n('Selesai')} selesai, ${n('Terjadwal')} terjadwal, ${n('Ditunda')} ditunda, ${n('Batal')} batal.`);
  for (const [nama, jml] of jenis) {
    perlu(5); gaya(10); doc.text(nama, M, y); doc.text(String(jml), M + 62, y, { align: 'right' });
    doc.setFillColor(30, 58, 138); doc.rect(M + 66, y - 3, 100 * jml / jenis[0][1], 3.2, 'F'); y += 5;
  }

  // ---------- analisis (dihitung dari data agenda)
  const semuaSiswa = new Set(aktif.flatMap(a => a.siswa.map(s => s.nisn || s.nama + s.kelas)));
  const kelas = terbanyak(aktif.flatMap(a => [...new Set([a.kelas, ...a.siswa.map(s => s.kelas)].filter(Boolean))]));
  const padat = terbanyak(aktif.map(a => a.tanggal));
  const tertunggak = isi.filter(a => a.status === 'Ditunda' || (a.status === 'Terjadwal' && a.tanggal < tgl())).length;
  const imbang = j => j.filter(x => x[1] === j[0][1]).map(x => x[0]).join(', ');
  judulBagian('ANALISIS');
  [
    aktif.length && `Keterlaksanaan: ${n('Selesai')} dari ${aktif.length} kegiatan selesai (${Math.round(100 * n('Selesai') / aktif.length)}%), tidak termasuk yang batal.`,
    jenis.length && `Layanan terbanyak: ${imbang(jenis)} (${jenis[0][1]} kegiatan).`,
    kelas.length && `Kelas paling sering dilayani: ${imbang(kelas)} (${kelas[0][1]} kegiatan).`,
    `Jumlah siswa yang tercatat dilayani atau dijadwalkan: ${semuaSiswa.size} orang.`,
    periode !== 'hari' && padat.length && `Hari terpadat: ${format(padat[0][0], { weekday: 'long', day: 'numeric', month: 'long' })} (${padat[0][1]} kegiatan).`,
    tertunggak ? `${tertunggak} kegiatan ditunda atau sudah lewat tanggalnya dan belum selesai, perlu dijadwalkan ulang.` : 'Tidak ada kegiatan yang tertunda atau terlewat tanggalnya.'
  ].filter(Boolean).forEach(t => paragraf('• ' + t));
  if ($('c-tindak').value.trim()) { y += 2; paragraf('Catatan / tindak lanjut Guru BK:', M, 10, 'bold'); paragraf($('c-tindak').value); }

  // ---------- tanda tangan
  const u = sesi.user || {}, no = SUPERAPP_NOID(u.status_id || SUPERAPP_STATUS_SAYA(u.nip), u.nip);
  perlu(48); y += 10;
  const xL = 55, xR = 152, tanggal = $('c-tanggal').value ? panjang($('c-tanggal').value) : '...................';
  gaya(10.5); doc.text(`${$('c-tempat').value.trim() || '............'}, ${tanggal}`, xR, y, { align: 'center' });
  doc.text('Guru Bimbingan dan Konseling,', xR, y + 5, { align: 'center' });
  const orang = (x, nama, nomor) => { gaya(10.5, 'bold'); doc.text(bersih(nama) || '(..............................)', x, y + 30, { align: 'center' }); gaya(10.5); doc.text(nomor, x, y + 35, { align: 'center' }); };
  orang(xR, u.nama, no);
  if ($('c-kepsek').checked) {
    doc.text('Mengetahui,', xL, y, { align: 'center' }); doc.text((I.jabatan_kepsek || kepsek.jabatan || SUPERAPP_JABATAN()) + ',', xL, y + 5, { align: 'center' });
    orang(xL, kepsek.nama, SUPERAPP_NOID(I.status_kepsek || kepsek.status_id, kepsek.id));
  }

  // Dibuka di tab baru seperti aplikasi lain; bila pop-up diblokir, PDF diunduh
  const url = URL.createObjectURL(doc.output('blob'));
  if (!window.open(url, '_blank')) { const l = document.createElement('a'); l.href = url; l.download = `Agenda_BK_${hari}_${periode}.pdf`; document.body.append(l); l.click(); l.remove(); }
  setTimeout(() => URL.revokeObjectURL(url), 120000);
  $('dlg-cetak').close();
}
$('c-buat').onclick = async () => {
  $('c-buat').disabled = true;
  try { await buatPdf(); } catch (e) { console.error(e); pesan('PDF gagal dibuat. Periksa koneksi lalu coba lagi.', 'gagal'); }
  $('c-buat').disabled = false;
};
