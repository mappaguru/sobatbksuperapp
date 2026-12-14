/* ============================================================================
 * SSO Super App SOBAT BK -- dimuat oleh SETIAP aplikasi anak.
 *
 * Bila aplikasi dibuka DI DALAM shell (iframe) dan guru sudah login di Super App,
 * script ini mengisi form login aplikasi dengan:  username  +  "sso:<token>"
 * lalu men-submit-nya. Server (login_guru) menerima token itu sebagai pengganti
 * password. PASSWORD ASLI TIDAK PERNAH disimpan di browser.
 *
 * Bila aplikasi dibuka sendiri (bukan di iframe) -> TIDAK melakukan apa pun,
 * sehingga login manual / akses siswa tetap berjalan seperti semula.
 * ========================================================================== */
(function () {
  "use strict";
  if (window.parent === window) return;               // hanya mode tertanam

  var script = document.currentScript;
  var APP = script && script.getAttribute("data-app");
  var KEY = "superapp_session";

  function readSession() {
    var raw = null;
    try { raw = window.sessionStorage.getItem(KEY) || window.localStorage.getItem(KEY); } catch (e) {}
    if (!raw) return null;
    try {
      var s = JSON.parse(raw);
      if (!s || !s.token || !s.user || !s.user.username) return null;
      if (s.exp && Date.now() > s.exp) return null;
      return s;
    } catch (e) { return null; }
  }
  var session = readSession();
  if (!session) return;

  function $(sel) { return document.querySelector(sel); }
  // offsetParent bernilai null untuk elemen position:fixed, jadi pakai getClientRects + visibility
  function visible(el) {
    if (!el || el.disabled) return false;
    if (!el.getClientRects().length) return false;
    var cs = window.getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none";
  }

  // React / framework-friendly: set value lewat setter native + dispatch event
  function setValue(el, val) {
    var proto = Object.getPrototypeOf(el);
    var desc = Object.getOwnPropertyDescriptor(proto, "value");
    if (desc && desc.set) desc.set.call(el, val); else el.value = val;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function submitForm(el) {
    var f = el.closest("form");
    if (f && f.requestSubmit) { f.requestSubmit(); return true; }
    return false;
  }
  function call(fn) { if (typeof window[fn] === "function") { window[fn](); return true; } return false; }

  // Konfigurasi per aplikasi: kolom login + cara men-submit
  var CFG = {
    "biodata":  { u: "#username",       p: "#password",       go: function (p) { return submitForm(p); } },
    "siap-bk":  { u: "#login-username", p: "#login-password", go: function (p) { return submitForm(p); } },
    "aksara":   { u: "input[type=text]", p: "input[type=password]", go: function (p) { return submitForm(p); } },
    "sipedas":  { u: "#username",       p: "#password",       go: function () { return call("login"); } },
    "evaluasi": { u: "#adminUser",      p: "#adminPass",
                  pre: function () { var b = $('button[onclick*="section-admin-login"]'); if (!visible($("#adminUser")) && b) b.click(); },
                  go: function () { return call("prosesLoginAdmin"); } },
    "persona":  { u: "#login-user",     p: "#login-pass",     go: function () { return call("appLogin"); } },
    "sosiometri": { u: "#login-user",   p: "#login-pass",     go: function () { return call("appLogin"); } },
    "pintar-bk":{ u: "#username",       p: "#password",       go: function (p) { return submitForm(p); } },
    "aum":      { u: "#loginUserGuru",  p: "#loginPassGuru",
                  pre: function () { if (typeof window.gantiTabLogin === "function") window.gantiTabLogin("guru"); },
                  go: function () { return call("prosesLoginGuru"); } }
  };
  var cfg = CFG[APP];
  if (!cfg) return;

  // Mode MANUAL: setelah pengguna menekan "Keluar" di dalam aplikasi ini, form login hanya
  // DIISI (username + token) -- tidak dikirim otomatis. Pengguna harus menekan tombol Login.
  // Tanda disimpan per aplikasi & per token; login baru di shell (token baru) = otomatis lagi.
  var FLAG = "superapp_sso_manual_" + APP;
  var INFLAG = "superapp_sso_in_" + APP;     // token yang SUDAH pernah dipakai masuk ke aplikasi ini
  var manual = false;
  // Banyak aplikasi memuat ulang halaman saat "Keluar" (location.reload). Karena itu keadaan "pernah
  // masuk" disimpan lintas muat-ulang: bila form login tampil lagi padahal token ini sudah pernah
  // dipakai masuk -> berarti pengguna keluar -> mode manual.
  try {
    manual = window.sessionStorage.getItem(FLAG) === session.token ||
             window.sessionStorage.getItem(INFLAG) === session.token;
  } catch (e) {}
  function setManual() {
    manual = true;
    try { window.sessionStorage.setItem(FLAG, session.token); } catch (e) {}
  }

  var tries = 0, done = false, wasIn = false, watching = false;

  // Pantau: form login hilang (sudah masuk) lalu muncul lagi (pengguna keluar) -> mode manual
  function watch() {
    if (watching) return;
    watching = true;
    setInterval(function () {
      var u = $(cfg.u), p = $(cfg.p);
      var formTampil = visible(u) && visible(p);
      if (!formTampil) {
        wasIn = true;
        try { window.sessionStorage.setItem(INFLAG, session.token); } catch (e) {}
        return;
      }
      if (wasIn) {                       // baru saja keluar dari aplikasi
        wasIn = false;
        setManual();
        done = false; tries = 0;         // isi ulang form (tanpa kirim)
        setTimeout(attempt, 400);
      }
    }, 500);
  }

  function attempt() {
    if (done) return;
    tries++;
    if (cfg.pre) { try { cfg.pre(); } catch (e) {} }
    var u = $(cfg.u), p = $(cfg.p);
    if (visible(u) && visible(p)) {
      done = true;
      setValue(u, session.user.username);
      setValue(p, "sso:" + session.token);
      if (manual) { watch(); return; }   // hanya mengisi; pengguna menekan Login sendiri
      setTimeout(function () {
        var ok = false;
        try { ok = cfg.go(p); } catch (e) {}
        if (!ok) { done = false; if (tries < 60) setTimeout(attempt, 300); }   // coba lagi bila belum siap
        else watch();
      }, 150);
      return;
    }
    if (tries < 60) setTimeout(attempt, 250);   // maks ~15 detik (menunggu React/Babel & sesi tersimpan)
  }
  watch();   // selalu pantau, juga bila sesi aplikasi dipulihkan sendiri tanpa auto-login
  // beri waktu aplikasi memulihkan sesi miliknya sendiri; bila form login masih tampil -> isi/auto-login
  if (document.readyState === "complete") setTimeout(attempt, 600);
  else window.addEventListener("load", function () { setTimeout(attempt, 600); });
})();
