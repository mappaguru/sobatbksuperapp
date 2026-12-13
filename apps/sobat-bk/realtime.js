// Chat realtime, pembaruan otomatis, dan Beranda Guru BK. Dimuat SETELAH script.js.
(function () {
  const api = async (b) => (await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify(b) })).json();
  const $ = (id) => document.getElementById(id);
  const tampil = (el) => !!el && el.getClientRects().length > 0;
  let siapa = '', klien = null, jeda = null, totalLama = null;

  // ---------- kirim pesan ----------
  async function kirim(id, input, segar) {
    const pesan = input.value.trim();
    if (!pesan || input.disabled) return;
    input.disabled = true;
    try {
      const r = await api({ action: 'kirim_pesan', id, pesan });
      if (r.status !== 'success') throw new Error(r.message);
      input.value = ''; input.style.height = 'auto';
      await segar(id);
    } catch (e) {
      Swal.fire({ icon: 'error', title: 'Pesan belum terkirim', text: e.message || 'Periksa internet Anda.' });
    } finally { input.disabled = false; input.focus(); }
  }
  async function satuSesi(id) {
    const r = await api({ action: 'read', sheet: 'Konsultasi', idValue: id });
    return r.status === 'success' ? r.data[0] : null;
  }
  async function segarChatGuru(id) {
    const baru = await satuSesi(id), list = window._guruDataKonsul || [];
    const i = list.findIndex((d) => d.id_konsultasi === id);
    if (!baru || i < 0 || aktifKonsulGuruId !== id) return;
    const lama = list[i]; list[i] = baru;
    if (lama.status !== baru.status) return bukaChatGuru(id);
    const d = JSON.parse(baru.data_json), box = $('guru-chat-messages');
    if (!box || JSON.parse(lama.data_json).riwayat_chat.length === d.riwayat_chat.length) return;
    const awal = box.firstElementChild;
    box.innerHTML = awal.outerHTML + renderPesanChat(d.riwayat_chat, d.alasan_tutup, window.innerWidth < 768);
    box.scrollTop = box.scrollHeight;
  }
  async function segarChatPengguna(id) {
    const baru = await satuSesi(id);
    const i = sesiKonsultasiList.findIndex((d) => d.id_konsultasi === id);
    if (!baru || i < 0 || aktifKonsultasiId !== id) return;
    const lama = sesiKonsultasiList[i]; sesiKonsultasiList[i] = baru;
    if (lama.status !== baru.status) return bukaPanelChat(id);
    const d = JSON.parse(baru.data_json);
    if (JSON.parse(lama.data_json).riwayat_chat.length !== d.riwayat_chat.length) renderIsiChat(d.riwayat_chat, d.alasan_tutup);
  }
  window.kirimPesanGuru = (id) => kirim(id, $('guru-input-pesan'), segarChatGuru);
  window.kirimPesanKonsultasi = () => aktifKonsultasiId && kirim(aktifKonsultasiId, $('chat-input-pesan'), segarChatPengguna);

  // ---------- beranda ----------
  const bunyiAktif = () => localStorage.getItem('sobatbk_bunyi') !== 'mati';
  function bunyi() {
    if (!bunyiAktif()) return;
    try {
      const a = new AudioContext(), o = a.createOscillator(), g = a.createGain();
      o.frequency.value = 880; g.gain.value = 0.08; o.connect(g); g.connect(a.destination);
      o.start(); o.stop(a.currentTime + 0.25); o.onended = () => a.close();
    } catch (e) {}
  }
  async function beranda() {
    const r = await api({ action: 'ringkasan' });
    const wrap = $('dynamic-content-wrapper');
    if (r.status !== 'success' || !loggedInUser) return;
    const total = r.kartu.reduce((n, k) => n + k.jumlah, 0);
    if (totalLama !== null && total > totalLama) bunyi();
    totalLama = total;
    document.title = (total ? `(${total}) ` : '') + 'SOBAT BK';
    if (!isAtDashboardHub) return;
    let el = $('beranda-bk');
    if (!el) { el = document.createElement('div'); el.id = 'beranda-bk'; el.className = 'w-full p-2 md:p-4 space-y-3'; wrap.prepend(el); }
    el.innerHTML = `<div class="flex justify-between items-center"><h4 class="font-extrabold text-slate-800 text-sm">Beranda Guru BK</h4>
      <button data-bunyi class="text-xs font-bold text-slate-500">${bunyiAktif() ? '🔔 Bunyi aktif' : '🔕 Bunyi mati'}</button></div>
      <div class="grid grid-cols-2 md:grid-cols-5 gap-2">${r.kartu.map((k) => `<button data-sheet="${k.sheet}" data-label="${k.label}" class="text-left rounded-2xl p-3 border ${k.jumlah ? (k.sheet === 'Laporan' ? 'bg-red-50 border-red-300' : 'bg-amber-50 border-amber-300') : 'bg-white border-slate-100'}">
        <b class="block text-2xl text-slate-800">${k.jumlah}</b><span class="text-[11px] font-bold text-slate-500">${k.label}</span></button>`).join('')}</div>
      <div class="bg-white border border-slate-100 rounded-2xl p-3"><b class="text-xs text-slate-700">Aktivitas terbaru</b>${r.aktivitas.map((a) => `<button data-sheet="${a.sheet}" class="w-full text-left text-xs py-2 border-t border-slate-100 text-slate-600"><b>${a.label}</b> · ${a.nama || '-'}</button>`).join('') || '<p class="text-xs text-slate-400 py-2">Belum ada yang perlu ditindaklanjuti.</p>'}</div>`;
    el.onclick = async (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      if ('bunyi' in b.dataset) { localStorage.setItem('sobatbk_bunyi', bunyiAktif() ? 'mati' : 'aktif'); return beranda(); }
      if (b.dataset.label === 'Pendaftar baru') await api({ action: 'tandai_dilihat' });
      loadTableData(b.dataset.sheet);
    };
    wrap.querySelectorAll('.lencana').forEach((x) => x.remove());
    const perMenu = {};
    r.kartu.forEach((k) => { if (k.label !== 'Pendaftar baru') perMenu[k.sheet] = (perMenu[k.sheet] || 0) + k.jumlah; });
    Object.entries(perMenu).forEach(([s, n]) => {
      const m = wrap.querySelector(`[onclick="loadTableData('${s}')"]`);
      if (m && n) m.insertAdjacentHTML('beforeend', `<span class="lencana bg-red-500 text-white text-[10px] font-bold rounded-full px-2 py-0.5">${n}</span>`);
    });
  }
  const hubAsli = window.renderDashboardHub;
  window.renderDashboardHub = function () { hubAsli(); beranda(); };

  // ---------- pembaruan otomatis ----------
  function segarkan(dariSinyal) {
    if (document.hidden) return;
    if (siapa[0] === 'g') {
      if (isAtDashboardHub) return beranda();
      if (currentSheet === 'Konsultasi' && aktifKonsulGuruId) segarChatGuru(aktifKonsulGuruId);
      if (!dariSinyal) return;
      beranda(); // bunyi & judul tab
      if (currentSheet === 'Konsultasi') refreshKonsultasiGuru();
      else if (['Laporan', 'Saran', 'Booking', 'Izin'].includes(currentSheet) && !Swal.isVisible()) loadTableData(currentSheet);
    } else if (siapa[0] === 'u') {
      if (aktifKonsultasiId) return segarChatPengguna(aktifKonsultasiId);
      if (!dariSinyal || Swal.isVisible()) return;
      const peta = { konsultasi: muatSesiKonsultasi, lapor: muatRiwayatLaporan, saran: muatRiwayatSaran, izin: muatRiwayatIzin, booking: muatRiwayatBooking };
      document.querySelectorAll('.layanan-sub').forEach((el) => {
        const k = Object.keys(peta).find((x) => el.id.includes(x));
        if (k && tampil(el)) peta[k]();
      });
    }
  }
  async function sambung() {
    const kini = loggedInUser ? 'g:' + loggedInUser.username : penggunaLogin ? 'u:' + penggunaLogin.id_pengguna : '';
    if (kini === siapa) return;
    siapa = kini; totalLama = null;
    if (klien) klien.removeAllChannels();
    if (!kini) return;
    const r = await api({ action: 'kanal' }).catch(() => ({}));
    if (r.status !== 'success') { setTimeout(() => { siapa = ''; }, 60000); return; }
    if (window.supabase) {
      klien = klien || window.supabase.createClient(SUPERAPP_CONFIG.SUPABASE_URL, SUPERAPP_CONFIG.SUPABASE_ANON_KEY, { auth: { persistSession: false, storageKey: 'sobatbk_rt' } });
      r.data.forEach((t) => klien.channel(t).on('broadcast', { event: 'ubah' }, () => { clearTimeout(jeda); jeda = setTimeout(() => segarkan(true), 600); }).subscribe());
    }
    if (kini[0] === 'g' && isAtDashboardHub) beranda();
  }
  setInterval(sambung, 4000);
  setInterval(() => segarkan(false), 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) segarkan(true); });
})();
