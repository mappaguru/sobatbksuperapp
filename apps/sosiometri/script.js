/* =========================================================================
 * SOSIOMETRI -- Super App SOBAT BK
 *  - Guru BK : login (SSO dari Super App), aktifkan angket + token per kelas, pantau, analisis, cetak PDF.
 *  - Siswa   : pilih kelas -> token kelas -> pilih nama -> isi angket (satu siswa satu kali isi).
 *  - Sumber nama siswa: MURNI Ruang Data (biodata_siswa), dibaca server (sosiometri-api).
 * ========================================================================= */
const API_URL = SUPERAPP_CONFIG.fn("sosiometri-api");
const SESI_KEY = "sesi_sosiometri-api";            // diisi otomatis oleh shared/sesi.js

// ---- Istilah & kriteria sosiometri (satu tempat) ----
const KRITERIA = { bintang: 4, tertolak: 3, korban: 2, penolong: 2 };
const WARNA = {
  Bintang:   { bg: "#4ade80", br: "#15803d" },
  Terisolir: { bg: "#9ca3af", br: "#4b5563" },
  Tertolak:  { bg: "#ef4444", br: "#991b1b" },
  Korban:    { bg: "#fb923c", br: "#c2410c" },
  Penolong:  { bg: "#1d4ed8", br: "#1e3a8a" },
};

const S = { guru: null, periode: { tahun: "", semester: "" }, kelas: "", siswa: null, hasil: null, net: null, timer: null };
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const swal = Swal.mixin({ confirmButtonColor: "#3730a3", cancelButtonColor: "#64748b", customClass: { popup: "swal-poppins" } });
function toast(icon, title) { Swal.fire({ toast: true, position: "top-end", icon, title, showConfirmButton: false, timer: 2200 }); }

// ---------------------------------------------------------------- API
async function api(body) {
  let j;
  try {
    const r = await fetch(API_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) });
    j = await r.json();
  } catch (e) { throw new Error("Tidak dapat terhubung ke server. Periksa koneksi internet."); }
  if (j.code === "SESI_HABIS") { sesiHabis(); throw new Error(j.message); }
  if (j.status !== "success") throw new Error(j.message || "Terjadi kesalahan.");
  return j;
}
function sesiHabis() {
  if (!S.guru) return;
  S.guru = null; try { sessionStorage.removeItem(SESI_KEY); } catch (e) {}
  tampil("login"); swal.fire("Sesi berakhir", "Silakan login kembali.", "info");
}

// ---------------------------------------------------------------- navigasi halaman
const HALAMAN = ["login", "siswa-masuk", "angket", "selesai", "guru"];
function tampil(nama) {
  HALAMAN.forEach((h) => { $("page-" + h).hidden = h !== nama; });
  const guru = nama === "guru";
  $("app-header").hidden = !(guru || nama === "angket");
  $("app-footer").hidden = nama === "login";
  $("hd-logout").hidden = !guru;
  $("hd-role").hidden = !guru;
  if (nama !== "guru") hentikanPantau();
  window.scrollTo(0, 0);
}
function togglePwd() {
  const p = $("login-pass"), ic = $("eye-icon"), tampilkan = p.type === "password";
  p.type = tampilkan ? "text" : "password"; ic.className = tampilkan ? "fa-solid fa-eye-slash" : "fa-solid fa-eye";
}

// =========================================================================
//  GURU: LOGIN
// =========================================================================
async function appLogin() {
  const user = $("login-user").value.trim(), pass = $("login-pass").value;
  if (!user || !pass) return swal.fire("Peringatan", "Username dan password wajib diisi.", "warning");
  swal.fire({ title: "Memeriksa akun...", allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    const j = await api({ action: "login_guru", username: user, password: pass });
    swal.close();
    masukGuru(j.guru);
  } catch (e) { swal.fire("Akses Ditolak", e.message, "error"); }
}

async function pulihkanSesi() {
  let ada = null; try { ada = sessionStorage.getItem(SESI_KEY); } catch (e) {}
  if (!ada) return;
  try { const j = await api({ action: "cek_sesi" }); masukGuru(j.guru); } catch (e) { /* tetap di layar login */ }
}

function masukGuru(guru) {
  S.guru = guru;
  $("hd-user-label").textContent = guru.nama || guru.username;
  tampil("guru");
  gTab("g-kelas");
  $("login-pass").value = "";
  muatKelas();
}

function keluar() {
  S.guru = null; S.hasil = null; S.kelas = "";
  try { sessionStorage.removeItem(SESI_KEY); } catch (e) {}
  tampil("login");
}

// =========================================================================
//  GURU: KELAS & TOKEN
// =========================================================================
function gTab(id) {
  document.querySelectorAll(".gsec").forEach((s) => (s.hidden = s.id !== id));
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("on", t.dataset.tab === id));
  if (id !== "g-pantau") hentikanPantau();
}

async function muatKelas() {
  const grid = $("kelas-grid");
  grid.innerHTML = '<p class="muted">Memuat daftar kelas dari Ruang Data...</p>';
  try {
    const j = await api({ action: "ringkasan", tahun: $("sel-tahun").value || undefined, semester: $("sel-smt").value || undefined });
    S.periode = { tahun: j.tahun, semester: j.semester };
    const st = $("sel-tahun"), tahunDipilih = j.tahun;
    const daftar = j.daftar_tahun.includes(j.tahun) || !j.tahun ? j.daftar_tahun : [j.tahun, ...j.daftar_tahun];
    st.innerHTML = daftar.map((t) => `<option ${t === tahunDipilih ? "selected" : ""}>${esc(t)}</option>`).join("");
    $("sel-smt").value = j.semester;

    if (!j.kelas.length) { grid.innerHTML = '<p class="empty">Belum ada siswa aktif di Ruang Data SOBAT BK.</p>'; return; }
    grid.innerHTML = j.kelas.map(kartuKelas).join("");
  } catch (e) { grid.innerHTML = `<p class="empty">${esc(e.message)}</p>`; }
}

function kartuKelas(k) {
  const kelasAttr = esc(JSON.stringify(k.kelas));
  const status = k.aktif ? ["aktif", "b-aktif", "Aktif"] : k.ada_sesi ? ["tutup", "b-tutup", "Ditutup"] : ["", "b-belum", "Belum dibuka"];
  const persen = k.jumlah ? Math.round((k.sudah / k.jumlah) * 100) : 0;
  return `<div class="card kc ${status[0]}">
    <div class="kc-top"><h3>${esc(k.kelas)}</h3><span class="badge ${status[1]}">${status[2]}</span></div>
    <div class="small muted">${k.jumlah} siswa &middot; <b>${k.sudah}</b> sudah mengisi (${persen}%)</div>
    <div class="progress"><div style="width:${persen}%"></div></div>
    ${k.aktif ? `<div class="token-chip" onclick='besarkanToken(${kelasAttr},"${esc(k.token)}")' title="Klik untuk menampilkan besar"><small>TOKEN KELAS</small>${esc(k.token)}</div>` : ""}
    <div class="kc-act">
      ${k.aktif
        ? `<button class="btn btn-outline btn-sm" onclick='aktifkanKelas(${kelasAttr},true)'><i class="fa-solid fa-arrows-rotate"></i> Ganti Token</button>
           <button class="btn btn-danger btn-sm" onclick='tutupKelas(${kelasAttr})'><i class="fa-solid fa-lock"></i> Tutup</button>`
        : `<button class="btn btn-primary btn-sm" onclick='aktifkanKelas(${kelasAttr},false)'><i class="fa-solid fa-play"></i> Aktifkan</button>`}
    </div>
    <div class="kc-act">
      <button class="btn btn-outline btn-sm" onclick='bukaPantau(${kelasAttr})' ${k.ada_sesi ? "" : "disabled"}><i class="fa-solid fa-list-check"></i> Pantau</button>
      <button class="btn btn-outline btn-sm" onclick='bukaAnalisis(${kelasAttr})' ${k.sudah ? "" : "disabled"}><i class="fa-solid fa-diagram-project"></i> Analisis</button>
    </div>
  </div>`;
}

async function aktifkanKelas(kelas, ganti) {
  if (ganti) {
    const ok = await swal.fire({ title: "Ganti token?", text: "Token lama langsung tidak berlaku. Siswa yang belum masuk harus memakai token baru.", icon: "question", showCancelButton: true, confirmButtonText: "Ya, ganti", cancelButtonText: "Batal" });
    if (!ok.isConfirmed) return;
  }
  try {
    const j = await api({ action: "aktifkan", kelas, tahun: S.periode.tahun, semester: S.periode.semester });
    await muatKelas();
    besarkanToken(kelas, j.token);
  } catch (e) { swal.fire("Gagal", e.message, "error"); }
}
async function tutupKelas(kelas) {
  const ok = await swal.fire({ title: "Tutup angket?", text: `Siswa kelas ${kelas} tidak bisa masuk lagi sampai Anda mengaktifkannya kembali.`, icon: "warning", showCancelButton: true, confirmButtonText: "Ya, tutup", cancelButtonText: "Batal" });
  if (!ok.isConfirmed) return;
  try { await api({ action: "nonaktifkan", kelas, tahun: S.periode.tahun, semester: S.periode.semester }); toast("success", "Angket ditutup"); muatKelas(); }
  catch (e) { swal.fire("Gagal", e.message, "error"); }
}
function besarkanToken(kelas, token) {
  swal.fire({
    title: `Kelas ${esc(kelas)}`,
    html: `<p style="color:#64748b;margin-bottom:10px">Masukkan token ini di halaman Sosiometri</p>
           <div style="font-family:ui-monospace,Menlo,monospace;font-weight:700;font-size:min(4rem,13vw);letter-spacing:.2em;color:#3730a3;padding-left:.2em;white-space:nowrap">${esc(token)}</div>`,
    confirmButtonText: "Tutup", width: 560,
  });
}

// =========================================================================
//  GURU: PANTAU
// =========================================================================
function hentikanPantau() { if (S.timer) { clearInterval(S.timer); S.timer = null; } }

async function bukaPantau(kelas) {
  S.kelas = kelas;
  $("tab-pantau").hidden = false;
  gTab("g-pantau");
  await muatPantau();
  hentikanPantau();
  S.timer = setInterval(() => { if (!$("g-pantau").hidden && !document.hidden) muatPantau(true); }, 30000);
}
// Kembali ke tab/layar ini: segarkan sekali bila halaman Pantau sedang terbuka.
document.addEventListener("visibilitychange", () => { if (!document.hidden && S.timer && !$("g-pantau").hidden) muatPantau(true); });

async function muatPantau(diam) {
  try {
    const j = await api({ action: "pantau", kelas: S.kelas, tahun: S.periode.tahun, semester: S.periode.semester });
    const sudah = j.siswa.filter((s) => s.sudah).length, n = j.siswa.length, persen = n ? Math.round((sudah / n) * 100) : 0;
    $("pt-judul").textContent = `Pantau Kelas ${S.kelas}`;
    $("pt-sub").textContent = `${j.tahun} · Semester ${j.semester} · ${j.aktif ? "Angket aktif" : "Angket ditutup"}`;
    const tk = $("pt-token"); tk.hidden = !j.token;
    if (j.token) { tk.innerHTML = `<small>TOKEN</small>${esc(j.token)}`; tk.onclick = () => besarkanToken(S.kelas, j.token); }
    $("pt-bar").style.width = persen + "%";
    $("pt-prog").textContent = `${sudah} dari ${n} siswa sudah mengisi (${persen}%)`;
    $("pt-tbl").innerHTML = `<thead><tr><th class="c">No</th><th>Nama Siswa</th><th class="c">JK</th><th>Status</th><th>Waktu</th><th></th></tr></thead><tbody>` +
      j.siswa.map((s, i) => `<tr><td class="c">${i + 1}</td><td>${esc(s.nama)}</td><td class="c">${esc(s.jk || "-")}</td>
        <td>${s.sudah ? '<span class="ya"><i class="fa-solid fa-circle-check"></i> Sudah</span>' : '<span class="tdk">Belum</span>'}</td>
        <td class="small muted">${s.waktu ? new Date(s.waktu).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "-"}</td>
        <td>${s.sudah ? `<button class="btn btn-outline btn-sm" onclick='bukaKunci(${esc(JSON.stringify(s.nisn))},${esc(JSON.stringify(s.nama))})'><i class="fa-solid fa-lock-open"></i> Buka Kunci</button>` : ""}</td></tr>`).join("") + "</tbody>";
  } catch (e) { if (!diam) swal.fire("Gagal", e.message, "error"); }
}

async function bukaKunci(nisn, nama) {
  const ok = await swal.fire({ title: "Buka kunci?", text: `Jawaban ${nama} akan DIHAPUS dan ia dapat mengisi ulang.`, icon: "warning", showCancelButton: true, confirmButtonText: "Ya, hapus & buka", cancelButtonText: "Batal" });
  if (!ok.isConfirmed) return;
  try { await api({ action: "buka_kunci", kelas: S.kelas, nisn, tahun: S.periode.tahun, semester: S.periode.semester }); toast("success", "Kunci dibuka"); muatPantau(); }
  catch (e) { swal.fire("Gagal", e.message, "error"); }
}

// =========================================================================
//  GURU: ANALISIS
// =========================================================================
function hitung(siswa, jawaban) {
  const m = {};
  siswa.forEach((s) => { m[s.nisn] = { nisn: s.nisn, name: s.nama, jk: s.jk || "-", choices: [], rejects: [], victimNom: null, helperNom: null, responded: false, pop: 0, rej: 0, vic: 0, hlp: 0, status: [] }; });
  jawaban.forEach((j) => {
    const s = m[j.nisn]; if (!s) return;
    s.responded = true;
    s.choices = (j.pilihan || []).filter((n) => m[n]);
    s.rejects = (j.tolakan || []).filter((n) => m[n]);
    s.victimNom = j.korban && m[j.korban] ? j.korban : null;
    s.helperNom = j.penolong && m[j.penolong] ? j.penolong : null;
  });
  Object.values(m).forEach((s) => {
    s.choices.forEach((t) => m[t].pop++);
    s.rejects.forEach((t) => m[t].rej++);
    if (s.victimNom) m[s.victimNom].vic++;
    if (s.helperNom) m[s.helperNom].hlp++;
  });
  const st = { total: 0, isi: 0, bintang: 0, tertolak: 0, korban: 0, penolong: 0, terisolir: 0 };
  Object.values(m).forEach((s) => {
    st.total++; if (s.responded) st.isi++;
    if (s.pop >= KRITERIA.bintang) { s.status.push("Bintang"); st.bintang++; }
    if (s.pop === 0 && s.rej === 0) { s.status.push("Terisolir"); st.terisolir++; }
    if (s.rej >= KRITERIA.tertolak) { s.status.push("Tertolak"); st.tertolak++; }
    if (s.vic >= KRITERIA.korban) { s.status.push("Korban"); st.korban++; }
    if (s.hlp >= KRITERIA.penolong) { s.status.push("Penolong"); st.penolong++; }
  });
  return { m, list: Object.values(m).sort((a, b) => a.name.localeCompare(b.name, "id")), st };
}
const ipDari = (s, n) => (n > 1 ? ((s.pop / (n - 1)) * 100).toFixed(1) : "0.0");

// Klik = kelompok dari pilihan timbal balik (union-find)
function cariKlik(m) {
  const id = Object.keys(m), p = {}; id.forEach((x) => (p[x] = x));
  const cari = (x) => { while (p[x] !== x) x = p[x]; return x; };
  id.forEach((a) => m[a].choices.forEach((b) => { if (m[b].choices.includes(a)) { const ra = cari(a), rb = cari(b); if (ra !== rb) p[ra] = rb; } }));
  const g = {}; id.forEach((x) => { (g[cari(x)] = g[cari(x)] || []).push(x); });
  return Object.values(g).filter((a) => a.length >= 2).map((a) => a.map((n) => m[n].name).sort((x, y) => x.localeCompare(y, "id")));
}

async function bukaAnalisis(kelas) {
  S.kelas = kelas;
  $("tab-analisis").hidden = false;
  gTab("g-analisis");
  $("an-judul").textContent = `Analisis Kelas ${kelas}`;
  $("an-sub").textContent = "Memuat data...";
  try {
    const j = await api({ action: "hasil", kelas, tahun: S.periode.tahun, semester: S.periode.semester });
    const kp = await api({ action: "identitas_cetak" }).catch(() => ({ kepsek: {}, kota: "" }));
    S.hasil = { ...j, ...hitung(j.siswa, j.jawaban), kepsek: kp.kepsek, kota: kp.kota };
    $("an-sub").textContent = `${j.tahun} · Semester ${j.semester} · ${S.hasil.st.isi} dari ${S.hasil.st.total} siswa sudah mengisi`;
    if (!$("an-tempat").value) $("an-tempat").value = kp.kota || "";
    if (!$("an-tanggal").value) $("an-tanggal").value = new Date().toISOString().slice(0, 10);
    const w = $("an-warn"), belum = S.hasil.st.total - S.hasil.st.isi;
    w.hidden = belum === 0;
    w.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> <b>${belum} siswa belum mengisi.</b> Hasil analisis (terutama status Terisolir) belum final sebelum semua siswa mengisi.`;
    renderAnalisis();
  } catch (e) { swal.fire("Gagal", e.message, "error"); }
}

function renderAnalisis() {
  const { list, st } = S.hasil, n = list.length, nama = (m, id) => (S.hasil.m[id] ? S.hasil.m[id].name : "-");
  $("stat-grid").innerHTML = [
    ["Total Siswa", st.total, "#3730a3"], ["Bintang", st.bintang, "#16a34a"], ["Tertolak", st.tertolak, "#dc2626"],
    ["Korban", st.korban, "#ea580c"], ["Penolong", st.penolong, "#2563eb"], ["Terisolir", st.terisolir, "#6b7280"],
  ].map(([l, v, c]) => `<div class="card stat" style="--c:${c}"><b>${v}</b><span>${l}</span></div>`).join("");

  $("an-tbl").innerHTML = `<thead><tr><th class="c">No</th><th>Nama</th><th class="c">JK</th><th class="c">Mengisi</th><th class="c">Dipilih</th><th class="c">Ditolak</th><th class="c">IP (%)</th><th class="c">Korban</th><th class="c">Penolong</th><th>Status</th></tr></thead><tbody>` +
    list.map((s, i) => `<tr><td class="c">${i + 1}</td><td>${esc(s.name)}</td><td class="c">${esc(s.jk)}</td>
      <td class="c">${s.responded ? '<span class="ya">Ya</span>' : '<span class="tdk">Belum</span>'}</td>
      <td class="c">${s.pop}</td><td class="c">${s.rej}</td><td class="c">${ipDari(s, n)}</td><td class="c">${s.vic}</td><td class="c">${s.hlp}</td>
      <td>${s.status.map((x) => `<span class="st st-${x}">${x}</span>`).join("") || "-"}</td></tr>`).join("") + "</tbody>";

  $("legend").innerHTML = Object.entries(WARNA).map(([k, w]) => `<span><i style="background:${w.bg};border:2px solid ${w.br}"></i>${k}</span>`).join("") +
    '<span><i style="background:#60a5fa"></i>Biasa (laki-laki: kotak, perempuan: bulat)</span>';

  const klik = cariKlik(S.hasil.m);
  $("klik-box").innerHTML = klik.length
    ? klik.map((g, i) => `<div class="klik"><b>Kelompok ${i + 1}</b> (${g.length} siswa): ${g.map(esc).join(", ")}</div>`).join("")
    : '<p class="muted">Belum ada kelompok pertemanan (pilihan timbal balik) pada data ini.</p>';
  S.hasil.klik = klik;
  setTimeout(gambarSosiogram, 60);
}

function bungkusNama(n) {
  const kata = String(n).split(" ");
  if (n.length <= 12 || kata.length < 2) return n;
  let a = "", b = ""; kata.forEach((k) => { if ((a + " " + k).trim().length <= Math.ceil(n.length / 2)) a = (a + " " + k).trim(); else b = (b + " " + k).trim(); });
  return b ? a + "\n" + b : a;
}

function gambarSosiogram() {
  if (!S.hasil || !window.vis) return;
  const { list, m } = S.hasil, nodes = [], edges = [];
  list.forEach((s) => {
    let bg = s.jk === "P" ? "#f472b6" : "#60a5fa", br = "#ffffff", ukuran = 18 + s.pop * 3;
    const pakai = ["Korban", "Penolong", "Bintang", "Tertolak", "Terisolir"].find((x) => s.status.includes(x));
    if (pakai) { bg = WARNA[pakai].bg; br = WARNA[pakai].br; }
    nodes.push({ id: s.nisn, label: bungkusNama(s.name), shape: s.jk === "L" ? "square" : "dot", size: Math.min(ukuran, 44), borderWidth: 3,
      color: { background: bg, border: br }, font: { size: window.innerWidth < 600 ? 11 : 13, face: "Poppins, Arial", color: "#111827", strokeWidth: 4, strokeColor: "#ffffff", vadjust: -2 }, shadow: true });
    s.choices.forEach((t) => edges.push({ from: s.nisn, to: t, arrows: { to: { enabled: true, scaleFactor: 0.7 } }, color: { color: "#94a3b8", opacity: 0.9 }, width: 1.6 }));
    if (s.helperNom) edges.push({ from: s.nisn, to: s.helperNom, arrows: { to: { enabled: true, scaleFactor: 0.8 } }, color: { color: "#2563eb" }, dashes: true, width: 2 });
  });
  if (S.net) { S.net.destroy(); S.net = null; }
  S.net = new vis.Network($("network"), { nodes: new vis.DataSet(nodes), edges: new vis.DataSet(edges) }, {
    physics: { barnesHut: { gravitationalConstant: -7000, centralGravity: 0.6, springLength: 110, springConstant: 0.05, damping: 0.3, avoidOverlap: 1 }, stabilization: { iterations: 400 } },
    layout: { improvedLayout: true, randomSeed: Math.floor(Math.random() * 9999) },
    interaction: { zoomView: true, dragView: true, hover: true }, edges: { smooth: { type: "continuous" } },
  });
  S.net.once("stabilizationIterationsDone", () => { S.net.setOptions({ physics: false }); S.net.fit(); });
}
function acakSosiogram() { gambarSosiogram(); toast("success", "Posisi diacak ulang"); }

// =========================================================================
//  SISWA
// =========================================================================
const SW = { kelas: "", token: "", nisn: "", nama: "", daftar: [] };

function langkah(n) {
  ["step-kelas", "step-token", "step-nama"].forEach((id, i) => ($(id).hidden = i !== n));
  document.querySelectorAll("#steps .dot").forEach((d, i) => d.classList.toggle("on", i <= n));
}

async function mulaiSiswa() {
  Object.assign(SW, { kelas: "", token: "", nisn: "", nama: "", daftar: [] });
  tampil("siswa-masuk"); langkah(0);
  const box = $("kelas-pilih"); box.innerHTML = '<p class="muted">Memuat...</p>'; $("kelas-kosong").hidden = true;
  try {
    const j = await api({ action: "kelas_aktif" });
    box.innerHTML = "";
    $("kelas-kosong").hidden = j.kelas.length > 0;
    j.kelas.forEach((k) => { const b = document.createElement("button"); b.className = "chip"; b.textContent = k; b.onclick = () => pilihKelas(k); box.appendChild(b); });
  } catch (e) { box.innerHTML = ""; swal.fire("Gagal", e.message, "error"); }
}
function pilihKelas(k) { SW.kelas = k; $("tk-kelas").textContent = k; $("in-token").value = ""; langkah(1); setTimeout(() => $("in-token").focus(), 50); }
function batalSiswa() { tampil("login"); }

async function cekToken() {
  const t = $("in-token").value.trim().toUpperCase();
  if (t.length !== 6) return swal.fire("Token belum lengkap", "Token terdiri dari 6 karakter.", "warning");
  try {
    const j = await api({ action: "buka_kelas", kelas: SW.kelas, token: t });
    SW.token = t; SW.daftar = j.siswa;
    $("in-nama").innerHTML = '<option value="">-- Pilih namamu --</option>' +
      j.siswa.map((s) => `<option value="${esc(s.nisn)}" ${s.sudah ? "disabled" : ""}>${esc(s.nama)}${s.sudah ? " (sudah mengisi)" : ""}</option>`).join("");
    langkah(2);
  } catch (e) { swal.fire("Akses Ditolak", e.message, "error"); $("in-token").select(); }
}

const QID = ["q-pil1", "q-pil2", "q-pil3", "q-tol1", "q-tol2"];   // saling eksklusif
function mulaiAngket() {
  const nisn = $("in-nama").value;
  if (!nisn) return swal.fire("Pilih namamu", "Silakan pilih namamu terlebih dahulu.", "warning");
  const me = SW.daftar.find((s) => s.nisn === nisn);
  SW.nisn = nisn; SW.nama = me.nama;
  $("ak-nama").textContent = me.nama; $("ak-kelas").textContent = "Kelas " + SW.kelas;
  const teman = SW.daftar.filter((s) => s.nisn !== nisn);
  const opsi = (kosong) => `<option value="">${kosong}</option>` + teman.map((s) => `<option value="${esc(s.nisn)}">${esc(s.nama)}</option>`).join("");
  ["q-pil1"].forEach((id) => ($(id).innerHTML = opsi("-- Pilih teman --")));
  ["q-pil2", "q-pil3", "q-tol1", "q-tol2"].forEach((id) => ($(id).innerHTML = opsi("-- Kosongkan jika belum ada --")));
  ["q-kor", "q-pen"].forEach((id) => ($(id).innerHTML = opsi("-- Tidak ada / tidak tahu --")));
  document.querySelectorAll("#form-angket select").forEach((s) => { s.classList.remove("err"); s.onchange = segarkanAngket; });
  tampil("angket"); segarkanAngket();
}

function segarkanAngket() {
  const dipakai = QID.map((id) => $(id).value);
  QID.forEach((id, i) => {
    const lain = new Set(dipakai.filter((v, j) => v && j !== i));
    [...$(id).options].forEach((o) => { o.disabled = !!o.value && lain.has(o.value); });
  });
  $("q-pil1").classList.remove("err");
  const terisi = ["q-pil1", "q-pil2", "q-pil3", "q-tol1", "q-tol2", "q-kor", "q-pen"].filter((id) => $(id).value).length;
  $("ak-bar").style.width = Math.round((terisi / 7) * 100) + "%";
  $("ak-progress").textContent = $("q-pil1").value ? "Pertanyaan wajib sudah terisi. Periksa kembali sebelum mengirim." : "Pilihan 1 pada pertanyaan nomor 1 wajib diisi.";
}

async function kirim(ev) {
  ev.preventDefault();
  if (!$("q-pil1").value) {
    $("q-pil1").classList.add("err"); $("q-pil1").scrollIntoView({ behavior: "smooth", block: "center" });
    swal.fire("Belum lengkap", "Pilihan 1 pada pertanyaan nomor 1 wajib diisi.", "warning"); return false;
  }
  const ok = await swal.fire({ title: "Kirim jawaban?", text: "Setelah dikirim, jawaban tidak dapat diubah.", icon: "question", showCancelButton: true, confirmButtonText: "Ya, kirim", cancelButtonText: "Periksa lagi" });
  if (!ok.isConfirmed) return false;
  const v = (id) => $(id).value;
  try {
    await api({ action: "kirim_jawaban", kelas: SW.kelas, token: SW.token, nisn: SW.nisn,
      pilihan: [v("q-pil1"), v("q-pil2"), v("q-pil3")].filter(Boolean), tolakan: [v("q-tol1"), v("q-tol2")].filter(Boolean),
      korban: v("q-kor"), penolong: v("q-pen") });
    tampil("selesai");
  } catch (e) { swal.fire("Gagal mengirim", e.message, "error"); }
  return false;
}
async function batalAngket() {
  const ok = await swal.fire({ title: "Batalkan pengisian?", text: "Jawaban yang sudah kamu pilih belum tersimpan.", icon: "warning", showCancelButton: true, confirmButtonText: "Ya, batal", cancelButtonText: "Lanjut mengisi" });
  if (ok.isConfirmed) { Object.assign(SW, { kelas: "", token: "", nisn: "", nama: "", daftar: [] }); tampil("login"); }
}
function selesaiSiswa() { Object.assign(SW, { kelas: "", token: "", nisn: "", nama: "", daftar: [] }); tampil("login"); }

// =========================================================================
//  PDF LAPORAN (kop sekolah + cover)
// =========================================================================
async function keDataUrl(url) {
  if (!url) return null;
  const muat = (src, cors) => new Promise((res) => {
    const im = new Image(); if (cors) im.crossOrigin = "anonymous";
    im.onload = () => { try { const c = document.createElement("canvas"); c.width = im.naturalWidth || 200; c.height = im.naturalHeight || 200; c.getContext("2d").drawImage(im, 0, 0); res(c.toDataURL("image/png")); } catch (e) { res(null); } };
    im.onerror = () => res(null); im.src = src;
  });
  if (url.startsWith("data:")) return muat(url, false);
  return muat(url, true);
}
const tglIndo = (iso) => { try { return new Date(iso + "T00:00:00").toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }); } catch (e) { return iso; } };

async function cetakLaporan() {
  if (!S.hasil) return;
  swal.fire({ title: "Menyusun laporan...", text: "Mohon tunggu.", allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try { await bangunPdf(); swal.close(); }
  catch (e) { console.error(e); swal.fire("Gagal", "Laporan tidak dapat dibuat: " + e.message, "error"); }
}

async function bangunPdf() {
  const { jsPDF } = window.jspdf, H = S.hasil, I = window.SUPERAPP_IDENTITAS || {};
  const FONT = window.SUPERAPP_FONT || "helvetica";
  const W = 330, T = 215, M = 15, R = W - M, CX = W / 2;
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: [W, T] });
  const list = H.list, n = list.length, st = H.st, m = H.m;
  const nm = (id) => (m[id] ? m[id].name : "-");
  const guru = (S.guru && S.guru.nama) || "-", nipGuru = (S.guru && S.guru.nip) || "";
  // Label nomor mengikuti Ruang Data (NIP / NI PPPK / NIY / NUPTK), sama seperti aplikasi lain.
  const statusGuru = (S.guru && S.guru.status_id) || (typeof SUPERAPP_STATUS_SAYA === "function" ? SUPERAPP_STATUS_SAYA(nipGuru) : "NIP");
  const noGuru = SUPERAPP_NOID(statusGuru, nipGuru);
  const kepsek = H.kepsek || {};
  const noKepsek = SUPERAPP_NOID(I.status_kepsek || kepsek.status_id, kepsek.id);
  const jabatanKepsek = (I.jabatan_kepsek || I.jenis_kepala) ? SUPERAPP_JABATAN() : (kepsek.jabatan || SUPERAPP_JABATAN());
  const tempat = $("an-tempat").value.trim() || "Tempat", tanggal = $("an-tanggal").value ? tglIndo($("an-tanggal").value) : "...................";
  const adaKepsek = $("an-kepsek").checked && kepsek.nama;
  const kelas = H.kelas, periode = `${H.tahun} - Semester ${H.semester}`;
  const sekolah = String(I.nama || "NAMA SEKOLAH");

  const [logoKiri, logoKanan] = await Promise.all([keDataUrl(I.logo_kiri), keDataUrl(I.logo_kanan)]);
  const logos = (y, ukuran) => {
    if (logoKiri) try { doc.addImage(logoKiri, "PNG", M, y, ukuran, ukuran); } catch (e) {}
    if (logoKanan) try { doc.addImage(logoKanan, "PNG", R - ukuran, y, ukuran, ukuran); } catch (e) {}
  };
  const daftarNama = (tipe) => list.filter((s) => s.status.includes(tipe)).map((s) => s.name).join(", ") || "-";
  const judul = (t, y) => { doc.setFont(FONT, "bold"); doc.setFontSize(12); doc.setTextColor(0); doc.text(t, M, y); };
  const sub = (t, y) => { doc.setFont(FONT, "bold"); doc.setFontSize(11); doc.setTextColor(0); doc.text(t, M, y); };
  const catatan = (t, y, w) => { doc.setFont(FONT, "italic"); doc.setFontSize(8.5); doc.setTextColor(100); doc.text(doc.splitTextToSize(t, w || 300), M, y); doc.setTextColor(0); };
  const baru = () => doc.addPage([W, T], "landscape");
  const gridStyle = { font: FONT, fontSize: 9, cellPadding: 2, lineColor: [0, 0, 0], lineWidth: 0.1, textColor: [0, 0, 0] };

  // ------------------------------------------------ KOP (sama di sampul dan halaman 2; pusat = tengah kertas)
  const gambarKop = () => {
    doc.setTextColor(0); doc.setDrawColor(0); doc.setFillColor(255, 255, 255);
    let yk;
    if (typeof window.SUPERAPP_KOP === "function") {
      logos(8, 24);
      yk = window.SUPERAPP_KOP(doc, { pemerintah: I.header1, instansi: I.header2, header3: I.header3, nama: I.nama, judul_bk: I.judul_bk, alamat: I.alamat, alamat2: I.alamat2, logo_kiri: logoKiri, logo_kanan: logoKanan }, CX);
    } else { doc.setFont(FONT, "bold"); doc.setFontSize(14); doc.text(sekolah.toUpperCase(), CX, 16, { align: "center" }); yk = 26; }
    doc.setLineWidth(0.7); doc.line(M, yk, R, yk); doc.setLineWidth(0.2); doc.line(M, yk + 1.3, R, yk + 1.3);
    return yk;
  };

  // ------------------------------------------------ COVER (putih, kop lengkap beralamat)
  gambarKop();
  doc.setTextColor(55, 48, 163); doc.setFont(FONT, "bold"); doc.setFontSize(34);
  doc.text("LAPORAN HASIL", CX, 95, { align: "center" }); doc.text("ANALISIS SOSIOMETRI", CX, 110, { align: "center" });
  doc.setDrawColor(245, 158, 11); doc.setLineWidth(1.2); doc.line(CX - 45, 118, CX + 45, 118);
  doc.setTextColor(30, 41, 59); doc.setFontSize(20); doc.text(`KELAS ${String(kelas).toUpperCase()}`, CX, 135, { align: "center" });
  doc.setFont(FONT, "normal"); doc.setFontSize(14); doc.text(`Tahun Pelajaran ${periode}`, CX, 145, { align: "center" });
  doc.setFontSize(11); doc.setTextColor(100, 116, 139);
  doc.text("Layanan Bimbingan dan Konseling", CX, 156, { align: "center" });
  doc.setTextColor(30, 41, 59); doc.setFont(FONT, "bold"); doc.setFontSize(11); doc.text("Disusun oleh:", CX, 178, { align: "center" });
  doc.setFontSize(13); doc.text(guru, CX, 185, { align: "center" });
  doc.setFont(FONT, "normal"); doc.setFontSize(10.5); doc.text(noGuru, CX, 191, { align: "center" });

  // ------------------------------------------------ HALAMAN 2: KOP + RINGKASAN
  baru();
  let y = gambarKop();
  y += 9;
  doc.setTextColor(0); doc.setFont(FONT, "bold"); doc.setFontSize(14); doc.text("LAPORAN ANALISIS SOSIOMETRI", CX, y, { align: "center" });
  doc.setFont(FONT, "normal"); doc.setFontSize(10);
  doc.text(`Kelas: ${kelas}  |  ${periode}  |  Guru BK: ${guru}  |  ${noGuru}`, CX, y + 6, { align: "center" });
  y += 12;

  doc.autoTable({
    head: [["TOTAL SISWA", "SUDAH MENGISI", "BINTANG", "TERTOLAK", "KORBAN", "PENOLONG", "TERISOLIR"]],
    body: [[st.total, st.isi, st.bintang, st.tertolak, st.korban, st.penolong, st.terisolir]], startY: y, theme: "plain",
    styles: { font: FONT, fontSize: 10, halign: "center", cellPadding: 3, lineColor: [0, 0, 0], lineWidth: 0.1 }, headStyles: { fillColor: [240, 240, 240], fontStyle: "bold" }, margin: { left: M, right: M },
  });
  y = doc.lastAutoTable.finalY + 10; judul("ANALISIS DESKRIPTIF & REKOMENDASI", y); y += 4;
  doc.autoTable({
    body: [
      ["KORBAN", `Siswa: ${daftarNama("Korban")}\n> Perlu pendekatan personal dan observasi lanjutan oleh guru BK/wali kelas.`],
      ["TERTOLAK", `Siswa: ${daftarNama("Tertolak")}\n> Perlu bimbingan kelompok untuk melatih keterampilan sosial dan penguatan konsep diri.`],
      ["TERISOLIR", `Siswa: ${daftarNama("Terisolir")}\n> Perlu dilibatkan aktif dalam kegiatan kelompok kelas secara terstruktur.`],
      ["BINTANG", `Siswa: ${daftarNama("Bintang")}\n> Berpotensi diberdayakan sebagai tutor sebaya/peer counselor.`],
      ["PENOLONG", `Siswa: ${daftarNama("Penolong")}\n> Dapat dilibatkan mendampingi siswa yang terisolir atau menjadi korban.`],
    ], startY: y, theme: "grid", styles: { ...gridStyle, fontSize: 10, cellPadding: 4, valign: "middle" },
    columnStyles: { 0: { cellWidth: 45, fontStyle: "bold", fillColor: [245, 245, 245] }, 1: { cellWidth: 255 } }, margin: { left: M, right: M },
  });

  // ------------------------------------------------ TABULASI + IP
  baru(); y = 18; judul("TABULASI DATA LENGKAP & INDEKS POPULARITAS SOSIAL", y); y += 5;
  doc.autoTable({
    head: [["No", "Nama Siswa", "JK", "Pilihan", "Tolakan", "Dipilih", "Ditolak", "IP (%)", "Status"]],
    body: list.map((s, i) => [i + 1, s.name, s.jk, s.choices.map(nm).join(", ") || "-", s.rejects.map(nm).join(", ") || "-", s.pop, s.rej, ipDari(s, n) + "%", s.status.join(", ") || "-"]),
    startY: y, theme: "grid", styles: gridStyle, margin: { left: M, right: M },
    headStyles: { fillColor: [230, 230, 230], textColor: 0, fontStyle: "bold", halign: "center" },
    columnStyles: { 0: { halign: "center", cellWidth: 10 }, 2: { halign: "center", cellWidth: 10 }, 5: { halign: "center", cellWidth: 17 }, 6: { halign: "center", cellWidth: 17 }, 7: { halign: "center", cellWidth: 18 } },
  });
  catatan("Keterangan: Indeks Popularitas Sosial (IP) = (jumlah pilihan diterima / (N-1)) x 100%. Semakin tinggi IP, semakin tinggi penerimaan sosial siswa dalam kelompok.", doc.lastAutoTable.finalY + 6);

  // ------------------------------------------------ ANALISIS TAMBAHAN
  baru(); y = 18; judul("ANALISIS TAMBAHAN", y); y += 7; sub("A. Peringkat Nominasi Tertinggi", y); y += 5;
  const top = (kunci, maks) => [...list].filter((s) => s[kunci] > 0).sort((a, b) => b[kunci] - a[kunci]).slice(0, maks).map((s, i) => [i + 1, s.name, s[kunci]]);
  const tabelTop = (head, data, warnaFill, warnaTeks, left) => doc.autoTable({
    head: [head], body: data.length ? data : [["-", "Tidak ada data", "-"]], startY: y, theme: "grid", styles: gridStyle,
    headStyles: { fillColor: warnaFill, textColor: warnaTeks, fontStyle: "bold" }, columnStyles: { 0: { halign: "center", cellWidth: 10 }, 2: { halign: "center", cellWidth: 16 } }, margin: { left }, tableWidth: 140,
    didParseCell: (d) => { if (d.section === "head" && (d.column.index === 0 || d.column.index === 2)) d.cell.styles.halign = "center"; },
  });
  tabelTop(["No", "Siswa Paling Banyak Dipilih (Bintang)", "Jml"], top("pop", 5), [220, 252, 231], [21, 128, 61], M);
  const yKiri = doc.lastAutoTable.finalY;
  tabelTop(["No", "Siswa Paling Banyak Ditolak (Tertolak)", "Jml"], top("rej", 5), [254, 226, 226], [185, 28, 28], 170);
  y = Math.max(yKiri, doc.lastAutoTable.finalY) + 10;

  sub("B. Analisis Berdasarkan Jenis Kelamin", y); y += 5;
  const baris = (g, lbl) => { const f = list.filter((s) => s.jk === g), c = (t) => f.filter((s) => s.status.includes(t)).length; return [lbl, f.length, c("Bintang"), c("Tertolak"), c("Korban"), c("Penolong"), c("Terisolir")]; };
  const gL = baris("L", "Laki-laki"), gP = baris("P", "Perempuan");
  doc.autoTable({ head: [["Jenis Kelamin", "Jumlah", "Bintang", "Tertolak", "Korban", "Penolong", "Terisolir"]], body: [gL, gP], startY: y, theme: "grid",
    styles: { ...gridStyle, halign: "center", cellPadding: 2.5 }, headStyles: { fillColor: [230, 230, 230], textColor: 0, fontStyle: "bold" }, columnStyles: { 0: { halign: "left", fontStyle: "bold" } }, margin: { left: M, right: M } });
  y = doc.lastAutoTable.finalY + 10;

  if (y + 40 > 200) { baru(); y = 18; }
  sub("C. Identifikasi Klik (Kelompok Akrab)", y); y += 5;
  catatan("Klik terbentuk dari rangkaian pilihan timbal balik (mutual choice) antar siswa yang saling memilih.", y); y += 5;
  const klik = H.klik || [];
  if (klik.length) doc.autoTable({ head: [["Kelompok", "Anggota", "Jml"]], body: klik.map((g, i) => [`Kelompok ${i + 1}`, g.join(", "), g.length]), startY: y, theme: "grid", styles: { ...gridStyle, cellPadding: 2.5 },
    headStyles: { fillColor: [224, 231, 255], textColor: [67, 56, 202], fontStyle: "bold" }, columnStyles: { 0: { cellWidth: 35, fontStyle: "bold" }, 2: { halign: "center", cellWidth: 20 } }, margin: { left: M, right: M },
    didParseCell: (d) => { if (d.section === "head" && d.column.index === 2) d.cell.styles.halign = "center"; } });
  else { doc.setFont(FONT, "normal"); doc.setFontSize(9); doc.text("Tidak ditemukan klik yang cukup kuat pada data ini.", M, y); }

  // ------------------------------------------------ NOMINASI KORBAN & PENOLONG
  baru(); y = 18; judul("DATA NOMINASI KORBAN & PENOLONG (DETEKSI AWAL PERUNDUNGAN)", y); y += 5;
  catatan("Data bersifat opsional dan hanya indikator awal untuk observasi serta konfirmasi lanjutan oleh guru BK/wali kelas, bukan vonis final.", y); y += 7;
  sub("A. Peringkat Siswa Paling Sering Dinominasikan", y); y += 5;
  tabelTop(["No", "Dinominasikan sebagai Korban", "Jml"], top("vic", 10), [255, 237, 213], [194, 65, 12], M);
  const yK = doc.lastAutoTable.finalY;
  tabelTop(["No", "Dinominasikan sebagai Penolong", "Jml"], top("hlp", 10), [219, 234, 254], [29, 78, 216], 170);
  y = Math.max(yK, doc.lastAutoTable.finalY) + 10;
  if (y + 30 > 200) { baru(); y = 18; }
  sub("B. Detail Nominasi per Siswa (Sumber Data)", y); y += 5;
  doc.autoTable({ head: [["No", "Nama Siswa (Pemberi Nominasi)", "Menominasikan sebagai Korban", "Menominasikan sebagai Penolong"]],
    body: list.map((s, i) => [i + 1, s.name, s.victimNom ? nm(s.victimNom) : "-", s.helperNom ? nm(s.helperNom) : "-"]), startY: y, theme: "grid", styles: gridStyle,
    headStyles: { fillColor: [230, 230, 230], textColor: 0, fontStyle: "bold", halign: "center" }, columnStyles: { 0: { halign: "center", cellWidth: 12 }, 2: { halign: "center" }, 3: { halign: "center" } }, margin: { left: M, right: M } });

  // ------------------------------------------------ SOSIOMATRIKS
  baru(); y = 18; judul("MATRIKS SOSIOMETRI (SOSIOMATRIKS)", y); y += 5;
  catatan("Baris = siswa pemberi nominasi, kolom = siswa penerima nominasi.", y); y += 4;
  doc.autoTable({
    head: [["No", "Nama", ...list.map((s, i) => String(i + 1))]],
    body: list.map((s, i) => [String(i + 1), s.name, ...list.map((t) => (s.nisn === t.nisn ? "—" : s.choices.includes(t.nisn) ? "+" : s.rejects.includes(t.nisn) ? "-" : ""))]),
    startY: y, theme: "grid", styles: { ...gridStyle, fontSize: n > 35 ? 5 : n > 22 ? 6 : 7, cellPadding: 1, halign: "center" },
    headStyles: { fillColor: [230, 230, 230], textColor: 0, fontStyle: "bold" }, columnStyles: { 0: { cellWidth: 8, fillColor: [245, 245, 245] }, 1: { cellWidth: 38, halign: "left", fontStyle: "bold", fillColor: [245, 245, 245] } }, margin: { left: M, right: M },
  });
  catatan("Keterangan: (+) memilih, (-) menolak, (—) diri sendiri. Nomor kolom sesuai kolom No pada tabel.", doc.lastAutoTable.finalY + 6);

  // ------------------------------------------------ SOSIOGRAM
  baru(); doc.setFont(FONT, "bold"); doc.setFontSize(14); doc.setTextColor(0); doc.text("LAMPIRAN: VISUALISASI SOSIOGRAM", M, 12);
  doc.setFont(FONT, "normal"); doc.setFontSize(9.5);
  doc.text(`Kelas ${kelas}  |  Laki-laki = kotak, Perempuan = bulat  |  Hijau = Bintang, Merah = Tertolak, Oranye = Korban, Biru tua = Penolong, Abu = Terisolir`, M, 18);
  if (S.net) {
    const box = $("network");
    S.net.setSize("1600px", "920px");
    await new Promise((r) => setTimeout(r, 500));
    S.net.redraw(); S.net.fit({ animation: false });
    await new Promise((r) => setTimeout(r, 700));
    const canvas = box.querySelector("canvas");
    if (canvas) {
      const c2 = document.createElement("canvas"); c2.width = canvas.width; c2.height = canvas.height;
      const x = c2.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c2.width, c2.height); x.drawImage(canvas, 0, 0);
      const img = c2.toDataURL("image/jpeg", 0.8), p = doc.getImageProperties(img);
      const ah = Math.min((p.height * (W - 4)) / p.width, T - 28), aw = (ah * p.width) / p.height;
      doc.addImage(img, "JPEG", (W - aw) / 2, 23, aw, ah);
    }
    S.net.setSize("100%", "100%"); S.net.redraw(); S.net.fit({ animation: false });
  }

  // ------------------------------------------------ PROFIL SOSIAL KELAS
  baru(); doc.setFillColor(248, 250, 252); doc.rect(0, 0, W, 30, "F");
  doc.setFontSize(18); doc.setFont(FONT, "bold"); doc.setTextColor(30, 41, 59); doc.text("PROFIL SOSIAL KELAS", CX, 15, { align: "center" });
  doc.setFontSize(10); doc.setFont(FONT, "italic"); doc.setTextColor(100, 116, 139);
  doc.text("Gambaran umum kondisi sosial kelas berdasarkan hasil analisis sosiometri.", CX, 22, { align: "center" });
  doc.setDrawColor(203, 213, 225); doc.setLineWidth(0.3); doc.line(M, 30, R, 30);
  let cy = 42; doc.setTextColor(0); doc.setFont(FONT, "normal"); doc.setFontSize(11);
  const tglSingkat = $("an-tanggal").value ? tglIndo($("an-tanggal").value) : "[tanggal]";
  doc.text(doc.splitTextToSize(`Kelas ${kelas} beranggotakan ${n} siswa, dan ${st.isi} di antaranya telah mengisi instrumen sosiometri (${tglSingkat}). Secara umum, pola interaksi sosial kelas menunjukkan sejumlah kekuatan yang dapat dikembangkan, di samping beberapa kondisi yang perlu mendapat perhatian.`, 300), M, cy);
  cy += 16;
  const cw = 145, rx = M + cw + 10, pct = (a) => (n ? ((a / n) * 100).toFixed(1) : "0.0");
  doc.setFillColor(220, 252, 231); doc.rect(M, cy, cw, 10, "F"); doc.setFillColor(254, 226, 226); doc.rect(rx, cy, cw, 10, "F");
  doc.setFont(FONT, "bold"); doc.setFontSize(12);
  doc.setTextColor(21, 128, 61); doc.text("KEKUATAN & POTENSI POSITIF", M + 5, cy + 7); doc.setTextColor(185, 28, 28); doc.text("HAL YANG PERLU DIPERHATIKAN", rx + 5, cy + 7);
  cy += 16; doc.setTextColor(0); doc.setFont(FONT, "normal"); doc.setFontSize(10.5);

  const kiri = [], kanan = [];
  kiri.push(st.bintang > 0 ? `Sebanyak ${st.bintang} siswa (${pct(st.bintang)}%) teridentifikasi sebagai Bintang dengan Indeks Popularitas Sosial tinggi. Posisi sosial ini dapat diberdayakan sebagai tutor sebaya maupun penggerak kegiatan kelas.`
    : "Tidak ditemukan siswa dengan dominasi sosial tunggal (Bintang). Pola kepemimpinan tersebar merata sehingga relatif tidak ada kesenjangan pengaruh sosial yang mencolok.");
  if (st.penolong > 0) kiri.push(`Terdapat ${st.penolong} siswa berperan sebagai Penolong, yaitu dinominasikan teman sebagai pihak yang suka membantu. Keberadaan mereka menjadi faktor pelindung (protective factor) bagi siswa yang terisolir atau menjadi korban.`);
  if (klik.length) kiri.push(`Teridentifikasi ${klik.length} klik (kelompok akrab) dari pilihan timbal balik, rata-rata ${(klik.reduce((a, g) => a + g.length, 0) / klik.length).toFixed(1)} siswa per kelompok. Struktur ini menunjukkan ikatan sosial yang cukup kuat pada sebagian siswa.`);
  kiri.push(`Tingkat partisipasi sosial kelas sebesar ${pct(n - st.terisolir)}%, yaitu proporsi siswa yang terhubung secara sosial (dipilih atau ditolak oleh teman).`);
  const posL = gL[2] + gL[5], posP = gP[2] + gP[5];
  kiri.push(`Berdasarkan jenis kelamin, siswa laki-laki menyumbang ${posL} peran positif (Bintang/Penolong) dan siswa perempuan ${posP} peran positif. Sebaran ini dapat menjadi rujukan komposisi kelompok yang seimbang.`);

  if (st.korban > 0) kanan.push(`Sebanyak ${st.korban} siswa (${pct(st.korban)}%) disebut sebagai Korban oleh beberapa teman, yaitu siswa yang cenderung diganggu atau dijauhi. Kondisi ini memerlukan observasi dan pendampingan segera.`);
  if (st.tertolak > 0) kanan.push(`Sebanyak ${st.tertolak} siswa mengalami penolakan aktif (Tertolak). Pola penolakan berulang berpotensi memengaruhi rasa percaya diri dan motivasi belajar bila tidak segera ditindaklanjuti.`);
  if (st.terisolir > 0) kanan.push(`Sebanyak ${st.terisolir} siswa (${pct(st.terisolir)}%) tidak memiliki keterhubungan sosial sama sekali (tidak dipilih dan tidak ditolak). Mereka berisiko mengalami kesulitan adaptasi sosial bila tidak difasilitasi.`);
  if (klik.length > 1) kanan.push("Terbentuknya lebih dari satu klik berpotensi menciptakan sekat sosial (in-group/out-group) bila tidak diimbangi kegiatan lintas kelompok.");
  if (st.total > st.isi) kanan.push(`${st.total - st.isi} siswa belum mengisi angket sehingga hasil belum sepenuhnya menggambarkan kondisi kelas.`);
  if (!kanan.length) kanan.push("Tidak ditemukan indikator penolakan berat maupun kerentanan sosial yang signifikan. Pemantauan berkala tetap diperlukan untuk menjaga stabilitas relasi sosial antarsiswa.");

  const kolom = (arr, x, y0) => { let yy = y0; arr.forEach((t, i) => { const L = doc.splitTextToSize(t, cw - 8); doc.setFont(FONT, "normal"); doc.text(`${i + 1}.`, x, yy); doc.text(L, x + 6, yy); yy += L.length * 4.8 + 3; }); };
  kolom(kiri, M, cy); kolom(kanan, rx, cy);

  // ------------------------------------------------ SARAN + TTD
  baru(); let ny = 20;
  doc.setFillColor(241, 245, 249); doc.rect(M, ny, 300, 10, "F"); doc.setFont(FONT, "bold"); doc.setFontSize(12); doc.setTextColor(51, 65, 85); doc.text("SARAN & LANGKAH TINDAK LANJUT", M + 5, ny + 7);
  ny += 16; doc.setTextColor(0); doc.setFontSize(11);
  [
    "Melakukan rotasi tempat duduk secara berkala dengan memasangkan siswa yang terisolir bersama siswa berperan Penolong, untuk menciptakan peluang interaksi yang terstruktur.",
    "Menentukan anggota kelompok tugas secara terarah oleh guru, bukan pilihan bebas siswa, untuk mencegah dominasi klik tertentu dan mendorong interaksi lintas kelompok.",
    "Menjadwalkan konseling individual bagi siswa Tertolak dengan fokus penguatan konsep diri dan keterampilan sosial dasar.",
    "Melakukan observasi berkala serta komunikasi terbuka dengan siswa yang berstatus Korban, termasuk melibatkan wali kelas dan orang tua/wali bila diperlukan.",
    "Memberdayakan siswa Bintang dan Penolong sebagai peer counselor atau duta anti-perundungan untuk memperkuat iklim sosial kelas yang suportif.",
    "Merancang kegiatan kolaboratif lintas kelompok, misalnya proyek kelas atau permainan tim campuran, untuk memperluas jejaring sosial siswa.",
    "Melakukan asesmen ulang sosiometri pada semester berikutnya untuk memantau perkembangan dinamika sosial kelas.",
  ].forEach((t, i) => {
    const L = doc.splitTextToSize(t, 293), h = L.length * 5 + 4;
    if (ny + h > 195) { baru(); ny = 20; }
    doc.setFont(FONT, "normal"); doc.text(`${i + 1}.`, M, ny); doc.text(L, 22, ny); ny += h;
  });
  if (ny + 48 > 205) { baru(); ny = 30; } else ny += 14;
  const xL = 70, xR = 250;
  doc.setFont(FONT, "normal"); doc.setFontSize(10.5);
  doc.text(`${tempat}, ${tanggal}`, xR, ny, { align: "center" });
  if (adaKepsek) {
    doc.text("Mengetahui,", xL, ny, { align: "center" }); doc.text(jabatanKepsek + ",", xL, ny + 5, { align: "center" });
    doc.setFont(FONT, "bold"); doc.text(kepsek.nama, xL, ny + 30, { align: "center" });
    doc.setFont(FONT, "normal"); doc.text(noKepsek, xL, ny + 36, { align: "center" });
  }
  doc.text("Guru Bimbingan dan Konseling,", xR, ny + 5, { align: "center" });
  doc.setFont(FONT, "bold"); doc.text(guru, xR, ny + 30, { align: "center" });
  doc.setFont(FONT, "normal"); doc.text(noGuru, xR, ny + 36, { align: "center" });

  bukaPdf(doc.output("blob"), `Laporan_Sosiometri_${String(kelas).replace(/[^\w.-]+/g, "_")}.pdf`);
}

// Dibuka di tab baru (sama seperti AUM, Biodata, Evaluasi, SIAP BK). Bila pop-up diblokir peramban/HP, PDF diunduh.
function bukaPdf(blob, nama) {
  const url = URL.createObjectURL(blob);
  let w = null;
  try { w = window.open(url, "_blank"); } catch (e) {}
  if (!w) {
    const a = document.createElement("a"); a.href = url; a.download = nama;
    document.body.appendChild(a); a.click(); a.remove();
  }
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}

// =========================================================================
document.addEventListener("DOMContentLoaded", () => {
  $("login-pass").addEventListener("keydown", (e) => { if (e.key === "Enter") appLogin(); });
  $("login-user").addEventListener("keydown", (e) => { if (e.key === "Enter") $("login-pass").focus(); });
  $("in-token").addEventListener("keydown", (e) => { if (e.key === "Enter") cekToken(); });
  $("in-token").addEventListener("input", (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); });
  pulihkanSesi();
});