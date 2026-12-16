// Menu Visi Misi & Dasar Hukum (dipakai di cetakan Program Tahunan)
(() => {
  const kotak = document.getElementById('isi-konten');
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const KOLOM = ['Visi', 'Misi_1', 'Misi_2', 'Misi_3', 'Misi_4', 'Misi_5'];
  let vm = {}, dh = [], admin = false, sibuk = false;

  window.muatKonten = async () => {
    kotak.textContent = 'Memuat...';
    try {
      const [p, v, d] = await Promise.all([fetchAPI('peran', {}), fetchAPI('read&sheet=Visi Misi BK'), fetchAPI('read&sheet=Dasar Hukum')]);
      admin = p.data.admin;
      vm = (v.data || [])[0] || {};
      dh = urutDasarHukum(d.data || []);
      gambar();
    } catch (e) { kotak.textContent = 'Gagal memuat: ' + e.message; }
  };

  function gambar() {
    const kunci = admin ? '' : 'readonly';
    kotak.innerHTML = `${admin ? '' : '<div class="alert alert-warning">Hanya admin/koordinator BK yang boleh mengubah. Anda bisa melihat saja.</div>'}
      <h5 class="fw-bold">Visi dan Misi</h5>
      ${KOLOM.map(k => `<label class="form-label mt-2">${k.replace('_', ' ')}</label><textarea class="form-control" rows="${k === 'Visi' ? 3 : 2}" data-vm="${k}" ${kunci}>${esc(vm[k])}</textarea>`).join('')}
      ${admin ? '<button type="button" class="btn btn-primary mt-2" data-op="simpanVM">Simpan Visi Misi</button>' : ''}
      <h5 class="fw-bold mt-4">Dasar Hukum</h5>
      ${dh.map((r, i) => `<div class="border rounded p-2 mb-2" data-i="${i}"><b>${i + 1}.</b> ${esc(r.Uraian)}
        ${admin ? `<div class="mt-2 d-flex gap-2"><button type="button" class="btn btn-sm btn-outline-secondary" data-op="naik" aria-label="Naikkan" ${i ? '' : 'disabled'}>↑</button><button type="button" class="btn btn-sm btn-outline-secondary" data-op="turun" aria-label="Turunkan" ${i < dh.length - 1 ? '' : 'disabled'}>↓</button><button type="button" class="btn btn-sm btn-outline-primary" data-op="ubah">Ubah</button><button type="button" class="btn btn-sm btn-outline-danger" data-op="hapus">Hapus</button></div>` : ''}</div>`).join('') || '<p>Belum ada data. Cetakan memakai teks bawaan.</p>'}
      ${admin ? '<textarea class="form-control mt-2" rows="3" id="dhBaru" placeholder="Dasar hukum baru"></textarea><button type="button" class="btn btn-primary mt-2" data-op="tambah">Tambah Dasar Hukum</button>' : ''}`;
  }

  const ubahDH = (id, data) => fetchAPI('update', { sheet: 'Dasar Hukum', id_column: 'ID_DH', id_value: id, data });

  kotak.onclick = async e => {
    const t = e.target.closest('[data-op]'); if (!t || sibuk) return;
    const op = t.dataset.op, i = Number(t.closest('[data-i]')?.dataset.i);
    sibuk = true;
    try {
      if (op === 'simpanVM') {
        const data = Object.fromEntries(KOLOM.map(k => [k, kotak.querySelector(`[data-vm="${k}"]`).value.trim()]));
        await fetchAPI(vm.ID_VM ? 'update' : 'create', { sheet: 'Visi Misi BK', id_column: 'ID_VM', id_value: vm.ID_VM, data });
        await Swal.fire('Tersimpan', 'Visi dan misi diperbarui.', 'success');
      } else if (op === 'tambah') {
        const isi = document.getElementById('dhBaru').value.trim();
        if (!isi) return;
        const akhir = Math.max(dh.length, ...dh.map(r => Number(r.Nomor) || 0));
        await fetchAPI('create', { sheet: 'Dasar Hukum', data: { Nomor: String(akhir + 1), Uraian: isi } });
      } else if (op === 'ubah') {
        const r = await Swal.fire({ title: 'Ubah dasar hukum', input: 'textarea', inputValue: dh[i].Uraian, showCancelButton: true, confirmButtonText: 'Simpan', cancelButtonText: 'Batal' });
        if (!r.isConfirmed || !r.value.trim()) return;
        await ubahDH(dh[i].ID_DH, { Uraian: r.value.trim() });
      } else if (op === 'hapus') {
        const r = await Swal.fire({ title: 'Hapus dasar hukum ini?', text: dh[i].Uraian, icon: 'warning', showCancelButton: true, confirmButtonText: 'Ya, hapus', cancelButtonText: 'Batal' });
        if (!r.isConfirmed) return;
        await fetchAPI('delete', { sheet: 'Dasar Hukum', id_column: 'ID_DH', id_value: dh[i].ID_DH });
      } else {
        const j = op === 'naik' ? i - 1 : i + 1, urut = [...dh];
        [urut[i], urut[j]] = [urut[j], urut[i]];
        for (const [n, r] of urut.entries()) await ubahDH(r.ID_DH, { Nomor: String(n + 1) });
      }
      await muatKonten();
    } catch (err) { Swal.fire('Gagal', err.message, 'error'); }
    finally { sibuk = false; }
  };
})();
