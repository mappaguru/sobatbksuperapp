// Buku Pribadi Siswa lengkap. Menggantikan generateDanCetakBukuSiswa() lama di script.js.
(() => {
  const BAGIAN = { identitas: 'Identitas lengkap', absen: 'Rekap absen', bidang: 'Bidang layanan', persona: 'Hasil PERSONA EDU', aum: 'AUM 12 topik', riwayat: 'Riwayat layanan', khusus: 'Prestasi, pelanggaran, kunjungan rumah', uraian: 'Uraian/isi layanan (matikan untuk orang tua)', analisis: 'Ringkasan dan analisis' };
  const acuan = document.getElementById('inputCetakBukuSiswa');
  const hariIni = new Date().toLocaleDateString('en-CA');
  acuan.parentElement.insertAdjacentHTML('afterend', `<div class="my-3 text-sm text-slate-700 dark:text-slate-200"><label class="block font-bold mb-2">Semester <select id="bk-semester" class="border rounded p-1 text-black"><option value="">Semua (per tahun)</option><option>Ganjil</option><option>Genap</option></select></label>
    <p class="font-bold mb-1">Isi yang dicetak</p>
    ${Object.entries(BAGIAN).map(([k, v]) => `<label class="block"><input type="checkbox" id="bk-${k}" checked> ${v}</label>`).join('')}
    <label class="block mt-2"><input type="checkbox" id="bk-kepsek"> Tanda tangan Kepala Sekolah</label>
    <label class="block mt-2">Tanggal tanda tangan <input type="date" id="bk-tanggal" value="${tglCetakManual() || hariIni}" class="border rounded p-1 text-black"></label>
    <label class="block mt-2">Catatan Guru BK<textarea id="bk-catatan" rows="3" class="w-full border rounded p-2 text-black"></textarea></label></div>`);
  const kotak = document.getElementById('modalBukuSiswaContent');
  kotak.style.maxHeight = '92vh'; kotak.style.overflowY = 'auto';
  // Catatan tidak boleh terbawa ke siswa lain
  acuan.addEventListener('change', () => { document.getElementById('bk-catatan').value = ''; });

  const LABEL = { '7_Layanan_Individu': 'Konseling Individu', '8_Layanan_Kelompok': 'Konseling Kelompok', '9_Bimbingan_Kelompok': 'Bimbingan Kelompok', '10_Konsultasi': 'Konsultasi', '11_Layanan_Klasikal': 'Klasikal', '12_Konferensi_Kasus': 'Konferensi Kasus', '13_Alih_Tangan_Kasus': 'Alih Tangan', '14_Mediasi': 'Mediasi', '15_Advokasi': 'Advokasi', '16_Dukungan_Sistem': 'Dukungan Sistem', '17_Catatan_Anekdot': 'Catatan Anekdot', '18_Kunjungan_Rumah': 'Kunjungan Rumah', '19_Catatan_Pelanggaran': 'Pelanggaran', '20_Catatan_Prestasi': 'Prestasi', '21_Layanan_Kolaborasi': 'Kolaborasi', '22_Layanan_Lintas_Kelas': 'Lintas Kelas' };
  const URAIAN = ['Jenis_Pelanggaran', 'Bentuk_Pelanggaran', 'Nama_Prestasi', 'Tingkat', 'Identifikasi_Masalah', 'Topik_Layanan', 'Uraian_Topik', 'Deskripsi_Kasus', 'Pokok_Masalah', 'Alasan_Rujukan', 'Kronologi_Masalah', 'Nama_Kegiatan', 'Deskripsi_Peristiwa', 'Tujuan_Kunjungan', 'Hasil_Wawancara', 'Topik_Bahasan', 'Topik_Tema_Kegiatan'];
  const bersih = t => String(t ?? '').replace(/[^\n\x20-\x7E\xA0-\xFF–—‘’“”•…]/g, '').trim();
  const tgl = t => { const d = new Date(t); return t && !isNaN(d) ? d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-'; };
  const gambar = url => new Promise(ok => {
    if (!url) return ok(null);
    const m = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=|thumbnail\?id=)([\w-]+)/);
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => { try { const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); ok(c.toDataURL('image/png')); } catch (e) { ok(null); } };
    im.onerror = () => ok(null); im.src = m ? 'https://lh3.googleusercontent.com/d/' + m[1] : url;
  });

  window.generateDanCetakBukuSiswa = async function () {
    const semua = document.getElementById('checkSemuaTahunAjarBuku')?.checked ?? true;
    const tahun = [...document.querySelectorAll('.check-tahun-ajar-buku:checked')].map(c => c.value);
    const ds = Siswa.dariLabel(acuan.value);
    if (!ds) return Swal.fire('Oops!', 'Silakan pilih siswa dari daftar (cek kelas dan NISN).', 'warning');
    const nama = ds.nama;
    if (!semua && !tahun.length) return Swal.fire('Oops!', 'Pilih minimal satu Tahun Ajaran.', 'warning');
        const pilih = k => document.getElementById('bk-' + k).checked;
    Swal.fire({ title: 'Menyusun Buku Pribadi...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
      const res = await apiCall({ action: 'bukuSiswa', nisn: ds.nisn || '' });
      if (res?.status !== 'success') throw new Error(res?.message || 'Data siswa tidak bisa diambil.');
      let layanan = cachedAllServices;
      if (!layanan || !Object.keys(layanan).length) layanan = (await apiCall({ action: 'getDashboardStats' }))?.data;
      if (!layanan) throw new Error('Data layanan belum bisa dimuat.');
      await susun(res.data, layanan);
      Swal.close();
    } catch (e) { console.error(e); Swal.fire('Gagal', e.message, 'error'); }

    async function susun(d, layanan) {
      const cocok = t => semua || tahun.includes(t);
      const smt = document.getElementById('bk-semester').value;
      const semester = v => !smt || String(v || '').trim().toLowerCase() === smt.toLowerCase();
            const riwayat = Object.keys(LABEL).flatMap(s => (layanan[s] || [])
        .filter(i => cocok(i.Tahun_Ajar) && semester(i.Semester) && Siswa.ada(i, ds))
        .map(i => { const t = i.Tanggal_Layanan || i.Tanggal || i.Tanggal_Kegiatan; return { s, t, waktu: Date.parse(t) || 0, Status_Konsulti: i.Status_Konsulti, jenis: Siswa.jenis(i, Siswa.ada(i, ds), LABEL[s]), bidang: i.Bidang_Bimbingan || i.Bidang_Layanan, uraian: URAIAN.map(k => i[k]).filter(v => v && v !== '-').slice(0, 2).join('; ') || '-' }; }))
        .sort((a, b) => a.waktu - b.waktu);

      const I = window.SUPERAPP_IDENTITAS || {}, F = window.SUPERAPP_FONT || 'helvetica', p = d.profil;
      const doc = new jspdf.jsPDF({ unit: 'mm', format: 'a4' }), M = 15, R = 195, CX = 105;
      const [kiri, kanan, foto] = await Promise.all([gambar(I.logo_kiri), gambar(I.logo_kanan), gambar(p.foto_url)]);
      if (kiri) doc.addImage(kiri, 'PNG', M, 10, 22, 22);
      if (kanan) doc.addImage(kanan, 'PNG', R - 22, 10, 22, 22);
      let y = SUPERAPP_KOP(doc, { pemerintah: I.header1, instansi: I.header2, header3: I.header3, nama: I.nama, judul_bk: I.judul_bk, alamat: I.alamat, alamat2: I.alamat2, logo_kiri: kiri, logo_kanan: kanan }, CX);
      doc.setLineWidth(0.7); doc.line(M, y, R, y); doc.setLineWidth(0.2); doc.line(M, y + 1.3, R, y + 1.3);
      y += 10;
      const huruf = (u = 10, g = 'normal') => { doc.setFont(F, g); doc.setFontSize(u); };
      const perlu = t => { if (y + t > 282) { doc.addPage(); y = 18; } };
      huruf(13, 'bold'); doc.text('BUKU PRIBADI SISWA (REKAM JEJAK)', CX, y, { align: 'center' });
      huruf(); doc.text((semua ? 'Semua Tahun Ajaran' : 'Tahun Ajaran ' + tahun.join(', ')) + (smt ? ' - Semester ' + smt : ''), CX, y + 5.5, { align: 'center' }); y += 12;
      const tabel = (head, body, opsi = {}) => {
        doc.autoTable({ startY: y, head: head && [head], body: body.length ? body.map(r => r.map(bersih)) : [[{ content: 'Belum ada data', colSpan: head ? head.length : 2 }]], theme: 'grid', margin: { left: M, right: M },
          styles: { font: F, fontSize: 9, textColor: 0, lineColor: 120, lineWidth: 0.1, halign: 'center', valign: 'middle' }, headStyles: { fillColor: [30, 58, 138], textColor: 255, halign: 'center' }, ...opsi });
        y = doc.lastAutoTable.finalY + 4;
      };
      let abjad = 65;
      const judul = t => { perlu(24); y += 3; huruf(11, 'bold'); doc.text(String.fromCharCode(abjad++) + '. ' + t, M, y); y += 3; };
      // LEMBAR 1: isi identitas sama dengan cetak Biodata (Ruang Data), DATA UTAMA s.d. WALI SISWA, letak dua kolom.
      const FIELD_MAP = {
        'DATA UTAMA': { 'NISN': 'NISN', 'Nama Lengkap': 'Nama_Lengkap', 'Kelas': 'Kelas', 'Status Sekolah': 'Status_Sekolah' },
        'IDENTITAS PRIBADI': { 'Nama Panggilan': 'Nama_Panggilan', 'Tempat Lahir': 'Tempat_Lahir', 'Tanggal Lahir': 'Tanggal_Lahir', 'Jenis Kelamin': 'Jenis_Kelamin', 'Agama': 'Agama', 'Anak Ke-': 'Anak_Ke', 'Dari Bersaudara': 'Dari_Bersaudara', 'Status Anak': 'Status_Anak', 'Alamat Lengkap': 'Alamat_Siswa', 'Tinggal Bersama': 'Tinggal_Bersama', 'Jarak Rumah (km)': 'Jarak_Rumah', 'No HP Siswa': 'No_HP_Siswa' },
        'FISIK & KESEHATAN': { 'Gol. Darah': 'Gol_Darah', 'Tinggi (cm)': 'Tinggi_Badan', 'Berat (kg)': 'Berat_Badan', 'Riwayat Penyakit': 'Riwayat_Penyakit', 'Riwayat Pengobatan': 'Riwayat_Pengobatan' },
        'MINAT & BAKAT': { 'Hobi': 'Hobi', 'Minat': 'Minat', 'Minat Mata Pelajaran': 'Minat_Mapel', 'Hal Disukai': 'Hal_Disukai', 'Hal Tidak Disukai': 'Hal_Tidak_Disukai', 'Cita-cita': 'Cita_Cita' },
        'AKADEMIK': { 'Asal Sekolah Sebelumnya': 'Asal_Sekolah', 'Riwayat Tinggal Kelas': 'Riwayat_Tinggal_Kelas' },
        'DATA AYAH': { 'Nama Ayah': 'Nama_Ayah', 'Status Ayah': 'Status_Ayah', 'Pekerjaan': 'Pek_Ayah', 'Penghasilan': 'Penghasilan_Ayah', 'Alamat': 'Alamat_Ayah', 'No HP': 'No_HP_Ayah' },
        'DATA IBU': { 'Nama Ibu': 'Nama_Ibu', 'Status Ibu': 'Status_Ibu', 'Pekerjaan': 'Pek_Ibu', 'Penghasilan': 'Penghasilan_Ibu', 'Alamat': 'Alamat_Ibu', 'No HP': 'No_HP_Ibu' },
        'WALI SISWA': { 'Nama Wali': 'Nama_Wali', 'Hubungan': 'Hubungan_Wali', 'Alamat Wali': 'Alamat_Wali', 'No HP Wali': 'No_HP_Wali' }
      };
      const KIRI = ['DATA UTAMA', 'IDENTITAS PRIBADI', 'FISIK & KESEHATAN', 'MINAT & BAKAT', 'AKADEMIK'], KANAN = ['DATA AYAH', 'DATA IBU', 'WALI SISWA'];
      const rupiah = n => { const a = String(n ?? '').replace(/[^0-9]/g, ''); return a ? new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(a) : '-'; };
      const profil = { ...p, nama_lengkap: p.nama_lengkap || nama, nisn: p.nisn || ds.nisn, kelas: p.kelas || ds.kelas };
      const nilai = key => { const v = profil[key.toLowerCase()]; if (key.includes('Penghasilan')) return rupiah(v); if (key.includes('Tanggal')) return v ? tgl(v) : '-'; return bersih(v) || '-'; };

      judul('IDENTITAS SISWA');
      if (pilih('identitas')) {
        const atas = y;
        doc.rect(R - 30, atas, 30, 40);
        if (foto) doc.addImage(foto, 'PNG', R - 30, atas, 30, 40); else { huruf(8); doc.text('FOTO', R - 15, atas + 21, { align: 'center' }); }
        const kolom = (grup, x, y0, lbl, lebarNilai) => {
          let yy = y0;
          for (const g of grup) {
            huruf(10, 'bold'); doc.text(g, x, yy); doc.setLineWidth(0.2); doc.line(x, yy + 1, x + 70, yy + 1); yy += 6;
            huruf(10);
            for (const [label, key] of Object.entries(FIELD_MAP[g])) {
              const baris = doc.splitTextToSize(nilai(key), lebarNilai);
              doc.text(label, x, yy); doc.text(':', x + lbl, yy); doc.text(baris, x + lbl + 3, yy); yy += baris.length * 4.5;
            }
            yy += 4;
          }
          return yy;
        };
        const yKiri = kolom(KIRI, 15, atas + 5, 40, 55), yKanan = kolom(KANAN, 115, atas + 45, 35, 50);
        y = Math.max(yKiri, yKanan);
        doc.addPage(); y = 18; // lembar 2 dst: rekap, layanan, dst.
      } else {
        if (foto) doc.addImage(foto, 'PNG', R - 30, y, 30, 40);
        else { doc.rect(R - 30, y, 30, 40); huruf(8); doc.text('PAS FOTO 3 x 4', R - 15, y + 21, { align: 'center' }); }
        const atasR = y;
        tabel(null, [['Nama Lengkap', ':', p.nama_lengkap || nama], ['NISN', ':', p.nisn || ds.nisn || '-'], ['Kelas', ':', p.kelas || ds.kelas || '-'], ['Jenis Kelamin', ':', p.jenis_kelamin || '-'], ['Tempat, Tanggal Lahir', ':', [p.tempat_lahir, p.tanggal_lahir && tgl(p.tanggal_lahir)].filter(Boolean).join(', ') || '-']],
          { theme: 'plain', columnStyles: { 0: { cellWidth: 48 }, 1: { cellWidth: 4, halign: 'left' }, 2: { halign: 'left' } }, styles: { font: F, fontSize: 9.5, cellPadding: 0.9, textColor: 0, halign: 'left' }, margin: { left: M, right: 50 } });
        y = Math.max(y, atasR + 44);
      }

      const absen = d.absen.filter(a => cocok(a.tahun) && semester(a.semester)), rekap = {};
      for (const a of absen) { const r = rekap[a.tahun + '|' + a.semester] ||= { Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0 }; if (a.status in r) r[a.status]++; }
      if (pilih('absen')) { judul('REKAP ABSEN'); tabel(['Tahun Ajaran', 'Semester', 'Hadir', 'Sakit', 'Izin', 'Alpa'], Object.entries(rekap).map(([k, r]) => [...k.split('|'), r.Hadir, r.Sakit, r.Izin, r.Alpa])); }

      const hitung = daftar => Object.entries(daftar.reduce((h, k) => (h[k] = (h[k] || 0) + 1, h), {})).sort((a, b) => b[1] - a[1]);
      const bidang = hitung(riwayat.map(r => r.bidang).filter(Boolean)), jenis = hitung(riwayat.map(r => r.jenis));
      if (pilih('bidang')) { judul('BIDANG LAYANAN'); tabel(['Bidang', 'Jumlah layanan'], bidang); }

      if (pilih('persona')) {
        judul('HASIL PERSONA EDU');
        const saring = d.persona.filter(x => (!x.tahun_ajaran || cocok(x.tahun_ajaran)) && (!x.semester || semester(x.semester)));
        // Satu baris database = satu tes (kolom tes lain kosong). Gabungkan per Tahun Ajaran + Semester jadi 1 baris.
        const gabung = new Map();
        for (const x of saring) {
          const kunci = (x.tahun_ajaran || '') + '|' + (x.semester || '');
          const g = gabung.get(kunci) || { tahun_ajaran: x.tahun_ajaran, semester: x.semester };
          for (const k of ['dominan_riasec', 'dominan_bakat', 'dominan_gayabelajar', 'dominan_kepribadian', 'kategori_kebiasaan']) if (x[k]) g[k] = x[k];
          gabung.set(kunci, g);
        }
        const h = [...gabung.values()];
        tabel(['Tahun / Semester', 'Minat (RIASEC)', 'Bakat', 'Gaya Belajar', 'Kepribadian', 'Kebiasaan'], h.map(x => [[x.tahun_ajaran, x.semester].filter(Boolean).join(' '), x.dominan_riasec || '-', x.dominan_bakat || '-', x.dominan_gayabelajar || '-', x.dominan_kepribadian || '-', x.kategori_kebiasaan || '-']));
      }

      const aum = d.aum.filter(x => cocok(x.id_tahun));
      let topik = [];
      if (pilih('aum')) {
        judul('HASIL AUM (12 TOPIK MASALAH)' + (smt ? ' - per Tahun Ajaran' : ''));
        if (!aum.length) tabel(['Topik Masalah', 'Persentase'], []);
        for (const h of aum) {
          let isi = []; try { isi = JSON.parse(h.skor_akhir).seluruh || []; } catch (e) {}
          topik = isi;
          tabel([`Topik Masalah (${h.id_tahun || '-'})`, 'Butir "Ya"', 'Persentase'], isi.map(t => [t.bidang, t.skor, t.pct + '%']));
        }
      }

      const uraian = pilih('uraian');
      const daftar = (judulnya, isi) => { judul(judulnya); tabel(['No', 'Tanggal', 'Jenis', ...(uraian ? ['Uraian'] : [])], isi.map((r, i) => [i + 1, tgl(r.t), r.jenis, ...(uraian ? [r.uraian] : [])]), { columnStyles: { 0: { cellWidth: 10 }, 1: { cellWidth: 32 }, 2: { cellWidth: uraian ? 34 : 'auto' } } }); };
      const KHUSUS = ['18_Kunjungan_Rumah', '19_Catatan_Pelanggaran', '20_Catatan_Prestasi'];
      if (pilih('riwayat')) daftar('RIWAYAT LAYANAN', riwayat.filter(r => !KHUSUS.includes(r.s)));
      if (pilih('khusus')) { daftar('PRESTASI', riwayat.filter(r => r.s === KHUSUS[2])); daftar('PELANGGARAN', riwayat.filter(r => r.s === KHUSUS[1])); daftar('KUNJUNGAN RUMAH', riwayat.filter(r => r.s === KHUSUS[0])); }

      const paragraf = t => doc.splitTextToSize(bersih(t), R - M).forEach(b => { perlu(5); huruf(); doc.text(b, M, y + 3); y += 5; });
      if (pilih('analisis')) {
        judul('RINGKASAN DAN ANALISIS'); y += 2;
        const jml = s => absen.filter(a => a.status === s).length;
        paragraf(absen.length ? `• Kehadiran tercatat ${Math.round(100 * jml('Hadir') / absen.length)}% dari ${absen.length} hari (sakit ${jml('Sakit')}, izin ${jml('Izin')}, alpa ${jml('Alpa')}).` : '• Data absen belum ada.');
        paragraf(riwayat.length ? `• Tercatat ${riwayat.length} layanan/catatan, terbanyak ${jenis[0][0]} (${jenis[0][1]}).` : '• Belum ada riwayat layanan.');
        if (Siswa.ringkas(riwayat)) paragraf('• ' + Siswa.ringkas(riwayat) + '.');
        if (bidang.length) paragraf(`• Bidang yang paling sering ditangani: ${bidang[0][0]} (${bidang[0][1]}).`);
        const tinggi = [...topik].filter(t => t.pct > 0).sort((a, b) => b.pct - a.pct).slice(0, 3);
        if (tinggi.length) paragraf('• Topik AUM tertinggi (isian terakhir): ' + tinggi.map(t => `${t.bidang} ${t.pct}%`).join(', ') + '.');
      }
      const catatan = document.getElementById('bk-catatan').value.trim();
      if (catatan) { y += 3; paragraf('Catatan Guru BK: ' + catatan); }

      perlu(48); y += 10;
      const t = document.getElementById('bk-tanggal').value;
      const orang = (x, nm, no) => { huruf(10, 'bold'); doc.text(bersih(nm) || '(..............................)', x, y + 30, { align: 'center' }); huruf(); doc.text(no, x, y + 35, { align: 'center' }); };
      huruf(); doc.text(`${SUPERAPP_KOTA()}, ${t ? tgl(t + 'T00:00') : '...................'}`, 150, y, { align: 'center' });
      doc.text('Guru Bimbingan dan Konseling,', 150, y + 5, { align: 'center' });
      orang(150, currentUser.nama, SUPERAPP_NOID(currentUser.status_id, currentUser.nip || '-'));
      if (document.getElementById('bk-kepsek').checked) {
        const k = d.kepsek;
        huruf(); doc.text('Mengetahui,', 55, y, { align: 'center' }); doc.text((I.jabatan_kepsek || k.jabatan) + ',', 55, y + 5, { align: 'center' });
        orang(55, k.nama, SUPERAPP_NOID(I.status_kepsek || k.status_id, k.id || '-'));
      }
      const blob = doc.output('blob');
      if (!window.open(URL.createObjectURL(blob), '_blank')) doc.save(`Buku_Pribadi_${nama.replace(/\s+/g, '_')}.pdf`);
    }
  };
})();