// Foto lampiran layanan: maks 3, dikompres < 100 KB, diunggah saat Simpan, tersimpan privat di Drive.
(() => {
  const ADA = /^([7-9]|1\d|2[0-2]|26)_/, SRC = d => 'data:image/jpeg;base64,' + d;
  const daftar = v => { try { return JSON.parse(v || '[]'); } catch { return []; } };
  let st = null; // { sheet, keep: [id], baru: [base64], lama: {id: base64} }
  const ambil = (sheetName, id) => apiCall({ action: 'lihatFoto', sheetName, id }, 'POST', {});

  async function kompres(file) {
    const url = URL.createObjectURL(file);
    try {
      const im = new Image(); im.src = url; await im.decode();
      for (let sisi = 1280; sisi >= 320; sisi = Math.round(sisi * 0.8)) {
        const k = Math.min(1, sisi / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
        for (let q = 0.8; q >= 0.4; q -= 0.1) {
          const d = c.toDataURL('image/jpeg', q).split(',')[1];
          if (d.length * 0.75 < 99 * 1024) return d;
        }
      }
      throw new Error();
    } finally { URL.revokeObjectURL(url); }
  }

  function gambar() {
    const kotak = document.getElementById('foto-kotak'); if (!kotak) return;
    const satu = (src, jenis, i) => `<div class="relative w-24 h-24 rounded-xl overflow-hidden border border-slate-300 flex items-center justify-center text-xs text-slate-400">
      ${src ? `<img src="${SRC(src)}" class="w-full h-full object-cover">` : 'Foto ' + (i + 1)}
      <button type="button" data-${jenis}="${i}" class="absolute top-1 right-1 w-6 h-6 rounded-full bg-red-600 text-white">✕</button></div>`;
    const n = st.keep.length + st.baru.length;
    kotak.innerHTML = st.keep.map((id, i) => satu(st.lama[id], 'lama', i)).join('') + st.baru.map((d, i) => satu(d, 'baru', i)).join('') +
      (n < 3 ? '<label class="w-24 h-24 rounded-xl border-2 border-dashed border-blue-400 flex items-center justify-center text-blue-500 text-sm font-bold cursor-pointer">+ Foto<input type="file" accept="image/*" multiple hidden></label>' : '');
  }

  const formAsli = window.showForm;
  window.showForm = function (isEdit = false, id = null) {
    const hasil = formAsli.apply(this, arguments);
    st = null;
    if (!ADA.test(currentSheet)) return hasil;
    const item = isEdit ? activeDataList.find(x => x.ID_Unik === id) || {} : {};
    const s = st = { sheet: currentSheet, keep: daftar(item.Foto_Lampiran), baru: [], lama: {} };
    const form = document.getElementById('dynamic-form'), blok = document.createElement('div');
    blok.className = 'col-span-full my-4';
    blok.innerHTML = '<p class="text-sm font-bold mb-2 text-slate-600 dark:text-slate-300">Foto Lampiran (opsional, maks. 3)</p><div id="foto-kotak" class="flex flex-wrap gap-3"></div>';
    let tombol = form.querySelector('[type=submit]');
    while (tombol && tombol.parentElement !== form) tombol = tombol.parentElement;
    form.insertBefore(blok, tombol);
    blok.onclick = e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.lama) s.keep.splice(+t.dataset.lama, 1); else s.baru.splice(+t.dataset.baru, 1);
      gambar();
    };
    blok.onchange = async e => {
      e.stopPropagation();
      const files = [...e.target.files]; e.target.value = '';
      for (const f of files) {
        if (s.keep.length + s.baru.length >= 3) { showToast('Maksimal 3 foto.', 'info'); break; }
        try { const d = await kompres(f); if (s.keep.length + s.baru.length < 3) s.baru.push(d); }
        catch { showToast('Foto tidak dapat dibaca. Gunakan JPG atau PNG.', 'error'); }
      }
      if (st === s) gambar();
    };
    gambar();
    if (s.keep.length) ambil(s.sheet, id).then(r => { if (st === s && r?.status === 'success') { r.data.forEach(f => s.lama[f.id] = f.data); gambar(); } });
    return hasil;
  };

  // Sisipkan foto ke isi permintaan Simpan/Perbarui
  const apiAsli = window.apiCall;
  window.apiCall = function (params, method, body) {
    if (/^(saveData|updateData)$/.test(params.action) && st && st.sheet === params.sheetName)
      body = { ...body, foto: { keep: st.keep, baru: st.baru } };
    return apiAsli.call(this, params, method, body).then(sembunyikan);
  };

  // Daftar ID foto tetap bisa dipakai aplikasi, tetapi tidak ikut terbaca sebagai kolom cetak/ekspor
  function sembunyikan(o) {
    if (o && typeof o === 'object') {
      if (Object.prototype.hasOwnProperty.call(o, 'Foto_Lampiran')) Object.defineProperty(o, 'Foto_Lampiran', { enumerable: false });
      Object.values(o).forEach(sembunyikan);
    }
    return o;
  }

  async function lihat(id) {
    Swal.fire({ title: 'Memuat foto...', didOpen: () => Swal.showLoading() });
    const r = await ambil(currentSheet, id);
    if (r?.status !== 'success' || !r.data.length) return Swal.fire('Foto tidak dapat dibuka', r?.message || 'Berkas tidak ditemukan.', 'error');
    let i = 0;
    for (;;) {
      const h = await Swal.fire({ title: `Foto ${i + 1} / ${r.data.length}`, imageUrl: SRC(r.data[i].data), width: 700,
        confirmButtonText: 'Berikutnya', showConfirmButton: r.data.length > 1, showDenyButton: true, denyButtonText: 'Cetak PDF', showCancelButton: true, cancelButtonText: 'Tutup' });
      if (h.isConfirmed) i = (i + 1) % r.data.length;
      else { if (h.isDenied) await pdf(r.data); return; }
    }
  }
  // Satu lembar A4: maks 3 foto bersusun, rata tengah; tampil dulu di tab baru seperti cetakan SIAP BK
  async function pdf(foto) {
    const doc = new window.jspdf.jsPDF('p', 'mm', 'a4'), muat = [];
    for (const f of foto.slice(0, 3)) {
      const im = new Image(); im.src = SRC(f.data); await im.decode();
      const k = Math.min(180 / im.width, 80 / im.height);
      muat.push({ src: im.src, w: im.width * k, h: im.height * k });
    }
    const jarak = 6, tinggi = muat.reduce((n, m) => n + m.h, 0) + jarak * (muat.length - 1);
    doc.setFontSize(13); doc.text(`Dokumentasi Foto - ${currentTitle}`, 105, 18, { align: 'center', maxWidth: 180 });
    let y = 30 + (255 - tinggi) / 2;
    for (const m of muat) { doc.addImage(m.src, 'JPEG', (210 - m.w) / 2, y, m.w, m.h); y += m.h + jarak; }
    if (!window.open(URL.createObjectURL(doc.output('blob')), '_blank')) doc.save('Lampiran_Foto.pdf');
  }

  // Tombol foto pada kartu
  const listAsli = window.renderDataList;
  window.renderDataList = function () {
    const hasil = listAsli.apply(this, arguments);
    for (const item of activeDataList) {
      const n = daftar(item.Foto_Lampiran).length;
      const acuan = n && document.querySelector(`#data-container [onclick="printItem('${item.ID_Unik}')"]`);
      if (!acuan) continue;
      const b = document.createElement('button');
      b.type = 'button'; b.title = 'Lihat foto lampiran'; b.textContent = `📷 ${n}`;
      b.className = 'h-10 px-3 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 text-sm font-bold';
      b.onclick = e => { e.stopPropagation(); lihat(item.ID_Unik); };
      acuan.before(b);
    }
    return hasil;
  };
})();