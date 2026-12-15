// Menu Master Pelanggaran (di halaman Laporan & Alat)
(() => {
  const judul = [...document.querySelectorAll('h2')].find(h => h.textContent.trim() === 'Laporan & Alat');
  if (!judul) return console.warn('Halaman Laporan & Alat tidak ditemukan.');
  judul.parentElement.insertAdjacentHTML('afterend', `<div class="mb-8 text-center"><button type="button" id="buka-master" class="px-8 py-3 rounded-2xl font-bold text-white bg-gradient-to-r from-red-600 to-orange-600 shadow-xl btn-press"><i class="fa-solid fa-list-check"></i> MASTER PELANGGARAN</button></div>`);
  const tombol = 'px-3 py-1.5 rounded-lg border text-xs font-bold';
  document.body.insertAdjacentHTML('beforeend', `<div id="master" class="fixed inset-0 z-[100] hidden bg-slate-900/80 flex items-center justify-center p-3">
    <div class="bg-white text-slate-800 rounded-3xl w-full max-w-2xl p-5 overflow-y-auto" style="max-height:92vh">
      <div class="flex justify-between items-center mb-3"><h3 class="text-xl font-bold">Master Pelanggaran</h3><button type="button" id="tutup-master" class="${tombol}">Tutup</button></div>
      <div class="flex gap-2 mb-4"><input id="jenis-baru" placeholder="Jenis baru, mis. Kedisiplinan" class="flex-1 border rounded-lg p-2"><button type="button" id="tambah-jenis" class="px-4 rounded-lg bg-blue-600 text-white font-bold">Tambah</button></div>
      <div id="isi-master"></div></div></div>`);
  const $ = id => document.getElementById(id);
  const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  let data = { jenis: [], bentuk: [] }, daftarJenis = [], sibuk = false;

  async function kirim(isi) {
    if (sibuk) return false;
    sibuk = true;
    try {
      const res = await apiCall({ action: 'refPelanggaran' }, 'POST', isi);
      if (res?.status !== 'success') { if (res) Swal.fire('Gagal', res.message, 'error'); return false; }
      data = res.data;
      daftarJenis = [...new Set([...data.jenis, ...data.bentuk].map(r => r.Jenis_Pelanggaran))];
      // Form pelanggaran langsung memakai daftar terbaru
      metaData.jenisPelanggaran = daftarJenis;
      metaData.bentukPelanggaran = data.bentuk;
      gambar();
      return true;
    } finally { sibuk = false; }
  }
  function gambar() {
    $('isi-master').innerHTML = daftarJenis.map((j, n) => `<div class="border rounded-2xl p-3 mb-3" data-n="${n}">
      <div class="flex gap-2 items-center"><b class="flex-1">${esc(j)}</b><button type="button" class="${tombol}" data-op="ubahJenis">Ubah</button><button type="button" class="${tombol} text-red-600" data-op="hapusJenis">Hapus</button></div>
      ${data.bentuk.filter(b => b.Jenis_Pelanggaran === j).map(b => `<div class="flex gap-2 items-center border-t mt-2 pt-2 text-sm" data-id="${b.id}"><input type="checkbox" class="pilih w-4 h-4" value="${b.id}" aria-label="Pilih bentuk"><span class="flex-1">${esc(b.Bentuk_Pelanggaran)}</span><button type="button" class="${tombol}" data-op="ubahBentuk">Ubah</button><button type="button" class="${tombol} text-red-600" data-op="hapusBentuk">Hapus</button></div>`).join('') || '<p class="text-xs text-amber-600 mt-2">Belum ada bentuk, jadi jenis ini belum muncul di form.</p>'}
      ${data.bentuk.some(b => b.Jenis_Pelanggaran === j) ? `<div class="flex justify-between items-center border-t mt-2 pt-2 text-sm"><label class="flex gap-2 items-center font-bold"><input type="checkbox" class="semua w-4 h-4"> Pilih semua</label><button type="button" class="${tombol} bg-red-600 text-white" data-op="hapusBanyak" disabled style="opacity:.5">Hapus terpilih</button></div>` : ''}
      <textarea rows="2" class="w-full border rounded-lg p-2 mt-2 text-sm" placeholder="Bentuk baru, satu baris satu bentuk"></textarea>
      <button type="button" class="${tombol} bg-blue-600 text-white" data-op="tambahBentuk">Tambah bentuk</button></div>`).join('') || '<p class="text-center text-slate-500 py-6">Belum ada data. Tambahkan jenis pelanggaran dulu.</p>';
  }
  $('isi-master').onchange = e => {
    const kartu = e.target.closest('[data-n]');
    if (!kartu || !e.target.matches('.pilih, .semua')) return;
    const kotak = [...kartu.querySelectorAll('.pilih')];
    if (e.target.matches('.semua')) kotak.forEach(k => k.checked = e.target.checked);
    const n = kotak.filter(k => k.checked).length, semua = kartu.querySelector('.semua'), hapus = kartu.querySelector('[data-op="hapusBanyak"]');
    semua.checked = n === kotak.length;
    semua.indeterminate = n > 0 && n < kotak.length;
    hapus.disabled = !n;
    hapus.style.opacity = n ? 1 : .5;
    hapus.textContent = n ? `Hapus terpilih (${n})` : 'Hapus terpilih';
  };
  $('buka-master').onclick = () => { $('master').classList.remove('hidden'); $('isi-master').textContent = 'Memuat...'; kirim({}); };
  $('tutup-master').onclick = () => $('master').classList.add('hidden');
  $('tambah-jenis').onclick = async () => { if (await kirim({ op: 'tambahJenis', jenis: $('jenis-baru').value })) $('jenis-baru').value = ''; };
  $('isi-master').onclick = async e => {
    const t = e.target.closest('[data-op]'); if (!t) return;
    const kartu = t.closest('[data-n]'), baris = t.closest('[data-id]'), op = t.dataset.op;
    const isi = { op, jenis: daftarJenis[kartu.dataset.n], id: baris?.dataset.id };
    const teks = baris ? baris.querySelector('span').textContent : isi.jenis;
    if (op === 'tambahBentuk') isi.daftar = kartu.querySelector('textarea').value.split('\n');
    if (op === 'hapusBanyak') isi.ids = [...kartu.querySelectorAll('.pilih:checked')].map(k => k.value);
    if (op.startsWith('ubah')) {
      const r = await Swal.fire({ title: 'Ubah nama', input: 'text', inputValue: teks, showCancelButton: true, confirmButtonText: 'Simpan', cancelButtonText: 'Batal' });
      if (!r.isConfirmed || !r.value.trim()) return;
      isi.baru = r.value;
    }
    if (op.startsWith('hapus')) {
      const r = await Swal.fire({ title: 'Hapus data ini?', text: (op === 'hapusBanyak' ? `${isi.ids.length} bentuk pada ${isi.jenis}` : teks + (op === 'hapusJenis' ? ' beserta semua bentuknya' : '')) + '. Catatan pelanggaran lama tidak berubah.', icon: 'warning', showCancelButton: true, confirmButtonText: 'Ya, hapus', cancelButtonText: 'Batal' });
      if (!r.isConfirmed) return;
    }
    kirim(isi);
  };
})();
