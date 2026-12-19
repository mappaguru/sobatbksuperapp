/* Super App SOBAT BK — shell: login terpusat, launcher, dan pembungkus aplikasi (iframe). */
(function () {
  "use strict";
  var CFG = window.SUPERAPP_CONFIG, KEY = CFG.SESSION_KEY;
  var SESSION_MS = 11.5 * 60 * 60 * 1000;                 // token server berlaku 12 jam
  // Sesi milik aplikasi anak yang tersimpan di localStorage -> dibersihkan saat ganti/akhiri sesi,
  // supaya akun guru sebelumnya tidak "tersisa" di perangkat bersama.
  var CHILD_SESSION_KEYS = ["bk_user", "personaedu_session", "sipedas_sesi"];

  var APPS = [
    { slug: "biodata",   group: "Data Induk",              name: "Ruang Data Sekolah", sub: "SOBAT BK",
      desc: "Satu ruang terpadu untuk data siswa, layanan, dan administrasi Bimbingan & Konseling.", c: ["#2563eb", "#1e3a8a"] },
    { slug: "agenda",    group: "Layanan BK",              name: "Agenda Guru BK", sub: "Jadwal & Pengingat",
      desc: "Buku agenda digital: jadwal layanan, catatan kecil, dan booking siswa.", c: ["#f97316", "#c2410c"] },
    { slug: "siap-bk",   group: "Layanan BK",              name: "SIAP BK",        sub: "Administrasi & Pelayanan BK",
      desc: "Sistem Informasi Administrasi & Pelayanan BK untuk pencatatan layanan sehari-hari.", c: ["#0ea5e9", "#0369a1"] },
    { slug: "pintar-bk", group: "Layanan BK",              name: "PINTAR BK",      sub: "Perencanaan Layanan",
      desc: "Rancang RPLBK, modul, dan LKPD secara cepat dengan bantuan AI.", c: ["#8b5cf6", "#5b21b6"] },
    { slug: "aum",       group: "Asesmen",                 name: "AUM Online",     sub: "Alat Ungkap Masalah",
      desc: "Pengungkapan masalah siswa secara daring, lengkap dengan skoring dan program layanan.", c: ["#f59e0b", "#b45309"] },
    { slug: "persona",   group: "Asesmen",                 name: "Persona Edu",    sub: "Asesmen Non Kognitif",
      desc: "Platform asesmen non kognitif & akademik terpadu untuk sekolah.", c: ["#ec4899", "#9d174d"] },
    { slug: "sosiometri", group: "Asesmen",               name: "Sosiometri",     sub: "Peta Relasi Sosial Siswa",
      desc: "Angket sosiometri berbasis token kelas, dengan sosiogram, analisis, dan laporan PDF.", c: ["#6366f1", "#3730a3"] },
    { slug: "evaluasi",  group: "Evaluasi & Administrasi", name: "Ruang Evaluasi", sub: "Evaluasi Kinerja BK",
      desc: "Mengukur proses, memastikan hasil, dan mengoptimalkan layanan BK.", c: ["#10b981", "#047857"] },
    { slug: "sipedas",   group: "Evaluasi & Administrasi", name: "SIPEDAS",        sub: "Kehadiran Siswa",
      desc: "Sistem pencatatan kehadiran siswa.", c: ["#14b8a6", "#0f766e"] },
    { slug: "aksara",    group: "Evaluasi & Administrasi", name: "AKSARA",         sub: "Persuratan",
      desc: "Administrasi surat: surat masuk, surat keluar, dan surat otomatis.", c: ["#ef4444", "#991b1b"] },
    { slug: "sobat-bk",  group: "Portal Publik",           name: "Portal Layanan", sub: "SOBAT BK Online",
      desc: "Beranda layanan BK untuk siswa & orang tua (booking, konsultasi, laporan). Memiliki login sendiri.", c: ["#64748b", "#334155"], standalone: true }
  ];

  // Ikon menu (SVG garis, grid 24px)
  var ICONS = {
    "":          '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
    "biodata":   '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    "agenda":    '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    "siap-bk":   '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M8.5 13l2.5 2.5 4.5-5"/>',
    "pintar-bk": '<path d="M9 18h6M10 22h4"/><path d="M8.5 14.5A6.5 6.5 0 1 1 15.5 14.5c-.8.7-1 1.5-1 3.5h-5c0-2-.2-2.8-1-3.5z"/>',
    "aum":       '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5M9 9a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6 1.1M11 14.5v.1"/>',
    "persona":   '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    "sosiometri": '<circle cx="6" cy="7" r="2.5"/><circle cx="18" cy="7" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="M8.5 7h7M7.3 9.2l3.5 6.6M16.7 9.2l-3.5 6.6"/>',
    "evaluasi":  '<path d="M4 3v18h17"/><path d="M8 17v-5M13 17V7M18 17v-8"/>',
    "sipedas":   '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18M8.5 15.5l2.5 2 4.5-4.5"/>',
    "aksara":    '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 7 9-7"/>',
    "sobat-bk":  '<path d="M21 12a8 8 0 0 1-11.5 7.2L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/><path d="M9 11h6M9 14h4"/>'
  };
  function icon(slug) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[slug] + '</svg>';
  }

  var $ = function (id) { return document.getElementById(id); };
  var session = null, currentSlug = null, frames = {};

  /* ---------------------------------------------------------------- sesi */
  function loadSession() {
    var raw = null;
    try { raw = sessionStorage.getItem(KEY) || localStorage.getItem(KEY); } catch (e) {}
    if (!raw) return null;
    try {
      var s = JSON.parse(raw);
      if (!s || !s.token || !s.user || !s.user.username) return null;
      if (s.exp && Date.now() > s.exp) return null;
      return s;
    } catch (e) { return null; }
  }
  function clearSession() { try { sessionStorage.removeItem(KEY); } catch (e) {} try { localStorage.removeItem(KEY); } catch (e) {} }
  function clearChildSessions() { CHILD_SESSION_KEYS.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} }); }
  function saveSession(s, remember) {
    clearSession();
    try { (remember ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(s)); } catch (e) {}
  }

  /* ---------------------------------------------------------------- API */
  function api(body) {
    var ctrl = new AbortController(), t = setTimeout(function () { ctrl.abort(); }, 25000);
    return fetch(CFG.API_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctrl.signal })
      .then(function (r) { return r.json(); })
      .finally(function () { clearTimeout(t); });
  }

  /* ---------------------------------------------------------------- tampilan */
  function show(view) {
    $("splash").hidden = true;
    $("login-view").hidden = view !== "login";
    $("app-view").hidden = view !== "app";
  }
  function setMsg(el, text, ok) { el.hidden = !text; el.textContent = text || ""; el.classList.toggle("ok", !!ok); }

  var kode = "";
  function kodeBaru() {
    var huruf = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", acak = crypto.getRandomValues(new Uint32Array(5));
    kode = Array.prototype.map.call(acak, function (n) { return huruf[n % huruf.length]; }).join("");
    $("kode-acak").textContent = kode; $("lg-kode").value = "";
  }

  // Popup sederhana: judul, pesan, dan tombol
  function popup(ikon, judul, pesan, teksYa, aksi, teksBatal) {
    var m = document.createElement("div");
    m.className = "modal"; m.setAttribute("role", "dialog"); m.setAttribute("aria-modal", "true");
    m.innerHTML = '<div class="modal-card" style="text-align:center"><div style="font-size:48px"></div><h2></h2><p></p><div class="modal-actions" style="justify-content:center"></div></div>';
    m.querySelector(".modal-card > div").textContent = ikon;
    m.querySelector("h2").textContent = judul;
    m.querySelector("p").textContent = pesan;
    function tombol(teks, kelas, fn) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "btn " + kelas; b.textContent = teks;
      b.addEventListener("click", function () { m.remove(); if (fn) fn(); });
      m.querySelector(".modal-actions").appendChild(b);
      return b;
    }
    if (teksBatal) tombol(teksBatal, "ghost");
    var ya = tombol(teksYa, "primary", aksi);
    document.body.appendChild(m); ya.focus();
  }

  function showLogin(notice) {
    kodeBaru();
    show("login");
    setMsg($("login-msg"), notice || "");
    $("lg-pass").value = "";
    setTimeout(function () { $("lg-user").focus(); }, 50);
  }

  function roleLabel(r) { r = String(r || "").toUpperCase(); return r === "ADMIN" ? "Guru BK" : r === "GURU" ? "Guru BK" : (r || "Pengguna"); }
  function initials(n) { var p = String(n || "?").replace(/[,.].*$/, "").trim().split(/\s+/); return ((p[0] || "?")[0] + (p[1] ? p[1][0] : "")).toUpperCase(); }
  function greet() { return waktu().salam; }

  function groups() {
    var order = [], map = {};
    APPS.forEach(function (a) { if (!map[a.group]) { map[a.group] = []; order.push(a.group); } map[a.group].push(a); });
    return order.map(function (g) { return { name: g, apps: map[g] }; });
  }
  function tileStyle(a) { return "background:linear-gradient(135deg," + a.c[0] + "," + a.c[1] + ")"; }

  function buildNav() {
    var nav = $("nav"); nav.textContent = "";
    function item(slug, title, sub, style) {
      var b = document.createElement("button");
      b.className = "nav-item"; b.type = "button"; b.dataset.slug = slug;
      var i = document.createElement("span"); i.className = "ico"; i.innerHTML = icon(slug); if (style) i.setAttribute("style", style);
      var t = document.createElement("span"); t.textContent = title;
      if (sub) { var s = document.createElement("small"); s.textContent = sub; t.appendChild(s); }
      b.appendChild(i); b.appendChild(t);
      b.addEventListener("click", function () { go(slug); closeMenu(); });
      nav.appendChild(b);
    }
    item("", "Beranda", "", "background:linear-gradient(135deg,#e9b949,#b7791f)");
    groups().forEach(function (g) {
      var h = document.createElement("div"); h.className = "nav-group"; h.textContent = g.name; nav.appendChild(h);
      g.apps.forEach(function (a) { item(a.slug, a.name, a.sub, tileStyle(a)); });
    });
  }

  var IKON_WAKTU = {
    pagi:  '<path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 9V3M9 6l3-3 3 3M4.5 12l2 1.5M19.5 12l-2 1.5M6 21h12"/>',
    siang: '<circle cx="12" cy="12" r="4.5"/><g class="sinar"><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/></g>',
    sore:  '<path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 3v6M9 6l3 3 3-3M4.5 12l2 1.5M19.5 12l-2 1.5M6 21h12"/>',
    malam: '<path d="M20 14.5A8.5 8.5 0 1 1 10 3.5a7 7 0 0 0 10 11z"/><path d="M17 4v3M15.5 5.5h3M21 9v1"/>'
  };
  function waktu() {
    var d = new Date(), h = d.getHours();
    var k = h >= 4 && h < 11 ? "pagi" : h >= 11 && h < 15 ? "siang" : h >= 15 && h < 18 ? "sore" : "malam";
    return { kelas: k, salam: "Selamat " + k,
             jam: d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZoneName: "short" }),
             tanggal: d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) };
  }
  function segarkanSapaan() {
    var hero = document.querySelector(".hero");
    if (!hero || !session) return;
    var w = waktu();
    if (hero.dataset.waktu !== w.kelas) {
      hero.dataset.waktu = w.kelas; hero.className = "hero " + w.kelas;
      hero.querySelector(".langit").innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">' + IKON_WAKTU[w.kelas] + '</svg>';
    }
    hero.querySelector(".tgl").textContent = w.tanggal;
    hero.querySelector(".jam").textContent = w.jam;
    hero.querySelector("h2").textContent = w.salam + ", " + (session.user.nama || session.user.username);
  }
  setInterval(segarkanSapaan, 15000);

  function el(tag, cls, text) { var x = document.createElement(tag); if (cls) x.className = cls; if (text) x.textContent = text; return x; }

  // Hanya angka rekap; disimpan 10 menit agar server tidak sering dipanggil
  function muatStatistik() {
    function tampil(d) {
      $("st-total").textContent = d.total; $("st-kelas").textContent = d.kelas;
      $("st-l").textContent = d.laki; $("st-p").textContent = d.perempuan;
      var jumlah = d.laki + d.perempuan, pl = jumlah ? Math.round(d.laki * 100 / jumlah) : 0;
      $("st-pl").textContent = jumlah ? pl + "%" : ""; $("st-pp").textContent = jumlah ? (100 - pl) + "%" : "";
      $("st-bar-l").style.flexGrow = d.laki; $("st-bar-p").style.flexGrow = d.perempuan;
      $("st-catatan").textContent = d.kosong ? d.kosong + " siswa belum mengisi jenis kelamin di Ruang Data." : "";
    }
    var c = null;
    try { c = JSON.parse(sessionStorage.getItem("superapp_statistik")); } catch (e) {}
    if (c && c.token === session.token && Date.now() - c.waktu < 600000) return tampil(c.data);
    var token = session.token;
    function gagal() {
      ["st-total", "st-kelas", "st-l", "st-p"].forEach(function (id) { $(id).textContent = "–"; });
      $("st-catatan").textContent = "Angka siswa belum bisa dimuat. Pastikan function superapp-api sudah diperbarui.";
    }
    api({ action: "statistik", username: session.user.username, token: token }).then(function (r) {
      if (!session || session.token !== token) return;
      if (r.status !== "success") return gagal();
      tampil(r.statistik);
      try { sessionStorage.setItem("superapp_statistik", JSON.stringify({ token: token, waktu: Date.now(), data: r.statistik })); } catch (e) {}
    }).catch(gagal);
  }

  /* ringkasan: satu panggilan, disimpan 5 menit */
  var CACHE_RINGKASAN = "superapp_ringkasan_v2";
  var STAT = [["booking", "Booking menunggu", "sobat-bk"], ["konsultasi", "Konsultasi aktif", "sobat-bk"],
              ["izin", "Izin masuk", "sobat-bk"], ["laporan", "Laporan baru", "sobat-bk"], ["absen", "Tidak hadir hari ini", "sipedas"]];
  function angka(v) { return v === null || v === undefined ? "—" : Number(v).toLocaleString("id-ID"); }
  function baris(ul, kiri, bawah, kanan) {
    var li = el("li"), t = el("div");
    t.appendChild(el("span", "", kiri)); if (bawah) t.appendChild(el("small", "", bawah));
    li.appendChild(t); if (kanan) li.appendChild(el("b", "", kanan)); ul.appendChild(li);
  }
  function isiRingkasan(d) {
    STAT.forEach(function (s) {
      var a = document.querySelector('.stat[data-k="' + s[0] + '"]'); if (!a) return;
      a.querySelector("b").textContent = angka(d && d[s[0]]);
      if (s[0] === "absen") a.querySelector("small").textContent = !d ? "" : d.kelasTerisi ? d.kelasTerisi + " kelas terisi" : "Belum diisi";
    });
    ["layanan", "pelanggaran", "prestasi"].forEach(function (k) {
      var box = document.querySelector('.kotak[data-k="' + k + '"]'); if (!box) return;
      var ul = box.querySelector("ul"), total = box.querySelector("h3 b"), v = d && d[k];
      ul.textContent = "";
      if (!v) { total.textContent = "—"; return baris(ul, "Belum bisa dimuat"); }
      if (k === "layanan") {
        total.textContent = angka(v.reduce(function (n, x) { return n + x.n; }, 0));
        v.forEach(function (x) { baris(ul, x.nama, "", angka(x.n)); });
        if (!v.length) baris(ul, "Belum ada layanan bulan ini");
        return;
      }
      total.textContent = angka(v.jumlah);
      v.daftar.forEach(function (x) {
        baris(ul, x.nama + (x.kelas ? " (" + x.kelas + ")" : ""), [x.ket, x.tanggal.split("-").reverse().join("-")].filter(Boolean).join(", "));
      });
      if (!v.daftar.length) baris(ul, "Belum ada catatan");
    });
  }
  function muatRingkasan() {
    if (!session) return;
    var u = session.user.username, c = null;
    try { c = JSON.parse(sessionStorage.getItem(CACHE_RINGKASAN)); } catch (e) {}
    if (c && c.u === u && Date.now() - c.t < 300000) return isiRingkasan(c.d);
    api({ action: "ringkasan", username: u, token: session.token })
      .then(function (r) {
        if (!session || session.user.username !== u) return;
        if (r.status !== "success") return isiRingkasan(null);
        try { sessionStorage.setItem(CACHE_RINGKASAN, JSON.stringify({ u: u, t: Date.now(), d: r.ringkasan })); } catch (e) {}
        isiRingkasan(r.ringkasan);
      })
      .catch(function () { isiRingkasan(null); });
  }

  function buildHome() {
    var home = $("home"); home.textContent = "";
    var hero = el("div", "hero"), teks = el("div", "hero-teks"), info = el("p", "sekolah");
    ["nama", "tahun", "semester"].forEach(function (k) {
      var s = el("span", "", (window.SUPERAPP_IDENTITAS || {})[k] || ""); s.setAttribute("data-identitas", k); info.appendChild(s);
    });
    [el("p", "tgl"), el("h2"), info].forEach(function (x) { teks.appendChild(x); });
    var sisi = el("div", "hero-sisi"), langit = el("div", "langit"); langit.setAttribute("aria-hidden", "true");
    sisi.appendChild(langit); sisi.appendChild(el("div", "jam"));
    hero.appendChild(teks); hero.appendChild(sisi); home.appendChild(hero);
    segarkanSapaan();
    home.appendChild(kotakCari());

    var stats = el("div", "stats");
    STAT.forEach(function (s) {
      var a = el("a", "stat"); a.href = "#/" + s[2]; a.dataset.k = s[0];
      [el("b", "", "—"), el("span", "", s[1]), el("small")].forEach(function (x) { a.appendChild(x); });
      stats.appendChild(a);
    });
    home.appendChild(stats);

    var kotak = el("div", "kotak-baris");
    [["layanan", "Layanan saya bulan ini", "siap-bk"], ["pelanggaran", "Pelanggaran bulan ini", "siap-bk"],
     ["prestasi", "Prestasi bulan ini", "siap-bk"]].forEach(function (k) {
      var box = el("section", "kotak"); box.dataset.k = k[0];
      var h = el("h3"), link = el("a", "", k[1]); link.href = "#/" + k[2];
      h.appendChild(link); h.appendChild(el("b", "", "…")); box.appendChild(h); box.appendChild(el("ul")); kotak.appendChild(box);
    });
    home.appendChild(kotak);

    var bawah = el("div", "bawah"), grid = el("div", "grid menu");
    APPS.forEach(function (a) {
      var c = el("a", "card"); c.href = "#/" + a.slug; c.title = a.desc;
      var tile = el("div", "tile"); tile.setAttribute("style", tileStyle(a)); tile.innerHTML = icon(a.slug);
      var t = el("div", "card-teks"); t.appendChild(el("h3", "", a.name)); t.appendChild(el("p", "sub", a.sub));
      c.appendChild(tile); c.appendChild(t); grid.appendChild(c);
    });
    bawah.appendChild(grid);
    var SEMANGAT = [
      "Satu percakapan yang tulus bisa mengubah hari seorang siswa.",
      "Mendengar dengan sabar adalah bantuan yang besar.",
      "Tidak semua hasil terlihat hari ini. Teruslah menanam.",
      "Setiap siswa punya waktunya sendiri untuk bertumbuh.",
      "Jaga dirimu juga, agar bisa terus menjaga mereka.",
      "Langkah kecil yang konsisten lebih kuat daripada niat besar yang ditunda.",
      "Kehadiranmu membuat sekolah terasa lebih aman."
    ];
    var papan = el("div", "papan");
    papan.innerHTML =
      '<section class="rekap" aria-label="Rekap siswa">' +
        '<div class="atas"><div><span>Siswa terdaftar</span><b id="st-total">…</b></div>' +
        '<div class="kanan"><span>Jumlah kelas</span><b id="st-kelas">…</b></div></div>' +
        '<div class="bilah" aria-hidden="true"><i id="st-bar-l"></i><i id="st-bar-p"></i></div>' +
        '<ul><li class="l"><span>Laki-laki</span><b id="st-l">…</b><small id="st-pl"></small></li>' +
        '<li class="p"><span>Perempuan</span><b id="st-p">…</b><small id="st-pp"></small></li></ul>' +
      '</section>' +
      '<p class="catatan" id="st-catatan"></p>' +
      '<figure class="semangat"><blockquote></blockquote><figcaption>Penyemangat hari ini</figcaption></figure>';
    papan.querySelector("blockquote").textContent = SEMANGAT[Math.floor(Date.now() / 86400000) % SEMANGAT.length];
    bawah.appendChild(papan); home.appendChild(bawah);
    muatStatistik();
  }

  function showApp() {
    show("app");
    $("user-name").textContent = session.user.nama || session.user.username;
    $("user-role").textContent = roleLabel(session.user.role);
    $("user-ava").textContent = initials(session.user.nama || session.user.username);
    buildNav(); buildHome(); route();
  }

  /* ---------------------------------------------------------------- routing */
  function go(slug) { var h = slug ? "#/" + slug : "#/"; if (location.hash === h) route(); else location.hash = h; }
  function route() {
    if (!session) return;
    var m = /^#\/([a-z0-9-]+)/.exec(location.hash || "");
    var slug = m ? m[1] : "";
    var app = APPS.filter(function (a) { return a.slug === slug; })[0];
    if (slug === "guru-bk") { $("profil").hidden = true; return openGuru(); }
    if (slug === "profil") { $("guru").hidden = true; return openProfil(/^#\/profil\/([\w-]+)/.exec(location.hash || "")); }
    $("guru").hidden = true; $("profil").hidden = true;
    if (app) openApp(app); else goHome();
  }
  function setActive(slug) {
    Array.prototype.forEach.call(document.querySelectorAll(".nav-item[data-slug]"), function (b) { b.classList.toggle("active", b.dataset.slug === slug); });
  }
  function goHome() {
    currentSlug = null; setActive("");
    $("home").hidden = false; $("frames").hidden = true;
    $("crumb-title").textContent = "Beranda"; document.title = "SOBAT BK — Super App";
    $("btn-reload").hidden = true; $("btn-newtab").hidden = true;
    Object.keys(frames).forEach(function (k) { frames[k].classList.remove("on"); });
    muatRingkasan();
  }
  function openApp(app) {
    currentSlug = app.slug; setActive(app.slug);
    $("home").hidden = true; $("frames").hidden = false;
    $("crumb-title").textContent = app.name + " · " + app.sub; document.title = app.name + " — SOBAT BK";
    $("btn-reload").hidden = false;
    var nt = $("btn-newtab"); nt.hidden = false; nt.href = "apps/" + app.slug + "/index.html";

    Object.keys(frames).forEach(function (k) { frames[k].classList.toggle("on", k === app.slug); });
    var f = frames[app.slug];
    if (!f) {
      var loader = $("frame-loader"); loader.hidden = false;
      f = document.createElement("iframe");
      f.title = app.name;
      f.setAttribute("allow", "clipboard-read; clipboard-write; fullscreen; camera; microphone; geolocation");
      f.src = "apps/" + app.slug + "/index.html";
      var done = function () { if (currentSlug === app.slug) loader.hidden = true; };
      f.addEventListener("load", done);
      setTimeout(done, 20000);
      $("frames").appendChild(f); frames[app.slug] = f;
      f.classList.add("on");
    } else { $("frame-loader").hidden = true; }
  }

  /* ---------------------------------------------------------------- aksi */
  function logout(notice) {
    var tok = session && session.token;
    if (tok) { api({ action: "logout", token: tok }).catch(function () {}); }
    session = null; guru = null; $("guru-isi").textContent = ""; $("guru").hidden = true; $("profil-isi").textContent = ""; $("profil").hidden = true; profilCache = {}; profilData = null; clearSession(); clearChildSessions();
    try { sessionStorage.removeItem(CACHE_RINGKASAN); sessionStorage.removeItem("superapp_statistik"); } catch (e) {}
    try { Object.keys(localStorage).filter(function (k) { return k.indexOf("pbk_") === 0; }).forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {} // cache RPLBK
    Object.keys(frames).forEach(function (k) { frames[k].remove(); }); frames = {};
    currentSlug = null; if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    showLogin(notice);
  }
  function closeMenu() { $("sidebar").classList.remove("open"); $("scrim").hidden = true; }

  $("login-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var u = $("lg-user").value.trim(), p = $("lg-pass").value;
    if (!u || !p) return setMsg($("login-msg"), "Username dan password wajib diisi.");
    if ($("lg-kode").value.trim().toUpperCase() !== kode) { kodeBaru(); return setMsg($("login-msg"), "Kode keamanan salah. Ketik kode yang baru."); }
    var btn = $("lg-submit"); btn.disabled = true; btn.textContent = "Memeriksa…"; setMsg($("login-msg"), "");
    api({ action: "login", username: u, password: p })
      .then(function (r) {
        if (r.status !== "success") { kodeBaru(); return setMsg($("login-msg"), r.message || "Login gagal."); }
        clearChildSessions();                                   // buang sisa sesi akun lain
        session = { user: r.user, token: r.token, exp: Date.now() + SESSION_MS };
        saveSession(session, $("lg-remember").checked);
        $("lg-pass").value = "";
        history.replaceState(null, "", location.pathname + location.search);
        showApp();
        popup("👋", greet() + "!", "Selamat datang, " + (session.user.nama || session.user.username) + ". Selamat bertugas mendampingi siswa.", "Mulai bekerja");
      })
      .catch(function () { setMsg($("login-msg"), "Tidak dapat terhubung ke server. Periksa internet Anda."); })
      .finally(function () { btn.disabled = false; btn.textContent = "Masuk"; });
  });

  $("pw-toggle").addEventListener("click", function () {
    var i = $("lg-pass"), show = i.type === "password";
    i.type = show ? "text" : "password"; this.textContent = show ? "Sembunyi" : "Lihat";
    this.setAttribute("aria-label", show ? "Sembunyikan password" : "Tampilkan password");
  });
  $("btn-logout").addEventListener("click", function () { closeMenu(); popup("⚠️", "Yakin ingin keluar?", "Data yang belum disimpan di aplikasi akan hilang.", "Ya, keluar", function () { logout(); }, "Batal"); });
  $("btn-menu").addEventListener("click", function () {
    if (window.matchMedia("(max-width:860px)").matches) { $("sidebar").classList.add("open"); $("scrim").hidden = false; return; }
    var sembunyi = $("app-view").classList.toggle("tanpa-menu");
    try { localStorage.setItem("superapp_tanpa_menu", sembunyi ? "1" : ""); } catch (e) {}
  });
  try { if (localStorage.getItem("superapp_tanpa_menu")) $("app-view").classList.add("tanpa-menu"); } catch (e) {}
  $("scrim").addEventListener("click", closeMenu);
  $("kode-ganti").addEventListener("click", kodeBaru);
  $("btn-reload").addEventListener("click", function () {
    if (currentSlug === "guru-bk") return muatGuru(true);
    if (currentSlug === "profil") return muatProfil(nisnAktif, true);
    var f = frames[currentSlug]; if (!f) return;
    $("frame-loader").hidden = false;
    try { f.contentWindow.location.reload(); } catch (e) { f.src = f.src; }
  });
  window.addEventListener("hashchange", route);


  /* ---------------------------------------------------------------- PROFIL 360 */
  // Layanan SIAP BK hanya milik guru yang login (disaring di SERVER, siap-bk-api -> profil360).
  function apiBK(body) {
    var ctrl = new AbortController(), t = setTimeout(function () { ctrl.abort(); }, 30000);
    body.token = session && session.token;
    return fetch(CFG.fn("siap-bk-api"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctrl.signal })
      .then(function (r) { return r.json(); })
      .then(function (r) { if (r && r.code === "SESI_HABIS") { logout("Sesi Anda telah berakhir. Silakan masuk kembali."); throw new Error("sesi"); } return r; })
      .finally(function () { clearTimeout(t); });
  }
  function kotakCari() {
    var k = el("section", "cari360");
    k.innerHTML = '<div class="c-judul"><b>Profil Siswa 360°</b><small>Cari siswa untuk melihat rekam jejak layanan Anda</small></div>' +
      '<div class="c-isian"><input type="search" id="cari360-q" placeholder="Ketik nama atau NISN siswa…" autocomplete="off" aria-label="Cari siswa"></div>' +
      '<ul class="c-hasil" id="cari360-hasil" hidden></ul>';
    var q = k.querySelector("input"), ul = k.querySelector("ul"), tunda = null, nomor = 0;
    function tampil(daftar, pesan) {
      ul.hidden = false; ul.textContent = "";
      if (pesan) { var li = el("li", "kosong", pesan); ul.appendChild(li); return; }
      daftar.forEach(function (x) {
        var li = el("li"), a = el("a"); a.href = "#/profil/" + encodeURIComponent(x.nisn);
        a.innerHTML = "<b></b><small></small>"; a.querySelector("b").textContent = x.nama_lengkap || "-";
        a.querySelector("small").textContent = [x.kelas, "NISN " + x.nisn, x.status_sekolah && x.status_sekolah !== "Aktif" ? x.status_sekolah : ""].filter(Boolean).join(" · ");
        li.appendChild(a); ul.appendChild(li);
      });
    }
    q.addEventListener("input", function () {
      clearTimeout(tunda); var v = q.value.trim();
      if (v.length < 2) { ul.hidden = true; return; }
      tunda = setTimeout(function () {
        var n = ++nomor;
        apiBK({ action: "cariSiswa", q: v }).then(function (r) {
          if (n !== nomor) return;
          if (r.status !== "success") return tampil([], r.message || "Pencarian gagal.");
          tampil(r.data, r.data.length ? "" : "Siswa tidak ditemukan.");
        }).catch(function (e) { if (n === nomor && e.message !== "sesi") tampil([], "Tidak dapat terhubung ke server."); });
      }, 300);
    });
    return k;
  }
  function tglId(t) { var d = new Date(t); return t && !isNaN(d) ? d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "-"; }
  var profilData = null, profilMuat = 0, tabAktif = "ringkas", saringan = { tahun: "", semester: "", dari: "", sampai: "" };
  function tgl10(t) { return String(t || "").slice(0, 10); }
  function lolos(tahun, semester, tanggal) {
    var f = saringan;
    if (f.tahun && String(tahun || "").trim() && String(tahun).trim() !== f.tahun) return false;
    if (f.semester && String(semester || "").trim() && String(semester).trim().toLowerCase() !== f.semester.toLowerCase()) return false;
    var t = tgl10(tanggal);
    if (t && f.dari && t < f.dari) return false;
    if (t && f.sampai && t > f.sampai) return false;
    return true;
  }
  function tampilProfil(d, waktuMuat) { profilData = d; profilMuat = waktuMuat || Date.now(); tabAktif = "ringkas"; saringan = { tahun: "", semester: "", dari: "", sampai: "" }; gambarProfil(true); }
  function gambarProfil(awal) {
    var d = profilData, p = d.profil || {}, f = saringan;
    var riwayat = d.riwayat.filter(function (r) { return lolos(r.tahun, r.semester, r.tanggal); }),
        absen = d.absen.filter(function (a) { return lolos(a.tahun, a.semester, a.tanggal); }),
        aum = d.aum.filter(function (h) { return lolos(h.id_tahun, "", h.timestamp); }),
        persona = d.persona.filter(function (x) { return lolos(x.tahun_ajaran, x.semester, ""); });
    var saya = riwayat.filter(function (r) { return !r.umum; }),
        pel = riwayat.filter(function (r) { return r.sheet === "19_Catatan_Pelanggaran"; }),
        pre = riwayat.filter(function (r) { return r.sheet === "20_Catatan_Prestasi"; });
    var hit = { hadir: 0, sakit: 0, izin: 0, alpa: 0 };
    absen.forEach(function (a) { var k = String(a.status || "").toLowerCase(); if (k in hit) hit[k]++; });
    var totAbsen = hit.hadir + hit.sakit + hit.izin + hit.alpa;
    // Rekap Persona disimpan 1 baris per tes (kolom tes lain kosong) -> gabungkan; baris lebih baru menimpa
    var per = null;
    persona.forEach(function (x) {
      per = per || {};
      Object.keys(x).forEach(function (k) { if (x[k] !== null && x[k] !== undefined && x[k] !== "") per[k] = x[k]; });
    });
    var tesBlok = function (judul, dominan, dimensi, persenTotal, tambahan) {
      var skor = dimensi.map(function (m) { return per && per[m[1]] !== undefined && per[m[1]] !== null ? Number(per[m[1]]) : null; });
      var ada = !!dominan || skor.some(function (v) { return v !== null; });
      if (!ada) return '<div class="p-aum"><h4>' + esc(judul) + '</h4><p class="p-kosong">Belum mengisi tes ini.</p></div>';
      var total = skor.reduce(function (a, v) { return a + (v || 0); }, 0), maks = Math.max.apply(null, skor.map(function (v) { return v || 0; }));
      var bars = dimensi.map(function (m, i) {
        var v = skor[i]; if (v === null) return "";
        var lebar = persenTotal ? (total ? Math.round(v * 100 / total) : 0) : (maks ? Math.round(v * 100 / maks) : 0);
        var label = m[0] + (persenTotal && total ? " · " + Math.round(v * 100 / total) + "%" : "");
        var tebal = (v === maks && maks > 0) ? "font-weight:700;" : "";
        return '<div class="p-bar"><span style="' + tebal + '">' + esc(label) + '</span><i><u style="width:' + lebar + '%"></u></i><b>' + esc(v) + "</b></div>";
      }).join("");
      return '<div class="p-aum"><h4>' + esc(judul) + ': <b>' + esc(dominan || "-") + "</b></h4>" + bars + (tambahan || "") + "</div>";
    };
    var kartu = function (angka, label, kelas) { return '<div class="p-angka ' + (kelas || "") + '"><b>' + esc(angka) + "</b><span>" + esc(label) + "</span></div>"; };
    var baris = function (a, b) { return "<div><dt>" + esc(a) + "</dt><dd>" + esc(b || "-") + "</dd></div>"; };

    // opsi filter dari data yang ada
    var tahunSet = {};
    [].concat(d.riwayat.map(function (r) { return r.tahun; }), d.absen.map(function (a) { return a.tahun; }),
              d.aum.map(function (h) { return h.id_tahun; }), d.persona.map(function (x) { return x.tahun_ajaran; }))
      .forEach(function (t) { t = String(t || "").trim(); if (t && t !== "-") tahunSet[t] = 1; });
    var tahunOpsi = Object.keys(tahunSet).sort().reverse();
    var opsi = function (nilai, teks, pilih) { return '<option value="' + esc(nilai) + '"' + (pilih === nilai ? " selected" : "") + ">" + esc(teks) + "</option>"; };
    var saring = '<details class="p-saring-wrap" id="p-saring-wrap"><summary><span>Filter</span> <small id="p-saring-info"></small></summary><form class="p-saring" id="p-saring"><label>Tahun ajaran<select name="tahun">' + opsi("", "Semua", f.tahun) +
      tahunOpsi.map(function (t) { return opsi(t, t, f.tahun); }).join("") + '</select></label>' +
      '<label>Semester<select name="semester">' + opsi("", "Semua", f.semester) + opsi("Ganjil", "Ganjil", f.semester) + opsi("Genap", "Genap", f.semester) + "</select></label>" +
      '<label>Dari tanggal<input type="date" name="dari" value="' + esc(f.dari) + '"></label>' +
      '<label>Sampai tanggal<input type="date" name="sampai" value="' + esc(f.sampai) + '"></label>' +
      '<button type="button" class="btn ghost" id="p-reset">Atur ulang</button></form></details>';

    var kS = riwayat.filter(function (r) { return r.konsul === "Siswa"; }).length,
        kO = riwayat.filter(function (r) { return r.konsul === "Orangtua"; }).length;
    var ringkasKonsul = kS + kO ? "<p><b>Konsultasi " + (kS + kO) + " kali</b> (Siswa " + kS + ", Orang Tua/Wali " + kO + ")</p>" : "";

    // Timeline riwayat: kategori -> [kelas warna, ikon]
    var KAT = {
      "19_Catatan_Pelanggaran": ["pel", "⚠️"], "20_Catatan_Prestasi": ["pre", "🏆"],
      "7_Layanan_Individu": ["kon", "💬"], "8_Layanan_Kelompok": ["kon", "👥"], "9_Bimbingan_Kelompok": ["kon", "👥"],
      "10_Konsultasi": ["tin", "🗣️"], "12_Konferensi_Kasus": ["tin", "📋"], "13_Alih_Tangan_Kasus": ["tin", "🔁"],
      "14_Mediasi": ["tin", "⚖️"], "15_Advokasi": ["tin", "🛡️"], "21_Layanan_Kolaborasi": ["tin", "🤝"],
      "17_Catatan_Anekdot": ["cat", "📝"], "18_Kunjungan_Rumah": ["cat", "🏠"]
    };
    var tl = riwayat.length ? riwayat.map(function (r, n) {
      var k = r.surat ? ["sur", "✉️"] : (KAT[r.sheet] || ["kon", "💬"]),
          besar = k[0] === "pel" || k[0] === "pre",
          panjang = String(r.uraian || "").length > 110,
          tgl = esc(tglId(r.tanggal)),
          meta = [r.bidang, [r.tahun, r.semester].filter(Boolean).join(" ")].filter(Boolean).join(" · "),
          tag = r.surat ? "Persuratan" : r.umum ? (r.milikSaya ? "Catatan Anda" : "Umum, semua guru BK") : "";
      return '<li class="tl-' + k[0] + (besar ? " tl-besar" : "") + '" style="--i:' + Math.min(n, 10) + '">' +
        '<span class="tl-dot" aria-hidden="true"><i>' + k[1] + "</i></span>" +
        '<article class="tl-kartu"><time class="tl-tgl tl-dalam">' + tgl + "</time>" +
        '<div class="tl-judul"><b>' + esc(r.jenis) + "</b>" +
        (r.konsul ? '<span class="tl-chip ' + (r.konsul === "Orangtua" ? "ortu" : "siswa") + '">' + (r.konsul === "Orangtua" ? "👪 Orang tua" : "👤 Siswa") + "</span>" : "") +
        (tag ? '<span class="tl-tag">' + esc(tag) + "</span>" : "") + "</div>" +
        (meta ? '<small class="tl-meta">' + esc(meta) + "</small>" : "") +
        (r.uraian ? '<p class="tl-uraian' + (panjang ? " potong" : "") + '">' + esc(r.uraian) + "</p>" +
          (panjang ? '<button type="button" class="tl-lagi" aria-expanded="false">Selengkapnya</button>' : "") : "") +
        '</article><time class="tl-tgl tl-luar" aria-hidden="true">' + tgl + "</time></li>";
    }).join("") : '<li class="kosong">Tidak ada riwayat layanan pada pilihan ini.</li>';

    // AUM: skor_akhir berupa teks JSON {"seluruh":[{bidang,pct,skor,...}]}
    var aumHtml = aum.length ? aum.map(function (h) {
      var isi = []; try { isi = JSON.parse(h.skor_akhir).seluruh || []; } catch (e) {}
      isi = isi.slice().sort(function (a, b) { return b.pct - a.pct; });
      return '<div class="p-aum"><h4>' + esc(h.id_tahun || "-") + " · " + esc(tglId(h.timestamp)) + "</h4>" +
        (isi.length ? isi.map(function (t) {
          return '<div class="p-bar' + (t.pct >= 50 ? " tinggi" : "") + '"><span>' + esc(t.bidang) + "</span><i><u style=\"width:" + Math.max(0, Math.min(100, Number(t.pct) || 0)) + '%"></u></i><b>' + esc(t.pct) + "%</b></div>";
        }).join("") : "<p>Rincian skor tidak terbaca.</p>") + "</div>";
    }).join("") : "<p class=\"p-kosong\">Belum ada hasil AUM pada pilihan ini.</p>";

    var fotoUrl = String(p.foto_url || ""), m = fotoUrl.indexOf("drive.google") > -1 && fotoUrl.match(/[-\w]{25,}/);
    if (m) fotoUrl = "https://drive.google.com/thumbnail?sz=w300&id=" + m[0];
    var persen = function (n) { return totAbsen ? Math.round(n * 100 / totAbsen) + "%" : ""; };
    var badan =
      '<div class="p-pane" data-pane="ringkas">' +
        '<div class="p-angka-baris">' + kartu(saya.length, "Layanan Anda") + kartu(pel.length, "Pelanggaran") + kartu(pre.length, "Prestasi") + "</div>" +
        '<h3 class="p-sub">Kehadiran' + (totAbsen ? " (" + totAbsen + " hari tercatat)" : "") + "</h3>" +
        (totAbsen ? '<div class="p-angka-baris">' + kartu(hit.hadir, "Hadir " + persen(hit.hadir), "h") + kartu(hit.sakit, "Sakit " + persen(hit.sakit), "s") +
          kartu(hit.izin, "Izin " + persen(hit.izin), "i") + kartu(hit.alpa, "Alpa " + persen(hit.alpa), "a") + "</div>" : '<p class="p-kosong">Belum ada data absen pada pilihan ini.</p>') +
        '<p class="p-aturan">Layanan konseling yang tampil hanya yang Anda catat sendiri. Pelanggaran, prestasi, dan persuratan siswa bersifat umum untuk semua guru BK. Data dimuat pukul ' + jam(profilMuat) + ' (tombol ⟳ di atas untuk memuat ulang).</p></div>' +
      '<div class="p-pane" data-pane="riwayat">' + ringkasKonsul + '<ul class="p-tl">' + tl + "</ul></div>" +
      '<div class="p-pane" data-pane="tes"><h3 class="p-sub">Hasil AUM (persentase per topik masalah)</h3>' + aumHtml +
        '<h3 class="p-sub">Hasil PERSONA</h3>' +
        tesBlok("Minat Karir (RIASEC)", per && per.dominan_riasec, [["Realistis", "skor_r"], ["Investigatif", "skor_i"], ["Artistik", "skor_a"], ["Sosial", "skor_s"], ["Wirausaha", "skor_e"], ["Konvensional", "skor_c"]]) +
        tesBlok("Bakat / Kecerdasan Majemuk", per && per.dominan_bakat, [["Linguistik", "skor_ling"], ["Logika-Matematika", "skor_log"], ["Spasial", "skor_spas"], ["Kinestetik-Jasmani", "skor_kin"], ["Musikal", "skor_mus"], ["Interpersonal", "skor_inter"], ["Intrapersonal", "skor_intra"], ["Naturalis", "skor_nat"], ["Eksistensial", "skor_eks"]]) +
        tesBlok("Gaya Belajar", per && per.dominan_gayabelajar, [["Visual", "skor_visual"], ["Auditori", "skor_auditori"], ["Kinestetik", "skor_kinestetik"]], true) +
        tesBlok("Kepribadian", per && per.dominan_kepribadian, [["Keterbukaan", "skor_o_kep"], ["Kehati-hatian", "skor_c_kep"], ["Ekstraversi", "skor_e_kep"], ["Mudah Bersepakat", "skor_a_kep"], ["Ketidakstabilan Emosi", "skor_n_kep"]], false, '<p class="p-kosong">Pada Ketidakstabilan Emosi, skor tinggi berarti lebih mudah cemas, bukan nilai yang lebih baik.</p>') +
        tesBlok("Kebiasaan Belajar" + (per && per.total_skor_kebiasaan != null && per.total_skor_kebiasaan !== "" ? " (total " + per.total_skor_kebiasaan + ")" : ""), per && per.kategori_kebiasaan, [["Manajemen Waktu", "keb_manajemen_waktu"], ["Motivasi & Presensi", "keb_motivasi_presensi"], ["Konsentrasi & Strategi", "keb_konsentrasi_strategi"], ["Regulasi Gawai", "keb_regulasi_digital"], ["Kecemasan & Integritas", "keb_kecemasan_integritas"]]) +
        '<p class="p-aturan">Batang menunjukkan perbandingan antar dimensi pada tes yang sama (Gaya Belajar: proporsi dari seluruh soal). Dimensi dengan skor tertinggi dicetak tebal.</p></div>' +
      '<div class="p-pane" data-pane="identitas"><dl>' + baris("Jenis kelamin", p.jenis_kelamin) + baris("Tempat, tgl lahir", [p.tempat_lahir, p.tanggal_lahir].filter(Boolean).join(", ")) +
        baris("Agama", p.agama) + baris("Alamat", p.alamat_siswa) + baris("No. HP", p.no_hp_siswa) + baris("Tinggal bersama", p.tinggal_bersama) +
        baris("Cita-cita", p.cita_cita) + baris("Ayah", p.nama_ayah) + baris("Ibu", p.nama_ibu) + baris("Wali", p.nama_wali) + "</dl>" +
        '<a class="btn ghost" href="#/siap-bk" style="margin-top:10px">Cetak Buku Siswa di SIAP BK</a></div>';
    var aktif = [f.tahun, f.semester, f.dari && "dari " + f.dari, f.sampai && "s.d. " + f.sampai].filter(Boolean);
    var info = aktif.length ? aktif.join(" · ") : "Semua data";
    var tabs = [["ringkas", "Ringkasan"], ["riwayat", "Riwayat (" + riwayat.length + ")"], ["tes", "Tes"], ["identitas", "Identitas"]];

    if (!awal && $("p-badan")) {
      $("p-badan").innerHTML = badan; $("p-saring-info").textContent = info;
      Array.prototype.forEach.call(document.querySelectorAll(".p-tab"), function (b) { var t = tabs.filter(function (x) { return x[0] === b.dataset.tab; })[0]; if (t) b.textContent = t[1]; });
      return;
    }   // filter diubah: hanya isi yang diganti, kolom filter tetap fokus
    $("profil-isi").innerHTML =
      '<a class="btn ghost g-balik" href="#/">‹ Beranda</a>' +
      '<article class="g-detail p360"><header><span class="guru-foto">' + esc(String(p.nama_lengkap || "?").charAt(0)) +
      (/^https?:/.test(fotoUrl) ? '<img src="' + esc(fotoUrl) + '" alt="" onerror="this.remove()">' : "") + "</span>" +
      "<h2>" + esc(p.nama_lengkap) + "</h2><p>" + esc([p.kelas, "NISN " + p.nisn, p.status_sekolah].filter(Boolean).join(" · ")) + "</p></header>" +
      '<div class="g-data">' + saring + '<nav class="p-tabs" role="tablist">' +
      tabs.map(function (t) { return '<button type="button" role="tab" class="p-tab" data-tab="' + t[0] + '">' + esc(t[1]) + "</button>"; }).join("") +
      '</nav><div id="p-badan" data-tab="' + esc(tabAktif) + '">' + badan + "</div></div></article>";
    $("p-saring-info").textContent = info;
    Array.prototype.forEach.call(document.querySelectorAll(".p-tab"), function (b) {
      b.setAttribute("aria-selected", b.dataset.tab === tabAktif ? "true" : "false");
      b.addEventListener("click", function () {
        tabAktif = b.dataset.tab; $("p-badan").dataset.tab = tabAktif;
        Array.prototype.forEach.call(document.querySelectorAll(".p-tab"), function (x) { x.setAttribute("aria-selected", x === b ? "true" : "false"); });
        $("profil").scrollTop = 0;
      });
    });
    $("p-badan").addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest(".tl-lagi"); if (!t) return;
      var p = t.previousElementSibling, terpotong = p.classList.toggle("potong");
      t.textContent = terpotong ? "Selengkapnya" : "Sembunyikan"; t.setAttribute("aria-expanded", terpotong ? "false" : "true");
    });
    var form = $("p-saring");
    function baca() { var fd = new FormData(form); saringan = { tahun: fd.get("tahun") || "", semester: fd.get("semester") || "", dari: fd.get("dari") || "", sampai: fd.get("sampai") || "" }; gambarProfil(false); }
    form.addEventListener("change", baca);
    $("p-reset").addEventListener("click", function () { form.reset(); baca(); });
  }
  // Cache profil 10 menit, hanya di memori tab ini (hilang saat tutup tab / keluar). Dipisah per guru.
  var CACHE_PROFIL_MS = 10 * 60 * 1000, profilCache = {}, nisnAktif = "";
  function jam(t) { return new Date(t).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }); }
  function muatProfil(nisn, paksa) {
    var kunci = session.user.username + "|" + nisn, c = profilCache[kunci];
    if (!paksa && c && Date.now() - c.t < CACHE_PROFIL_MS) { tampilProfil(c.d, c.t); $("profil").scrollTop = 0; return; }
    $("profil-isi").innerHTML = "<p>Memuat profil…</p>";
    var tok = session.token;
    apiBK({ action: "profil360", nisn: nisn }).then(function (r) {
      if (!session || session.token !== tok || currentSlug !== "profil" || nisnAktif !== nisn) return;
      if (r.status !== "success") { $("profil-isi").innerHTML = '<a class="btn ghost g-balik" href="#/">‹ Beranda</a><p>' + esc(r.message || "Gagal memuat profil.") + "</p>"; return; }
      var t = Date.now(); profilCache[kunci] = { t: t, d: r.data };
      tampilProfil(r.data, t);
      $("profil").scrollTop = 0;
    }).catch(function (e) { if (e.message !== "sesi") $("profil-isi").innerHTML = '<a class="btn ghost g-balik" href="#/">‹ Beranda</a><p>Tidak dapat terhubung ke server.</p>'; });
  }
  function openProfil(m) {
    currentSlug = "profil"; setActive("");
    $("home").hidden = true; $("frames").hidden = true; $("guru").hidden = true; $("profil").hidden = false;
    $("crumb-title").textContent = "Profil Siswa 360°"; document.title = "Profil Siswa — SOBAT BK";
    $("btn-reload").hidden = false; $("btn-newtab").hidden = true;
    Object.keys(frames).forEach(function (k) { frames[k].classList.remove("on"); });
    var nisn = m && decodeURIComponent(m[1]); if (!nisn) return go("");
    nisnAktif = nisn; muatProfil(nisn, false);
  }

  // ---- daftar Guru BK (diambil hanya saat dibuka, lalu disimpan di memori)
  var guru = null, guruToken = "";
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function foto(g) {
    var u = String(g.foto || ""), m = u.indexOf("drive.google") > -1 && u.match(/[-\w]{25,}/);
    if (m) u = "https://drive.google.com/thumbnail?sz=w200&id=" + m[0];
    return '<span class="guru-foto">' + esc(String(g.nama || "?").charAt(0)) +
      (/^https?:/.test(u) ? '<img src="' + esc(u) + '" alt="" loading="lazy" onerror="this.remove()">' : "") + "</span>";
  }
  function kartuGuru(g) {
    return '<button type="button" class="gk' + (g.saya ? " saya" : "") + '" data-i="' + guru.indexOf(g) + '">' + foto(g) +
      "<span><b>" + esc(g.nama) + "</b><small>" + esc(g.status_id + " " + (g.nip || "-")) + "</small>" + (g.saya ? "<em>Profil Anda</em>" : "") + '</span><i aria-hidden="true">›</i></button>';
  }
  function daftarGuru() {
    var urut = guru.filter(function (g) { return g.saya; }).concat(guru.filter(function (g) { return !g.saya; }));
    $("guru-isi").innerHTML = '<div class="g-kepala"><h2>Tim Guru BK</h2><p>' + guru.length + " guru. Pilih nama untuk melihat data lengkap.</p></div>" +
      '<div class="g-grid">' + urut.map(kartuGuru).join("") + "</div>";
  }
  function detailGuru(g) {
    var wa = String(g.wa || "").replace(/\D/g, "").replace(/^0/, "62");
    var tgl = /^(\d{4})-(\d\d)-(\d\d)$/.exec(g.tanggal_lahir || "");
    var bagian = function (judul, isi) {
      return "<section><h3>" + judul + "</h3><dl>" + isi.map(function (x) { return "<div><dt>" + esc(x[0]) + "</dt><dd>" + esc(x[1] || "-") + "</dd></div>"; }).join("") + "</dl></section>";
    };
    $("guru-isi").innerHTML = '<button type="button" class="btn ghost g-balik" data-i="-1">‹ Semua guru</button><article class="g-detail"><header>' + foto(g) +
      "<h2>" + esc(g.nama) + "</h2><p>Guru Bimbingan dan Konseling</p><div>" +
      (wa ? '<a target="_blank" rel="noopener" href="https://wa.me/' + wa + '">Chat WhatsApp</a>' : "") +
      (g.email ? '<a href="mailto:' + esc(g.email) + '">Kirim email</a>' : "") + '</div></header><div class="g-data">' +
      bagian("Kepegawaian", [[g.status_id, g.nip], ["Pendidikan terakhir", g.pendidikan]]) +
      bagian("Data pribadi", [["Jenis kelamin", g.kelamin], ["Tempat lahir", g.tempat_lahir], ["Tanggal lahir", tgl ? tgl[3] + "-" + tgl[2] + "-" + tgl[1] : g.tanggal_lahir], ["Agama", g.agama]]) +
      bagian("Kontak", [["No. WA", g.wa], ["Email", g.email], ["Alamat", g.alamat]]) + "</div></article>";
    $("guru").scrollTop = 0;
  }
  function muatGuru(paksa) {
    if (!paksa && guru && guruToken === session.token) return daftarGuru();
    var token = session.token;
    $("guru-isi").innerHTML = "<p>Memuat…</p>";
    api({ action: "guru_bk", username: session.user.username, token: token })
      .then(function (r) {
        if (!session || session.token !== token) return;
        if (r.status !== "success") { $("guru-isi").innerHTML = "<p>" + esc(r.message || "Gagal memuat data.") + "</p>"; return; }
        guru = r.data; guruToken = token; daftarGuru();
      })
      .catch(function () { $("guru-isi").innerHTML = "<p>Tidak dapat terhubung ke server. Tekan tombol muat ulang di atas.</p>"; });
  }
  function openGuru() {
    currentSlug = "guru-bk"; setActive(currentSlug);
    $("home").hidden = true; $("frames").hidden = true; $("guru").hidden = false;
    $("crumb-title").textContent = "Guru BK"; document.title = "Guru BK — SOBAT BK";
    $("btn-reload").hidden = false; $("btn-newtab").hidden = true;
    muatGuru();
  }
  $("btn-guru").addEventListener("click", function () { go("guru-bk"); closeMenu(); });
  $("guru-isi").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-i]"); if (!b) return;
    if (b.dataset.i < 0) daftarGuru(); else detailGuru(guru[b.dataset.i]);
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeMenu(); });

  // ---- offline & kedaluwarsa sesi
  function netState() { $("offline").hidden = navigator.onLine; }
  window.addEventListener("online", netState); window.addEventListener("offline", netState);
  setInterval(function () { if (session && session.exp && Date.now() > session.exp) logout("Sesi Anda telah berakhir. Silakan masuk kembali."); }, 30000);

  /* ---------------------------------------------------------------- mulai */
  Array.prototype.forEach.call(document.querySelectorAll(".yr"), function (e) { e.textContent = new Date().getFullYear(); });
  
  netState();
  session = loadSession();
  if (!session) { showLogin(); }
  else {
    api({ action: "cek", username: session.user.username, token: session.token })
      .then(function (r) {
        if (r.status === "success") { session.user = r.user; showApp(); }
        else { session = null; clearSession(); clearChildSessions(); showLogin(r.message || "Sesi berakhir, silakan masuk kembali."); }
      })
      .catch(function () { showApp(); });   // offline / server tidak terjangkau: tetap tampilkan, server akan menolak bila token tak sah
  }
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }
})();