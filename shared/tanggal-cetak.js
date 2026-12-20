// Tanggal cetak manual. Kosong = otomatis (perilaku lama). Berlaku selama tab ini terbuka.
(function () {
  var KUNCI = 'superapp_tanggal_cetak';
  var nilai = '';
  // Dibuka dari Portal Layanan SOBAT BK (siswa/umum): tombol disembunyikan, tanggal selalu otomatis.
  // Dibuka lewat Super App guru (induknya index.html/guru.html) tombol tetap tampil.
  var dariPortal = false, PENANDA = 'superapp_dari_portal';
  function dipakaiPortal(path) { return /\/apps\/sobat-bk\//.test(path); }
  // Setiap pemeriksaan dibungkus sendiri: di file:/// atau lintas-situs, membaca alamat induk iframe
  // ditolak browser, dan itu tidak boleh membatalkan pemeriksaan lainnya.
  var adaInduk = window !== window.parent;
  // 1) Di dalam iframe Portal (termasuk iframe di dalam iframe), bila alamat induk boleh dibaca
  try {
    var w = window;
    while (w !== w.parent) { w = w.parent; if (dipakaiPortal(w.location.pathname)) { dariPortal = true; break; } }
  } catch (e) {}
  // 2) Penanda ?dari=portal yang dipasang Portal (jalan juga di file:/// dan tab baru)
  try { if (!dariPortal && /[?&]dari=portal(&|$)/.test(location.search)) dariPortal = true; } catch (e) {}
  // 3) Referrer dari Portal
  try { if (!dariPortal && document.referrer && dipakaiPortal(new URL(document.referrer).pathname)) dariPortal = true; } catch (e) {}
  // 4) Pindah halaman di tab yang sama: tanda diingat selama tab terbuka
  try {
    if (dariPortal) sessionStorage.setItem(PENANDA, '1');
    else if (adaInduk) sessionStorage.removeItem(PENANDA);   // dibuka lewat Super App guru
    else if (sessionStorage.getItem(PENANDA) === '1') dariPortal = true;
  } catch (e) {}
  if (!dariPortal) { try { nilai = sessionStorage.getItem(KUNCI) || ''; } catch (e) {} }
  function format(iso) {
    var p = iso.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  }
  window.tglCetakManual = function () { return nilai; };
  // cadangan = tanggal yang dipakai kalau kotak dikosongkan (bawaan: hari ini)
  window.tglCetak = function (cadangan) {
    if (nilai) return format(nilai);
    return cadangan !== undefined ? cadangan : new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  };
  // Untuk cetakan HTML yang sudah tampil: ikut berubah saat tanggal diganti
  window.isiTanggalTtd = function (el, cadangan) {
    el.dataset.ttdAwal = cadangan;
    el.innerText = window.tglCetak(cadangan);
  };
  function pasang() {
    if (dariPortal) return;
    var gaya = document.createElement('style');
    gaya.textContent = '#kotak-tgl-cetak{position:fixed;left:12px;bottom:calc(76px + env(safe-area-inset-bottom,0px));z-index:90;font:600 12px Arial,sans-serif;color:#0f172a}' +
      '#kotak-tgl-cetak summary{list-style:none;cursor:pointer;background:#fff;border:1px solid #cbd5e1;border-radius:999px;padding:8px 12px;box-shadow:0 4px 12px rgba(0,0,0,.2)}' +
      '#kotak-tgl-cetak div{position:absolute;left:0;bottom:44px;width:220px;background:#fff;border:1px solid #cbd5e1;border-radius:12px;padding:12px;box-shadow:0 8px 24px rgba(0,0,0,.25)}' +
      '#kotak-tgl-cetak input,#kotak-tgl-cetak button{width:100%;margin-top:8px;padding:6px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#0f172a}' +
      '@media (max-width:576px){#kotak-tgl-cetak:not(.manual) summary span{display:none}}' +
      '@media print{#kotak-tgl-cetak{display:none!important}}';
    document.head.appendChild(gaya);
    var kotak = document.createElement('details');
    kotak.id = 'kotak-tgl-cetak';
    kotak.innerHTML = '<summary></summary><div><label for="isian-tgl-cetak">Tanggal cetak</label><input type="date" id="isian-tgl-cetak"><button type="button">Kembali otomatis</button></div>';
    document.body.appendChild(kotak);
    var isian = kotak.querySelector('input'), judul = kotak.querySelector('summary');
    function atur(v) {
      nilai = v;
      try { sessionStorage.setItem(KUNCI, v); } catch (e) {}
      isian.value = v;
      judul.innerHTML = '📅<span> ' + (v ? format(v) : 'Tanggal: otomatis') + '</span>';
      judul.setAttribute('aria-label', 'Tanggal cetak: ' + (v ? format(v) : 'otomatis'));
      kotak.classList.toggle('manual', !!v);
      var daftar = document.querySelectorAll('[data-ttd-awal]');
      for (var i = 0; i < daftar.length; i++) daftar[i].innerText = window.tglCetak(daftar[i].dataset.ttdAwal);
    }
    isian.onchange = function () { atur(isian.value); };
    kotak.querySelector('button').onclick = function () { atur(''); kotak.open = false; };
    atur(nilai);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pasang); else pasang();
})();