// FONT CETAK PDF (jsPDF) TERPUSAT. "helvetica" = padanan Arial bawaan jsPDF (tanpa perlu menanam font).
// Untuk HTML/cetak browser, font diatur di shared/cetak.css.
window.SUPERAPP_FONT = "helvetica";

// Identitas sekolah TERPUSAT: satu sumber = Ruang Data SOBAT BK (menu Pengaturan -> biodata_siswa.config).
// Cara pakai di HTML:
//   <span data-identitas="nama"></span>          -> teks (nama | alamat | header1 | header2 | kota)
//   <img data-identitas-src="logo">              -> logo aplikasi SOBAT BK (tetap, bukan logo sekolah)
//   <img data-identitas-src="logo_kiri|logo_kanan"> -> logo sekolah (hanya untuk kop cetak)
// Di JavaScript: SUPERAPP_IDENTITAS.nama, SUPERAPP_KOTA()
(function () {
  var CFG = window.SUPERAPP_CONFIG || {};
  // Logo APLIKASI (header, login, sidebar) = logo SOBAT BK, bukan logo sekolah.
  // Logo sekolah (kiri/kanan) hanya dipakai untuk kop cetakan.
  var APP_LOGO = "assets/logo-sobatbk.png";
  try {
    var me = document.currentScript && document.currentScript.src;
    if (me) APP_LOGO = me.replace(/shared\/identitas\.js(\?.*)?$/, "assets/logo-sobatbk.png");
  } catch (e) {}
  var KEY = "superapp_identitas_v1";
  var BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
  var I = window.SUPERAPP_IDENTITAS = { nama: "", alamat: "", header1: "", header2: "", kota: "",
                                        logo_kiri: "", logo_kanan: "", logo: "", tahun: "", semester: "", daftar_tahun: "", header3: "", alamat2: "", judul_bk: "", jabatan_kepsek: "", status_kepsek: "", jenis_kepala: "", jabatan_ttd: "Kepala Sekolah" };

  // Pilihan awal periode: <select|input data-periode="tahun|semester">. Pilihan pengguna tidak ditimpa.
  function periode() {
    var n = document.querySelectorAll("[data-periode]");
    for (var i = 0; i < n.length; i++) {
      var el = n[i], jenis = el.getAttribute("data-periode"), v = I[jenis];
      var bebas = el.dataset.awal === undefined || el.value === el.dataset.awal;
      if (jenis === "tahun" && el.tagName === "SELECT" && I.daftar_tahun && el.dataset.daftar !== I.daftar_tahun) {
        var lama = el.value;
        el.innerHTML = "";
        I.daftar_tahun.split(",").forEach(function (t) { el.add(new Option(t, t)); });
        el.value = lama;
        el.dataset.daftar = I.daftar_tahun;
      }
      if (!v || !bebas) continue;
      if (el.tagName === "SELECT") {
        var ada = false;
        Array.prototype.forEach.call(el.options, function (o) { o.defaultSelected = o.value === v; if (o.value === v) ada = true; });
        if (!ada) continue;
      }
      el.value = v;
      el.dataset.awal = v;
    }
  }

  function drive(u) { // tautan Google Drive -> tautan gambar langsung
    if (!u) return "";
    var m = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=|thumbnail\?id=)([\w-]+)/);
    return m ? "https://lh3.googleusercontent.com/d/" + m[1] : u;
  }
  function terima(d) {
    if (!d) return;
    for (var k in d) if (typeof d[k] === "string") I[k] = d[k];
    I.logo_kiri = drive(I.logo_kiri); I.logo_kanan = drive(I.logo_kanan);
    I.logo = I.logo_kanan || I.logo_kiri;
    I.jabatan_ttd = I.jabatan_kepsek || I.jenis_kepala || "Kepala Sekolah";
    terapkan();
  }
  function terapkan() {
    var i, el, v, n;
    periode();
    n = document.querySelectorAll("[data-identitas]");
    for (i = 0; i < n.length; i++) { el = n[i]; v = I[el.getAttribute("data-identitas")] || "";
      if (el.textContent !== v) el.textContent = v; }
    n = document.querySelectorAll("[data-identitas-src]");
    for (i = 0; i < n.length; i++) { el = n[i]; var jenis = el.getAttribute("data-identitas-src");
      v = jenis === "logo" ? APP_LOGO : (I[jenis] || "");
      var tujuan = v || BLANK; if (el.getAttribute("src") !== tujuan) el.setAttribute("src", tujuan);
      el.style.visibility = v ? "" : "hidden"; }
  }
  window.SUPERAPP_KOTA = function () { return I.kota || "............"; };

  try { var c = localStorage.getItem(KEY); if (c) terima(JSON.parse(c)); } catch (e) {}
  // Pasang ulang bila halaman (mis. React) membuat elemen baru.
  var tunda = null;
  function jadwalkan() { if (tunda) return; tunda = setTimeout(function () { tunda = null; terapkan(); }, 50); }
  function mulai() {
    terapkan();
    try { new MutationObserver(jadwalkan).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mulai); else mulai();

  if (CFG.API_URL) {
    fetch(CFG.API_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
                         body: JSON.stringify({ action: "identitas" }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && j.status === "success") {
          terima(j.identitas);
          try { localStorage.setItem(KEY, JSON.stringify(j.identitas)); } catch (e) {}
        }
      }).catch(function () {});
  }
})();

// FORMAT KOP BERSAMA. Baris kosong dilewati. Mengembalikan posisi y untuk garis kop.
window.SUPERAPP_KOP = function (doc, s, cx) {
  var lebar = doc.internal.pageSize.getWidth(), maks = lebar - 74, y = 15, awal = true;
  function baris(teks, ukuran, gaya, jarak) {
    teks = String(teks || "").trim(); if (!teks) return;
    if (!awal) y += jarak; awal = false;
    doc.setFont(SUPERAPP_FONT, gaya); doc.setFontSize(ukuran);
    var w = doc.getTextWidth(teks);
    if (w > maks && !window.SUPERAPP_KOP_OTOMATIS()) doc.setFontSize(Math.max(7, ukuran * maks / w));
    doc.text(teks, cx, y, { align: "center" });
  }
  [s.pemerintah, s.instansi, s.header3].forEach(function (t) { baris(String(t || "").toUpperCase(), 12, "normal", 5); });
  baris(String(s.nama || "NAMA SEKOLAH").toUpperCase(), 14, "bold", 6);
  baris(String(s.judul_bk || "BIMBINGAN DAN KONSELING").toUpperCase(), 12, "bold", 5);
  doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(10);
  var alamat = [];
  [s.alamat, s.alamat2].forEach(function (t) {
    t = String(t || "").trim(); if (t) alamat = alamat.concat(doc.splitTextToSize(t, maks));
  });
  alamat.forEach(function (t, i) { y += i ? 4 : 5; doc.setFontSize(10); doc.text(t, cx, y, { align: "center" }); });
  y += 4;
  var adaLogo = s.logo_kiri && s.logo_kanan;
  return adaLogo ? Math.max(y, 37) : y;
};

// KOP SURAT OTOMATIS: baris kop yang terlalu panjang tidak boleh menyentuh logo kiri/kanan.
//  - Baris besar (>= 11pt: header, nama sekolah): bila hanya perlu dikecilkan sedikit -> dikecilkan;
//    bila harus dikecilkan banyak -> dipecah 2 baris kecil DI TEMPAT baris aslinya (tinggi blok sama,
//    jadi posisi isi dokumen di bawahnya tidak bergeser).
//  - Baris kecil (alamat dsb.): dikecilkan hingga muat (batas bawah 5pt).
// Tidak ada kode cetak lain yang perlu diubah: semua lewat doc.text(..., {align:"center"}) di area kop.
(function () {
  var RUANG_LOGO = 41;   // mm di tiap sisi (logo 22-24mm + margin 15mm + celah)
  var BESAR = 11;        // pt: mulai ukuran ini boleh dipecah 2 baris
  var MIN_SATU = 5;      // pt: batas bawah bila satu baris
  var MIN_DUA = 6.5;     // pt: batas bawah bila dua baris
  var BATAS_Y = 55;      // mm: hanya area kop di bagian atas halaman

  window.SUPERAPP_KOP_OTOMATIS = function () {
    var J = window.jspdf && window.jspdf.jsPDF;
    return !!(J && J.API && J.API.__kopOtomatis);
  };

  function pasang() {
    var J = window.jspdf && window.jspdf.jsPDF;
    if (!J || !J.API || J.API.__kopOtomatis) return;
    J.API.__kopOtomatis = true;
    J.API.events.push(["initialized", function () {
      var doc = this, asli = doc.text;
      doc.text = function (teks, x, y, opsi) {
        try {
          if (opsi && opsi.align === "center" && !opsi.angle && typeof x === "number" && typeof y === "number") {
            var sf = doc.internal.scaleFactor, mm = sf * 25.4 / 72;     // mm per satuan dokumen
            var lebarHal = doc.internal.pageSize.getWidth();
            if (y * mm < BATAS_Y && Math.abs(x - lebarHal / 2) < lebarHal * 0.1) {
              var maks = lebarHal - 2 * RUANG_LOGO / mm;
              var daftar = [].concat(teks).map(String);
              var lebar = Math.max.apply(null, daftar.map(function (t) { return doc.getTextWidth(t); }));
              if (lebar > maks) {
                var lama = doc.getFontSize(), pt = 1 / sf;              // 1 pt dalam satuan dokumen
                var hasil = null;
                if (daftar.length === 1 && lama >= BESAR) {
                  var satu = lama * maks / lebar;
                  if (satu < lama * 0.75) {                              // terlalu kecil bila satu baris -> dua baris
                    for (var u = Math.min(lama * 0.8, 8.5); u >= MIN_DUA; u -= 0.5) {
                      doc.setFontSize(u);
                      var bar = doc.splitTextToSize(daftar[0], maks);
                      if (bar.length <= 2) { hasil = { ukuran: u, baris: bar }; break; }
                    }
                    doc.setFontSize(lama);
                  }
                }
                var op = {}; for (var k in opsi) op[k] = opsi[k];
                if (hasil && hasil.baris.length === 2) {
                  var u2 = hasil.ukuran, tengah = y - 0.33 * lama * pt;  // blok berada di ruang baris asli, celah atas & bawah seimbang
                  doc.setFontSize(u2);
                  for (var i = 0; i < 2; i++) {
                    var dasar = tengah + (i - 0.5) * u2 * pt + 0.36 * u2 * pt;
                    asli.call(doc, hasil.baris[i], x, dasar, op);
                  }
                  doc.setFontSize(lama);
                  return doc;
                }
                doc.setFontSize(Math.max(MIN_SATU, lama * maks / lebar));
                var r = asli.call(doc, teks, x, y, op);
                doc.setFontSize(lama);
                return r;
              }
            }
          }
        } catch (e) { try { doc.setFontSize(doc.getFontSize()); } catch (e2) {} }
        return asli.apply(this, arguments);
      };
    }]);
  }
  pasang();
  document.addEventListener("DOMContentLoaded", pasang);
  window.addEventListener("load", pasang);

  // KOP HTML (cetak browser): teks panjang / tautan tanpa spasi turun baris, tidak mendorong atau menimpa logo.
  var gaya = document.createElement("style");
  gaya.textContent =
    ".kop-tengah>div,.kop-surat h2{text-wrap:balance}" +
    ".kop-tengah,.kop-tengah>div,.kop>div,.kop-surat>div,.kop-surat h2,.kop p," +
    ".border-double.flex>.text-center,.border-double.flex>.text-center>*," +
    "[style*='4px double']>div[style*='flex-grow'],[style*='4px double']>div[style*='flex-grow']>div" +
    "{min-width:0;max-width:100%;overflow-wrap:anywhere;word-break:normal}" +
    ".kop>img,.kop-surat>img,.border-double.flex>[class*='w-['],[style*='4px double']>div[style*='flex:0 0']{flex-shrink:0}";
  (document.head || document.documentElement).appendChild(gaya);
})();

// LABEL CETAKAN BERSAMA (nomor identitas & jabatan pimpinan), sumbernya Ruang Data.
window.SUPERAPP_NOID = function (status, nomor) {          // "NI PPPK. 1234"
  return (status || "NIP") + ". " + (nomor || "-");
};
window.SUPERAPP_JABATAN = function (s) {                   // blok tanda tangan
  s = s || window.SUPERAPP_IDENTITAS || {};
  return s.jabatan_kepsek || s.jenis_kepala || "Kepala Sekolah";
};
window.SUPERAPP_PIMPINAN = function (s) {                  // kalimat isi dokumen
  s = s || window.SUPERAPP_IDENTITAS || {};
  return s.jenis_kepala === "Kepala Madrasah" ? "Kepala Madrasah" : "Kepala Sekolah";
};
window.SUPERAPP_KEPSEK = function (nomor) {               // baris nomor kepala
  return SUPERAPP_NOID((window.SUPERAPP_IDENTITAS || {}).status_kepsek, nomor);
};
window.SUPERAPP_STATUS_SAYA = function (nomor) {          // jenis nomor guru yang sedang login
  try {
    var raw = sessionStorage.getItem("superapp_session") || localStorage.getItem("superapp_session");
    var u = JSON.parse(raw).user;
    if (u && String(u.nip) === String(nomor)) return u.status_id || "NIP";
  } catch (e) {}
  return "NIP";
};
window.SUPERAPP_SAYA = function (nomor) {                 // baris nomor guru yang sedang login
  return SUPERAPP_NOID(SUPERAPP_STATUS_SAYA(nomor), nomor);
};
