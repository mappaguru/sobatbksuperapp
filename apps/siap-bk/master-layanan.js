// Menu Master Layanan: Komponen & Aspek (di halaman Laporan & Alat)
(() => {
  const acuan = document.getElementById('buka-master');
  if (!acuan) return console.warn('Tombol Master Pelanggaran tidak ditemukan.');
  acuan.insertAdjacentHTML('afterend', ` <button type="button" id="buka-layanan" class="px-8 py-3 mt-2 rounded-2xl font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 shadow-xl btn-press"><i class="fa-solid fa-layer-group"></i> MASTER LAYANAN</button>`);
  const tombol = 'px-3 py-1.5 rounded-lg border text-xs font-bold';
  const JUDUL = { komponen: 'Komponen Layanan', aspek: 'Aspek Layanan' };
  document.body.insertAdjacentHTML('beforeend', `<div id="layanan" class="fixed inset-0 z-[100] hidden bg-slate-900/80 flex items-center justify-center p-3">
    <div class="bg-white text-slate-800 rounded-3xl w-full max-w-2xl p-5 overflow-y-auto" style="max-height:92vh">
      <div class="flex justify-between items-center mb-3"><h3 class="text-xl font-bold">Master Layanan</h3><button type="button" id="tutup-layanan" class="${tombol}">Tutup</button></div>
      <div id="isi-layanan"></div></div></div>`);
  const $ = id => document.getElementById(id);
  const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  let data = { komponen: [], aspek: [] }, sibuk = false;

  async function kirim(isi) {
    if (sibuk) return false;
    sibuk = true;
    try {
      const res = await apiCall({ action: 'refLayanan' }, 'POST', isi);
      if (res?.status !== 'success') { if (res) Swal.fire('Gagal', res.message || 'Server belum diperbarui.', 'error'); return false; }
      data = res.data;
      // Form layanan langsung memakai daftar terbaru
      for (const k in JUDUL) metaData[k] = data[k].map(r => r.nama);
      gambar();
      return true;
    } finally { sibuk = false; }
  }
  function gambar() {
    $('isi-layanan').innerHTML = Object.keys(JUDUL).map(k => `<div class="border rounded-2xl p-3 mb-3" data-ref="${k}">
      <b>${JUDUL[k]}</b>
      ${data[k].map(r => `<div class="flex gap-2 items-center border-t mt-2 pt-2 text-sm" data-id="${r.id}"><span class="flex-1">${esc(r.nama)}</span><button type="button" class="${tombol}" data-op="ubah">Ubah</button><button type="button" class="${tombol} text-red-600" data-op="hapus">Hapus</button></div>`).join('') || '<p class="text-xs text-amber-600 mt-2">Belum ada data.</p>'}
      <textarea rows="2" class="w-full border rounded-lg p-2 mt-2 text-sm" placeholder="Data baru, satu baris satu data"></textarea>
      <button type="button" class="${tombol} bg-blue-600 text-white" data-op="tambah">Tambah</button></div>`).join('');
  }
  $('buka-layanan').onclick = () => { $('layanan').classList.remove('hidden'); $('isi-layanan').textContent = 'Memuat...'; kirim({}); };
  $('tutup-layanan').onclick = () => $('layanan').classList.add('hidden');
  $('isi-layanan').onclick = async e => {
    const t = e.target.closest('[data-op]'); if (!t) return;
    const kartu = t.closest('[data-ref]'), baris = t.closest('[data-id]'), op = t.dataset.op;
    const isi = { op, daftarRef: kartu.dataset.ref, id: baris?.dataset.id };
    const teks = baris?.querySelector('span').textContent;
    if (op === 'tambah') isi.daftar = kartu.querySelector('textarea').value.split('\n');
    if (op === 'ubah') {
      const r = await Swal.fire({ title: 'Ubah nama', input: 'text', inputValue: teks, showCancelButton: true, confirmButtonText: 'Simpan', cancelButtonText: 'Batal' });
      if (!r.isConfirmed || !r.value.trim()) return;
      isi.baru = r.value;
    }
    if (op === 'hapus') {
      const r = await Swal.fire({ title: 'Hapus data ini?', text: teks + '. Catatan layanan lama tidak berubah.', icon: 'warning', showCancelButton: true, confirmButtonText: 'Ya, hapus', cancelButtonText: 'Batal' });
      if (!r.isConfirmed) return;
    }
    kirim(isi);
  };
})();
