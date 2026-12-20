// =========================================================================
        // PENGATURAN API BACKEND
        // =========================================================================
        const API_URL = SUPERAPP_CONFIG.fn("sipedas-api");

        // VARIABEL GLOBAL UNTUK MENAMPUNG DATA
        let dataTahunAjar = [];
        let dataKelas = [];
        let dataSemuaSiswa = [];
        let dataSemuaAbsen = [];
        let userAktif = {};

        // --- SESI LOGIN TERSIMPAN (biar tidak perlu login ulang tiap buka app) ---
        const SESI_KEY = 'sipedas_sesi';

        function simpanSesi(userData) {
            try { localStorage.setItem(SESI_KEY, JSON.stringify(userData)); } catch (e) { /* localStorage tidak tersedia, abaikan */ }
        }
        function muatSesi() {
            try {
                const raw = localStorage.getItem(SESI_KEY);
                return raw ? JSON.parse(raw) : null;
            } catch (e) { return null; }
        }
        function hapusSesi() {
            try { localStorage.removeItem(SESI_KEY); } catch (e) { /* abaikan */ }
        }
        // Dipanggil kalau token tersimpan ternyata sudah kedaluwarsa/ditolak server
        function sesiKadaluarsa() {
            hapusSesi();
            userAktif = {};
            document.getElementById('dashboard-screen').style.display = 'none';
            document.getElementById('login-screen').style.display = 'flex';
            document.getElementById('bottom-nav').style.cssText = 'display:none !important';
            Swal.fire({ icon: 'info', title: 'Sesi Berakhir', text: 'Silakan login kembali.' });
        }
		let dataSekolahGlobal = {};

        // --- FUNGSI FORMAT TANGGAL INDONESIA (PR No. 1) ---
        // FIX: Normalisasi tanggal dari GAS — bisa berupa Date object, ISO string dengan timezone,
        // atau string YYYY-MM-DD bersih. Fungsi ini selalu mengembalikan YYYY-MM-DD yang aman.
        function normalisasiTanggal(nilai) {
            if (!nilai) return '';
            // Jika sudah string YYYY-MM-DD bersih (10 karakter)
            if (typeof nilai === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(nilai)) return nilai;
            // Jika string ISO dengan 'T' (misal dari GAS: "2026-06-06T16:00:00.000Z")
            if (typeof nilai === 'string' && nilai.includes('T')) return nilai.split('T')[0];
            // Jika berupa Date object (GAS kadang kirim ini via JSON)
            if (nilai instanceof Date || (typeof nilai === 'object' && nilai !== null)) {
                const d = new Date(nilai);
                const yyyy = d.getFullYear();
                const mm = String(d.getMonth() + 1).padStart(2, '0');
                const dd = String(d.getDate()).padStart(2, '0');
                return `${yyyy}-${mm}-${dd}`;
            }
            // Fallback: ambil 10 karakter pertama
            return String(nilai).substring(0, 10);
        }
        function formatTanggalIndo(tglString) {
            if (!tglString) return '';
            // Pecah string 2026-06-07 menjadi array [2026, 06, 07]
            const parts = tglString.split('T')[0].split('-');
            const thn = parts[0];
            const bln = parseInt(parts[1], 10) - 1; // Kurangi 1 karena indeks bulan mulai dari 0
            const tgl = parseInt(parts[2], 10);
            
            const d = new Date(thn, bln, tgl);
            const hariList = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
            const bulanList = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
            
            return `${hariList[d.getDay()]}, ${tgl} ${bulanList[d.getMonth()]} ${thn}`;
        }

        async function fetchBackend(action, payload = {}) {
			payload.action = action;
			// Sertakan token di setiap request (kecuali login & setup)
			if (action !== 'login' && action !== 'setup' && userAktif.token) {
				payload.token = userAktif.token;
			}
			// Tandai request dari tamu
			if (userAktif.Role && userAktif.Role.toLowerCase() === 'tamu') {
				payload.guest = true;
			}

			// Timeout 15 detik agar UI tidak freeze jika server GAS lambat
			const controller = new AbortController();
			const timeout = setTimeout(() => controller.abort(), 15000);

			try {
				const response = await fetch(API_URL, {
					method: 'POST',
					body: JSON.stringify(payload),
					signal: controller.signal
				});
				clearTimeout(timeout);
				const hasil = await response.json();
				if (hasil.success && action === 'read' && payload.sheetName === 'Absen') tandaiWaktuData();
				return hasil;
			} catch (error) {
				clearTimeout(timeout);
				if (error.name === 'AbortError') {
					return { success: false, message: "Server tidak merespons (timeout 15 detik). Coba lagi." };
				}
				console.error('Error connecting to backend:', error);
				return { success: false, message: "Gagal terhubung ke server." };
			}
		}

        function showLoader(text = "Memproses...") {
            document.querySelector('#global-loader h3').innerText = text;
            document.getElementById('global-loader').style.display = 'flex';
        }

        function hideLoader() {
            document.getElementById('global-loader').style.display = 'none';
        }

        window.onload = async function() {
			if(API_URL === 'URL_WEB_APP_ANDA_DISINI') {
				Swal.fire('Info', 'Harap masukkan URL Web App Apps Script ke dalam kode terlebih dahulu.', 'info');
				return;
			}

			const today = new Date();
			const yyyy = today.getFullYear();
			const mm = String(today.getMonth() + 1).padStart(2, '0');
			const dd = String(today.getDate()).padStart(2, '0');
			document.getElementById('inp-tanggal').value = `${yyyy}-${mm}-${dd}`;
			document.getElementById('footer-tahun').innerText = yyyy;

			// Kalau ada sesi login tersimpan (bukan tamu), langsung masuk tanpa login ulang.
			// Validitas token tetap dicek ke server di inisialisasiDataAbsen() -- kalau
			// sudah kedaluwarsa, sesiKadaluarsa() otomatis mengembalikan ke layar login.
			const sesiTersimpan = muatSesi();
			if (sesiTersimpan && sesiTersimpan.token) {
				userAktif = sesiTersimpan;
				masukAplikasi(sesiTersimpan);
			}
		};

        // --- SISTEM LOGIN ---
        async function login() {
            const user = document.getElementById('username').value;
            const pass = document.getElementById('password').value;

            if(!user || !pass) {
                Swal.fire({ icon: 'warning', title: 'Oops...', text: 'Username dan Password wajib diisi!' });
                return;
            }

            showLoader("Tunggu Yah...");
			const res = await fetchBackend('login', { username: user, password: pass });
			hideLoader();

			if (res.success && res.data.length > 0) {
				const foundUser = res.data[0];
				userAktif = foundUser; // Sudah berisi token, tanpa password
				simpanSesi(foundUser);
				Swal.fire({
					icon: 'success',
					title: 'Login Berhasil',
					text: `Selamat datang kembali, ${foundUser.nama_petugas}!`,
					showConfirmButton: false,
					timer: 1500
				}).then(() => {
					masukAplikasi(foundUser);
				});
			} else {
				Swal.fire({ icon: 'error', title: 'Gagal', text: res.message || 'Username atau Password salah!' });
			}
        }

        function loginGuest() {
            Swal.fire({
                title: 'Masuk Sebagai Tamu?',
                text: "Anda hanya memiliki akses untuk melihat Rekap Absen.",
                icon: 'question',
                showCancelButton: true,
                confirmButtonColor: 'var(--primary)',
                cancelButtonColor: '#d33',
                confirmButtonText: 'Ya, Lanjutkan'
            }).then((result) => {
                if (result.isConfirmed) {
                    Swal.fire({ icon: 'success', title: 'Berhasil', showConfirmButton: false, timer: 1000 }).then(() => {
                        const guestUser = { nama_petugas: "Tamu", Role: "Tamu" };
                        userAktif = guestUser;
                        masukAplikasi(guestUser);
                    });
                }
            })
        }

        function logout() {
            Swal.fire({
                title: 'Keluar Aplikasi?',
                text: "Anda harus login kembali nanti.",
                icon: 'warning',
                showCancelButton: true,
                confirmButtonColor: 'var(--primary)',
                cancelButtonColor: '#d33',
                confirmButtonText: 'Keluar'
            }).then((result) => {
                if (result.isConfirmed) {
                    document.getElementById('dashboard-screen').style.display = 'none';
                    document.getElementById('login-screen').style.display = 'flex';
                    document.getElementById('password').value = '';
                    userAktif = {};
                    hapusSesi();
                    document.getElementById('bottom-nav').style.cssText = 'display:none !important';
                    Swal.fire({ icon: 'success', title: 'Berhasil Keluar', showConfirmButton: false, timer: 1000 });
                }
            })
        }

        // --- MANAJEMEN ANTARMUKA ---
        function masukAplikasi(userData) {
            // Tampilkan bottom nav jika layar HP
            if (window.innerWidth <= 768) {
                document.getElementById('bottom-nav').style.cssText = 'display:flex !important';
            }

            document.getElementById('login-screen').style.display = 'none';
            document.getElementById('dashboard-screen').style.display = 'flex';

            // Sync logo sidebar dari data sekolah yang sudah diambil saat login screen
			if (dataSekolahGlobal['logo_kanan'] && false) {
				const sidebarLogo = document.getElementById('sidebar-logo');
				if (sidebarLogo) sidebarLogo.src = dataSekolahGlobal['logo_kanan'];
			}

            // Update sidebar nama & role
            const namaLengkap = userData.nama_petugas || 'Pengguna';
            const inisial = namaLengkap.split(' ').map(w => w[0]).join('').substring(0, 2).toUpperCase();
            document.getElementById('sidebar-nama').innerText = namaLengkap;
            document.getElementById('sidebar-role').innerText = userData.Role || '-';
            // Update fallback inisial jika logo gagal
            const fallback = document.getElementById('sidebar-avatar-fallback');
            if (fallback) fallback.innerText = inisial;

            // Tampilkan tombol keluar di HP (dalam panel Tentang)
            // Pakai setTimeout agar DOM selesai render dulu
            setTimeout(() => {
                const btnKeluar = document.getElementById('btn-keluar-mobile');
                if (btnKeluar) {
                    // Selalu tampilkan, sembunyikan via CSS di desktop
                    btnKeluar.style.display = 'block';
                }
            }, 100);

            const role = userData.Role.toLowerCase();
            const navAbsen = document.getElementById('nav-absen');
            const navData = document.getElementById('nav-data');
            const kartuPerawatan = document.getElementById('kartu-perawatan-data');
            if (kartuPerawatan) kartuPerawatan.style.display = (role === 'tamu') ? 'none' : 'block';

            if (role === 'tamu') {
				navAbsen.style.display = 'none';
				navData.style.display = 'none';
				// Sembunyikan bottom nav absen & data untuk tamu
				const bnavAbsen = document.getElementById('bnav-absen');
				const bnavData  = document.getElementById('bnav-data');
				if (bnavAbsen) bnavAbsen.style.display = 'none';
				if (bnavData)  bnavData.style.display  = 'none';
				inisialisasiDataAbsen(); // Tetap load data untuk tamu
				switchMenu('menu-rekap', document.querySelector('.sidebar-menu li:nth-child(3)'));
			} else {
				navAbsen.style.display = 'flex';
				navData.style.display = 'flex';
				// Reset bottom nav agar tampil semua untuk non-tamu
				const bnavAbsen = document.getElementById('bnav-absen');
				const bnavData  = document.getElementById('bnav-data');
				if (bnavAbsen) bnavAbsen.style.display = '';
				if (bnavData)  bnavData.style.display  = '';
				switchMenu('menu-dashboard', document.querySelector('.sidebar-menu li:nth-child(1)'));
				inisialisasiDataAbsen();
			}
        }

        function switchMenu(menuId, element) {
			const items = document.querySelectorAll('.sidebar-menu li');
			items.forEach(item => item.classList.remove('active'));
			if(element) element.classList.add('active');

			const panels = document.querySelectorAll('.panel');
			panels.forEach(panel => panel.classList.remove('active'));
			document.getElementById(menuId).classList.add('active');

			// Refresh dashboard hanya jika data sudah siap
			if (menuId === 'menu-dashboard' && dataSemuaSiswa.length > 0) {
				refreshDashboard();
			}
		}

        function togglePass() {
            const passInput = document.getElementById('password');
            const toggleIcon = document.getElementById('togglePassword');
            if (passInput.type === 'password') {
                passInput.type = 'text';
                toggleIcon.classList.remove('fa-eye');
                toggleIcon.classList.add('fa-eye-slash');
            } else {
                passInput.type = 'password';
                toggleIcon.classList.remove('fa-eye-slash');
                toggleIcon.classList.add('fa-eye');
            }
        }

        function showAppInfo() {
            Swal.fire({
                icon: 'info',
                title: 'Tentang Aplikasi',
                html: `<b>S I P E D A S</b><br><br>
                       Didesain khusus untuk membantu pemantauan kedisiplinan dan kehadiran secara profesional.<br><br>
                       <i>Developer: Muhammad Hasratul</i>`,
                confirmButtonColor: 'var(--primary)'
            });
        }

        // --- INISIALISASI DATA AWAL ---
        async function inisialisasiDataAbsen() {
            showLoader("Menyiapkan Data Anda...");
            
            // Tarik 4 data sekaligus
           const [resSekolah, resTA, resKelas, resSiswa, resAbsen] = await Promise.all([
				fetchBackend('read', { sheetName: 'Sekolah' }),
				fetchBackend('read', { sheetName: 'Tahun_Ajar' }),
				fetchBackend('read', { sheetName: 'Kelas' }),
				fetchBackend('read', { sheetName: 'Siswa' }),
				fetchBackend('read', { sheetName: 'Absen' })
			]);
            
            hideLoader();

            // Kalau sesi tersimpan ternyata sudah kedaluwarsa/ditolak server (bukan mode tamu),
            // jangan lanjut render dgn data kosong -- balikkan ke layar login.
            const sesiInvalid = [resTA, resKelas, resSiswa, resAbsen]
                .some(r => !r.success && (r.message || '').toLowerCase().includes('sesi tidak valid'));
            if (sesiInvalid) { sesiKadaluarsa(); return; }

            if(resSekolah.success && resSekolah.data.length > 0) dataSekolahGlobal = resSekolah.data[0];
			if(resTA.success) dataTahunAjar = resTA.data.sort((a, b) =>
				String(a.tahun_ajaran).localeCompare(String(b.tahun_ajaran)) || (a.semester === 'Ganjil' ? -1 : 1));
			if(resKelas.success) dataKelas = resKelas.data;
			if(resSiswa.success) dataSemuaSiswa = resSiswa.data;
			if(resAbsen.success) dataSemuaAbsen = resAbsen.data;

            const selTA = document.getElementById('sel-tahun-ajar');
			const dataTA = document.getElementById('data-ta');
			selTA.innerHTML = '<option value="">-- Pilih Tahun Ajar --</option>';
			dataTA.innerHTML = '<option value="ALL">-- Semua Tahun Ajar & Semester --</option>';

			// Isi sel-tahun-ajar (menu absen) — tidak berubah
			dataTahunAjar.forEach(ta => {
				let isAktif = (ta.status_aktif && ta.status_aktif.toLowerCase() === 'aktif') ? 'selected' : '';
				selTA.innerHTML += `<option value="${ta.id_tahun_ajar}|${ta.semester}" ${isAktif}>${ta.tahun_ajaran} - Semester ${ta.semester}</option>`;
			});

			// Isi data-ta (panel Data Siswa) — grouping per tahun unik
			const tahunUnik = [...new Set(dataTahunAjar.map(ta => ta.tahun_ajaran))];
			tahunUnik.forEach(tahun => {
				// Opsi Semua Semester untuk tahun ini — value pakai prefix TAHUN§
				dataTA.innerHTML += `<option value="TAHUN§${tahun}">${tahun} - Semua Semester</option>`;
				// Opsi per semester — value pakai prefix SEMESTER§id
				dataTahunAjar
					.filter(ta => ta.tahun_ajaran === tahun)
					.forEach(ta => {
						dataTA.innerHTML += `<option value="SEMESTER§${ta.id_tahun_ajar}">${tahun} - Semester ${ta.semester}</option>`;
					});
			});

            // Pilihan awal rekap = periode aktif dari Ruang Data
			const taAktif = dataTahunAjar.find(ta => String(ta.status_aktif).toLowerCase() === 'aktif');
			if (taAktif) dataTA.value = `SEMESTER§${taAktif.id_tahun_ajar}`;

            const selKelas = document.getElementById('sel-kelas');
            selKelas.innerHTML = '<option value="">-- Pilih Kelas --</option>';
            dataKelas.forEach(k => {
                selKelas.innerHTML += `<option value="${k.id_kelas}">${k.nama_kelas}</option>`;
            });

            document.getElementById('rekap-kelas').innerHTML = '<option value="ALL">-- Semua Kelas --</option>' + selKelas.innerHTML;
            document.getElementById('data-kelas').innerHTML = selKelas.innerHTML;

            // PENTING: Panggil refreshDashboard SETELAH semua data siap
            inisialisasiFilterDashboard();
            refreshDashboard();
        }

        // --- MENU ABSENSI ---
        async function renderSiswa(lewatiSinkron = false) {
            const idKelas = document.getElementById('sel-kelas').value;
            const tgl = document.getElementById('inp-tanggal').value;
            const tbody = document.getElementById('tbody-siswa');
            const inputWali = document.getElementById('inp-wali');
            
            tbody.innerHTML = '';
			document.getElementById('summary-absen').style.display = 'none';
			document.getElementById('tabel-siswa').style.display = 'none';
			document.getElementById('btn-simpan-absen').style.display = 'none';
			document.getElementById('search-absen-wrap').style.display = 'none';
			document.getElementById('inp-cari-siswa').value = '';
			document.getElementById('info-hasil-cari').innerText = '';
			inputWali.value = '-';
            const btnHapusAbsen = document.getElementById('btn-hapus-absen');
            if (btnHapusAbsen) btnHapusAbsen.style.display = 'none';

            // PERINGATAN SABTU / MINGGU (murni di browser, tidak memanggil server)
            if (tgl) {
                const namaHari = namaHariAkhirPekan(tgl);
                if (namaHari && tglAkhirPekanDikonfirmasi !== tgl.split('T')[0]) {
                    const jawab = await Swal.fire({
                        icon: 'warning',
                        title: 'Hari ' + namaHari,
                        html: `Tanggal <b>${formatTanggalIndo(tgl)}</b> jatuh pada hari <b>${namaHari}</b>.<br>Yakin ingin mengisi absensi di hari ini?`,
                        showCancelButton: true,
                        confirmButtonText: 'Ya, Lanjutkan',
                        cancelButtonText: 'Ganti Tanggal',
                        confirmButtonColor: '#e67e22',
                        allowOutsideClick: false
                    });
                    if (!jawab.isConfirmed) {
                        tglAkhirPekanDikonfirmasi = null;
                        document.getElementById('inp-tanggal').focus();
                        return;
                    }
                    tglAkhirPekanDikonfirmasi = tgl.split('T')[0];
                }
            }

            if(!idKelas || !tgl) return;

            // HEMAT SERVER: data absen diunduh sekali saat aplikasi dibuka, lalu dipakai terus.
            // Setelah simpan/hapus, data lokal diperbarui langsung (lewatiSinkron).
            // Mau data paling baru? Klik "Segarkan sekarang" di bawah filter.
            if (!lewatiSinkron && !cacheAbsenMasihSegar()) {
                showLoader("Menyinkronkan Data Absen...");
                const resAbsen = await fetchBackend('read', { sheetName: 'Absen' });
                hideLoader();
                if(resAbsen.success) dataSemuaAbsen = resAbsen.data;
            }

            // Visual Format Tanggal di Header Tabel
            const tglIndo = formatTanggalIndo(tgl);

            const kelasInfo = dataKelas.find(k => k.id_kelas == idKelas);
            if(kelasInfo) inputWali.value = kelasInfo.nama_wali_kelas || '-';

            const formatTgl = tgl.split('T')[0];
            const absenHariIni = dataSemuaAbsen.find(a => normalisasiTanggal(a.tanggal) === formatTgl && a.id_kelas == idKelas && a.nisn === 'JSON_DATA');
            let dataJSON = absenHariIni ? JSON.parse(absenHariIni.status) : [];

            const siswaKelas = dataSemuaSiswa
                .filter(s => s.id_kelas == idKelas)
                .sort((a, b) => a.nama_siswa.localeCompare(b.nama_siswa));

            // Kosongkan kartu mobile DULU sebelum cek kosong
			const kartuWrap = document.getElementById('kartu-absen-wrap');
			if (kartuWrap) kartuWrap.innerHTML = '';

			if(siswaKelas.length === 0) {
				tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:red;">Belum ada data siswa.</td></tr>`;
				document.getElementById('tabel-siswa').style.display = 'table';
				return;
			}

            siswaKelas.forEach((siswa, index) => {
                let rec = dataJSON.find(d => d.nisn == siswa.nisn);
                let statusAwal = rec?.status || 'Hadir';
                let stH = statusAwal === 'Hadir' ? 'checked' : '';
                let stI = statusAwal === 'Izin'  ? 'checked' : '';
                let stS = statusAwal === 'Sakit' ? 'checked' : '';
                let stA = statusAwal === 'Alpa'  ? 'checked' : '';
                let valKet = rec?.ket || '';

                // ---- BARIS TABEL (Desktop) ----
                let tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${index + 1}</td>
                    <td>${siswa.nisn}</td>
                    <td>${siswa.nama_siswa}</td>
                    <td>
                        <div class="radio-group">
                            <label><input type="radio" name="status_${siswa.nisn}" value="Hadir" ${stH} onchange="hitungRekap(); cekWA(this); sinkronKartu('${siswa.nisn}')"> Hadir</label>
                            <label><input type="radio" name="status_${siswa.nisn}" value="Izin"  ${stI} onchange="hitungRekap(); cekWA(this); sinkronKartu('${siswa.nisn}')"> Izin</label>
                            <label><input type="radio" name="status_${siswa.nisn}" value="Sakit" ${stS} onchange="hitungRekap(); cekWA(this); sinkronKartu('${siswa.nisn}')"> Sakit</label>
                            <label><input type="radio" name="status_${siswa.nisn}" value="Alpa"  ${stA} onchange="hitungRekap(); cekWA(this); sinkronKartu('${siswa.nisn}')"> Alpa</label>
                        </div>
                    </td>
                    <td><input type="text" class="input-ket" id="ket_${siswa.nisn}" placeholder="Catatan..." value="${valKet}" oninput="sinkronKetKartu('${siswa.nisn}')"></td>
                    <td style="text-align:center;">
                        <button class="btn-wa ${statusAwal !== 'Hadir' && rec ? 'active' : ''}" id="wa_${siswa.nisn}" onclick="kirimWA('${siswa.nisn}')" title="Kirim Pesan WhatsApp">
                            <i class="fab fa-whatsapp" style="font-size: 18px;"></i>
                        </button>
                    </td>
                `;
                tbody.appendChild(tr);

                // ---- KARTU MOBILE ----
                if (kartuWrap) {
                    const kartu = document.createElement('div');
                    kartu.className = `kartu-absen status-${statusAwal}`;
                    kartu.id = `kartu_${siswa.nisn}`;
                    kartu.innerHTML = `
                        <div class="kartu-header">
                            <div class="kartu-nama-wrap">
                                <div class="kartu-nomor">${index + 1}</div>
                                <div>
                                    <div class="kartu-nama">${siswa.nama_siswa}</div>
                                    <div class="kartu-nisn">${siswa.nisn}</div>
                                </div>
                            </div>
                            <button class="btn-wa ${statusAwal !== 'Hadir' && rec ? 'active' : ''}"
                                id="wa_kartu_${siswa.nisn}"
                                onclick="kirimWA('${siswa.nisn}')"
                                style="padding:6px 10px; font-size:13px;">
                                <i class="fab fa-whatsapp"></i>
                            </button>
                        </div>

                        <div class="pill-group">
                            <button class="pill-btn ${statusAwal==='Hadir' ? 'aktif-H' : ''}"
                                onclick="pilihStatusKartu('${siswa.nisn}','Hadir')">H</button>
                            <button class="pill-btn ${statusAwal==='Izin'  ? 'aktif-I' : ''}"
                                onclick="pilihStatusKartu('${siswa.nisn}','Izin')">I</button>
                            <button class="pill-btn ${statusAwal==='Sakit' ? 'aktif-S' : ''}"
                                onclick="pilihStatusKartu('${siswa.nisn}','Sakit')">S</button>
                            <button class="pill-btn ${statusAwal==='Alpa'  ? 'aktif-A' : ''}"
                                onclick="pilihStatusKartu('${siswa.nisn}','Alpa')">A</button>
                        </div>

                        <input type="text" class="kartu-ket-input"
                            id="ket_kartu_${siswa.nisn}"
                            placeholder="Keterangan (opsional)..."
                            value="${valKet}"
                            oninput="sinkronKetTabel('${siswa.nisn}')">

                        <div class="kartu-footer">
                            <span class="kartu-status-label sl-${statusAwal}" id="label_${siswa.nisn}">
                                ${statusAwal}
                            </span>
                        </div>
                    `;
                    kartuWrap.appendChild(kartu);
                }
            });

            // Tampilkan info tambahan di atas tabel
            const infoTabelRow = document.createElement('tr');
            infoTabelRow.innerHTML = `<td colspan="6" style="background:#f4f7fb; text-align:center; font-weight:bold; color:var(--primary);">Data Kehadiran: ${tglIndo} ${absenHariIni ? '(Mode Edit Terakhir: ' + absenHariIni.id_petugas + ')' : ''}</td>`;
            tbody.insertBefore(infoTabelRow, tbody.firstChild);

            document.getElementById('summary-absen').style.display = 'flex';
			document.getElementById('tabel-siswa').style.display = 'table';
			document.getElementById('btn-simpan-absen').style.display = 'inline-block';
			document.getElementById('search-absen-wrap').style.display = 'block';
			if (btnHapusAbsen) btnHapusAbsen.style.display = (absenHariIni && bolehHapusAbsen(absenHariIni)) ? 'inline-block' : 'none';
			hitungRekap();
        }

        function hitungRekap() {
            const trSiswa = document.querySelectorAll('#tbody-siswa tr');
            let total = 0, hadir = 0, izin = 0, sakit = 0, alpa = 0;

            trSiswa.forEach(tr => {
                let val = tr.querySelector('input[type="radio"]:checked');
                if(val) {
                    total++; // Hanya hitung baris yang punya radio button (bukan baris info)
                    if(val.value === 'Hadir') hadir++;
                    if(val.value === 'Izin') izin++;
                    if(val.value === 'Sakit') sakit++;
                    if(val.value === 'Alpa') alpa++;
                }
            });

            document.getElementById('count-total').innerText = total;
            document.getElementById('count-hadir').innerText = hadir;
            document.getElementById('count-izin').innerText = izin;
            document.getElementById('count-sakit').innerText = sakit;
            document.getElementById('count-alpa').innerText = alpa;
        }

        function cekWA(radioObj) {
            const nisn = radioObj.name.split('_')[1];
            const btnWA = document.getElementById('wa_' + nisn);
            if (radioObj.value !== 'Hadir') {
                btnWA.classList.add('active');
            } else {
                btnWA.classList.remove('active');
            }
        }

        function kirimWA(nisn) {
            const siswa = dataSemuaSiswa.find(s => s.nisn == nisn);
            if(!siswa) return;

            let opsiNomor = '';
            if(siswa.hp_wali) opsiNomor += `<option value="${siswa.hp_wali}">Wali (${siswa.hp_wali})</option>`;
            if(siswa.hp_ayah) opsiNomor += `<option value="${siswa.hp_ayah}">Ayah (${siswa.hp_ayah})</option>`;
            if(siswa.hp_ibu) opsiNomor += `<option value="${siswa.hp_ibu}">Ibu (${siswa.hp_ibu})</option>`;
            if(siswa.hp_siswa) opsiNomor += `<option value="${siswa.hp_siswa}">Siswa (${siswa.hp_siswa})</option>`;

            if (opsiNomor === '') {
                Swal.fire('Oops', 'Tidak ada data nomor HP keluarga di database.', 'warning');
                return;
            }

            const statusDipilih = document.querySelector(`input[name="status_${nisn}"]:checked`).value;
            const tglRaw = document.getElementById('inp-tanggal').value;
            const tglIndo = formatTanggalIndo(tglRaw); // Format Tanggal WA (PR No. 1)

            const namaSekolah  = dataSekolahGlobal.sekolah || 'Sekolah';
			const ketSiswa     = document.getElementById(`ket_${nisn}`).value || '';
			const barisKet     = ketSiswa ? `Keterangan: ${ketSiswa}\n` : '';
			const kelasInfoWA  = dataKelas.find(k => k.id_kelas == siswa.id_kelas);
			const namaKelasWA  = kelasInfoWA ? kelasInfoWA.nama_kelas : '-';

			const defaultMsg = `Yth. Bapak/Ibu Wali Murid,\nKami dari pihak ${namaSekolah} menginformasikan bahwa ananda *${siswa.nama_siswa}* (Kelas ${namaKelasWA}) pada hari ${tglIndo} tercatat dengan status kehadiran: *${statusDipilih}*.\n${barisKet}\nMohon konfirmasi dan kerjasamanya. Terima kasih.`;

            Swal.fire({
                title: 'Kirim Pesan WhatsApp',
                html: `
                    <div style="text-align:left; font-size:14px; margin-bottom:10px;">
                        <label><b>Pilih Nomor Tujuan:</b></label><br>
                        <select id="pilih-nomor-wa" style="width:100%; padding:8px; margin-top:5px; border-radius:5px; border:1px solid #ccc;">
                            ${opsiNomor}
                        </select>
                    </div>
                    <textarea id="pesan-wa" style="width:100%; height:120px; padding:10px; border-radius:5px; border:1px solid #ccc; font-family:inherit;">${defaultMsg}</textarea>
                `,
                showCancelButton: true,
                confirmButtonColor: '#25D366',
                cancelButtonColor: '#d33',
                confirmButtonText: '<i class="fab fa-whatsapp"></i> Kirim via WA Web',
                cancelButtonText: 'Batal',
            }).then((result) => {
                if (result.isConfirmed) {
                    let targetNo = document.getElementById('pilih-nomor-wa').value;
                    let finalPesan = document.getElementById('pesan-wa').value;
                    
                    targetNo = targetNo.replace(/^0+/, ''); 
                    if(!targetNo.startsWith('62')) targetNo = '62' + targetNo;

                    const waUrl = `https://wa.me/${targetNo}?text=${encodeURIComponent(finalPesan)}`;
                    window.open(waUrl, '_blank');
                }
            });
        }

        async function simpanAbsen() {
            // ✅ Guard role — pastikan bukan tamu dan sudah login
            if (!userAktif.token || userAktif.Role?.toLowerCase() === 'tamu') {
                Swal.fire('Akses Ditolak', 'Anda tidak punya izin untuk aksi ini.', 'error');
                return;
            }

            // ✅ ANTI KLIK GANDA: kalau tombol sedang diproses, abaikan klik berikutnya
            const btnSimpan = document.getElementById('btn-simpan-absen');
            if (btnSimpan && btnSimpan.disabled) {
                return;
            }
            if (btnSimpan) {
                btnSimpan.disabled = true;
                btnSimpan.dataset.originalHtml = btnSimpan.innerHTML;
                btnSimpan.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Menyimpan...';
            }

            const taValue = document.getElementById('sel-tahun-ajar').value;
            const tgl = document.getElementById('inp-tanggal').value;
            const idKelas = document.getElementById('sel-kelas').value;

            if(!taValue || !tgl || !idKelas) {
                Swal.fire('Peringatan', 'Lengkapi Tahun Ajar, Kelas, dan Tanggal.', 'warning'); 
                bukaKunciTombolSimpanAbsen();
                return;
            }

            const [id_tahun_ajar, semester] = taValue.split('|');
            const trSiswa = document.querySelectorAll('#tbody-siswa tr');
            
            if(trSiswa.length === 0 || (trSiswa.length === 1 && trSiswa[0].innerText.includes('Belum ada'))) {
                Swal.fire('Peringatan', 'Tidak ada data siswa untuk disimpan.', 'warning');
                bukaKunciTombolSimpanAbsen();
                return;
            }

            let jsonArray = [];
            trSiswa.forEach(tr => {
                // Lewati baris info tanggal
                if(!tr.querySelector('input[type="radio"]')) return;

                const nisn = tr.querySelector('.btn-wa').id.replace('wa_', '');
                const status = tr.querySelector(`input[name="status_${nisn}"]:checked`).value;
                const ket = document.getElementById(`ket_${nisn}`).value || '';
                jsonArray.push({ nisn: nisn, status: status, ket: ket });
            });

            let jsonString = JSON.stringify(jsonArray);
            Swal.fire({ title: 'Simpan Data...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

            const formatTgl = tgl.split('T')[0];
            const absenAda = dataSemuaAbsen.find(a => normalisasiTanggal(a.tanggal) === formatTgl && a.id_kelas == idKelas && a.nisn === 'JSON_DATA');

            let payload = [ 
                absenAda ? absenAda.id_absen : 'ABS-' + Date.now(), 
                tgl, 
                id_tahun_ajar, 
                semester, 
                idKelas, 
                'JSON_DATA', 
                jsonString, 
                'REKAP KELAS', 
                userAktif.nama_petugas || 'Unknown'
            ];
            
            let action = absenAda ? 'update' : 'insert';
            let req = { sheetName: 'Absen', data: payload };
            
            if(absenAda) {
                req = { sheetName: 'Absen', idColumnIndex: 0, idValue: absenAda.id_absen, newData: payload };
            }

            try {
                const response = await fetchBackend(action, req);
                if(response.success) {
                    Swal.fire('Berhasil!', 'Absensi tersimpan di database.', 'success');
                    if ((response.message || '').includes('otomatis diperbarui')) {
                        // Server memakai baris milik guru lain (ID berbeda dgn yang kita kirim): sinkron sekali dari server
                        fetchBackend('read', { sheetName: 'Absen' }).then(res => {
                            if(res.success) { dataSemuaAbsen = res.data; renderSiswa(true); }
                        });
                    } else {
                        // Cukup perbarui data lokal, tidak perlu mengunduh ulang semua absen
                        perbaruiAbsenLokal({
                            id_absen: payload[0],
                            tanggal: formatTgl,
                            id_tahun_ajar: angkaJikaBisa(id_tahun_ajar),
                            semester: semester,
                            id_kelas: angkaJikaBisa(idKelas),
                            nisn: 'JSON_DATA',
                            status: jsonString,
                            keterangan: 'REKAP KELAS',
                            id_petugas: userAktif.nama_petugas || 'Unknown'
                        });
                        renderSiswa(true); // Render ulang dari data lokal
                    }
                } else {
                    Swal.fire('Gagal', response.message || 'Terjadi kesalahan sistem.', 'error');
                }
            } catch(err) {
                Swal.fire('Gagal', 'Koneksi terputus saat menyimpan. Coba lagi.', 'error');
            } finally {
                // ✅ Selalu buka kunci tombol lagi, baik berhasil maupun gagal
                bukaKunciTombolSimpanAbsen();
            }
        }

        // -------------------------------------------------------------------
        // CACHE ABSEN, PERINGATAN AKHIR PEKAN, DAN HAPUS ABSEN
        // -------------------------------------------------------------------
        let tglAkhirPekanDikonfirmasi = null;

        function cacheAbsenMasihSegar() {
            return !!waktuData; // data dari saat aplikasi dibuka dipakai terus, sampai guru menekan Segarkan
        }

        function angkaJikaBisa(v) {
            return (v !== '' && v !== null && v !== undefined && !isNaN(Number(v))) ? Number(v) : v;
        }

        // Kembalikan 'Sabtu' / 'Minggu' bila tanggal (YYYY-MM-DD) jatuh di akhir pekan, selain itu ''
        function namaHariAkhirPekan(tglStr) {
            const p = String(tglStr).split('T')[0].split('-');
            const h = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getDay();
            return h === 0 ? 'Minggu' : (h === 6 ? 'Sabtu' : '');
        }

        function perbaruiAbsenLokal(rec) {
            const i = dataSemuaAbsen.findIndex(a => a.id_absen === rec.id_absen);
            if (i >= 0) dataSemuaAbsen[i] = rec; else dataSemuaAbsen.unshift(rec);
        }

        // Boleh hapus: ADMIN, atau guru yang terakhir menyimpan absen tersebut
        function bolehHapusAbsen(absen) {
            if (!userAktif.token || (userAktif.Role || '').toLowerCase() === 'tamu') return false;
            if ((userAktif.Role || '').toLowerCase() === 'admin') return true;
            return !!absen && !!userAktif.nama_petugas && absen.id_petugas === userAktif.nama_petugas;
        }

        async function segarkanAbsen() {
            showLoader("Menyegarkan Data Absen...");
            const res = await fetchBackend('read', { sheetName: 'Absen' });
            hideLoader();
            if (res.success) { dataSemuaAbsen = res.data; renderSiswa(true); }
            else Swal.fire('Gagal', res.message || 'Data gagal diperbarui. Coba lagi.', 'error');
        }

        async function hapusAbsen() {
            if (!userAktif.token || userAktif.Role?.toLowerCase() === 'tamu') {
                Swal.fire('Akses Ditolak', 'Anda tidak punya izin untuk aksi ini.', 'error');
                return;
            }
            const btn = document.getElementById('btn-hapus-absen');
            if (btn && btn.disabled) return;

            const idKelas = document.getElementById('sel-kelas').value;
            const tgl = document.getElementById('inp-tanggal').value;
            if (!idKelas || !tgl) return;
            const formatTgl = tgl.split('T')[0];
            const absenAda = dataSemuaAbsen.find(a => normalisasiTanggal(a.tanggal) === formatTgl && a.id_kelas == idKelas && a.nisn === 'JSON_DATA');

            if (!absenAda) {
                Swal.fire('Info', 'Belum ada absensi tersimpan untuk kelas dan tanggal ini.', 'info');
                return;
            }
            if (!bolehHapusAbsen(absenAda)) {
                Swal.fire('Akses Ditolak', 'Absensi ini hanya bisa dihapus oleh admin atau guru yang menyimpannya (' + (absenAda.id_petugas || '-') + ').', 'error');
                return;
            }

            const namaKelas = (dataKelas.find(k => k.id_kelas == idKelas) || {}).nama_kelas || '-';
            const konfirmasi = await Swal.fire({
                icon: 'warning',
                title: 'Hapus Absensi Ini?',
                html: `Absensi <b>${namaKelas}</b><br>${formatTanggalIndo(tgl)}<br>akan dihapus dan dikembalikan seperti semula (belum diisi).<br><span style="font-size:12px;color:#e74c3c;">Tindakan ini tidak bisa dibatalkan.</span>`,
                showCancelButton: true,
                confirmButtonText: 'Ya, Hapus',
                cancelButtonText: 'Batal',
                confirmButtonColor: '#e74c3c',
                focusCancel: true
            });
            if (!konfirmasi.isConfirmed) return;

            if (btn) btn.disabled = true;
            Swal.fire({ title: 'Menghapus...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
            try {
                const response = await fetchBackend('delete', { sheetName: 'Absen', idColumnIndex: 0, idValue: absenAda.id_absen });
                if (response.success) {
                    // Cukup buang dari data lokal, tidak perlu unduh ulang semua absen
                    dataSemuaAbsen = dataSemuaAbsen.filter(a => a.id_absen !== absenAda.id_absen);
                    await Swal.fire('Terhapus', 'Absensi dihapus. Tampilan dikembalikan seperti semula.', 'success');
                    renderSiswa(true);
                } else {
                    Swal.fire('Gagal', response.message || 'Terjadi kesalahan sistem.', 'error');
                }
            } catch (err) {
                Swal.fire('Gagal', 'Koneksi terputus saat menghapus. Coba lagi.', 'error');
            } finally {
                if (btn) btn.disabled = false;
            }
        }

        
        // Helper: kembalikan tombol "Simpan Data Absen" ke kondisi semula (bisa diklik lagi)
        function bukaKunciTombolSimpanAbsen() {
            const btnSimpan = document.getElementById('btn-simpan-absen');
            if (btnSimpan) {
                btnSimpan.disabled = false;
                if (btnSimpan.dataset.originalHtml) {
                    btnSimpan.innerHTML = btnSimpan.dataset.originalHtml;
                }
            }
        }

        // -------------------------------------------------------------------
        // PERKAKAS SEKALI-PAKAI: BERSIHKAN DATA ABSEN LAMA YANG SUDAH DOBEL
        // -------------------------------------------------------------------
        async function jalankanBersihkanDuplikatAbsen() {
            if (!userAktif.token || userAktif.Role?.toLowerCase() === 'tamu') {
                Swal.fire('Akses Ditolak', 'Anda tidak punya izin untuk aksi ini.', 'error');
                return;
            }

            // LANGKAH 1: SIMULASI DULU — belum menghapus apa pun, hanya menampilkan
            Swal.fire({ title: 'Memeriksa data...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
            const cekDulu = await fetchBackend('cleanup_absen_duplikat', { simulasi: true });

            if (!cekDulu.success) {
                Swal.fire('Gagal', cekDulu.message || 'Terjadi kesalahan saat memeriksa data.', 'error');
                return;
            }
            if (!cekDulu.data || cekDulu.data.length === 0) {
                Swal.fire('Aman', cekDulu.message || 'Tidak ditemukan data absen yang dobel.', 'success');
                return;
            }

            // LANGKAH 2: Tampilkan daftar yang AKAN dihapus, minta konfirmasi
            const daftarHtml = cekDulu.data.map(baris => `<div style="text-align:left;font-size:12px;margin-bottom:8px;padding-bottom:8px;border-bottom:1px dashed #ddd;">${baris}</div>`).join('');

            const konfirmasi = await Swal.fire({
                title: 'Data Dobel Ditemukan',
                html: `<div style="max-height:300px;overflow-y:auto;">${daftarHtml}</div>
                       <p style="font-size:12px;color:#e67e22;margin-top:10px;"><b>Baris paling terakhir/terbaru</b> pada tiap kombinasi akan dipertahankan, sisanya akan dihapus permanen. Aksi ini tidak bisa dibatalkan.</p>`,
                icon: 'warning',
                showCancelButton: true,
                confirmButtonText: 'Ya, Hapus Duplikatnya',
                cancelButtonText: 'Batal',
                confirmButtonColor: '#e74c3c'
            });

            if (!konfirmasi.isConfirmed) return;

            // LANGKAH 3: Eksekusi penghapusan sungguhan
            Swal.fire({ title: 'Membersihkan data...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
            const hasil = await fetchBackend('cleanup_absen_duplikat', { simulasi: false });

            if (hasil.success) {
                Swal.fire('Berhasil', hasil.message, 'success');
                // Refresh cache absen di memori supaya konsisten dengan spreadsheet
                const resAbsen = await fetchBackend('read', { sheetName: 'Absen' });
                if (resAbsen.success) dataSemuaAbsen = resAbsen.data;
            } else {
                Swal.fire('Gagal', hasil.message || 'Terjadi kesalahan saat membersihkan data.', 'error');
            }
        }

        // --- MENU REKAP ---
        async function loadRekap() {
            const tglMulai = document.getElementById('rekap-tgl-mulai').value; // Format dari input date adalah YYYY-MM-DD
            const tglAkhir = document.getElementById('rekap-tgl-akhir').value;
            const idKelas = document.getElementById('rekap-kelas').value;

            if(!tglMulai || !tglAkhir) { Swal.fire('Info', 'Pilih rentang tanggal.', 'info'); return; }

            // Pakai data tersimpan; tarik dari server hanya bila belum pernah berhasil
            if (!waktuData) {
                showLoader("Menyinkronkan Data...");
                const resAbsen = await fetchBackend('read', { sheetName: 'Absen' });
                hideLoader();
                if(resAbsen.success) dataSemuaAbsen = resAbsen.data;
            }

            let rekapMap = {}; 

            dataSemuaAbsen.forEach(row => {
                // FIX: Gunakan normalisasiTanggal() agar aman dari semua format yang dikirim GAS
                let tglMurni = normalisasiTanggal(row.tanggal);
                
                // Bandingkan secara alfabetis (teks), ini jauh lebih aman daripada objek Date
                if(row.nisn === 'JSON_DATA' && tglMurni >= tglMulai && tglMurni <= tglAkhir) {
                    if(idKelas === 'ALL' || row.id_kelas == idKelas) {
                        try {
                            let jsonData = JSON.parse(row.status);
                            jsonData.forEach(item => {
                                if(!rekapMap[item.nisn]) rekapMap[item.nisn] = { H:0, I:0, S:0, A:0 };
                                if(item.status === 'Hadir') rekapMap[item.nisn].H++;
                                if(item.status === 'Izin') rekapMap[item.nisn].I++;
                                if(item.status === 'Sakit') rekapMap[item.nisn].S++;
                                if(item.status === 'Alpa') rekapMap[item.nisn].A++;
                            });
                        } catch(e) { console.error("Error parsing JSON:", e); }
                    }
                }
            });

            // ... (Lanjutkan sisa kode render tabel seperti semula)
            const tbody = document.getElementById('tbody-rekap');
            tbody.innerHTML = '';
            
            let siswaTampil = dataSemuaSiswa;
            if(idKelas !== 'ALL') siswaTampil = dataSemuaSiswa.filter(s => s.id_kelas == idKelas);
            siswaTampil = siswaTampil.sort((a, b) => a.nama_siswa.localeCompare(b.nama_siswa));

            siswaTampil.forEach(s => {
                let dataS = rekapMap[s.nisn] || { H:0, I:0, S:0, A:0 };
                if(dataS.H === 0 && dataS.I === 0 && dataS.S === 0 && dataS.A === 0) return; 

                tbody.innerHTML += `<tr>
                    <td>${s.nisn}</td><td>${s.nama_siswa}</td>
                    <td style="color:#2ecc71;font-weight:bold;">${dataS.H}</td>
                    <td style="color:#f39c12;font-weight:bold;">${dataS.I}</td>
                    <td style="color:#3498db;font-weight:bold;">${dataS.S}</td>
                    <td style="color:#e74c3c;font-weight:bold;">${dataS.A}</td>
                </tr>`;
            });
            document.getElementById('rekap-container').style.display = 'block';
			gcTampilLayar(siswaTampil, rekapMap, idKelas, tglMulai, tglAkhir);

			// Tampilkan peringatan alpa di rekap
			tampilkanPeringatanAlpa(rekapMap, `${tglMulai} s/d ${tglAkhir}`, 'rekap-alpa-box', 'rekap-alpa-list', 'rekap-alpa-periode');
        }

        // --- MENU DATA SISWA BK ---
        // Variabel global pagination data siswa
		let _dataSiswaFiltered = [];
		let _halamanDataSiswa  = 1;
		const _perHalamanData  = 10;

		function renderDataSiswa() {
			const idKelas = document.getElementById('data-kelas').value;

			if (!idKelas) {
				document.getElementById('data-siswa-container').style.display = 'none';
				return;
			}

			// Ambil siswa sesuai filter kelas
			let siswaList = idKelas === 'ALL' || idKelas === ''
				? dataSemuaSiswa
				: dataSemuaSiswa.filter(s => s.id_kelas == idKelas);

			// Urutkan A-Z
			siswaList = siswaList.sort((a, b) => a.nama_siswa.localeCompare(b.nama_siswa));

			_dataSiswaFiltered = siswaList;
			_halamanDataSiswa  = 1;

			// Reset search
			document.getElementById('inp-cari-data-siswa').value = '';
			document.getElementById('info-cari-data').innerText  = '';

			document.getElementById('data-siswa-container').style.display = 'block';
			renderTabelDataSiswa();
		}

		function cariDataSiswa() {
			const keyword = document.getElementById('inp-cari-data-siswa').value.toLowerCase().trim();
			const idKelas = document.getElementById('data-kelas').value;

			let siswaList = idKelas === 'ALL' || idKelas === ''
				? dataSemuaSiswa
				: dataSemuaSiswa.filter(s => s.id_kelas == idKelas);

			siswaList = siswaList.sort((a, b) => a.nama_siswa.localeCompare(b.nama_siswa));

			if (keyword !== '') {
				siswaList = siswaList.filter(s =>
					s.nama_siswa.toLowerCase().includes(keyword) ||
					String(s.nisn).includes(keyword)
				);
			}

			_dataSiswaFiltered = siswaList;
			_halamanDataSiswa  = 1;

			document.getElementById('info-cari-data').innerText =
				keyword ? `Ditemukan ${siswaList.length} siswa` : '';

			renderTabelDataSiswa();
		}

		function renderTabelDataSiswa() {
			const tbody  = document.getElementById('tbody-data-siswa');
			const pagDiv = document.getElementById('pagination-data');
			tbody.innerHTML  = '';
			pagDiv.innerHTML = '';

			const total    = _dataSiswaFiltered.length;
			const totalHal = Math.ceil(total / _perHalamanData);
			const mulai    = (_halamanDataSiswa - 1) * _perHalamanData;
			const selesai  = Math.min(mulai + _perHalamanData, total);
			const halaman  = _dataSiswaFiltered.slice(mulai, selesai);

			if (total === 0) {
				tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#aaa;">Tidak ada data siswa.</td></tr>`;
				return;
			}

			halaman.forEach((s, idx) => {
				const kelasInfo = dataKelas.find(k => k.id_kelas == s.id_kelas);
				const namaKelas = kelasInfo ? kelasInfo.nama_kelas : '-';
				tbody.innerHTML += `<tr>
					<td>${s.nisn}</td>
					<td>${s.nama_siswa}</td>
					<td>${namaKelas}</td>
					<td>
						<button class="btn btn-primary"
							style="padding:5px 10px; width:auto; font-size:12px;"
							onclick="lihatDetailBK('${s.nisn}', '${s.nama_siswa}')">
							<i class="fas fa-eye"></i> Riwayat
						</button>
					</td>
				</tr>`;
			});

			// Sembunyikan pagination jika data ≤ 10
			if (total <= _perHalamanData) return;

			// Tombol Prev
			pagDiv.innerHTML += `
				<button onclick="gantiHalamanData(${_halamanDataSiswa - 1})"
					${_halamanDataSiswa === 1 ? 'disabled' : ''}
					style="padding:6px 12px; border-radius:8px; border:1px solid #ddd;
						   background:${_halamanDataSiswa === 1 ? '#f0f0f0' : 'var(--primary)'};
						   color:${_halamanDataSiswa === 1 ? '#aaa' : 'white'};
						   cursor:${_halamanDataSiswa === 1 ? 'default' : 'pointer'};
						   font-size:13px; font-weight:600;">
					<i class="fas fa-chevron-left"></i>
				</button>`;

			// Nomor halaman
			for (let i = 1; i <= totalHal; i++) {
				const aktif = i === _halamanDataSiswa;
				pagDiv.innerHTML += `
					<button onclick="gantiHalamanData(${i})"
						style="padding:6px 12px; border-radius:8px; border:1px solid #ddd;
							   background:${aktif ? 'var(--primary)' : 'white'};
							   color:${aktif ? 'white' : 'var(--text-dark)'};
							   font-size:13px; font-weight:${aktif ? '700' : '400'};
							   cursor:pointer; min-width:36px;">
						${i}
					</button>`;
			}

			// Tombol Next
			pagDiv.innerHTML += `
				<button onclick="gantiHalamanData(${_halamanDataSiswa + 1})"
					${_halamanDataSiswa === totalHal ? 'disabled' : ''}
					style="padding:6px 12px; border-radius:8px; border:1px solid #ddd;
						   background:${_halamanDataSiswa === totalHal ? '#f0f0f0' : 'var(--primary)'};
						   color:${_halamanDataSiswa === totalHal ? '#aaa' : 'white'};
						   cursor:${_halamanDataSiswa === totalHal ? 'default' : 'pointer'};
						   font-size:13px; font-weight:600;">
					<i class="fas fa-chevron-right"></i>
				</button>`;
		}

		function gantiHalamanData(hal) {
			const totalHal = Math.ceil(_dataSiswaFiltered.length / _perHalamanData);
			if (hal < 1 || hal > totalHal) return;
			_halamanDataSiswa = hal;
			renderTabelDataSiswa();

			// Scroll ke atas tabel
			document.getElementById('data-siswa-container')
				.scrollIntoView({ behavior: 'smooth', block: 'start' });
		}
		
		// =========================================================================
		// FUNGSI CETAK PDF
		// =========================================================================

		// --- HELPER: Buat Kop Surat ---
		function buatKop(dataSekolah) {
			const pem  = dataSekolah.Pemerintah || '';
			const ins  = dataSekolah.Instansi   || '';
			const skl  = dataSekolah.sekolah    || '';
			const alm  = dataSekolah.alamat     || '';
			const logoKiri   = dataSekolah.logo_kiri  || '';
			const logoKanan  = dataSekolah.logo_kanan || '';

			// Pecah alamat jadi baris berdasarkan enter (\n atau \r\n),
			// buang baris kosong/spasi berlebih, lalu render tiap baris sebagai <div> sendiri.
			// Kalau alamat cuma 1 baris di data, hasilnya tetap 1 baris yang rapi.
			const barisAlamat = [alm, (window.SUPERAPP_IDENTITAS || {}).alamat2 || ''].join('\n')
				.split(/\r?\n/)
				.map(b => b.trim())
				.filter(b => b.length > 0);

			const htmlAlamat = barisAlamat
				.map(b => `<div class="alamat-baris">${b}</div>`)
				.join('');

			return `
			<div class="kop-surat">
				<img src="${logoKiri}"  onerror="this.style.display='none'" alt="Logo Kiri">
				<div class="kop-tengah">
					<div class="nama-instansi">${pem}</div>
					<div class="nama-instansi">${ins}</div>
					<div class="nama-instansi">${(window.SUPERAPP_IDENTITAS || {}).header3 || ''}</div>
					<div class="nama-sekolah">${skl}</div>
					<div class="alamat">${htmlAlamat}</div>
				</div>
				<img src="${logoKanan}" onerror="this.style.display='none'" alt="Logo Kanan">
			</div>
			<hr class="garis-kop">
			<hr class="garis-kop-tipis">`;
		}

		// --- HELPER: Buat Blok TTD ---
		function buatTTD(dataSekolah) {
			const today  = new Date();
			const tglTTD = `${today.getDate()} ${['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'][today.getMonth()]} ${today.getFullYear()}`;
			
			// Ambil dari userAktif: nama, nip, dan STATUS (jabatan)
			const nama    = userAktif.nama_petugas || '-';
			const nip     = userAktif.nip          || '-';
			const jabatan = userAktif.status       || 'Guru';

			return `
			<div class="blok-ttd">
				<div class="ttd-box">
					<div>${SUPERAPP_KOTA()}, ${window.tglCetak(tglTTD)}</div>
					<div style="margin-top:4px;">${jabatan},</div>
					<div class="ttd-ruang"></div>
					<div class="ttd-nama">${nama}</div>
					<div class="ttd-nip">${SUPERAPP_SAYA(nip)}</div>
				</div>
			</div>`;
		}
		
		function buatSummaryBox(H, I, S, A) {
			return `
			<!-- Versi layar: kotak berwarna -->
			<div class="summary-cetak">
				<div class="summary-cetak-box sc-hadir">
					<span class="sc-angka">${H}</span>
					<span class="sc-label">Hadir</span>
				</div>
				<div class="summary-cetak-box sc-izin">
					<span class="sc-angka">${I}</span>
					<span class="sc-label">Izin</span>
				</div>
				<div class="summary-cetak-box sc-sakit">
					<span class="sc-angka">${S}</span>
					<span class="sc-label">Sakit</span>
				</div>
				<div class="summary-cetak-box sc-alpa">
					<span class="sc-angka">${A}</span>
					<span class="sc-label">Alpa</span>
				</div>
				<div class="summary-cetak-box sc-total">
					<span class="sc-angka">${H+I+S+A}</span>
					<span class="sc-label">Total Hari</span>
				</div>
			</div>

			<!-- Versi cetak: tabel kolom hitam putih -->
			<table class="summary-cetak-tabel">
				<thead>
					<tr>
						<th>Hadir</th>
						<th>Izin</th>
						<th>Sakit</th>
						<th>Alpa</th>
						<th>Total Hari</th>
					</tr>
				</thead>
				<tbody>
					<tr>
						<td>${H}</td>
						<td>${I}</td>
						<td>${S}</td>
						<td>${A}</td>
						<td>${H+I+S+A}</td>
					</tr>
				</tbody>
			</table>`;
		}

		// =========================================================================
		// GRAFIK CETAK (vektor SVG, hanya dipakai di lembar cetak)
		// =========================================================================
		const GC_NAVY = '#0f1e32';
		const gcTeks = (x, y, t, o = {}) => `<text x="${x}" y="${y}" font-size="${o.uk || 12}" font-weight="${o.tebal ? 'bold' : 'normal'}" text-anchor="${o.rata || 'start'}" fill="${o.warna || GC_NAVY}">${t}</text>`;
		const gcKotak = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${Math.max(0, w)}" height="${Math.max(0, h)}" fill="${c}"/>`;
		const gcSvg = (tinggi, isi, lebar = 700) => `<svg viewBox="0 0 ${lebar} ${tinggi}" style="width:100%;height:auto;display:block;">${isi}</svg>`;
		const gcBlok = (judul, isi) => `<div style="break-inside:avoid;page-break-inside:avoid;margin-top:14px;"><div style="font-weight:bold;font-size:11px;margin-bottom:6px;color:${GC_NAVY};">${judul}</div>${isi}</div>`;
		const gcPersen = (a, b) => b ? (Math.round(a / b * 1000) / 10).toString().replace('.', ',') + '%' : '0%';

		function gcKartu(kartu, lebar = 700) {
			const w = (lebar - 10 * (kartu.length - 1)) / kartu.length;
			return gcSvg(62, kartu.map(([label, angka], n) => {
				const x = n * (w + 10);
				return gcKotak(x, 0, w, 62, '#e8ebf0') + gcKotak(x, 0, w, 4, GC_NAVY)
					+ gcTeks(x + w / 2, 35, angka, { uk: 22, tebal: true, rata: 'middle' })
					+ gcTeks(x + w / 2, 52, label, { uk: 11, rata: 'middle', warna: '#646464' });
			}).join(''), lebar);
		}

		// baris: [label, nilai, teksUjung, warna]
		function gcBatang(baris, maks) {
			return gcSvg(baris.length * 22, baris.map(([label, nilai, ujung, warna], n) => {
				const y = n * 22, w = maks ? 470 * nilai / maks : 0;
				return gcTeks(132, y + 14, label, { rata: 'end' }) + gcKotak(142, y + 3, 470, 15, '#f4f5f7')
					+ gcKotak(142, y + 3, w, 15, warna || GC_NAVY) + gcTeks(700, y + 14, ujung, { tebal: true, rata: 'end' });
			}).join(''));
		}

		// data: { 'YYYY-MM': { H, total } }
		function gcTren(data) {
			const NAMA = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
			const kunci = Object.keys(data).sort();
			const slot = 700 / Math.max(kunci.length, 12);
			return gcSvg(150, kunci.map((k, n) => {
				const h = 100 * data[k].H / data[k].total, x = n * slot;
				return gcKotak(x + slot * 0.2, 125 - h, slot * 0.6, h, GC_NAVY)
					+ gcTeks(x + slot / 2, 120 - h, gcPersen(data[k].H, data[k].total), { uk: 10, tebal: true, rata: 'middle' })
					+ gcTeks(x + slot / 2, 141, `${NAMA[Number(k.slice(5)) - 1]} ${k.slice(2, 4)}`, { uk: 10, rata: 'middle' });
			}).join('') + gcKotak(0, 125, 700, 1, '#646464'));
		}

		function gcDonat(H, I, S, A, lebar = 700) {
			const total = H + I + S + A, keliling = 2 * Math.PI * 55;
			const bagian = [['Hadir', H, GC_NAVY], ['Izin', I, '#80a0c4'], ['Sakit', S, '#bed0e4'], ['Alpa', A, '#b41414']];
			let geser = 0, isi = '';
			bagian.forEach(([nama, v, c], n) => {
				const p = total ? keliling * v / total : 0;
				isi += `<circle cx="80" cy="75" r="55" fill="none" stroke="${c}" stroke-width="26" stroke-dasharray="${p} ${keliling - p}" stroke-dashoffset="${-geser}" transform="rotate(-90 80 75)"/>`;
				geser += p;
				isi += gcKotak(180, 32 + n * 25, 12, 12, c) + gcTeks(200, 43 + n * 25, `${nama}: ${v} (${gcPersen(v, total)})`);
			});
			isi += gcTeks(80, 75, gcPersen(H, total), { uk: 17, tebal: true, rata: 'middle' }) + gcTeks(80, 90, 'Hadir', { uk: 10, rata: 'middle' });
			return gcSvg(150, `<g>${isi}</g>`, lebar);
		}

		function gcHitungTren(idKelas, tglMulai, tglAkhir) {
			const nisnTampil = new Set(dataSemuaSiswa.filter(x => idKelas === 'ALL' || x.id_kelas == idKelas).map(x => String(x.nisn)));
			const tren = {};
			dataSemuaAbsen.forEach(row => {
				const tgl = normalisasiTanggal(row.tanggal);
				if (row.nisn !== 'JSON_DATA' || tgl < tglMulai || tgl > tglAkhir) return;
				if (idKelas !== 'ALL' && row.id_kelas != idKelas) return;
				try {
					JSON.parse(row.status).forEach(item => {
						if (!nisnTampil.has(String(item.nisn)) || !['Hadir', 'Izin', 'Sakit', 'Alpa'].includes(item.status)) return;
						const b = tren[tgl.slice(0, 7)] || (tren[tgl.slice(0, 7)] = { H: 0, total: 0 });
						b.total++; if (item.status === 'Hadir') b.H++;
					});
				} catch (e) {}
			});
			return tren;
		}

		// data: [{ nama, kelas, H, I, S, A, tidak, total }]
		function gcPeringkat(data, batas, pakaiKelas) {
			const tabel = (kepala, baris) => `<table class="tabel-cetak" style="margin-top:0;"><thead><tr>${kepala.map(k => `<th>${k}</th>`).join('')}</tr></thead><tbody>${baris.map(b => `<tr>${b.map((c, i) => `<td${i === 1 ? ' class="nama-col"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
			const catatan = t => `<div style="font-size:10px;font-style:italic;margin-top:4px;">${t}</div>`;
			const kls = d => pakaiKelas ? [d.kelas] : [];
			const judulKls = pakaiKelas ? ['Kelas'] : [];

			const tidak = data.filter(d => d.tidak).sort((a, b) => b.tidak - a.tidak || b.A - a.A || a.nama.localeCompare(b.nama));
			let absen = tidak.length
				? tabel(['No', 'Nama Siswa', ...judulKls, 'Izin', 'Sakit', 'Alpa', 'Total'], tidak.slice(0, batas).map((d, i) => [i + 1, d.nama, ...kls(d), d.I, d.S, d.A, d.tidak]))
				: catatan('Tidak ada siswa yang tidak hadir pada periode ini.');
			if (tidak.length > batas) {
				const sama = tidak.slice(batas).filter(d => d.tidak === tidak[batas - 1].tidak).length;
				if (sama) absen += catatan(`Ada ${sama} siswa lain dengan total ketidakhadiran yang sama dengan urutan ke-${batas}.`);
			}

			const hadir = data.filter(d => d.H).sort((a, b) => b.H / b.total - a.H / a.total || b.H - a.H || a.nama.localeCompare(b.nama));
			let rajin = '';
			if (hadir.length) {
				rajin = tabel(['No', 'Nama Siswa', ...judulKls, 'Hadir', 'Persentase'], hadir.slice(0, batas).map((d, i) => [i + 1, d.nama, ...kls(d), d.H, gcPersen(d.H, d.total)]));
				const penuh = hadir.slice(batas).filter(d => d.H === d.total).length;
				if (penuh) rajin += catatan(`Dan ${penuh} siswa lainnya juga hadir 100%.`);
			}
			return { absen, rajin };
		}

		// Halaman grafik untuk Absen Bulanan (satu halaman landscape)
		function gcLaporanBulanan(siswa, mapHarian, jumlahHari, judul) {
			const hari = {};
			const data = siswa.map(s => {
				const d = { nama: s.nama_siswa, H: 0, I: 0, S: 0, A: 0 };
				for (let t = 1; t <= jumlahHari; t++) {
					const st = (mapHarian[s.nisn] || {})[t];
					if (!['H', 'I', 'S', 'A'].includes(st)) continue;
					d[st]++;
					const h = hari[t] || (hari[t] = { H: 0, total: 0 });
					h.total++; if (st === 'H') h.H++;
				}
				return { ...d, tidak: d.I + d.S + d.A, total: d.H + d.I + d.S + d.A };
			}).filter(d => d.total);
			if (!data.length) return '';
			const jml = k => data.reduce((a, d) => a + d[k], 0);
			const H = jml('H'), I = jml('I'), S = jml('S'), A = jml('A');

			const tgl = Object.keys(hari).map(Number).sort((a, b) => a - b);
			const slot = 1050 / jumlahHari;
			const harian = gcSvg(150, tgl.map((t, n) => {
				const h = 100 * hari[t].H / hari[t].total, x = n * slot;
				return gcKotak(x + slot * 0.18, 128 - h, slot * 0.64, h, GC_NAVY)
					+ gcTeks(x + slot / 2, 123 - h, Math.round(h) + '%', { uk: 10, tebal: true, rata: 'middle' })
					+ gcTeks(x + slot / 2, 144, t, { uk: 11, rata: 'middle' });
			}).join('') + gcKotak(0, 128, 1050, 1, '#646464'), 1050);

			const p = gcPeringkat(data, 5, false);
			const kolom = (lebar, isi) => `<div style="width:${lebar};">${isi}</div>`;
			return `<div style="break-before:page;page-break-before:always;">
				<div class="judul-laporan"><h3>GRAFIK KEHADIRAN SISWA</h3><p>${judul}</p></div>
				${gcKartu([['Siswa', data.length], ['Persentase Hadir', gcPersen(H, H + I + S + A)], ['Izin', I], ['Sakit', S], ['Alpa', A]], 1050)}
				${gcBlok('A. PERSENTASE KEHADIRAN PER TANGGAL', harian)}
				<div style="display:flex;gap:14px;align-items:flex-start;break-inside:avoid;page-break-inside:avoid;">
					${kolom('26%', gcBlok('B. PROPORSI KEHADIRAN', gcDonat(H, I, S, A, 340)))}
					${kolom('40%', gcBlok('C. PALING SERING TIDAK HADIR', p.absen))}
					${kolom('34%', gcBlok('D. PALING SERING HADIR', p.rajin))}
				</div>
			</div>`;
		}

		// Grafik dan daftar siswa di layar, saat tombol Tampilkan Rekap
		function gcTampilLayar(siswa, rekapMap, idKelas, tglMulai, tglAkhir) {
			let kotak = document.getElementById('rekap-grafik');
			if (!kotak) return;
			const isi = gcLaporanKelas(siswa, rekapMap, gcHitungTren(idKelas, tglMulai, tglAkhir), idKelas === 'ALL');
			kotak.innerHTML = isi
				? `<div style="min-width:620px;max-width:780px;margin:0 auto;">${isi}</div>`
				: '<div style="text-align:center;">Belum ada data absen pada periode ini.</div>';
		}

		// =========================================================================
		// CACHE DATA: ditarik sekali, diperbarui lewat tombol Refresh Data
		// =========================================================================
		let waktuData = null;

		function tandaiWaktuData() {
			waktuData = new Date();
			const el = document.getElementById('info-waktu-data');
			if (el) el.textContent = 'Data per pukul ' + waktuData.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
		}

		async function refreshData() {
			showLoader("Memperbarui Data...");
			const [resKelas, resSiswa, resAbsen] = await Promise.all(
				['Kelas', 'Siswa', 'Absen'].map(n => fetchBackend('read', { sheetName: n })));
			hideLoader();
			if (resKelas.success) dataKelas = resKelas.data;
			if (resSiswa.success) dataSemuaSiswa = resSiswa.data;
			if (resAbsen.success) dataSemuaAbsen = resAbsen.data;
			if (!resKelas.success || !resSiswa.success || !resAbsen.success) {
				Swal.fire('Info', 'Sebagian data gagal diperbarui. Coba lagi.', 'warning'); return;
			}
			if (document.getElementById('rekap-container').style.display !== 'none') loadRekap();
		}

		// Grafik dan daftar siswa untuk Rekap Kelas
		function gcLaporanKelas(siswa, rekapMap, tren, semuaKelas) {
			const namaKelas = id => (dataKelas.find(k => k.id_kelas == id) || {}).nama_kelas || '-';
			const data = siswa.filter(s => rekapMap[s.nisn]).map(s => {
				const d = rekapMap[s.nisn];
				return { ...d, nama: s.nama_siswa, id: s.id_kelas, kelas: namaKelas(s.id_kelas), tidak: d.I + d.S + d.A, total: d.H + d.I + d.S + d.A };
			}).filter(d => d.total);
			if (!data.length) return '';
			const jml = k => data.reduce((a, d) => a + d[k], 0);
			const H = jml('H'), I = jml('I'), S = jml('S'), A = jml('A'), total = jml('total');

			let html = gcBlok('A. GRAFIK KEHADIRAN', gcKartu([['Siswa', data.length], ['Persentase Hadir', gcPersen(H, total)], ['Izin', I], ['Sakit', S], ['Alpa', A]]));
			const status = [['Hadir', H, GC_NAVY], ['Izin', I, '#80a0c4'], ['Sakit', S, '#80a0c4'], ['Alpa', A, '#b41414']];
			const maks = Math.max(H, I, S, A);
			html += gcBlok('A.1 Rekap Status Kehadiran', gcBatang(status.map(([n, v, c]) => [n, v, `${v} (${gcPersen(v, total)})`, c]), maks * 1.0));
			html += gcBlok('A.2 Persentase Kehadiran per Bulan', gcTren(tren));
			if (semuaKelas) {
				const per = {};
				data.forEach(d => { const k = per[d.kelas] || (per[d.kelas] = { H: 0, total: 0 }); k.H += d.H; k.total += d.total; });
				const urut = Object.entries(per).sort((a, b) => b[1].H / b[1].total - a[1].H / a[1].total);
				html += gcBlok('A.3 Persentase Kehadiran per Kelas', gcBatang(urut.map(([n, v]) => [n, v.H / v.total, gcPersen(v.H, v.total)]), 1));
			}

			const p = gcPeringkat(data, 10, true);
			html += gcBlok('B. SISWA PALING SERING TIDAK HADIR', p.absen);
			if (p.rajin) html += gcBlok('C. SISWA PALING SERING HADIR', p.rajin);
			return html;
		}

		// --- HELPER: Ambil data sekolah ---
		async function getDataSekolah() {
			const res = await fetchBackend('read', { sheetName: 'Sekolah' });
			return (res.success && res.data.length > 0) ? res.data[0] : {};
		}

		// =========================================================================
		// FUNGSI CETAK PDF — VERSI DENGAN PREVIEW
		// =========================================================================

		// Simpan orientasi saat ini untuk dipakai saat tombol Cetak PDF diklik
		let _orientasiCetak = 'portrait';
		let _htmlCetak      = '';

		function tutupPreview() {
			document.getElementById('area-preview-cetak').style.display = 'none';
			document.getElementById('isi-preview').innerHTML = '';
		}

		function tampilkanPreview(judul, html, orientasi) {
			_orientasiCetak = orientasi;
			_htmlCetak      = html;

			document.getElementById('judul-preview').innerText = judul;
			document.getElementById('isi-preview').innerHTML   = html;
			document.getElementById('area-preview-cetak').style.display = 'block';

			// Scroll ke preview
			document.getElementById('area-preview-cetak').scrollIntoView({ behavior: 'smooth' });
		}

		function eksekusiCetakDariPreview() {
			const area   = document.getElementById('area-cetak');
			const konten = document.getElementById('konten-cetak');

			konten.innerHTML = _htmlCetak;

			let styleOrient = document.getElementById('style-orientasi-cetak');
			if (!styleOrient) {
				styleOrient       = document.createElement('style');
				styleOrient.id    = 'style-orientasi-cetak';
				document.head.appendChild(styleOrient);
			}

			styleOrient.innerHTML = _orientasiCetak === 'landscape'
				? `@page { size: A4 landscape; margin: 1cm; }`
				: `@page { size: A4 portrait; margin: 1.5cm; }`;

			area.style.display = 'block';
			setTimeout(() => {
				window.print();
				setTimeout(() => {
					area.style.display = 'none';
				}, 500);
			}, 300);
		}

		// =========================================================================
		// LAPORAN 1: ABSEN BULANAN PER KELAS (LANDSCAPE)
		// =========================================================================
		async function cetakBulanan() {
			const idKelas  = document.getElementById('rekap-kelas').value;
			const tglMulai = document.getElementById('rekap-tgl-mulai').value;

			if (!idKelas || idKelas === 'ALL') {
				Swal.fire('Info', 'Pilih satu kelas untuk cetak bulanan.', 'info'); return;
			}
			if (!tglMulai) {
				Swal.fire('Info', 'Isi kolom "Dari Tanggal" untuk menentukan bulan.', 'info'); return;
			}

			showLoader("Menyiapkan Preview Bulanan...");
			const dataSekolah = await getDataSekolah();
			hideLoader();

			const [thn, bln]  = tglMulai.split('-').map(Number);
			const jumlahHari  = new Date(thn, bln, 0).getDate();
			const namaBulan   = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'][bln - 1];
			const kelasInfo   = dataKelas.find(k => k.id_kelas == idKelas);
			const namaKelas   = kelasInfo ? kelasInfo.nama_kelas       : '';
			const namaWali    = kelasInfo ? kelasInfo.nama_wali_kelas  : '';
			const prefix      = `${thn}-${String(bln).padStart(2,'0')}`;

			const absenBulanIni = dataSemuaAbsen.filter(a =>
				a.nisn === 'JSON_DATA' &&
				normalisasiTanggal(a.tanggal).startsWith(prefix) &&
				a.id_kelas == idKelas
			);

			const mapHarian = {};
			absenBulanIni.forEach(row => {
				const tglNum = parseInt(normalisasiTanggal(row.tanggal).split('-')[2], 10);
				try {
					JSON.parse(row.status).forEach(item => {
						if (!mapHarian[item.nisn]) mapHarian[item.nisn] = {};
						mapHarian[item.nisn][tglNum] = item.status.charAt(0);
					});
				} catch(e) {}
			});

			const siswaKelas = dataSemuaSiswa
				.filter(s => s.id_kelas == idKelas)
				.sort((a, b) => a.nama_siswa.localeCompare(b.nama_siswa));

			let thTgl = '';
			for (let d = 1; d <= jumlahHari; d++) thTgl += `<th style="min-width:18px;">${d}</th>`;

			let barisSiswa = '';
			siswaKelas.forEach((s, idx) => {
				let tdTgl = '';
				let H=0, I=0, S=0, A=0;
				for (let d = 1; d <= jumlahHari; d++) {
					const st = mapHarian[s.nisn]?.[d] || '';
					if (st === 'H') H++;
					if (st === 'I') I++;
					if (st === 'S') S++;
					if (st === 'A') A++;
					tdTgl += `<td class="${st}">${st}</td>`;
				}
				barisSiswa += `
				<tr>
					<td>${idx + 1}</td>
					<td>${s.nisn}</td>
					<td class="nama-col">${s.nama_siswa}</td>
					<td>${s.kelamin || ''}</td>
					${tdTgl}
					<td style="font-weight:bold;color:green;">${H}</td>
					<td style="font-weight:bold;color:orange;">${I}</td>
					<td style="font-weight:bold;color:blue;">${S}</td>
					<td style="font-weight:bold;color:red;">${A}</td>
				</tr>`;
			});

			const html = `
			${buatKop(dataSekolah)}
			<div class="judul-laporan">
				<h3>DAFTAR HADIR SISWA</h3>
				<p>Kelas: ${namaKelas} &nbsp;|&nbsp; Wali Kelas: ${namaWali} &nbsp;|&nbsp; Bulan: ${namaBulan} ${thn}</p>
			</div>
			<table class="tabel-cetak">
				<thead>
					<tr>
						<th rowspan="2" style="min-width:25px;">No</th>
						<th rowspan="2" style="min-width:70px;">NISN</th>
						<th rowspan="2" style="min-width:120px;">Nama Siswa</th>
						<th rowspan="2" style="min-width:30px;">L/P</th>
						<th colspan="${jumlahHari}">Tanggal</th>
						<th colspan="4">Rekap</th>
					</tr>
					<tr>${thTgl}<th>H</th><th>I</th><th>S</th><th>A</th></tr>
				</thead>
				<tbody>${barisSiswa}</tbody>
			</table>
			<div style="margin-top:8px;font-size:10px;">
				Keterangan: H = Hadir &nbsp; I = Izin &nbsp; S = Sakit &nbsp; A = Alpa
			</div>
			<div class="ttd-halaman-akhir">${buatTTD(dataSekolah)}</div>
			${gcLaporanBulanan(siswaKelas, mapHarian, jumlahHari, `Kelas: ${namaKelas} &nbsp;|&nbsp; Bulan: ${namaBulan} ${thn}`)}`;

			tampilkanPreview(`Absen Bulanan — ${namaKelas} — ${namaBulan} ${thn}`, html, 'landscape');
		}

		// =========================================================================
		// LAPORAN 2: REKAP RINGKAS PER KELAS (PORTRAIT)
		// =========================================================================
		async function cetakRekapKelas() {
			const idKelas  = document.getElementById('rekap-kelas').value;
			const tglMulai = document.getElementById('rekap-tgl-mulai').value;
			const tglAkhir = document.getElementById('rekap-tgl-akhir').value;

			if (!tglMulai || !tglAkhir) {
				Swal.fire('Info', 'Pilih rentang tanggal terlebih dahulu.', 'info'); return;
			}

			showLoader("Menyiapkan Preview Rekap Kelas...");
			const dataSekolah = await getDataSekolah();
			hideLoader();

			const namaBulanList = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
			const [thn1,bln1,tgl1] = tglMulai.split('-').map(Number);
			const [thn2,bln2,tgl2] = tglAkhir.split('-').map(Number);
			const periodeStr = `${tgl1} ${namaBulanList[bln1-1]} ${thn1} s/d ${tgl2} ${namaBulanList[bln2-1]} ${thn2}`;

			const rekapMap = {};
			dataSemuaAbsen.forEach(row => {
				const tglMurni = normalisasiTanggal(row.tanggal);
				if (row.nisn !== 'JSON_DATA') return;
				if (tglMurni < tglMulai || tglMurni > tglAkhir) return;
				if (idKelas !== 'ALL' && row.id_kelas != idKelas) return;
				try {
					JSON.parse(row.status).forEach(item => {
						if (!rekapMap[item.nisn]) rekapMap[item.nisn] = { H:0, I:0, S:0, A:0 };
						if (item.status === 'Hadir') rekapMap[item.nisn].H++;
						if (item.status === 'Izin')  rekapMap[item.nisn].I++;
						if (item.status === 'Sakit') rekapMap[item.nisn].S++;
						if (item.status === 'Alpa')  rekapMap[item.nisn].A++;
					});
				} catch(e) {}
			});

			const tren = gcHitungTren(idKelas, tglMulai, tglAkhir);

			const kelasInfo = idKelas !== 'ALL' ? dataKelas.find(k => k.id_kelas == idKelas) : null;
			const namaKelas = kelasInfo ? kelasInfo.nama_kelas        : 'Semua Kelas';
			const namaWali  = kelasInfo ? kelasInfo.nama_wali_kelas   : '';

			let siswaTampil = idKelas === 'ALL'
				? dataSemuaSiswa
				: dataSemuaSiswa.filter(s => s.id_kelas == idKelas);
			siswaTampil = siswaTampil.sort((a, b) => a.nama_siswa.localeCompare(b.nama_siswa));

			let baris = '';
			let no = 1;
			siswaTampil.forEach(s => {
				const d = rekapMap[s.nisn];
				if (!d) return;
				baris += `
				<tr>
					<td>${no++}</td>
					<td>${s.nisn}</td>
					<td class="nama-col">${s.nama_siswa}</td>
					<td>${s.kelamin || ''}</td>
					<td style="color:green;font-weight:bold;">${d.H}</td>
					<td style="color:orange;font-weight:bold;">${d.I}</td>
					<td style="color:blue;font-weight:bold;">${d.S}</td>
					<td style="color:red;font-weight:bold;">${d.A}</td>
					<td>${d.H + d.I + d.S + d.A}</td>
				</tr>`;
			});

			const html = `
			${buatKop(dataSekolah)}
			<div class="judul-laporan">
				<h3>REKAPITULASI KEHADIRAN SISWA</h3>
				<p>Kelas: ${namaKelas} ${namaWali ? '| Wali Kelas: ' + namaWali : ''}</p>
				<p>Periode: ${periodeStr}</p>
			</div>
			<table class="tabel-cetak">
				<thead>
					<tr>
						<th width="4%">No</th>
						<th width="12%">NISN</th>
						<th width="30%">Nama Siswa</th>
						<th width="5%">L/P</th>
						<th width="8%">Hadir</th>
						<th width="8%">Izin</th>
						<th width="8%">Sakit</th>
						<th width="8%">Alpa</th>
						<th width="10%">Total Hari</th>
					</tr>
				</thead>
				<tbody>${baris}</tbody>
			</table>
			${gcLaporanKelas(siswaTampil, rekapMap, tren, idKelas === 'ALL')}
			<div class="ttd-halaman-akhir">${buatTTD(dataSekolah)}</div>`;

			tampilkanPreview(`Rekap Kelas — ${namaKelas} — ${periodeStr}`, html, 'portrait');
		}

		// =========================================================================
		// LAPORAN 3: REKAP DETAIL PER SISWA (PORTRAIT)
		// =========================================================================
		async function cetakRekapSiswa() {
			const tglMulai = document.getElementById('rekap-tgl-mulai').value;
			const tglAkhir = document.getElementById('rekap-tgl-akhir').value;
			const idKelas  = document.getElementById('rekap-kelas').value;

			if (!tglMulai || !tglAkhir) {
				Swal.fire('Info', 'Pilih rentang tanggal terlebih dahulu.', 'info'); return;
			}

			let siswaPilihan = idKelas === 'ALL'
				? dataSemuaSiswa
				: dataSemuaSiswa.filter(s => s.id_kelas == idKelas);

			if (siswaPilihan.length === 0) {
				Swal.fire('Info', 'Tidak ada siswa di kelas ini.', 'info'); return;
			}

			const opsiSiswa = siswaPilihan
			.sort((a, b) => a.nama_siswa.localeCompare(b.nama_siswa))
			.map(s => {
				const kls = dataKelas.find(k => k.id_kelas == s.id_kelas);
				const namaKls = kls ? ` — ${kls.nama_kelas}` : '';
				return `<option value="${s.nisn}">${s.nama_siswa}${namaKls} (${s.nisn})</option>`;
			}).join('');

			const { value: nisnDipilih } = await Swal.fire({
				title: 'Pilih Siswa',
				html: `<select id="pilih-siswa-cetak" style="width:100%;padding:8px;border-radius:5px;border:1px solid #ccc;">
						   ${opsiSiswa}
					   </select>`,
				showCancelButton: true,
				confirmButtonColor: 'var(--primary)',
				confirmButtonText: 'Tampilkan Preview',
				cancelButtonText: 'Batal',
				preConfirm: () => document.getElementById('pilih-siswa-cetak').value
			});

			if (!nisnDipilih) return;

			showLoader("Menyiapkan Preview Rekap Siswa...");
			const dataSekolah = await getDataSekolah();
			hideLoader();

			const siswa     = siswaPilihan.find(s => s.nisn == nisnDipilih);
			const kelasInfo = dataKelas.find(k => k.id_kelas == siswa.id_kelas);
			const namaKelas = kelasInfo ? kelasInfo.nama_kelas : '';

			const namaBulanList = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
			const [thn1,bln1,tgl1] = tglMulai.split('-').map(Number);
			const [thn2,bln2,tgl2] = tglAkhir.split('-').map(Number);
			const periodeStr = `${tgl1} ${namaBulanList[bln1-1]} ${thn1} s/d ${tgl2} ${namaBulanList[bln2-1]} ${thn2}`;

			const detailHari = [];
			let H=0, I=0, S=0, A=0;

			dataSemuaAbsen.forEach(row => {
				const tglMurni = normalisasiTanggal(row.tanggal);
				if (row.nisn !== 'JSON_DATA') return;
				if (tglMurni < tglMulai || tglMurni > tglAkhir) return;
				try {
					const rec = JSON.parse(row.status).find(d => d.nisn == nisnDipilih);
					if (rec) {
						detailHari.push({ tgl: tglMurni, status: rec.status, ket: rec.ket || '' });
						if (rec.status === 'Hadir') H++;
						if (rec.status === 'Izin')  I++;
						if (rec.status === 'Sakit') S++;
						if (rec.status === 'Alpa')  A++;
					}
				} catch(e) {}
			});

			detailHari.sort((a, b) => a.tgl.localeCompare(b.tgl));

			let baris = '';
			detailHari.forEach((item, idx) => {
				const [ty,tm,td] = item.tgl.split('-').map(Number);
				const tglFormatted = `${td} ${namaBulanList[tm-1]} ${ty}`;
				const warna = item.status === 'Hadir' ? 'green'
							: item.status === 'Izin'  ? 'orange'
							: item.status === 'Sakit' ? 'blue' : 'red';
				baris += `
				<tr>
					<td>${idx + 1}</td>
					<td>${tglFormatted}</td>
					<td style="color:${warna};font-weight:bold;">${item.status}</td>
					<td class="nama-col">${item.ket}</td>
				</tr>`;
			});

			const html = `
			${buatKop(dataSekolah)}
			<div class="judul-laporan">
				<h3>REKAP KEHADIRAN SISWA</h3>
				<p>Periode: ${periodeStr}</p>
			</div>

			<div style="margin-bottom:12px; font-size:11px; line-height:2;">
				<div><span style="display:inline-block;width:130px;">Nama Siswa</span> : <strong>${siswa.nama_siswa}</strong></div>
				<div><span style="display:inline-block;width:130px;">NISN</span> : ${siswa.nisn}</div>
				<div><span style="display:inline-block;width:130px;">Kelas</span> : ${namaKelas}</div>
				<div><span style="display:inline-block;width:130px;">Jenis Kelamin</span> : ${siswa.kelamin || '-'}</div>
			</div>

			<table class="tabel-cetak">
				<thead>
					<tr>
						<th width="5%">No</th>
						<th width="25%">Tanggal</th>
						<th width="15%">Status</th>
						<th width="55%">Keterangan</th>
					</tr>
				</thead>
				<tbody>${baris}</tbody>
			</table>

			${buatSummaryBox(H, I, S, A)}

			${detailHari.length ? gcBlok('GRAFIK PROPORSI KEHADIRAN', gcDonat(H, I, S, A)) + gcBlok('PERSENTASE KEHADIRAN PER BULAN', gcTren(detailHari.reduce((o, d) => {
				const b = o[d.tgl.slice(0, 7)] || (o[d.tgl.slice(0, 7)] = { H: 0, total: 0 });
				b.total++; if (d.status === 'Hadir') b.H++;
				return o;
			}, {}))) : ''}

			<div class="ttd-halaman-akhir">${buatTTD(dataSekolah)}</div>`;

			tampilkanPreview(`Rekap Siswa — ${siswa.nama_siswa} — ${periodeStr}`, html, 'portrait');
		}
		
		// =========================================================================
		// FUNGSI BOTTOM NAV MOBILE
		// =========================================================================
		function switchMenuMobile(menuId, bnavId) {
			// Update panel
			document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
			document.getElementById(menuId).classList.add('active');

			// Update active state bottom nav
			document.querySelectorAll('.bnav-item').forEach(b => b.classList.remove('active'));
			document.getElementById(bnavId).classList.add('active');

			// Sync sidebar juga (biar konsisten di desktop)
			const menuMap = {
				'menu-dashboard': 0,
				'menu-absen': 1,
				'menu-rekap': 2,
				'menu-data': 3
			};
			const items = document.querySelectorAll('.sidebar-menu li');
			items.forEach(i => i.classList.remove('active'));
			if (menuMap[menuId] !== undefined) {
				items[menuMap[menuId]]?.classList.add('active');
			}
		}

		// (Blok ini dihapus — logikanya dipindah langsung ke fungsi masukAplikasi)

		window.addEventListener('resize', () => {
			const bnav = document.getElementById('bottom-nav');
			if (!bnav) return;
			// Hanya tampilkan jika sudah login DAN layar HP
			if (window.innerWidth <= 768 && userAktif && userAktif.nama_petugas) {
				bnav.style.cssText = 'display:flex !important';
			} else {
				bnav.style.cssText = 'display:none !important';
			}
		});

		// =========================================================================
		// FUNGSI DASHBOARD HIDUP
		// =========================================================================
		let chartBar    = null;
		let chartDonut  = null;

		function animasiCounter(elId, targetVal, durasi = 1000) {
			const el = document.getElementById(elId);
			if (!el) return;
			// Jika nilai 0, langsung tampilkan tanpa animasi
			if (targetVal === 0) { el.innerText = 0; return; }
			let start = 0;
			const step = Math.ceil(targetVal / (durasi / 30));
			const timer = setInterval(() => {
				start += step;
				if (start >= targetVal) {
					el.innerText = targetVal;
					clearInterval(timer);
				} else {
					el.innerText = start;
				}
			}, 30);
		}

		// =========================================================================
		// FILTER DASHBOARD — Inisialisasi dropdown kelas
		// =========================================================================
		function inisialisasiFilterDashboard() {
			const sel = document.getElementById('dash-filter-kelas');
			if (!sel) return;
			sel.innerHTML = '<option value="ALL">— Semua Kelas —</option>';
			dataKelas.forEach(k => {
				sel.innerHTML += `<option value="${k.id_kelas}">${k.nama_kelas}</option>`;
			});

			// Default rentang: 7 hari terakhir
			const today = new Date();
			const yyyy  = today.getFullYear();
			const mm    = String(today.getMonth()+1).padStart(2,'0');
			const dd    = String(today.getDate()).padStart(2,'0');
			document.getElementById('dash-filter-akhir').value = `${yyyy}-${mm}-${dd}`;
			const tujuhHariLalu = new Date(today);
			tujuhHariLalu.setDate(tujuhHariLalu.getDate() - 6);
			const yy2 = tujuhHariLalu.getFullYear();
			const mm2 = String(tujuhHariLalu.getMonth()+1).padStart(2,'0');
			const dd2 = String(tujuhHariLalu.getDate()).padStart(2,'0');
			document.getElementById('dash-filter-mulai').value = `${yy2}-${mm2}-${dd2}`;
		}

		function terapkanFilterDashboard() {
			const idKelas  = document.getElementById('dash-filter-kelas').value;
			const tglMulai = document.getElementById('dash-filter-mulai').value;
			const tglAkhir = document.getElementById('dash-filter-akhir').value;

			if (!tglMulai || !tglAkhir) {
				Swal.fire('Info', 'Pilih rentang tanggal terlebih dahulu.', 'info');
				return;
			}

			if (tglMulai > tglAkhir) {
				Swal.fire('Info', 'Tanggal mulai tidak boleh melebihi tanggal akhir.', 'warning');
				return;
			}

			refreshDashboard(idKelas, tglMulai, tglAkhir);
		}
		
		// =========================================================================
		// FUNGSI PERINGATAN ALPA
		// =========================================================================
		function tampilkanPeringatanAlpa(rekapSiswa, periodeLabel, boxId, listId, periodeId) {
			const box    = document.getElementById(boxId);
			const list   = document.getElementById(listId);
			const periode = document.getElementById(periodeId);

			if (!box || !list) return;

			// Kumpulkan siswa dengan alpa >= 3
			const siswaAlpa = dataSemuaSiswa
				.map(s => {
					const r = rekapSiswa[s.nisn];
					if (!r || r.A < 3) return null;
					const kelasInfo = dataKelas.find(k => k.id_kelas == s.id_kelas);
					return {
						nisn      : s.nisn,
						nama      : s.nama_siswa,
						kelas     : kelasInfo?.nama_kelas || '-',
						alpa      : r.A,
						hp_wali   : s.hp_wali   || '',
						hp_ayah   : s.hp_ayah   || '',
						hp_ibu    : s.hp_ibu    || '',
						hp_siswa  : s.hp_siswa  || ''
					};
				})
				.filter(Boolean)
				.sort((a, b) => b.alpa - a.alpa);

			if (siswaAlpa.length === 0) {
				box.style.display = 'none';
				return;
			}

			if (periode) periode.innerText = `· ${periodeLabel}`;
			box.style.display = 'block';

			list.innerHTML = siswaAlpa.map(s => `
				<div class="alpa-item">
					<div class="alpa-info">
						<div class="alpa-nama">${s.nama}</div>
						<div class="alpa-kelas">
							<i class="fas fa-door-open"></i> ${s.kelas}
						</div>
					</div>
					<span class="alpa-badge">
						<i class="fas fa-times-circle"></i> Alpa ${s.alpa}x
					</span>
					${userAktif.Role && userAktif.Role.toLowerCase() !== 'tamu' ? `
					<button class="btn-wa-alpa" onclick="kirimWAAlpa('${s.nisn}', ${s.alpa}, '${periodeLabel}')">
						<i class="fab fa-whatsapp"></i> WA
					</button>` : ''}
				</div>
			`).join('');
		}

		function kirimWAAlpa(nisn, jumlahAlpa, periode) {
			const siswa = dataSemuaSiswa.find(s => s.nisn == nisn);
			if (!siswa) return;

			// Bangun opsi nomor HP
			let opsiNomor = '';
			if (siswa.hp_wali)  opsiNomor += `<option value="${siswa.hp_wali}">Wali (${siswa.hp_wali})</option>`;
			if (siswa.hp_ayah)  opsiNomor += `<option value="${siswa.hp_ayah}">Ayah (${siswa.hp_ayah})</option>`;
			if (siswa.hp_ibu)   opsiNomor += `<option value="${siswa.hp_ibu}">Ibu (${siswa.hp_ibu})</option>`;
			if (siswa.hp_siswa) opsiNomor += `<option value="${siswa.hp_siswa}">Siswa (${siswa.hp_siswa})</option>`;

			if (!opsiNomor) {
				Swal.fire('Oops', 'Tidak ada data nomor HP keluarga di database.', 'warning');
				return;
			}

			const namaSekolah  = dataSekolahGlobal.sekolah || 'Sekolah';
			const kelasInfoAlpa = dataKelas.find(k => k.id_kelas == siswa.id_kelas);
			const namaKelasAlpa = kelasInfoAlpa ? kelasInfoAlpa.nama_kelas : '-';
			const defaultMsg  =
				`Yth. Bapak/Ibu Wali Murid,\n` +
				`Kami dari pihak *${namaSekolah}* menginformasikan bahwa ananda *${siswa.nama_siswa}* (Kelas ${namaKelasAlpa}) ` +
				`tercatat tidak hadir tanpa keterangan *(Alpa)* sebanyak *${jumlahAlpa} hari* ` +
				`pada periode ${periode}.\n\n` +
				`Mohon perhatian dan kerjasamanya agar kehadiran ananda dapat ditingkatkan.\n\n` +
				`Terima kasih. 🙏`;

			Swal.fire({
				title: 'Kirim Peringatan WhatsApp',
				html: `
					<div style="text-align:left; font-size:14px; margin-bottom:10px;">
						<b>Siswa:</b> ${siswa.nama_siswa}<br>
						<b>Jumlah Alpa:</b> <span style="color:#e74c3c; font-weight:700;">${jumlahAlpa} hari</span>
					</div>
					<div style="text-align:left; font-size:14px; margin-bottom:10px;">
						<label><b>Pilih Nomor Tujuan:</b></label><br>
						<select id="pilih-nomor-wa-alpa"
							style="width:100%; padding:8px; margin-top:5px;
								   border-radius:5px; border:1px solid #ccc;">
							${opsiNomor}
						</select>
					</div>
					<textarea id="pesan-wa-alpa"
						style="width:100%; height:140px; padding:10px;
							   border-radius:5px; border:1px solid #ccc;
							   font-family:inherit; font-size:13px;">${defaultMsg}</textarea>
				`,
				showCancelButton: true,
				confirmButtonColor: '#25D366',
				cancelButtonColor : '#d33',
				confirmButtonText : '<i class="fab fa-whatsapp"></i> Kirim via WA',
				cancelButtonText  : 'Batal',
			}).then(result => {
				if (result.isConfirmed) {
					let targetNo   = document.getElementById('pilih-nomor-wa-alpa').value;
					let finalPesan = document.getElementById('pesan-wa-alpa').value;

					targetNo = targetNo.replace(/^0+/, '');
					if (!targetNo.startsWith('62')) targetNo = '62' + targetNo;

					window.open(`https://wa.me/${targetNo}?text=${encodeURIComponent(finalPesan)}`, '_blank');
				}
			});
		}

		function refreshDashboard(filterKelas, filterMulai, filterAkhir) {
			if (!dataSemuaSiswa.length && !dataKelas.length) return;

			// Pakai default jika tidak ada filter
			const idKelas  = filterKelas  || 'ALL';
			const today    = new Date();
			const yyyy     = today.getFullYear();
			const mm       = String(today.getMonth()+1).padStart(2,'0');
			const dd       = String(today.getDate()).padStart(2,'0');
			const todayStr = `${yyyy}-${mm}-${dd}`;

			// Default tglAkhir = hari ini
			const tglAkhir = filterAkhir || todayStr;
			// Default tglMulai = 7 hari lalu
			let defaultMulai = new Date(today);
			defaultMulai.setDate(defaultMulai.getDate() - 6);
			const yDef = defaultMulai.getFullYear();
			const mDef = String(defaultMulai.getMonth()+1).padStart(2,'0');
			const dDef = String(defaultMulai.getDate()).padStart(2,'0');
			const tglMulai = filterMulai || `${yDef}-${mDef}-${dDef}`;

			// Greeting
			const jam  = today.getHours();
			const sapa = jam < 11 ? 'Selamat Pagi' : jam < 15 ? 'Selamat Siang' : jam < 18 ? 'Selamat Sore' : 'Selamat Malam';
			document.getElementById('dash-greeting').innerText =
				`${sapa}, ${userAktif.nama_petugas || 'Pengguna'}! Hari ini ${formatTanggalIndo(todayStr)}`;

			// Kartu utama — selalu global
			let hadirHariIni = 0;
			const absenHariIni = dataSemuaAbsen.filter(a =>
				a.nisn === 'JSON_DATA' && normalisasiTanggal(a.tanggal) === todayStr
			);
			absenHariIni.forEach(row => {
				try {
					JSON.parse(row.status).forEach(item => {
						if (item.status === 'Hadir') hadirHariIni++;
					});
				} catch(e) {}
			});

			const idKelasYgSudahAbsen = absenHariIni.map(a => a.id_kelas);
			const kelasBelum = dataKelas.filter(k => !idKelasYgSudahAbsen.includes(k.id_kelas));

			const badge = document.getElementById('badge-absen');
			if (badge) {
				badge.innerText  = kelasBelum.length;
				badge.style.display = kelasBelum.length > 0 ? 'block' : 'none';
			}

			animasiCounter('dc-total-siswa', dataSemuaSiswa.length);
			animasiCounter('dc-total-kelas', dataKelas.length);
			animasiCounter('dc-hadir-hari',  hadirHariIni);
			animasiCounter('dc-belum-absen', kelasBelum.length);

			// Tabel kelas belum absen
			const elBelum = document.getElementById('dash-belum-absen-list');
			if (kelasBelum.length === 0) {
				elBelum.innerHTML = `<p style="color:#2ecc71; font-weight:600;">
					<i class="fas fa-check-circle"></i> Semua kelas sudah input absen hari ini! 🎉</p>`;
			} else {
				elBelum.innerHTML = kelasBelum.map(k => `
					<div style="display:flex; align-items:center; gap:10px; padding:10px 0; border-bottom:1px solid #f0f0f0;">
						<i class="fas fa-exclamation-circle" style="color:#e74c3c;"></i>
						<span style="font-weight:600;">${k.nama_kelas}</span>
						<span style="font-size:12px; color:#aaa;">Wali: ${k.nama_wali_kelas || '-'}</span>
						${userAktif.Role && userAktif.Role.toLowerCase() !== 'tamu' ? `
						<button onclick="langkahAbsenKelas('${k.id_kelas}')"
							style="margin-left:auto; background:var(--primary); color:white; border:none;
								   padding:5px 12px; border-radius:8px; font-size:11px; cursor:pointer;">
							Input Absen
						</button>` : ''}
					</div>`).join('');
			}

			// ============================================================
			// FILTER: kumpulkan data sesuai kelas & rentang tanggal
			// ============================================================
			const absenFiltered = dataSemuaAbsen.filter(a => {
				if (a.nisn !== 'JSON_DATA') return false;
				const tgl = normalisasiTanggal(a.tanggal);
				if (tgl < tglMulai || tgl > tglAkhir) return false;
				if (idKelas !== 'ALL' && a.id_kelas != idKelas) return false;
				return true;
			});

			// Hitung total H I S A dalam periode
			let totH=0, totI=0, totS=0, totA=0;
			const rekapSiswa = {}; // { nisn: {H,I,S,A} }

			absenFiltered.forEach(row => {
				try {
					JSON.parse(row.status).forEach(item => {
						if (item.status === 'Hadir') totH++;
						if (item.status === 'Izin')  totI++;
						if (item.status === 'Sakit') totS++;
						if (item.status === 'Alpa')  totA++;

						if (!rekapSiswa[item.nisn]) rekapSiswa[item.nisn] = {H:0,I:0,S:0,A:0};
						if (item.status === 'Hadir') rekapSiswa[item.nisn].H++;
						if (item.status === 'Izin')  rekapSiswa[item.nisn].I++;
						if (item.status === 'Sakit') rekapSiswa[item.nisn].S++;
						if (item.status === 'Alpa')  rekapSiswa[item.nisn].A++;
					});
				} catch(e) {}
			});

			const totSemua = totH + totI + totS + totA;
			const pctHadir = totSemua ? Math.round((totH / totSemua) * 100) : 0;

			// Tampilkan label filter aktif
			const namaKelasLabel = idKelas === 'ALL'
				? 'Semua Kelas'
				: (dataKelas.find(k => k.id_kelas == idKelas)?.nama_kelas || idKelas);
			const namaBulanList = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
			const [ty1,tm1,td1] = tglMulai.split('-').map(Number);
			const [ty2,tm2,td2] = tglAkhir.split('-').map(Number);
			const periodeLabel = `${td1} ${namaBulanList[tm1-1]} ${ty1} — ${td2} ${namaBulanList[tm2-1]} ${ty2}`;

			document.getElementById('dash-filter-label').innerHTML =
				`<i class="fas fa-filter"></i> Filter aktif: <b>${namaKelasLabel}</b> · ${periodeLabel}`;
			document.getElementById('chart-bar-label').innerText    = `(${periodeLabel})`;
			document.getElementById('chart-donut-label').innerText  = `(${periodeLabel})`;

			// Kartu detail statistik
			const detailBox = document.getElementById('dash-cards-detail');
			detailBox.style.display = 'grid';
			document.getElementById('dc-pct-hadir').innerText  = pctHadir + '%';
			document.getElementById('dc-total-izin').innerText  = totI;
			document.getElementById('dc-total-sakit').innerText = totS;
			document.getElementById('dc-total-alpa').innerText  = totA;

			// ============================================================
			// CHART BAR — per hari dalam rentang (max 31 hari)
			// ============================================================
			const labelBar = [], dH=[], dI=[], dS=[], dA=[];
			const hariSingkat = ['Min','Sen','Sel','Rab','Kam','Jum','Sab'];

			// Hitung jumlah hari rentang
			const msPerHari = 86400000;
			const startMs = new Date(tglMulai).getTime();
			const endMs   = new Date(tglAkhir).getTime();
			const jumlahHari = Math.min(Math.round((endMs - startMs) / msPerHari) + 1, 31);

			for (let i = 0; i < jumlahHari; i++) {
				const d  = new Date(startMs + i * msPerHari);
				const yy = d.getFullYear();
				const mo = String(d.getMonth()+1).padStart(2,'0');
				const dy = String(d.getDate()).padStart(2,'0');
				const tgl = `${yy}-${mo}-${dy}`;
				labelBar.push(`${hariSingkat[d.getDay()]} ${dy}/${mo}`);

				let h=0, iz=0, s=0, a=0;
				absenFiltered.filter(x => normalisasiTanggal(x.tanggal) === tgl)
					.forEach(row => {
						try {
							JSON.parse(row.status).forEach(item => {
								if (item.status === 'Hadir') h++;
								if (item.status === 'Izin')  iz++;
								if (item.status === 'Sakit') s++;
								if (item.status === 'Alpa')  a++;
							});
						} catch(e) {}
					});
				dH.push(h); dI.push(iz); dS.push(s); dA.push(a);
			}

			if (chartBar) chartBar.destroy();
			chartBar = new Chart(document.getElementById('chart-bar'), {
				type: 'bar',
				data: {
					labels: labelBar,
					datasets: [
						{ label:'Hadir', data:dH, backgroundColor:'rgba(46,204,113,0.85)',  borderRadius:6 },
						{ label:'Izin',  data:dI, backgroundColor:'rgba(243,156,18,0.85)',  borderRadius:6 },
						{ label:'Sakit', data:dS, backgroundColor:'rgba(52,152,219,0.85)',  borderRadius:6 },
						{ label:'Alpa',  data:dA, backgroundColor:'rgba(231,76,60,0.85)',   borderRadius:6 },
					]
				},
				options: {
					responsive: true,
					animation: { duration: 900, easing: 'easeOutQuart' },
					plugins: { legend: { position:'bottom', labels:{ font:{ size:11 } } } },
					scales: {
						x: { grid:{ display:false }, ticks:{ font:{ size: jumlahHari > 14 ? 9 : 11 } } },
						y: { beginAtZero:true, grid:{ color:'#f0f0f0' } }
					}
				}
			});

			// ============================================================
			// CHART DONUT — proporsi dalam rentang
			// ============================================================
			if (chartDonut) chartDonut.destroy();
			chartDonut = new Chart(document.getElementById('chart-donut'), {
				type: 'doughnut',
				data: {
					labels: ['Hadir','Izin','Sakit','Alpa'],
					datasets: [{
						data: [totH, totI, totS, totA],
						backgroundColor: ['#2ecc71','#f39c12','#3498db','#e74c3c'],
						borderWidth: 3, borderColor: '#fff', hoverOffset: 8
					}]
				},
				options: {
					responsive: true,
					animation: { duration:1100, easing:'easeInOutQuart' },
					plugins: {
						legend: { position:'bottom', labels:{ font:{ size:11 } } },
						tooltip: {
							callbacks: {
								label: ctx => {
									const tot = ctx.dataset.data.reduce((a,b)=>a+b,0);
									const pct = tot ? Math.round(ctx.raw/tot*100) : 0;
									return ` ${ctx.label}: ${ctx.raw} (${pct}%)`;
								}
							}
						}
					},
					cutout: '65%'
				}
			});

			// ============================================================
			// RANKING SISWA PALING SERING TIDAK HADIR
			// ============================================================
			const rankingBox  = document.getElementById('dash-ranking-box');
			const rankingList = document.getElementById('dash-ranking-list');
			document.getElementById('ranking-periode-label').innerText = `· ${periodeLabel}`;

			// Ambil siswa yang relevan
			const siswaCek = idKelas === 'ALL'
				? dataSemuaSiswa
				: dataSemuaSiswa.filter(s => s.id_kelas == idKelas);

			// Hitung total tidak hadir (I+S+A) per siswa
			const ranking = siswaCek
				.map(s => {
					const r = rekapSiswa[s.nisn] || {H:0,I:0,S:0,A:0};
					const tidakHadir = r.I + r.S + r.A;
					const kelasInfo  = dataKelas.find(k => k.id_kelas == s.id_kelas);
					return {
						nama: s.nama_siswa,
						kelas: kelasInfo?.nama_kelas || '-',
						H: r.H, I: r.I, S: r.S, A: r.A,
						tidakHadir
					};
				})
				.filter(s => s.tidakHadir > 0)
				.sort((a,b) => b.A - a.A || b.tidakHadir - a.tidakHadir) // Urutkan: Alpa dulu, lalu total
				.slice(0, 10); // Tampilkan top 10

			if (ranking.length === 0) {
				rankingBox.style.display = 'none';
			} else {
				rankingBox.style.display = 'block';
				rankingList.innerHTML = ranking.map((s, idx) => {
					const rankCls = idx === 0 ? 'rank-1' : idx === 1 ? 'rank-2' : idx === 2 ? 'rank-3' : 'rank-n';
					const tot = s.H + s.I + s.S + s.A;
					const pctH = tot ? Math.round((s.H/tot)*100) : 0;
					const warna = pctH >= 80 ? '#2ecc71' : pctH >= 60 ? '#f39c12' : '#e74c3c';
					return `
					<div class="ranking-item">
						<div class="ranking-nomor ${rankCls}">${idx+1}</div>
						<div class="ranking-info">
							<div class="ranking-nama">${s.nama}</div>
							<div class="ranking-kelas"><i class="fas fa-door-open"></i> ${s.kelas}
								· <span style="color:${warna}; font-weight:600;">${pctH}% hadir</span>
							</div>
						</div>
						<div class="ranking-stats">
							${s.A > 0 ? `<span class="rank-badge rb-alpa"><i class="fas fa-times"></i> Alpa ${s.A}</span>` : ''}
							${s.I > 0 ? `<span class="rank-badge rb-izin"><i class="fas fa-file-alt"></i> Izin ${s.I}</span>` : ''}
							${s.S > 0 ? `<span class="rank-badge rb-sakit"><i class="fas fa-notes-medical"></i> Sakit ${s.S}</span>` : ''}
						</div>
					</div>`;
				}).join('');
			}

			// ============================================================
			// KLASEMEN SISWA KEHADIRAN TERBAIK
			// ============================================================
			const hadirBox  = document.getElementById('dash-hadir-box');
			const hadirList = document.getElementById('dash-hadir-list');
			document.getElementById('hadir-periode-label').innerText = `· ${periodeLabel}`;

			const klasemenHadir = siswaCek
				.map(s => {
					const r = rekapSiswa[s.nisn] || {H:0,I:0,S:0,A:0};
					const tot = r.H + r.I + r.S + r.A;
					if (tot === 0) return null;
					const pct = Math.round((r.H / tot) * 100);
					const kelasInfo = dataKelas.find(k => k.id_kelas == s.id_kelas);
					return {
						nama  : s.nama_siswa,
						kelas : kelasInfo?.nama_kelas || '-',
						H     : r.H,
						tot   : tot,
						pct   : pct
					};
				})
				.filter(Boolean)
				.sort((a, b) => b.pct - a.pct || b.H - a.H)
				.slice(0, 10);

			if (klasemenHadir.length === 0) {
				hadirBox.style.display = 'none';
			} else {
				hadirBox.style.display = 'block';
				hadirList.innerHTML = klasemenHadir.map((s, idx) => {
					const rankCls = idx === 0 ? 'rank-1' : idx === 1 ? 'rank-2' : idx === 2 ? 'rank-3' : 'rank-n';
					const warna   = s.pct >= 90 ? '#2ecc71' : s.pct >= 75 ? '#f39c12' : '#e74c3c';
					return `
					<div class="ranking-item">
						<div class="ranking-nomor ${rankCls}">${idx + 1}</div>
						<div class="ranking-info">
							<div class="ranking-nama">${s.nama}</div>
							<div class="ranking-kelas">
								<i class="fas fa-door-open"></i> ${s.kelas}
								· <span style="color:${warna}; font-weight:600;">${s.pct}% hadir</span>
							</div>
						</div>
						<div class="ranking-stats">
							<span class="rank-badge" style="background:#e8faf2; color:#2ecc71;">
								<i class="fas fa-check"></i> ${s.H} hari
							</span>
							<span class="rank-badge" style="background:#f0f0f0; color:#888;">
								dari ${s.tot} hari
							</span>
						</div>
					</div>`;
				}).join('');
			}

			// Tampilkan peringatan alpa di dashboard
			tampilkanPeringatanAlpa(rekapSiswa, periodeLabel, 'dash-alpa-box', 'dash-alpa-list', 'dash-alpa-periode');

			updateTimestamp();
		}
		
		// =========================================================================
		// FUNGSI REFRESH DASHBOARD + TIMESTAMP
		// =========================================================================
		function klikRefreshDashboard() {
			const iconRefresh = document.getElementById('icon-refresh');
			const btn = document.getElementById('btn-refresh-dash');

			// Animasi spin
			iconRefresh.style.transition = 'transform 0.8s ease';
			iconRefresh.style.transform = 'rotate(360deg)';
			btn.disabled = true;
			btn.style.opacity = '0.7';

			setTimeout(() => {
				iconRefresh.style.transform = 'rotate(0deg)';
				iconRefresh.style.transition = 'none';
			}, 800);

			// Fetch ulang semua data lalu refresh
			showLoader("Memperbarui Data Dashboard...");
			Promise.all([
				fetchBackend('read', { sheetName: 'Kelas' }),
				fetchBackend('read', { sheetName: 'Siswa' }),
				fetchBackend('read', { sheetName: 'Absen' })
			]).then(([resKelas, resSiswa, resAbsen]) => {
				hideLoader();
				if (resKelas.success) dataKelas = resKelas.data;
				if (resSiswa.success) dataSemuaSiswa = resSiswa.data;
				if (resAbsen.success) dataSemuaAbsen = resAbsen.data;

				refreshDashboard();

				btn.disabled = false;
				btn.style.opacity = '1';
			});
		}

		// Update timestamp terakhir diperbarui
		function updateTimestamp() {
			const now = new Date();
			const jam = String(now.getHours()).padStart(2, '0');
			const mnt = String(now.getMinutes()).padStart(2, '0');
			const dtk = String(now.getSeconds()).padStart(2, '0');
			const el = document.getElementById('dash-last-update');
			if (el) el.innerHTML = `<i class="fas fa-clock"></i> Terakhir diperbarui: ${jam}:${mnt}:${dtk} WITA`;
		}
		
		// =========================================================================
        // SINKRONISASI KARTU MOBILE ↔ TABEL DESKTOP
        // =========================================================================
        function pilihStatusKartu(nisn, status) {
            // Update radio button tabel (tetap jalan untuk simpan)
            const radio = document.querySelector(`input[name="status_${nisn}"][value="${status}"]`);
            if (radio) {
                radio.checked = true;
                hitungRekap();
                cekWA(radio);
            }

            // Update tampilan kartu
            const kartu = document.getElementById(`kartu_${nisn}`);
            if (!kartu) return;

            // Reset semua pill
            kartu.querySelectorAll('.pill-btn').forEach(b => {
                b.className = 'pill-btn';
            });

            // Aktifkan pill yang dipilih
            const inisialMap = { Hadir:'H', Izin:'I', Sakit:'S', Alpa:'A' };
            const inisial = inisialMap[status];
            kartu.querySelectorAll('.pill-btn').forEach(b => {
                if (b.innerText === inisial) b.classList.add(`aktif-${inisial}`);
            });

            // Update border kartu
            kartu.className = `kartu-absen status-${status}`;

            // Update label status
            const label = document.getElementById(`label_${nisn}`);
            if (label) {
                label.className = `kartu-status-label sl-${status}`;
                label.innerText = status;
            }

            // Update tombol WA kartu
            const btnWaKartu = document.getElementById(`wa_kartu_${nisn}`);
            if (btnWaKartu) {
                if (status !== 'Hadir') {
                    btnWaKartu.classList.add('active');
                } else {
                    btnWaKartu.classList.remove('active');
                }
            }
        }

        // Sinkron keterangan dari kartu ke tabel
        function sinkronKetTabel(nisn) {
            const val = document.getElementById(`ket_kartu_${nisn}`)?.value || '';
            const tabelInput = document.getElementById(`ket_${nisn}`);
            if (tabelInput) tabelInput.value = val;
        }

        // Sinkron keterangan dari tabel ke kartu
        function sinkronKetKartu(nisn) {
            const val = document.getElementById(`ket_${nisn}`)?.value || '';
            const kartuInput = document.getElementById(`ket_kartu_${nisn}`);
            if (kartuInput) kartuInput.value = val;
        }
		
		// =========================================================================
		// FUNGSI PENCARIAN SISWA DI MENU ABSEN
		// =========================================================================
		function cariSiswa() {
			const keyword = document.getElementById('inp-cari-siswa').value.toLowerCase().trim();

			// --- DESKTOP: Filter baris tabel ---
			const semuaBaris = document.querySelectorAll('#tbody-siswa tr');
			let ketemu = 0;
			semuaBaris.forEach(tr => {
				// Lewati baris info tanggal (tidak punya radio button)
				if (!tr.querySelector('input[type="radio"]')) return;
				const teks = tr.innerText.toLowerCase();
				if (teks.includes(keyword)) {
					tr.style.display = '';
					ketemu++;
				} else {
					tr.style.display = 'none';
				}
			});

			// --- MOBILE: Filter kartu ---
			const semuaKartu = document.querySelectorAll('#kartu-absen-wrap .kartu-absen');
			semuaKartu.forEach(kartu => {
				const teks = kartu.innerText.toLowerCase();
				if (teks.includes(keyword)) {
					kartu.style.display = '';
				} else {
					kartu.style.display = 'none';
				}
			});

			// Tampilkan info hasil pencarian
			const infoEl = document.getElementById('info-hasil-cari');
			if (keyword === '') {
				infoEl.innerText = '';
			} else {
				infoEl.innerText = `Ditemukan ${ketemu} siswa`;
			}
		}

        // Sinkron status dari tabel ke kartu (saat radio di desktop diubah)
        function sinkronKartu(nisn) {
            const radio = document.querySelector(`input[name="status_${nisn}"]:checked`);
            if (radio) pilihStatusKartu(nisn, radio.value);
        }

        // =========================================================================
		// MODAL RIWAYAT SISWA BK — MEWAH
		// =========================================================================
		function lihatDetailBK(nisn, nama) {
			const taValue = document.getElementById('data-ta').value;

			// Tentukan array id_tahun_ajar yang lolos filter & label teks
			let idYangLolos = []; // kosong = ALL (tidak filter)
			let filterTeks  = 'Semua Tahun Ajar & Semester';

			if (taValue !== 'ALL') {
				const [prefix, isi] = taValue.split('§');

				if (prefix === 'TAHUN') {
					// Semua semester dalam tahun ini
					idYangLolos = dataTahunAjar
						.filter(ta => ta.tahun_ajaran === isi)
						.map(ta => ta.id_tahun_ajar);
					filterTeks = `${isi} · Semua Semester`;

				} else if (prefix === 'SEMESTER') {
					// Satu semester spesifik — isi = id_tahun_ajar (string dari value <option>,
					// harus di-Number()-kan supaya cocok dgn id_tahun_ajar numerik di data absen/TA)
					idYangLolos = [Number(isi)];
					const objTA = dataTahunAjar.find(ta => Number(ta.id_tahun_ajar) === Number(isi));
					filterTeks  = objTA
						? `${objTA.tahun_ajaran} · Semester ${objTA.semester}`
						: isi;
				}
			}

			let h = 0, i = 0, s = 0, a = 0;

			dataSemuaAbsen.forEach(row => {
				if (row.nisn !== 'JSON_DATA') return;
				// idYangLolos kosong = ALL, lewati filter
				if (idYangLolos.length > 0 && !idYangLolos.map(Number).includes(Number(row.id_tahun_ajar))) return;
				try {
					const rec = JSON.parse(row.status).find(d => d.nisn == nisn);
					if (rec) {
						if (rec.status === 'Hadir') h++;
						if (rec.status === 'Izin')  i++;
						if (rec.status === 'Sakit') s++;
						if (rec.status === 'Alpa')  a++;
					}
				} catch(e) {}
			});

			const total    = h + i + s + a;
			const pctHadir = total ? Math.round((h / total) * 100) : 0;
			const warnaPct = pctHadir >= 80 ? '#2ecc71' : pctHadir >= 60 ? '#f39c12' : '#e74c3c';

			const siswaData = dataSemuaSiswa.find(x => x.nisn == nisn);
			const kelasInfo = siswaData ? dataKelas.find(k => k.id_kelas == siswaData.id_kelas) : null;
			const namaKelas = kelasInfo ? kelasInfo.nama_kelas : '-';
			const kelamin   = siswaData?.kelamin || '-';

			// Inisial avatar
			const inisial = nama.split(' ').map(w => w[0]).join('').substring(0, 2).toUpperCase();

            Swal.fire({
                html: `
                <div style="margin:-20px -24px 0 -24px; border-radius:12px 12px 0 0; overflow:hidden;">

                    <!-- HERO HEADER -->
                    <div style="background:linear-gradient(135deg,#1e3c72,#2a5298); padding:25px 20px 20px; text-align:center; position:relative;">
                        <div style="position:absolute;top:-30px;left:-30px;width:120px;height:120px;border-radius:50%;background:rgba(255,255,255,0.05);"></div>
                        <div style="position:absolute;bottom:-20px;right:-20px;width:90px;height:90px;border-radius:50%;background:rgba(255,255,255,0.05);"></div>

                        <!-- Avatar -->
                        <div style="width:60px;height:60px;border-radius:50%;background:linear-gradient(135deg,#f39c12,#e67e22);margin:0 auto 10px;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:700;color:white;box-shadow:0 4px 12px rgba(0,0,0,0.3);">
                            ${inisial}
                        </div>
                        <div style="color:white;font-size:16px;font-weight:700;margin-bottom:4px;">${nama}</div>
                        <div style="color:rgba(255,255,255,0.7);font-size:11px;">NISN: ${nisn}</div>
                        <div style="display:flex;gap:8px;justify-content:center;margin-top:10px;flex-wrap:wrap;">
                            <span style="background:rgba(255,255,255,0.15);color:white;padding:3px 10px;border-radius:20px;font-size:10px;">
                                <i class="fas fa-door-open"></i> ${namaKelas}
                            </span>
                            <span style="background:rgba(255,255,255,0.15);color:white;padding:3px 10px;border-radius:20px;font-size:10px;">
                                <i class="fas fa-venus-mars"></i> ${kelamin}
                            </span>
                            <span style="background:rgba(243,156,18,0.3);color:#ffd200;padding:3px 10px;border-radius:20px;font-size:10px;font-weight:600;">
                                <i class="fas fa-filter"></i> ${filterTeks}
                            </span>
                        </div>
                    </div>

                    <!-- STATS GRID -->
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:15px 15px 5px;">
                        <div style="background:linear-gradient(135deg,#e8faf2,#d5f5e3);border-radius:12px;padding:14px;text-align:center;border-left:4px solid #2ecc71;">
                            <div style="font-size:28px;font-weight:700;color:#2ecc71;line-height:1;">${h}</div>
                            <div style="font-size:11px;color:#27ae60;font-weight:600;margin-top:3px;">Hadir</div>
                        </div>
                        <div style="background:linear-gradient(135deg,#fef6e7,#fdebd0);border-radius:12px;padding:14px;text-align:center;border-left:4px solid #f39c12;">
                            <div style="font-size:28px;font-weight:700;color:#f39c12;line-height:1;">${i}</div>
                            <div style="font-size:11px;color:#e67e22;font-weight:600;margin-top:3px;">Izin</div>
                        </div>
                        <div style="background:linear-gradient(135deg,#e8f4fd,#d6eaf8);border-radius:12px;padding:14px;text-align:center;border-left:4px solid #3498db;">
                            <div style="font-size:28px;font-weight:700;color:#3498db;line-height:1;">${s}</div>
                            <div style="font-size:11px;color:#2980b9;font-weight:600;margin-top:3px;">Sakit</div>
                        </div>
                        <div style="background:linear-gradient(135deg,#fdecea,#fadbd8);border-radius:12px;padding:14px;text-align:center;border-left:4px solid #e74c3c;">
                            <div style="font-size:28px;font-weight:700;color:#e74c3c;line-height:1;">${a}</div>
                            <div style="font-size:11px;color:#c0392b;font-weight:600;margin-top:3px;">Alpa</div>
                        </div>
                    </div>

                    <!-- PROGRESS BAR -->
                    <div style="padding:10px 15px 15px;">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                            <span style="font-size:11px;color:#888;font-weight:600;">Tingkat Kehadiran</span>
                            <span style="font-size:13px;font-weight:700;color:${warnaPct};">${pctHadir}%</span>
                        </div>
                        <div style="background:#f0f0f0;border-radius:10px;height:10px;overflow:hidden;">
                            <div style="width:${pctHadir}%;height:100%;background:linear-gradient(90deg,${warnaPct},${warnaPct}dd);border-radius:10px;transition:width 1s ease;"></div>
                        </div>
                        <div style="text-align:center;font-size:10px;color:#aaa;margin-top:5px;">Total ${total} hari tercatat</div>
                    </div>

                </div>`,
                showCancelButton: true,
                confirmButtonColor: '#e67e22',
                cancelButtonColor: '#95a5a6',
                confirmButtonText: '<i class="fas fa-print"></i> Cetak Rekap',
                cancelButtonText: 'Tutup',
                customClass: { popup: 'swal-bk-popup' },
                padding: '0 0 20px 0',
                borderRadius: '16px',
            }).then(result => {
                if (result.isConfirmed) {
                    // Set filter rekap dulu lalu buka cetak
                    const today = new Date();
                    const yyyy  = today.getFullYear();
                    const mm    = String(today.getMonth()+1).padStart(2,'0');
                    document.getElementById('rekap-tgl-mulai').value = `${yyyy}-${mm}-01`;
                    document.getElementById('rekap-tgl-akhir').value = `${yyyy}-${mm}-${new Date(yyyy,today.getMonth()+1,0).getDate()}`;

                    // Arahkan ke menu rekap dan langsung buka cetak siswa ini
                    switchMenu('menu-rekap', document.querySelector('.sidebar-menu li:nth-child(3)'));
                    document.querySelectorAll('.bnav-item').forEach(b => b.classList.remove('active'));
                    const bnavRekap = document.getElementById('bnav-rekap');
                    if (bnavRekap) bnavRekap.classList.add('active');

                    // Buka dialog cetak rekap dengan siswa ini sudah dipilih otomatis
                    setTimeout(() => cetakRekapSiswaDirect(nisn), 300);
                }
            });
        }

        // Versi cetakRekapSiswa langsung tanpa dialog pilih siswa
        async function cetakRekapSiswaDirect(nisn) {
            const tglMulai = document.getElementById('rekap-tgl-mulai').value;
            const tglAkhir = document.getElementById('rekap-tgl-akhir').value;

            showLoader("Menyiapkan Preview...");
            const dataSekolah = await getDataSekolah();
            hideLoader();

            const siswa     = dataSemuaSiswa.find(s => s.nisn == nisn);
            if (!siswa) return;
            const kelasInfo = dataKelas.find(k => k.id_kelas == siswa.id_kelas);
            const namaKelas = kelasInfo ? kelasInfo.nama_kelas : '';
            const namaBulanList = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
            const [thn1,bln1,tgl1] = tglMulai.split('-').map(Number);
            const [thn2,bln2,tgl2] = tglAkhir.split('-').map(Number);
            const periodeStr = `${tgl1} ${namaBulanList[bln1-1]} ${thn1} s/d ${tgl2} ${namaBulanList[bln2-1]} ${thn2}`;

            const detailHari = [];
            let H=0, I=0, S=0, A=0;

            dataSemuaAbsen.forEach(row => {
                const tglMurni = normalisasiTanggal(row.tanggal);
                if (row.nisn !== 'JSON_DATA') return;
                if (tglMurni < tglMulai || tglMurni > tglAkhir) return;
                try {
                    const rec = JSON.parse(row.status).find(d => d.nisn == nisn);
                    if (rec) {
                        detailHari.push({ tgl: tglMurni, status: rec.status, ket: rec.ket || '' });
                        if (rec.status === 'Hadir') H++;
                        if (rec.status === 'Izin')  I++;
                        if (rec.status === 'Sakit') S++;
                        if (rec.status === 'Alpa')  A++;
                    }
                } catch(e) {}
            });

            detailHari.sort((a,b) => a.tgl.localeCompare(b.tgl));

            let baris = '';
            detailHari.forEach((item, idx) => {
                const [ty,tm,td] = item.tgl.split('-').map(Number);
                const tglF  = `${td} ${namaBulanList[tm-1]} ${ty}`;
                const warna = item.status==='Hadir' ? 'green' : item.status==='Izin' ? 'orange' : item.status==='Sakit' ? 'blue' : 'red';
                baris += `<tr>
                    <td>${idx+1}</td>
                    <td>${tglF}</td>
                    <td style="color:${warna};font-weight:bold;">${item.status}</td>
                    <td class="nama-col">${item.ket}</td>
                </tr>`;
            });

            const html = `
            ${buatKop(dataSekolah)}
            <div class="judul-laporan">
                <h3>REKAP KEHADIRAN SISWA</h3>
                <p>Periode: ${periodeStr}</p>
            </div>
            <div style="margin-bottom:12px;font-size:11px;line-height:2;">
                <div><span style="display:inline-block;width:130px;">Nama Siswa</span>: <strong>${siswa.nama_siswa}</strong></div>
                <div><span style="display:inline-block;width:130px;">NISN</span>: ${siswa.nisn}</div>
                <div><span style="display:inline-block;width:130px;">Kelas</span>: ${namaKelas}</div>
                <div><span style="display:inline-block;width:130px;">Jenis Kelamin</span>: ${siswa.kelamin||'-'}</div>
            </div>
            <table class="tabel-cetak">
                <thead><tr><th width="5%">No</th><th width="25%">Tanggal</th><th width="15%">Status</th><th width="55%">Keterangan</th></tr></thead>
                <tbody>${baris}</tbody>
            </table>
            ${buatSummaryBox(H,I,S,A)}
            <div class="ttd-halaman-akhir">${buatTTD(dataSekolah)}</div>`;

            tampilkanPreview(`Rekap Siswa — ${siswa.nama_siswa} — ${periodeStr}`, html, 'portrait');
        }

		// Shortcut tombol "Input Absen" dari dashboard
		function langkahAbsenKelas(idKelas) {
			document.getElementById('sel-kelas').value = idKelas;

			// Pindah ke menu absen
			switchMenu('menu-absen', document.querySelector('#nav-absen'));

			// Sync bottom nav
			document.querySelectorAll('.bnav-item').forEach(b => b.classList.remove('active'));
			const bnavAbsen = document.getElementById('bnav-absen');
			if (bnavAbsen) bnavAbsen.classList.add('active');

			renderSiswa();
		}