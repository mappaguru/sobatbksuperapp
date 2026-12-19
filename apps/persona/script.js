// ---------------------------------------------------------
    // 1. MASUKKAN URL API BACKEND GOOGLE SCRIPT ANDA DI SINI
    // ---------------------------------------------------------
    const API_URL = SUPERAPP_CONFIG.fn("psikotes-api");

    let sessionData = { role: null, nama: null, nisn_nip: null, kelas: null, jk: null, ta: null, sem: null, profilSekolah: null, listKelas: new Set() };
    let cacheBankSoal = [], cacheHasil = [], cacheMentah = [], cacheInterpretasi = [];
    let currentTestID = "";
	let indexSoalAktif = 0; // Untuk melacak posisi soal saat ini

    // ---------------------------------------------------------
    // HELPER: pecah Alamat Sekolah jadi 2 baris di kop surat
    // Prioritas:
    //  1) Kalau di data sumber (Ruang Data Sekolah) alamatnya memang
    //     sudah 2 baris asli (ada karakter baris baru / Enter),
    //     baris itu dipakai apa adanya -- supaya PersonaEdu SAMA
    //     PERSIS dengan yang diketik admin di Ruang Data Sekolah.
    //  2) Kalau alamat cuma 1 baris polos (tidak ada Enter sama
    //     sekali), tetap 1 baris. Turun ke bawah hanya terjadi
    //     otomatis bila memang tidak muat di antara dua logo.
    // ---------------------------------------------------------
    function formatAlamatDuaBaris(alamat) {
      if (!alamat) return ['', ''];

      // 1) Alamat sumber sudah multi-baris (ada \n / \r\n) -> pakai apa adanya
      if (/\r\n|\r|\n/.test(alamat)) {
        const baris = alamat.split(/\r\n|\r|\n/).map(b => b.trim()).filter(b => b.length > 0);
        if (baris.length >= 2) {
          // Kalau lebih dari 2 baris, gabung sisanya ke baris ke-2
          return [baris[0], baris.slice(1).join(' ')];
        }
        if (baris.length === 1) return [baris[0], ''];
      }

      // 2) Alamat 1 baris polos -> tetap SATU baris (tidak dipecah paksa).
      //    Kalau memang lebih lebar dari ruang antar logo, browser yang menurunkannya otomatis.
      return [alamat.trim(), ''];
    }

    // ---------------------------------------------------------
    // SESI LOGIN TERSIMPAN (supaya tidak perlu login ulang tiap
    // buka aplikasi). Yang disimpan cuma identitas, BUKAN password
    // -- saat dipulihkan, identitas ini dicocokkan ulang ke data
    // Akun_Guru / Master_Siswa terbaru dari server.
    // ---------------------------------------------------------
    const SESSION_STORAGE_KEY = 'personaedu_session';

    function simpanSesiLocal() {
      try {
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({
          role: sessionData.role,
          nama: sessionData.nama,
          nisn_nip: sessionData.nisn_nip,
          kelas: sessionData.kelas,
          jk: sessionData.jk,
        }));
      } catch (e) { /* localStorage tidak tersedia, abaikan */ }
    }

    function hapusSesiLocal() {
      sessionStorage.removeItem("sesi_psikotes-api"); sessionStorage.removeItem("token_psikotes-api");
      try { localStorage.removeItem(SESSION_STORAGE_KEY); } catch (e) {}
    }

    function ambilSesiLocal() {
      try {
        const raw = localStorage.getItem(SESSION_STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch (e) { return null; }
    }

    // SweetAlert Konfigurasi Profesional (TEMA MEWAH)
    const proAlert = Swal.mixin({
      customClass: { 
        confirmButton: 'btn btn-primary', 
        cancelButton: 'btn btn-outline',
        denyButton: 'btn btn-danger'
      },
      buttonsStyling: false,
      showClass: {
        popup: 'swal2-show',
        backdrop: 'swal2-backdrop-show'
      },
      hideClass: {
        popup: 'swal2-hide',
        backdrop: 'swal2-backdrop-hide'
      }
    });

    // FUNGSI REQUEST
    async function fetchData(sheetName) {
      try {
        const res = await fetch(`${API_URL}?action=read&sheetName=${sheetName}`);
        const data = await res.json();
        return data.status === "success" ? data.data : [];
      } catch (err) { console.error(err); return []; }
    }

    async function postData(sheetName, dataArray) {
      try {
        const res = await fetch(API_URL, {
          method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "insert", sheetName: sheetName, data: dataArray })
        });
        const result = await res.json();
        return result.status === "success";
      } catch (err) { console.error(err); return false; }
    }

    function togglePwd() { const pwd = document.getElementById("login-pass"); pwd.type = pwd.type === "password" ? "text" : "password"; }
    
    // Fungsi Menampilkan Menu & Tombol Aktif
    function showSubMenu(menuId, btnElement) { 
      document.querySelectorAll('.sub-menu').forEach(el => el.style.display = 'none'); 
      document.getElementById(menuId).style.display = 'block'; 
      
      // Mengubah warna tombol aktif
      if(btnElement) {
        document.querySelectorAll('.nav-buttons .btn').forEach(b => b.classList.remove('active'));
        btnElement.classList.add('active');
      }

      if(menuId === 'siswa-hasil') renderDashboardKeren(); 
    }

    // FUNGSI SINKRON DATA MANUAL
    async function syncDataHasil() {
      proAlert.fire({ title: 'Menyinkronkan...', text: 'Mengambil riwayat data terbaru dari server.', allowOutsideClick: false, didOpen: () => { Swal.showLoading() } });
      try {
        const [dataMentah, dataHasil] = await Promise.all([fetchData('Jawaban_Mentah'), fetchData('Rekap_Hasil_Akhir')]);
        cacheMentah = dataMentah; cacheHasil = dataHasil;
        renderDashboardKeren();
        proAlert.fire({ title: 'Sinkronisasi Sukses!', text: 'Data berhasil diperbarui.', icon: 'success', timer: 1500, showConfirmButton: false });
      } catch(e) {
        proAlert.fire('Gagal', 'Terjadi kesalahan saat sinkronisasi.', 'error');
      }
    }

    // LOGIN SYSTEM
    async function appLogin() {
      const user = document.getElementById("login-user").value.trim();
      const pass = document.getElementById("login-pass").value.trim();
      if (!user || !pass) return proAlert.fire('Peringatan', 'Username dan Password wajib diisi!', 'warning');
      proAlert.fire({ title: 'Sinkronisasi Database...', text: 'Memuat data sistem...', allowOutsideClick: false, didOpen: () => { Swal.showLoading() } });

      try {
        // Password guru dicek di SERVER (hash). Daftar akun tidak lagi memuat password.
        let guruOk = false;
        try {
          const rg = await fetch(API_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify({ action: "login_guru", username: user, password: pass }) });
          const jg = await rg.json(); guruOk = jg.status === "success";
        } catch (e) { console.error(e); }
        const [dataGuru, dataSiswa, dataSekolah, dataSoal, dataMentah, dataHasil, dataInter] = await Promise.all([
          fetchData('Akun_Guru'), fetchData('Master_Siswa'), fetchData('Profil_Sekolah'), fetchData('Bank_Soal'), fetchData('Jawaban_Mentah'), fetchData('Rekap_Hasil_Akhir'), fetchData('Norma_Interpretasi')
        ]);

        if(dataSekolah.length > 0) {
          sessionData.profilSekolah = dataSekolah[0];
          sessionData.ta = dataSekolah[0][5]; sessionData.sem = dataSekolah[0][6];
          document.getElementById("header-school-name").innerText = dataSekolah[0][2]; // Menampilkan Nama Sekolah
        }
        cacheBankSoal = dataSoal; cacheMentah = dataMentah; cacheHasil = dataHasil; cacheInterpretasi = dataInter;

        const guru = guruOk ? dataGuru.find(r => String(r[0]).toLowerCase() === user.toLowerCase() && r[4] == "Aktif") : null;
        const siswa = dataSiswa.find(r => r[0] == user && r[1] == pass);

        document.getElementById("page-login").style.display = "none"; document.getElementById("page-login").classList.remove("active");
        document.getElementById("app-header").style.display = "flex";

        if (guru) {
          sessionData.role = "guru"; sessionData.nama = guru[2]; sessionData.nisn_nip = guru[3];
          dataSiswa.forEach(s => sessionData.listKelas.add(s[5]));
          simpanSesiLocal();
          setupGuruDashboard();
        } else if (siswa) {
          sessionData.role = "siswa"; sessionData.nama = siswa[2]; sessionData.nisn_nip = siswa[3]; sessionData.jk = siswa[4]; sessionData.kelas = siswa[5];
          simpanSesiLocal();
          setupSiswaDashboard();
        } else {
          document.getElementById("page-login").style.display = "flex"; document.getElementById("app-header").style.display = "none";
          return proAlert.fire('Akses Ditolak', 'Username atau Password salah.', 'error');
        }
        proAlert.close();
      } catch (error) { proAlert.fire('Error', 'Gagal koneksi ke server. Coba lagi nanti.', 'error'); }
    }
	
	// ==========================================
    // LOGIKA LOGIN SISWA (SISTEM TOKEN PREMIUM)
    // ==========================================
    async function mulaiSesiSiswa() {
      proAlert.fire({ title: 'Menyiapkan Sesi...', text: 'Mengambil daftar kelas...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      try {
        sessionStorage.removeItem("token_psikotes-api");
        let [dataSiswa, dataToken, dataSekolah, dataSoal, dataMentah, dataHasil, dataInter] = await Promise.all([
          fetchData('Master_Siswa'), fetchData('Database_Token'), fetchData('Profil_Sekolah'), fetchData('Bank_Soal'), fetchData('Jawaban_Mentah'), fetchData('Rekap_Hasil_Akhir'), fetchData('Norma_Interpretasi')
        ]);

        // Ekstrak Kelas Unik
        const kelasSet = new Set();
        dataSiswa.forEach(s => kelasSet.add(s[5]));
        let opsiKelas = '';
        Array.from(kelasSet).sort().forEach(k => opsiKelas += `<option value="${k}">Kelas ${k}</option>`);

        // ==========================================
        // STEP 1: PILIH KELAS (DESAIN MEWAH)
        // ==========================================
        const { value: kelasPilih, isDismissed: dismiss1 } = await proAlert.fire({
          html: `
            <div style="padding: 10px 5px;">
              <div style="width: 80px; height: 80px; background: rgba(30, 58, 138, 0.1); border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 20px auto;">
                <i class="fa-solid fa-school" style="font-size: 2.5rem; color: var(--primary);"></i>
              </div>
              <h2 style="color: var(--primary); font-weight: 700; margin-bottom: 10px; font-size: 1.5rem;">Pilih Kelas</h2>
              <p style="color: #64748b; font-size: 0.95rem; margin-bottom: 25px;">Silakan pilih kelas Anda saat ini</p>
              
              <div style="position: relative; text-align: left;">
                <select id="swal-kelas" style="width: 100%; padding: 16px 20px; font-size: 1.1rem; border: 2px solid #e2e8f0; border-radius: 12px; appearance: none; background: #f8fafc; color: #334155; outline: none; transition: 0.3s; box-shadow: 0 4px 6px rgba(0,0,0,0.02); cursor: pointer; font-weight: 600;">
                  <option value="" disabled selected>-- Sentuh untuk memilih --</option>
                  ${opsiKelas}
                </select>
                <i class="fa-solid fa-chevron-down" style="position: absolute; right: 20px; top: 50%; transform: translateY(-50%); color: var(--accent); pointer-events: none; font-size: 1.2rem;"></i>
              </div>
            </div>
          `,
          showCancelButton: true, confirmButtonText: 'Selanjutnya <i class="fa-solid fa-arrow-right"></i>', cancelButtonText: 'Batal',
          customClass: { confirmButton: 'btn btn-primary', cancelButton: 'btn btn-outline' },
          preConfirm: () => {
            const val = document.getElementById('swal-kelas').value;
            if (!val) Swal.showValidationMessage('Anda belum memilih kelas!');
            return val;
          }
        });
        if (dismiss1 || !kelasPilih) return;

        // ==========================================
        // STEP 2: INPUT TOKEN KELAS (DESAIN PIN BANK)
        // ==========================================
        const { value: tokenInput, isDismissed: dismiss2 } = await proAlert.fire({
          html: `
            <div style="padding: 10px 5px;">
              <div style="width: 80px; height: 80px; background: #fee2e2; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 20px auto;">
                <i class="fa-solid fa-shield-halved" style="font-size: 2.5rem; color: #dc2626;"></i>
              </div>
              <h2 style="color: var(--primary); font-weight: 700; margin-bottom: 5px; font-size: 1.5rem;">Kunci Akses</h2>
              <p style="color: #64748b; font-size: 0.95rem; margin-bottom: 25px;">Masukkan 6 karakter token kelas <b>${kelasPilih}</b></p>
              
              <input type="text" id="swal-token" maxlength="6" autocomplete="off" style="width: 100%; padding: 18px; font-size: 2rem; letter-spacing: 12px; text-align: center; border: 2px solid var(--primary); border-radius: 15px; background: #ffffff; color: var(--primary); font-weight: 800; outline: none; text-transform: lowercase; box-shadow: 0 10px 25px rgba(30, 58, 138, 0.15);" placeholder="••••••">
            </div>
          `,
          showCancelButton: true, confirmButtonText: '<i class="fa-solid fa-unlock-keyhole"></i> Verifikasi', cancelButtonText: 'Batal',
          customClass: { confirmButton: 'btn btn-accent', cancelButton: 'btn btn-outline' },
          didOpen: () => { document.getElementById('swal-token').focus(); },
          preConfirm: () => document.getElementById('swal-token').value
        });
        if (dismiss2 || !tokenInput) return;

        // Validasi Token (diperiksa server)
        sessionStorage.setItem("token_psikotes-api", tokenInput);
        [dataSiswa, dataToken, dataSoal, dataMentah, dataHasil, dataInter] = await Promise.all(
          ['Master_Siswa', 'Database_Token', 'Bank_Soal', 'Jawaban_Mentah', 'Rekap_Hasil_Akhir', 'Norma_Interpretasi'].map(fetchData));
        const tokenDb = dataToken.find(r => r[0] === kelasPilih);
        const tokenAsli = tokenDb ? tokenDb[1] : null;
        if (tokenInput !== tokenAsli) return proAlert.fire('Akses Ditolak', 'Token yang Anda masukkan salah atau sudah diganti.', 'error');

        // ==========================================
        // STEP 3: PILIH NAMA SISWA (DESAIN ELEGAN)
        // ==========================================
        const siswaKelasIni = dataSiswa.filter(s => s[5] === kelasPilih).sort((a,b) => a[2].localeCompare(b[2]));
        let opsiNama = '';
        siswaKelasIni.forEach(s => opsiNama += `<option value="${s[3]}">${s[2]} (NISN: ${s[3]})</option>`);

        const { value: nisnPilih, isDismissed: dismiss3 } = await proAlert.fire({
          html: `
            <div style="padding: 10px 5px;">
              <div style="width: 80px; height: 80px; background: #dcfce7; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 20px auto;">
                <i class="fa-solid fa-user-check" style="font-size: 2.5rem; color: #166534;"></i>
              </div>
              <h2 style="color: var(--primary); font-weight: 700; margin-bottom: 5px; font-size: 1.5rem;">Identitas Anda</h2>
              <p style="color: #64748b; font-size: 0.95rem; margin-bottom: 25px;">Konfirmasi nama Anda untuk kelas <b>${kelasPilih}</b></p>
              
              <div style="position: relative; text-align: left;">
                <select id="swal-nama" style="width: 100%; padding: 16px 20px; font-size: 1.05rem; border: 2px solid #e2e8f0; border-radius: 12px; appearance: none; background: #f8fafc; color: #334155; outline: none; transition: 0.3s; box-shadow: 0 4px 6px rgba(0,0,0,0.02); cursor: pointer; font-weight: 600;">
                  <option value="" disabled selected>-- Sentuh untuk mencari nama --</option>
                  ${opsiNama}
                </select>
                <i class="fa-solid fa-chevron-down" style="position: absolute; right: 20px; top: 50%; transform: translateY(-50%); color: var(--accent); pointer-events: none; font-size: 1.2rem;"></i>
              </div>
            </div>
          `,
          showCancelButton: true, confirmButtonText: 'Masuk Dashboard <i class="fa-solid fa-right-to-bracket"></i>', cancelButtonText: 'Batal',
          customClass: { confirmButton: 'btn btn-primary', cancelButton: 'btn btn-outline' },
          preConfirm: () => {
            const val = document.getElementById('swal-nama').value;
            if (!val) Swal.showValidationMessage('Anda belum memilih nama!');
            return val;
          }
        });
        if (dismiss3 || !nisnPilih) return;

        // ==========================================
        // FINALISASI: Masuk ke Sistem
        // ==========================================
        const profilSiswa = siswaKelasIni.find(s => s[3] === nisnPilih);
        if(dataSekolah.length > 0) {
          sessionData.profilSekolah = dataSekolah[0];
          sessionData.ta = dataSekolah[0][5]; sessionData.sem = dataSekolah[0][6];
          document.getElementById("header-school-name").innerText = dataSekolah[0][2];
        }
        
        // Simpan Cache Token
        cacheBankSoal = dataSoal; cacheMentah = dataMentah; cacheHasil = dataHasil; cacheInterpretasi = dataInter;
        const tokenUmumObj = dataToken.find(r => r[0] === "TOKEN_TES_UMUM");
        window.cacheTokenTes = tokenUmumObj ? tokenUmumObj[1] : "TES123";

        // Setup Sesi Siswa
        sessionData.role = "siswa"; sessionData.nama = profilSiswa[2]; sessionData.nisn_nip = profilSiswa[3]; sessionData.jk = profilSiswa[4]; sessionData.kelas = profilSiswa[5];
        simpanSesiLocal();
        
        document.getElementById("page-login").style.display = "none"; document.getElementById("page-login").classList.remove("active");
        document.getElementById("app-header").style.display = "flex";
        
        setupSiswaDashboard();
        
        // Animasi Sukses Mewah
        proAlert.fire({ 
          title: `Selamat Datang,`, 
          html: `<h3 style="color:var(--primary); font-weight:bold;">${profilSiswa[2]}</h3><p style="color:#666;">Semoga asesmen Anda berjalan lancar.</p>`,
          icon: 'success', 
          timer: 2000, 
          showConfirmButton: false 
        });

      } catch (e) { proAlert.fire('Error', 'Koneksi ke server gagal. Pastikan internet Anda stabil.', 'error'); }
    }

    function appLogout() { 
      proAlert.fire({ title: 'Akhiri Sesi?', text: "Anda akan keluar dari aplikasi.", icon: 'question', showCancelButton: true, confirmButtonText: 'Keluar' })
      .then(res => { if(res.isConfirmed) { hapusSesiLocal(); location.reload(); } });
    }

    // DASHBOARD SISWA
    async function setupSiswaDashboard() {
      document.getElementById("page-siswa").style.display = "block"; document.getElementById("page-siswa").classList.add("active");
      document.getElementById("user-name-display").innerText = `${sessionData.nama} | Kelas: ${sessionData.kelas} | JK: ${sessionData.jk}`;
      document.getElementById("siswa-welcome-text").innerText = `Halo, ${sessionData.nama}!`;
      
      const dataTes = await fetchData('Master_Tes');
      const containerGrid = document.getElementById("grid-tes-siswa");
      const containerTeori = document.getElementById("list-teori-dinamis");
      
      containerGrid.innerHTML = ""; containerTeori.innerHTML = "";
      const icons = { "T01": "fa-briefcase", "T02": "fa-brain", "T03": "fa-eye", "T04": "fa-users", "T05": "fa-clock" };
      
      const tesSelesai = cacheMentah.filter(r => r[1] == sessionData.nisn_nip).map(r => r[7]);

      dataTes.forEach(t => {
        const idTes = t[0], namaTes = t[1], deskripsi = t[2], jml = t[3];
        const isSelesai = tesSelesai.includes(idTes);
        
        let btnHTML = isSelesai ? `<button class="btn btn-success" disabled><i class="fa-solid fa-check"></i> Selesai</button>` 
                                : `<button class="btn btn-primary" onclick="konfirmasiTes('${idTes}', '${namaTes}', '${deskripsi}', ${jml})">Mulai Tes</button>`;

        containerGrid.insertAdjacentHTML('beforeend', `
          <div class="menu-card" style="border-bottom-color: ${isSelesai ? '#10b981' : 'var(--primary)'}">
            <i class="fa-solid ${icons[idTes] || "fa-file-lines"}" style="color: ${isSelesai ? '#10b981' : 'var(--accent)'}"></i>
            <h3 style="font-size: 1.2rem;">${idTes}</h3>
            <p style="font-weight:600; font-size:0.9rem; color: #555; margin-bottom:15px;">${namaTes}</p>
            ${btnHTML}
          </div>
        `);
        // Injeksi data dari database dengan desain Ikon & Teks Justify
        let iconList = icons[idTes] || "fa-file-lines";
        containerTeori.insertAdjacentHTML('beforeend', `
          <li style="display: flex; gap: 15px; align-items: flex-start; padding-bottom: 15px; border-bottom: 1px dashed #cbd5e1;">
            <div style="background: rgba(30, 58, 138, 0.1); color: var(--primary); width: 45px; height: 45px; border-radius: 10px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 1.2rem;">
              <i class="fa-solid ${iconList}"></i>
            </div>
            <div style="flex-grow: 1; text-align: justify; line-height: 1.7;">
              <b style="color: var(--primary); font-size: 1.05rem; display: block; margin-bottom: 5px;">${idTes} - ${namaTes}</b>
              <span style="font-size: 0.9rem; color: #475569;">${deskripsi}</span>
            </div>
          </li>
        `);
      });
    }

    function setupGuruDashboard() {
      document.getElementById("page-guru").style.display = "block"; document.getElementById("page-guru").classList.add("active");
      document.getElementById("user-name-display").innerText = `${sessionData.nama} | NIP: ${sessionData.nisn_nip}`;
      document.getElementById("user-role-badge").innerText = "Guru BK"; document.getElementById("user-role-badge").style.background = "#dc2626";

      const selectKelas = document.getElementById("guru-select-kelas"); selectKelas.innerHTML = "";
      Array.from(sessionData.listKelas).sort().forEach(k => selectKelas.insertAdjacentHTML('beforeend', `<option value="${k}">Kelas ${k}</option>`));
    }

    // ==========================================
    // MESIN UJIAN & POPUP INFORMASI TES
    // ==========================================
    function konfirmasiTes(idTes, namaTes, deskripsi, jml) {
      proAlert.fire({
        title: `${idTes}: ${namaTes}`,
        html: `<div style="text-align: left; font-size: 0.95rem;">
                 <p style="margin-bottom:10px; color:#555;">${deskripsi}</p>
                 <p><b>Jumlah Soal:</b> ${jml} Butir</p>
               </div>`,
        icon: 'info', showCancelButton: true, confirmButtonText: '<i class="fa-solid fa-play"></i> Lanjut Kerjakan', cancelButtonText: 'Batal'
      }).then(async (result) => {
        if (result.isConfirmed) {
          // MINTA TOKEN TES SEBELUM SOAL TERBUKA
          const { value: tokenUjian } = await proAlert.fire({
            title: 'Kunci Instrumen',
            input: 'text',
            inputPlaceholder: 'Ketik Token Tes Umum...',
            showCancelButton: true, confirmButtonText: 'Validasi & Buka Soal', cancelButtonText: 'Batal'
          });

          if (tokenUjian) {
            if (tokenUjian === window.cacheTokenTes) {
              jalankanTes(idTes, namaTes); // Buka Soal
            } else {
              proAlert.fire('Gagal', 'Token Instrumen tidak valid!', 'error');
            }
          }
        }
      });
    }

    let timerMulai = 0;
    function jalankanTes(idTes, namaTes) {
      currentTestID = idTes; 
      timerMulai = new Date().getTime();
      
      document.getElementById("page-siswa").style.display = "none"; 
      document.getElementById("page-siswa").classList.remove("active");
      document.getElementById("page-ujian").style.display = "block"; 
      document.getElementById("page-ujian").classList.add("active");
      document.getElementById("judul-ujian").innerText = `${idTes} - ${namaTes}`;
      
      const form = document.getElementById("form-ujian"); form.innerHTML = "";
      const catContainer = document.getElementById("cat-grid-container"); catContainer.innerHTML = "";
      
      const soalTesIni = cacheBankSoal.filter(s => s[1] === idTes);
      const totalSoal = soalTesIni.length;

      soalTesIni.forEach((soal, index) => {
        let opsiHTML = '';
        const opsiArr = [ {val:'A', teks:soal[4]}, {val:'B', teks:soal[5]}, {val:'C', teks:soal[6]}, {val:'D', teks:soal[7]}, {val:'E', teks:soal[8]} ];
        opsiArr.forEach(o => { 
          if (o.teks && o.teks !== "-") { 
            opsiHTML += `<label class="opsi-label"><input type="radio" name="jawaban_${index}" value="${o.val}" data-kat="${soal[9]}" onchange="simpanJawabanLokal(${totalSoal})" required> ${o.teks}</label>`; 
          } 
        });

        // Masukkan soal ke form (semua disembunyikan dulu)
        form.insertAdjacentHTML('beforeend', `<div class="soal-container" id="soal-${index}" style="display: none; border-bottom: none;"><div class="soal-teks">${index + 1}. ${soal[3]}</div>${opsiHTML}</div>`);
        
        // Buat tombol CAT
        catContainer.insertAdjacentHTML('beforeend', `<button id="btn-cat-${index}" class="cat-btn" type="button" onclick="lompatSoal(${index}, ${totalSoal})">${index + 1}</button>`);
      });

      // Cek apakah ada data tersimpan di browser
      let lastIndex = muatJawabanLokal();
      
      // Jika ada data tersimpan, arahkan ke soal terakhir yang belum diisi. Jika tidak, mulai dari 0.
      if (lastIndex !== false && lastIndex < totalSoal - 1) {
        indexSoalAktif = lastIndex + 1;
      } else {
        indexSoalAktif = 0;
      }

      // Tampilkan soal sesuai index aktif
      document.getElementById(`soal-${indexSoalAktif}`).style.display = "block";

      renderNavUjian(totalSoal);
      updateProgressCAT(totalSoal);
      window.scrollTo(0, 0);
    }
	
	// ==========================================
    // SISTEM NAVIGASI PER SOAL (PAGINATION)
    // ==========================================
    function renderNavUjian(totalSoal) {
      const navContainer = document.getElementById("nav-ujian");
      
      let btnBatal = `<button class="btn btn-outline" onclick="batalkanUjian()" style="margin-right: 10px;">Batal</button>`;
      let btnPrev = `<button class="btn btn-primary" onclick="prevSoal(${totalSoal})" style="margin-right: 10px; display: ${indexSoalAktif > 0 ? 'inline-block' : 'none'};"><i class="fa-solid fa-arrow-left"></i> Sebelumnya</button>`;
      let btnNext = `<button class="btn btn-primary" onclick="nextSoal(${totalSoal})" style="display: ${indexSoalAktif < totalSoal - 1 ? 'inline-block' : 'none'};">Selanjutnya <i class="fa-solid fa-arrow-right"></i></button>`;
      let btnSubmit = `<button class="btn btn-accent" onclick="submitUjian()" style="display: ${indexSoalAktif === totalSoal - 1 ? 'inline-block' : 'none'};">Selesai & Simpan <i class="fa-solid fa-paper-plane"></i></button>`;
      
      navContainer.innerHTML = btnBatal + btnPrev + btnNext + btnSubmit;
    }

    function nextSoal(totalSoal) {
      // Validasi: Wajib isi sebelum lanjut
      const form = document.getElementById("form-ujian");
      const radioChecked = form.querySelector(`input[name="jawaban_${indexSoalAktif}"]:checked`);
      
      if (!radioChecked) {
        return proAlert.fire('Perhatian', 'Harap pilih jawaban terlebih dahulu sebelum lanjut!', 'warning');
      }

      document.getElementById(`soal-${indexSoalAktif}`).style.display = "none"; // Sembunyikan soal lama
      indexSoalAktif++; // Maju 1 langkah
      document.getElementById(`soal-${indexSoalAktif}`).style.display = "block"; // Tampilkan soal baru
      
      renderNavUjian(totalSoal); // Perbarui tombol
    }

    function prevSoal(totalSoal) {
      document.getElementById(`soal-${indexSoalAktif}`).style.display = "none"; // Sembunyikan soal lama
      indexSoalAktif--; // Mundur 1 langkah
      document.getElementById(`soal-${indexSoalAktif}`).style.display = "block"; // Tampilkan soal lama
      
      renderNavUjian(totalSoal); // Perbarui tombol
    }
	
	// ==========================================
    // SISTEM AUTOSAVE & CAT PANEL
    // ==========================================
    function getStorageKey() {
      return `proedu_save_${sessionData.nisn_nip}_${currentTestID}`;
    }

    function simpanJawabanLokal(totalSoal) {
      const form = document.getElementById("form-ujian");
      const formData = new FormData(form);
      let dataSimpan = {};
      
      for(let [name, val] of formData.entries()) {
        dataSimpan[name] = val;
      }
      
      localStorage.setItem(getStorageKey(), JSON.stringify(dataSimpan));
      updateProgressCAT(totalSoal);
    }

    function muatJawabanLokal() {
      const dataString = localStorage.getItem(getStorageKey());
      if(!dataString) return false;

      const dataSimpan = JSON.parse(dataString);
      const form = document.getElementById("form-ujian");
      let lastAnsweredIndex = -1;

      for(let name in dataSimpan) {
        const radio = form.querySelector(`input[name="${name}"][value="${dataSimpan[name]}"]`);
        if(radio) {
          radio.checked = true;
          // Ekstrak angka index dari nama radio (misal "jawaban_5" jadi 5)
          let idx = parseInt(name.split('_')[1]); 
          if(idx > lastAnsweredIndex) lastAnsweredIndex = idx;
        }
      }
      return lastAnsweredIndex;
    }

    function updateProgressCAT(totalSoal) {
      const form = document.getElementById("form-ujian");
      let terjawab = 0;

      for (let i = 0; i < totalSoal; i++) {
        const btn = document.getElementById(`btn-cat-${i}`);
        const isChecked = form.querySelector(`input[name="jawaban_${i}"]:checked`);
        
        // Atur warna tombol grid
        if (isChecked) {
          btn.classList.add("dijawab");
          terjawab++;
        } else {
          btn.classList.remove("dijawab");
        }

        // Atur efek aktif untuk soal yang sedang dibuka
        if (i === indexSoalAktif) {
          btn.classList.add("aktif");
        } else {
          btn.classList.remove("aktif");
        }
      }

      // Update Bar
      let persen = Math.round((terjawab / totalSoal) * 100);
      document.getElementById("teks-progress").innerText = `Progress: ${terjawab} dari ${totalSoal} Terjawab`;
      document.getElementById("persen-progress").innerText = `${persen}%`;
      document.getElementById("bar-progress").style.width = `${persen}%`;
    }

    function lompatSoal(targetIndex, totalSoal) {
      document.getElementById(`soal-${indexSoalAktif}`).style.display = "none";
      indexSoalAktif = targetIndex;
      document.getElementById(`soal-${indexSoalAktif}`).style.display = "block";
      
      renderNavUjian(totalSoal);
      updateProgressCAT(totalSoal);
    }

    function batalkanUjian() {
      proAlert.fire({ title: 'Batalkan Tes?', text: 'Progress Anda tidak akan disimpan.', icon: 'warning', showCancelButton: true, confirmButtonText: 'Ya, Batalkan' }).then(res => {
        if(res.isConfirmed) { document.getElementById("page-ujian").style.display = "none"; document.getElementById("page-siswa").style.display = "block"; }
      });
    }

    async function submitUjian() {
      const form = document.getElementById("form-ujian");
      if(!form.checkValidity()) return proAlert.fire('Perhatian', 'Harap lengkapi semua jawaban sebelum menyimpan!', 'warning');
      
      proAlert.fire({ title: 'Memproses Data...', text: 'Menyimpan hasil tes ke server.', allowOutsideClick: false, didOpen: () => { Swal.showLoading() } });

      const formData = new FormData(form);
      let scores = {}, totalSkor = 0, arrayJawabanMentah = [];

      for(let [name, val] of formData.entries()) {
        arrayJawabanMentah.push(val);
        const radio = form.querySelector(`input[name="${name}"]:checked`);
        const kategori = radio.getAttribute('data-kat');
        
        let poin = 0;
        if (currentTestID === 'T03') { 
          if(val==='A') { scores['Visual'] = (scores['Visual']||0)+1; }
          if(val==='B') { scores['Auditori'] = (scores['Auditori']||0)+1; }
          if(val==='C') { scores['Kinestetik'] = (scores['Kinestetik']||0)+1; }
        } else if (currentTestID === 'T05') { 
          const isFav = kategori.includes('(F)');
          const katName = kategori.replace(' (F)','').replace(' (U)','');
          if(isFav) { poin = val==='A'?4 : val==='B'?3 : val==='C'?2 : 1; } 
          else { poin = val==='A'?1 : val==='B'?2 : val==='C'?3 : 4; }
          scores[katName] = (scores[katName]||0) + poin; totalSkor += poin;
        } else { 
          poin = val==='A'?5 : val==='B'?4 : val==='C'?3 : val==='D'?2 : 1; 
          if(currentTestID === 'T01' || currentTestID === 'T02') { poin -= 1; } 
          scores[kategori] = (scores[kategori]||0) + poin;
        }
      }

      let hasilDominan = "";
      if(currentTestID !== 'T05') {
        let maxVal = -1;
        for (let kat in scores) { if (scores[kat] > maxVal) { maxVal = scores[kat]; hasilDominan = kat; } }
      } else {
        if(totalSkor > 120) hasilDominan = "Sangat Baik"; else if(totalSkor > 90) hasilDominan = "Baik"; else if(totalSkor > 60) hasilDominan = "Cukup"; else hasilDominan = "Kurang";
      }

      const durasiDetik = Math.floor((new Date().getTime() - timerMulai) / 1000);
      const waktuFormat = `${Math.floor(durasiDetik/60)} Menit ${durasiDetik%60} Detik`;
      const timestamp = new Date().toLocaleString('id-ID');

      let postMentah = [timestamp, sessionData.nisn_nip, sessionData.nama, sessionData.jk, sessionData.kelas, sessionData.ta, sessionData.sem, currentTestID, waktuFormat, "-", "-", "-", "-", "-"];
      postMentah = postMentah.concat(arrayJawabanMentah);
      while(postMentah.length < 68) postMentah.push("");

      let postAkhir = new Array(41).fill("");
      postAkhir[0]=sessionData.nisn_nip; postAkhir[1]=sessionData.nama; postAkhir[2]=sessionData.jk; postAkhir[3]=sessionData.kelas; postAkhir[4]=sessionData.ta; postAkhir[5]=sessionData.sem; postAkhir[6]=waktuFormat;
      
      if(currentTestID==='T01'){ postAkhir[7]=scores['Realistic']||0; postAkhir[8]=scores['Investigative']||0; postAkhir[9]=scores['Artistic']||0; postAkhir[10]=scores['Social']||0; postAkhir[11]=scores['Enterprising']||0; postAkhir[12]=scores['Conventional']||0; postAkhir[13]=hasilDominan; }
      if(currentTestID==='T02'){ postAkhir[14]=scores['Linguistik']||0; postAkhir[15]=scores['Logika']||0; postAkhir[16]=scores['Spasial']||0; postAkhir[17]=scores['Kinestetik']||0; postAkhir[18]=scores['Musikal']||0; postAkhir[19]=scores['Interpersonal']||0; postAkhir[20]=scores['Intrapersonal']||0; postAkhir[21]=scores['Naturalis']||0; postAkhir[22]=scores['Eksistensial']||0; postAkhir[23]=hasilDominan; }
      if(currentTestID==='T03'){ postAkhir[24]=scores['Visual']||0; postAkhir[25]=scores['Auditori']||0; postAkhir[26]=scores['Kinestetik']||0; postAkhir[27]=hasilDominan; }
      if(currentTestID==='T04'){ postAkhir[28]=scores['Openness']||0; postAkhir[29]=scores['Conscientiousness']||0; postAkhir[30]=scores['Extraversion']||0; postAkhir[31]=scores['Agreeableness']||0; postAkhir[32]=scores['Neuroticism']||0; postAkhir[33]=hasilDominan; }
      if(currentTestID==='T05'){ postAkhir[34]=scores['Manajemen Waktu']||0; postAkhir[35]=scores['Motivasi & Presensi']||0; postAkhir[36]=scores['Konsentrasi & Strategi']||0; postAkhir[37]=scores['Regulasi Digital']||0; postAkhir[38]=scores['Kecemasan & Integritas']||0; postAkhir[39]=totalSkor; postAkhir[40]=hasilDominan; }

      const resMentah = await postData('Jawaban_Mentah', postMentah);
      const resAkhir = await postData('Rekap_Hasil_Akhir', postAkhir);

      if(resMentah && resAkhir) {
        localStorage.removeItem(getStorageKey()); // TAMBAHAN: Hapus cache browser
        cacheMentah.push(postMentah); cacheHasil.push(postAkhir);
        proAlert.fire({ title: 'Berhasil!', html: `Jawaban telah direkam.<br><b>Hasil Dominan:</b> ${hasilDominan}`, icon: 'success' })
        .then(() => {
          document.getElementById("page-ujian").style.display = "none";
          setupSiswaDashboard(); 
        });
      } else {
        proAlert.fire('Gagal', 'Terjadi kesalahan sistem, koneksi terputus.', 'error');
      }
    }

    // ==========================================
    // DASHBOARD (SISWA & GURU) - selaras dengan tampilan cetak
    // ==========================================
    const PE_META = {
      T01: { nama: 'Minat Karir (RIASEC)', pendek: 'Minat Karir', ikon: 'fa-briefcase', warna: '#2563eb', a: 7, n: 6, dom: 13 },
      T02: { nama: 'Kecerdasan Majemuk', pendek: 'Kecerdasan', ikon: 'fa-brain', warna: '#7c3aed', a: 14, n: 9, dom: 23 },
      T03: { nama: 'Gaya Belajar', pendek: 'Gaya Belajar', ikon: 'fa-eye', warna: '#0891b2', a: 24, n: 3, dom: 27 },
      T04: { nama: 'Kepribadian (Big Five)', pendek: 'Kepribadian', ikon: 'fa-users', warna: '#db2777', a: 28, n: 5, dom: 33 },
      T05: { nama: 'Sikap & Kebiasaan Belajar', pendek: 'Kebiasaan', ikon: 'fa-clock', warna: '#059669', a: 34, n: 5, dom: 40 }
    };
    const PE_LABEL = {
      T01: ['Realistik', 'Investigatif', 'Artistik', 'Sosial', 'Enterprising', 'Konvensional'],
      T02: ['Linguistik', 'Logika-Matematika', 'Spasial', 'Kinestetik-Jasmani', 'Musikal', 'Interpersonal', 'Intrapersonal', 'Naturalis', 'Eksistensial'],
      T03: ['Visual', 'Auditori', 'Kinestetik'],
      T04: ['Keterbukaan', 'Kehati-hatian', 'Ekstraversi', 'Mudah Bersepakat', 'Ketidakstabilan Emosi'],
      T05: ['Manajemen Waktu', 'Motivasi & Presensi', 'Konsentrasi & Strategi', 'Regulasi Diri (Penggunaan Gawai)', 'Kecemasan & Integritas']
    };
    const peIstilah = s => String(s == null ? '' : s).replace(/Realistis|Realistic/g, 'Realistik').replace(/Wirausaha/g, 'Enterprising');
    const peAda = (m, id) => m[PE_META[id].dom] !== '' && m[PE_META[id].dom] != null;
    const peSkor = (m, id) => m.slice(PE_META[id].a, PE_META[id].a + PE_META[id].n).map(Number);
    const peGabung = rows => { const m = new Array(41).fill(''); rows.forEach(r => { for (let i = 0; i <= 40; i++) if (r[i] !== '' && r[i] != null && (i >= 7 || m[i] === '')) m[i] = r[i]; }); return m; };
    const peModus = arr => { const c = {}; arr.forEach(x => { if (x !== '' && x != null) c[x] = (c[x] || 0) + 1; }); const e = Object.entries(c).sort((a, b) => b[1] - a[1]); return e.length ? e[0][0] : ''; };
    // Hasil dominan dihitung dari skor: kalau ada skor seri di puncak, semua yang seri ikut tampil.
    // Dominan yang tersimpan di database selalu di urutan pertama; T05 berupa kategori (bukan dimensi).
    function peDominanList(id, m) {
      const dom = m[PE_META[id].dom];
      if (dom === '' || dom == null) return [];
      if (id === 'T05') return [dom];
      const sk = peSkor(m, id), mx = Math.max(...sk), out = [dom];
      PE_KUNCI[id].forEach((k, i) => { if (sk[i] === mx && !out.includes(k)) out.push(k); });
      return out;
    }
    const peDominanTeks = (id, m) => peDominanList(id, m).map(peIstilah).join(' / ');

    // Baris dimensi: skor, rentang, tingkat (Rendah/Sedang/Tinggi) dan posisi 0-100 pada skala tes
    function peTingkatDim(id, skor) {
      if (id === 'T03') {
        const tot = skor.reduce((a, b) => a + b, 0);
        return PE_LABEL.T03.map((l, i) => ({ label: l, skor: skor[i], hi: tot, pct: tot ? Math.round(skor[i] * 100 / tot) : 0, persenSaja: true }));
      }
      const r = peRentangDimensi(id, PE_KUNCI[id]);
      return PE_LABEL[id].map((l, i) => {
        const p = Math.max(0, Math.min(1, (skor[i] - r[i][0]) / (r[i][1] - r[i][0])));
        return { label: l, skor: skor[i], lo: r[i][0], hi: r[i][1], tingkat: peTingkat(skor[i], r[i][0], r[i][1]), pct: Math.round(p * 100) };
      });
    }

    // Pecah label sumbu radar jadi beberapa baris pendek supaya tidak terpotong di tepi grafik
    function peBungkus(teks, maks = 13) {
      const kata = String(teks).split(/\s+|(?<=-)/).filter(Boolean), baris = [];
      let b = '';
      kata.forEach(k => {
        const gab = b ? (b.endsWith('-') ? b + k : b + ' ' + k) : k;
        if (b && gab.length > maks) { baris.push(b); b = k; } else b = gab;
      });
      if (b) baris.push(b);
      return baris;
    }

    function peBuatChart(cv, id, rows, warna, pemb, rata) {
      const fnt = { family: 'Poppins', size: 11 };
      if (id === 'T03') { // Gaya Belajar: batang (gaya dominan berwarna penuh, lainnya lebih pudar)
        const mx = Math.max(...rows.map(r => r.skor));
        // Plugin kecil: gambar angka jumlah tepat di atas tiap batang
        const angkaDiAtas = { id: 'angkaDiAtas', afterDatasetsDraw(chart) {
          const c = chart.ctx, meta = chart.getDatasetMeta(0), data = chart.data.datasets[0].data;
          c.save(); c.textAlign = 'center'; c.textBaseline = 'bottom';
          meta.data.forEach((bar, i) => {
            c.font = (data[i] === mx ? '700 ' : '600 ') + '13px Poppins';
            c.fillStyle = data[i] === mx ? warna : '#475569';
            c.fillText(new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(data[i]) + (rata ? '' : ' soal'), bar.x, bar.y - 4);
          });
          c.restore();
        } };
        return new Chart(cv, { type: 'bar', plugins: [angkaDiAtas], data: { labels: rows.map(r => r.label), datasets: [{ label: 'Jumlah', data: rows.map(r => r.skor), backgroundColor: rows.map(r => r.skor === mx ? warna : warna + '66'), borderRadius: 8, maxBarThickness: 60 }] }, options: { layout: { padding: { top: 22 } }, scales: { y: { beginAtZero: true, ticks: { precision: 0, font: fnt }, grid: { color: '#e2e8f0' }, title: { display: true, text: rata ? 'Rata-rata jumlah soal per siswa' : 'Jumlah soal', font: fnt } }, x: { ticks: { font: fnt }, grid: { display: false } } }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => rata ? ` rata-rata ${c.parsed.y} soal per siswa` : ` ${c.parsed.y} soal` } } } } });
      }
      const ds = [{ label: 'Skor', data: rows.map(r => r.pct), backgroundColor: warna + '33', borderColor: warna, borderWidth: 2.5, pointBackgroundColor: '#fff', pointBorderColor: warna, pointRadius: 4, fill: true }];
      if (pemb) ds.push({ label: 'Rata-rata kelas', data: pemb.map(r => r.pct), backgroundColor: 'rgba(245,158,11,.12)', borderColor: '#F59E0B', borderDash: [5, 4], borderWidth: 2, pointRadius: 2, fill: true });
      return new Chart(cv, { type: 'radar', data: { labels: rows.map(r => peBungkus(r.label)), datasets: ds }, options: { layout: { padding: { top: 8, bottom: 8, left: 14, right: 14 } }, scales: { r: { min: 0, max: 100, ticks: { display: false, stepSize: 100 / 3 }, pointLabels: { font: { family: 'Poppins', size: 10.5 } }, grid: { color: '#e2e8f0' }, angleLines: { color: '#e2e8f0' } } }, plugins: { legend: { display: !!pemb, position: 'bottom', labels: { font: fnt, boxWidth: 12 } }, tooltip: { callbacks: { title: it => rows[it[0].dataIndex].label, label: c => { const o = (c.datasetIndex ? pemb : rows)[c.dataIndex]; return ` ${c.dataset.label}: ${o.skor}/${o.hi}`; } } } } } });
    }

    // Satu kartu hasil per tes (radar/donat + batang tingkat + insight + saran)
    function peKartu(wadah, prefix, id, m, pemb, charts, labelDom) {
      const meta = PE_META[id], skor = peSkor(m, id), rows = peTingkatDim(id, skor);
      const kand = rows.map((_, i) => i).filter(i => !(id === 'T04' && i === 4));
      const mx = Math.max(...kand.map(i => skor[i])), mn = Math.min(...kand.map(i => skor[i]));
      const top = kand.filter(i => skor[i] === mx), low = kand.filter(i => skor[i] === mn);
      const nm = a => a.map(i => rows[i].label).join(', ');
      const key = id === 'T05' ? m[meta.dom] : PE_KUNCI[id][top[0]];
      const inter = cacheInterpretasi.find(r => r[0] == id && (r[1] == key || r[1] == m[meta.dom]));
      const saran = inter && inter[3] ? inter[3] : '';
      const bars = rows.map((o, i) => `<div class="pd-bar${top.includes(i) ? ' top' : ''}"><div class="pd-bar-l">${peEsc(o.label)}</div><div class="pd-track"><i style="width:${o.pct}%"></i></div><div class="pd-bar-v">${o.persenSaja ? o.pct + '%' : o.skor + '<small>/' + o.hi + '</small>'}</div>${o.tingkat ? `<span class="pd-chip ${o.tingkat.toLowerCase()}">${o.tingkat}</span>` : ''}</div>`).join('');
      const catBar = id === 'T03'
        ? `<p class="pd-cat"><b>Cara membaca:</b> angka di atas batang = ${labelDom ? 'rata-rata jumlah soal per siswa (bisa berupa desimal, karena dirata-ratakan dari seluruh siswa di kelas)' : 'jumlah soal yang dipilih'} untuk tiap gaya belajar. Tes ini punya ${Math.round(rows[0].hi)} soal, dan tiap soal menawarkan ketiga gaya sebagai pilihan, jadi total ketiga batang selalu ${Math.round(rows[0].hi)}. Persentase di samping = bagian gaya tersebut dari total soal. Gaya dengan jumlah tertinggi adalah gaya belajar dominan.</p>`
        : `<p class="pd-cat"><b>Cara membaca:</b> angka seperti ${rows[0].skor}<small>/${rows[0].hi}</small> = skor pada dimensi itu dari skor maksimum yang mungkin. Rendah / Sedang / Tinggi = posisi skor pada sepertiga bawah / tengah / atas rentang skor tes, bukan perbandingan dengan siswa lain.</p>`;
      const html = `<div class="pd-card" style="--w:${meta.warna}">
        <div class="pd-card-h"><span class="pd-ico"><i class="fa-solid ${meta.ikon}"></i></span><div><small>${id}</small><b>${meta.nama}</b></div></div>
        <div class="pd-dom">${labelDom || (peDominanList(id, m).length > 1 ? 'Hasil dominan (skor seri)' : 'Hasil dominan')}<b>${peEsc(labelDom ? peIstilah(m[meta.dom]) : peDominanTeks(id, m))}</b></div>
        <div class="pd-cv"><canvas id="${prefix}"></canvas></div>
        <div class="pd-bars">${bars}${catBar}</div>
        ${id === 'T05' ? `<div class="pd-tot">Total skor <b>${m[39]}</b></div>` : ''}
        <div class="pd-ins kuat"><i class="fa-solid fa-star"></i><div><small>Kekuatan</small><b>${peEsc(nm(top))}</b></div></div>
        ${mx === mn ? '' : `<div class="pd-ins kembang"><i class="fa-solid fa-seedling"></i><div><small>Area pengembangan</small><b>${peEsc(nm(low))}</b></div></div>`}
        ${saran ? `<details class="pd-saran"><summary><i class="fa-regular fa-lightbulb"></i> Saran pengembangan</summary><p>${peEsc(saran)}</p></details>` : ''}
        ${id === 'T04' ? '<p class="pd-cat">Ketidakstabilan Emosi yang tinggi berarti lebih mudah cemas, bukan nilai yang lebih baik.</p>' : ''}
      </div>`;
      wadah.insertAdjacentHTML('beforeend', html);
      charts.push(peBuatChart(document.getElementById(prefix), id, rows, meta.warna, pemb, !!labelDom));
    }

    // Header profil: cincin progres + lima hasil dominan
    function peHeroHTML(judul, sub, m) {
      const ids = Object.keys(PE_META), n = ids.filter(id => peAda(m, id)).length;
      const chips = ids.map(id => { const t = PE_META[id], ada = peAda(m, id); return `<div class="pd-profil${ada ? '' : ' kosong'}" style="--w:${t.warna}"><i class="fa-solid ${t.ikon}"></i><div><small>${t.pendek}</small><b>${ada ? peEsc(peDominanTeks(id, m)) : 'Belum dikerjakan'}</b></div></div>`; }).join('');
      return `<div class="pd-hero"><div class="pd-ring" style="--p:${n * 20}"><span>${n}<small>/5 tes</small></span></div><div class="pd-hero-t"><h2>${peEsc(judul)}</h2><p>${peEsc(sub)}</p></div><div class="pd-profils">${chips}</div></div>`;
    }

    // DASHBOARD SISWA
    let siswaCharts = [];
    function renderDashboardKeren() {
      siswaCharts.forEach(c => c.destroy()); siswaCharts = [];
      const m = peGabung(cacheHasil.filter(r => r[0] == sessionData.nisn_nip));
      document.getElementById('siswa-hero').innerHTML = peHeroHTML('Halo, ' + sessionData.nama + '!', `Kelas ${sessionData.kelas} · profil dari tes yang sudah kamu selesaikan`, m);
      const w = document.getElementById('chart-wrapper'); w.innerHTML = '';
      const ids = Object.keys(PE_META).filter(id => peAda(m, id));
      if (!ids.length) { w.innerHTML = '<div class="pd-kosong"><i class="fa-solid fa-hourglass-start"></i><p>Selesaikan minimal 1 tes untuk memunculkan grafik.</p></div>'; return; }
      ids.forEach(id => peKartu(w, 's' + id, id, m, null, siswaCharts));
    }

    // ==========================================
    // MESIN CETAK PDF (VERSI MASTERPIECE - FONT: lihat shared/cetak.css)
    // ==========================================
    // Waktu tes disimpan format Indonesia "14/12/2026, 10.30.00" yang tidak bisa dibaca new Date().
    function bacaWaktuTes(str) {
      if (!str) return null;
      const m = String(str).match(/^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/);
      const d = m ? new Date(+m[3], +m[2] - 1, +m[1]) : new Date(str);
      return isNaN(d.getTime()) ? null : d;
    }

    // Tanggal tanda tangan pilihan Guru BK; string kosong = otomatis.
    function tanggalTtdPilihan() {
      const v = (document.getElementById('guru-tgl-ttd') || {}).value;
      if (!v) return '';
      const [y, b, h] = v.split('-').map(Number);
      return new Date(y, b - 1, h).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    }

    // ==========================================
    // GRAFIK UNTUK CETAK HASIL (SVG + div, tanpa Chart.js supaya tajam & stabil saat print)
    // Rentang skor (minimum-maksimum) dihitung dari Bank_Soal: jumlah soal & jumlah opsi per
    // dimensi, jadi ikut berubah otomatis kalau soal ditambah/dikurangi.
    // Tingkat Rendah/Sedang/Tinggi = sepertiga bawah/tengah/atas rentang skor tes
    // (posisi pada skala tes, BUKAN perbandingan dengan siswa lain).
    // ==========================================
    const PE_KUNCI = {
      T01: ['Realistic','Investigative','Artistic','Social','Enterprising','Conventional'],
      T02: ['Linguistik','Logika','Spasial','Kinestetik','Musikal','Interpersonal','Intrapersonal','Naturalis','Eksistensial'],
      T03: ['Visual','Auditori','Kinestetik'],
      T04: ['Openness','Conscientiousness','Extraversion','Agreeableness','Neuroticism'],
      T05: ['Manajemen Waktu','Motivasi & Presensi','Konsentrasi & Strategi','Regulasi Digital','Kecemasan & Integritas']
    };
    // Cadangan bila Bank_Soal belum termuat (sesuai komposisi soal saat ini)
    const PE_RENTANG_CADANGAN = { T01: [7, 28], T02: [6, 24], T04: [10, 50], T05: [8, 32] };
    const PE_CSS_WARNA = '-webkit-print-color-adjust:exact;print-color-adjust:exact;';

    const peEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

    // [minimum, maksimum] satu soal, mengikuti rumus penilaian di simpan hasil tes
    function peRentangSoal(idTes, soal) {
      const nopt = Math.max(1, [4, 5, 6, 7, 8].filter(i => soal[i] && soal[i] !== '-').length);
      const kat = String(soal[9] || '');
      if (idTes === 'T05') return kat.includes('(F)') ? [5 - nopt, 4] : [1, nopt];
      const kurang = (idTes === 'T01' || idTes === 'T02') ? 1 : 0; // T01/T02: poin dikurangi 1
      return [5 - (nopt - 1) - kurang, 5 - kurang];
    }

    // [[min,maks], ...] satu pasang per dimensi sesuai urutan kunci
    function peRentangDimensi(idTes, kunciList) {
      const cadangan = PE_RENTANG_CADANGAN[idTes];
      const bank = (typeof cacheBankSoal !== 'undefined' && Array.isArray(cacheBankSoal)) ? cacheBankSoal : [];
      const hasil = kunciList.map(() => [0, 0]);
      let ada = false;
      bank.filter(s => s[1] === idTes).forEach(s => {
        const k = String(s[9] || '').replace(' (F)', '').replace(' (U)', '');
        const i = kunciList.indexOf(k);
        if (i < 0) return;
        const [lo, hi] = peRentangSoal(idTes, s);
        hasil[i][0] += lo; hasil[i][1] += hi; ada = true;
      });
      return hasil.map(r => (ada && r[1] > r[0]) ? r : cadangan);
    }

    function peTingkat(skor, lo, hi) {
      const p = (skor - lo) / (hi - lo);
      if (p >= 2 / 3 - 1e-9) return 'Tinggi';
      if (p >= 1 / 3 - 1e-9) return 'Sedang';
      return 'Rendah';
    }

    function peChip(tingkat) {
      const gaya = {
        Tinggi: 'background:#1E3A8A;color:#ffffff;border:1px solid #1E3A8A;',
        Sedang: 'background:#ffffff;color:#1E3A8A;border:1px solid #1E3A8A;',
        Rendah: 'background:#E5E7EB;color:#374151;border:1px solid #6B7280;'
      }[tingkat];
      return `<span style="display:inline-block;width:50px;text-align:center;font-size:11px;line-height:15px;border-radius:8px;flex:none;${gaya}">${tingkat}</span>`;
    }

    // Persentase bulat yang jumlahnya tepat 100 (metode sisa terbesar)
    function pePersen(nilai) {
      const total = nilai.reduce((a, b) => a + b, 0);
      if (!total) return nilai.map(() => 0);
      const mentah = nilai.map(v => v * 100 / total);
      const hasil = mentah.map(Math.floor);
      const sisa = 100 - hasil.reduce((a, b) => a + b, 0);
      mentah.map((m, i) => ({ i, s: m - hasil[i] })).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, sisa).forEach(o => { hasil[o.i]++; });
      return hasil;
    }

    // Batang horizontal: panjang = posisi skor pada rentang min-maks, garis tegak = batas tingkat
    function peBatang(items, lebar, tinggiBaris) {
      return items.map(o => {
        const p = Math.max(0, Math.min(1, (o.skor - o.lo) / (o.hi - o.lo)));
        const teb = o.tebal ? 'font-weight:bold;' : '';
        return `<div style="display:flex;align-items:center;gap:6px;min-height:${tinggiBaris}px;font-size:11px;">
          <div style="width:130px;flex:none;text-align:right;${teb}">${peEsc(o.label)}</div>
          <div style="position:relative;width:${lebar}px;height:11px;background:#E5E7EB;flex:none;">
            <div style="position:absolute;left:0;top:0;bottom:0;width:${Math.round(p * lebar)}px;background:${o.tebal ? '#1E3A8A' : '#8C9BC0'};"></div>
            <div style="position:absolute;left:${Math.round(lebar / 3)}px;top:-3px;bottom:-3px;width:1px;background:#374151;"></div>
            <div style="position:absolute;left:${Math.round(2 * lebar / 3)}px;top:-3px;bottom:-3px;width:1px;background:#374151;"></div>
          </div>
          <div style="width:44px;flex:none;${teb}">${o.skor}<span style="font-weight:normal;color:#555;">/${o.hi}</span></div>
          ${peChip(peTingkat(o.skor, o.lo, o.hi))}
        </div>`;
      }).join('');
    }

    // Radar n sumbu (dipakai T01). Pusat = skor minimum, tepi = skor maksimum; cincin putus-putus = batas tingkat.
    function peRadar(info, tebal) {
      const W = 340, H = 250, cx = 170, cy = 125, R = 82, n = info.length;
      const sudut = i => (-90 + 360 * i / n) * Math.PI / 180;
      const t = (i, r) => [cx + r * Math.cos(sudut(i)), cy + r * Math.sin(sudut(i))];
      const f = v => v.toFixed(1);
      const poli = r => Array.from({ length: n }, (_, i) => t(i, r).map(f).join(',')).join(' ');
      const sumbu = Array.from({ length: n }, (_, i) => { const [x, y] = t(i, R); return `<line x1="${cx}" y1="${cy}" x2="${f(x)}" y2="${f(y)}" stroke="#9CA3AF" stroke-width="1"/>`; }).join('');
      const data = info.map((o, i) => t(i, R * Math.max(0, Math.min(1, (o.skor - o.lo) / (o.hi - o.lo)))));
      const titik = data.map((p, i) => `<circle cx="${f(p[0])}" cy="${f(p[1])}" r="${tebal(i) ? 5 : 3.5}" fill="#1E3A8A"/>`).join('');
      const teks = info.map((o, i) => {
        const [lx, ly] = t(i, R + 14);
        const c = Math.cos(sudut(i)), s = Math.sin(sudut(i));
        const anchor = c > 0.3 ? 'start' : (c < -0.3 ? 'end' : 'middle');
        let y1, y2;
        if (s < -0.5) { y1 = ly - 12; y2 = ly; } else if (s > 0.5) { y1 = ly + 8; y2 = ly + 21; } else { y1 = ly - 2; y2 = ly + 11; }
        const gaya = tebal(i) ? 'font-weight="bold" fill="#1E3A8A"' : 'fill="#111111"';
        return `<text x="${f(lx)}" y="${f(y1)}" text-anchor="${anchor}" font-size="11" ${gaya}>${peEsc(o.label)}</text><text x="${f(lx)}" y="${f(y2)}" text-anchor="${anchor}" font-size="11" font-weight="bold" ${gaya}>${o.skor}</text>`;
      }).join('');
      const ringkas = info.map(o => `${o.label} ${o.skor}`).join(', ');
      return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik radar: ${peEsc(ringkas)}" style="flex:none;max-width:100%;height:auto;${PE_CSS_WARNA}">
        <polygon points="${poli(R)}" fill="#F3F4F6" stroke="#6B7280" stroke-width="1"/>
        <polygon points="${poli(R * 2 / 3)}" fill="none" stroke="#6B7280" stroke-width="1" stroke-dasharray="4 3"/>
        <polygon points="${poli(R / 3)}" fill="none" stroke="#6B7280" stroke-width="1" stroke-dasharray="4 3"/>
        ${sumbu}
        <polygon points="${data.map(p => p.map(f).join(',')).join(' ')}" fill="#1E3A8A" fill-opacity="0.25" stroke="#1E3A8A" stroke-width="2.5" stroke-linejoin="round"/>
        ${titik}${teks}</svg>`;
    }

    // Grafik per tes. skor = array angka sesuai urutan label.
    function peGrafikHTML(idTes, labels, skor, totalSkor) {
      const maks = Math.max(...skor);
      const kunci = PE_KUNCI[idTes];
      const catatan = (teks) => `<div style="font-size:10.5px;color:#444;margin-top:4px;line-height:1.35;">${teks}</div>`;
      const CAT_SKALA = 'Panjang batang/jarak dari pusat = posisi skor pada rentang minimum-maksimum tes. Garis tegak (atau cincin putus-putus) = batas Rendah / Sedang / Tinggi, yaitu sepertiga rentang. Ini posisi pada skala tes, bukan perbandingan dengan siswa lain.';

      if (idTes === 'T03') {
        const total = skor.reduce((a, b) => a + b, 0);
        const persen = pePersen(skor);
        const LB = 230;
        const baris = skor.map((v, i) => {
          const dom = v === maks;
          const teb = dom ? 'font-weight:bold;' : '';
          const lebarIsi = total ? Math.round(v / total * LB) : 0;
          return `<div style="display:flex;align-items:center;gap:6px;min-height:26px;font-size:11px;">
            <div style="width:130px;flex:none;text-align:right;${teb}">${peEsc(labels[i])}</div>
            <div style="position:relative;width:${LB}px;height:11px;background:#E5E7EB;flex:none;">
              <div style="position:absolute;left:0;top:0;bottom:0;width:${lebarIsi}px;background:${dom ? '#1E3A8A' : '#8C9BC0'};"></div>
            </div>
            <div style="flex:none;white-space:nowrap;${teb}">${persen[i]}% <span style="font-weight:normal;color:#555;">(${v} dari ${total} soal)</span></div>
          </div>`;
        }).join('');
        return `<div style="${PE_CSS_WARNA}margin-bottom:8px;">${baris}</div>`;
      }

      const rentang = peRentangDimensi(idTes, kunci);
      const info = labels.map((l, i) => ({ label: l, skor: skor[i], lo: rentang[i][0], hi: rentang[i][1], i }));

      if (idTes === 'T01') {
        const huruf = ['R', 'I', 'A', 'S', 'E', 'C'];
        const tebal = i => skor[i] === maks;
        const kode = info.slice().sort((a, b) => b.skor - a.skor || a.i - b.i).slice(0, 3).map(o => huruf[o.i]).join(' · ');
        const baris = info.map(o => `<div style="display:flex;align-items:center;gap:6px;border-bottom:1px solid #e5e7eb;min-height:21px;${tebal(o.i) ? 'font-weight:bold;' : ''}"><div style="flex:1;">${peEsc(o.label)}</div><div style="width:48px;text-align:right;">${o.skor}<span style="font-weight:normal;color:#555;">/${o.hi}</span></div>${peChip(peTingkat(o.skor, o.lo, o.hi))}</div>`).join('');
        return `<div style="${PE_CSS_WARNA}margin-bottom:8px;"><div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;">${peRadar(info, tebal)}<div style="flex:1;min-width:220px;font-size:11px;"><div style="color:#444;">Kode minat (3 skor tertinggi; seri mengikuti urutan R-I-A-S-E-C)</div><div style="font-size:24px;font-weight:bold;color:#1E3A8A;letter-spacing:2px;line-height:1.2;">${kode}</div><div style="margin-top:6px;">${baris}</div></div></div></div>`;
      }

      if (idTes === 'T02') {
        const urut = skor.slice().sort((a, b) => b - a);
        const ambang = urut[Math.min(2, urut.length - 1)];
        const items = info.slice().sort((a, b) => b.skor - a.skor || a.i - b.i).map(o => ({ ...o, tebal: o.skor >= ambang }));
        return `<div style="${PE_CSS_WARNA}margin-bottom:8px;">${peBatang(items, 230, 21)}</div>`;
      }

      if (idTes === 'T04') {
        const items = info.map(o => ({ ...o, tebal: o.skor === maks }));
        return `<div style="${PE_CSS_WARNA}margin-bottom:8px;">${peBatang(items, 230, 26)}${catatan('Pada Ketidakstabilan Emosi, skor tinggi berarti lebih mudah cemas, bukan nilai yang lebih baik.')}</div>`;
      }

      if (idTes === 'T05') {
        const items = info.map(o => ({ ...o, tebal: o.skor === maks }));
        const lo = info.reduce((a, o) => a + o.lo, 0), hi = info.reduce((a, o) => a + o.hi, 0);
        const tot = Number(totalSkor) || skor.reduce((a, b) => a + b, 0);
        const frak = v => Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
        const LB = 220; // lebar batang kategori
        const batas = [0, frak(60), frak(90), frak(120), 1];
        const nama = ['Kurang', 'Cukup', 'Baik', 'Sangat Baik'];
        const aktif = tot > 120 ? 3 : tot > 90 ? 2 : tot > 60 ? 1 : 0; // sama dengan penentuan kategori saat simpan
        const segmen = nama.map((n, i) => `<div style="width:${Math.round((batas[i + 1] - batas[i]) * LB)}px;background:${i === aktif ? '#1E3A8A' : '#E5E7EB'};${i > 0 ? 'border-left:1px solid #1E3A8A;' : ''}"></div>`).join('');
        const panel = `<div style="flex:1;min-width:210px;font-size:11px;">
          <div style="font-weight:bold;color:#1E3A8A;">Total skor</div>
          <div><span style="font-size:30px;font-weight:bold;color:#1E3A8A;line-height:1.1;">${tot}</span> <span style="color:#444;">dari ${hi} (rentang ${lo}-${hi})</span></div>
          <div style="margin:4px 0 16px 0;">Kategori: <b>${nama[aktif]}</b></div>
          <div style="position:relative;width:${LB}px;">
            <div style="position:absolute;left:${Math.round(frak(tot) * LB) - 6}px;top:-11px;width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid #111111;"></div>
            <div style="display:flex;height:14px;border:1px solid #1E3A8A;box-sizing:content-box;width:${LB}px;">${segmen}</div>
          </div>
          <div style="margin-top:4px;color:#444;font-size:10.5px;">Kurang ≤ 60 · Cukup 61-90 · Baik 91-120 · Sangat Baik &gt; 120</div>
        </div>`;
        return `<div style="${PE_CSS_WARNA}margin-bottom:8px;"><div style="display:flex;flex-wrap:wrap;gap:14px;align-items:flex-start;"><div style="flex:none;">${peBatang(items, 150, 28)}</div>${panel}</div>${catatan('Skor lebih tinggi = kebiasaan lebih baik (soal negatif sudah dibalik).')}</div>`;
      }
      return '';
    }

    async function triggerPrint(role, targetMode) {
      proAlert.fire({ title: 'Menyusun Dokumen...', text: 'Mengekstrak deskripsi dan saran dari database.', allowOutsideClick: false, didOpen: () => { Swal.showLoading() } });
      
      try {
        // Cari baris ini di dalam triggerPrint dan ganti:
        if(cacheHasil.length === 0 || cacheInterpretasi.length === 0 || cacheMentah.length === 0 || typeof cacheMasterTes === 'undefined') {
          const [h, i, m, mt] = await Promise.all([fetchData('Rekap_Hasil_Akhir'), fetchData('Norma_Interpretasi'), fetchData('Jawaban_Mentah'), fetchData('Master_Tes')]);
          cacheHasil = h; cacheInterpretasi = i; cacheMentah = m; window.cacheMasterTes = mt;
        }

        let targetDataArray = [];
        if (role === 'siswa') { targetDataArray = cacheHasil.filter(row => row[0] == sessionData.nisn_nip); } 
        else if (role === 'guru') {
          if (targetMode === 'massal') targetDataArray = cacheHasil.filter(row => row[3] == document.getElementById("guru-select-kelas").value);
          else targetDataArray = cacheHasil.filter(row => row[0] == document.getElementById("guru-input-nisn").value.trim());
        }

        if(targetDataArray.length === 0) return proAlert.fire('Data Kosong', 'Belum ada data tes yang dapat dicetak.', 'warning');

        // Penggabungan Baris Hasil
        let mergedDataMap = {};
        targetDataArray.forEach(row => {
          let nisn = row[0];
          if(!mergedDataMap[nisn]) mergedDataMap[nisn] = [...row];
          else { for(let i=7; i<=40; i++) { if(row[i] !== "") mergedDataMap[nisn][i] = row[i]; } }
        });
        const dataSip = Object.values(mergedDataMap);

        const printType = role === 'siswa' ? (targetMode === 'all' ? 'all' : document.getElementById("select-tes-siswa").value) : (targetMode === 'massal' ? document.getElementById("guru-select-tes").value : 'all');

        // Komponen Kop Surat
        const sek = sessionData.profilSekolah;
        // Kosongkan jika logo tidak ada di database (tidak pakai logo bawaan/sembarang)
        const logoKiri = sek[9] && sek[9].length > 5 ? sek[9] : '';
        const logoKanan = sek[10] && sek[10].length > 5 ? sek[10] : '';

        // Setiap logo dibungkus kotak berlebar tetap (75px) supaya teks di tengah
        // tidak geser, baik saat logo ada 0, 1, maupun 2-duanya.
        const logoKiriHTML = logoKiri
          ? `<img src="${logoKiri}" style="max-width:75px;max-height:75px;object-fit:contain;" onerror="this.style.display='none'">`
          : '';
        const logoKananHTML = logoKanan
          ? `<img src="${logoKanan}" style="max-width:75px;max-height:75px;object-fit:contain;" onerror="this.style.display='none'">`
          : '';

        const kopHTML = `
          <div style="display: flex; align-items: center; border-bottom: 4px double black; padding-bottom: 10px; margin-bottom: 15px; text-align: center;">
            <div style="width:75px;flex:0 0 75px;text-align:center;">${logoKiriHTML}</div>
            <div style="flex-grow: 1; line-height: 1.2;">
              <div style="font-size: 15px;">${sek[0].toUpperCase()}</div>
              <div style="font-size: 15px;">${sek[1].toUpperCase()}</div>
              <div style="font-size: 15px;">${((window.SUPERAPP_IDENTITAS || {}).header3 || '').toUpperCase()}</div>
              <div style="font-size: 20px; font-weight: bold; margin: 4px 0;">${sek[2].toUpperCase()}</div>
              <div style="font-size: 14px; font-weight: bold;">${sek[3].toUpperCase()}</div>
              <div style="font-size: 11px; font-weight: normal; margin-top: 3px;">${formatAlamatDuaBaris(sek[4])[0]}</div>
              <div style="font-size: 11px; font-weight: normal;">${formatAlamatDuaBaris(sek[4])[1]}</div>
              <div style="font-size: 11px; font-weight: normal;">${(window.SUPERAPP_IDENTITAS || {}).alamat2 || ''}</div>
            </div>
            <div style="width:75px;flex:0 0 75px;text-align:center;">${logoKananHTML}</div>
          </div>
        `;

        // Format Tanggal Indonesia
        const formatHariTanggal = (tglStr) => {
          const d = bacaWaktuTes(tglStr);
          if (!d) return '.....................................';
          const hari = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'][d.getDay()];
          const bulan = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'][d.getMonth()];
          return `${hari}, ${d.getDate()} ${bulan} ${d.getFullYear()}`;
        };

        // Fungsi Cerdas Pembuat Kotak Tes
        const buildTesBox = (idTes, judul, labels, scores, dominanVal, durasiTesIni, tanggalTesIni, totalSkor) => {
          scores = scores.map(v => Number(v) || 0);
          let maxVal = Math.max(...scores), minVal = Math.min(...scores);
          let domLabels = labels.filter((_, i) => scores[i] == maxVal).join(', ');
          let lowLabels = labels.filter((_, i) => scores[i] == minVal).join(', ');

          // Skor seri di puncak (T01-T04): semua kategori yang seri ikut ditampilkan uraiannya,
          // kategori yang tersimpan sebagai "dominan" selalu di urutan pertama.
          let kunciTop = [dominanVal];
          if (idTes !== 'T05' && PE_KUNCI[idTes]) {
            PE_KUNCI[idTes].forEach((k, i) => { if (scores[i] === maxVal && !kunciTop.includes(k)) kunciTop.push(k); });
          }
          const banyak = kunciTop.length > 1;

          // Ambil Interpretasi (Deskripsi & Saran) untuk tiap kategori yang tampil
          const uraianHTML = kunciTop.map(k => {
            const inter = cacheInterpretasi.find(r => r[0] == idTes && r[1] == k) || ["","","Deskripsi belum tersedia.","Saran belum tersedia."];
            const deskripsi = inter[2] ? inter[2] : "Deskripsi belum tersedia.";
            const saran = inter[3] ? inter[3] : "Saran belum tersedia.";
            const tag = banyak ? ` (${k})` : '';
            return `
            <div style="background: #f8fafc; padding: 6px 8px; border-left: 3px solid #1E3A8A; margin-bottom: 5px; text-align: justify; -webkit-print-color-adjust: exact; print-color-adjust: exact;">
              <b>Deskripsi${tag}:</b> ${deskripsi}
            </div>
            <div style="background: #fffbeb; padding: 6px 8px; border-left: 3px solid #F59E0B; margin-bottom: 5px; text-align: justify; -webkit-print-color-adjust: exact; print-color-adjust: exact;">
              <b>Saran${tag}:</b> ${saran}
            </div>`;
          }).join('');
          const statusTeks = kunciTop.join(' · ');

          // Durasi ditampilkan di header kotak hanya saat mode cetak semua tes
          let tanggalHTML = tanggalTesIni ? ` <span style="font-weight: normal;">| Tanggal: ${tanggalTesIni.split(', ')[1] || tanggalTesIni}</span>` : '';
          let durasiHTML = durasiTesIni ? ` <span style="font-weight: normal;">| Durasi: ${durasiTesIni}</span>` : '';

          return `
          <div style="border: 1px solid black; padding: 10px; margin-bottom: 12px; page-break-inside: avoid; font-size: 12px; border-radius: 5px;">
            <div style="background: #f0f0f0; padding: 5px 10px; font-weight: bold; border-bottom: 1px solid black; margin: -10px -10px 10px -10px; font-size: 13px;">
              ${judul} - Status: ${statusTeks}${tanggalHTML}${durasiHTML}
            </div>
            ${peGrafikHTML(idTes, labels, scores, totalSkor)}
            <div style="display: flex; justify-content: space-between; gap: 10px; border-top: 1px dashed #aaa; padding-top: 8px; margin-bottom: 8px;">
              <span style="color: #047857;"><b>Skor tertinggi:</b> ${domLabels} (${maxVal})</span>
              <span style="color: #b91c1c;"><b>Skor terendah:</b> ${lowLabels} (${minVal})</span>
            </div>
            ${uraianHTML}
          </div>`;
        };

        const printContainer = document.getElementById("print-container"); printContainer.innerHTML = "";

        let tercetak = 0;
        dataSip.forEach(row => {
          let nisn = row[0];
          
          // Lacak Tanggal & Durasi dari Jawaban Mentah
          let riwayatSiswa = cacheMentah.filter(r => r[1] == nisn);
          if (printType !== 'all') riwayatSiswa = riwayatSiswa.filter(r => r[7] == printType);
          
          let barisTerakhir = riwayatSiswa.length > 0 ? riwayatSiswa[riwayatSiswa.length - 1] : ["", "", "", "", "", "", "", "", "Belum Ada", ""];
          let tglTesLengkap = formatHariTanggal(barisTerakhir[0]);
          // Durasi di tabel biodata atas hanya relevan saat cetak 1 tes spesifik.
          // Saat cetak semua tes, durasi dipindahkan ke masing-masing kotak hasil tes di bawah.
          let durasiTes = barisTerakhir[8] ? barisTerakhir[8] : "-";

          // Ambil durasi khusus per idTes (dipakai saat printType === 'all')
          const getDurasiPerTes = (idTesSpesifik) => {
            let riwayatTesIni = cacheMentah.filter(r => r[1] == nisn && r[7] == idTesSpesifik);
            let barisTesIni = riwayatTesIni.length > 0 ? riwayatTesIni[riwayatTesIni.length - 1] : null;
            return barisTesIni && barisTesIni[8] ? barisTesIni[8] : "-";
          };

          // Tanggal per tes (percobaan terakhir) untuk kotak hasil, dipakai saat printType === 'all'
          const getTanggalPerTes = (idTesSpesifik) => {
            const baris = riwayatSiswa.filter(r => r[7] == idTesSpesifik).pop();
            return formatHariTanggal(baris ? baris[0] : '');
          };

          // Cetak semua tes dengan tanggal berbeda: tampilkan rentang "Periode Tes"
          let labelTanggal = 'Hari, Tanggal', isiTanggal = tglTesLengkap;
          if (printType === 'all') {
            const terakhirPerTes = {};
            riwayatSiswa.forEach(r => { terakhirPerTes[r[7]] = r[0]; });
            const urut = Object.values(terakhirPerTes).map(bacaWaktuTes).filter(Boolean).sort((a, b) => a - b);
            const tanpaHari = d => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
            if (urut.length && urut[0].toDateString() !== urut[urut.length - 1].toDateString()) {
              labelTanggal = 'Periode Tes';
              isiTanggal = `${tanpaHari(urut[0])} s.d. ${tanpaHari(urut[urut.length - 1])}`;
            }
          }

          // Header TTD Guru BK
          let ttdHTML = `
            <div style="width: 100%; margin-top: 30px; display: flex; justify-content: flex-end; page-break-inside: avoid; text-align: center;">
              <div style="width: 250px; font-size: 13px;">
                <p>${SUPERAPP_KOTA()}, ${(role === 'guru' && tanggalTtdPilihan()) || tglTesLengkap.split(', ')[1] || tglTesLengkap}</p>
                <p>Guru Bimbingan dan Konseling,</p>
                <p style="margin-top: 60px; font-weight: bold; text-decoration: underline;">${role === 'guru' ? sessionData.nama : '.....................................'}</p>
                <p>${role === 'guru' ? SUPERAPP_SAYA(sessionData.nisn_nip) : 'NIP. .....................................'}</p>
              </div>
            </div>`;

          let kontenTesHTML = '';

          // Mendapatkan Nama Tes dari database Master_Tes
          const getNamaTes = (id) => {
            const tes = cacheHasil.length > 0 ? { "T01":"Tes Minat Karir", "T02":"Tes Kecerdasan Majemuk", "T03":"Tes Gaya Belajar", "T04":"Tes Kepribadian", "T05":"Tes Kebiasaan Belajar" } : {};
            return tes[id] || id;
          };

          // Pembangunan kotak hasil dengan nama tes bersih
          if((printType === 'all' || printType === 'T01') && row[13]) {
            kontenTesHTML += buildTesBox('T01', getNamaTes('T01'), ['Realistik','Investigatif','Artistik','Sosial','Enterprising','Konvensional'], [row[7],row[8],row[9],row[10],row[11],row[12]], row[13], printType === 'all' ? getDurasiPerTes('T01') : null, printType === 'all' ? getTanggalPerTes('T01') : null);
          }
          if((printType === 'all' || printType === 'T02') && row[23]) {
            kontenTesHTML += buildTesBox('T02', getNamaTes('T02'), ['Linguistik','Logika-Matematika','Spasial','Kinestetik-Jasmani','Musikal','Interpersonal','Intrapersonal','Naturalis','Eksistensial'], [row[14],row[15],row[16],row[17],row[18],row[19],row[20],row[21],row[22]], row[23], printType === 'all' ? getDurasiPerTes('T02') : null, printType === 'all' ? getTanggalPerTes('T02') : null);
          }
          if((printType === 'all' || printType === 'T03') && row[27]) {
            kontenTesHTML += buildTesBox('T03', getNamaTes('T03'), ['Visual','Auditori','Kinestetik'], [row[24],row[25],row[26]], row[27], printType === 'all' ? getDurasiPerTes('T03') : null, printType === 'all' ? getTanggalPerTes('T03') : null);
          }
          if((printType === 'all' || printType === 'T04') && row[33]) {
            kontenTesHTML += buildTesBox('T04', getNamaTes('T04'), ['Keterbukaan','Kehati-hatian','Ekstraversi','Mudah Bersepakat','Ketidakstabilan Emosi'], [row[28],row[29],row[30],row[31],row[32]], row[33], printType === 'all' ? getDurasiPerTes('T04') : null, printType === 'all' ? getTanggalPerTes('T04') : null);
          }
          if((printType === 'all' || printType === 'T05') && row[40]) {
            kontenTesHTML += buildTesBox('T05', getNamaTes('T05'), ['Manajemen Waktu','Motivasi & Presensi','Konsentrasi & Strategi','Regulasi Diri (Penggunaan Gawai)','Kecemasan & Integritas'], [row[34],row[35],row[36],row[37],row[38]], row[40], printType === 'all' ? getDurasiPerTes('T05') : null, printType === 'all' ? getTanggalPerTes('T05') : null, row[39]);
          }

          if(kontenTesHTML === "") return; // belum ada tes terselesaikan: lewati, tidak dicetak (hemat kertas)
          tercetak++;

         // Menentukan judul rapor secara dinamis tanpa kode Txx
          const namaTesMap = { 
            "T01": "Tes Minat Karir", 
            "T02": "Tes Kecerdasan Majemuk", 
            "T03": "Tes Gaya Belajar", 
            "T04": "Tes Kepribadian", 
            "T05": "Tes Kebiasaan Belajar" 
          };
          
          const judulRapor = printType === 'all' 
            ? "DOKUMEN HASIL ASESMEN LENGKAP" 
            : `HASIL ASESMEN ${namaTesMap[printType] || printType}`.toUpperCase();
		  
		  // --- POTONGAN TAMBAHAN: LAMPIRAN TEORI OTOMATIS ---
          let infoTambahanHTML = '';
          
          if (typeof cacheMasterTes !== 'undefined') {
            if (printType !== 'all') {
              // Jika Cetak 1 Tes: Tampilkan dalam kotak
              const cariTes = cacheMasterTes.find(t => t[0] === printType);
              let deskripsiDB = cariTes && cariTes[2] ? cariTes[2] : "Deskripsi tidak ditemukan.";
              
              infoTambahanHTML = `
                <div style="border: 1px solid black; padding: 10px 15px; margin-bottom: 10px; border-radius: 5px; page-break-inside: avoid; background-color: #f8fafc;">
                  <div style="font-size: 13px; font-weight: bold; color: #1E3A8A; border-bottom: 1px solid #ccc; padding-bottom: 5px; margin-bottom: 8px;">
                    Informasi ${namaTesMap[printType] || printType}
                  </div>
                  <div style="font-size: 11px; text-align: justify; line-height: 1.5; color: #333;">
                    ${deskripsiDB}
                  </div>
                </div>
              `;
            } else {
              // Jika Cetak Semua Tes: Opsi 2 (Lampiran Daftar Teori di Bawah)
              let daftarTeori = '';
              
              // PERBAIKAN: Hanya ambil tes yang ada di dalam hasil cetakan (kontenTesHTML) siswa ini
              const tesYangDikerjakan = cacheMasterTes.filter(t => {
                const isTesUtama = ["T01", "T02", "T03", "T04", "T05"].includes(t[0]);
                // Cek apakah nama tes muncul di dalam HTML hasil tes siswa di atasnya
                const isAdaDiHasil = kontenTesHTML.includes(namaTesMap[t[0]]) || kontenTesHTML.includes(t[1]);
                
                return isTesUtama && isAdaDiHasil;
              });
              
              // Hanya tampilkan kotak lampiran JIKA ada minimal 1 tes yang dikerjakan
              if (tesYangDikerjakan.length > 0) {
                tesYangDikerjakan.forEach(tes => {
                  daftarTeori += `
                    <li style="margin-bottom: 6px;">
                      <b>${tes[1]}:</b> ${tes[2]}
                    </li>
                  `;
                });

                infoTambahanHTML = `
                  <div style="border-top: 2px solid black; margin-top: 15px; padding-top: 15px; page-break-inside: avoid;">
                    <h4 style="color: #1E3A8A; font-size: 13px; margin-bottom: 10px; text-transform: uppercase;">Lampiran: Keterangan & Landasan Teori Instrumen</h4>
                    <ul style="font-size: 11px; text-align: justify; padding-left: 20px; line-height: 1.5; color: #333; margin: 0;">
                      ${daftarTeori}
                    </ul>
                  </div>
                `;
              }
            }
          }
          // --- AKHIR POTONGAN TAMBAHAN ---

          printContainer.insertAdjacentHTML('beforeend', `
            <div class="print-page" style="font-family: var(--font-cetak); color: black; line-height: 1.4;">
              ${kopHTML}
              
              <table style="width: 100%; border-collapse: collapse; margin-bottom: 15px; font-size: 13px;">
                <tr>
                  <td width="15%"><b>Nama Siswa</b></td><td width="2%">:</td><td width="33%">${row[1]}</td>
                  <td width="15%"><b>${labelTanggal}</b></td><td width="2%">:</td><td width="33%">${isiTanggal}</td>
                </tr>
                <tr>
                  <td><b>NISN</b></td><td>:</td><td>${row[0]}</td>
                  ${printType === 'all' ? '<td></td><td></td><td></td>' : `<td><b>Durasi Tes</b></td><td>:</td><td>${durasiTes}</td>`}
                </tr>
                <tr>
                  <td><b>Kelas / JK</b></td><td>:</td><td>${row[3]} / ${row[2]}</td>
                  <td><b>Tahun Ajaran</b></td><td>:</td><td>${row[4]} (Smstr ${row[5]})</td>
                </tr>
              </table>

              <h3 style="text-align:center; background:#1E3A8A; color:white; padding:6px; margin-bottom:15px; font-size:14px; text-transform:uppercase; -webkit-print-color-adjust: exact; print-color-adjust: exact;">${judulRapor}</h3>
              
              ${kontenTesHTML}
			  ${infoTambahanHTML}
              ${ttdHTML}
            </div>
          `);
        });

        if (tercetak === 0) { printContainer.innerHTML = ""; return proAlert.fire('Belum Ada Data', 'Belum ada data tes terselesaikan, jadi tidak ada lembar yang dicetak.', 'info'); }
        proAlert.close(); setTimeout(() => { window.print(); }, 800);
      } catch (error) { 
        console.error(error);
        proAlert.fire('Error', 'Gagal memproses pembuatan PDF.', 'error'); 
      }
    }
	
	function showAppInfo() {
	  proAlert.fire({
		title: 'Tentang PersonaEdu',
		html: `<div style="text-align: left; font-size: 0.9rem;">
				 Persona Edu adalah platform Asesmen Diagnostik Non Kognitif untuk ${sessionData.profilSekolah ? sessionData.profilSekolah[2] : 'Sekolah Anda'}.<br><br>
				 <b>Pengembang:</b><br>Muhammad Hasratul (Mappaguru Online)<br><br>
				 Aplikasi ini dirancang untuk memetakan potensi dan kebiasaan akademik siswa secara akurat.
			   </div>`,
		icon: 'info',
		confirmButtonText: 'Tutup'
	  });
	}
	
	// ==========================================
	// TAMBAHAN: FITUR PENCARIAN NAMA SISWA
	// ==========================================

	async function siapkanDataSiswa() {
	  const datalist = document.getElementById('list-siswa');
	  if (datalist.options.length > 0) return;
	  await peMuatRoster();
	  if (datalist.options.length > 0) return;
	  const unik = new Map();
	  (window.cacheMasterSiswa || []).forEach(s => { if (s[3] && s[2]) unik.set(String(s[3]), `${s[3]} - ${s[2]} - ${s[5] || '-'}`); });
	  cacheHasil.forEach(r => { if (r[0] && r[1] && !unik.has(String(r[0]))) unik.set(String(r[0]), `${r[0]} - ${r[1]} - ${r[3] || '-'}`); });
	  unik.forEach(v => { const o = document.createElement('option'); o.value = v; datalist.appendChild(o); });
	}

	function prosesCetakIndividu() {
	  const inputEl = document.getElementById('guru-input-nisn');
	  const nilaiAsli = inputEl.value; // Contoh: "123456789 - Budi Santoso - IX A"
	  
	  if (!nilaiAsli) {
		alert("Silakan ketik atau pilih nama siswa terlebih dahulu!");
		return;
	  }
	  
	  // Trik Cerdas: Ambil NISN-nya saja (karakter sebelum spasi pertama)
	  const nisnSaja = nilaiAsli.split(' ')[0]; 
	  
	  // Ubah isi input sementara jadi NISN agar sistem cetak tidak error
	  inputEl.value = nisnSaja;
	  
	  // Panggil fungsi cetak asli buatan Bapak
	  triggerPrint('guru', 'individu');
	  
	  // Kembalikan nama lengkap ke kotak input dengan jeda waktu sedikit
	  setTimeout(() => {
		inputEl.value = nilaiAsli;
	  }, 1000);
	}
	
	// ==========================================
    // SISTEM MASTER ANALITIK GURU BK (DASHBOARD PRO & PAGINATION)
    // ==========================================

    let tabelCurrentPage = 1;
    const tabelRowsPerPage = 10;
    let tabelFilteredData = [];
    let guruChartsList = []; // Menyimpan instance chart agar bisa dihancurkan/update

    function showSubMenuGuru(menuId, btnElement) {
      document.querySelectorAll('.sub-menu-guru').forEach(el => el.style.display = 'none');
      document.getElementById(menuId).style.display = 'block';
      
      if(btnElement) {
        document.querySelectorAll('#page-guru .nav-buttons .btn').forEach(b => b.classList.remove('active'));
        btnElement.classList.add('active');
      }
      
      if(menuId === 'guru-dash') { populateKelasDropdowns(); updateDashDropdownSiswa(); }
      if(menuId === 'guru-data') { populateKelasDropdowns(); filterDataTabel(); }
      if(menuId === 'guru-info') renderInfoGuru();
    }

    // --- FITUR 1: SINKRONISASI DATA ---
    async function syncDataGuru() {
      proAlert.fire({ title: 'Menyinkronkan...', text:'Menarik data real-time dari server.', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      try {
        const [h, m, mt] = await Promise.all([fetchData('Rekap_Hasil_Akhir'), fetchData('Jawaban_Mentah'), fetchData('Master_Tes')]);
        cacheHasil = h; cacheMentah = m; window.cacheMasterTes = mt; window.cacheMasterSiswa = null;
        if(document.getElementById('guru-dash').style.display === 'block') updateDashDropdownSiswa();
        if(document.getElementById('guru-data').style.display === 'block') filterDataTabel();
        proAlert.fire({ title: 'Sinkronisasi Sukses!', icon: 'success', timer: 1500, showConfirmButton: false });
      } catch(e) { proAlert.fire('Gagal', 'Koneksi ke server terputus.', 'error'); }
    }

    function populateKelasDropdowns() {
      const selectDash = document.getElementById("dash-select-kelas");
      const selectTabel = document.getElementById("tabel-select-kelas");
      if (selectDash.options.length === 0) {
        Array.from(sessionData.listKelas).sort().forEach(k => {
          selectDash.insertAdjacentHTML('beforeend', `<option value="${k}">Kelas ${k}</option>`);
          selectTabel.insertAdjacentHTML('beforeend', `<option value="${k}">Kelas ${k}</option>`);
        });
      }
    }

    // --- FITUR 2: PAGINATION TABEL SISWA ---
    // --- FITUR 2: PAGINATION TABEL SISWA (DIPERBAIKI) ---
    function filterDataTabel() {
      const kls = document.getElementById("tabel-select-kelas").value;
      const rawData = cacheHasil.filter(r => r[3] == kls);
      
      // LOGIKA MERGE: Gabungkan baris data dengan NISN yang sama
      let mergedMap = {};
      rawData.forEach(row => {
        let nisn = row[0];
        if(!mergedMap[nisn]) {
          mergedMap[nisn] = [...row]; // Copy data pertama
        } else {
          // Timpa kolom hasil tes (kolom 7 sampai 40) jika ada isinya
          for(let i=7; i<=40; i++) { 
            if(row[i] !== "") mergedMap[nisn][i] = row[i]; 
          }
        }
      });
      
      tabelFilteredData = Object.values(mergedMap);
      tabelCurrentPage = 1;
      renderTabelSiswa();
    }

    function ubahHalaman(step) {
      tabelCurrentPage += step;
      renderTabelSiswa();
    }

    function renderTabelSiswa() {
      const tbody = document.getElementById("tbody-siswa");
      tbody.innerHTML = "";
      
      const totalPages = Math.ceil(tabelFilteredData.length / tabelRowsPerPage) || 1;
      const start = (tabelCurrentPage - 1) * tabelRowsPerPage;
      const end = start + tabelRowsPerPage;
      const paginatedData = tabelFilteredData.slice(start, end);

      paginatedData.forEach((row, index) => {
        // Trik visual: Buat badge hijau jika sudah isi, abu-abu strip jika kosong
        const t01 = row[13] ? `<span style="background:#dcfce7; color:#166534; padding:4px 8px; border-radius:12px; font-size:0.75rem; font-weight:bold;">${peDominanTeks('T01', row)}</span>` : `<span style="color:#ccc;">-</span>`;
        const t02 = row[23] ? `<span style="background:#dcfce7; color:#166534; padding:4px 8px; border-radius:12px; font-size:0.75rem; font-weight:bold;">${peDominanTeks('T02', row)}</span>` : `<span style="color:#ccc;">-</span>`;
        const t03 = row[27] ? `<span style="background:#dcfce7; color:#166534; padding:4px 8px; border-radius:12px; font-size:0.75rem; font-weight:bold;">${peDominanTeks('T03', row)}</span>` : `<span style="color:#ccc;">-</span>`;
        const t04 = row[33] ? `<span style="background:#dcfce7; color:#166534; padding:4px 8px; border-radius:12px; font-size:0.75rem; font-weight:bold;">${peDominanTeks('T04', row)}</span>` : `<span style="color:#ccc;">-</span>`;
        const t05 = row[40] ? `<span style="background:#dcfce7; color:#166534; padding:4px 8px; border-radius:12px; font-size:0.75rem; font-weight:bold;">${peDominanTeks('T05', row)}</span>` : `<span style="color:#ccc;">-</span>`;

        tbody.insertAdjacentHTML('beforeend', `
          <tr style="border-bottom: 1px solid #e2e8f0; transition: 0.2s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
            <td style="padding: 12px;">${start + index + 1}</td>
            <td style="padding: 12px; font-weight: 600; color: var(--primary);">
              ${row[1]} <br><span style="font-size:0.75rem; color:#666; font-weight:normal;">NISN: ${row[0]}</span>
            </td>
            <td style="padding: 12px; text-align:center;">${t01}</td>
            <td style="padding: 12px; text-align:center;">${t02}</td>
            <td style="padding: 12px; text-align:center;">${t03}</td>
            <td style="padding: 12px; text-align:center;">${t04}</td>
            <td style="padding: 12px; text-align:center;">${t05}</td>
            <td style="padding: 12px; text-align: center; height:100%;">
              <button class="btn btn-danger" style="padding: 6px 12px; font-size: 0.85rem;" onclick="hapusDataSiswa('${row[0]}', '${row[1]}')" title="Manajemen Hapus Data"><i class="fa-solid fa-trash"></i> Hapus</button>
            </td>
          </tr>
        `);
      });

      document.getElementById("page-info").innerText = `Halaman ${tabelCurrentPage} dari ${totalPages}`;
      document.getElementById("btn-prev-page").disabled = tabelCurrentPage === 1;
      document.getElementById("btn-next-page").disabled = tabelCurrentPage >= totalPages;
    }

    // Eksekusi API Hapus Data (Versi Pilihan Spesifik)
    async function hapusDataSiswa(nisn, nama) {
      // Cek tes apa saja yang sudah dikerjakan siswa ini dari data yang sudah di-merge
      const dataSiswa = tabelFilteredData.find(r => r[0] == nisn);
      if(!dataSiswa) return;

      let optionsHTML = '<option value="ALL" style="color:red; font-weight:bold;">🚨 HAPUS SEMUA RIWAYAT TES</option>';
      if (dataSiswa[13] !== "") optionsHTML += '<option value="T01">Hanya T01: Minat Karir</option>';
      if (dataSiswa[23] !== "") optionsHTML += '<option value="T02">Hanya T02: Kecerdasan Majemuk</option>';
      if (dataSiswa[27] !== "") optionsHTML += '<option value="T03">Hanya T03: Gaya Belajar</option>';
      if (dataSiswa[33] !== "") optionsHTML += '<option value="T04">Hanya T04: Kepribadian</option>';
      if (dataSiswa[40] !== "") optionsHTML += '<option value="T05">Hanya T05: Kebiasaan Belajar</option>';

      const { value: testToDel } = await proAlert.fire({ 
        title: 'Manajemen Data Siswa', 
        html: `<p style="font-size:0.9rem; margin-bottom:15px; text-align:left;">Pilih data tes milik <b>${nama}</b> yang ingin dihapus dari server:</p>
               <select id="swal-select-hapus" class="input-control" style="font-weight:bold;">${optionsHTML}</select>`, 
        icon: 'warning', 
        showCancelButton: true, 
        confirmButtonColor: '#dc2626',
        confirmButtonText: '<i class="fa-solid fa-trash-can"></i> Eksekusi Hapus',
        preConfirm: () => { return document.getElementById('swal-select-hapus').value; }
      });

      if(testToDel) {
        proAlert.fire({ title: 'Menghapus Data...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        try {
          const resApi = await fetch(API_URL, {
            method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify({ action: "delete_siswa", nisn: nisn, id_tes: testToDel })
          });
          const result = await resApi.json();
          
          if(result.status === "success") {
            // Hapus dari memori lokal dengan cerdas
            if (testToDel === "ALL") {
              cacheHasil = cacheHasil.filter(r => r[0] != nisn);
              cacheMentah = cacheMentah.filter(r => r[1] != nisn);
            } else {
              cacheMentah = cacheMentah.filter(r => !(r[1] == nisn && r[7] == testToDel));
              let domIdx = {"T01":13, "T02":23, "T03":27, "T04":33, "T05":40}[testToDel];
              cacheHasil = cacheHasil.filter(r => !(r[0] == nisn && r[domIdx] !== ""));
            }
            
            filterDataTabel(); // Render ulang tabel dan pagination
            if(document.getElementById('guru-dash').style.display === 'block') updateDashDropdownSiswa(); // Refresh chart jika terbuka
            
            proAlert.fire('Berhasil', 'Data berhasil dibersihkan dari database.', 'success');
          } else { 
            proAlert.fire('Gagal', result.message, 'error'); 
          }
        } catch(e) { 
          proAlert.fire('Error', 'Gagal koneksi ke server API.', 'error'); 
        }
      }
    }

    // --- FITUR 3: DASHBOARD PRO GURU (RINGKASAN KELAS & INDIVIDU) ---
    async function peMuatRoster() {
      if (window.cacheMasterSiswa) return;
      try { window.cacheMasterSiswa = await fetchData('Master_Siswa'); } catch (e) { window.cacheMasterSiswa = []; }
    }

    // Roster kelas (Master_Siswa) + siapa pun yang sudah punya hasil; tiap siswa membawa gabungan hasilnya
    function peDaftarKelas(kls) {
      const peta = new Map();
      (window.cacheMasterSiswa || []).filter(s => s[5] == kls).forEach(s => peta.set(String(s[3]), { nisn: String(s[3]), nama: s[2], rows: [] }));
      cacheHasil.filter(r => r[3] == kls).forEach(r => {
        const k = String(r[0]); if (!peta.has(k)) peta.set(k, { nisn: k, nama: r[1], rows: [] });
        peta.get(k).rows.push(r);
      });
      return [...peta.values()].map(s => { s.m = peGabung(s.rows); s.n = Object.keys(PE_META).filter(id => peAda(s.m, id)).length; return s; })
        .sort((a, b) => String(a.nama).localeCompare(String(b.nama)));
    }

    // Baris rata-rata kelas (angka rata-rata per dimensi, dominan = yang terbanyak)
    function peRataKelas(daftar) {
      const avg = new Array(41).fill('');
      Object.keys(PE_META).forEach(id => {
        const t = PE_META[id], sel = daftar.filter(s => peAda(s.m, id)); if (!sel.length) return;
        for (let i = t.a; i < t.a + t.n; i++) avg[i] = +(sel.reduce((a, s) => a + Number(s.m[i]), 0) / sel.length).toFixed(1);
        if (id === 'T05') avg[39] = +(sel.reduce((a, s) => a + Number(s.m[39] || 0), 0) / sel.length).toFixed(1);
        avg[t.dom] = peModus(sel.map(s => s.m[t.dom]));
      });
      return avg;
    }

    async function updateDashDropdownSiswa() {
      const kls = document.getElementById('dash-select-kelas').value;
      const sel = document.getElementById('dash-select-siswa');
      sel.innerHTML = `<option value="ALL">🌟 Ringkasan & Rata-Rata Kelas</option>`;
      await peMuatRoster();
      peDaftarKelas(kls).forEach(s => sel.insertAdjacentHTML('beforeend', `<option value="${peEsc(s.nisn)}">${peEsc(s.nama)} (${s.n}/5 tes)</option>`));
      renderDashChartGuru();
    }

    function peLompatSiswa(nisn) { document.getElementById('dash-select-siswa').value = nisn; renderDashChartGuru(); }

    async function renderDashChartGuru() {
      const wadah = document.getElementById('guru-chart-wrapper'), ring = document.getElementById('guru-ringkasan');
      guruChartsList.forEach(c => c.destroy()); guruChartsList = []; wadah.innerHTML = ''; ring.innerHTML = '';
      await peMuatRoster();
      const kls = document.getElementById('dash-select-kelas').value, nisn = document.getElementById('dash-select-siswa').value;
      const daftar = peDaftarKelas(kls), ids = Object.keys(PE_META);
      if (!daftar.length) { wadah.innerHTML = '<div class="pd-kosong"><i class="fa-solid fa-folder-open"></i><p>Belum ada data siswa di kelas ini.</p></div>'; return; }
      const avg = peRataKelas(daftar);

      if (nisn !== 'ALL') {
        const s = daftar.find(x => x.nisn === nisn); if (!s) return;
        ring.innerHTML = peHeroHTML(s.nama, `Kelas ${kls} · NISN ${s.nisn} · garis putus-putus oranye = rata-rata kelas`, s.m);
        const ada = ids.filter(id => peAda(s.m, id));
        if (!ada.length) { wadah.innerHTML = '<div class="pd-kosong"><i class="fa-solid fa-hourglass-start"></i><p>Siswa ini belum menyelesaikan tes apa pun.</p></div>'; return; }
        ada.forEach(id => peKartu(wadah, 'g' + id, id, s.m, peAda(avg, id) ? peTingkatDim(id, peSkor(avg, id)) : null, guruChartsList));
        return;
      }

      const tot = daftar.length, p5 = daftar.filter(s => s.n === 5).length, nol = daftar.filter(s => s.n === 0).length, sebagian = tot - p5 - nol;
      const kpi = [['fa-users', '#1E3A8A', tot, 'Total siswa'], ['fa-circle-check', '#059669', p5, 'Selesai 5 tes'], ['fa-spinner', '#d97706', sebagian, 'Baru sebagian'], ['fa-circle-xmark', '#dc2626', nol, 'Belum mulai']]
        .map(k => `<div class="pd-kpi" style="--w:${k[1]}"><i class="fa-solid ${k[0]}"></i><b>${k[2]}</b><small>${k[3]}</small></div>`).join('');
      const prog = ids.map(id => { const t = PE_META[id], c = daftar.filter(s => peAda(s.m, id)).length; return `<div class="pd-prog" style="--w:${t.warna}"><span><i class="fa-solid ${t.ikon}"></i> ${t.pendek}</span><div class="pd-track"><i style="width:${Math.round(c * 100 / tot)}%"></i></div><b>${c}/${tot}</b></div>`; }).join('');
      const sebar = ids.map(id => {
        const t = PE_META[id], c = {}; daftar.filter(s => peAda(s.m, id)).forEach(s => peDominanList(id, s.m).map(peIstilah).forEach(k => { c[k] = (c[k] || 0) + 1; }));
        const e = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 3); if (!e.length) return '';
        return `<div class="pd-sebar" style="--w:${t.warna}"><small>${t.pendek}</small>${e.map(x => `<span>${peEsc(x[0])} <b>${x[1]}</b></span>`).join('')}</div>`;
      }).join('');
      const belum = daftar.filter(s => s.n < 5).map(s => `<div class="pd-belum" onclick="peLompatSiswa('${peEsc(s.nisn)}')"><span>${peEsc(s.nama)}</span><span>${ids.filter(id => !peAda(s.m, id)).map(id => `<em>${id}</em>`).join('')}</span></div>`).join('');
      ring.innerHTML = `<div class="pd-kpis">${kpi}</div>
        <div class="pd-dua"><div class="pd-panel"><h4><i class="fa-solid fa-bars-progress"></i> Progres per tes</h4>${prog}</div><div class="pd-panel"><h4><i class="fa-solid fa-chart-simple"></i> Hasil dominan terbanyak di kelas</h4>${sebar || '<p class="pd-cat">Belum ada hasil.</p>'}</div></div>
        ${belum ? `<details class="pd-panel pd-det"><summary><i class="fa-solid fa-user-clock"></i> Belum menyelesaikan 5 tes (${tot - p5} siswa) - klik nama untuk melihat profilnya</summary>${belum}</details>` : ''}
        <h4 class="pd-sub"><i class="fa-solid fa-people-group"></i> Profil rata-rata Kelas ${peEsc(kls)}</h4>`;
      const ada = ids.filter(id => peAda(avg, id));
      if (!ada.length) { wadah.innerHTML = '<div class="pd-kosong"><i class="fa-solid fa-hourglass-start"></i><p>Belum ada siswa yang menyelesaikan tes.</p></div>'; return; }
      ada.forEach(id => peKartu(wadah, 'g' + id, id, avg, null, guruChartsList, 'Dominan di kelas'));
    }

    // --- FITUR 4: RENDER INFO GURU (DIPERBAIKI) ---
    async function renderInfoGuru() {
      const containerTeori = document.getElementById("list-teori-guru");
      if(containerTeori.innerHTML !== "" && !containerTeori.innerHTML.includes("Memuat")) return; 
      
      const icons = { "T01": "fa-briefcase", "T02": "fa-brain", "T03": "fa-eye", "T04": "fa-users", "T05": "fa-clock" };
      
      // Jika Master_Tes belum termuat, ambil dari server
      if(!window.cacheMasterTes || window.cacheMasterTes.length === 0) {
        containerTeori.innerHTML = "<p style='text-align:center; color:#666;'><i class='fa-solid fa-spinner fa-spin'></i> Memuat informasi instrumen dari server...</p>";
        window.cacheMasterTes = await fetchData('Master_Tes');
        containerTeori.innerHTML = ""; // Bersihkan teks loading
      }
      
      if(window.cacheMasterTes && window.cacheMasterTes.length > 0) {
        window.cacheMasterTes.forEach(t => {
          let iconList = icons[t[0]] || "fa-file-lines";
          containerTeori.insertAdjacentHTML('beforeend', `
            <li style="display: flex; gap: 15px; align-items: flex-start; padding-bottom: 15px; border-bottom: 1px dashed #cbd5e1;">
              <div style="background: rgba(30, 58, 138, 0.1); color: var(--primary); width: 45px; height: 45px; border-radius: 10px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 1.2rem;">
                <i class="fa-solid ${iconList}"></i>
              </div>
              <div style="flex-grow: 1; text-align: justify; line-height: 1.7;">
                <b style="color: var(--primary); font-size: 1.05rem; display: block; margin-bottom: 5px;">${t[0]} - ${t[1]}</b>
                <span style="font-size: 0.9rem; color: #475569;">${t[2]}</span>
              </div>
            </li>
          `);
        });
      } else {
        containerTeori.innerHTML = "<p style='text-align:center; color:#dc2626;'>Data instrumen belum tersedia di database.</p>";
      }
    }
	
	// ==========================================
    // MESIN MANAJEMEN TOKEN (GURU BK)
    // ==========================================
    
    // Penambahan routing menu untuk token
    const oldShowSubMenuGuru = showSubMenuGuru;
    showSubMenuGuru = function(menuId, btnElement) {
      oldShowSubMenuGuru(menuId, btnElement);
      if(menuId === 'guru-token') renderManajemenToken();
    };

    function generateTokenKecil() {
      const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
      let result = '';
      for (let i = 0; i < 6; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      return result;
    }

    async function renderManajemenToken() {
      const tbody = document.getElementById("tbody-token");
      tbody.innerHTML = "<tr><td colspan='3' style='text-align:center;'><i class='fa-solid fa-spinner fa-spin'></i> Menarik data token...</td></tr>";
      
      const dataToken = await fetchData('Database_Token');
      tbody.innerHTML = "";
      
      let tokenUmum = dataToken.find(r => r[0] === "TOKEN_TES_UMUM");
      let valUmum = tokenUmum ? tokenUmum[1] : "belum_diatur";
      
      // Baris Token Tes Umum
      tbody.insertAdjacentHTML('beforeend', `
        <tr style="background: #eff6ff;">
          <td style="padding: 12px; border: 1px solid #e2e8f0; font-weight:bold; color:var(--primary);">TOKEN TES UMUM (Akses Soal)</td>
          <td style="padding: 12px; border: 1px solid #e2e8f0; color: #dc2626; font-size: 1.2rem; font-family: monospace; text-align: center; font-weight:bold;" id="txt-TOKEN_TES_UMUM">${valUmum}</td>
          <td style="padding: 12px; border: 1px solid #e2e8f0; text-align: center;">
            <button class="btn btn-accent" onclick="updateTokenAction('TOKEN_TES_UMUM')"><i class="fa-solid fa-arrows-rotate"></i> Generate Baru</button>
          </td>
        </tr>
      `);

      // Baris Token Per Kelas
      Array.from(sessionData.listKelas).sort().forEach(kls => {
        let tokenKls = dataToken.find(r => r[0] === kls);
        let valKls = tokenKls ? tokenKls[1] : "belum_diatur";
        
        tbody.insertAdjacentHTML('beforeend', `
          <tr style="transition: 0.2s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
            <td style="padding: 12px; border: 1px solid #e2e8f0; font-weight: 600;">Kelas ${kls} (Akses Login)</td>
            <td style="padding: 12px; border: 1px solid #e2e8f0; text-align: center; font-family: monospace; font-size: 1.1rem;" id="txt-${kls}">${valKls}</td>
            <td style="padding: 12px; border: 1px solid #e2e8f0; text-align: center;">
              <button class="btn btn-outline" style="padding: 6px 12px; font-size: 0.85rem;" onclick="updateTokenAction('${kls}')"><i class="fa-solid fa-arrows-rotate"></i> Generate</button>
            </td>
          </tr>
        `);
      });
    }

    async function updateTokenAction(tipeToken) {
      const tokenBaru = generateTokenKecil();
      proAlert.fire({ title: 'Menyimpan Token...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      
      try {
        const resApi = await fetch(API_URL, {
          method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "update_token", tipe_token: tipeToken, kode_token: tokenBaru })
        });
        const result = await resApi.json();
        
        if (result.status === "success") {
          document.getElementById(`txt-${tipeToken}`).innerText = tokenBaru;
          proAlert.fire({ title: 'Berhasil!', html: `Token baru untuk ${tipeToken}: <br><b style="font-size:1.5rem; color:#dc2626; font-family:monospace;">${tokenBaru}</b>`, icon: 'success' });
        } else {
          proAlert.fire('Gagal', result.message, 'error');
        }
      } catch(e) {
        proAlert.fire('Error', 'Gagal update token ke server.', 'error');
      }
    }
	
	// ==========================================
    // MESIN CETAK TABEL REKAPITULASI KELAS (SUPER FIX)
    // ==========================================
    
    function setPrintOrientation(mode) {
      let style = document.getElementById('print-orientation-style');
      if(!style) {
        style = document.createElement('style');
        style.id = 'print-orientation-style';
        document.head.appendChild(style);
      }
      style.innerHTML = `@media print { @page { size: A4 ${mode}; margin: 1cm; } }`;
    }

    async function triggerPrintTabelRekap() {
      const kls = document.getElementById("guru-select-kelas").value;
      const tesType = document.getElementById("guru-select-tes").value;
      if(!kls) return proAlert.fire('Perhatian', 'Pilih kelas terlebih dahulu.', 'warning');

      proAlert.fire({ title: 'Menyusun Tabel...', text: 'Sinkronisasi data siswa...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

      try {
        // Pastikan cacheHasil tidak kosong
        if(cacheHasil.length === 0) cacheHasil = await fetchData('Rekap_Hasil_Akhir');
        const masterSiswa = await fetchData('Master_Siswa');
        if(!window.cacheMasterTes) window.cacheMasterTes = await fetchData('Master_Tes');
        
        let siswaDiKelas = masterSiswa.filter(s => s[5] == kls);
        if(siswaDiKelas.length === 0) return proAlert.fire('Kosong', 'Tidak ada siswa di kelas ini.', 'info');
        
        siswaDiKelas.sort((a, b) => String(a[2]).localeCompare(String(b[2])));

        // 1. ORIENTASI KERTAS: Hanya T02 yang Landscape
        setPrintOrientation(tesType === 'T02' ? 'landscape' : 'portrait');

        // 2. LOGIKA MERGE & ANTI-ERROR NISN
        let mergedMap = {};
        cacheHasil.forEach(row => {
          let keyNISN = String(row[0]).trim();
          if(!mergedMap[keyNISN]) {
            mergedMap[keyNISN] = [...row];
          } else {
            for(let i=7; i<=40; i++) { 
              if(row[i] !== "" && row[i] !== undefined && row[i] !== null) {
                mergedMap[keyNISN][i] = row[i]; 
              }
            }
          }
        });
        let arrayMergedHasil = Object.values(mergedMap);

        // Fungsi Helper untuk mencegah nilai 0 dianggap kosong
        const c = (val) => (val !== undefined && val !== "") ? val : '-';

        // 3. HEADER KOLOM SESUAI PILIHAN
        let thHtml = '';
        if (tesType === 'all') {
          thHtml = `<th style="padding:8px; border:1px solid black;">Minat Karir</th><th style="padding:8px; border:1px solid black;">Kecerdasan Majemuk</th><th style="padding:8px; border:1px solid black;">Gaya Belajar</th><th style="padding:8px; border:1px solid black;">Kepribadian</th><th style="padding:8px; border:1px solid black;">Kebiasaan Belajar</th>`;
        } else if (tesType === 'T01') {
          thHtml = `<th style="padding:8px; border:1px solid black;">R</th><th style="padding:8px; border:1px solid black;">I</th><th style="padding:8px; border:1px solid black;">A</th><th style="padding:8px; border:1px solid black;">S</th><th style="padding:8px; border:1px solid black;">E</th><th style="padding:8px; border:1px solid black;">C</th><th style="padding:8px; border:1px solid black; background:#f0f0f0;">Dominan</th>`;
        } else if (tesType === 'T02') {
          thHtml = `<th style="padding:8px; border:1px solid black;">Ling</th><th style="padding:8px; border:1px solid black;">Log</th><th style="padding:8px; border:1px solid black;">Spas</th><th style="padding:8px; border:1px solid black;">Kin</th><th style="padding:8px; border:1px solid black;">Mus</th><th style="padding:8px; border:1px solid black;">Inter</th><th style="padding:8px; border:1px solid black;">Intra</th><th style="padding:8px; border:1px solid black;">Nat</th><th style="padding:8px; border:1px solid black;">Eks</th><th style="padding:8px; border:1px solid black; background:#f0f0f0;">Dominan</th>`;
        } else if (tesType === 'T03') {
          thHtml = `<th style="padding:8px; border:1px solid black;">Visual</th><th style="padding:8px; border:1px solid black;">Auditori</th><th style="padding:8px; border:1px solid black;">Kinestetik</th><th style="padding:8px; border:1px solid black; background:#f0f0f0;">Dominan</th>`;
        } else if (tesType === 'T04') {
          thHtml = `<th style="padding:8px; border:1px solid black;">Keterbukaan</th><th style="padding:8px; border:1px solid black;">Kehati-hatian</th><th style="padding:8px; border:1px solid black;">Ekstraversi</th><th style="padding:8px; border:1px solid black;">Mudah Bersepakat</th><th style="padding:8px; border:1px solid black;">Ketidakstabilan Emosi</th><th style="padding:8px; border:1px solid black; background:#f0f0f0;">Dominan</th>`;
        } else if (tesType === 'T05') {
          thHtml = `<th style="padding:8px; border:1px solid black;">Manajemen Waktu</th><th style="padding:8px; border:1px solid black;">Motivasi &amp; Presensi</th><th style="padding:8px; border:1px solid black;">Konsentrasi &amp; Strategi</th><th style="padding:8px; border:1px solid black;">Regulasi Diri (Penggunaan Gawai)</th><th style="padding:8px; border:1px solid black;">Kecemasan &amp; Integritas</th><th style="padding:8px; border:1px solid black; background:#f0f0f0;">Kategori</th>`;
        }

        // Loop Data Siswa
        let trHtml = '';
        siswaDiKelas.forEach((s, idx) => {
          let nisnTarget = String(s[3]).trim(); 
          let namaTarget = String(s[2]).trim().toLowerCase(); // Cadangan pencocokan
          let jk = (s[4] === 'Laki-laki' || s[4] === 'L' || s[4] === 'l') ? 'L' : 'P';
          
          // SUPER MATCHING: Cari berdasarkan NISN, jika gagal otomatis cari pakai Nama Lengkap
          let hasil = arrayMergedHasil.find(r => 
            String(r[0]).trim() === nisnTarget || 
            String(r[1]).trim().toLowerCase() === namaTarget
          ) || [];
          
          let tdData = '';
          if (tesType === 'all') {
            tdData = `
              <td style="padding:6px; border:1px solid black; text-align:center;">${c(peDominanTeks('T01', hasil))}</td>
              <td style="padding:6px; border:1px solid black; text-align:center;">${c(peDominanTeks('T02', hasil))}</td>
              <td style="padding:6px; border:1px solid black; text-align:center;">${c(peDominanTeks('T03', hasil))}</td>
              <td style="padding:6px; border:1px solid black; text-align:center;">${c(peDominanTeks('T04', hasil))}</td>
              <td style="padding:6px; border:1px solid black; text-align:center;">${c(peDominanTeks('T05', hasil))}</td>`;
          } else if (tesType === 'T01') {
            tdData = `<td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[7])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[8])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[9])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[10])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[11])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[12])}</td><td style="padding:6px; border:1px solid black; text-align:center; font-weight:bold; background:#f8fafc;">${c(peDominanTeks('T01', hasil))}</td>`;
          } else if (tesType === 'T02') {
            tdData = `<td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[14])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[15])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[16])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[17])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[18])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[19])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[20])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[21])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[22])}</td><td style="padding:6px; border:1px solid black; text-align:center; font-weight:bold; background:#f8fafc;">${c(peDominanTeks('T02', hasil))}</td>`;
          } else if (tesType === 'T03') {
            tdData = `<td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[24])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[25])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[26])}</td><td style="padding:6px; border:1px solid black; text-align:center; font-weight:bold; background:#f8fafc;">${c(peDominanTeks('T03', hasil))}</td>`;
          } else if (tesType === 'T04') {
            tdData = `<td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[28])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[29])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[30])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[31])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[32])}</td><td style="padding:6px; border:1px solid black; text-align:center; font-weight:bold; background:#f8fafc;">${c(peDominanTeks('T04', hasil))}</td>`;
          } else if (tesType === 'T05') {
            tdData = `<td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[34])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[35])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[36])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[37])}</td><td style="padding:6px; border:1px solid black; text-align:center;">${c(hasil[38])}</td><td style="padding:6px; border:1px solid black; text-align:center; font-weight:bold; background:#f8fafc;">${c(peDominanTeks('T05', hasil))}</td>`;
          }

          trHtml += `
            <tr>
              <td style="padding:6px; border:1px solid black; text-align:center;">${idx+1}</td>
              <td style="padding:6px; border:1px solid black;">${s[2]}</td>
              <td style="padding:6px; border:1px solid black; text-align:center;">${nisnTarget}</td>
              <td style="padding:6px; border:1px solid black; text-align:center;">${jk}</td>
              ${tdData}
            </tr>`;
        });

        // Info Instrumen
        let infoInstrumen = '';
        if(tesType !== 'all') {
          let dataTes = window.cacheMasterTes.find(t => t[0] === tesType);
          if(dataTes) {
            infoInstrumen = `
              <div style="margin-top: 20px; font-size: 11px; text-align: justify; border: 1px dashed black; padding: 10px; background: #fafafa;">
                <b>Keterangan Instrumen (${dataTes[1]}):</b> ${dataTes[2]}
              </div>`;
          }
        }

        // Kop Surat
        const sek = sessionData.profilSekolah;
        // Kosongkan jika logo tidak ada di database (tidak pakai logo bawaan/sembarang)
        const logoKiri = sek[9] && sek[9].length > 5 ? sek[9] : '';
        const logoKanan = sek[10] && sek[10].length > 5 ? sek[10] : '';
        const logoKiriHTML = logoKiri
          ? `<img src="${logoKiri}" style="max-width:70px;max-height:70px;object-fit:contain;" onerror="this.style.display='none'">`
          : '';
        const logoKananHTML = logoKanan
          ? `<img src="${logoKanan}" style="max-width:70px;max-height:70px;object-fit:contain;" onerror="this.style.display='none'">`
          : '';

        // 4. JUDUL SESUAI NAMA TES
        const namaTesMap = {
          "T01": "MINAT KARIR (RIASEC)",
          "T02": "KECERDASAN MAJEMUK",
          "T03": "GAYA BELAJAR",
          "T04": "KEPRIBADIAN",
          "T05": "KEBIASAAN BELAJAR"
        };
        let judulLaporan = tesType === 'all' ? "REKAPITULASI HASIL ASESMEN KESELURUHAN" : `REKAPITULASI HASIL ASESMEN ${namaTesMap[tesType]}`;

        // 5. TANGGAL REAL-TIME
        const tglSekarang = new Date();
        const bulanIndo = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
        const formatTanggalCetak = `${tglSekarang.getDate()} ${bulanIndo[tglSekarang.getMonth()]} ${tglSekarang.getFullYear()}`;

        const printContainer = document.getElementById("print-container");

        printContainer.innerHTML = `
          <div class="print-page" style="font-family: var(--font-cetak); color: black; line-height: 1.4; font-size: 12px;">
            <div style="display: flex; align-items: center; border-bottom: 4px double black; padding-bottom: 10px; margin-bottom: 15px; text-align: center;">
              <div style="width:70px;flex:0 0 70px;text-align:center;">${logoKiriHTML}</div>
              <div style="flex-grow: 1; line-height: 1.2;">
                <div style="font-size: 14px;">${sek[0].toUpperCase()}</div>
                <div style="font-size: 14px;">${sek[1].toUpperCase()}</div>
                <div style="font-size: 14px;">${((window.SUPERAPP_IDENTITAS || {}).header3 || '').toUpperCase()}</div>
                <div style="font-size: 18px; font-weight: bold; margin: 4px 0;">${sek[2].toUpperCase()}</div>
                <div style="font-size: 13px; font-weight: bold;">${sek[3].toUpperCase()}</div>
                <!-- Tambahan Alamat Sekolah -->
                <div style="font-size: 11px; font-style: italic; margin-top: 2px;">${formatAlamatDuaBaris(sek[4])[0]}</div>
                <div style="font-size: 11px; font-style: italic;">${formatAlamatDuaBaris(sek[4])[1]}</div>
                <div style="font-size: 11px; font-style: italic;">${(window.SUPERAPP_IDENTITAS || {}).alamat2 || ''}</div>
              </div>
              <div style="width:70px;flex:0 0 70px;text-align:center;">${logoKananHTML}</div>
            </div>

            <h3 style="text-align:center; font-size:14px; text-transform:uppercase; margin-bottom:15px;">${judulLaporan}</h3>
            
            <div style="margin-bottom: 25px; font-weight:bold; text-align: center; text-transform: uppercase;">
              TAHUN AJARAN: ${sek[5]} (${sek[6]}) &nbsp;&nbsp;|&nbsp;&nbsp; KELAS: ${kls}
            </div>

            <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 11px;">
              <thead>
                <tr style="background: #e0e0e0; -webkit-print-color-adjust: exact; print-color-adjust: exact; text-align:center;">
                  <th style="padding:8px; border:1px solid black; width: 3%;">No</th>
                  <th style="padding:8px; border:1px solid black; width: 22%;">Nama Lengkap</th>
                  <th style="padding:8px; border:1px solid black; width: 10%;">NISN</th>
                  <th style="padding:8px; border:1px solid black; width: 5%;">L/P</th>
                  ${thHtml}
                </tr>
              </thead>
              <tbody>${trHtml}</tbody>
            </table>
            
            ${infoInstrumen}

            <div style="width: 100%; margin-top: 30px; display: flex; justify-content: flex-end; page-break-inside: avoid; text-align: center;">
              <div style="width: 250px; font-size: 12px;">
                <p>${SUPERAPP_KOTA()}, ${tanggalTtdPilihan() || formatTanggalCetak}</p>
                <p>Guru Bimbingan dan Konseling,</p>
                <p style="margin-top: 60px; font-weight: bold; text-decoration: underline;">${sessionData.nama}</p>
                <p>${SUPERAPP_SAYA(sessionData.nisn_nip)}</p>
              </div>
            </div>
          </div>
        `;

        proAlert.close();
        setTimeout(() => { 
          window.print(); 
          // Reset kembali ke portrait agar cetakan lain tidak ikut landscape
          setPrintOrientation('portrait'); 
        }, 800);

      } catch (error) {
        console.error(error);
        proAlert.fire('Error', 'Gagal memproses pembuatan tabel PDF.', 'error');
      }
    }
	
	// Tambahkan ini di bagian bawah fungsi appLogin atau di dalam window.onload
	// Agar nama sekolah langsung terisi saat aplikasi dibuka pertama kali
	async function loadSchoolHeader() {
	  const dataSekolah = await fetchData('Profil_Sekolah');
	  if (dataSekolah.length > 0) {
		const namaSekolah = dataSekolah[0][2]; // Kolom ke-3 adalah Nama Sekolah
		document.getElementById("login-school-name").innerText = namaSekolah;
	  }
	}

	// Jalankan fungsi ini saat aplikasi pertama kali dimuat
	// ---------------------------------------------------------
    // PEMULIHAN SESI: kalau ada sesi tersimpan di localStorage,
    // langsung masuk dashboard tanpa perlu login ulang. Identitas
    // tersimpan tetap dicocokkan ke data guru/siswa TERBARU dari
    // server (bukan password) -- kalau akunnya sudah dihapus/diubah,
    // otomatis diarahkan kembali ke halaman login.
    // ---------------------------------------------------------
    async function cobaPulihkanSesi() {
      const saved = ambilSesiLocal();
      if (!saved || !saved.role) { await loadSchoolHeader(); return; }

      proAlert.fire({ title: 'Memuat Sesi...', text: 'Menyambungkan kembali ke akun Anda.', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      try {
        const [dataGuru, dataSiswa, dataSekolah, dataSoal, dataMentah, dataHasil, dataInter] = await Promise.all([
          fetchData('Akun_Guru'), fetchData('Master_Siswa'), fetchData('Profil_Sekolah'), fetchData('Bank_Soal'), fetchData('Jawaban_Mentah'), fetchData('Rekap_Hasil_Akhir'), fetchData('Norma_Interpretasi')
        ]);

        if (dataSekolah.length > 0) {
          sessionData.profilSekolah = dataSekolah[0];
          sessionData.ta = dataSekolah[0][5]; sessionData.sem = dataSekolah[0][6];
          document.getElementById("header-school-name").innerText = dataSekolah[0][2];
          document.getElementById("login-school-name").innerText = dataSekolah[0][2];
        }
        cacheBankSoal = dataSoal; cacheMentah = dataMentah; cacheHasil = dataHasil; cacheInterpretasi = dataInter;

        let ditemukan = false;
        if (saved.role === 'guru') {
          const guru = dataGuru.find(r => r[3] == saved.nisn_nip);
          if (guru) {
            sessionData.role = 'guru'; sessionData.nama = guru[2]; sessionData.nisn_nip = guru[3];
            dataSiswa.forEach(s => sessionData.listKelas.add(s[5]));
            document.getElementById("page-login").style.display = "none"; document.getElementById("page-login").classList.remove("active");
            document.getElementById("app-header").style.display = "flex";
            setupGuruDashboard();
            ditemukan = true;
          }
        } else if (saved.role === 'siswa') {
          const siswa = dataSiswa.find(r => r[3] == saved.nisn_nip);
          if (siswa) {
            sessionData.role = 'siswa'; sessionData.nama = siswa[2]; sessionData.nisn_nip = siswa[3]; sessionData.jk = siswa[4]; sessionData.kelas = siswa[5];
            document.getElementById("page-login").style.display = "none"; document.getElementById("page-login").classList.remove("active");
            document.getElementById("app-header").style.display = "flex";
            setupSiswaDashboard();
            ditemukan = true;
          }
        }

        if (!ditemukan) { hapusSesiLocal(); }
        proAlert.close();
      } catch (e) {
        hapusSesiLocal();
        proAlert.close();
      }
    }

    // Jalankan fungsi ini saat aplikasi pertama kali dimuat
    window.onload = cobaPulihkanSesi;