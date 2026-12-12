// Menu "Kode Login" siswa (khusus Admin; server tetap memeriksa role).
(function () {
  var data = [], kelas = "";
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); };
  var css = document.createElement("style");
  css.textContent = "#cetakKode{display:none}@media print{body.cetak-kode>*{display:none!important}body.cetak-kode>#cetakKode{display:grid!important;grid-template-columns:1fr 1fr;gap:4mm;color:#000}#cetakKode div{border:1px dashed #000;padding:4mm;font-size:11pt;break-inside:avoid}}";
  document.head.appendChild(css);
  var area = document.createElement("div"); area.id = "cetakKode"; document.body.appendChild(area);
  addEventListener("afterprint", function () { document.body.classList.remove("cetak-kode"); });

  async function muat() {
    var r = await postData("get_kode_siswa");
    if (!r || r.status !== "success") { if (r) Swal.fire("Gagal", r.message, "error"); return false; }
    data = r.data; return true;
  }
  function terpilih() {
    return data.filter(function (s) { return kelas === "*" || s.kelas === kelas; })
      .sort(function (a, b) { return String(a.kelas).localeCompare(String(b.kelas)) || String(a.nama).localeCompare(String(b.nama)); });
  }
  function tampil() {
    var daftar = Array.from(new Set(data.map(function (s) { return s.kelas; }))).sort();
    if (kelas !== "*" && daftar.indexOf(kelas) < 0) kelas = daftar[0] || "";
    var isi = terpilih();
    var el = document.getElementById("pills-kode");
    el.innerHTML = '<div class="card card-custom p-4"><div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">' +
      '<h6 class="fw-bold mb-0 text-dark"><i class="fas fa-key me-2"></i>Kode Login Siswa</h6><div class="d-flex gap-2 flex-wrap">' +
      '<select id="kdKelas" class="form-select w-auto"><option value="*"' + (kelas === "*" ? " selected" : "") + ">Semua kelas</option>" + daftar.map(function (k) { return "<option" + (k === kelas ? " selected" : "") + ">" + esc(k) + "</option>"; }).join("") + "</select>" +
      '<button id="kdAcak" class="btn btn-success-custom fw-bold"><i class="fas fa-shuffle me-2"></i>Buat kode acak</button><button id="kdCetak" class="btn btn-outline-dark fw-bold"><i class="fas fa-print me-2"></i>Cetak kartu</button></div></div>' +
      '<div class="table-container-scroll"><table class="table table-custom table-hover align-middle mb-0"><thead><tr><th class="text-center">No</th><th>Nama</th><th>Kelas</th><th>NISN</th><th>Kode</th><th class="text-center">Aksi</th></tr></thead><tbody>' +
      (isi.map(function (s, i) { return '<tr><td class="text-center">' + (i + 1) + "</td><td>" + esc(s.nama) + "</td><td>" + esc(s.kelas) + "</td><td>" + esc(s.nisn) + "</td><td><code>" + esc(s.kode || "-") + '</code></td><td class="text-center"><button class="btn btn-sm btn-light border" data-n="' + esc(s.nisn) + '">Ubah</button></td></tr>'; }).join("") ||
        '<tr><td colspan="6" class="text-center py-4 text-muted">Belum ada data siswa</td></tr>') + "</tbody></table></div></div>";
    el.querySelector("#kdKelas").onchange = function (e) { kelas = e.target.value; tampil(); };
    el.querySelector("#kdAcak").onclick = acak;
    el.querySelector("#kdCetak").onclick = cetak;
    el.querySelectorAll("[data-n]").forEach(function (b) { b.onclick = function () { ubah(b.dataset.n); }; });
  }
  async function ubah(nisn) {
    var r = await Swal.fire({ title: "Password baru", text: "Minimal 6 karakter, otomatis huruf kapital. Kosongkan untuk diacak.", input: "text", showCancelButton: true,
      inputValidator: function (v) { if (v && v.trim().length < 6) return "Minimal 6 karakter"; } });
    if (r.isConfirmed) {
      var h = await postData("set_kode_siswa", { nisn: nisn, kode: r.value.trim() });
      if (!h || h.status !== "success") return Swal.fire("Gagal", h ? h.message : "", "error");
      await muat();
    }
    tampil();
  }
  async function acak() {
    var r = await Swal.fire({ title: kelas === "*" ? "Kode acak SEMUA KELAS" : "Kode acak kelas " + kelas, icon: "question", showCancelButton: true, showDenyButton: true,
      confirmButtonText: "Hanya yang belum punya", denyButtonText: "Ganti semua" });
    if (r.isConfirmed || r.isDenied) {
      var target = kelas === "*" ? Array.from(new Set(terpilih().map(function (s) { return s.kelas; }))) : [kelas];
      for (var i = 0; i < target.length; i++) {
        var h = await postData("acak_kode_siswa", { kelas: target[i], semua: r.isDenied });
        if (!h || h.status !== "success") { await Swal.fire("Gagal di kelas " + target[i], h ? h.message : "", "error"); break; }
      }
      await muat();
    }
    tampil();
  }
  function cetak() {
    var isi = terpilih().filter(function (s) { return s.kode; });
    if (!isi.length) return;
    area.innerHTML = isi.map(function (s) { return "<div><b>KARTU LOGIN SISWA</b><br>" + esc(s.nama) + " (" + esc(s.kelas) + ")<br>Username: <b>" + esc(s.nisn) + "</b><br>Password: <b>" + esc(s.kode) + "</b></div>"; }).join("");
    document.body.classList.add("cetak-kode"); print();
  }
  window.bukaKodeLogin = async function () { if (await muat()) tampil(); };
})();
