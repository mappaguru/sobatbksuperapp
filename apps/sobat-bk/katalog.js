// Sakelar aplikasi SUPERAPP untuk menu Portal publik (disimpan di tabel Portal yang sudah ada).
(function () {
  const APPS = [ // slug, nama kartu, deskripsi, ikon awal
    ['biodata','Isi Data Diri Siswa','Lengkapi data diri siswa','📝'],
    ['aum','Angket Masalah (AUM)','Ungkapkan masalah yang dialami','🧭'],
    ['persona','Tes Persona','Kenali diri dan minatmu','🧠'],
    ['aksara','AKSARA','Layanan AKSARA untuk siswa','📚'],
    ['evaluasi','Evaluasi BK','Penilaian layanan BK','⭐'],
    ['sipedas','SIPEDAS','Layanan SIPEDAS','🛡️'],
    ['siap-bk','SIAP BK','Layanan SIAP BK','📋'],
    ['pintar-bk','PINTAR BK','Layanan PINTAR BK','💡'],
    ['sosiometri','Sosiometri','Isi angket pertemanan kelas dengan token dari Guru BK','🤝']
  ];
  const IKON = ['📝','🧭','🧠','📚','⭐','🛡️','📋','💡','🎯','💬','❤️','🎓','🤝'];
  const svg = e => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><text x="32" y="50" font-size="50" text-anchor="middle">' + e + '</text></svg>');
  const kirim = async b => (await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify(b) })).json();
  const opsi = (v, label, pilih) => `<option value="${v}" ${v === pilih ? 'selected' : ''}>${label}</option>`;

  function panel() {
    const el = document.createElement('div');
    el.id = 'katalog-app';
    el.className = 'w-full mb-5 bg-white border border-slate-200 rounded-2xl p-4';
    el.innerHTML = '<h4 class="font-extrabold text-slate-800 text-sm mb-1">Aplikasi SUPERAPP untuk publik</h4>' +
      '<p class="text-xs text-slate-500 mb-3">Atur aktif, cara buka, dan ikon, lalu tekan Simpan.</p>' +
      [...APPS].sort((a, b) => a[1].localeCompare(b[1], 'id')).map(([slug, nama, desk, awal]) => {
        const row = tableData.find(r => r.id_portal === 'APP-' + slug);
        const ikon = row ? row.url_ikon : svg(awal);
        const dikenal = IKON.some(e => svg(e) === ikon);
        const mode = row ? row.mode_buka : 'tab';
        return `<div class="flex flex-wrap items-center gap-2 py-2 border-t border-slate-100" data-slug="${slug}">
          <b class="flex-1 min-w-[9rem] text-xs text-slate-700">${nama}</b>
          <label class="text-xs font-bold flex items-center gap-1"><input type="checkbox" class="k-aktif" ${row && row.status === 'Aktif' ? 'checked' : ''}> Aktif</label>
          <select class="k-mode text-xs border border-slate-200 rounded-lg p-1">${opsi('tab', 'Tab baru', mode)}${opsi('iframe', 'Iframe', mode)}</select>
          <select class="k-ikon text-base border border-slate-200 rounded-lg p-1" aria-label="Ikon">${dikenal ? '' : '<option value="" selected>Tetap</option>'}${IKON.map(e => opsi(svg(e), e, ikon)).join('')}</select>
          <button class="k-simpan text-xs font-bold bg-blue-900 text-white rounded-lg px-3 py-1.5">Simpan</button>
        </div>`;
      }).join('');

    el.addEventListener('click', async ev => {
      const btn = ev.target.closest('.k-simpan');
      if (!btn) return;
      const baris = btn.closest('[data-slug]');
      const [slug, nama, desk] = APPS.find(a => a[0] === baris.dataset.slug);
      const id = 'APP-' + slug;
      const lama = tableData.find(r => r.id_portal === id);
      const data = { id_portal: id, nama_layanan: nama, deskripsi: desk, url_layanan: '../' + slug + '/index.html',
        url_ikon: baris.querySelector('.k-ikon').value || lama.url_ikon,
        mode_buka: baris.querySelector('.k-mode').value,
        status: baris.querySelector('.k-aktif').checked ? 'Aktif' : 'Nonaktif' };
      btn.disabled = true; btn.textContent = 'Menyimpan…';
      try {
        const r = await kirim(lama ? { action: 'update', sheet: 'Portal', idField: 'id_portal', idValue: id, data }
                                   : { action: 'create', sheet: 'Portal', data });
        if (r.status !== 'success') throw new Error(r.message);
        await Swal.fire({ icon: 'success', title: 'Tersimpan', timer: 1200, showConfirmButton: false });
        loadTableData('Portal');
      } catch (e) {
        Swal.fire({ icon: 'error', title: 'Gagal menyimpan', text: e.message || 'Periksa internet Anda.' });
        btn.disabled = false; btn.textContent = 'Simpan';
      }
    });
    return el;
  }

  const wadah = document.getElementById('dynamic-content-wrapper');
  if (wadah) new MutationObserver(() => {
    if (currentSheet !== 'Portal' || isAtDashboardHub) return;
    if (wadah.querySelector('#katalog-app, .animate-spin')) return;
    wadah.prepend(panel());
  }).observe(wadah, { childList: true });
})();
