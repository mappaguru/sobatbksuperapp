// GANTI <PROJECT-REF> dengan project ref Supabase Anda (Dashboard > Settings > API)
const API_URL = SUPERAPP_CONFIG.fn("siap-bk-api");

        // note+++ PERBAIKAN KEAMANAN: Helper untuk cegah stored-XSS saat data dari Sheet
        // (nama siswa, dll) disisipkan ke innerHTML. Pakai di semua tempat yang menaruh
        // data dinamis ke dalam string HTML, bukan cuma teks statis.
        function escapeHtml(str) {
            if (str === undefined || str === null) return '';
            return String(str)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        // note+++ PERBAIKAN: Helper untuk menampilkan kembali nama kelas ASLI (dengan spasi)
        // Banyak bagian kode menormalkan nama kelas dengan menghapus spasi (misal "IX Ibnu Majah" -> "IXIBNUMAJAH")
        // supaya perbandingan/pengelompokan data konsisten (menghindari "8 A" dianggap beda dengan "8 A ").
        // Tapi hasil yang sudah dihapus spasinya itu tidak boleh dipakai untuk TAMPILAN ke pengguna.
        // Fungsi ini mencari nama kelas asli di database siswa berdasarkan kunci yang sudah dinormalkan.
        function tampilkanNamaKelas(kelasKey) {
            if (!kelasKey || kelasKey === '-') return kelasKey;
            if (metaData && Array.isArray(metaData.siswa)) {
                const found = metaData.siswa.find(s => s.kelas && String(s.kelas).replace(/\s+/g, '').toUpperCase() === String(kelasKey).toUpperCase());
                if (found) return String(found.kelas).trim();
            }
            return kelasKey;
        }

        // State
        let currentUser = null;
        let currentSheet = "";
        let currentTitle = "";
        let metaData = {};
        let activeDataList = [];
        let editMode = false;
        let editId = null;
        let cachedAllServices = null; 
        let chartType = 'bar'; // State for chart toggle

        // Pagination & Filter
        let currentPage = 1;
        let rowsPerPage = 10;
        let filteredData = []; 
		
		// =========================================================================
        // KALENDER AKTIVITAS SAYA
        // =========================================================================
        let kalenderTanggalAktif = new Date(); // bulan/tahun yang sedang ditampilkan

        const kalenderSheetConfig = {
            '7_Layanan_Individu':   { label: 'Konseling Individu', icon: 'fa-user', color: '#2563eb' },
            '8_Layanan_Kelompok':   { label: 'Konseling Kelompok', icon: 'fa-users', color: '#16a34a' },
            '9_Bimbingan_Kelompok': { label: 'Bim. Kelompok', icon: 'fa-chalkboard-user', color: '#9333ea' },
            '10_Konsultasi':        { label: 'Konsultasi', icon: 'fa-handshake', color: '#ea580c' },
            '11_Layanan_Klasikal':  { label: 'Layanan Klasikal', icon: 'fa-person-chalkboard', color: '#e11d48' },
            '12_Konferensi_Kasus':  { label: 'Konferensi Kasus', icon: 'fa-users-gear', color: '#0891b2' },
            '13_Alih_Tangan_Kasus': { label: 'Alih Tangan Kasus', icon: 'fa-share-from-square', color: '#0d9488' },
            '14_Mediasi':           { label: 'Mediasi', icon: 'fa-handshake-angle', color: '#db2777' },
            '15_Advokasi':          { label: 'Advokasi', icon: 'fa-gavel', color: '#4f46e5' },
            '16_Dukungan_Sistem':   { label: 'Dukungan Sistem', icon: 'fa-network-wired', color: '#7c8696' },
            '17_Catatan_Anekdot':   { label: 'Catatan Anekdot', icon: 'fa-clipboard-list', color: '#ca8a04' },
            '18_Kunjungan_Rumah':   { label: 'Kunjungan Rumah', icon: 'fa-house-chimney-user', color: '#e11d48' },
            '19_Catatan_Pelanggaran': { label: 'Pelanggaran', icon: 'fa-triangle-exclamation', color: '#dc2626' },
            '20_Catatan_Prestasi':  { label: 'Prestasi', icon: 'fa-medal', color: '#059669' },
            '21_Layanan_Kolaborasi': { label: 'Kolaborasi', icon: 'fa-hands-holding-circle', color: '#c026d3' },
            '22_Layanan_Lintas_Kelas': { label: 'Lintas Kelas', icon: 'fa-users-viewfinder', color: '#0284c7' },
            '26_Kegiatan_NonBK':    { label: 'Tugas Tambahan Guru BK', icon: 'fa-briefcase', color: '#6b7280' }
        };


        // --- THEME ---
        function toggleTheme() {
            const html = document.documentElement, body = document.body, icon = document.getElementById('theme-icon');
            if (html.classList.contains('dark')) {
                html.classList.remove('dark'); html.classList.add('light');
                body.classList.remove('bg-custom-dark'); body.classList.add('bg-custom-light');
                icon.className = 'fa-solid fa-moon'; localStorage.setItem('theme', 'light');
            } else {
                html.classList.add('dark'); html.classList.remove('light');
                body.classList.add('bg-custom-dark'); body.classList.remove('bg-custom-light');
                icon.className = 'fa-solid fa-sun'; localStorage.setItem('theme', 'dark');
            }
        }
        (function() {
            const savedTheme = localStorage.getItem('theme') || 'dark';
            const body = document.getElementById('main-body') || document.body;
            if (savedTheme === 'light') {
                document.documentElement.classList.remove('dark'); document.documentElement.classList.add('light');
                body.classList.remove('bg-custom-dark'); body.classList.add('bg-custom-light');
            }
        })();

        // --- UTILS ---
        function togglePasswordVisibility() {
            const pwdInput = document.getElementById('login-password'), icon = document.getElementById('eye-icon');
            if (pwdInput.type === 'password') { pwdInput.type = 'text'; icon.classList.remove('fa-eye-slash'); icon.classList.add('fa-eye'); } 
            else { pwdInput.type = 'password'; icon.classList.remove('fa-eye'); icon.classList.add('fa-eye-slash'); }
        }

        const getBase64FromUrl = async (url) => {
            if(!url) return null;
            try { const data = await fetch(url); const blob = await data.blob(); return new Promise((resolve) => { const reader = new FileReader(); reader.readAsDataURL(blob); reader.onloadend = () => resolve(reader.result); }); } catch (e) { console.warn("Image Error:", url); return null; }
        };

        const toProperCase = (str) => { if(!str) return ''; return str.replace(/\w\S*/g, function(txt){ return txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase(); }); };
        const getItemDate = (item) => item['Tanggal_Layanan'] || item['Tanggal'] || item['Tanggal_Kegiatan'];

        // --- NEW HELPER: FORMAT TANGGAL INDONESIA ---
        const formatTanggalIndo = (dateStr) => {
            if(!dateStr) return '-';
            const d = new Date(dateStr);
            if(isNaN(d.getTime())) return dateStr;
            return d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        };

        // --- NEW: TOAST NOTIFICATION ---
        function showToast(message, type = 'success') {
            const container = document.getElementById('toast-container');
            const toast = document.createElement('div');
            const colorClass = type === 'success' ? 'bg-green-500' : 'bg-red-500';
            const iconClass = type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle';
            
            toast.className = `flex items-center gap-3 px-4 py-3 rounded-xl shadow-2xl text-white font-medium transform transition-all duration-300 translate-x-10 opacity-0 ${colorClass} min-w-[300px] animate-slide-in`;
            toast.innerHTML = `<i class="fa-solid ${iconClass} text-xl"></i><span>${message}</span>`;
            
            container.appendChild(toast);
            
            // Remove after 3s
            setTimeout(() => {
                toast.classList.add('animate-fade-out');
                setTimeout(() => toast.remove(), 300);
            }, 3000);
        }

        // --- NEW: SKELETON LOADING ---
        function renderSkeleton() {
            const container = document.getElementById('data-container');
            container.innerHTML = '';
            // Render 5 skeletons
            for(let i=0; i<5; i++) {
                const skel = document.createElement('div');
                skel.className = "bg-white/50 dark:bg-slate-800/50 rounded-xl p-5 shadow-sm border border-gray-100 dark:border-slate-700 flex flex-col md:flex-row gap-4";
                skel.innerHTML = `
                    <div class="flex-1 space-y-3">
                        <div class="h-4 bg-gray-200 dark:bg-slate-700 rounded w-1/4 skeleton"></div>
                        <div class="h-6 bg-gray-200 dark:bg-slate-700 rounded w-3/4 skeleton"></div>
                        <div class="h-4 bg-gray-200 dark:bg-slate-700 rounded w-1/2 skeleton"></div>
                    </div>
                    <div class="flex gap-2">
                        <div class="w-10 h-10 bg-gray-200 dark:bg-slate-700 rounded-lg skeleton"></div>
                        <div class="w-10 h-10 bg-gray-200 dark:bg-slate-700 rounded-lg skeleton"></div>
                    </div>
                `;
                container.appendChild(skel);
            }
        }

        // --- NEW: PERSONAL GREETING ---
        function updateGreeting() {
            if(!currentUser) return;
            const hour = new Date().getHours();
            let greet = "Selamat Pagi";
            if(hour >= 12 && hour < 15) greet = "Selamat Siang";
            else if(hour >= 15 && hour < 18) greet = "Selamat Sore";
            else if(hour >= 18) greet = "Selamat Malam";
            
            const namaLengkap = currentUser.nama.split(',')[0];
			document.getElementById('greeting-text').innerHTML = `<span class="text-blue-500 font-bold">${greet}, ${escapeHtml(namaLengkap)}!</span> Siap melayani siswa hari ini?`;
        }

        // --- NEW: REFRESH APP ---
        async function refreshApp() {
            const btn = document.getElementById('btn-refresh');
            if(btn) btn.classList.add('animate-spin');
            
            // note+++ KOSONGKAN CACHE SECARA PAKSA SAAT TOMBOL REFRESH DITEKAN
            cachedAllServices = null;
            
            // Refresh Metadata & Stats
            await initApp();
            
            // If currently viewing a sheet, refresh that list too
            if(!document.getElementById('page-service').classList.contains('hide') && currentSheet) {
                await openService(currentSheet, currentTitle);
            } 
            
            if(btn) btn.classList.remove('animate-spin');
            showToast('Data berhasil diperbarui');
        }

        // --- NAVIGATION ---
        function showSection(id) {
            document.querySelectorAll('section').forEach(el => el.classList.add('hide'));
            const target = document.getElementById(id);
            target.classList.remove('hide');
            target.classList.add('animate-[fadeIn_0.5s_ease-out]');

            const isMainTab = (id === 'page-dashboard' || id === 'page-layanan' || id === 'page-laporan');
            
            if(id === 'page-login') {
                document.getElementById('app-header').classList.add('hide');
                document.getElementById('app-footer').classList.add('hide');
                document.getElementById('btn-back').classList.add('hide');
            } else {
                document.getElementById('app-header').classList.remove('hide');
                document.getElementById('app-footer').classList.remove('hide');
                if(isMainTab) document.getElementById('btn-back').classList.add('hide');
                else document.getElementById('btn-back').classList.remove('hide');
            }

            // Tab nav hanya tampil di Beranda, Layanan BK & Laporan
            const tabNav = document.getElementById('main-tabnav');
            const tabBeranda = document.getElementById('tab-beranda');
            const tabLayanan = document.getElementById('tab-layanan');
            const tabLaporan = document.getElementById('tab-laporan');
            if(tabNav) {
                if(isMainTab) {
                    tabNav.classList.remove('hide');
                    tabBeranda.classList.toggle('tab-active', id === 'page-dashboard');
                    tabLayanan.classList.toggle('tab-active', id === 'page-layanan');
                    tabLaporan.classList.toggle('tab-active', id === 'page-laporan');
                } else {
                    tabNav.classList.add('hide');
                }
            }
        }

        function goHome() {
            showSection('page-dashboard');
            currentSheet = "";
            loadDashboardStats();
        }

        function goLayanan() {
            showSection('page-layanan');
        }

        function goLaporan() {
            showSection('page-laporan');
        }

        function logout() {
            Swal.fire({
                title: '<span class="text-2xl font-bold dark:text-white text-slate-800">Akhiri Sesi?</span>',
                html: '<p class="text-sm text-slate-500 dark:text-slate-400 mt-2">Pastikan semua laporan layanan siswa hari ini sudah Anda simpan.</p>',
                icon: 'question',
                iconColor: '#3b82f6',
                showCancelButton: true,
                confirmButtonText: '<i class="fa-solid fa-power-off mr-2"></i>Ya, Keluar',
                cancelButtonText: 'Batal',
                buttonsStyling: false,
                customClass: {
                    popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl shadow-2xl',
                    confirmButton: 'px-6 py-3 bg-gradient-to-r from-red-500 to-rose-600 text-white font-bold rounded-xl shadow-lg hover:shadow-red-500/30 transition-all hover:-translate-y-1 mx-2 btn-press',
                    cancelButton: 'px-6 py-3 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold rounded-xl transition-all hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 mx-2 btn-press'
                }
            }).then((result) => {
                if (result.isConfirmed) {
                    currentUser = null;
                    localStorage.removeItem('bk_user');
                    showSection('page-login');
                    
                    // Alert Dadah!
                    Swal.fire({
                        icon: 'success',
                        title: '<span class="text-lg font-bold dark:text-white text-slate-800">Sampai Jumpa!</span>',
                        showConfirmButton: false,
                        timer: 1500,
                        customClass: { popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl shadow-lg w-auto' }
                    });
                }
            })
        }
		
		// --- POPUP INFO LOGIN (KHUSUS MOBILE) ---
        function showMobileInfo() {
            Swal.fire({
                title: '<span class="text-indigo-600 font-bold">SIAP-BK PRO</span>',
                html: `
                    <div class="text-left text-sm text-slate-600 dark:text-slate-300">
                        <p class="font-bold text-slate-800 dark:text-white mb-2 border-b pb-2" data-identitas="nama"></p>
                        <p class="mb-3">Sistem Informasi Administrasi & Pelayanan Bimbingan Konseling. Platform digital modern dengan dukungan Kecerdasan Buatan (AI).</p>
                        <ul class="space-y-2">
                            <li><i class="fa-solid fa-check text-green-500 mr-2"></i> AI Smart Analytics</li>
                            <li><i class="fa-solid fa-check text-green-500 mr-2"></i> Automated Reporting</li>
                            <li><i class="fa-solid fa-check text-green-500 mr-2"></i> Secure Database</li>
                        </ul>
                        <p class="mt-4 text-[10px] text-slate-400 text-center">Build 2026 &copy; Developed by Muhammad Hasratul</p>
                    </div>
                `,
                iconHtml: '<i class="fa-solid fa-shield-halved text-blue-500"></i>',
                customClass: { icon: 'border-none' },
                confirmButtonColor: '#3b82f6',
                confirmButtonText: 'Tutup'
            });
        }

        // Sesi (token) habis/tidak valid: bersihkan data lokal lalu kembali ke halaman login.
        let _sesiBerakhirTampil = false;
        function sesiBerakhir(pesan) {
            currentUser = null;
            localStorage.removeItem('bk_user');
            showSection('page-login');
            if (_sesiBerakhirTampil) return;
            _sesiBerakhirTampil = true;
            Swal.fire({ icon: 'info', title: 'Sesi Berakhir', text: pesan || 'Silakan login ulang.', confirmButtonText: 'OK' })
                .then(() => { _sesiBerakhirTampil = false; });
        }

        // --- API CALL DENGAN PENYAMARAN CORS (ANTI BLOKIR) ---
        async function apiCall(params, method = 'GET', body = null) {
            if(params.action === 'login' || params.action === 'getMetadata') document.getElementById('loading').classList.remove('hide');
            
            try {
                // Token sesi dikirim otomatis di setiap permintaan (server menentukan identitas dari token ini).
                if (currentUser && currentUser.token && params.action !== 'login') params = { ...params, token: currentUser.token };
                let url = API_URL + "?";
                for (const key in params) { url += `${key}=${encodeURIComponent(params[key])}&`; }
                
                let options = { method: method };
                if (method === 'POST') {
                    options.body = JSON.stringify(body);
                    // Trik jitu melewati blokir keamanan Google
                    options.headers = { "Content-Type": "text/plain;charset=utf-8" }; 
                }
                
                const response = await fetch(url, options);
                const hasil = await response.json();
                if (hasil && hasil.code === 'SESI_HABIS') { sesiBerakhir(hasil.message); return null; }
                return hasil;
            } catch (error) {
                console.error("Error Detail:", error); 
                Swal.fire({ title: "Koneksi Gagal", text: "Cek internet Anda atau URL API.", icon: "error" }); 
                return null;
            } finally { 
                document.getElementById('loading').classList.add('hide'); 
            }
        }

        // --- AUTH ---
        async function handleLogin(e) {
            e.preventDefault();
            const u = document.getElementById('login-username').value;
            const p = document.getElementById('login-password').value;
            if(!u || !p) return;
            
            const res = await apiCall({ action: 'login' }, 'POST', { username: u, password: p });
            
            if (res && res.status === 'success') {
                currentUser = res.data;
                localStorage.setItem('bk_user', JSON.stringify(currentUser));
                
                // 🌟 Alert Mewah Masuk Sukses
                Swal.fire({
                    icon: 'success',
                    iconColor: '#10b981',
                    title: '<span class="text-xl font-bold dark:text-white text-slate-800">Akses Diberikan!</span>',
                    html: `<p class="text-sm text-slate-500 dark:text-slate-400">Selamat bekerja kembali, <strong>${currentUser.nama.split(',')[0]}</strong>.</p>`,
                    showConfirmButton: false,
                    timer: 2000,
                    customClass: { popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl shadow-2xl' }
                }).then(() => {
                    initApp();
                });
            } else { 
                // 🌟 Alert Mewah Gagal Masuk
                Swal.fire({
                    icon: 'error',
                    iconColor: '#ef4444',
                    title: '<span class="text-xl font-bold dark:text-white text-slate-800">Akses Ditolak</span>',
                    html: `<p class="text-sm text-slate-500 dark:text-slate-400 mt-2">${res?.message || "Username atau password Anda salah."}</p>`,
                    confirmButtonText: '<i class="fa-solid fa-rotate-right mr-2"></i>Coba Lagi',
                    buttonsStyling: false,
                    customClass: {
                        popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl shadow-2xl',
                        confirmButton: 'px-8 py-3 bg-slate-800 dark:bg-slate-700 text-white font-bold rounded-xl shadow-lg transition-all hover:-translate-y-1 mt-4 btn-press'
                    }
                }); 
            }
        }

        async function initApp() {
            document.getElementById('user-display').innerText = currentUser.nama.split(',')[0];
            updateGreeting(); // Update Greeting
            
            const meta = await apiCall({ action: 'getMetadata' });
            if(meta && meta.status === 'success') {
                metaData = meta;
				// --- SUNTIKAN TAHUN AJARAN DINAMIS ---
				const filterDashTahun = document.getElementById('filter-tahun-ajar');
				if (filterDashTahun && metaData.tahunAjar && metaData.tahunAjar.length > 0) {
					filterDashTahun.innerHTML = '<option value="Semua">Semua Tahun Ajaran</option>' + 
						metaData.tahunAjar.map(t => `<option value="${t}">${t}</option>`).join('');
				}
                if(meta.sekolah.logo_url) {
                    document.getElementById('header-logo').src = meta.sekolah.logo_url;
                    document.querySelector('#page-login img').src = meta.sekolah.logo_url;
                }
            }
            showSection('page-dashboard');
            loadDashboardStats();
			
			// Letakkan ini di dalam fungsi initApp() atau window.onload
			document.getElementById('current-year').innerText = new Date().getFullYear();
			// --- KODE UNTUK AUTOCOMPLETE PENCARIAN GLOBAL ---
			const datalistGlobal = document.getElementById('globalSiswaAuto');
			if (datalistGlobal && metaData && metaData.siswa) {
				datalistGlobal.innerHTML = metaData.siswa.map(s => `<option value="${escapeHtml(Siswa.label(s))}">`).join('');
			}
        }

        window.onload = () => {
            const saved = localStorage.getItem('bk_user');
            let savedUser = null;
            try { savedUser = saved ? JSON.parse(saved) : null; } catch (e) {}
            if (savedUser && savedUser.token) { currentUser = savedUser; initApp(); } 
            else { showSection('page-login'); }
            const savedTheme = localStorage.getItem('theme') || 'dark';
            document.getElementById('theme-icon').className = savedTheme === 'light' ? 'fa-solid fa-moon' : 'fa-solid fa-sun';
			// LOGIKA TAHUN OTOMATIS (Login & Main Footer)
			const currentYear = new Date().getFullYear();
			const loginYear = document.getElementById('login-year');
			const mainYear = document.getElementById('current-year');
			
			if(loginYear) loginYear.innerText = currentYear;
			if(mainYear) mainYear.innerText = currentYear;
		};

        // --- PREMIUM DASHBOARD LOGIC ---
        const fetchData = async (sheet) => {
            const res = await apiCall({ action: 'getData', sheetName: sheet, username: currentUser.username });
            return res && res.status === 'success' ? res.data : [];
        };
		
		function resetFilterPP() {
            const today = new Date().toISOString().split('T')[0];
            document.getElementById('filter-pp-start').value = today;
            document.getElementById('filter-pp-end').value = today;
            renderPelanggaranPrestasi();
			renderKalenderAktivitas();
        }

        function renderPelanggaranPrestasi() {
            if (!cachedAllServices) return;

            const startVal = document.getElementById('filter-pp-start').value;
            const endVal   = document.getElementById('filter-pp-end').value;
            if (!startVal || !endVal) {
                Swal.fire('Lengkapi Tanggal', 'Isi rentang tanggal terlebih dahulu.', 'warning');
                return;
            }

            const startDate = new Date(startVal); startDate.setHours(0,0,0,0);
            const endDate   = new Date(endVal);   endDate.setHours(23,59,59,999);
            if (startDate > endDate) {
                Swal.fire('Tanggal Salah', 'Tanggal mulai tidak boleh lebih dari tanggal akhir.', 'warning');
                return;
            }

            // Label badge rentang
            const fmt = (d) => new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
            const isSameDay = startVal === endVal;
            document.getElementById('badge-pp-tanggal').innerText = isSameDay ? fmt(startVal) : `${fmt(startVal)} — ${fmt(endVal)}`;

            let filteredPelanggaran = [];
            let filteredPrestasi = [];

            // 1. Ambil data Pelanggaran
            const dataPelanggaran = cachedAllServices['19_Catatan_Pelanggaran'] || [];
            dataPelanggaran.forEach(item => {
                const tgl = item['Tanggal_Layanan'] || item['Tanggal'] || item['Tanggal_Kegiatan'];
                if (!tgl) return;
                const d = new Date(tgl); d.setHours(0,0,0,0);
                if (isNaN(d.getTime()) || d < startDate || d > endDate) return;
                filteredPelanggaran.push(item);
            });

            // 2. Ambil data Prestasi
            const dataPrestasi = cachedAllServices['20_Catatan_Prestasi'] || [];
            dataPrestasi.forEach(item => {
                const tgl = item['Tanggal_Layanan'] || item['Tanggal'] || item['Tanggal_Kegiatan'];
                if (!tgl) return;
                const d = new Date(tgl); d.setHours(0,0,0,0);
                if (isNaN(d.getTime()) || d < startDate || d > endDate) return;
                filteredPrestasi.push(item);
            });

            // Hitung Statistik
            const totalPelanggaran = filteredPelanggaran.length;
            const totalPrestasi = filteredPrestasi.length;
            const selisihHari = Math.max(1, Math.round((endDate - startDate) / (1000 * 60 * 60 * 24)) + 1);
            const rataPelanggaran = (totalPelanggaran / selisihHari).toFixed(1);

            document.getElementById('stat-pp-total-pelanggaran').innerText = totalPelanggaran;
            document.getElementById('stat-pp-total-prestasi').innerText = totalPrestasi;
            document.getElementById('stat-pp-rata-pelanggaran').innerText = rataPelanggaran;

            // Render List Pelanggaran
            const listPel = document.getElementById('list-pp-pelanggaran');
            if (totalPelanggaran === 0) {
                listPel.innerHTML = '<div class="text-center py-4 text-xs text-slate-400"><i class="fa-solid fa-shield-check text-2xl text-green-500 mb-2 block"></i>Tidak ada pelanggaran</div>';
            } else {
                listPel.innerHTML = filteredPelanggaran.map(item => {
                    const nama = item['Nama_Siswa'] || '-';
                    const kelas = item['Kelas'] || '-';
                    const bentuk = item['Bentuk_Pelanggaran'] || '-';
                    return `
                        <div class="flex items-start gap-3 p-3 rounded-xl bg-white/60 dark:bg-slate-800/60 border border-red-100 dark:border-red-900/30 shadow-sm hover:-translate-y-1 transition-transform cursor-pointer" onclick="document.getElementById('global-student-search').value='${nama}'; searchStudentHistory();">
                            <div class="w-10 h-10 rounded-full flex justify-center items-center shrink-0 bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800 mt-1">
                                <i class="fa-solid fa-user-xmark"></i>
                            </div>
                            <div class="flex-1 min-w-0">
                                <div class="flex justify-between items-center mb-0.5">
                                    <h4 class="font-bold text-slate-800 dark:text-white text-sm truncate pr-2">${nama}</h4>
                                    <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 shrink-0">Kls ${kelas}</span>
                                </div>
                                <p class="text-xs text-red-500 dark:text-red-400 mt-1 leading-relaxed break-words">
                                    <b class="text-slate-600 dark:text-slate-400 font-semibold">Bentuk:</b> ${bentuk}
                                </p>
                            </div>
                        </div>`;
                }).join('');
            }

            // Render List Prestasi
            const listPres = document.getElementById('list-pp-prestasi');
            if (totalPrestasi === 0) {
                listPres.innerHTML = '<div class="text-center py-4 text-xs text-slate-400"><i class="fa-solid fa-box-open text-2xl text-slate-300 mb-2 block"></i>Belum ada data prestasi</div>';
            } else {
                listPres.innerHTML = filteredPrestasi.map(item => {
                    const nama = item['Nama_Siswa'] || '-';
                    const kelas = item['Kelas'] || '-';
                    const prestasi = item['Nama_Prestasi'] || '-';
                    return `
                        <div class="flex items-start gap-3 p-3 rounded-xl bg-white/60 dark:bg-slate-800/60 border border-emerald-100 dark:border-emerald-900/30 shadow-sm hover:-translate-y-1 transition-transform cursor-pointer" onclick="document.getElementById('global-student-search').value='${nama}'; searchStudentHistory();">
                            <div class="w-10 h-10 rounded-full flex justify-center items-center shrink-0 bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 mt-1">
                                <i class="fa-solid fa-medal"></i>
                            </div>
                            <div class="flex-1 min-w-0">
                                <div class="flex justify-between items-center mb-0.5">
                                    <h4 class="font-bold text-slate-800 dark:text-white text-sm truncate pr-2">${nama}</h4>
                                    <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 shrink-0">Kls ${kelas}</span>
                                </div>
                                <p class="text-xs text-emerald-500 dark:text-emerald-400 mt-1 leading-relaxed break-words">
                                    <b class="text-slate-600 dark:text-slate-400 font-semibold">Prestasi:</b> ${prestasi}
                                </p>
                            </div>
                        </div>`;
                }).join('');
            }
            
            document.getElementById('statistik-pelanggaran-prestasi').classList.remove('hide');
        }
		
		// =============================================
        // STATISTIK AKTIVITAS SAYA
        // =============================================
        function resetAktivitasHariIni() {
            const today = new Date().toISOString().split('T')[0];
            document.getElementById('aktivitas-start').value = today;
            document.getElementById('aktivitas-end').value = today;
            renderAktivitasSaya();
        }

        function renderAktivitasSaya() {
            if (!cachedAllServices || !currentUser) return;

            const startVal = document.getElementById('aktivitas-start').value;
            const endVal   = document.getElementById('aktivitas-end').value;
            if (!startVal || !endVal) {
                Swal.fire('Lengkapi Tanggal', 'Isi rentang tanggal terlebih dahulu.', 'warning');
                return;
            }

            const startDate = new Date(startVal); startDate.setHours(0,0,0,0);
            const endDate   = new Date(endVal);   endDate.setHours(23,59,59,999);
            if (startDate > endDate) {
                Swal.fire('Tanggal Salah', 'Tanggal mulai tidak boleh lebih dari tanggal akhir.', 'warning');
                return;
            }

            const excludedSheets = ['19_Catatan_Pelanggaran', '20_Catatan_Prestasi', '17_Catatan_Anekdot', '26_Kegiatan_NonBK'];
            const sheetLabels = {
                '7_Layanan_Individu': 'Konseling Individu',
                '8_Layanan_Kelompok': 'Konseling Kelompok',
                '9_Bimbingan_Kelompok': 'Bim. Kelompok',
                '10_Konsultasi': 'Konsultasi',
                '11_Layanan_Klasikal': 'Klasikal',
                '12_Konferensi_Kasus': 'Konferensi Kasus',
                '13_Alih_Tangan_Kasus': 'Alih Tangan',
                '14_Mediasi': 'Mediasi',
                '15_Advokasi': 'Advokasi',
                '16_Dukungan_Sistem': 'Dukungan Sistem',
                '18_Kunjungan_Rumah': 'Kunjungan Rumah',
                '21_Layanan_Kolaborasi': 'Kolaborasi',
                '22_Layanan_Lintas_Kelas': 'Lintas Kelas'
            };

            // Hitung data
            let totalLayanan  = 0;
            let countPerJenis = {};
            let countPerHari  = {};

            for (const [sheet, data] of Object.entries(cachedAllServices)) {
                if (excludedSheets.includes(sheet)) continue;
                data.forEach(item => {
                    // Filter hanya milik guru yang login
                    if (item['Created_By'] !== currentUser.username) return;

                    const tgl = item['Tanggal_Layanan'] || item['Tanggal'] || item['Tanggal_Kegiatan'];
                    if (!tgl) return;
                    const d = new Date(tgl); d.setHours(0,0,0,0);
                    if (isNaN(d.getTime()) || d < startDate || d > endDate) return;

                    totalLayanan++;

                    // Hitung per jenis
                    const label = sheetLabels[sheet] || sheet;
                    countPerJenis[label] = (countPerJenis[label] || 0) + 1;

                    // Hitung per hari
                    const hariKey = tgl.split('T')[0] || tgl;
                    countPerHari[hariKey] = (countPerHari[hariKey] || 0) + 1;
                });
            }

            // Hitung statistik turunan
            const jumlahJenis  = Object.keys(countPerJenis).length;
            const jumlahHariAktif = Object.keys(countPerHari).length;

            // Hitung Tugas Tambahan Guru BK secara terpisah (tidak masuk Total Layanan)
            let totalNonBK = 0;
            const dataNonBK = cachedAllServices['26_Kegiatan_NonBK'] || [];
            dataNonBK.forEach(item => {
                if (item['Created_By'] !== currentUser.username) return;
                const tgl = item['Tanggal_Layanan'] || item['Tanggal'] || item['Tanggal_Kegiatan'];
                if (!tgl) return;
                const d = new Date(tgl); d.setHours(0,0,0,0);
                if (isNaN(d.getTime()) || d < startDate || d > endDate) return;
                totalNonBK++;
            });
            const nonBKEl = document.getElementById('aktivitas-nonbk');
            document.getElementById('aktivitas-nonbk-count').innerText = totalNonBK;
            nonBKEl.classList.toggle('hidden', totalNonBK === 0);
            
            // Hitung selisih hari dalam rentang
            const selisihHari = Math.max(1, Math.round((endDate - startDate) / (1000 * 60 * 60 * 24)) + 1);
            const rataHarian  = jumlahHariAktif > 0 ? (totalLayanan / selisihHari).toFixed(1) : 0;

            // Hari tersibuk
            let hariterSibuk = null, maxHari = 0;
            Object.entries(countPerHari).forEach(([tgl, cnt]) => {
                if (cnt > maxHari) { maxHari = cnt; hariterSibuk = tgl; }
            });

            // Update angka ringkasan
            document.getElementById('aktivitas-total').innerText  = totalLayanan;
            document.getElementById('aktivitas-jenis').innerText  = jumlahJenis;
            document.getElementById('aktivitas-harian').innerText = rataHarian;

            // Label badge rentang
            const fmt = (d) => new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
            const isSameDay = startVal === endVal;
            document.getElementById('badge-aktivitas-guru').innerText = isSameDay
                ? fmt(startVal)
                : `${fmt(startVal)} — ${fmt(endVal)}`;

            // Hari tersibuk
            const tersibukEl = document.getElementById('aktivitas-tersibuk');
            if (hariterSibuk && !isSameDay) {
                document.getElementById('aktivitas-tersibuk-text').innerText =
                    `Hari tersibuk: ${new Date(hariterSibuk).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} (${maxHari} layanan)`;
                tersibukEl.classList.remove('hidden');
            } else {
                tersibukEl.classList.add('hidden');
            }

            // Rincian per jenis layanan
            const rincianEl = document.getElementById('aktivitas-rincian');
            if (totalLayanan === 0) {
                const isToday = startVal === new Date().toISOString().split('T')[0] && isSameDay;
                rincianEl.innerHTML = `
                    <div class="flex flex-col items-center justify-center py-4 opacity-60">
                        <i class="fa-solid fa-mug-hot text-2xl text-slate-400 mb-2"></i>
                        <p class="text-xs text-center text-slate-400">${isToday ? 'Belum ada layanan hari ini. Semangat!' : 'Tidak ada layanan pada rentang tanggal ini.'}</p>
                    </div>`;
                return;
            }

            // Urutkan jenis dari terbanyak
            const sortedJenis = Object.entries(countPerJenis).sort((a, b) => b[1] - a[1]);
            const colors = ['teal','blue','purple','orange','pink','indigo','green','red','cyan','amber'];

            rincianEl.innerHTML = sortedJenis.map(([label, count], i) => {
                const pct  = Math.round((count / totalLayanan) * 100);
                const color = colors[i % colors.length];
                return `
                    <div class="flex items-center gap-3 p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700/50 transition">
                        <div class="w-8 h-8 rounded-lg bg-${color}-100 dark:bg-${color}-900/30 flex items-center justify-center shrink-0">
                            <span class="text-xs font-black text-${color}-600 dark:text-${color}-400">${count}</span>
                        </div>
                        <div class="flex-1 min-w-0">
                            <p class="text-xs font-bold text-slate-700 dark:text-slate-300 truncate">${label}</p>
                            <div class="w-full bg-slate-100 dark:bg-slate-700 rounded-full h-1.5 mt-1">
                                <div class="bg-${color}-500 h-1.5 rounded-full transition-all duration-500" style="width:${pct}%"></div>
                            </div>
                        </div>
                        <span class="text-[10px] font-bold text-slate-400 shrink-0">${pct}%</span>
                    </div>`;
            }).join('');
        }

        function toggleChartType() {
            chartType = chartType === 'bar' ? 'doughnut' : 'bar';
            loadDashboardStats();
        }
		
		// =============================================
        // GRAFIK TREN BULANAN
        // =============================================
        function renderTrenBulanan() {
            if (!cachedAllServices) return;

            const filterTahun = document.getElementById('filter-tren-tahun')?.value || 'Semua';
            const BULAN = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
            
            // Hitung jumlah layanan per bulan
            const countPerBulan = Array(12).fill(0);
            const excludedSheets = ['19_Catatan_Pelanggaran', '20_Catatan_Prestasi', '17_Catatan_Anekdot', '26_Kegiatan_NonBK'];

            for (const [sheet, data] of Object.entries(cachedAllServices)) {
                if (excludedSheets.includes(sheet)) continue;
                data.forEach(item => {
                    if (filterTahun !== 'Semua' && item['Tahun_Ajar'] !== filterTahun) return;
                    const tgl = item['Tanggal_Layanan'] || item['Tanggal'] || item['Tanggal_Kegiatan'];
                    if (!tgl) return;
                    const d = new Date(tgl);
                    if (isNaN(d.getTime())) return;
                    countPerBulan[d.getMonth()]++;
                });
            }

            // Tampilkan wrapper
            const wrapper = document.getElementById('tren-bulanan-wrapper');
            wrapper.classList.remove('hide');

            // Destroy chart lama jika ada
            if (window.myTrenChart) { window.myTrenChart.destroy(); window.myTrenChart = null; }

            const ctx = document.getElementById('trenBulananChart').getContext('2d');
            const maxVal = Math.max(...countPerBulan, 1);

            window.myTrenChart = new Chart(ctx, {
                type: 'line',
                data: {
                    labels: BULAN,
                    datasets: [{
                        label: 'Jumlah Layanan',
                        data: countPerBulan,
                        fill: true,
                        tension: 0.4,
                        borderColor: 'rgba(6, 182, 212, 1)',
                        backgroundColor: 'rgba(6, 182, 212, 0.15)',
                        pointBackgroundColor: countPerBulan.map(v =>
                            v === maxVal ? 'rgba(239,68,68,1)' : 'rgba(6,182,212,1)'
                        ),
                        pointRadius: countPerBulan.map(v => v === maxVal ? 7 : 4),
                        pointHoverRadius: 8,
                        borderWidth: 2.5
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            callbacks: {
                                label: ctx => ` ${ctx.parsed.y} layanan`
                            }
                        }
                    },
                    scales: {
                        y: {
                            beginAtZero: true,
                            ticks: { color: '#94a3b8', stepSize: 1, precision: 0 },
                            grid: { color: 'rgba(148,163,184,0.1)' },
                            border: { display: false }
                        },
                        x: {
                            ticks: { color: '#94a3b8', font: { size: 10 } },
                            grid: { display: false },
                            border: { display: false }
                        }
                    }
                }
            });
        }
		
		// =========================================================================
        // PERBANDINGAN LAYANAN (PER TAHUN AJARAN / PER SEMESTER)
        // =========================================================================
        let tampilanPerbandinganAktif = 'total'; // 'total' atau 'rincian'

        function setTampilanPerbandingan(mode) {
            tampilanPerbandinganAktif = mode;
            const btnTotal = document.getElementById('btn-tampilan-total');
            const btnRincian = document.getElementById('btn-tampilan-rincian');
            if (mode === 'total') {
                btnTotal.className = 'px-3 py-2 bg-amber-500 text-white transition-colors';
                btnRincian.className = 'px-3 py-2 bg-white dark:bg-slate-700 text-slate-700 dark:text-white transition-colors';
            } else {
                btnRincian.className = 'px-3 py-2 bg-amber-500 text-white transition-colors';
                btnTotal.className = 'px-3 py-2 bg-white dark:bg-slate-700 text-slate-700 dark:text-white transition-colors';
            }
            renderPerbandinganLayanan();
        }

        function renderPerbandinganLayanan() {
            if (!cachedAllServices) return;

            const mode = document.getElementById('filter-perbandingan-mode')?.value || 'tahun';

            const sheetWarna = {
                '7_Layanan_Individu': '#3b82f6', '8_Layanan_Kelompok': '#22c55e',
                '9_Bimbingan_Kelompok': '#a855f7', '10_Konsultasi': '#f97316',
                '11_Layanan_Klasikal': '#ef4444', '12_Konferensi_Kasus': '#06b6d4',
                '13_Alih_Tangan_Kasus': '#14b8a6', '14_Mediasi': '#ec4899',
                '15_Advokasi': '#6366f1', '16_Dukungan_Sistem': '#64748b',
                '17_Catatan_Anekdot': '#eab308', '18_Kunjungan_Rumah': '#f43f5e',
                '19_Catatan_Pelanggaran': '#dc2626', '20_Catatan_Prestasi': '#10b981',
                '21_Layanan_Kolaborasi': '#d946ef', '22_Layanan_Lintas_Kelas': '#0ea5e9'
            };
            const sheetLabel = {
                '7_Layanan_Individu': 'Konseling Individu', '8_Layanan_Kelompok': 'Konseling Kelompok',
                '9_Bimbingan_Kelompok': 'Bim. Kelompok', '10_Konsultasi': 'Konsultasi',
                '11_Layanan_Klasikal': 'Klasikal', '12_Konferensi_Kasus': 'Konferensi',
                '13_Alih_Tangan_Kasus': 'Alih Tangan', '14_Mediasi': 'Mediasi',
                '15_Advokasi': 'Advokasi', '16_Dukungan_Sistem': 'Dukungan',
                '17_Catatan_Anekdot': 'Catatan Anekdot', '18_Kunjungan_Rumah': 'Kunjungan Rumah',
                '19_Catatan_Pelanggaran': 'Pelanggaran', '20_Catatan_Prestasi': 'Prestasi',
                '21_Layanan_Kolaborasi': 'Kolaborasi', '22_Layanan_Lintas_Kelas': 'Lintas Kelas'
            };

            // --- TENTUKAN DAFTAR KATEGORI SUMBU X (Tahun Ajaran / Tahun + Semester) ---
            const daftarTahun = (metaData.tahunAjar || []).slice().sort();
            let kategoriX = [];
            if (mode === 'tahun') {
                kategoriX = daftarTahun.map(t => ({ key: t, label: t }));
            } else {
                daftarTahun.forEach(t => {
                    kategoriX.push({ key: `${t}|Ganjil`, label: `${t} - Ganjil` });
                    kategoriX.push({ key: `${t}|Genap`, label: `${t} - Genap` });
                });
            }

            // --- HITUNG DATA: countMap[sheet][kategoriKey] = jumlah ---
            const countMap = {};
            Object.keys(sheetLabel).forEach(sheet => countMap[sheet] = {});

            for (const [sheet, data] of Object.entries(cachedAllServices)) {
                if (!sheetLabel[sheet]) continue;
                data.forEach(item => {
                    const ta = item['Tahun_Ajar'];
                    const sm = item['Semester'];
                    if (!ta) return;
                    const key = mode === 'tahun' ? ta : `${ta}|${sm}`;
                    countMap[sheet][key] = (countMap[sheet][key] || 0) + 1;
                });
            }

            // --- SUSUN DATASET CHART.JS ---
            let datasets = [];
            if (tampilanPerbandinganAktif === 'total') {
                const totalPerKategori = kategoriX.map(k =>
                    Object.values(countMap).reduce((sum, m) => sum + (m[k.key] || 0), 0)
                );
                datasets = [{
                    label: 'Total Layanan',
                    data: totalPerKategori,
                    backgroundColor: '#f59e0b',
                    borderRadius: 6,
                    maxBarThickness: 60
                }];
            } else {
                datasets = Object.keys(sheetLabel).map(sheet => ({
                    label: sheetLabel[sheet],
                    data: kategoriX.map(k => countMap[sheet][k.key] || 0),
                    backgroundColor: sheetWarna[sheet],
                    stack: 'layanan'
                }));
            }

            // --- RENDER CHART ---
            if (window.myPerbandinganChart) { window.myPerbandinganChart.destroy(); window.myPerbandinganChart = null; }
            const ctx = document.getElementById('perbandinganLayananChart').getContext('2d');

            window.myPerbandinganChart = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: kategoriX.map(k => k.label),
                    datasets: datasets
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { display: tampilanPerbandinganAktif === 'rincian', position: 'bottom', labels: { boxWidth: 10, font: { size: 10 } } },
                        tooltip: { mode: 'index', intersect: false }
                    },
                    scales: {
                        x: {
                            stacked: tampilanPerbandinganAktif === 'rincian',
                            ticks: { color: '#94a3b8', font: { size: 10 } },
                            grid: { display: false }
                        },
                        y: {
                            stacked: tampilanPerbandinganAktif === 'rincian',
                            beginAtZero: true,
                            ticks: { color: '#94a3b8', stepSize: 1, precision: 0 },
                            grid: { color: 'rgba(148,163,184,0.1)' }
                        }
                    }
                }
            });
        }
		
		// --- PENGENDALI SMART FILTER DASHBOARD ---
        function toggleDateFilter() {
            const type = document.getElementById('dashboard-filter-type').value;
            const dateContainer = document.getElementById('dashboard-custom-date');
            
            if (type === 'custom') {
                // Munculkan kotak kalender
                dateContainer.classList.remove('hidden');
                dateContainer.classList.add('flex');
            } else {
                // Sembunyikan kotak kalender
                dateContainer.classList.add('hidden');
                dateContainer.classList.remove('flex');
                // Langsung hitung ulang dashboard jika pilih Ganjil/Genap/Semua
                applyDashboardFilter();
            }
        }

        function applyDashboardFilter() {
            loadDashboardStats(); // Refresh semua angka
        }

        async function loadDashboardStats() {
            const sheets = [
                '7_Layanan_Individu', '8_Layanan_Kelompok', '9_Bimbingan_Kelompok', '10_Konsultasi', '11_Layanan_Klasikal',
                '12_Konferensi_Kasus', '13_Alih_Tangan_Kasus', '14_Mediasi', '15_Advokasi', '16_Dukungan_Sistem', '17_Catatan_Anekdot', '18_Kunjungan_Rumah', '19_Catatan_Pelanggaran', '20_Catatan_Prestasi', '21_Layanan_Kolaborasi', '22_Layanan_Lintas_Kelas', '26_Kegiatan_NonBK'
            ];
            
            // Check cache or fetch
            let results = [];
            if(cachedAllServices) {
                results = sheets.map(s => cachedAllServices[s] || []);
            } else {
                // note+++ DIUBAH: dulu 16x request paralel (Promise.all) ke doGet,
                // sekarang 1x request saja - backend yang menggabungkan semua sheet.
                const combined = await apiCall({ action: 'getDashboardStats', username: currentUser.username });
                const dataMap = (combined && combined.status === 'success') ? combined.data : {};
                results = sheets.map(s => dataMap[s] || []);
                cachedAllServices = {};
                sheets.forEach((s, i) => cachedAllServices[s] = results[i]);
            }
			
			// ... (kode caching bapak sebelumnya: results = await Promise.all(promises); dll) ...

            // ==========================================
            // KODE BARU: FILTER SEMESTER & RENTANG TANGGAL
            // ==========================================
            const filterType = document.getElementById('dashboard-filter-type') ? document.getElementById('dashboard-filter-type').value : 'all';
			const filterTahun = document.getElementById('filter-tahun-ajar') ? document.getElementById('filter-tahun-ajar').value : 'Semua';
            const startDateVal = document.getElementById('dash-date-start') ? document.getElementById('dash-date-start').value : '';
            const endDateVal = document.getElementById('dash-date-end') ? document.getElementById('dash-date-end').value : '';
            
            // Kita timpa sementara variabel 'results' khusus untuk hitungan dashboard ini
            results = results.map(sheetData => {
                return sheetData.filter(item => {
					// PENCEKAL TAHUN AJARAN
					if (filterTahun !== 'Semua' && item['Tahun_Ajar'] !== filterTahun) return false;
                    // 1. Jika Semua Waktu, loloskan
                    if (filterType === 'all') return true; 

                    // 2. Jika filter berdasarkan SEMESTER
                    if (filterType === 'Ganjil' || filterType === 'Genap') {
                        // Membaca langsung dari kolom 'Semester' yang Bapak buat di backend!
                        return item['Semester'] === filterType; 
                    }

                    // 3. Jika filter berdasarkan RENTANG TANGGAL (Custom)
                    if (filterType === 'custom') {
                        const dateStr = item['Tanggal_Layanan'] || item['Tanggal'] || item['Tanggal_Kegiatan'];
                        if (!dateStr) return false; 
                        
                        const itemDate = new Date(dateStr);
                        if (isNaN(itemDate.getTime())) return false;
                        
                        // Nol-kan jam agar perbandingan tangal lebih akurat
                        itemDate.setHours(0,0,0,0);
                        let pass = true;
                        
                        if (startDateVal) {
                            let sDate = new Date(startDateVal); sDate.setHours(0,0,0,0);
                            if (itemDate < sDate) pass = false;
                        }
                        if (endDateVal) {
                            let eDate = new Date(endDateVal); eDate.setHours(23,59,59,999); // Akhir hari
                            if (itemDate > eDate) pass = false;
                        }
                        return pass;
                    }
                    
                    return true;
                });
            });
            // ==========================================
            // AKHIR KODE FILTER
            // ==========================================

            // 1. CALCULATE SUMMARY STATS
            let totalLayanan = 0;
            let siswaSet = new Set();
            let countsPerSheet = {};
            
            // Variabel baru agar hitungannya akurat
            let selesaiCount = 0;
            let pendingCount = 0; 
            let totalLayananBerstatus = 0; 

            sheets.forEach((sheet, idx) => {
                const data = results[idx];
                
                // Tetap simpan hitungan per sheet untuk grafik dan lencana
                countsPerSheet[sheet] = data.length;

                // --- SATPAM PENCEKAL: Abaikan Pelanggaran, Prestasi & Kegiatan Non-BK dari perhitungan utama ---
                if (sheet === '19_Catatan_Pelanggaran' || sheet === '20_Catatan_Prestasi' || sheet === '26_Kegiatan_NonBK') return;

                totalLayanan += data.length;

                data.forEach(item => {
                    // Unique Student Count
                    if(item.Nama_Siswa) siswaSet.add(item.Nama_Siswa);
                    if(item.Nama_Siswa_1) item.Nama_Siswa_1.split(',').forEach(n => { const nama = n.trim().split(' (')[0].trim(); if(nama) siswaSet.add(nama); });
                    if(item.Nama_Siswa_2) item.Nama_Siswa_2.split(',').forEach(n => { const nama = n.trim().split(' (')[0].trim(); if(nama) siswaSet.add(nama); });
                    
                    // Status Count (DIPERBAIKI: Hanya cek yang punya field status)
                    const statusVal = item.Status_Konseling || item.Status_Proses || item.Status_Rujukan || item.Status_Mediasi || item.Status_Advokasi;
                    
                    if (statusVal) {
                        totalLayananBerstatus++; // Hitung total layanan yang memang butuh status
                        const s = statusVal.toLowerCase();
                        
                        // Kategori Selesai / Ditutup
                        if(s.includes('selesai') || s.includes('berhasil') || s.includes('diterima') || s.includes('drop out') || s.includes('gagal')) {
                            selesaiCount++;
                        } else {
                            // Kategori Masih Berjalan (Proses, Aktif, Berlanjut, Dikirim, dsb)
                            pendingCount++;
                        }
                    }
                });
            });

            // Find Top Service
            let topService = "-";
            let maxCount = 0;
            const labelsMap = {
                '7_Layanan_Individu': 'Individu', '8_Layanan_Kelompok': 'Kelompok', 
                '9_Bimbingan_Kelompok': 'Bim. Kelompok', '10_Konsultasi': 'Konsultasi', 
                '11_Layanan_Klasikal': 'Klasikal', '12_Konferensi_Kasus': 'Konferensi',
                '13_Alih_Tangan_Kasus': 'Alih Tangan', '14_Mediasi': 'Mediasi',
                '15_Advokasi': 'Advokasi', '16_Dukungan_Sistem': 'Dukungan', '17_Catatan_Anekdot': 'C. Anekdot', '18_Kunjungan_Rumah': 'Home Visit', '19_Catatan_Pelanggaran': 'Pelanggaran', '20_Catatan_Prestasi': 'Prestasi', '21_Layanan_Kolaborasi': 'Kolaborasi', '22_Layanan_Lintas_Kelas': 'Lintas Kelas', '26_Kegiatan_NonBK': 'Tugas Tambahan'
            };
            
            for(let [key, val] of Object.entries(countsPerSheet)) {
                // --- PENCEKAL KEDUA: Jangan jadikan Pelanggaran/Prestasi/Kegiatan Non-BK sebagai "Top Layanan" ---
                if (key === '19_Catatan_Pelanggaran' || key === '20_Catatan_Prestasi' || key === '26_Kegiatan_NonBK') continue;
                if(val > maxCount) { maxCount = val; topService = labelsMap[key]; }
            }

            // PERBAIKAN: Persentase selesai hanya dihitung dari layanan yang butuh status
            const percentSelesai = totalLayananBerstatus > 0 ? Math.round((selesaiCount / totalLayananBerstatus) * 100) : 100;

            // UPDATE UI CARDS
            document.getElementById('stat-total').innerText = totalLayanan;
            document.getElementById('stat-students').innerText = siswaSet.size;
            document.getElementById('stat-top').innerText = topService;
            document.getElementById('stat-status').innerText = `${percentSelesai}%`;
			
			// =========================================================
            // SMART DUAL-INDICATOR (ANGKA RAKSASA & BADGE TOP 3)
            // =========================================================
            
            // 1. Tentukan peringkat Top 3 Layanan
            const sortedServicesRank = Object.entries(countsPerSheet)
                .filter(([key, val]) => val > 0) // Abaikan yang masih 0
                .sort((a, b) => b[1] - a[1]);
            
            // Ambil 3 layanan dengan angka tertinggi
            const top3Keys = sortedServicesRank.slice(0, 3).map(item => item[0]);

            // 2. Loop semua kartu menu layanan di halaman Layanan BK (Otomatis tanpa ubah HTML)
            const menuCards = document.querySelectorAll('#page-layanan [onclick^="openService"]');
            
            menuCards.forEach(card => {
                // Bersihkan efek lama (penting jika tombol Refresh ditekan)
                const oldBg = card.querySelector('.bg-angka-raksasa');
                if(oldBg) oldBg.remove();
                const oldBadge = card.querySelector('.badge-hot');
                if(oldBadge) oldBadge.remove();
                card.classList.remove('ring-2', 'ring-orange-400/50', 'shadow-orange-500/20');

                // Kunci posisi kartu agar elemen baru tidak meluber keluar
                card.classList.add('relative', 'overflow-hidden');

                // Baca nama layanan dari atribut onclick kartu tersebut
                const match = card.getAttribute('onclick').match(/'([^']+)'/);
                if(match) {
                    const sheetKey = match[1];
                    const count = countsPerSheet[sheetKey] || 0;

                    // --- OPSI B: ANGKA RAKSASA TRANSPARAN DI BACKGROUND ---
                    const bgNumber = document.createElement('div');
                    // Menggunakan opacity sangat tipis agar membaur dengan efek Glassmorphism
                    bgNumber.className = "bg-angka-raksasa absolute -bottom-4 -right-2 text-[80px] font-black text-slate-800 dark:text-white opacity-[0.03] dark:opacity-[0.02] pointer-events-none select-none transition-all duration-300 group-hover:scale-110 group-hover:-translate-y-2 group-hover:opacity-[0.06] dark:group-hover:opacity-[0.05] z-0";
                    bgNumber.innerText = count;
                    card.appendChild(bgNumber);

                    // --- OPSI A: BADGE "🔥 TOP" KHUSUS UNTUK 3 TERATAS ---
                    const rankIndex = top3Keys.indexOf(sheetKey);
                    if (rankIndex !== -1 && count > 0) {
                        const badge = document.createElement('div');
                        let badgeColor = "";
                        let badgeText = "";
                        
                        // Kustomisasi warna sesuai peringkat
                        if (rankIndex === 0) {
                            badgeColor = "from-red-500 to-orange-500";
                            badgeText = "⭐ TOP 1";
                            // Tambahan efek Glow untuk peringkat 1
                            card.classList.add('ring-2', 'ring-orange-400/50', 'shadow-orange-500/20');
                        } else if (rankIndex === 1) {
                            badgeColor = "from-orange-400 to-amber-500";
                            badgeText = "🔥 TOP 2";
                        } else {
                            badgeColor = "from-amber-400 to-yellow-500";
                            badgeText = "🔥 TOP 3";
                        }

                        // Desain Badge menempel melayang di pojok kanan atas
                        badge.className = `badge-hot absolute top-0 right-0 bg-gradient-to-tr ${badgeColor} text-white text-[10px] font-black px-3 py-1 rounded-bl-xl rounded-tr-2xl shadow-md z-20 flex items-center gap-1 animate-pulse shadow-orange-500/30 border-b border-l border-white/20`;
                        badge.innerHTML = badgeText;
                        card.appendChild(badge);
                    }
                }
            });
            // =========================================================
			
			// --- note+++ LOGIKA AI SMART INSIGHT & EARLY WARNING ---
            
            // A. Early Warning System (Hitung frekuensi siswa bermasalah/dilayani)
            let studentCounts = {};
            sheets.forEach((sheet, idx) => {
                // Abaikan sheet dukungan sistem, konsultasi, anekdot, prestasi, dan kegiatan non-BK
                if(sheet === '16_Dukungan_Sistem' || sheet === '10_Konsultasi' || sheet === '17_Catatan_Anekdot' || sheet === '20_Catatan_Prestasi' || sheet === '26_Kegiatan_NonBK') return;
                
                results[idx].forEach(item => {
                    const names = [];
                    // Kumpulkan semua variabel yang mungkin berisi nama siswa
                    if(item.Nama_Siswa) names.push({ name: item.Nama_Siswa, kls: item.Kelas });
                    // Split koma untuk mendukung format multi-siswa mediasi: "Andi (X-A), Budi (X-B)"
                    if(item.Nama_Siswa_1) item.Nama_Siswa_1.split(',').forEach(n => {
                        const parts = n.trim().match(/^(.+?)\s*\(([^)]+)\)$/);
                        names.push(parts ? { name: parts[1].trim(), kls: parts[2].trim() } : { name: n.trim(), kls: item.Kelas_1 || item.Kelas });
                    });
                    if(item.Nama_Siswa_2) item.Nama_Siswa_2.split(',').forEach(n => {
                        const parts = n.trim().match(/^(.+?)\s*\(([^)]+)\)$/);
                        names.push(parts ? { name: parts[1].trim(), kls: parts[2].trim() } : { name: n.trim(), kls: item.Kelas_2 || item.Kelas });
                    });
                    
                    names.forEach(n => {
                        if(!n.name) return;
                        if(!studentCounts[n.name]) studentCounts[n.name] = { count: 0, kls: n.kls || '-' };
                        studentCounts[n.name].count++;
                    });
                });
            });

            // Urutkan siswa berdasarkan jumlah kasus/layanan terbanyak (Top 5)
            const topStudents = Object.entries(studentCounts)
                .map(([name, data]) => ({ name, count: data.count, kls: data.kls }))
                .sort((a, b) => b.count - a.count)
                .filter(s => s.count >= 2) // Hanya tampilkan yang minimal punya 2 riwayat
                .slice(0, 5); // Ambil 5 teratas

            // Render ke UI Panel Early Warning
            const warningContainer = document.getElementById('early-warning-list');
            warningContainer.innerHTML = '';
            
            if(topStudents.length === 0) {
                warningContainer.innerHTML = `<div class="flex flex-col items-center justify-center h-full opacity-60"><i class="fa-solid fa-shield-halved text-4xl mb-3 text-green-500"></i><p class="text-xs text-center dark:text-slate-300 text-slate-500">Aman. Belum ada siswa yang butuh perhatian khusus.</p></div>`;
            } else {
                topStudents.forEach((s) => {
                    let badgeColor = s.count >= 4 ? 'bg-red-100 text-red-600 border-red-200' : 'bg-yellow-100 text-yellow-700 border-yellow-200';
                    let iconStr = s.count >= 4 ? '<i class="fa-solid fa-fire animate-pulse"></i>' : '<i class="fa-solid fa-triangle-exclamation"></i>';
                    
                    warningContainer.innerHTML += `
                        <div class="p-3 rounded-xl bg-white/50 dark:bg-slate-800/50 border border-gray-100 dark:border-slate-700 flex justify-between items-center hover:-translate-y-1 transition group cursor-pointer shadow-sm" onclick="document.getElementById('global-student-search').value='${s.name}'; searchStudentHistory();">
                            <div class="min-w-0 pr-2">
                                <p class="text-sm font-bold dark:text-white text-slate-700 group-hover:text-blue-500 transition truncate">${s.name}</p>
                                <p class="text-[10px] dark:text-slate-400 text-slate-500 mt-0.5">Kelas ${s.kls}</p>
                            </div>
                            <div class="px-2 py-1 rounded text-[10px] font-bold border ${badgeColor} flex items-center gap-1 shrink-0">
                                ${iconStr} ${s.count}x
                            </div>
                        </div>
                    `;
                });
            }

            // B. AI Smart Insight Logic (Menganalisis dari Data Dashboard)
            let insightMsg = "";
            
            if (totalLayanan === 0) {
                insightMsg = "Sistem masih kosong. Mari mulai catat layanan pertamamu hari ini!";
            } else if (topStudents.length > 0 && topStudents[0].count >= 4) {
                insightMsg = `🚨 <strong>Perhatian:</strong> Siswa <strong>${topStudents[0].name}</strong> tercatat memiliki ${topStudents[0].count} riwayat layanan. Pertimbangkan untuk memanggil orang tua atau melakukan Konferensi Kasus.`;
            } else if (pendingCount > 0) {
                insightMsg = `📌 <strong>Pengingat:</strong> Ada <strong>${pendingCount} layanan</strong> yang berstatus belum selesai/dalam proses. Jangan lupa di-follow up ya!`;
            } else {
                insightMsg = "✨ <strong>Luar biasa!</strong> Semua catatan layanan siswa berstatus selesai/berhasil. Pertahankan kinerjamu!";
            }

            // Tampilkan Insight Box
            const insightBox = document.getElementById('ai-smart-insight');
            document.getElementById('ai-insight-text').innerHTML = insightMsg;
            insightBox.classList.remove('hide');
            // --- note+++ END LOGIKA ---

            // 2. RENDER PREMIUM CHART (Sekarang menampung SEMUA 10 Layanan, tidak digabung lagi)
            const ctx = document.getElementById('statsChart').getContext('2d');
            if(window.myStatsChart) window.myStatsChart.destroy();

           // Filter sheet untuk chart: hilangkan 19 (Pelanggaran) dan 20 (Prestasi)
            const chartSheets = sheets.filter(s => s !== '19_Catatan_Pelanggaran' && s !== '20_Catatan_Prestasi');
            const allLabels = chartSheets.map(s => labelsMap[s]);
            const allCounts = chartSheets.map(s => countsPerSheet[s]);

            // Kumpulan 10 Warna Estetik untuk tiap layanan
            const chartColors = [
                'rgba(59, 130, 246, 0.8)', 'rgba(34, 197, 94, 0.8)', 'rgba(168, 85, 247, 0.8)', 
                'rgba(249, 115, 22, 0.8)', 'rgba(239, 68, 68, 0.8)', 'rgba(6, 182, 212, 0.8)',
                'rgba(20, 184, 166, 0.8)', 'rgba(236, 72, 153, 0.8)', 'rgba(99, 102, 241, 0.8)', 'rgba(100, 116, 139, 0.8)', 'rgba(234, 179, 8, 0.8)', 'rgba(244, 63, 94, 0.8)'
            ];

            window.myStatsChart = new Chart(ctx, {
                type: chartType,
                data: {
                    labels: allLabels,
                    datasets: [{
                        label: 'Total',
                        data: allCounts,
                        backgroundColor: chartColors,
                        borderColor: 'transparent',
                        borderWidth: 0,
                        borderRadius: chartType === 'bar' ? 4 : 0,
                        hoverOffset: 10
                    }]
                },
                options: {
                    responsive: true, maintainAspectRatio: false,
                    plugins: {
                        legend: { display: chartType === 'doughnut', position: 'right', labels: { color: '#94a3b8', font: {size: 10} } },
                    },
                    scales: chartType === 'bar' ? {
                        y: { beginAtZero: true, grid: { display: false }, ticks: { color: '#94a3b8' }, border: { display: false } },
                        x: { grid: { display: false }, ticks: { color: '#94a3b8', font: {size: 9}, maxRotation: 45, minRotation: 45 }, border: { display: false } }
                    } : { y: { display: false }, x: { display: false } }
                }
            });
			
			// Isi dropdown tren bulanan & render
            const selTren = document.getElementById('filter-tren-tahun');
            if (selTren && metaData.tahunAjar) {
                selTren.innerHTML = '<option value="Semua">Semua Tahun Ajaran</option>' +
                    metaData.tahunAjar.map(t => `<option value="${t}" ${t === (metaData.sekolah?.tahun_ajar || '') ? 'selected' : ''}>${t}</option>`).join('');
            }
            renderTrenBulanan();
			renderPerbandinganLayanan();
			
			// Tampilkan statistik aktivitas & set default hari ini
            document.getElementById('statistik-aktivitas').classList.remove('hide');
            resetAktivitasHariIni();

            // --- note+++ LOGIKA DAFTAR SISWA TERBANTU & RINCIAN LAYANAN ---
            
            // A. Rincian 10 Layanan (Diurutkan dari yang terbanyak)
            const serviceListEl = document.getElementById('all-services-list');
            serviceListEl.innerHTML = '';
            
            // Saring Pelanggaran dan Prestasi agar tidak masuk di daftar rincian layanan
            const filteredServicesForList = Object.entries(countsPerSheet).filter(([sheetKey]) => sheetKey !== '19_Catatan_Pelanggaran' && sheetKey !== '20_Catatan_Prestasi');
            const sortedServices = filteredServicesForList.sort((a,b) => b[1] - a[1]);
            let colorIndex = 0;
            
            sortedServices.forEach(([sheetKey, count]) => {
                const label = labelsMap[sheetKey];
                const bg = chartColors[colorIndex % chartColors.length];
                serviceListEl.innerHTML += `
                    <div class="flex justify-between items-center p-2.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700/50 transition cursor-pointer" onclick="openService('${sheetKey}', '${label}')">
                        <div class="flex items-center gap-3">
                            <span class="w-3 h-3 rounded-full shadow" style="background-color: ${bg};"></span>
                            <span class="text-sm font-medium text-slate-700 dark:text-slate-300">${label}</span>
                        </div>
                        <span class="font-bold text-slate-800 dark:text-white bg-slate-100 dark:bg-slate-800 px-3 py-1 rounded-full text-xs">${count}</span>
                    </div>
                `;
                colorIndex++;
            });

            // B. Daftar Siswa Terbantu (Revisi Super Cerdas: Hitung Frekuensi + Ekstrak Nama dari Tag Input)
            let studentStats = {};
            
            sheets.forEach((sheet, idx) => {
                // 1. Hapus '10_Konsultasi' dari daftar abaikan agar bisa difilter di dalam
                if(sheet === '16_Dukungan_Sistem' || sheet === '17_Catatan_Anekdot' || sheet === '19_Catatan_Pelanggaran' || sheet === '20_Catatan_Prestasi' || sheet === '26_Kegiatan_NonBK') return; 
                
                results[idx].forEach(item => {

                    // Ambil tanggal dengan aman
                    const dateStr = item['Tanggal_Layanan'] || item['Tanggal'] || item['Tanggal_Kegiatan'];
                    let itemDate = new Date(dateStr);
                    if (isNaN(itemDate.getTime())) itemDate = new Date(0); 
                    
                    Siswa.daftar(item).forEach(e => {
                        const id = Siswa.kunci(e), s = Siswa.temukan(e);
                        const kelas = e.kelas || (s && s.kelas) || '-';
                        if(!studentStats[id]) studentStats[id] = { name: e.nama, kls: kelas, service: labelsMap[sheet], date: itemDate, count: 0 };
                        studentStats[id].count++;
                        if(itemDate > studentStats[id].date) {
                            studentStats[id].date = itemDate;
                            studentStats[id].service = labelsMap[sheet];
                            if(kelas !== '-') studentStats[id].kls = kelas;
                        }
                    });
                });
            });

            // Ubah object ke array dan urutkan (Prioritas 1: Jumlah Terbanyak, Prioritas 2: Terkini)
            let uniqueHelped = Object.values(studentStats);
            uniqueHelped.sort((a, b) => {
                if (b.count !== a.count) return b.count - a.count; 
                return b.date - a.date; 
            });

            // Render ke UI
            const studentListEl = document.getElementById('helped-students-list');
            document.getElementById('badge-total-siswa').innerText = `${uniqueHelped.length} Siswa`;
            studentListEl.innerHTML = '';

            if(uniqueHelped.length === 0) {
                studentListEl.innerHTML = `<p class="text-xs text-center text-slate-400 mt-10">Belum ada siswa yang tercatat.</p>`;
            } else {
                uniqueHelped.forEach(s => {
                    studentListEl.innerHTML += `
                        <div class="flex justify-between items-center p-3 rounded-xl bg-white/50 dark:bg-slate-800/50 border border-gray-100 dark:border-slate-700 hover:-translate-y-1 transition group cursor-pointer shadow-sm" onclick="document.getElementById('global-student-search').value='${s.name}'; searchStudentHistory();">
                            <div class="flex items-center gap-3">
                                <div class="w-10 h-10 rounded-full bg-gradient-to-br from-blue-400 to-indigo-500 flex items-center justify-center text-white shadow-md">
                                    <i class="fa-solid fa-user-graduate text-lg"></i>
                                </div>
                                <div class="min-w-0">
                                    <p class="text-sm font-bold dark:text-white text-slate-700 truncate group-hover:text-blue-500 transition">${s.name}</p>
                                    <div class="flex items-center gap-2 mt-0.5">
                                        <span class="text-[10px] bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 px-1.5 py-0.5 rounded">Kls ${s.kls}</span>
                                        <span class="text-[10px] text-blue-500 font-medium truncate">Terakhir: ${s.service}</span>
                                    </div>
                                </div>
                            </div>
                            <span class="text-[10px] font-bold bg-blue-100 text-blue-600 dark:bg-blue-900/40 dark:text-blue-300 px-2 py-1 rounded-lg shrink-0 border border-blue-200 dark:border-blue-800">${s.count}x Layanan</span>
                        </div>
                    `;
                });
            }
			
			// --- FITUR BARU: KLASEMEN HOT-ZONE KELAS & SISWA DOMINAN (TAMPIL SEMUA) ---
            let classDataMap = {}; 
            
            // 1. PRE-FILL KELAS dari database siswa
            if (metaData && metaData.siswa) {
                metaData.siswa.forEach(s => {
                    let c = s.kelas ? String(s.kelas).replace(/\s+/g, '').toUpperCase() : '';
                    if (c && c !== '-' && c !== 'NULL' && !classDataMap[c]) {
                        classDataMap[c] = { total: 0, students: {} };
                    }
                });
            }

            // 2. PRE-FILL BIDANG LAYANAN
            let bidangDataMap = {
                "Pribadi": { total: 0, students: {} },
                "Sosial": { total: 0, students: {} },
                "Belajar": { total: 0, students: {} },
                "Karir": { total: 0, students: {} }
            };

            // Loop seluruh data layanan
            sheets.forEach((sheet, idx) => {
                results[idx].forEach(item => {
                    
                    // ==========================================
                    // A. LOGIKA KELAS (Hanya Layanan Langsung ke Siswa)
                    // ==========================================
                    if(sheet !== '16_Dukungan_Sistem' && sheet !== '17_Catatan_Anekdot' && sheet !== '18_Kunjungan_Rumah' && sheet !== '20_Catatan_Prestasi' && sheet !== '26_Kegiatan_NonBK') {
                        const addClassData = (rawName, rawClass, id) => {
                            if(!rawName || typeof rawName !== 'string') return;
                            let c = rawClass ? String(rawClass).replace(/\s+/g, '').toUpperCase() : '';
                            let name = rawName.trim();
                            
                            if (name.includes('(') && name.includes(')')) {
                                let parts = name.split('(');
                                name = parts[0].trim();
                                c = parts[1].replace(')', '').replace(/\s+/g, '').toUpperCase();
                            }
                            if(!c || c === '-' || c === 'NULL') return; 
                            
                            if(!classDataMap[c]) classDataMap[c] = { total: 0, students: {} };
                            classDataMap[c].total++; 
                            
                            if(!classDataMap[c].students[id]) classDataMap[c].students[id] = { name: name, count: 0 };
                            classDataMap[c].students[id].count++;
                        };

                        Siswa.daftar(item).forEach(e => addClassData(e.nama, e.kelas || (Siswa.temukan(e) || {}).kelas, Siswa.kunci(e)));
                    }

                    // ==========================================
                    // B. LOGIKA BIDANG (BACA SEMUA LAYANAN TERMASUK KONSULTASI)
                    // ==========================================
                    let bidang = item['Bidang_Bimbingan'] || item['Bidang_Layanan'];
                    

                    // Hapus '!isKonsultasiLain' agar Guru, Orangtua, dan Umum tetap menambah poin klasemen Bidangnya
                    if(bidang && bidang !== '-') {
                        let b = bidang.trim();
                        if(b.toLowerCase().includes('pibadi')) b = 'Pribadi'; // Auto-koreksi typo lama
                        
                        if(!bidangDataMap[b]) bidangDataMap[b] = { total: 0, students: {} };
                        
                        // 1. Selalu tambahkan total kasus di bidang ini (Meski tamu bukan siswa)
                        bidangDataMap[b].total++;
                        
                        // 2. Fungsi merekap nama siswa di dalam bidang tersebut JIKA ADA
                        const addStudentToBidang = (rawName, id) => {
                            if(!rawName || typeof rawName !== 'string') return;
                            let name = rawName.trim();
                            if (name.includes('(') && name.includes(')')) name = name.split('(')[0].trim();
                            if(!name || name.toLowerCase() === 'null' || name === '-') return;
                            
                            if(!bidangDataMap[b].students[id]) bidangDataMap[b].students[id] = { name: name, count: 0 };
                            bidangDataMap[b].students[id].count++;
                        };

                        Siswa.daftar(item).forEach(e => addStudentToBidang(e.nama, Siswa.kunci(e)));
                    }
                });
            });

            // --- RENDER KLASEMEN KELAS ---
            const sortedClasses = Object.entries(classDataMap)
                .map(([className, data]) => ({ className, total: data.total, students: data.students }))
                .sort((a, b) => b.total - a.total); 

            const klasemenContainer = document.getElementById('hot-zone-klasemen');
            const klasemenList = document.getElementById('klasemen-list');
            if (klasemenList) klasemenList.innerHTML = '';

            if(sortedClasses.length > 0 && klasemenContainer) {
                klasemenContainer.classList.remove('hide');
                sortedClasses.forEach((cls, index) => {
                    
                    // PERUBAHAN DI SINI: Hapus .slice(0, 3) agar SEMUA siswa yang terlibat tampil
                    const topStudents = Object.values(cls.students).sort((a, b) => b.count - a.count); 
                    
                    let studentText = topStudents.length > 0 
                        ? topStudents.map(s => `<span class="font-bold text-slate-700 dark:text-slate-200">${s.name}</span> <span class="text-[10px] opacity-70 border border-gray-300 dark:border-gray-600 rounded px-1">${s.count}x</span>`).join(', ')
                        : `<span class="text-green-500 font-bold italic">Belum ada data</span>`;
                    
                    let rankColors = "bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400"; 
                    let rankIcon = `<span class="font-black text-sm">${index + 1}</span>`;
                    let badgeClass = cls.total > 0 ? "bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-400 border border-red-200 dark:border-red-800" : "bg-green-100 text-green-600 dark:bg-green-900/40 dark:text-green-400 border border-green-200 dark:border-green-800";
                    let pulseEffect = cls.total > 0 ? "animate-pulse shadow-sm" : "";
                    
                    if(cls.total > 0 && index === 0) { 
                        rankColors = "bg-gradient-to-br from-red-600 to-red-500 text-white shadow-lg shadow-red-500/40 ring-2 ring-red-300 dark:ring-red-800";
                        rankIcon = `<i class="fa-solid fa-triangle-exclamation fa-beat-fade"></i>`; 
                    } else if(cls.total > 0 && index === 1) { 
                        rankColors = "bg-gradient-to-br from-orange-500 to-orange-400 text-white shadow-md shadow-orange-500/30";
                        rankIcon = `<i class="fa-solid fa-circle-exclamation"></i>`; 
                    } else if(cls.total > 0 && index === 2) { 
                        rankColors = "bg-gradient-to-br from-amber-500 to-yellow-400 text-white shadow-md";
                        rankIcon = `<i class="fa-solid fa-bell"></i>`; 
                    } else if(cls.total === 0) {
                        rankColors = "bg-green-100 dark:bg-green-900/40 text-green-600 dark:text-green-400";
                        rankIcon = `<i class="fa-solid fa-check"></i>`;
                    }

                    klasemenList.innerHTML += `
                        <div class="flex items-center gap-4 p-3 rounded-xl bg-white/60 dark:bg-slate-800/60 border border-gray-100 dark:border-slate-700 hover:shadow-md hover:bg-orange-50 dark:hover:bg-slate-700/80 hover:-translate-y-1 transition-all duration-300 cursor-default">
                            <div class="w-11 h-11 rounded-full flex justify-center items-center shrink-0 ${rankColors} border-2 border-white dark:border-slate-800">
                                ${rankIcon}
                            </div>
                            <div class="flex-1 min-w-0">
                                <div class="flex justify-between items-center mb-0.5">
                                    <h4 class="font-bold text-slate-800 dark:text-white text-base">Kelas ${tampilkanNamaKelas(cls.className)}</h4>
                                    <span class="px-2 py-0.5 rounded text-[10px] font-bold ${badgeClass} shrink-0 ${pulseEffect}">${cls.total} Layanan</span>
                                </div>
                                <p class="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                                    <i class="fa-solid ${cls.total > 0 ? 'fa-users-viewfinder text-orange-400' : 'fa-shield text-green-500'} mr-1"></i> Terlibat: ${studentText}
                                </p>
                            </div>
                        </div>
                    `;
                });
            }

            // --- RENDER KLASEMEN BIDANG ---
            const sortedBidang = Object.entries(bidangDataMap)
                .map(([bidangName, data]) => ({ bidangName, total: data.total, students: data.students }))
                .sort((a, b) => b.total - a.total);

            const bidangContainer = document.getElementById('bidang-layanan-klasemen');
            const bidangList = document.getElementById('bidang-list');
            if (bidangList) bidangList.innerHTML = '';

            if(sortedBidang.length > 0 && bidangContainer) {
                bidangContainer.classList.remove('hide');
                sortedBidang.forEach((bdg, index) => {
                    const topStudents = Object.values(bdg.students).sort((a, b) => b.count - a.count).slice(0, 5); 
                    
                    // Logika Cerdas: Cek apakah ada layanan tapi tidak ada siswanya
                    let studentText = "";
                    if (bdg.total > 0) {
                        if (topStudents.length > 0) {
                            studentText = topStudents.map(s => `<span class="font-bold text-slate-700 dark:text-slate-200">${s.name}</span> <span class="text-[10px] opacity-70 border border-gray-300 dark:border-gray-600 rounded px-1">${s.count}x</span>`).join(', ');
                            if (Object.keys(bdg.students).length > 5) studentText += ` <span class="text-[10px] text-purple-500 italic font-bold">+ lainnya</span>`;
                        } else {
                            // Kasus ada, tapi tidak ada siswanya (Cth: Konsultasi dgn Guru, Rapat, dll)
                            studentText = `<span class="italic text-slate-400 font-medium">Layanan Umum / Non-Siswa</span>`;
                        }
                    } else {
                        studentText = `<span class="text-green-500 font-bold italic">Belum ada data</span>`;
                    }
                    
                    let rankColors = "bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400";
                    let rankIcon = `<span class="font-black text-sm">${index + 1}</span>`;
                    let badgeClassBdg = bdg.total > 0 ? "bg-purple-100 text-purple-600 dark:bg-purple-900/40 dark:text-purple-400 border-purple-200 dark:border-purple-800" : "bg-green-100 text-green-600 dark:bg-green-900/40 dark:text-green-400 border-green-200 dark:border-green-800";

                    if(bdg.total > 0 && index === 0) { 
                        rankColors = "bg-gradient-to-br from-purple-600 to-indigo-500 text-white shadow-lg shadow-purple-500/40 ring-2 ring-purple-300 dark:ring-purple-800";
                        rankIcon = `<i class="fa-solid fa-chart-pie"></i>`;
                    } else if(bdg.total > 0 && index === 1) { 
                        rankColors = "bg-gradient-to-br from-fuchsia-500 to-pink-500 text-white shadow-md";
                        rankIcon = `<i class="fa-solid fa-layer-group"></i>`;
                    } else if(bdg.total === 0) {
                        rankColors = "bg-green-100 dark:bg-green-900/40 text-green-600 dark:text-green-400";
                        rankIcon = `<i class="fa-solid fa-check"></i>`;
                    }

                    bidangList.innerHTML += `
                        <div class="flex items-center gap-4 p-3 rounded-xl bg-white/60 dark:bg-slate-800/60 border border-gray-100 dark:border-slate-700 hover:shadow-md hover:bg-purple-50 dark:hover:bg-slate-700/80 hover:-translate-y-1 transition-all duration-300 cursor-default">
                            <div class="w-11 h-11 rounded-full flex justify-center items-center shrink-0 ${rankColors} border-2 border-white dark:border-slate-800">
                                ${rankIcon}
                            </div>
                            <div class="flex-1 min-w-0">
                                <div class="flex justify-between items-center mb-0.5">
                                    <h4 class="font-bold text-slate-800 dark:text-white text-base">Bidang ${bdg.bidangName}</h4>
                                    <span class="px-2 py-0.5 rounded text-[10px] font-bold ${badgeClassBdg} border shrink-0 shadow-sm">${bdg.total} Layanan</span>
                                </div>
                                <p class="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                                    <i class="fa-solid ${bdg.total > 0 && topStudents.length > 0 ? 'fa-users text-purple-400' : 'fa-shield text-green-500'} mr-1"></i> Terlibat: ${studentText}
                                </p>
                            </div>
                        </div>
                    `;
                });
            }
			
			// --- FITUR BARU: PANEL PELANGGARAN & PRESTASI ---
            const processPanelData = (sheetName, containerId, badgeTotalId, badgeKelasId, iconColorClass, defaultIcon, descField) => {
                let totalKasus = 0;
                let kelasSet = new Set();
                let studentMap = {};

                const sheetIndex = sheets.indexOf(sheetName);
                // Karena kita pakai filter khusus untuk dashboard, datanya ada di variabel "results"
                if(sheetIndex !== -1 && results[sheetIndex]) {
                    results[sheetIndex].forEach(item => {
                        totalKasus++;
                        let nama = item['Nama_Siswa'] || '-';
                        let kls = item['Kelas'] || '-';
                        let desc = item[descField] || '-';
                        let tgl = item['Tanggal_Layanan'] || item['Tanggal'] || '-';

                        if(kls !== '-' && kls !== '') kelasSet.add(kls);

                        const key = nama.toLowerCase();
                        if(!studentMap[key]) {
                            studentMap[key] = { name: nama, kelas: kls, count: 0, lastDesc: desc, lastDate: new Date(tgl) };
                        }
                        studentMap[key].count++;
                        
                        // Update keterangan dengan data yang paling baru
                        let itemDate = new Date(tgl);
                        if(isNaN(itemDate.getTime())) itemDate = new Date(0);
                        if(itemDate > studentMap[key].lastDate) {
                            studentMap[key].lastDate = itemDate;
                            studentMap[key].lastDesc = desc;
                        }
                    });
                }

                // Update Lencana (Badges) Total & Kelas
                const elTotal = document.getElementById(badgeTotalId);
                const elKelas = document.getElementById(badgeKelasId);
                if(elTotal) elTotal.innerText = `${totalKasus} ${sheetName.includes('Prestasi') ? 'Prestasi' : 'Kasus'}`;
                if(elKelas) elKelas.innerText = `${kelasSet.size} Kelas`;

                // Urutkan siswa dari yang paling sering (terbanyak)
                const sortedStudents = Object.values(studentMap).sort((a,b) => b.count - a.count);

                // Render ke List HTML (Hanya Nama, Kelas, dan Jumlah)
                const listEl = document.getElementById(containerId);
                if(listEl) {
                    listEl.innerHTML = '';
                    if(sortedStudents.length === 0) {
                        listEl.innerHTML = `<div class="flex flex-col items-center justify-center h-full opacity-60 mt-4"><i class="fa-solid ${defaultIcon} text-4xl mb-3 ${iconColorClass} opacity-50"></i><p class="text-xs text-center text-slate-400">Belum ada data tercatat.</p></div>`;
                    } else {
                        sortedStudents.forEach(s => {
                            listEl.innerHTML += `
                                <div class="flex items-center justify-between p-3 rounded-xl bg-white/60 dark:bg-slate-800/60 border border-gray-100 dark:border-slate-700 hover:shadow-md hover:-translate-y-1 transition-all group cursor-pointer" onclick="document.getElementById('global-student-search').value='${s.name}'; searchStudentHistory();">
                                    <div class="flex-1 min-w-0 pr-3">
                                        <h4 class="font-bold text-slate-800 dark:text-white text-sm truncate group-hover:${iconColorClass} transition-colors">
                                            ${s.name} 
                                            <span class="text-[10px] font-normal text-slate-500 dark:text-slate-400 ml-1 bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 rounded">Kls ${s.kelas}</span>
                                        </h4>
                                    </div>
                                    <div class="shrink-0 px-2 py-1 rounded-lg text-[10px] font-bold bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 shadow-sm">
                                        ${s.count}x
                                    </div>
                                </div>
                            `;
                        });
                    }
                }
            };

            // Panggil fungsi untuk mengisi kedua panel
            processPanelData('19_Catatan_Pelanggaran', 'list-pelanggaran', 'badge-pelanggaran-total', 'badge-pelanggaran-kelas', 'text-red-500', 'fa-triangle-exclamation', 'Bentuk_Pelanggaran');
            processPanelData('20_Catatan_Prestasi', 'list-prestasi', 'badge-prestasi-total', 'badge-prestasi-kelas', 'text-emerald-500', 'fa-medal', 'Nama_Prestasi');
			
			// --- FITUR BARU: HITUNG REKAPITULASI PER KELAS ---
            const renderRekapKelas = () => {
                const bodyTable = document.getElementById('body-rekap-kelas');
                if(!bodyTable) return;

                let rekapData = {};

                // 1. Ambil semua daftar kelas dari database siswa
                if (metaData && metaData.siswa) {
                    metaData.siswa.forEach(s => {
                        let c = s.kelas ? String(s.kelas).replace(/\s+/g, '').toUpperCase() : '';
                        if (c && c !== '-' && c !== 'NULL') {
                            if(!rekapData[c]) rekapData[c] = { pelanggaran: 0, prestasi: 0 };
                        }
                    });
                }

                // 2. Hitung Pelanggaran (Sheet 19)
                const idxPelanggaran = sheets.indexOf('19_Catatan_Pelanggaran');
                if(idxPelanggaran !== -1 && results[idxPelanggaran]) {
                    results[idxPelanggaran].forEach(item => {
                        let c = item['Kelas'] ? String(item['Kelas']).replace(/\s+/g, '').toUpperCase() : '';
                        if(rekapData[c]) rekapData[c].pelanggaran++;
                    });
                }

                // 3. Hitung Prestasi (Sheet 20)
                const idxPrestasi = sheets.indexOf('20_Catatan_Prestasi');
                if(idxPrestasi !== -1 && results[idxPrestasi]) {
                    results[idxPrestasi].forEach(item => {
                        let c = item['Kelas'] ? String(item['Kelas']).replace(/\s+/g, '').toUpperCase() : '';
                        if(rekapData[c]) rekapData[c].prestasi++;
                    });
                }

                // 4. Render ke HTML
                bodyTable.innerHTML = '';
                const sortedKelas = Object.keys(rekapData).sort();

                sortedKelas.forEach(kls => {
                    const d = rekapData[kls];
                    const total = d.pelanggaran + d.prestasi;
                    
                    bodyTable.innerHTML += `
                        <tr class="border-b dark:border-white/5 border-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                            <td class="py-4 px-4 font-bold text-slate-700 dark:text-slate-200">Kelas ${tampilkanNamaKelas(kls)}</td>
                            <td class="py-4 px-4 text-center">
                                <span class="px-3 py-1 rounded-full text-xs font-bold ${d.pelanggaran > 0 ? 'bg-red-100 text-red-600 dark:bg-red-900/30' : 'bg-slate-100 text-slate-400 dark:bg-slate-800'}">
                                    ${d.pelanggaran} Kasus
                                </span>
                            </td>
                            <td class="py-4 px-4 text-center">
                                <span class="px-3 py-1 rounded-full text-xs font-bold ${d.prestasi > 0 ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30' : 'bg-slate-100 text-slate-400 dark:bg-slate-800'}">
                                    ${d.prestasi} Prestasi
                                </span>
                            </td>
                            <td class="py-4 px-4 text-center">
                                <div class="w-full bg-slate-200 dark:bg-slate-700 rounded-full h-1.5 max-w-[100px] mx-auto overflow-hidden">
                                    <div class="bg-indigo-500 h-1.5" style="width: ${total > 0 ? '100%' : '0%'}"></div>
                                </div>
                                <p class="text-[9px] text-slate-400 mt-1 uppercase font-bold">${total} Aktivitas</p>
                            </td>
                        </tr>
                    `;
                });
            };
            
            // Jalankan fungsi rekap
            renderRekapKelas();
			
			// --- FITUR BARU: RENDER KLASEMEN PELANGGARAN & PRESTASI (REKAP DATA) ---
			const renderKlasemenPelanggaranPrestasi = () => {
				const listPelanggaran = document.getElementById('klasemen-pelanggaran-list');
				const listPrestasi = document.getElementById('klasemen-prestasi-list');
				if (!listPelanggaran || !listPrestasi) return;

				// 1. OLAH DATA PELANGGARAN (Total Jenis & Total Bentuk)
				const idxPelanggaran = sheets.indexOf('19_Catatan_Pelanggaran');
				let countJenis = {};
				let countBentuk = {};

				if (idxPelanggaran !== -1 && results[idxPelanggaran]) {
					results[idxPelanggaran].forEach(item => {
						let j = item['Jenis_Pelanggaran'] || 'Lainnya';
						let b = item['Bentuk_Pelanggaran'] || 'Lainnya';
						countJenis[j] = (countJenis[j] || 0) + 1;
						countBentuk[b] = (countBentuk[b] || 0) + 1;
					});
				}

				// Render Pelanggaran (Sudah diurutkan dari terbanyak)
                listPelanggaran.innerHTML = `
                    <div class="mb-4">
                        <h5 class="text-xs font-bold text-red-500 uppercase mb-2 border-b pb-1">Berdasarkan Jenis Pelanggaran</h5>
                        <div class="space-y-1">
                            ${Object.entries(countJenis).sort((a,b) => b[1]-a[1]).map(([k, v]) => `
                                <div class="flex justify-between text-xs p-1.5 bg-slate-50 dark:bg-slate-700 rounded">
                                    <span>${k}</span> <span class="font-bold">${v}</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                    <div>
                        <h5 class="text-xs font-bold text-orange-500 uppercase mb-2 border-b pb-1">Berdasarkan Bentuk Pelanggaran</h5>
                        <div class="space-y-1">
                            ${Object.entries(countBentuk).sort((a,b) => b[1]-a[1]).map(([k, v]) => `
                                <div class="flex justify-between text-xs p-1.5 bg-slate-50 dark:bg-slate-700 rounded">
                                    <span>${k}</span> <span class="font-bold">${v}</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                `;

				// 2. OLAH DATA PRESTASI (Total per Tingkat saja)
				const idxPrestasi = sheets.indexOf('20_Catatan_Prestasi');
				let countTingkat = {};

				if (idxPrestasi !== -1 && results[idxPrestasi]) {
					results[idxPrestasi].forEach(item => {
						let t = item['Tingkat'] || 'Lainnya';
						countTingkat[t] = (countTingkat[t] || 0) + 1;
					});
				}

				listPrestasi.innerHTML = `
                    <div class="space-y-2">
                        ${Object.entries(countTingkat).sort((a,b) => b[1]-a[1]).map(([k, v]) => `
                            <div class="flex justify-between items-center p-3 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-100 dark:border-emerald-800 rounded-xl">
                                <span class="text-xs font-bold text-emerald-700 dark:text-emerald-300">Tingkat ${k}</span>
                                <span class="text-xs font-black bg-emerald-200 dark:bg-emerald-800 px-2 py-0.5 rounded">${v} Prestasi</span>
                            </div>
                        `).join('')}
                    </div>
                `;
			};
            // Eksekusi fungsinya
            renderKlasemenPelanggaranPrestasi();
			
			// Trigger auto-load data hari ini
            resetFilterPP();
			
        } // Penutup dari fungsi loadDashboardStats()

        // --- TIMELINE SEARCH ---
        // Variabel global untuk menyimpan riwayat lengkap siswa aktif
		let _currentStudentHistory = [];
		let _currentStudentName = '';

		async function searchStudentHistory(nisn) {
			const keyword = document.getElementById('global-student-search').value.toLowerCase();
			if(!keyword) return;
			if(!cachedAllServices) { Swal.fire("Tunggu", "Data sedang dimuat...", "info"); return; }

			let siswa = typeof nisn === 'string' ? metaData.siswa.find(s => String(s.nisn) === nisn)
				: Siswa.dariLabel(document.getElementById('global-student-search').value);
			if(!siswa) {
				let calon = metaData.siswa.filter(s => s.nama.toLowerCase() === keyword);
				if(!calon.length) calon = metaData.siswa.filter(s => s.nama.toLowerCase().includes(keyword));
				if(calon.length === 1) siswa = calon[0];
				else if(calon.length > 1) {
					const pilihan = await Swal.fire({ title: 'Siswa yang mana?', input: 'select', showCancelButton: true,
						inputOptions: Object.fromEntries(calon.map((s, i) => [i, Siswa.label(s)])) });
					if(!pilihan.isConfirmed) return;
					siswa = calon[pilihan.value];
				}
			}

			let history = [];
			const sheetLabels = {
				'7_Layanan_Individu': { label: 'Konseling Individu', icon: 'fa-user', color: 'blue' },
				'8_Layanan_Kelompok': { label: 'Konseling Kelompok', icon: 'fa-users', color: 'green' },
				'9_Bimbingan_Kelompok': { label: 'Bim. Kelompok', icon: 'fa-chalkboard-user', color: 'purple' },
				'10_Konsultasi': { label: 'Konsultasi', icon: 'fa-handshake', color: 'orange' },
				'11_Layanan_Klasikal': { label: 'Klasikal', icon: 'fa-person-chalkboard', color: 'red' },
				'12_Konferensi_Kasus': { label: 'Konferensi', icon: 'fa-users-gear', color: 'cyan' },
				'13_Alih_Tangan_Kasus': { label: 'Alih Tangan', icon: 'fa-share-from-square', color: 'teal' },
				'14_Mediasi': { label: 'Mediasi', icon: 'fa-handshake-angle', color: 'pink' },
				'15_Advokasi': { label: 'Advokasi', icon: 'fa-gavel', color: 'indigo' },
				'16_Dukungan_Sistem': { label: 'Dukungan', icon: 'fa-network-wired', color: 'slate' },
				'17_Catatan_Anekdot': { label: 'Catatan Anekdot', icon: 'fa-clipboard-list', color: 'yellow' },
				'18_Kunjungan_Rumah': { label: 'Kunjungan Rumah', icon: 'fa-house-chimney-user', color: 'rose' },
				'19_Catatan_Pelanggaran': { label: 'Pelanggaran', icon: 'fa-triangle-exclamation', color: 'red' },
				'20_Catatan_Prestasi': { label: 'Prestasi', icon: 'fa-medal', color: 'emerald' },
				'21_Layanan_Kolaborasi': { label: 'Kolaborasi', icon: 'fa-hands-holding-circle', color: 'fuchsia' },
				'22_Layanan_Lintas_Kelas': { label: 'Lintas Kelas', icon: 'fa-users-viewfinder', color: 'sky' }
			};

			for(const [sheet, data] of Object.entries(cachedAllServices)) {
				data.forEach(item => {
					// Bukan nama siswa (mis. kelas): pencarian teks biasa
					const cocok = siswa ? Siswa.ada(item, siswa)
						: [item.Sasaran_Layanan, item.Sasaran_Kelas].join(' ').toLowerCase().includes(keyword);
					if(cocok) {
						const dasar = sheetLabels[sheet] || { label: 'Lainnya', color: 'gray' };
						const conf = { ...dasar, label: Siswa.jenis(item, cocok, dasar.label) };
						history.push({ ...item, _type: conf, _date: getItemDate(item) || '0000-00-00' });
					}
				});
			}

			if(history.length === 0) { Swal.fire("Info", "Tidak ada riwayat.", "info"); return; }
			history.sort((a, b) => new Date(b._date) - new Date(a._date));

			// Simpan ke variabel global agar bisa difilter ulang
			_currentStudentHistory = history;
			const namaTampil = siswa ? siswa.nama : keyword;
			_currentStudentName = namaTampil;

			// Isi dropdown tahun ajaran
			const selProfile = document.getElementById('filter-tahun-profile');
			if (selProfile && metaData.tahunAjar) {
				selProfile.innerHTML = '<option value="Semua">Semua T.A.</option>' +
					metaData.tahunAjar.map(t => `<option value="${t}" ${t === (metaData.sekolah?.tahun_ajar || '') ? 'selected' : ''}>${t}</option>`).join('');
				selProfile.classList.remove('hidden');
				selProfile.classList.add('flex');
				// Pasang event onchange agar filter benar-benar bekerja
				selProfile.onchange = () => filterAndRenderTimeline();
			}

			document.getElementById('profile-name').innerText = toProperCase(namaTampil);
			showSection('page-student-profile');

			// Tampilkan tombol cetak
			const printBtn = document.getElementById('btn-print-profile');
			printBtn.classList.remove('hidden');
			printBtn.classList.add('flex');
			printBtn.onclick = () => {
				const tahunProfile = document.getElementById('filter-tahun-profile')?.value || 'Semua';
				const filteredHistory = tahunProfile === 'Semua'
					? _currentStudentHistory
					: _currentStudentHistory.filter(h => h['Tahun_Ajar'] === tahunProfile);
				if (filteredHistory.length === 0) {
					Swal.fire("Kosong", "Tidak ada data untuk tahun ajaran yang dipilih.", "warning");
					return;
				}
				printStudentProfile(filteredHistory, toProperCase(namaTampil), tahunProfile, siswa);
			};

			// Render timeline pertama kali (tanpa filter tahun)
			filterAndRenderTimeline();
		}

		function filterAndRenderTimeline() {
			const tahunProfile = document.getElementById('filter-tahun-profile')?.value || 'Semua';

			// Terapkan filter tahun ajaran ke data
			const filtered = tahunProfile === 'Semua'
				? _currentStudentHistory
				: _currentStudentHistory.filter(h => h['Tahun_Ajar'] === tahunProfile);

			// Update counter
			document.getElementById('profile-class').innerText =
				`Total: ${filtered.length} Riwayat Layanan${tahunProfile !== 'Semua' ? ' (T.A. ' + tahunProfile + ')' : ''}`
                + (Siswa.ringkas(filtered) ? ' · ' + Siswa.ringkas(filtered) : '');

			const container = document.getElementById('timeline-container');
			container.innerHTML = '';

			if(filtered.length === 0) {
				container.innerHTML = `
					<div class="flex flex-col items-center justify-center py-16 opacity-60">
						<i class="fa-solid fa-folder-open text-5xl text-slate-300 dark:text-slate-600 mb-4"></i>
						<p class="text-slate-500 dark:text-slate-400 font-semibold">Tidak ada riwayat untuk tahun ajaran ini.</p>
					</div>`;
				return;
			}

			filtered.forEach(h => {
				const dateFmt = new Date(h._date).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

				let detail = h['Uraian_Topik'] || h['Topik_Layanan'] || h['Identifikasi_Masalah'] || h['Deskripsi_Kasus'] ||
							 h['Pokok_Masalah'] || h['Nama_Kegiatan'] || h['Deskripsi_Peristiwa'] ||
							 h['Tujuan_Kunjungan'] || h['Jenis_Pelanggaran'] || h['Nama_Prestasi'] || h['Topik_Bahasan'] || 'Detail Layanan';

				let textIsi = h['Hasil_Konsultasi'] || h['Identifikasi_Masalah'] || h['Deskripsi_Kasus'] || h['Pokok_Masalah'] ||
							  h['Deskripsi_Peristiwa'] || h['Tujuan_Kunjungan'] || h['Bentuk_Pelanggaran'] ||
							  h['Tingkat'] || h['Topik_Bahasan'] || '-';

				if (detail === textIsi) {
					textIsi = h['Tafsiran_Analisis'] || h['Hasil_Wawancara'] || h['Tindak_Lanjut'] || h['Pihak_Lain'] || h['Pihak_Keluarga'] || '-';
				}

				let hasil = h['Hasil'] || h['Hasil_Keputusan'] || h['Hasil_Kesepakatan'] || h['Hasil_Advokasi'] || h['Kesepakatan'] || h['Tindak_Lanjut'] || h['Link_Sertifikat'] || '-';
				let status = h['Status_Konseling'] || h['Status_Proses'] || h['Status_Mediasi'] || h['Status_Advokasi'] || h['Status_Rujukan'] || h['Status_Kasus'] || h['Status_Kunjungan'] || h['Status_Pembinaan'] || h['Hasil_Kolaborasi'] || h['Status_Kolaborasi'] || 'Selesai';

				if (h._type && h._type.label === 'Kolaborasi') {
					detail = "Topik: " + (h['Topik_Bahasan'] || '-');
					textIsi = "Tindak Lanjut: " + (h['Tindak_Lanjut'] || '-');
					hasil = h['Hasil_Kolaborasi'] || '-';
					status = h['Status_Kolaborasi'] || 'Selesai';
				}

				container.innerHTML += `
					<div class="relative pl-8 pb-8 group">
						<div class="absolute left-[-5px] top-1 w-4 h-4 rounded-full bg-${h._type.color}-500 border-2 border-white dark:border-slate-800 shadow z-10"></div>
						<div class="glass p-4 rounded-xl shadow-sm hover:shadow-md transition-all hover:-translate-y-1">
							<div class="flex justify-between items-start">
								<div class="flex-1 pr-4">
									<span class="text-xs font-bold uppercase tracking-wide mb-1 ${h.Status_Konsulti ? 'inline-block px-2 py-1 rounded-lg ' + Siswa.warna(h) : 'block text-' + h._type.color + '-500'}">${h.Status_Konsulti ? (h.Status_Konsulti === 'Orangtua' ? '👪 ' : '👤 ') : ''}${escapeHtml(h._type.label)}</span>
									<h4 class="font-bold dark:text-white text-slate-800 text-lg leading-snug">${detail}</h4>
								</div>
								<span class="text-xs dark:text-slate-400 text-slate-500 bg-slate-100 dark:bg-slate-700 px-2 py-1 rounded shrink-0">${dateFmt}</span>
							</div>
							<p class="text-sm dark:text-slate-300 text-slate-600 mt-3 leading-relaxed">${textIsi}</p>
							<p class="text-sm dark:text-slate-300 text-slate-600 mt-2 leading-relaxed"><span class="font-semibold opacity-70">Hasil:</span> ${hasil}</p>
							<div class="mt-3 text-xs font-semibold inline-block bg-slate-50 dark:bg-slate-800/50 px-3 py-1.5 rounded-lg border border-slate-100 dark:border-slate-700">
								Status: <span class="${String(status).toLowerCase().includes('selesai') || String(status).toLowerCase().includes('berhasil') ? 'text-green-500' : 'text-yellow-500'}">${status}</span>
							</div>
						</div>
					</div>`;
			});
		}

        // --- SERVICE LIST ---
        async function openService(sheetName, title) {
            currentSheet = sheetName;
            currentTitle = title;
            document.getElementById('service-title').innerText = title;
            document.getElementById('service-search').value = ''; 
			document.getElementById('filter-start').value = '';
			document.getElementById('filter-end').value = '';

			// Isi & reset dropdown tahun ajaran ke tahun aktif
			const selService = document.getElementById('filter-tahun-ajar-service');
			if (selService && metaData.tahunAjar) {
				selService.innerHTML = '<option value="Semua">Semua T.A.</option>' +
					metaData.tahunAjar.map(t => `<option value="${t}" ${t === (metaData.sekolah?.tahun_ajar || '') ? 'selected' : ''}>${t}</option>`).join('');
			}
            currentPage = 1;
            rowsPerPage = 10;
            document.getElementById('rows-per-page').value = "10";
            
            showSection('page-service');
            renderSkeleton(); // SHOW SKELETON

            const res = await apiCall({ action: 'getData', sheetName: sheetName, username: currentUser.username });
            if(res && res.status === 'success') {
                activeDataList = res.data;
                renderDataList();
            } else {
                Swal.fire("Gagal", "Tidak dapat mengambil data.", "error");
            }
        }

        function renderDataList() {
            // Filter
            const search = document.getElementById('service-search').value.toLowerCase();
			const startStr = document.getElementById('filter-start').value;
			const endStr = document.getElementById('filter-end').value;
			const startDate = startStr ? new Date(startStr) : null;
			const endDate = endStr ? new Date(endStr) : null;
			const filterTahunService = document.getElementById('filter-tahun-ajar-service')?.value || 'Semua';

			filteredData = activeDataList.filter(item => {
				// Filter Tahun Ajaran
				if (filterTahunService !== 'Semua' && item['Tahun_Ajar'] !== filterTahunService) return false;

				let textMatch = true;
				if (search) { const text = Object.values(item).join(' ').toLowerCase(); textMatch = text.includes(search); }
				let dateMatch = true;
				if (startDate || endDate) {
					const dStr = getItemDate(item);
					if (dStr) {
						const itemDate = new Date(dStr);
						if (startDate && itemDate < startDate) dateMatch = false;
						if (endDate && itemDate > endDate) dateMatch = false;
					}
				}
				return textMatch && dateMatch;
			});

            // URUTAN BARU KE LAMA (Terbaru di atas)
            filteredData.sort((a, b) => new Date(getItemDate(b)) - new Date(getItemDate(a)));

            const container = document.getElementById('data-container');
            container.innerHTML = '';

            // Empty State Estetik
            if (filteredData.length === 0) {
                container.innerHTML = `
                    <div class="flex flex-col items-center justify-center py-20 opacity-70">
                        <div class="w-32 h-32 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center mb-6 shadow-inner">
                            <i class="fa-solid fa-folder-open text-5xl text-slate-300 dark:text-slate-600"></i>
                        </div>
                        <p class="dark:text-white text-slate-600 font-bold text-lg">Belum Ada Data</p>
                        <p class="text-slate-400 text-sm mt-1">Silakan input data baru atau ubah filter pencarian.</p>
                        <button onclick="showForm()" class="mt-6 px-6 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-full text-sm font-bold shadow-lg shadow-blue-500/30 transition hover:-translate-y-1">
                            <i class="fa-solid fa-plus mr-2"></i> Input Data Baru
                        </button>
                    </div>`;
                updatePaginationUI(0, 0, 0);
                return;
            }

            // Pagination Logic
            const totalItems = filteredData.length;
            let startIdx = 0, endIdx = totalItems;
            if (rowsPerPage !== 'all') {
                const limit = parseInt(rowsPerPage);
                const maxPage = Math.ceil(totalItems / limit);
                if (currentPage > maxPage) currentPage = maxPage;
                if (currentPage < 1) currentPage = 1;
                startIdx = (currentPage - 1) * limit;
                endIdx = Math.min(startIdx + limit, totalItems);
            }
            const pageData = filteredData.slice(startIdx, endIdx);

            // --- LOOPING DATA UTAMA ---
            pageData.forEach(item => {
                let date = getItemDate(item) || '-';
                let main = 'Data Layanan';
                let sub = '-';

                // --- HELPER 1: FORMAT NAMA & KELAS ---
                const formatNamaKelas = (nama, kls) => {
                    if (!nama) return 'Tanpa Nama';
                    return kls ? `${nama} (${kls})` : nama;
                };

                // --- HELPER 2: EARLY WARNING SYSTEM ---
                const getRiskBadge = (studentName) => {
                    if (!studentName || !cachedAllServices) return ''; 
                    if (currentSheet === '16_Dukungan_Sistem' || currentSheet === '10_Konsultasi' || currentSheet === '26_Kegiatan_NonBK') return '';
                    let totalKasus = 0;
                    Object.entries(cachedAllServices).forEach(([sheetName, sheetData]) => {
                        if (sheetName === '17_Catatan_Anekdot' || sheetName === '20_Catatan_Prestasi' || sheetName === '16_Dukungan_Sistem' || sheetName === '10_Konsultasi' || sheetName === '26_Kegiatan_NonBK') return;
                        sheetData.forEach(row => {
                            const rowName = (row['Nama_Siswa'] || row['Nama_Siswa_1'] || row['Nama_Siswa_2'] || '').toLowerCase();
                            if (rowName.includes(studentName.toLowerCase())) totalKasus++;
                        });
                    });
                    if (totalKasus >= 5) {
                        return `<span class="ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-600 border border-red-200" title="Siswa ini memiliki ${totalKasus} riwayat kasus!"><i class="fa-solid fa-fire animate-pulse"></i> ${totalKasus}x Kasus</span>`;
                    } else if (totalKasus >= 2) {
                        return `<span class="ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-yellow-100 text-yellow-700 border border-yellow-200" title="Perhatian! Siswa ini sudah ${totalKasus} kali terlibat."><i class="fa-solid fa-triangle-exclamation"></i> ${totalKasus}x</span>`;
                    }
                    return '';
                };

                // --- 1. SETUP VARIABEL DESAIN BARU ---
                let topBadge = '';
                let mainTitle = '';
                let uraianText = '';
                let paramsGrid = [];
                let actionBadges = [];
                let namaSiswaCheck = item['Nama_Siswa'] || item['Nama_Siswa_1'] || '';

                // --- 2. DETEKSI PARAMETER UMUM ---
                let bidang = item['Bidang_Bimbingan'] || item['Bidang_Layanan'];
                let tempat = item['Tempat_Pelaksanaan'] || item['Tempat_Kejadian'];
                let metode = item['Metode_Layanan'] || item['Metode'] || item['Teknik_Layanan'] || item['Pendekatan_Teknik'];
                let waktu = item['Waktu_Pelaksanaan'] || item['Waktu_Kejadian'];

                if (bidang) paramsGrid.push(`<span class="flex items-center gap-1.5"><i class="fa-solid fa-bullseye text-blue-400"></i> ${bidang}</span>`);
                if (tempat) paramsGrid.push(`<span class="flex items-center gap-1.5"><i class="fa-solid fa-location-dot text-rose-400"></i> ${tempat}</span>`);
                if (waktu) paramsGrid.push(`<span class="flex items-center gap-1.5"><i class="fa-regular fa-clock text-orange-400"></i> ${waktu}</span>`);
                if (metode) paramsGrid.push(`<span class="flex items-center gap-1.5"><i class="fa-solid fa-chalkboard-user text-purple-400"></i> ${metode}</span>`);

                // --- 3. DETEKSI AKSI & TINDAK LANJUT (SMART BADGES) ---
                let tl = item['Tindak_Lanjut'] || item['Tindak_Lanjut_Layanan'];
                let sanksi = item['Sanksi'] || item['Sanksi_Tindakan'] || item['Bentuk_Sanksi'];
                let hasil = item['Hasil_Kesepakatan'] || item['Hasil_Mediasi'] || item['Hasil_Kunjungan'] || item['Hasil_Layanan'];

                if (tl) actionBadges.push(`<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 border border-blue-200 dark:border-blue-800/50"><i class="fa-solid fa-shoe-prints opacity-80"></i> TL: ${tl}</span>`);
                if (sanksi) actionBadges.push(`<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300 border border-red-200 dark:border-red-800/50"><i class="fa-solid fa-gavel opacity-80"></i> Sanksi: ${sanksi}</span>`);
                if (hasil) actionBadges.push(`<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50"><i class="fa-solid fa-handshake opacity-80"></i> Hasil: ${hasil}</span>`);

                // --- 4. LOGIKA PEMETAAN LAYANAN KHUSUS ---
                if (currentSheet === '7_Layanan_Individu') {
                    topBadge = item['Konseling_Ke'] ? `🔄 Konseling Ke-${item['Konseling_Ke']}` : '';
                    mainTitle = formatNamaKelas(item['Nama_Siswa'], item['Kelas']);
                    
                    // Mengambil dan merapikan 2 data masalah
                    let topik = item['Identifikasi_Masalah'] ? `<span class="block mb-1.5"><b class="text-slate-800 dark:text-slate-200">Topik:</b> ${item['Identifikasi_Masalah']}</span>` : '';
                    let detail = item['Penjelasan_Masalah'] ? `<span class="block"><b class="text-slate-800 dark:text-slate-200">Penjelasan:</b> ${item['Penjelasan_Masalah']}</span>` : '';
                    
                    // Menggabungkan keduanya ke dalam uraianText
                    uraianText = (topik + detail) || 'Uraian masalah belum diisi';

                    // --- TAMBAHAN KHUSUS PENDEKATAN & TEKNIK ---
                    // Sesuaikan nama di dalam kurung siku dengan nama kolom di Excel/Sheet Bapak
                    let pendekatan = item['Pendekatan'] || item['Pendekatan_Konseling']; 
                    let teknik = item['Teknik'] || item['Teknik_Konseling'];
                    
                    if (pendekatan) paramsGrid.push(`<span class="flex items-center gap-1.5"><i class="fa-solid fa-puzzle-piece text-indigo-400"></i> ${pendekatan}</span>`);
                    if (teknik) paramsGrid.push(`<span class="flex items-center gap-1.5"><i class="fa-solid fa-screwdriver-wrench text-fuchsia-400"></i> ${teknik}</span>`);

                } else if (currentSheet === '8_Layanan_Kelompok') {
                    let anggota = item['Anggota_Kelompok_Siswa'] || '';
                    topBadge = anggota ? `👥 ${anggota.split(',').length} Peserta` : '👥 Konseling Kelompok';
                    mainTitle = item['Identifikasi_Masalah'] || item['Topik_Layanan'] || 'Topik Konseling Kelompok';
                    
                    // Merapikan tampilan Topik dan Daftar Anggota di dalam Uraian Fokus Box
                    let topik = item['Penyebab_Masalah'] ? `<span class="block mb-1.5"><b class="text-slate-800 dark:text-slate-200">Penyebab Masalah:</b> ${item['Penyebab_Masalah']}</span>` : '';
                    let listAnggota = `<span class="block"><b class="text-slate-800 dark:text-slate-200">Daftar Anggota:</b> ${anggota || '-'}</span>`;
                    uraianText = topik + listAnggota;

                    // --- TAMBAHAN KHUSUS PENDEKATAN & TEKNIK (KONSELING KELOMPOK) ---
                    let pendekatan = item['Pendekatan'] || item['Pendekatan_Konseling']; 
                    let teknik = item['Teknik'] || item['Teknik_Konseling'];
                    
                    if (pendekatan) paramsGrid.push(`<span class="flex items-center gap-1.5"><i class="fa-solid fa-puzzle-piece text-indigo-400"></i> ${pendekatan}</span>`);
                    if (teknik) paramsGrid.push(`<span class="flex items-center gap-1.5"><i class="fa-solid fa-screwdriver-wrench text-fuchsia-400"></i> ${teknik}</span>`);

                } else if (currentSheet === '9_Bimbingan_Kelompok') {
                    let anggota = item['Anggota_Kelompok_Siswa'] || '';
                    topBadge = anggota ? `👥 ${anggota.split(',').length} Peserta` : '👥 Bimbingan Kelompok';
                    mainTitle = item['Topik_Layanan'] || 'Topik Bimbingan Kelompok';
                    
                    // Mengambil Tujuan Layanan
                    let tujuan = item['Tujuan_Layanan'] || item['Tujuan_Khusus'] || item['Tujuan'] || 'Tujuan layanan belum diisi';
                    
                    // Merapikan Tujuan Layanan dan Daftar Anggota bersusun atas-bawah
                    let spanTujuan = `<span class="block mb-1.5"><b class="text-slate-800 dark:text-slate-200">Tujuan Layanan:</b> ${tujuan}</span>`;
                    let spanAnggota = `<span class="block"><b class="text-slate-800 dark:text-slate-200">Daftar Anggota:</b> ${anggota || '-'}</span>`;
                    
                    uraianText = spanTujuan + spanAnggota;

                } else if (currentSheet === '11_Layanan_Klasikal') {
                    topBadge = item['Sasaran_Layanan'] ? `🏫 Target: Kelas ${item['Sasaran_Layanan']}` : '🏫 Klasikal';
                    mainTitle = item['Topik_Layanan'] || 'Materi Klasikal';
                    
                    // Mengambil Tujuan Layanan dari sheet Bapak
                    let tujuan = item['Tujuan_Layanan'] || item['Tujuan_Khusus'] || item['Tujuan'] || 'Tujuan layanan belum diisi';
                    
                    // Menampilkannya dengan rapi di dalam Uraian Fokus Box
                    uraianText = `<span class="block"><b class="text-slate-800 dark:text-slate-200">Tujuan Layanan:</b> ${tujuan}</span>`;

                } else if (currentSheet === '10_Konsultasi') {
                    topBadge = item['Status_Konsulti'] ? `🤝 ${item['Status_Konsulti']}` : '🤝 Konsulti';
                    mainTitle = item['Nama_Konsulti'] || 'Tanpa Nama';
                    uraianText = item['Uraian_Topik'] || item['Topik_Layanan'] || 'Uraian topik belum diisi';

                } else if (currentSheet === '12_Konferensi_Kasus') {
                    topBadge = `👥 Bersama: ${item['Pihak_Terlibat'] || 'Pihak Terkait'}`;
                    mainTitle = formatNamaKelas(item['Nama_Siswa'], item['Kelas']);
                    uraianText = item['Deskripsi_Kasus'] || item['Identifikasi_Masalah'] || 'Deskripsi kasus belum diisi';

                } else if (currentSheet === '13_Alih_Tangan_Kasus') {
                    topBadge = `🏥 Rujukan`;
                    mainTitle = formatNamaKelas(item['Nama_Siswa'], item['Kelas']);
                    uraianText = `Alasan Rujukan: ${item['Alasan_Rujukan'] || item['Deskripsi_Kasus'] || 'Belum ada alasan'}`;
                    if (item['Pihak_Penerima']) paramsGrid.push(`<span class="flex items-center gap-1.5"><i class="fa-solid fa-hospital-user text-teal-400"></i> Ke: ${item['Pihak_Penerima']}</span>`);

                } else if (currentSheet === '14_Mediasi') {
                    topBadge = `⚖️ Mediasi`;
                    const pihak1 = (item['Nama_Siswa_1'] || 'Pihak 1').split(',').map(n => n.trim().split(' (')[0]).join(', ');
                    const pihak2 = (item['Nama_Siswa_2'] || 'Pihak 2').split(',').map(n => n.trim().split(' (')[0]).join(', ');
                    mainTitle = `${pihak1} ⚖️ ${pihak2}`;
                    uraianText = item['Pokok_Masalah'] || 'Pokok masalah belum diisi';

                } else if (currentSheet === '15_Advokasi') {
                    topBadge = `🛡️ Advokasi`;
                    mainTitle = formatNamaKelas(item['Nama_Siswa'], item['Kelas']);
                    uraianText = item['Deskripsi_Kasus'] || 'Deskripsi belum diisi';
                    if (item['Pihak_Terkait']) paramsGrid.push(`<span class="flex items-center gap-1.5"><i class="fa-solid fa-users text-indigo-400"></i> Terkait: ${item['Pihak_Terkait']}</span>`);

                } else if (currentSheet === '16_Dukungan_Sistem') {
                    topBadge = `⚙️ Sistem`;
                    mainTitle = item['Nama_Kegiatan'] || 'Kegiatan BK';
                    
                    // Mengambil Deskripsi dan Peran
                    let deskripsi = item['Deskripsi_Kegiatan'] || item['Deskripsi'] || 'Deskripsi kegiatan belum diisi';
                    let peran = item['Peran_GuruBK'] || '-';

                    // Menyusun agar rapi atas-bawah
                    let spanDeskripsi = `<span class="block mb-1.5"><b class="text-slate-800 dark:text-slate-200">Deskripsi Kegiatan:</b> ${deskripsi}</span>`;
                    let spanPeran = `<span class="block"><b class="text-slate-800 dark:text-slate-200">Peran Guru BK:</b> ${peran}</span>`;
                    
                    uraianText = spanDeskripsi + spanPeran;

                } else if (currentSheet === '26_Kegiatan_NonBK') {
                    topBadge = item['Jenis_Kegiatan'] ? `💼 ${item['Jenis_Kegiatan']}` : '💼 Tugas Tambahan Guru BK';
                    mainTitle = item['Nama_Kegiatan'] || 'Tugas Tambahan Guru BK';

                    // Mengambil Deskripsi dan Peran/Tugas
                    let deskripsiNonBK = item['Deskripsi_Kegiatan'] || 'Deskripsi kegiatan belum diisi';
                    let peranNonBK = item['Peran_Tugas'] || '-';

                    let spanDeskripsiNonBK = `<span class="block mb-1.5"><b class="text-slate-800 dark:text-slate-200">Deskripsi Kegiatan:</b> ${deskripsiNonBK}</span>`;
                    let spanPeranNonBK = `<span class="block"><b class="text-slate-800 dark:text-slate-200">Peran/Tugas:</b> ${peranNonBK}</span>`;

                    uraianText = spanDeskripsiNonBK + spanPeranNonBK;
                    if (item['Link_Bukti']) actionBadges.push(`<a href="${item['Link_Bukti']}" target="_blank" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold bg-slate-50 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700"><i class="fa-solid fa-link opacity-80"></i> Bukti Fisik</a>`);

                } else if (currentSheet === '17_Catatan_Anekdot') {
                    topBadge = `📝 Catatan Anekdot`;
                    mainTitle = formatNamaKelas(item['Nama_Siswa'], item['Kelas']);
                    uraianText = item['Deskripsi_Peristiwa'] || 'Peristiwa belum diisi';

                } else if (currentSheet === '18_Kunjungan_Rumah') {
                    topBadge = `🏠 Home Visit`;
                    mainTitle = formatNamaKelas(item['Nama_Siswa'], item['Kelas']);
                    uraianText = `Tujuan Kunjungan: ${item['Tujuan_Kunjungan'] || 'Belum diisi'}`;
                    if (item['Pihak_Keluarga']) paramsGrid.push(`<span class="flex items-center gap-1.5"><i class="fa-solid fa-people-roof text-amber-500"></i> Bertemu: ${item['Pihak_Keluarga']}</span>`);

                } else if (currentSheet === '19_Catatan_Pelanggaran') {
                    topBadge = item['Jenis_Pelanggaran'] ? `⚠️ ${item['Jenis_Pelanggaran']}` : `⚠️ Pelanggaran`;
                    mainTitle = formatNamaKelas(item['Nama_Siswa'], item['Kelas']);
                    uraianText = `<span class="block mb-1.5"><b class="text-slate-800 dark:text-slate-200">Bentuk:</b> ${item['Bentuk_Pelanggaran'] || '-'}</span><span class="block"><b class="text-slate-800 dark:text-slate-200">Penjelasan:</b> ${item['Penjelasan_Pelanggaran'] || '-'}</span>`;

                } else if (currentSheet === '20_Catatan_Prestasi') {
                    topBadge = item['Tingkat'] ? `🏆 Tingkat ${item['Tingkat']}` : `🏆 Prestasi`;
                    mainTitle = formatNamaKelas(item['Nama_Siswa'], item['Kelas']);
                    
                    // Mengambil data Prestasi dan Penyelenggara
                    let prestasi = item['Nama_Prestasi'] || item['Topik_Bahasan'] || 'Uraian prestasi belum diisi';
                    let penyelenggara = item['Penyelenggara'] || item['Penyelenggara_Acara'] || '-';
                    
                    // Menyusun teks di dalam Uraian Fokus Box
                    let spanPrestasi = `<span class="block mb-1.5"><b class="text-slate-800 dark:text-slate-200">Nama Prestasi:</b> ${prestasi}</span>`;
                    let spanPenyelenggara = `<span class="block"><b class="text-slate-800 dark:text-slate-200">Penyelenggara:</b> ${penyelenggara}</span>`;
                    
                    uraianText = spanPrestasi + spanPenyelenggara;

                    // --- TAMBAHAN KHUSUS LINK SERTIFIKAT (KLIKABLE) ---
                    let urlSertifikat = item['Link_Sertifikat'] || item['Sertifikat'] || item['Bukti_Prestasi'];
                    if (urlSertifikat) {
                        // Memastikan link memiliki format url yang valid untuk tombol
                        let validUrl = urlSertifikat.startsWith('http') ? urlSertifikat : `https://${urlSertifikat}`;
                        actionBadges.push(`
                            <a href="${validUrl}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-900/30 dark:text-amber-300 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-800/50 shadow-sm transition-colors duration-200">
                                <i class="fa-solid fa-award text-amber-500 animate-bounce"></i> Sertifikat Digital <i class="fa-solid fa-arrow-up-right-from-square text-[8px] opacity-70"></i>
                            </a>
                        `);
                    }

                } else if (currentSheet === '21_Layanan_Kolaborasi') {
                    topBadge = `🤝 Kolaborasi`;
                    mainTitle = formatNamaKelas(item['Nama_Siswa'], item['Kelas']);
                    uraianText = `Topik Bahasan: ${item['Topik_Bahasan'] || 'Belum diisi'}`;
                    if (item['Pihak_Mitra']) paramsGrid.push(`<span class="flex items-center gap-1.5"><i class="fa-solid fa-building text-sky-400"></i> Mitra: ${item['Pihak_Mitra']}</span>`);

                } else if (currentSheet === '22_Layanan_Lintas_Kelas') {
                    topBadge = item['Sasaran_Kelas'] ? `🏫 Sasaran: ${item['Sasaran_Kelas']}` : `🏫 Lintas Kelas`;
                    mainTitle = item['Topik_Tema_Kegiatan'] || 'Kegiatan Lintas Kelas';
                    uraianText = `Narasumber: ${item['Pemateri_Narasumber'] || '-'}`;

                } else {
                    mainTitle = item['Nama_Siswa'] || item['Nama_Siswa_1'] || item['Nama_Kegiatan'] || 'Data Layanan';
                    uraianText = item['Deskripsi_Kasus'] || item['Pokok_Masalah'] || item['Kelas'] || 'Tidak ada uraian';
                }

                // --- 5. LOGIKA STATUS SMART COLOR ---
                let rawStatus = item['Status_Konseling'] || item['Status_Proses'] || item['Status_Mediasi'] || item['Status_Advokasi'] || item['Status_Rujukan'] || item['Status_Pembinaan'] || item['Status_Kasus'] || item['Status_Kunjungan'] || item['Status_Pelaksanaan'] || item['Hasil_Kolaborasi'] || item['Status_Kolaborasi'] || '';
                let statusBadgeHTML = '';
                if (rawStatus) {
                    let sLower = rawStatus.toLowerCase();
                    let badgeColor = 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-700 dark:text-slate-300 dark:border-slate-600'; 
                    if(sLower.includes('selesai') || sLower.includes('berhasil') || sLower.includes('diterima') || sLower.includes('damai') || sLower.includes('terlaksana')) {
                        badgeColor = 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-400 dark:border-emerald-800';
                    } else if(sLower.includes('proses') || sLower.includes('aktif') || sLower.includes('berlanjut') || sLower.includes('dikirim') || sLower.includes('berjalan') || sLower.includes('tertunda') || sLower.includes('pemantauan')) {
                        badgeColor = 'bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-900/40 dark:text-orange-400 dark:border-orange-800';
                    } else if(sLower.includes('gagal') || sLower.includes('skorsing') || sLower.includes('rujuk') || sLower.includes('keluar') || sLower.includes('panggil')) {
                        badgeColor = 'bg-red-100 text-red-700 border-red-200 dark:bg-red-900/40 dark:text-red-400 dark:border-red-800';
                    }
                    statusBadgeHTML = `<div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-bold border shadow-sm ${badgeColor}"><i class="fa-solid fa-tag opacity-70"></i> ${rawStatus}</div>`;
                }

                // --- 6. RENDER KARTU HTML FINAL ---
                const warningBadge = getRiskBadge(namaSiswaCheck);
                const tanggalLengkap = date !== '-' ? formatTanggalIndo(date) : '-';
                const limit = rowsPerPage === 'all' ? filteredData.length : parseInt(rowsPerPage);
                const nomorUrut = rowsPerPage === 'all' ? (filteredData.indexOf(item) + 1) : (startIdx + pageData.indexOf(item) + 1);

                const card = document.createElement('div');
                card.className = "relative pl-8 pb-4 group animate-slide-in";
                card.innerHTML = `
                    <div class="absolute left-0 top-2 w-6 h-6 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center text-[10px] font-black shadow-md z-10 group-hover:scale-125 transition-transform duration-300 ring-4 ring-white dark:ring-slate-950">
                        ${nomorUrut}
                    </div>
                    
                    <div class="absolute left-[11px] top-8 bottom-0 w-[2px] bg-slate-200 dark:bg-slate-700/60 group-last:hidden"></div>

                    <div class="bg-white/95 dark:bg-slate-800/80 backdrop-blur rounded-2xl p-5 shadow-lg border-l-4 border-blue-500 hover:shadow-xl hover:-translate-y-1 transition-all duration-300 flex flex-col md:flex-row justify-between gap-4">
                        <div class="flex-1 min-w-0 flex flex-col">
                            
                            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
                                <div class="flex items-center gap-2">
                                    <span class="bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-200 text-[10px] font-black px-2.5 py-0.5 rounded-lg uppercase tracking-wider border border-blue-200 dark:border-blue-800">${currentTitle.split(' ')[0]}</span>
                                    <span class="text-xs text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1">
                                        <i class="fa-regular fa-calendar-check text-blue-500"></i> ${tanggalLengkap}
                                    </span>
                                </div>
                                ${topBadge ? `<span class="text-[10px] font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-700 px-2.5 py-0.5 rounded-full border border-slate-200 dark:border-slate-600 shadow-sm">${topBadge}</span>` : ''}
                            </div>
                            
                            <h4 class="font-black dark:text-white text-slate-800 text-lg group-hover:text-blue-500 transition break-words leading-tight flex items-center flex-wrap gap-2 mb-3">
                                ${mainTitle} ${warningBadge}
                            </h4>
                            
                            ${uraianText ? `
                            <div class="bg-slate-50 dark:bg-slate-900/40 border-l-2 border-slate-300 dark:border-slate-600 rounded-r-lg p-3 mb-3 shadow-inner">
                                <p class="text-sm dark:text-slate-300 text-slate-700 break-words leading-relaxed font-medium smart-justify" lang="id">
                                    ${uraianText}
                                </p>
                            </div>
                            ` : ''}
                            
                            ${paramsGrid.length > 0 ? `
                            <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400 font-medium mb-4 bg-white dark:bg-transparent rounded px-1">
                                ${paramsGrid.join('<span class="text-slate-200 dark:text-slate-700 text-[8px]">•</span>')}
                            </div>
                            ` : '<div class="mb-2"></div>'}
                            
                            <div class="flex flex-wrap items-center gap-2 mt-auto">
                                ${statusBadgeHTML}
                                ${actionBadges.join('')}
                            </div>

                        </div>
                        
                        <div class="flex items-center gap-2 border-t dark:border-slate-700 md:border-t-0 md:border-l border-gray-100 pt-3 md:pt-0 md:pl-4 flex-shrink-0 justify-center">
                            <button onclick="printItem('${item.ID_Unik}')" class="w-10 h-10 flex items-center justify-center bg-gray-100 dark:bg-slate-700 hover:bg-gray-200 dark:hover:bg-slate-600 text-slate-600 dark:text-white rounded-xl transition shadow-sm hover:scale-105 active:scale-95" title="Cetak PDF"><i class="fa-solid fa-print"></i></button>
                            
                            ${(item['Created_By'] === currentUser.username) ? `
                                <button onclick="editItem('${item.ID_Unik}')" class="w-10 h-10 flex items-center justify-center bg-yellow-50 dark:bg-yellow-900/30 hover:bg-yellow-100 dark:hover:bg-yellow-900/50 text-yellow-600 dark:text-yellow-400 rounded-xl transition shadow-sm hover:scale-105 active:scale-95" title="Edit"><i class="fa-solid fa-pen"></i></button>
                                <button onclick="deleteItem('${item.ID_Unik}')" class="w-10 h-10 flex items-center justify-center bg-red-50 dark:bg-red-900/30 hover:bg-red-100 dark:hover:bg-red-900/50 text-red-600 dark:text-red-400 rounded-xl transition shadow-sm hover:scale-105 active:scale-95" title="Hapus"><i class="fa-solid fa-trash"></i></button>
                            ` : `
                                <div class="px-3 py-1 bg-slate-100 dark:bg-slate-700 rounded-lg border border-slate-200 dark:border-slate-600 shadow-sm">
                                    <span class="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-wider italic">Hanya Baca</span>
                                </div>
                            `}
                        </div>
                    </div>
                `;
                container.appendChild(card);
            });
            updatePaginationUI(startIdx + 1, endIdx, totalItems);
        }

        function changeRowsPerPage() { rowsPerPage = document.getElementById('rows-per-page').value; currentPage = 1; renderDataList(); }
        function changePage(direction) { currentPage += direction; renderDataList(); }
        function updatePaginationUI(start, end, total) {
            document.getElementById('showing-info').innerText = `Menampilkan ${start}-${end} dari ${total} data`;
            document.getElementById('page-info').innerText = `Page ${currentPage}`;
            const btnPrev = document.getElementById('btn-prev'), btnNext = document.getElementById('btn-next');
            btnPrev.disabled = currentPage === 1 || total === 0;
            if (rowsPerPage === 'all') btnNext.disabled = true;
            else btnNext.disabled = currentPage >= Math.ceil(total / parseInt(rowsPerPage)) || total === 0;
        }

        // --- EXPORT & PRINT (Unchanged Logic) ---
        function exportExcel() {
            if(filteredData.length === 0) { Swal.fire("Kosong", "Tidak ada data (sesuai filter) untuk diexport.", "warning"); return; }
            const cleanData = filteredData.map(({ ID_Unik, rowIndex, Created_By, created_at, ...rest }) => rest);
            const ws = XLSX.utils.json_to_sheet(cleanData); const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "Data Layanan"); XLSX.writeFile(wb, `Export_${currentTitle}.xlsx`);
        }

        function printRecap() {
			if(filteredData.length === 0) { Swal.fire("Kosong", "Tidak ada data untuk dicetak.", "warning"); return; }
			const sDate = document.getElementById('filter-start').value;
			const eDate = document.getElementById('filter-end').value;
			const tahunService = document.getElementById('filter-tahun-ajar-service')?.value || 'Semua';

			// Susun label tahun ajaran
			const labelTA = tahunService === 'Semua' ? 'Semua Tahun Ajaran' : `Tahun Ajaran ${tahunService}`;

			// Susun label periode tanggal
			let labelPeriode = "";
			if(sDate && eDate) {
				const d1 = new Date(sDate).toLocaleDateString('id-ID', {day: 'numeric', month: 'long', year: 'numeric'});
				const d2 = new Date(eDate).toLocaleDateString('id-ID', {day: 'numeric', month: 'long', year: 'numeric'});
				labelPeriode = ` | Periode: ${d1} s.d. ${d2}`;
			}

			const periode = `${labelTA}${labelPeriode}`;
			generatePDF([...filteredData].reverse(), `Rekapitulasi_${currentTitle}`, true, periode);
		}

        function printItem(id) {
            const item = activeDataList.find(x => x.ID_Unik === id);
            
            // Logika memunculkan tombol AI sesuai jenis layanan
            let btnRPL_AI = '';
            if (currentSheet === '12_Konferensi_Kasus') { // tombol RPL AI (Individu, Konseling Kelompok, Bimbingan Kelompok) dihapus: sudah ada di Studio RPLBK
                btnRPL_AI = `<button onclick="Swal.close(); generateSkenario_Konferensi('${id}')" class="px-5 py-3 bg-gradient-to-r from-orange-500 to-red-500 text-white font-bold rounded-xl shadow-lg hover:-translate-y-1 transition-all btn-press border border-orange-400"><i class="fa-solid fa-brain mr-2"></i> Cetak Skenario Konferensi (AI)</button>`;
            }

            let htmlButtons = `
                <div class="flex flex-col gap-3 mt-4">
                    ${btnRPL_AI}
                    <button onclick="Swal.close(); printLPL_PDF(activeDataList.find(x => x.ID_Unik === '${id}'))" class="px-5 py-3 bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-bold rounded-xl shadow-lg hover:-translate-y-1 transition-all btn-press"><i class="fa-solid fa-file-contract mr-2"></i> Cetak Model Jurnal (LPL)</button>
                    <button onclick="Swal.close(); generatePDF([activeDataList.find(x => x.ID_Unik === '${id}')], 'Laporan_${currentTitle}', false)" class="px-5 py-3 bg-slate-600 text-white font-bold rounded-xl shadow-lg hover:-translate-y-1 transition-all btn-press"><i class="fa-solid fa-table mr-2"></i> Cetak Laporan Tabel</button>
                </div>
            `;

            Swal.fire({
                title: '<span class="text-xl font-bold dark:text-white text-slate-800">Pilih Format Cetak</span>',
                html: htmlButtons,
                showConfirmButton: false, 
                showCancelButton: true,
                cancelButtonText: 'Batal',
                buttonsStyling: false,
                customClass: {
                    popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl shadow-2xl',
                    cancelButton: 'px-5 py-2.5 mt-2 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-300 dark:hover:bg-slate-700 transition-all btn-press'
                }
            });
        }
		
		// --- FITUR PREMIUM: CETAK LAPORAN PELAKSANAAN LAYANAN (LPL) ---
        async function printLPL_PDF(item) {
            Swal.fire({ title: 'Menyusun Laporan...', html: 'Mengubah data menjadi format dokumen naratif resmi.', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
            
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [215.9, 330.2] }); // F4
            const s = metaData.sekolah || {};
            const pageWidth = doc.internal.pageSize.getWidth();
            const centerX = pageWidth / 2;

            // 1. KOP SURAT
            doc.setFont(SUPERAPP_FONT, "normal");
            const urlKiri = s.logo_kiri || s.logo_url || ""; 
            const urlKanan = s.logo_kanan || ""; 
            if (urlKiri) { const imgData = await getBase64FromUrl(urlKiri); if (imgData) doc.addImage(imgData, 'PNG', 10, 10, 25, 25); }
            if (urlKanan) { const imgData2 = await getBase64FromUrl(urlKanan); if (imgData2) doc.addImage(imgData2, 'PNG', pageWidth - 35, 10, 25, 25); }

            let currentY = 15;
            currentY = window.SUPERAPP_KOP(doc, s, centerX);
            doc.setLineWidth(0.8); doc.line(10, currentY, pageWidth - 10, currentY); 
            doc.setLineWidth(0.3); doc.line(10, currentY + 1.2, pageWidth - 10, currentY + 1.2);

            // 2. IDENTIFIKASI VARIABEL
            const tahunAjar = item['Tahun_Ajar'] || s.tahun_ajar || '-';
            const semester = item['Semester'] || s.semester || '-';
            const tgl = formatTanggalIndo(getItemDate(item));
            
            // Menangkap Durasi dan Tempat dari berbagai variasi form
            const durasi = item['Durasi'] || '-';
            const tempat = item['Tempat'] || item['Ruang'] || item['Tempat_Pertemuan'] || '-';
            
            let sasaran = item['Nama_Siswa'] || item['Nama_Siswa_1'] || item['Anggota_Kelompok_Siswa'] || item['Sasaran_Layanan'] || item['Nama_Konsulti'] || '-';
            let kelas = item['Kelas'] || item['Kelas_1'] || '';
            const sasaranKls = (kelas && kelas !== '-') ? `${sasaran} (Kelas ${kelas})` : sasaran;
            
            const komponen = item['Komponen_Layanan'] || '-';
            const bidang = item['Bidang_Bimbingan'] || item['Bidang_Layanan'] || '-';
            const topik = item['Topik_Layanan'] || item['Identifikasi_Masalah'] || item['Pokok_Masalah'] || item['Uraian_Topik'] || item['Deskripsi_Kasus'] || item['Deskripsi_Kegiatan'] || '-';
            
            const proses = item['Penjelasan_Masalah'] || item['Penyebab_Masalah'] || item['Kronologi_Masalah'] || item['Alasan_Rujukan'] || item['Deskripsi_Kegiatan'] || 'Proses layanan berjalan dengan baik sesuai rencana awal.';
            const evaluasi = item['Hasil'] || item['Hasil_Kesepakatan'] || item['Hasil_Keputusan'] || item['Hasil_Konsultasi'] || item['Capaian_Layanan'] || item['Hasil_Kegiatan'] || '-';
            const tindakLanjut = item['Alternatif_Pemecahan'] || item['Tindak_Lanjut'] || item['Evaluasi_Tindak_Lanjut'] || '-';

            // 3. JUDUL LAPORAN (Spasi sudah dirapatkan)
            currentY += 10; 
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
            doc.text(`JURNAL PELAKSANAAN LAYANAN`, centerX, currentY, { align: 'center' });
            currentY += 5;
            doc.text(currentTitle.toUpperCase(), centerX, currentY, { align: 'center' });

            // 4. ISI KONTEN (mempercantik: judul seksi diberi aksen warna, identitas jadi kotak tabel)
            currentY += 8; // Spasi dirapatkan dari sebelumnya 15
            doc.setFontSize(11);

            // Helper: judul seksi dengan aksen batang warna di kiri (memperjelas hierarki visual)
            const drawSectionHeading = (label) => {
                doc.setFillColor(37, 99, 235);
                doc.rect(15, currentY - 4.3, 3, 5.3, 'F');
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11); doc.setTextColor(15, 23, 42);
                doc.text(label, 21, currentY);
                doc.setTextColor(0, 0, 0);
                currentY += 7;
            };

            drawSectionHeading("A. IDENTITAS KEGIATAN");
            doc.autoTable({
                startY: currentY,
                body: [
                    ['Tahun Pelajaran', tahunAjar],
                    ['Semester', semester],
                    ['Guru Bimbingan Konseling', currentUser.nama],
                    ['Komponen Layanan', komponen],
                    ['Bidang Layanan', bidang],
                    ['Topik / Pokok Masalah', topik],
                    ['Sasaran Layanan', sasaranKls],
                    ['Tanggal Pelaksanaan', tgl],
                    ['Durasi Kegiatan', durasi],
                    ['Tempat Kegiatan', tempat]
                ],
                theme: 'grid',
                styles: { font: SUPERAPP_FONT, fontSize: 10.5, cellPadding: 2.5, lineColor: 0, lineWidth: 0.1, textColor: 0, valign: 'middle' },
                columnStyles: { 
                    0: { cellWidth: 55, fontStyle: 'bold', fillColor: 255 }, 
                    1: { cellWidth: 'auto', fillColor: 255 } 
                },
                margin: { left: 15, right: 15 }
            });
            currentY = doc.lastAutoTable.finalY + 8;

			drawSectionHeading("B. URAIAN / PROSES LAYANAN");
			doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(11);
			const splitProses = doc.splitTextToSize(String(proses), pageWidth - 30);
			doc.text(splitProses, 15, currentY, { align: 'justify', maxWidth: pageWidth - 30 });
			currentY += (splitProses.length * 5) + 5;

			drawSectionHeading("C. EVALUASI DAN HASIL");
			doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(11);
			const splitEval = doc.splitTextToSize(String(evaluasi), pageWidth - 30);
			doc.text(splitEval, 15, currentY, { align: 'justify', maxWidth: pageWidth - 30 });
			currentY += (splitEval.length * 5) + 5;

			drawSectionHeading("D. TINDAK LANJUT");
			doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(11);
			const splitTL = doc.splitTextToSize(String(tindakLanjut), pageWidth - 30);
			doc.text(splitTL, 15, currentY, { align: 'justify', maxWidth: pageWidth - 30 });
			currentY += (splitTL.length * 5) + 10;

            // 5. TANDA TANGAN — Hanya Guru BK, diposisikan di tengah
            if(currentY > doc.internal.pageSize.getHeight() - 60) { doc.addPage(); currentY = 30; }

            const dateStr = tglCetak();

            doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(11);
            doc.text(`${SUPERAPP_KOTA()}, ${dateStr}`, centerX, currentY, { align: 'center' });
            doc.text("Guru Bimbingan Konseling", centerX, currentY + 5, { align: 'center' });

            currentY += 25;
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
            doc.text(currentUser.nama, centerX, currentY, { align: 'center' });
            let bWidth = doc.getTextWidth(currentUser.nama);
            doc.setLineWidth(0.2); doc.line(centerX - bWidth/2, currentY + 1, centerX + bWidth/2, currentY + 1);
            doc.setFont(SUPERAPP_FONT, "normal"); doc.text(`${SUPERAPP_NOID(currentUser.status_id, currentUser.nip || '-')}`, centerX, currentY + 5, { align: 'center' });

            // OUTPUT DOKUMEN
            Swal.close();
            try { 
                const blob = doc.output('blob'); 
                window.open(URL.createObjectURL(blob), '_blank'); 
            } catch (e) { 
                doc.save(`LPL_${currentTitle}.pdf`); 
            }
        }

        // --- PDF FUNCTION (UPDATED - BACK TO ORIGINAL WITH PRO STYLING) ---
        async function generatePDF(data, filename, isRecap, subTitle = "") {
            const { jsPDF } = window.jspdf;
            const orientation = isRecap ? 'landscape' : 'portrait';
            const format = isRecap ? [330.2, 215.9] : [215.9, 330.2]; // Ukuran F4
            const doc = new jsPDF({ orientation, unit: 'mm', format });
            const s = metaData.sekolah || {};
            const pageWidth = doc.internal.pageSize.getWidth();
            const pageHeight = doc.internal.pageSize.getHeight();
            const centerX = pageWidth / 2;

            // 1. HEADER KOP SURAT
            const addHeader = async () => {
                doc.setFont(SUPERAPP_FONT, "normal");
                const defaultLogoKiri = "";
                const defaultLogoKanan = ""; 
                
                const urlKiri = s.logo_kiri || s.logo_url || defaultLogoKiri;
                const urlKanan = s.logo_kanan || defaultLogoKanan; 
                
                if (urlKiri) { 
                    const imgData = await getBase64FromUrl(urlKiri); 
                    if (imgData) doc.addImage(imgData, 'PNG', 10, 10, 25, 25); 
                }
                if (urlKanan) { 
                    const imgData2 = await getBase64FromUrl(urlKanan); 
                    if (imgData2) doc.addImage(imgData2, 'PNG', pageWidth - 35, 10, 25, 25); 
                }

                let currentY = 15;
                // Semua Kop Surat ukuran 12, KECUALI NAMA SEKOLAH ukuran 14
                currentY = window.SUPERAPP_KOP(doc, s, centerX);
                doc.setLineWidth(0.8); doc.line(10, currentY, pageWidth - 10, currentY); 
                doc.setLineWidth(0.3); doc.line(10, currentY + 1.2, pageWidth - 10, currentY + 1.2); 
                
                return currentY + 10;
            };

            let startY = await addHeader();

            // 2. ISI TABEL
            if (isRecap) {
                // === MODE REKAP ===
				doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
				doc.text(`REKAPITULASI KEGIATAN ${currentTitle.toUpperCase()}`, centerX, startY, { align: 'center' });

				if(subTitle) { startY += 5; doc.setFontSize(11); doc.setFont(SUPERAPP_FONT, "italic"); doc.text(subTitle, centerX, startY, { align: 'center' }); }
                
                if(data.length > 0) {
                    const allKeys = Object.keys(data[0]);
                    let relevantKeys = [];
                    
                    // --- KUSTOMISASI KOLOM CETAK REKAP ---
                    if (currentSheet === '7_Layanan_Individu') {
                        relevantKeys = ['Tanggal_Layanan', 'Nama_Siswa', 'Kelas', 'Bidang_Bimbingan', 'Identifikasi_Masalah', 'Alternatif_Pemecahan', 'Hasil', 'Status_Konseling'];
                    } else if (currentSheet === '8_Layanan_Kelompok') {
                        relevantKeys = ['Tanggal_Layanan', 'Anggota_Kelompok_Siswa', 'Bidang_Layanan', 'Identifikasi_Masalah', 'Hasil', 'Status_Proses'];
                    } else if (currentSheet === '9_Bimbingan_Kelompok') {
                        relevantKeys = ['Tanggal_Layanan', 'Anggota_Kelompok_Siswa', 'Bidang_Layanan', 'Tujuan_Layanan', 'Identifikasi', 'Status_Proses'];
                    } else if (currentSheet === '10_Konsultasi') {
                        relevantKeys = ['Tanggal_Layanan', 'Nama_Konsulti', 'Status_Konsulti', 'Bidang_Bimbingan', 'Uraian_Topik', 'Hasil_Konsultasi', 'Tindak_Lanjut'];
					} else if (currentSheet === '12_Konferensi_Kasus') {
                        // Kustomisasi khusus Konferensi Kasus (Durasi & Komponen dihapus, Deskripsi Kasus dimasukkan)
                        relevantKeys = ['Tanggal_Layanan', 'Nama_Siswa', 'Kelas', 'Pihak_Terlibat', 'Deskripsi_Kasus', 'Hasil_Keputusan', 'Tindak_Lanjut'];
					} else if (currentSheet === '11_Layanan_Klasikal') {
                        relevantKeys = ['Tanggal', 'Sasaran_Layanan', 'Topik_Layanan', 'Bidang_Layanan', 'Capaian_Layanan', 'Evaluasi_Tindak_Lanjut'];
                    } else if (currentSheet === '13_Alih_Tangan_Kasus') {
                        relevantKeys = ['Tanggal_Layanan', 'Nama_Siswa', 'Kelas', 'Pihak_Penerima', 'Alasan_Rujukan', 'Hasil_Rujukan', 'Status_Rujukan'];
                    } else if (currentSheet === '14_Mediasi') {
                        relevantKeys = ['Tanggal_Layanan', 'Nama_Siswa_1', 'Nama_Siswa_2', 'Pokok_Masalah', 'Hasil_Kesepakatan', 'Status_Mediasi'];
                    } else if (currentSheet === '15_Advokasi') {
                        relevantKeys = ['Tanggal_Layanan', 'Nama_Siswa', 'Kelas', 'Pihak_Terkait', 'Kronologi_Masalah', 'Hasil_Advokasi', 'Status_Advokasi'];
                    } else if (currentSheet === '16_Dukungan_Sistem') {
                        // Menambahkan 'Durasi' di akhir kolom khusus untuk Dukungan Sistem
                        relevantKeys = ['Tanggal_Kegiatan', 'Nama_Kegiatan', 'Penyelenggara', 'Peran_GuruBK', 'Deskripsi_Kegiatan', 'Hasil_Kegiatan', 'Durasi'];
                    } else if (currentSheet === '26_Kegiatan_NonBK') {
                        relevantKeys = ['Tanggal_Kegiatan', 'Jenis_Kegiatan', 'Nama_Kegiatan', 'Peran_Tugas', 'Deskripsi_Kegiatan', 'Hasil_Kegiatan', 'Durasi'];
					} else if (currentSheet === '17_Catatan_Anekdot') {
                        relevantKeys = ['Tanggal_Layanan', 'Nama_Siswa', 'Kelas', 'Waktu_Kejadian', 'Tempat_Kejadian', 'Deskripsi_Peristiwa', 'Tafsiran_Analisis', 'Status_Kasus'];
					} else if (currentSheet === '18_Kunjungan_Rumah') {
                        relevantKeys = ['Tanggal_Layanan', 'Nama_Siswa', 'Kelas', 'Pihak_Keluarga', 'Tujuan_Kunjungan', 'Hasil_Wawancara', 'Kesepakatan', 'Status_Kunjungan'];
					} else if (currentSheet === '19_Catatan_Pelanggaran') {
                        relevantKeys = ['Tanggal_Layanan', 'Nama_Siswa', 'Kelas', 'Jenis_Pelanggaran', 'Bentuk_Pelanggaran', 'Penjelasan_Pelanggaran', 'Status_Pembinaan'];
                    } else if (currentSheet === '20_Catatan_Prestasi') {
                        relevantKeys = ['Tanggal_Layanan', 'Nama_Siswa', 'Kelas', 'Nama_Prestasi', 'Tingkat', 'Penyelenggara', 'Link_Sertifikat'];
					} else if (currentSheet === '21_Layanan_Kolaborasi') {
                        relevantKeys = ['Tanggal_Layanan', 'Nama_Siswa', 'Kelas', 'Pihak_Mitra', 'Topik_Bahasan', 'Hasil_Kolaborasi', 'Status_Kolaborasi'];
					} else if (currentSheet === '22_Layanan_Lintas_Kelas') {
                        // Kustomisasi Cetak Rekap Lintas Kelas: Memasukkan Tema & Metode (Bidang/Komponen diabaikan)
                        relevantKeys = ['Tanggal_Kegiatan', 'Sasaran_Kelas', 'Topik_Tema_Kegiatan', 'Metode_Layanan', 'Pemateri_Narasumber', 'Status_Pelaksanaan'];
                    } else {
                        const excludedKeys = ['ID_Unik', 'rowIndex', 'Created_By', 'created_at', 'NISN_Anggota', 'NISN_1', 'NISN_2'];
                        relevantKeys = allKeys.filter(k => !excludedKeys.includes(k)).slice(0, 8);
                    }

                    // Format Header (Tambahkan 'No.' di awal)
                    const headerDisplay = ['No.', ...relevantKeys.map(h => toProperCase(h.replace(/_/g, ' ')))];
                    
                    // Format Isi Tabel (Tambahkan nomor urut di awal setiap baris)
                    const body = data.map((row, index) => {
                         const rowData = relevantKeys.map(h => {
                             let val = row[h] || '-';
                             if(h && h.includes('Tanggal')) val = formatTanggalIndo(val);
                             return val;
                         });
                         return [index + 1, ...rowData]; // index + 1 agar mulai dari angka 1
                    });

                    // note+++ PERBAIKAN: columnStyles dulu statis berdasarkan index (0-8) yang
                    // dirancang khusus untuk 9 kolom Layanan Individu. Untuk menu lain jumlah &
                    // jenis kolomnya beda (mis. Pelanggaran cuma 8 kolom), dan TIDAK ADA kolom
                    // (selain "No") yang punya cellWidth — jadi lebar kolom dihitung otomatis dari
                    // isi teks, dan kolom teks panjang (mis. Penjelasan_Pelanggaran) jadi meluber
                    // keluar kolom karena tidak kebagian ruang yang cukup.
                    // Sekarang: field pendek (tanggal/nama/kelas/status/jenis/dll) dapat lebar tetap
                    // & center; field teks panjang (deskripsi/penjelasan/uraian/hasil/dll) dapat
                    // 'auto' yang benar2 membagi sisa ruang halaman & rata kiri-kanan.
                    // note+++ PERBAIKAN LANJUTAN: 'auto' pada BEBERAPA kolom sekaligus masih
                    // bisa bikin teks kepotong — autoTable menghitung lebar 'auto' dari lebar
                    // konten TERPANJANG di kolom itu (belum dipotong baris). Kalau salah satu
                    // baris punya kalimat panjang, kolom itu "minta" lebar sangat besar, dan
                    // setelah semua kolom auto+tetap dijumlah melebihi lebar kertas, hasilnya
                    // proporsinya kacau / kepotong di kolom kanan.
                    // Sekarang lebar tiap kolom teks panjang dihitung EKSPLISIT dalam mm (dibagi
                    // rata dari sisa lebar kertas), jadi totalnya dijamin tidak pernah melebihi
                    // lebar halaman — hasilnya selalu wrap ke bawah, bukan kepotong ke kanan.
                    // note+++ PERBAIKAN PROPORSIONAL: dulu semua kolom teks panjang dibagi RATA,
                    // jadi kolom yang isinya cuma sedikit (mis. Bidang_Layanan) ikut lebar besar
                    // padahal tidak butuh, sementara kolom yang isinya banyak (mis. Evaluasi_
                    // Tindak_Lanjut) jadi lebih sering wrap ke banyak baris walau ada ruang
                    // "nganggur" di kolom sebelah. Sekarang lebar dihitung PROPORSIONAL dari
                    // panjang isi terpanjang di tiap kolom (dengan lebar minimum 20mm biar kolom
                    // yang isinya sedikit tetap nyaman dibaca), dan totalnya tetap dijamin pas
                    // dengan lebar kertas (tidak akan pernah meluber/kepotong).
                    const polaFieldPendek = /Tanggal|Kelas|Status|Jenis_|Tingkat|Semester|Durasi|Nama|Pihak|Anggota|Sasaran|NISN|Tempat|Peran|Metode|Link|Penyelenggara|Waktu/i;
                    const marginRekap = 10;
                    const lebarKolomPendek = 25;
                    const kolomPanjangIdx = []; // index di relevantKeys yang termasuk "teks panjang"
                    relevantKeys.forEach((key, idx) => { if (!polaFieldPendek.test(key)) kolomPanjangIdx.push(idx); });

                    const jumlahKolomPendek = relevantKeys.length - kolomPanjangIdx.length;
                    const sisaLebarRekap = (pageWidth - (marginRekap * 2)) - 10 /* kolom No */ - (jumlahKolomPendek * lebarKolomPendek);

                    const lebarKolomPanjangMap = {}; // idx relevantKeys -> lebar mm
                    if (kolomPanjangIdx.length > 0) {
                        const lebarMinimum = 20;
                        // Bobot tiap kolom = panjang isi terpanjang di kolom itu (termasuk header)
                        const bobot = kolomPanjangIdx.map(idx => {
                            let maxLen = headerDisplay[idx + 1].length;
                            body.forEach(row => { const len = String(row[idx + 1] || '').length; if (len > maxLen) maxLen = len; });
                            return maxLen;
                        });
                        const totalBobot = bobot.reduce((a, b) => a + b, 0) || 1;
                        const totalMinimum = lebarMinimum * kolomPanjangIdx.length;
                        const sisaSetelahMinimum = Math.max(sisaLebarRekap - totalMinimum, 0);

                        kolomPanjangIdx.forEach((idx, i) => {
                            const tambahan = sisaSetelahMinimum * (bobot[i] / totalBobot);
                            lebarKolomPanjangMap[idx] = lebarMinimum + tambahan;
                        });
                    }

                    const columnStyles = { 0: { cellWidth: 10, halign: 'center' } }; // Kolom No
                    relevantKeys.forEach((key, idx) => {
                        const colIdx = idx + 1;
                        columnStyles[colIdx] = polaFieldPendek.test(key)
                            ? { cellWidth: lebarKolomPendek, halign: 'center' }
                            : { cellWidth: lebarKolomPanjangMap[idx], halign: 'left' };
                    });

                    // Cetak Tabel
                    doc.autoTable({
                        startY: startY + 5, head: [headerDisplay], body: body, theme: 'grid',
                        styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 1.5, lineWidth: 0.1, lineColor: 0, textColor: 0, overflow: 'linebreak' },
                        headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold', lineWidth: 0.1, halign: 'center', valign: 'middle' },
                        columnStyles: columnStyles,
                        margin: { top: 10, left: marginRekap, right: marginRekap, bottom: 20 }
                    });
                }
            } else {
                // === MODE LAPORAN SATUAN ===
                const item = data[0]; 
                // Kotak Judul
                doc.setFillColor(240, 240, 240); doc.rect(centerX - 60, startY - 5, 120, 10, 'F');
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12); doc.setTextColor(0, 0, 0); 
                doc.text(`LAPORAN ${currentTitle.toUpperCase()}`, centerX, startY + 1.5, { align: 'center' });
                
                let currentY = startY + 15;
                const excludedKeys = ['ID_Unik', 'rowIndex', 'Created_By', 'created_at', 'NISN_Anggota', 'NISN_1', 'NISN_2'];
                // Untuk mediasi, sembunyikan Kelas_1 & Kelas_2 karena sudah menyatu di Nama_Siswa_1/2
                if (currentSheet === '14_Mediasi') {
                    excludedKeys.push('Kelas_1', 'Kelas_2');
                }
                const keys = Object.keys(item).filter(k => !excludedKeys.includes(k));
                
                const bodyData = keys.map(key => {
                    let val = item[key] || '-';
                    if(key.includes('Tanggal')) val = formatTanggalIndo(val);
                    return [toProperCase(key.replace(/_/g, ' ')), String(val)];
                });

                doc.autoTable({
                    startY: currentY, head: [['DATA / INFORMASI', 'KETERANGAN']], body: bodyData, theme: 'grid', 
                    // Font Times 11 & Padding diperkecil jadi 1.5 (agar baris lebih rapat)
                    styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 1.5, lineColor: [0, 0, 0], lineWidth: 0.1, valign: 'middle', overflow: 'linebreak' },
                    // Background biru dibuang, diganti abu-abu terang elegan
                    headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold', halign: 'center', cellPadding: 2 },
                    // Lebar kolom DATA diperkecil jadi 45 agar kolom KETERANGAN lebih dekat
                    columnStyles: { 0: { cellWidth: 45, fillColor: 255, fontStyle: 'bold', textColor: [0, 0, 0] }, 1: { cellWidth: 'auto', fillColor: 255, textColor: 0, halign: 'left' } },
                    margin: { left: 15, right: 15 }
                });
            }

            // 3. LOGIKA TANDA TANGAN (QR CODE DIHILANGKAN — hanya teks tanda tangan)
            let finalY = doc.lastAutoTable ? doc.lastAutoTable.finalY + 15 : startY + 50;
            const limitPage = pageHeight - 60; 
            if(finalY > limitPage) { doc.addPage(); finalY = 40; }

            const dateStr = tglCetak();
            
            doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(11); doc.setTextColor(0,0,0);
            
            // Ambil data Kepsek dari Metadata (jika ada)
            const namaKepsek = (metaData.sekolah && metaData.sekolah.kepsek) ? metaData.sekolah.kepsek : "..............................";
            const nipKepsek = (metaData.sekolah && metaData.sekolah.nip_kepsek) ? metaData.sekolah.nip_kepsek : "..................";

            let sigTopY = finalY;

            // KONDISI 1: JIKA REKAP ATAU LAYANAN YANG BUTUH 2 TANDA TANGAN (KEPSEK & GURU BK)
            if (false) { // TTD Kepala Sekolah dinonaktifkan: hanya Guru BK (tengah)
                
                doc.text("Mengetahui,", 40, sigTopY, { align: 'center' });
                doc.text(SUPERAPP_JABATAN(metaData.sekolah), 40, sigTopY + 5, { align: 'center' });
                doc.text(`${SUPERAPP_KOTA()}, ${dateStr}`, pageWidth - 40, sigTopY, { align: 'center' });
                doc.text("Guru Bimbingan Konseling", pageWidth - 40, sigTopY + 5, { align: 'center' });

                finalY += 25;
                
                // Tanda Tangan Kepsek (Kiri)
                doc.setFont(SUPERAPP_FONT, "bold"); doc.text(namaKepsek, 40, finalY, { align: 'center' });
                const kWidth = doc.getTextWidth(namaKepsek); doc.setLineWidth(0.2); doc.line(40 - kWidth/2, finalY + 1, 40 + kWidth/2, finalY + 1);
                doc.setFont(SUPERAPP_FONT, "normal"); doc.text(`${SUPERAPP_NOID((metaData.sekolah || {}).status_kepsek, nipKepsek)}`, 40, finalY + 5, { align: 'center' });
                
                // Tanda Tangan Guru BK (Kanan)
                doc.setFont(SUPERAPP_FONT, "bold"); doc.text(currentUser.nama, pageWidth - 40, finalY, { align: 'center' });
                const bWidth = doc.getTextWidth(currentUser.nama); doc.line(pageWidth - 40 - bWidth/2, finalY + 1, pageWidth - 40 + bWidth/2, finalY + 1);
                doc.setFont(SUPERAPP_FONT, "normal"); doc.text(`${SUPERAPP_NOID(currentUser.status_id, currentUser.nip || '-')}`, pageWidth - 40, finalY + 5, { align: 'center' });

            } 
            // KONDISI 2: HANYA GURU BK SAJA
            else {
                // note+++ Dulu digeser ke centerX+25 supaya "seimbang" dengan QR di kirinya.
                // Sekarang QR dihilangkan, jadi tanda tangan dikembalikan tepat di tengah (centerX).
                doc.text(`${SUPERAPP_KOTA()}, ${dateStr}`, centerX, sigTopY, { align: 'center' });
                doc.text("Guru Bimbingan Konseling", centerX, sigTopY + 5, { align: 'center' });

                finalY += 25;
                
                doc.setFont(SUPERAPP_FONT, "bold"); doc.text(currentUser.nama, centerX, finalY, { align: 'center' });
                const textWidth = doc.getTextWidth(currentUser.nama);
                doc.setLineWidth(0.2); doc.line(centerX - (textWidth / 2), finalY + 1, centerX + (textWidth / 2), finalY + 1);
                doc.setFont(SUPERAPP_FONT, "normal"); doc.text(`${SUPERAPP_NOID(currentUser.status_id, currentUser.nip || '-')}`, centerX, finalY + 5, { align: 'center' });
            }

            try { 
                const blob = doc.output('blob'); 
                const blobURL = URL.createObjectURL(blob); 
                window.open(blobURL, '_blank'); 
            } catch (e) { 
                doc.save(`${filename}.pdf`); 
            }
        }

        // --- FORM ---
        function getFieldsConfig(sheetName) { 
            const common = [{ key: 'Tanggal_Layanan', label: 'Tanggal Layanan', type: 'date' }, { key: 'Tahun_Ajar', label: 'Tahun Ajaran', type: 'select', options: 'tahunAjar' }, { key: 'Semester', label: 'Semester', type: 'select', options: ['Ganjil', 'Genap'] }];
            
            // Variabel standar untuk Komponen & Bidang Layanan BK agar rapi
            const komponenBK = metaData.komponen?.length ? metaData.komponen : ['Layanan Dasar', 'Layanan Peminatan', 'Layanan Responsif', 'Dukungan Sistem'];
            const bidangBK = ['Pribadi', 'Sosial', 'Belajar', 'Karir', 'Pribadi Sosial'];
            
            // 1. Konseling Individu
            if(sheetName === '7_Layanan_Individu') return [...common, { key: 'Durasi', label: 'Durasi Waktu', type: 'text', placeholder: 'Contoh: 45 Menit / 1x45' }, { key: 'Konseling_Ke', label: 'Konseling Ke-', type: 'number' }, { key: 'Nama_Siswa', label: 'Nama Siswa', type: 'select', options: 'siswa' }, { key: 'Kelas', label: 'Kelas', type: 'readonly' }, { key: 'NISN', label: 'NISN', type: 'readonly' }, { key: 'Ruang', label: 'Tempat Kegiatan', type: 'text' }, { key: 'Komponen_Layanan', label: 'Komponen Layanan', type: 'select', options: komponenBK }, { key: 'Bidang_Bimbingan', label: 'Bidang Bimbingan', type: 'select', options: bidangBK }, { key: 'Identifikasi_Masalah', label: 'Identifikasi Masalah', type: 'text' }, { key: 'Penjelasan_Masalah', label: 'Penjelasan Masalah', type: 'textarea' }, { key: 'Pendekatan', label: 'Pendekatan (Teori)', type: 'textarea', placeholder: 'Ketik teori manual atau gunakan AI...' }, { key: 'Teknik_Konseling', label: 'Teknik Spesifik', type: 'textarea', placeholder: 'Ketik teknik manual atau gunakan AI...' }, { key: 'Aspek_Layanan', label: 'Aspek Layanan', type: 'select', options: 'aspek' }, { key: 'Alternatif_Pemecahan', label: 'Alternatif Pemecahan', type: 'textarea' }, { key: 'Hasil', label: 'Hasil Konseling', type: 'textarea' }, { key: 'Status_Konseling', label: 'Status', type: 'select', options: ['Proses', 'Selesai', 'Rujuk', 'Skorsing', 'Keluar'] }];
            
            // 2. Konseling Kelompok
            if(sheetName === '8_Layanan_Kelompok') return [...common, { key: 'Durasi', label: 'Durasi Waktu', type: 'text', placeholder: 'Contoh: 45 Menit / 1x45' }, { key: 'Tempat', label: 'Tempat Kegiatan', type: 'text' }, { key: 'Anggota_Kelompok_Siswa', label: 'Anggota Kelompok (Siswa)', type: 'multi-select-siswa', placeholder: 'Ketik nama siswa lalu pilih...' }, { key: 'Komponen_Layanan', label: 'Komponen Layanan', type: 'select', options: komponenBK }, { key: 'Bidang_Layanan', label: 'Bidang Bimbingan', type: 'select', options: bidangBK }, { key: 'Identifikasi_Masalah', label: 'Identifikasi Masalah', type: 'text' }, { key: 'Pendekatan', label: 'Pendekatan (Teori)', type: 'textarea', placeholder: 'Ketik teori manual atau gunakan AI...' }, { key: 'Teknik_Konseling', label: 'Teknik Spesifik', type: 'textarea', placeholder: 'Ketik teknik manual atau gunakan AI...' }, { key: 'Aspek_Layanan', label: 'Aspek', type: 'select', options: 'aspek' }, { key: 'Penyebab_Masalah', label: 'Penyebab Masalah', type: 'textarea' }, { key: 'Alternatif_Pemecahan', label: 'Alternatif Pemecahan', type: 'textarea' }, { key: 'Hasil', label: 'Hasil Layanan', type: 'textarea' }, { key: 'Status_Proses', label: 'Status Proses', type: 'select', options: ['Aktif', 'Selesai'] }];
            
            // 3. Bimbingan Kelompok
            if(sheetName === '9_Bimbingan_Kelompok') return [...common, { key: 'Durasi', label: 'Durasi Waktu', type: 'text', placeholder: 'Contoh: 45 Menit / 1x45' }, { key: 'Tempat', label: 'Tempat Kegiatan', type: 'text' }, { key: 'Anggota_Kelompok_Siswa', label: 'Anggota Kelompok', type: 'multi-select-siswa', placeholder: 'Ketik nama siswa lalu pilih...' }, { key: 'Komponen_Layanan', label: 'Komponen Layanan', type: 'select', options: komponenBK }, { key: 'Bidang_Layanan', label: 'Bidang Bimbingan', type: 'select', options: bidangBK }, { key: 'Aspek_Layanan', label: 'Aspek', type: 'select', options: 'aspek' }, { key: 'Topik_Layanan', label: 'Topik Layanan', type: 'text', placeholder: 'Contoh: Bahaya Cyberbullying' }, { key: 'Tujuan_Layanan', label: 'Tujuan Layanan', type: 'textarea' }, { key: 'Eksperientasi_Awal', label: 'Tahap Awal', type: 'textarea' }, { key: 'Identifikasi', label: 'Tahap Identifikasi', type: 'textarea' }, { key: 'Analisis', label: 'Tahap Analisis', type: 'textarea' }, { key: 'Generalisasi', label: 'Tahap Generalisasi', type: 'textarea' }, { key: 'Status_Proses', label: 'Status', type: 'select', options: ['Selesai', 'Berlanjut'] }];
			
            // 4. Konsultasi
			if(sheetName === '10_Konsultasi') return [
				...common, 
				{ key: 'Durasi', label: 'Durasi Waktu', type: 'text', placeholder: 'Contoh: 45 Menit / 1x45' }, 
				{ key: 'Tempat', label: 'Tempat Kegiatan', type: 'text' }, 
				
				// --- DROPDOWN PEMICU DINAMIS ---
				{ key: 'Status_Konsulti', label: 'Status Konsulti', type: 'select', options: ['--- Pilih Status ---', 'Siswa', 'Orangtua', 'Guru', 'Umum'] }, 

				// --- KOLOM ASLI DATABASE (Akan disembunyikan dan diisi otomatis oleh mesin) ---
				{ key: 'Nama_Konsulti', label: 'Data Konsulti (Otomatis)', type: 'text' }, 

				// --- GRUP FIELD: SISWA ---
				{ key: 'dyn_Siswa_Nama', label: '[Siswa] Pilih Siswa', type: 'select', options: 'siswa' },
				{ key: 'dyn_Siswa_NISN', label: '[Siswa] NISN', type: 'readonly' },
				{ key: 'dyn_Siswa_JK', label: '[Siswa] Jenis Kelamin', type: 'readonly' },
				{ key: 'dyn_Siswa_Kelas', label: '[Siswa] Kelas', type: 'readonly' },

				// --- GRUP FIELD: ORANGTUA ---
				{ key: 'dyn_Orangtua_Nama', label: '[Orangtua/Wali] Nama Orangtua', type: 'text' },
				{ key: 'dyn_Orangtua_HP', label: '[Orangtua/Wali] No. HP', type: 'text', placeholder: 'Contoh: 0812345678' },
				{ key: 'dyn_Orangtua_Siswa', label: '[Orangtua/Wali] Pilih Anak (Siswa)', type: 'select', options: 'siswa' },
				{ key: 'dyn_Orangtua_NISN', label: '[Orangtua/Wali] NISN Anak', type: 'readonly' },
				{ key: 'dyn_Orangtua_Kelas', label: '[Orangtua/Wali] Kelas Anak', type: 'readonly' },

				// --- GRUP FIELD: GURU ---
				{ key: 'dyn_Guru_Nama', label: '[Guru] Nama Guru', type: 'text' },
				{ key: 'dyn_Guru_Status', label: '[Guru] Status Guru', type: 'select', options: ['Wali Kelas', 'Guru Mapel', 'Guru Wali'] },

				// --- GRUP FIELD: UMUM ---
				{ key: 'dyn_Umum_Nama', label: '[Umum] Nama Lengkap', type: 'text' },
				{ key: 'dyn_Umum_Status', label: '[Umum] Status/Instansi', type: 'text', placeholder: 'Contoh: Kepolisian, Puskesmas, dll' },

				// --- KOLOM LANJUTAN STANDAR ---
				{ key: 'Nama_Konsultan_GuruBK', label: 'Nama Konsultan (Guru BK)', type: 'text', value: currentUser.nama }, 
				{ key: 'Komponen_Layanan', label: 'Komponen Layanan', type: 'select', options: komponenBK }, 
				{ key: 'Bidang_Bimbingan', label: 'Bidang Bimbingan', type: 'select', options: bidangBK }, 
				{ key: 'Uraian_Topik', label: 'Uraian Topik', type: 'textarea' }, 
				{ key: 'Hasil_Konsultasi', label: 'Hasil Konsultasi', type: 'textarea' }, 
				{ key: 'Tindak_Lanjut', label: 'Tindak Lanjut', type: 'textarea' }
			];
			
            // 5. Layanan Klasikal
            if(sheetName === '11_Layanan_Klasikal') return [{ key: 'Tanggal', label: 'Tanggal', type: 'date' }, { key: 'Tahun_Ajar', label: 'Tahun Ajaran', type: 'select', options: 'tahunAjar' }, { key: 'Semester', label: 'Semester', type: 'select', options: ['Ganjil', 'Genap'] }, { key: 'Durasi', label: 'Durasi Waktu', type: 'text', placeholder: 'Contoh: 45 Menit / 1x45' }, { key: 'Tempat', label: 'Tempat Kegiatan', type: 'text' }, { key: 'Komponen_Layanan', label: 'Komponen Layanan', type: 'select', options: komponenBK }, { key: 'Sasaran_Layanan', label: 'Sasaran (Kelas)', type: 'text' }, { key: 'Jumlah_Peserta', label: 'Jumlah Peserta', type: 'number' }, { key: 'Topik_Layanan', label: 'Topik Layanan', type: 'text' }, { key: 'Bidang_Layanan', label: 'Bidang Bimbingan', type: 'select', options: bidangBK }, { key: 'Metode_Layanan', label: 'Metode', type: 'text' }, { key: 'Media_Sumber', label: 'Media / Sumber', type: 'text' }, { key: 'Tujuan_Layanan', label: 'Tujuan', type: 'textarea' }, { key: 'Aspek_Layanan', label: 'Aspek', type: 'select', options: 'aspek' }, { key: 'Capaian_Layanan', label: 'Capaian', type: 'textarea' }, { key: 'Evaluasi_Tindak_Lanjut', label: 'Evaluasi & Tindak Lanjut', type: 'textarea' }, { key: 'Dokumentasi_Link', label: 'Link Dokumentasi (Foto/Drive)', type: 'text' }];
			
            // 6. Konferensi Kasus (DITAMBAHKAN BIDANG BIMBINGAN)
            if(sheetName === '12_Konferensi_Kasus') return [...common, { key: 'Durasi', label: 'Durasi Waktu', type: 'text', placeholder: 'Contoh: 60 Menit / 2 Jam' }, { key: 'Komponen_Layanan', label: 'Komponen Layanan', type: 'select', options: komponenBK }, { key: 'Bidang_Bimbingan', label: 'Bidang Bimbingan', type: 'select', options: bidangBK }, { key: 'Nama_Siswa', label: 'Nama Siswa (Kasus)', type: 'select', options: 'siswa' }, { key: 'Kelas', label: 'Kelas', type: 'readonly' }, { key: 'NISN', label: 'NISN', type: 'readonly' }, { key: 'Pihak_Terlibat', label: 'Pihak Terlibat (Ortu/Kepsek)', type: 'text' }, { key: 'Tempat_Pertemuan', label: 'Tempat Pertemuan', type: 'text' }, { key: 'Deskripsi_Kasus', label: 'Deskripsi Kasus', type: 'textarea' }, { key: 'Hasil_Keputusan', label: 'Hasil Keputusan (Berita Acara)', type: 'textarea' }, { key: 'Tindak_Lanjut', label: 'Tindak Lanjut', type: 'textarea' }];
            
            // 7. Alih Tangan Kasus
            if(sheetName === '13_Alih_Tangan_Kasus') return [...common, { key: 'Durasi', label: 'Durasi Waktu', type: 'text', placeholder: 'Contoh: 60 Menit' }, { key: 'Komponen_Layanan', label: 'Komponen Layanan', type: 'select', options: komponenBK }, { key: 'Bidang_Bimbingan', label: 'Bidang Bimbingan', type: 'select', options: bidangBK }, { key: 'Nama_Siswa', label: 'Nama Siswa', type: 'select', options: 'siswa' }, { key: 'Kelas', label: 'Kelas', type: 'readonly' }, { key: 'NISN', label: 'NISN', type: 'readonly' }, { key: 'Pihak_Penerima', label: 'Dirujuk Kepada (Psikolog/Dokter/dll)', type: 'text' }, { key: 'Alamat_Penerima', label: 'Alamat Pihak Penerima', type: 'text' }, { key: 'Alasan_Rujukan', label: 'Alasan Rujukan', type: 'textarea' }, { key: 'Dokumen_Penyerta', label: 'Dokumen Penyerta (Rekam Medis dll)', type: 'text' }, { key: 'Hasil_Rujukan', label: 'Hasil (Umpan Balik)', type: 'textarea' }, { key: 'Status_Rujukan', label: 'Status', type: 'select', options: ['Dikirim', 'Diterima', 'Selesai'] }];
			
            // 8. Mediasi
            if(sheetName === '14_Mediasi') return [
                ...common, 
                { key: 'Durasi', label: 'Durasi Waktu', type: 'text', placeholder: 'Contoh: 60 Menit' },
                { key: 'Tempat', label: 'Tempat Kegiatan', type: 'text' },
                { key: 'Komponen_Layanan', label: 'Komponen Layanan', type: 'select', options: komponenBK },
                { key: 'Bidang_Bimbingan', label: 'Bidang Bimbingan', type: 'select', options: bidangBK },
                { key: 'Nama_Siswa_1', label: 'Pihak 1 (Siswa — bisa lebih dari 1)', type: 'multi-select-siswa', placeholder: 'Ketik nama siswa pihak 1...' }, 
                { key: 'Nama_Siswa_2', label: 'Pihak 2 (Siswa — bisa lebih dari 1)', type: 'multi-select-siswa', placeholder: 'Ketik nama siswa pihak 2...' }, 
                { key: 'Pokok_Masalah', label: 'Pokok Masalah', type: 'textarea' }, 
                { key: 'Hasil_Kesepakatan', label: 'Isi Perjanjian Damai', type: 'textarea' }, 
                { key: 'Status_Mediasi', label: 'Status', type: 'select', options: ['Berhasil Damai', 'Gagal', 'Perlu Tindak Lanjut'] }
            ];
            
            // 9. Advokasi
            if(sheetName === '15_Advokasi') return [...common, { key: 'Durasi', label: 'Durasi Waktu', type: 'text', placeholder: 'Contoh: 45 Menit' }, { key: 'Tempat', label: 'Tempat Kegiatan', type: 'text' }, { key: 'Komponen_Layanan', label: 'Komponen Layanan', type: 'select', options: komponenBK }, { key: 'Bidang_Bimbingan', label: 'Bidang Bimbingan', type: 'select', options: bidangBK }, { key: 'Nama_Siswa', label: 'Nama Siswa', type: 'select', options: 'siswa' }, { key: 'Kelas', label: 'Kelas', type: 'readonly' }, { key: 'NISN', label: 'NISN', type: 'readonly' }, { key: 'Pihak_Terkait', label: 'Pihak Terkait (Yang melanggar hak)', type: 'text' }, { key: 'Kronologi_Masalah', label: 'Kronologi Kejadian', type: 'textarea' }, { key: 'Bentuk_Advokasi', label: 'Bentuk Advokasi / Pembelaan', type: 'textarea' }, { key: 'Hasil_Advokasi', label: 'Hasil Advokasi', type: 'textarea' }, { key: 'Status_Advokasi', label: 'Status', type: 'select', options: ['Berjalan', 'Selesai'] }];
			
            // 10. Dukungan Sistem
            if(sheetName === '16_Dukungan_Sistem') return [{ key: 'Tanggal_Kegiatan', label: 'Tanggal Kegiatan', type: 'date' }, { key: 'Tahun_Ajar', label: 'Tahun Ajaran', type: 'select', options: 'tahunAjar' }, { key: 'Semester', label: 'Semester', type: 'select', options: ['Ganjil', 'Genap'] }, { key: 'Durasi', label: 'Durasi Waktu', type: 'text', placeholder: 'Contoh: 3 Jam / 1 Hari' }, { key: 'Komponen_Layanan', label: 'Komponen Layanan', type: 'select', options: komponenBK }, { key: 'Nama_Kegiatan', label: 'Nama Kegiatan (MGBK/Diklat/Rapat)', type: 'text' }, { key: 'Penyelenggara', label: 'Penyelenggara', type: 'text' }, { key: 'Peran_GuruBK', label: 'Peran Guru BK', type: 'select', options: ['Peserta', 'Panitia', 'Narasumber'] }, { key: 'Tempat', label: 'Tempat Kegiatan', type: 'text' }, { key: 'Deskripsi_Kegiatan', label: 'Deskripsi Singkat', type: 'textarea' }, { key: 'Hasil_Kegiatan', label: 'Hasil / Output', type: 'textarea' }];

            // 10b. Kegiatan Non-BK (tugas tambahan di luar layanan BK: piket, wali kelas, ekskul, kepanitiaan, dll)
            if(sheetName === '26_Kegiatan_NonBK') return [
                { key: 'Tanggal_Kegiatan', label: 'Tanggal Kegiatan', type: 'date' },
                { key: 'Tahun_Ajar', label: 'Tahun Ajaran', type: 'select', options: 'tahunAjar' },
                { key: 'Semester', label: 'Semester', type: 'select', options: ['Ganjil', 'Genap'] },
                { key: 'Jenis_Kegiatan', label: 'Jenis Kegiatan', type: 'select', options: ['Piket', 'Wali Kelas', 'Pembina Ekstrakurikuler', 'Pembina OSIS', 'Kepanitiaan', 'Petugas Upacara', 'Pengawas/Panitia Ujian', 'Satgas (Anti Bullying/PPK/dll)', 'Operator/Proktor Sekolah', 'Koordinator/Ketua MGBK', 'Narasumber/Pemateri (Diklat/Workshop)', 'Tim Pengembang Sekolah/PPDB', 'Tugas Tambahan Lainnya'] },
                { key: 'Nama_Kegiatan', label: 'Nama / Judul Kegiatan', type: 'text', placeholder: 'Contoh: Piket Gerbang, Panitia PPDB 2026' },
                { key: 'Peran_Tugas', label: 'Peran / Tugas', type: 'text', placeholder: 'Contoh: Anggota, Koordinator, Sekretaris' },
                { key: 'Tempat', label: 'Tempat Kegiatan', type: 'text' },
                { key: 'Durasi', label: 'Durasi Waktu', type: 'text', placeholder: 'Contoh: 2 Jam / 1 Hari' },
                { key: 'Deskripsi_Kegiatan', label: 'Deskripsi Kegiatan', type: 'textarea' },
                { key: 'Hasil_Kegiatan', label: 'Hasil / Output', type: 'textarea' },
                { key: 'Link_Bukti', label: 'Link Bukti Fisik (Foto/Surat Tugas/Drive)', type: 'text' }
            ];
			
			// 11. Catatan Anekdot
            if(sheetName === '17_Catatan_Anekdot') return [
                { key: 'Tanggal_Layanan', label: 'Tanggal Kejadian', type: 'date' },
                { key: 'Tahun_Ajar', label: 'Tahun Ajaran', type: 'select', options: 'tahunAjar' },
                { key: 'Semester', label: 'Semester', type: 'select', options: ['Ganjil', 'Genap'] },
                { key: 'Waktu_Kejadian', label: 'Waktu Kejadian', type: 'text', placeholder: 'Contoh: Jam Istirahat, Pergantian Jam' },
                { key: 'Tempat_Kejadian', label: 'Tempat Kejadian', type: 'text', placeholder: 'Contoh: Kantin, Ruang Kelas' },
                { key: 'Nama_Siswa', label: 'Nama Siswa', type: 'select', options: 'siswa' },
                { key: 'Kelas', label: 'Kelas', type: 'readonly' },
                { key: 'NISN', label: 'NISN', type: 'readonly' },
                { key: 'Pihak_Lain', label: 'Pihak Lain yang Terlibat', type: 'text', placeholder: 'Kosongkan jika tidak ada' },
                { key: 'Deskripsi_Peristiwa', label: 'Deskripsi Peristiwa (Fakta Objektif)', type: 'textarea', placeholder: 'Ceritakan kejadian faktual apa yang Bapak/Ibu lihat atau dengar...' },
                { key: 'Tafsiran_Analisis', label: 'Tafsiran / Analisis BK (Subjektif)', type: 'textarea', placeholder: 'Apa penilaian atau interpretasi Guru BK terhadap kejadian ini?' },
                { key: 'Tindak_Lanjut', label: 'Tindak Lanjut / Rekomendasi', type: 'textarea' },
                { key: 'Status_Kasus', label: 'Status', type: 'select', options: ['Selesai', 'Perlu Pemantauan Khusus', 'Rujuk ke Konseling', 'Panggil Konsultasi', 'Observasi'] }
            ];
			
			// 12. Kunjungan Rumah
            if(sheetName === '18_Kunjungan_Rumah') return [
                { key: 'Tanggal_Layanan', label: 'Tanggal Kunjungan', type: 'date' },
                { key: 'Tahun_Ajar', label: 'Tahun Ajaran', type: 'select', options: 'tahunAjar' },
                { key: 'Semester', label: 'Semester', type: 'select', options: ['Ganjil', 'Genap'] },
                { key: 'Waktu_Kunjungan', label: 'Waktu Kunjungan', type: 'text', placeholder: 'Contoh: 14.00 - 15.30 WITA' },
                { key: 'Nama_Siswa', label: 'Nama Siswa', type: 'select', options: 'siswa' },
                { key: 'Kelas', label: 'Kelas', type: 'readonly' },
                { key: 'NISN', label: 'NISN', type: 'readonly' },
                { key: 'Alamat_Kunjungan', label: 'Alamat Faktual yang Didatangi', type: 'text' },
                { key: 'Pihak_Keluarga', label: 'Pihak Keluarga yang Ditemui', type: 'textarea', placeholder: 'Sebutkan nama dan hubungannya. Contoh: 1. Bpk Budi (Ayah), 2. Nenek Imah' },
                { key: 'Tujuan_Kunjungan', label: 'Tujuan / Alasan Kunjungan', type: 'textarea' },
                { key: 'Kondisi_Lingkungan', label: 'Kondisi Lingkungan & Keluarga (Observasi)', type: 'textarea' },
                { key: 'Hasil_Wawancara', label: 'Hasil Wawancara / Klarifikasi', type: 'textarea' },
                { key: 'Kesepakatan', label: 'Kesepakatan / Komitmen Bersama', type: 'textarea' },
                { key: 'Tindak_Lanjut', label: 'Tindak Lanjut Guru BK', type: 'textarea' },
                { key: 'Link_Dokumentasi', label: 'Link Dokumentasi / Foto Kunjungan', type: 'text', placeholder: 'Link Google Drive foto kunjungan (opsional)' },
                { key: 'Status_Kunjungan', label: 'Status', type: 'select', options: ['Selesai', 'Pemantauan Lanjutan', 'Panggil Orangtua ke Sekolah'] }
            ];
			
			// 13. Pelanggaran
			if(sheetName === '19_Catatan_Pelanggaran') {
				let opsiJenis = [];
				
				// JALUR TIKUS: Ekstrak Jenis Pelanggaran langsung dari data Bentuk Pelanggaran
				if (typeof metaData !== 'undefined' && metaData.bentukPelanggaran) {
					let semuaJenis = metaData.bentukPelanggaran.map(x => x.Jenis_Pelanggaran).filter(Boolean);
					opsiJenis = [...new Set(semuaJenis)]; // Buang nama yang dobel
				}

				if (opsiJenis.length === 0) opsiJenis = ['Data Sedang Dimuat (Atau Belum Deploy Ulang)'];

				return [
					{ key: 'Tanggal_Layanan', label: 'Tanggal Kejadian', type: 'date', required: true },
					{ key: 'Tahun_Ajar', label: 'Tahun Ajaran', type: 'select', options: 'tahunAjar' },
					{ key: 'Semester', label: 'Semester', type: 'select', options: ['Ganjil', 'Genap'], required: true },
					{ key: 'Nama_Siswa', label: 'Nama Siswa', type: 'select', options: 'siswa', required: true },
					{ key: 'Kelas', label: 'Kelas', type: 'readonly' },
					{ key: 'NISN', label: 'NISN', type: 'readonly' },
					{ key: 'Jenis_Pelanggaran', label: 'Jenis Pelanggaran', type: 'select', options: ['--- Pilih Jenis ---', ...opsiJenis], required: true },
					{ key: 'Bentuk_Pelanggaran', label: 'Bentuk Pelanggaran', type: 'select', options: ['--- Pilih Jenis Dulu ---'], required: true },
					{ key: 'Penjelasan_Pelanggaran', label: 'Penjelasan Pelanggaran', type: 'textarea', placeholder: 'Ceritakan detail pelanggarannya...', required: true },
					{ key: 'Tindak_Lanjut', label: 'Tindak Lanjut', type: 'textarea', placeholder: 'Contoh: Teguran lisan, pembinaan...' },
					{ key: 'Status_Pembinaan', label: 'Status', type: 'select', options: ['Selesai', 'Perlu Konseling Lanjutan', 'Panggil Orangtua ke Sekolah', 'Panggil Konsultasi', 'Kunjungan Rumah'], required: true }
				];
			}

            // 14. Prestasi
            if(sheetName === '20_Catatan_Prestasi') return [
                { key: 'Tanggal_Layanan', label: 'Tanggal Pencapaian', type: 'date' },
                { key: 'Tahun_Ajar', label: 'Tahun Ajaran', type: 'select', options: 'tahunAjar' },
                { key: 'Semester', label: 'Semester', type: 'select', options: ['Ganjil', 'Genap'] },
                { key: 'Nama_Siswa', label: 'Nama Siswa', type: 'select', options: 'siswa' },
                { key: 'Kelas', label: 'Kelas', type: 'readonly' },
                { key: 'NISN', label: 'NISN', type: 'readonly' },
                { key: 'Nama_Prestasi', label: 'Nama Prestasi / Lomba', type: 'text', placeholder: 'Contoh: Juara 1 Pidato, Peserta OSN...' },
                { key: 'Tingkat', label: 'Tingkat', type: 'select', options: ['Sekolah', 'Kabupaten/Kota', 'Provinsi', 'Nasional', 'Internasional'] },
                { key: 'Penyelenggara', label: 'Penyelenggara', type: 'text', placeholder: 'Contoh: Dinas Pendidikan Kota Makassar' },
                { key: 'Link_Sertifikat', label: 'Link Sertifikat / Dokumentasi', type: 'text', placeholder: 'Link Google Drive (Opsional)' }
            ];
			
			// 15. Layanan Kolaborasi
            if(sheetName === '21_Layanan_Kolaborasi') return [
                ...common,
                { key: 'Durasi', label: 'Durasi Waktu', type: 'text', placeholder: 'Contoh: 45 Menit / 1 Jam' },
                { key: 'Tempat', label: 'Tempat Kegiatan', type: 'text', placeholder: 'Contoh: Ruang BK / via Telepon' },
                { key: 'Komponen_Layanan', label: 'Komponen Layanan', type: 'select', options: komponenBK },
                { key: 'Bidang_Bimbingan', label: 'Bidang Bimbingan', type: 'select', options: bidangBK },
                { key: 'Nama_Siswa', label: 'Nama Siswa (Sasaran)', type: 'select', options: 'siswa' },
                { key: 'Kelas', label: 'Kelas', type: 'readonly' },
                { key: 'NISN', label: 'NISN', type: 'readonly' },
                { key: 'Pihak_Mitra', label: 'Pihak Mitra Kolaborasi', type: 'text', placeholder: 'Contoh: Wali Kelas, Guru Mapel, Orang Tua, Psikolog' },
                { key: 'Tujuan_Kolaborasi', label: 'Tujuan Kolaborasi', type: 'textarea' },
                { key: 'Topik_Bahasan', label: 'Topik / Fokus Bahasan', type: 'textarea' },
                { key: 'Pembagian_Peran', label: 'Pembagian Peran / Kesepakatan', type: 'textarea', placeholder: 'Tugas Guru BK: ... | Tugas Mitra: ...' },
                { key: 'Hasil_Kolaborasi', label: 'Hasil Kolaborasi', type: 'textarea' },
                { key: 'Tindak_Lanjut', label: 'Tindak Lanjut', type: 'textarea' },
                { key: 'Status_Kolaborasi', label: 'Status', type: 'select', options: ['Selesai', 'Proses Pemantauan', 'Perlu Rujukan'] }
            ];
			
			// 16. Layanan Lintas Kelas / Kelas Besar
            if(sheetName === '22_Layanan_Lintas_Kelas') return [
                { key: 'Tanggal_Kegiatan', label: 'Tanggal Kegiatan', type: 'date' },
                { key: 'Tahun_Ajar', label: 'Tahun Ajaran', type: 'select', options: 'tahunAjar' },
                { key: 'Semester', label: 'Semester', type: 'select', options: ['Ganjil', 'Genap'] },
                { key: 'Durasi', label: 'Durasi Waktu', type: 'text', placeholder: 'Contoh: 2 Jam Pelajaran / 90 Menit' },
                { key: 'Tempat', label: 'Tempat Kegiatan', type: 'text', placeholder: 'Contoh: Aula Sekolah, Lapangan, Ruang Serbaguna' },
                { key: 'Komponen_Layanan', label: 'Komponen Layanan', type: 'select', options: komponenBK },
                { key: 'Bidang_Bimbingan', label: 'Bidang Bimbingan', type: 'select', options: bidangBK },
                { key: 'Sasaran_Kelas', label: 'Sasaran Kelas Besar', type: 'text', placeholder: 'Contoh: Seluruh Kelas 9, atau 8A, 8B, 8C' },
                { key: 'Jumlah_Peserta', label: 'Estimasi Jumlah Peserta', type: 'number' },
                { key: 'Pemateri_Narasumber', label: 'Pemateri / Narasumber', type: 'text', placeholder: 'Contoh: Guru BK / BNN / Puskesmas' },
                { key: 'Topik_Tema_Kegiatan', label: 'Topik / Tema Kegiatan', type: 'text', placeholder: 'Contoh: Sosialisasi Anti Narkoba' },
                { key: 'Tujuan_Kegiatan', label: 'Tujuan Kegiatan', type: 'textarea' },
                { key: 'Metode_Layanan', label: 'Metode Layanan', type: 'text', placeholder: 'Contoh: Seminar, Ceramah, Talkshow, Outbound' },
                { key: 'Media_Alat', label: 'Media / Alat Pendukung', type: 'text', placeholder: 'Contoh: Proyektor, Sound System, PPT, Banner' },
                { key: 'Evaluasi_Proses', label: 'Evaluasi Proses', type: 'textarea', placeholder: 'Bagaimana jalannya acara dan antusiasme peserta...' },
                { key: 'Evaluasi_Hasil', label: 'Evaluasi Hasil', type: 'textarea', placeholder: 'Bagaimana pemahaman atau output yang dicapai peserta...' },
                { key: 'Tindak_Lanjut', label: 'Tindak Lanjut', type: 'textarea' },
                { key: 'Link_Dokumentasi', label: 'Link Dokumentasi (Drive/Foto)', type: 'text' },
                { key: 'Status_Pelaksanaan', label: 'Status Pelaksanaan', type: 'select', options: ['Selesai', 'Tertunda', 'Berjalan'] }
            ];
			
            return [];
        }
        function showForm(isEdit = false, id = null) {
            editMode = isEdit;
            editId = id;
            document.getElementById('form-header').innerText = isEdit ? `Edit Data` : `Input Data Baru`;
            document.getElementById('form-sub-header').innerText = currentTitle; // Tampilkan nama layanan
            
            const form = document.getElementById('dynamic-form');
            form.innerHTML = '';
            
            const fields = getFieldsConfig(currentSheet);
            let existingData = {};
            if(isEdit) existingData = activeDataList.find(x => x.ID_Unik === id) || {};
            
            fields.forEach((f, index) => {
                const div = document.createElement('div'); 
                
                // 🌟 LOGIKA LEBAR KOLOM
                const isFullWidth = f.type === 'textarea' || f.type === 'multi-select-siswa' || f.key.includes('Identifikasi') || f.key.includes('Masalah') || f.key.includes('Pelanggaran');
                
                div.className = `flex flex-col relative group transform transition-all duration-500 opacity-0 translate-y-4 ${isFullWidth ? 'md:col-span-2' : ''}`;
				div.style.zIndex = 100 - index;
                setTimeout(() => { div.classList.remove('opacity-0', 'translate-y-4'); }, 30 * index); // Animasi lebih cepat

                // 🌟 DESAIN LABEL 
                const label = document.createElement('label'); 
                let iconLabel = '<i class="fa-solid fa-cube text-blue-400"></i>';
                if(f.type === 'date') iconLabel = '<i class="fa-regular fa-calendar text-green-400"></i>';
                if(f.type === 'select' || f.type === 'multi-select-siswa') iconLabel = '<i class="fa-solid fa-list-ul text-purple-400"></i>';
                if(f.type === 'textarea') iconLabel = '<i class="fa-solid fa-align-left text-orange-400"></i>';
                
                label.className = "text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-2 ml-1 flex items-center gap-2"; 
                label.innerHTML = `${iconLabel} ${f.label}`;

                let input;
                const aktif = { Tahun_Ajar: metaData.sekolah?.tahun_ajar, Semester: metaData.sekolah?.semester };
                const val = isEdit ? (existingData[f.key] || '') : (f.value || aktif[f.key] || '');
                
                // 🌟 DESAIN KOTAK INPUT
                const baseClass = "w-full p-4 rounded-xl border border-gray-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800 text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-800 font-medium placeholder-gray-400 shadow-sm transition-all hover:border-blue-300 dark:hover:border-slate-500 group-hover:shadow-md";
                
                if (f.type === 'select') {
                    if (f.options === 'siswa') {
                        // 1. Buat Container Relatif
                        input = document.createElement('div');
                        input.className = "relative w-full";
                        
                        // 2. Buat Input Asli untuk mengetik nama
                        const actualInput = document.createElement('input');
                        actualInput.type = "text";
                        actualInput.name = f.key; // PENTING: Agar datanya terkirim saat disave
                        actualInput.className = baseClass;
                        actualInput.value = val;
                        actualInput.placeholder = "Ketik nama siswa..."; 
                        if(isEdit) actualInput.dataset.nisn = existingData.NISN || '';
                        actualInput.oninput = () => {
                            delete actualInput.dataset.nisn;
                            const n = document.getElementById('field-NISN');
                            if(f.key === 'Nama_Siswa' && n) n.value = '';
                        };
                        actualInput.autocomplete = "off"; // Matikan history browser biar bersih
                        
                        // 3. Buat Kotak Dropdown Melayang
                        const dropdown = document.createElement('div');
                        dropdown.className = "absolute z-50 w-full bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl mt-1 shadow-2xl max-h-48 overflow-y-auto hidden custom-scroll";
                        
                        input.appendChild(actualInput);
                        input.appendChild(dropdown);
                        
                        // 4. Logika Pencarian Langsung (Live Search)
                        actualInput.onkeyup = (e) => {
                            const keyword = e.target.value.toLowerCase();
                            dropdown.innerHTML = '';
                            
                            // Jika kosong, sembunyikan kotak pencarian
                            if(keyword === '') { 
                                dropdown.classList.add('hidden'); 
                                return; 
                            }
                            
                            // Cari kecocokan data dari metaData.siswa (Maksimal 10 nama)
                            const matches = metaData.siswa.filter(s => s.nama.toLowerCase().includes(keyword)).slice(0, 10);
                            
                            if(matches.length === 0) {
                                dropdown.innerHTML = `<div class="p-3 text-xs text-gray-500 dark:text-gray-400 text-center font-medium">Nama tidak ditemukan</div>`;
                                dropdown.classList.remove('hidden'); 
                                return;
                            }
                            
                            // Tampilkan hasil pencarian
                            matches.forEach(s => {
                                const opt = document.createElement('div');
                                opt.className = "p-2.5 hover:bg-blue-50 dark:hover:bg-slate-700 cursor-pointer text-sm border-b dark:border-slate-700/50 last:border-0 transition-colors";
                                opt.innerHTML = `<div class="font-bold dark:text-white text-slate-700">${escapeHtml(s.nama)}</div><div class="text-[10px] text-blue-500 font-medium mt-0.5">Kelas: ${escapeHtml(s.kelas)} · NISN: ${escapeHtml(s.nisn || '-')}</div>`;
                                
                                // Saat nama diklik
                                opt.onclick = () => {
                                    actualInput.value = s.nama;
                                    actualInput.dataset.nisn = s.nisn || '';
                                    dropdown.classList.add('hidden');
                                    // Panggil fungsi auto-fill kelas yang sudah mantap itu!
                                    if(f.key.includes('Nama_Siswa')) { 
                                        autoFillSiswa(s.nama, f.key, s.nisn); 
                                    }
                                };
                                dropdown.appendChild(opt);
                            });
                            dropdown.classList.remove('hidden');
                        };

                        // Tampilkan hasil terakhir jika form di-klik lagi
                        actualInput.onclick = () => {
                            actualInput.dispatchEvent(new Event('keyup'));
                        };

                        // Sembunyikan dropdown kalau layar di-klik di tempat lain
                        document.addEventListener('click', (e) => { 
                            if(!input.contains(e.target)) dropdown.classList.add('hidden'); 
                        });

                    } else {
                        input = document.createElement('select'); 
                        input.className = baseClass + " cursor-pointer appearance-none"; 
                        input.style.backgroundImage = `url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%236b7280' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='M6 8l4 4 4-4'/%3e%3c/svg%3e")`;
                        input.style.backgroundPosition = `right 1.2rem center`;
                        input.style.backgroundRepeat = `no-repeat`;
                        input.style.backgroundSize = `1.2em 1.2em`;

                        let opts = f.options || [];
                        if(typeof f.options === 'string') opts = metaData[f.options] || [];
                        input.innerHTML = `<option value="">-- Pilih ${f.label} --</option>` + opts.map(o => {
                            if(typeof o === 'object') return `<option value="${o.nama}" ${o.nama===val?'selected':''}>${o.nama} (${o.kelas})</option>`;
                            return `<option value="${o}" ${o===val?'selected':''}>${o === 'Orangtua' ? 'Orangtua/Wali' : o}</option>`;
                        }).join('');
                        if(f.key.includes('Nama_Siswa')) { input.onchange = (e) => autoFillSiswa(e.target.value, f.key); }
                    }
                } else if (f.type === 'textarea') {
                    input = document.createElement('textarea'); 
                    input.className = baseClass + " min-h-[120px] resize-y leading-relaxed"; 
                    input.rows = 3; input.value = val; 
                    input.placeholder = f.placeholder || `Ketikkan detail ${f.label.toLowerCase()} di sini...`;
                } else if (f.type === 'date') {
                    input = document.createElement('input'); 
                    input.type = 'date'; input.className = baseClass + " cursor-pointer";
                    if(val) { let d = new Date(val); if(!isNaN(d)) input.value = d.toISOString().split('T')[0]; }
				} else if (f.type === 'combobox') {
                    // 1. Container Relative
                    input = document.createElement('div');
                    input.className = "relative w-full";
                    
                    // 2. Input Asli (Bisa ketik & cari)
                    const actualInput = document.createElement('input');
                    actualInput.type = "text";
                    actualInput.name = f.key; 
                    actualInput.className = baseClass + " pr-10 cursor-text"; 
                    actualInput.value = val;
                    actualInput.placeholder = f.placeholder || `Ketik atau pilih ${f.label.toLowerCase()}...`; 
                    actualInput.autocomplete = "off";
                    
                    // 3. Ikon Panah Estetik
                    const iconDiv = document.createElement('div');
                    iconDiv.className = "absolute inset-y-0 right-0 flex items-center px-4 pointer-events-none text-gray-400";
                    iconDiv.innerHTML = `<i class="fa-solid fa-chevron-down"></i>`;
                    
                    // 4. Dropdown Menu Melayang
                    const dropdown = document.createElement('div');
                    dropdown.className = "absolute z-50 w-full bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl mt-1 shadow-2xl max-h-48 overflow-y-auto hidden custom-scroll";
                    
                    input.appendChild(actualInput);
                    input.appendChild(iconDiv);
                    input.appendChild(dropdown);
                    
                    // 5. Logika Filter Data dari Backend
                    let opts = [];
                    if(typeof f.options === 'string') opts = metaData[f.options] || [];
                    else opts = f.options || [];

                    const renderOpts = (keyword) => {
                        dropdown.innerHTML = '';
                        const matches = opts.filter(o => String(o).toLowerCase().includes(keyword.toLowerCase()));
                        
                        if(matches.length === 0) {
                            dropdown.innerHTML = `<div class="p-3 text-xs text-slate-500 text-center font-medium italic">Ketik untuk menambahkan data baru...</div>`;
                            return;
                        }
                        
                        matches.forEach(o => {
                            const optDiv = document.createElement('div');
                            optDiv.className = "p-3 hover:bg-blue-50 dark:hover:bg-slate-700 cursor-pointer text-sm border-b dark:border-slate-700/50 last:border-0 transition-colors font-semibold text-slate-700 dark:text-slate-200";
                            optDiv.innerText = o;
                            optDiv.onclick = () => {
                                actualInput.value = o;
                                dropdown.classList.add('hidden');
                            };
                            dropdown.appendChild(optDiv);
                        });
                    };

                    actualInput.onkeyup = (e) => { dropdown.classList.remove('hidden'); renderOpts(e.target.value); };
                    actualInput.onclick = () => { dropdown.classList.remove('hidden'); renderOpts(actualInput.value); };
                    document.addEventListener('click', (e) => { if(!input.contains(e.target)) dropdown.classList.add('hidden'); });
                } else if (f.type === 'multi-select-siswa') {
                    // Logic Multi-select persis seperti revisi 1
                    input = document.createElement('div');
                    input.className = "relative w-full";
                    
                    const hiddenInput = document.createElement('input');
                    hiddenInput.type = "hidden"; hiddenInput.name = f.key; hiddenInput.id = `field-${f.key}`; hiddenInput.value = val;
                    
                    const tagsContainer = document.createElement('div');
                    tagsContainer.className = baseClass + " min-h-[55px] flex flex-wrap gap-2 items-center p-2 cursor-text";
                    
                    const searchInput = document.createElement('input');
                    searchInput.type = "text"; searchInput.className = "flex-1 outline-none bg-transparent min-w-[150px] text-sm dark:text-white mt-1";
                    searchInput.placeholder = f.placeholder || "Ketik nama siswa...";
                    
                    const dropdown = document.createElement('div');
                    dropdown.className = "absolute z-50 w-full bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl mt-2 shadow-2xl max-h-48 overflow-y-auto hidden custom-scroll";
                    
                    tagsContainer.appendChild(searchInput);
                    input.appendChild(tagsContainer); input.appendChild(dropdown); input.appendChild(hiddenInput);
                    
                    let tagsArray = val ? val.split(',').map(t => t.trim()).filter(Boolean) : [];
                    const nisnInput = document.createElement('input');
                    nisnInput.type = 'hidden'; nisnInput.name = Siswa.MAJEMUK[f.key];
                    input.appendChild(nisnInput);
                    const nisnLama = String((isEdit && existingData[nisnInput.name]) || '').split(',');
                    let nisnArray = tagsArray.map((t, i) => {
                        if(nisnLama[i] && nisnLama[i] !== '-') return nisnLama[i];
                        const s = Siswa.temukan({ nama: t.split('(')[0].trim(), kelas: (t.match(/\(([^)]*)\)/) || [])[1] });
                        return (s && s.nisn) || '-';
                    });
                    
                    const renderTags = () => {
                        Array.from(tagsContainer.children).forEach(child => { if(child !== searchInput) tagsContainer.removeChild(child); });
                        tagsArray.forEach((tag, index) => {
                            const tagEl = document.createElement('span');
                            tagEl.className = "bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-xs px-2.5 py-1.5 rounded-lg flex items-center gap-2 border border-blue-200 dark:border-blue-800 shadow-sm font-semibold";
                            tagEl.innerHTML = `<span>${tag} · ${nisnArray[index]}</span> <i class="fa-solid fa-xmark cursor-pointer hover:text-red-500 transition-colors"></i>`;
                            tagEl.querySelector('i').onclick = (e) => { e.stopPropagation(); tagsArray.splice(index, 1); nisnArray.splice(index, 1); renderTags(); };
                            tagsContainer.insertBefore(tagEl, searchInput);
                        });
                        hiddenInput.value = tagsArray.join(', ');
                        nisnInput.value = nisnArray.join(',');
                    };

                    tagsContainer.onclick = () => searchInput.focus();
                    searchInput.onkeyup = (e) => {
                        const keyword = e.target.value.toLowerCase();
                        dropdown.innerHTML = '';
                        if(!keyword) { dropdown.classList.add('hidden'); return; }
                        
                        const matches = metaData.siswa.filter(s => s.nama.toLowerCase().includes(keyword)).slice(0, 10);
                        if(matches.length === 0) {
                            dropdown.innerHTML = `<div class="p-3 text-xs text-gray-500 dark:text-gray-400 text-center">Nama tidak ditemukan</div>`;
                            dropdown.classList.remove('hidden'); return;
                        }
                        
                        matches.forEach(s => {
                            const opt = document.createElement('div');
                            opt.className = "p-2.5 hover:bg-blue-50 dark:hover:bg-slate-700 cursor-pointer text-sm border-b dark:border-slate-700/50 last:border-0 transition-colors";
                            opt.innerHTML = `<div class="font-bold dark:text-white text-slate-700">${escapeHtml(s.nama)}</div><div class="text-[10px] text-blue-500 font-medium mt-0.5">Kelas: ${escapeHtml(s.kelas)} · NISN: ${escapeHtml(s.nisn || '-')}</div>`;
                            opt.onclick = () => {
                                const finalName = `${s.nama} (${s.kelas})`;
                                const nisn = String(s.nisn || '-');
                                if(!tagsArray.some((t, i) => t === finalName && nisnArray[i] === nisn)) { tagsArray.push(finalName); nisnArray.push(nisn); }
                                else showToast('Siswa sudah ada di grup!', 'error');
                                searchInput.value = ''; dropdown.classList.add('hidden'); renderTags(); searchInput.focus();
                            };
                            dropdown.appendChild(opt);
                        });
                        dropdown.classList.remove('hidden');
                    };
                    document.addEventListener('click', (e) => { if(!input.contains(e.target)) dropdown.classList.add('hidden'); });
                    renderTags();
                } else {
                    input = document.createElement('input'); 
                    input.type = f.type || 'text'; 
                    input.className = baseClass + (f.type === 'readonly' ? " bg-slate-100 dark:bg-slate-700/50 text-slate-500 cursor-not-allowed border-dashed" : ""); 
                    input.value = val; 
                    if(f.type === 'readonly') input.readOnly = true; 
                    input.placeholder = f.placeholder || `Masukkan ${f.label.toLowerCase()}...`;
                }
                
                input.name = f.key; input.id = `field-${f.key}`;
                div.appendChild(label); 
                div.appendChild(input);
                
                // 🔎 Preview teks penuh untuk dropdown yang isinya bisa panjang (Pelanggaran)
                if (f.type === 'select' && f.key.includes('Pelanggaran')) {
                    const preview = document.createElement('p');
                    preview.className = "text-xs text-slate-500 dark:text-slate-400 mt-1.5 ml-1 leading-relaxed";
                    preview.id = `preview-${f.key}`;
                    preview.innerText = val || '';
                    div.appendChild(preview);

                    input.addEventListener('change', () => { preview.innerText = input.value; });
                }
                
				// 🎤 AUTO-INJECT MIC (Hanya untuk tipe text dan textarea)
                if (f.type === 'text' || f.type === 'textarea' || f.type === 'number') {
                    const micBtn = document.createElement('button');
                    micBtn.type = "button";
                    micBtn.id = `btn-mic-${f.key}`;
                    // Posisi mic di kanan bawah isian agar estetik
                    micBtn.className = "absolute right-3 bottom-3 text-slate-400 hover:text-blue-500 transition-all z-20 p-1";
                    micBtn.innerHTML = '<i class="fa-solid fa-microphone"></i>';
                    micBtn.title = "Dikte Suara (Jarvis Mode)";
                    micBtn.onclick = () => startDictation(f.key);
                    div.appendChild(micBtn);
                    
                    // Beri padding kanan sedikit agar teks tidak tertabrak ikon mic
                    input.classList.add('pr-10');
                }
				
                // 🌟 TOMBOL AI MELAYANG ESTETIK
                const btnContainer = document.createElement('div');
                btnContainer.className = "flex gap-2 absolute right-2 -top-1 z-10"; 

                const aiTargets = ['Pendekatan', 'Teknik_Konseling', 'Alternatif_Pemecahan', 'Hasil', 'Tindak_Lanjut', 'Hasil_Rujukan', 'Hasil_Kesepakatan', 'Bentuk_Advokasi', 'Hasil_Advokasi', 'Hasil_Konsultasi', 'Capaian_Layanan', 'Evaluasi_Tindak_Lanjut'];
                if(aiTargets.includes(f.key)) {
                    const aiBtn = document.createElement('button');
                    aiBtn.type = "button"; aiBtn.id = `btn-ai-${f.key}`;
                    aiBtn.className = "flex items-center gap-1.5 text-[10px] font-bold text-white bg-gradient-to-r from-purple-500 to-indigo-500 hover:from-purple-600 hover:to-indigo-600 px-2.5 py-1 rounded-lg shadow-md transition-all btn-press ring-4 ring-slate-50 dark:ring-slate-900";
                    aiBtn.innerHTML = `<i class="fa-solid fa-wand-magic-sparkles"></i> AI Asisten`;
                    aiBtn.onclick = () => generateAIDraft(f.key);
                    btnContainer.appendChild(aiBtn);
                }

                const aiRewriters = ['Identifikasi_Masalah', 'Penjelasan_Masalah', 'Penyebab_Masalah', 'Tujuan_Layanan', 'Eksperientasi_Awal', 'Identifikasi', 'Analisis', 'Generalisasi', 'Topik_Layanan', 'Uraian_Topik', 'Deskripsi_Kasus', 'Alasan_Rujukan', 'Pokok_Masalah', 'Kronologi_Masalah', 'Bentuk_Advokasi', 'Deskripsi_Kegiatan'];
                if(aiRewriters.includes(f.key)) {
                    const rewriteBtn = document.createElement('button');
                    rewriteBtn.type = "button"; rewriteBtn.id = `btn-rewrite-${f.key}`;
                    rewriteBtn.className = "flex items-center gap-1.5 text-[10px] font-bold text-slate-700 bg-gradient-to-r from-amber-300 to-yellow-400 hover:from-amber-400 hover:to-yellow-500 px-2.5 py-1 rounded-lg shadow-md transition-all btn-press ring-4 ring-slate-50 dark:ring-slate-900";
                    rewriteBtn.innerHTML = `<i class="fa-solid fa-pen-nib"></i> Rapihkan`;
                    rewriteBtn.onclick = () => rewriteTextAI(f.key);
                    btnContainer.appendChild(rewriteBtn);
                }

                if(btnContainer.children.length > 0) {
                    div.appendChild(btnContainer);
                    if(f.type === 'textarea') input.classList.add('pt-6');
                }
                
                form.appendChild(div);
            });
			
			// --- PERBAIKAN: TAMPILKAN BENTUK PELANGGARAN SESUAI DATA TERSIMPAN SAAT EDIT ---
            if (isEdit && currentSheet === '19_Catatan_Pelanggaran') {
                // Jenis lama yang sudah dihapus dari master tetap tampil saat mengedit
					const fieldJenis = document.querySelector('[name="Jenis_Pelanggaran"]');
					const jenisLama = existingData['Jenis_Pelanggaran'] || '';
					if (fieldJenis && jenisLama) {
						if (!Array.from(fieldJenis.options).some(o => o.value === jenisLama)) fieldJenis.add(new Option(jenisLama, jenisLama));
						fieldJenis.value = jenisLama;
					}
					const fieldBentuk = document.querySelector('[name="Bentuk_Pelanggaran"]');
                const nilaiLama = existingData['Bentuk_Pelanggaran'] || '';
                if (fieldBentuk && nilaiLama) {
                    let opsiAda = Array.from(fieldBentuk.options).some(o => o.value === nilaiLama);
                    if (!opsiAda) {
                        const opt = document.createElement('option');
                        opt.value = nilaiLama;
                        opt.textContent = nilaiLama;
                        fieldBentuk.appendChild(opt);
                    }
                    fieldBentuk.value = nilaiLama;
                }
            }
            
            // LOGIKA NAVIGASI HALAMAN PENUH
            // Sembunyikan halaman tabel layanan, tampilkan form
            document.getElementById('page-service').classList.add('hide');
            document.getElementById('page-form').classList.remove('hide');

            // --- EKSEKUSI PEMULIHAN DRAFT JIKA BUKAN MODE EDIT ---
            if (!isEdit && typeof window.restoreOfflineDrafts === 'function') {
                setTimeout(window.restoreOfflineDrafts, 100); 
            }
        }

        function closeForm() { 
            // Sembunyikan form, kembalikan ke halaman tabel layanan
            document.getElementById('page-form').classList.add('hide'); 
            document.getElementById('page-service').classList.remove('hide');
        }
        // GANTI FUNCTION autoFillSiswa YANG LAMA DENGAN INI
		function autoFillSiswa(nama, fieldKey, nisn) {
			// 1. Cari data siswa di metadata
			const s = Siswa.pilih(nama, nisn);
			if(!s) return;

			// 2. Tentukan target kolom Kelas berdasarkan siapa yang dipilih
			let targetKelasId = 'field-Kelas'; // Default (untuk layanan individu dll)
			let targetNisnId = 'field-NISN';

			if (fieldKey === 'Nama_Siswa_1') {
				targetKelasId = 'field-Kelas_1'; // Target khusus Mediasi Pihak 1
			} else if (fieldKey === 'Nama_Siswa_2') {
				targetKelasId = 'field-Kelas_2'; // Target khusus Mediasi Pihak 2
			}

			// 3. Isi Nilainya jika elemennya ada di form
			const elKelas = document.getElementById(targetKelasId);
			if(elKelas) elKelas.value = s.kelas;

			const elNisn = document.getElementById(targetNisnId);
			if(elNisn) elNisn.value = s.nisn;
		}
		// --- FITUR PREMIUM: GENERATE AI DRAFT ---
        async function generateAIDraft(targetField) {
            // 1. Kumpulkan konteks masalah dari form yang sedang diisi
            let contextText = "";
            const formElements = document.getElementById('dynamic-form').elements;
            for(let el of formElements) {
                // Cari kolom yang mengandung kata kunci masalah/topik
                if((el.name.includes('Masalah') || el.name.includes('Topik') || el.name.includes('Alasan') || el.name.includes('Kronologi') || el.name.includes('Deskripsi')) && el.value.trim() !== "") {
                    contextText += `${el.name.replace(/_/g, ' ')}: ${el.value}\n`;
                }
            }

            if(!contextText) {
                Swal.fire("Tunggu Dulu", "Tuliskan dulu Identifikasi Masalah / Kronologi / Topiknya di atas, agar AI paham apa yang harus diselesaikan.", "warning");
                return;
            }

            const targetEl = document.getElementById(`field-${targetField}`);
            const btnEl = document.getElementById(`btn-ai-${targetField}`);
            
            // 2. Ubah UI tombol jadi status Loading
            const originalBtnText = btnEl.innerHTML;
            btnEl.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> AI Sedang Berpikir...`;
            btnEl.disabled = true;
            targetEl.value = "Meminta petunjuk AI...";

            try {
                // 3. Tembak ke Backend dengan Prompt Khusus
                let finalPrompt = contextText;
                
                // Jika yang diklik adalah Pendekatan atau Teknik, ubah AI jadi Psikolog Ahli
                if (targetField === 'Pendekatan') {
                    finalPrompt = `TUGAS: Bertindaklah sebagai Ahli Psikologi / Konselor Senior.\nBerdasarkan masalah siswa berikut:\n"${contextText}"\n\nSebutkan 1 PENDEKATAN KONSELING (Contoh: CBT, Realita, SFBT, dll) yang paling tepat untuk masalah ini, dan berikan alasan singkatnya (maksimal 2 kalimat). Jawab langsung ke intinya tanpa salam.`;
                } else if (targetField === 'Teknik_Konseling') {
                    // Cek apakah kolom Pendekatan sudah diisi sebelumnya
                    const pendekatanEl = document.getElementById('field-Pendekatan');
                    const pendekatanTerpilih = (pendekatanEl && pendekatanEl.value.trim() !== '') ? pendekatanEl.value : 'Belum ditentukan (Pilihkan yang paling cocok)';
                    
                    finalPrompt = `TUGAS: Bertindaklah sebagai Ahli Psikologi / Konselor Senior.\nBerdasarkan masalah siswa berikut:\n"${contextText}"\n\nPERHATIAN: Pendekatan konseling yang digunakan adalah "${pendekatanTerpilih}".\n\nSebutkan 1 TEKNIK KONSELING spesifik yang BERSUMBER DARI PENDEKATAN TERSEBUT yang relevan untuk mengatasi masalah ini. Jelaskan cara singkat penerapannya (maksimal 2 kalimat). Jawab langsung ke intinya tanpa salam.`;
                }

                const payload = { action: 'askAI', prompt: finalPrompt, targetField: targetField };
                const res = await apiCall(payload, 'POST', payload);
                
                if(res && res.status === 'success') {
                    // 4. Efek mengetik elegan (Typing effect)
                    targetEl.value = "";
                    let i = 0;
                    const txt = res.data;
                    const speed = 15; // Kecepatan ketik (ms)
                    
                    function typeWriter() {
                        if (i < txt.length) {
                            targetEl.value += txt.charAt(i);
                            i++;
                            targetEl.scrollTop = targetEl.scrollHeight; // Auto-scroll ke bawah saat ngetik
                            setTimeout(typeWriter, speed);
                        } else {
                            btnEl.innerHTML = `<i class="fa-solid fa-check"></i> Selesai`;
                            setTimeout(() => { btnEl.innerHTML = originalBtnText; btnEl.disabled = false; }, 2000);
                        }
                    }
                    typeWriter();
                } else {
                    targetEl.value = "";
                    tampilkanPesanErrorAI(res?.message);
                    btnEl.innerHTML = originalBtnText;
                    btnEl.disabled = false;
                }
            } catch(e) {
                targetEl.value = "";
                tampilkanPesanErrorAI("Koneksi ke AI gagal. Cek internet.");
                btnEl.innerHTML = originalBtnText;
                btnEl.disabled = false;
            }
        }
		
		// --- FITUR BARU: AI PENYIHIR BAHASA (REWRITER) ---
        async function rewriteTextAI(targetField) {
            const targetEl = document.getElementById(`field-${targetField}`);
            const btnEl = document.getElementById(`btn-rewrite-${targetField}`);
            const rawText = targetEl.value.trim();

            // Cek apakah Bapak sudah mengetik sesuatu
            if(rawText.length < 5) {
                Swal.fire("Ketik Dulu", "Ketikkan dulu inti masalahnya (minimal beberapa kata), biar AI punya bahan untuk dirapihkan bahasanya.", "warning");
                return;
            }

            const originalBtnText = btnEl.innerHTML;
            btnEl.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Menyihir Bahasa...`;
            btnEl.disabled = true;

            try {
                // Kita "selipkan" instruksi tambahan di prompt agar backend Bapak paham ini tugas merapihkan teks
                const specialPrompt = `TOLONG PERBAIKI, RAPIHKAN, DAN FORMALKAN catatan mentah berikut menjadi kalimat baku laporan administrasi Bimbingan Konseling yang profesional, empatik, dan mudah dipahami. \n\nCatatan Mentah Guru BK: "${rawText}"`;
                
                const payload = { action: 'askAI', prompt: specialPrompt, targetField: targetField };
                const res = await apiCall(payload, 'POST', payload);
                
                if(res && res.status === 'success') {
                    targetEl.value = ""; // Kosongkan yang lama
                    let i = 0;
                    const txt = res.data;
                    const speed = 10; 
                    
                    // Efek mengetik otomatis
                    function typeWriter() {
                        if (i < txt.length) {
                            targetEl.value += txt.charAt(i);
                            i++;
                            targetEl.scrollTop = targetEl.scrollHeight;
                            setTimeout(typeWriter, speed);
                        } else {
                            btnEl.innerHTML = `<i class="fa-solid fa-check text-green-700"></i> Selesai`;
                            setTimeout(() => { btnEl.innerHTML = originalBtnText; btnEl.disabled = false; }, 2000);
                        }
                    }
                    typeWriter();
                } else {
                    tampilkanPesanErrorAI("Sirkuit AI terputus. Cek internet Anda.");
                    btnEl.innerHTML = originalBtnText;
                    btnEl.disabled = false;
                }
            } catch(e) {
                Swal.fire("Error", "Sirkuit AI terputus. Cek internet Anda.", "error");
                btnEl.innerHTML = originalBtnText;
                btnEl.disabled = false;
            }
        }
		
		// --- JARVIS MODE: SPEECH TO TEXT ENGINE ---
        function startDictation(fieldId) {
            const btn = document.getElementById(`btn-mic-${fieldId}`);
            const input = document.getElementById(`field-${fieldId}`);
            
            // Cek apakah browser mendukung Speech Recognition
            window.SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
            
            if (!window.SpeechRecognition) {
                showToast("Maaf, Browser Anda tidak mendukung perintah suara.", "error");
                return;
            }

            const recognition = new SpeechRecognition();
            recognition.lang = 'id-ID'; // Set Bahasa Indonesia
            recognition.interimResults = false;

            // Efek Visual saat merekam
            btn.classList.add('animate-pulse', 'text-red-500', 'scale-125');
            btn.innerHTML = '<i class="fa-solid fa-microphone-lines"></i>';
            showToast("Sistem Mendengarkan... Silakan bicara.", "info");

            recognition.start();

            recognition.onresult = (event) => {
                const transcript = event.results[0][0].transcript;
                // Masukkan hasil suara ke input/textarea (ditambah spasi jika sudah ada teks)
                input.value = input.value ? input.value + " " + transcript : transcript;
                showToast("Suara berhasil direkam!", "success");
            };

            recognition.onerror = (event) => {
                console.error("Speech error:", event.error);
                showToast("Gagal merekam: " + event.error, "error");
            };

            recognition.onend = () => {
                btn.classList.remove('animate-pulse', 'text-red-500', 'scale-125');
                btn.innerHTML = '<i class="fa-solid fa-microphone"></i>';
            };
        }
		
        // --- LOGIKA SIMPAN DATA DENGAN LOADING ---
		async function handleSave(e) {
			e.preventDefault();

			// 1. TAMPILKAN LOADING SEBELUM PROSES MULAI
			document.getElementById('loading').classList.remove('hide');

			try {
				// Ambil Data dari Form
				const formData = new FormData(document.getElementById('dynamic-form'));
				const dataObj = {};
				
				formData.forEach((value, key) => dataObj[key] = value);
				dataObj['Created_By'] = currentUser.username;
				if(currentSheet === '10_Konsultasi') {
					const nisn = dataObj['dyn_' + dataObj.Status_Konsulti + '_NISN'];
					dataObj.NISN = nisn && nisn !== '-' ? nisn : '';
				}

				// Auto-Fill Tanggal jika kosong
				if(!dataObj['Tanggal_Layanan'] && !dataObj['Tanggal'] && !dataObj['Tanggal_Kegiatan']) {
					const d = new Date().toISOString().split('T')[0];
					if(currentSheet.includes('Klasikal')) dataObj['Tanggal'] = d; 
					else if(currentSheet.includes('Dukungan')) dataObj['Tanggal_Kegiatan'] = d; 
					else dataObj['Tanggal_Layanan'] = d;
				}

				// Siapkan Payload
				const payload = { 
					action: editMode ? 'updateData' : 'saveData', 
					sheetName: currentSheet, 
					values: dataObj, 
					id: editId,
					username: currentUser.username 
				};

				// 2. KIRIM KE BACKEND (Proses Tunggu)
				const res = await apiCall(payload, 'POST', payload);

				// 3. CEK HASIL
                if(res && res.status === 'success') { 
                    
                    // --- BERSIHKAN DRAFT KARENA SUDAH AMAN DI SERVER ---
                    Object.keys(localStorage).forEach(key => {
                        if (key.startsWith('draft_')) localStorage.removeItem(key);
                    });

                    // 🌟 Alert Mewah Simpan/Edit
                    Swal.fire({
                        icon: 'success',
                        iconColor: '#10b981',
                        title: `<span class="text-2xl font-bold dark:text-white text-slate-800">${editMode ? 'Pembaruan Berhasil!' : 'Tersimpan!'}</span>`,
                        html: `<p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Data layanan <strong>${currentTitle}</strong> telah tercatat di server.</p>`,
                        showConfirmButton: false,
                        timer: 2500,
                        customClass: { popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl shadow-2xl' }
                    });
                    
                    closeForm(); 
                    cachedAllServices = null; 
                    await openService(currentSheet, currentTitle); 
                } else { 
                    Swal.fire({
                        icon: 'error',
                        title: '<span class="text-xl font-bold dark:text-white text-slate-800">Oops! Gagal</span>',
                        html: `<p class="text-sm text-slate-500 dark:text-slate-400">${res?.message || "Terjadi kesalahan saat menyinkronkan data."}</p>`,
                        confirmButtonText: 'Tutup',
                        buttonsStyling: false,
                        customClass: { 
                            popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl shadow-2xl',
                            confirmButton: 'px-8 py-2.5 bg-slate-800 dark:bg-slate-700 text-white font-bold rounded-xl shadow-md mt-4 btn-press'
                        }
                    }); 
                }

			} catch (error) {
				console.error(error);
				Swal.fire("Error", "Gagal menghubungi server.", "error");
			} finally {
				// 4. SEMBUNYIKAN LOADING (Wajib dijalankan, sukses ataupun gagal)
				document.getElementById('loading').classList.add('hide');
			}
		}
        async function deleteItem(id) {
            // 🌟 Alert Mewah Konfirmasi Hapus
            const confirm = await Swal.fire({ 
                title: '<span class="text-2xl font-bold dark:text-white text-slate-800">Hapus Riwayat?</span>', 
                html: '<div class="mt-2 text-sm text-slate-500 dark:text-slate-400"><p>Data yang dihapus akan musnah dari sistem.</p><p class="mt-1 font-semibold text-red-500">Tindakan ini tidak bisa dibatalkan!</p></div>', 
                icon: 'warning', 
                iconColor: '#ef4444',
                showCancelButton: true, 
                confirmButtonText: '<i class="fa-solid fa-trash-can mr-2"></i>Ya, Musnahkan', 
                cancelButtonText: 'Batal',
                buttonsStyling: false,
                customClass: {
                    popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl shadow-2xl',
                    confirmButton: 'px-6 py-3 bg-gradient-to-r from-red-600 to-rose-600 text-white font-bold rounded-xl shadow-lg shadow-red-500/30 transition-all hover:-translate-y-1 mx-2 btn-press',
                    cancelButton: 'px-6 py-3 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold rounded-xl transition-all hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 mx-2 btn-press'
                }
            });
            
            if(confirm.isConfirmed) {
                // Tampilkan Loading Animasi
                Swal.fire({
                    title: '<span class="text-lg font-bold dark:text-white text-slate-800">Melenyapkan Data...</span>',
                    html: '<p class="text-sm text-slate-500">Menyinkronkan dengan database pusat.</p>',
                    allowOutsideClick: false,
                    didOpen: () => { Swal.showLoading(); },
                    customClass: { popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl shadow-xl' }
                });

                const payload = { action: 'deleteData', sheetName: currentSheet, id: id, username: currentUser.username };
                const res = await apiCall(payload, 'POST', payload);
                
                if(res.status === 'success') { 
                    // 🌟 Alert Mewah Sukses Hapus
                    Swal.fire({
                        icon: 'success',
                        title: '<span class="text-xl font-bold dark:text-white text-slate-800">Dilenyapkan!</span>',
                        html: '<p class="text-sm text-slate-500 dark:text-slate-400">Data tersebut sudah tidak ada lagi di sistem.</p>',
                        showConfirmButton: false,
                        timer: 2000,
                        customClass: { popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl shadow-2xl' }
                    });
                    
                    cachedAllServices = null;
                    openService(currentSheet, currentTitle); 
                } else { 
                    Swal.fire({
                        icon: 'error',
                        title: '<span class="text-xl font-bold dark:text-white text-slate-800">Gagal</span>',
                        text: res.message,
                        customClass: { popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl shadow-2xl' }
                    }); 
                }
            }
        }
		
		// --- FITUR PREMIUM: GENERATE PDF PROFIL PSIKOLOGIS SISWA ---
        async function printStudentProfile(historyData, studentName, tahunAjar = 'Semua', siswa = null) {
            showToast("Menyiapkan Dokumen Profil...", "info");
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [215.9, 330.2] }); // F4
            
            // 1. BUAT KOP SURAT (Murni dari Backend)
            const s = metaData.sekolah || {};
            const pageWidth = doc.internal.pageSize.getWidth();
            const centerX = pageWidth / 2;
            doc.setFont(SUPERAPP_FONT, "normal");
            
            // Memanggil data logo yang sudah diperbaiki di backend
            const urlKiri = s.logo_kiri || s.logo_url || ""; 
            const urlKanan = s.logo_kanan || ""; 
            
            if (urlKiri) { 
                const imgData = await getBase64FromUrl(urlKiri); 
                if (imgData) doc.addImage(imgData, 'PNG', 10, 10, 25, 25); 
            }
            if (urlKanan) { 
                const imgData2 = await getBase64FromUrl(urlKanan); 
                if (imgData2) doc.addImage(imgData2, 'PNG', pageWidth - 35, 10, 25, 25); 
            }
            
            let currentY = 15;
            currentY = window.SUPERAPP_KOP(doc, s, centerX);
            doc.setLineWidth(0.8); doc.line(10, currentY, pageWidth - 10, currentY); 
            doc.setLineWidth(0.3); doc.line(10, currentY + 1.2, pageWidth - 10, currentY + 1.2);
            
            // 2. JUDUL DOKUMEN & BIODATA SISWA (Semua Font Times & Model Kotak Simpel)
            currentY += 15;
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(14); // note+++ Ubah helvetica jadi times
            doc.text("LAPORAN PROFIL & RIWAYAT LAYANAN SISWA", centerX, currentY, { align: 'center' });
            
            currentY += 8; // Jarak dari judul ke kotak biodata
            
            // note+++ 1. CARI DATA & TERJEMAHKAN GENDER
            let kelasSiswa = '-';
            let jkSiswa = '-';
            if (metaData && metaData.siswa) {
                const dataSiswa = siswa || Siswa.dariLabel(studentName);
                if (dataSiswa) {
                    kelasSiswa = dataSiswa.kelas || '-';
                    
                    // Logika otomatis L/P menjadi Laki-laki/Perempuan
                    let genderRaw = (dataSiswa.kelamin || dataSiswa.Jenis_Kelamin || '-').toUpperCase();
                    if (genderRaw.startsWith('L')) {
                        jkSiswa = 'Laki-laki';
                    } else if (genderRaw.startsWith('P')) {
                        jkSiswa = 'Perempuan';
                    } else {
                        jkSiswa = genderRaw; // Jika isinya sudah lengkap atau format lain
                    }
                }
            }

            // note+++ 2. Membuat kotak biodata tetap sama seperti sebelumnya
            doc.autoTable({
                startY: currentY,
                body: [
                    ['Nama Siswa', studentName],
                    ['NISN', (siswa && siswa.nisn) || '-'],
                    ['Kelas', kelasSiswa],
                    ['Jenis Kelamin', jkSiswa], // Sekarang akan muncul teks lengkap
                    ['Tahun Ajaran', tahunAjar === 'Semua' ? 'Semua Tahun Ajaran' : tahunAjar],
                    ['Total Kasus', `${historyData.length} Riwayat Layanan`],
                    ...(Siswa.ringkas(historyData) ? [['Rincian Konsultasi', Siswa.ringkas(historyData)]] : []),
                    ['Tanggal Cetak', tglCetak()]
                ],
                theme: 'grid',
                styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 2.5, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                columnStyles: { 
                    0: { cellWidth: 40, fontStyle: 'bold', fillColor: [245, 245, 245] }, 
                    1: { cellWidth: 'auto', fillColor: 255 } 
                },
                margin: { left: 15, right: 15 }
            });

            // 3. TABEL RIWAYAT
            currentY = doc.lastAutoTable.finalY + 10; // Mengatur posisi Y awal tabel riwayat agar pas di bawah kotak biodata
            const tableData = historyData.map((h, i) => {
                const tgl = new Date(h._date).toLocaleDateString('id-ID', {day: '2-digit', month: 'short', year: 'numeric'});
                const layanan = h._type.label;
                // Mengambil deskripsi dari berbagai kemungkinan nama kolom di berbagai sheet, termasuk 4 layanan baru
				const detail = h['Uraian_Topik'] || // <-- Tambahan khusus Konsultasi
                               h['Topik_Layanan'] || 
                               h['Identifikasi_Masalah'] || 
                               h['Deskripsi_Kasus'] || 
                               h['Pokok_Masalah'] || 
                               h['Deskripsi_Peristiwa'] || 
                               h['Tujuan_Kunjungan'] || 
                               h['Bentuk_Pelanggaran'] || 
                               h['Nama_Prestasi'] || 
                               h['Topik_Bahasan'] || '-';

                const hasil = h['Hasil_Konsultasi'] || // <-- Tambahan khusus Konsultasi
                              h['Hasil'] || 
                              h['Hasil_Keputusan'] || 
                              h['Hasil_Kesepakatan'] || 
                              h['Tindak_Lanjut'] || 
                              h['Tafsiran_Analisis'] || 
                              h['Status_Pembinaan'] || 
                              h['Hasil_Kolaborasi'] || 
                              h['Status_Kolaborasi'] || '-';
                              
                return [i+1, tgl, layanan, detail, hasil];
            });

            // note+++ Kolom No/Tanggal/Jenis Layanan lebar tetap (10+25+35=70), sisanya
            // dibagi RATA dan EKSPLISIT antara Deskripsi/Masalah & Hasil/Tindak Lanjut,
            // supaya keduanya sama lebar (dulu 'auto' bikin kolom Deskripsi menyempit
            // mengikuti panjang teksnya sendiri, bukan menyesuaikan kolom Hasil).
            const pageWidthRiwayat = doc.internal.pageSize.getWidth();
            const marginRiwayat = 15;
            const lebarTetapRiwayat = 14 + 25 + 35; // No + Tanggal + Jenis Layanan
            const sisaLebarRiwayat = pageWidthRiwayat - (marginRiwayat * 2) - lebarTetapRiwayat;
            const lebarKolomDeskripsiHasil = sisaLebarRiwayat / 2;

            doc.autoTable({
                startY: currentY,
                head: [['No', 'Tanggal', 'Jenis Layanan', 'Deskripsi / Masalah', 'Hasil / Tindak Lanjut']],
                body: tableData,
                theme: 'grid',
                // Perubahan 1: Tambahkan textColor: 0 agar hitam pekat
                styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 3, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                // Perubahan 2: Samakan warna header dengan cetakan rekap/jurnal (Abu-abu, teks hitam tebal)
                headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold', halign: 'center', valign: 'middle' },
                columnStyles: { 0: {cellWidth: 14, halign: 'center'}, 1: {cellWidth: 25}, 2: {cellWidth: 35}, 3: {cellWidth: lebarKolomDeskripsiHasil, halign: 'left'}, 4: {cellWidth: lebarKolomDeskripsiHasil, halign: 'left'} },
                margin: { left: marginRiwayat, right: marginRiwayat }
            });

            // 4. TANDA TANGAN GURU BK
            let finalY = doc.lastAutoTable.finalY + 20;

            // note+++ Cegah blok tanda tangan terpotong: kalau sisa ruang di halaman
            // tidak cukup (butuh sekitar 35mm: tanggal+jabatan+jarak+nama+garis+NIP),
            // pindah ke halaman baru dulu baru gambar tanda tangannya.
            const pageHeightRiwayat = doc.internal.pageSize.getHeight();
            const tinggiBlokTtd = 35;
            const marginBawahRiwayat = 20;
            if (finalY + tinggiBlokTtd > pageHeightRiwayat - marginBawahRiwayat) {
                doc.addPage();
                finalY = 30;
            }
            
            doc.setFont(SUPERAPP_FONT, "normal");
            doc.setFontSize(11); // Kunci ukuran 11 untuk tanggal dan jabatan
            doc.text(`${SUPERAPP_KOTA()}, ${tglCetak()}`, doc.internal.pageSize.getWidth() / 2, finalY, { align: 'center' });
            doc.text("Guru Bimbingan Konseling", doc.internal.pageSize.getWidth() / 2, finalY + 5, { align: 'center' });
            
            finalY += 25;
            
            doc.setFont(SUPERAPP_FONT, "bold"); 
            doc.setFontSize(11); // note+++ KUNCI LAGI UKURAN 11 UNTUK NAMA (Agar tidak membengkak saat di-bold)
            doc.text(currentUser.nama, doc.internal.pageSize.getWidth() / 2, finalY, { align: 'center' });
            
            // Garis bawah nama
            const textWidth = doc.getTextWidth(currentUser.nama);
            doc.setLineWidth(0.2); 
            doc.line(doc.internal.pageSize.getWidth() / 2 - (textWidth / 2), finalY + 1, doc.internal.pageSize.getWidth() / 2 + (textWidth / 2), finalY + 1);
            
            doc.setFont(SUPERAPP_FONT, "normal"); 
            doc.setFontSize(11); // note+++ KUNCI LAGI UKURAN 11 UNTUK NIP
            doc.text(`${SUPERAPP_NOID(currentUser.status_id, currentUser.nip || '-')}`, doc.internal.pageSize.getWidth() / 2, finalY + 5, { align: 'center' });

            // OUTPUT PDF
            try { 
                const blob = doc.output('blob'); 
                const blobURL = URL.createObjectURL(blob); 
                window.open(blobURL, '_blank'); 
            } catch (e) { 
                doc.save(`Profil_${studentName}.pdf`); 
            }
        }
		
		// --- 🔮 FITUR DEWA: AI FORECASTER (PREDIKSI TREN MASALAH) ---
        async function runAiForecast() {
            if(!cachedAllServices) {
                Swal.fire("Tunggu", "Data sedang disinkronkan, silakan tunggu sebentar...", "info");
                return;
            }

            // 1. Kumpulkan data mentah untuk bahan ramalan AI
            // note+++ Diperluas: dulu cuma cek 4 nama kolom (Identifikasi_Masalah, Deskripsi_Kasus,
            // Pokok_Masalah, Uraian_Topik) sehingga 11 dari 16 menu layanan selalu kosong/terlewat.
            // Sekarang tiap sheet punya daftar kolom kandidat sendiri sesuai field aslinya di showForm().
            const forecastFieldMap = {
                '7_Layanan_Individu':      ['Identifikasi_Masalah', 'Penjelasan_Masalah'],
                '8_Layanan_Kelompok':      ['Identifikasi_Masalah', 'Penyebab_Masalah'],
                '9_Bimbingan_Kelompok':    ['Topik_Layanan', 'Tujuan_Layanan'],
                '10_Konsultasi':           ['Uraian_Topik', 'Hasil_Konsultasi'],
                '11_Layanan_Klasikal':     ['Topik_Layanan', 'Tujuan_Layanan'],
                '12_Konferensi_Kasus':     ['Deskripsi_Kasus', 'Hasil_Keputusan'],
                '13_Alih_Tangan_Kasus':    ['Alasan_Rujukan'],
                '14_Mediasi':              ['Pokok_Masalah'],
                '15_Advokasi':             ['Kronologi_Masalah', 'Bentuk_Advokasi'],
                '16_Dukungan_Sistem':      ['Deskripsi_Kegiatan'],
                '17_Catatan_Anekdot':      ['Deskripsi_Peristiwa', 'Tafsiran_Analisis'],
                '18_Kunjungan_Rumah':      ['Tujuan_Kunjungan', 'Kondisi_Lingkungan', 'Hasil_Wawancara'],
                '19_Catatan_Pelanggaran':  ['Penjelasan_Pelanggaran'],
                '20_Catatan_Prestasi':     ['Nama_Prestasi'],
                '21_Layanan_Kolaborasi':   ['Topik_Bahasan', 'Tujuan_Kolaborasi'],
                '22_Layanan_Lintas_Kelas': ['Topik_Tema_Kegiatan', 'Tujuan_Kegiatan']
            };
            // Fallback umum kalau nama sheet baru/tak dikenal, tetap coba kolom-kolom lama
            const fallbackFields = ['Identifikasi_Masalah', 'Deskripsi_Kasus', 'Pokok_Masalah', 'Uraian_Topik', 'Deskripsi_Kegiatan'];

            let rawDataSummary = "";
            for (const [sheet, data] of Object.entries(cachedAllServices)) {
                // Kegiatan Non-BK bukan data masalah siswa, tidak relevan utk forecast
                if (sheet === '26_Kegiatan_NonBK') continue;
                if(data.length > 0) {
                    const fields = forecastFieldMap[sheet] || fallbackFields;
                    let blok = "";
                    data.forEach(item => {
                        const txt = fields.map(f => item[f]).find(v => v && String(v).trim()) || "";
                        if(txt) blok += `- ${txt}\n`;
                    });
                    if(blok) rawDataSummary += `--- Layanan ${sheet} ---\n${blok}`;
                }
            }

            if(!rawDataSummary) {
                Swal.fire("Kosong", "Belum ada data layanan yang cukup untuk dianalisis AI.", "warning");
                return;
            }

            // 2. Tampilkan Loading Mewah
            Swal.fire({
                title: 'AI Sobat BK Sedang Bekerja...',
                html: 'AI sedang menganalisis pola masalah siswa dan menyusun strategi pencegahan...',
                allowOutsideClick: false,
                didOpen: () => { Swal.showLoading(); }
            });

            try {
                // 3. Siapkan Prompt "Peramal" yang sangat spesifik
                const forecastPrompt = `
                    TUGAS: Analisis Data Historis BK ini dan jadilah peramal preventif.
                    DATA: \n${rawDataSummary}\n
                    INSTRUKSI:
                    1. Identifikasi 3 Tren Masalah Tersembunyi (misal: "Bullying Verbal meningkat di kelas 8").
                    2. Prediksi apa yang akan terjadi bulan depan jika tidak diintervensi.
                    3. Berikan 2 Saran Tindakan Preventif (Bimbingan Klasikal/Sosialisasi).
                    
                    Gunakan gaya bahasa profesional, tajam, dan waspada. Jawab langsung ke poinnya tanpa salam.
                `;

                // 4. Tembak ke Backend Action 'askAI'
                const payload = { action: 'askAI', prompt: forecastPrompt, targetField: 'AI Forecaster Report' };
                const res = await apiCall(payload, 'POST', payload);

                if(res && res.status === 'success') {
                    Swal.close();
                    
                    // 5. Tampilkan hasil ramalan dalam modal yang sangat mewah
                    Swal.fire({
                        title: '<span class="text-indigo-600">Laporan Prediksi Tren BK</span>',
                        html: `
                            <div class="text-left text-sm leading-relaxed p-2 space-y-4 max-h-[60vh] overflow-y-auto custom-scroll">
                                ${res.data.replace(/\n/g, '<br>')}
                            </div>
                            <p class="mt-4 text-[10px] text-gray-400 italic font-light text-center border-t pt-2">Note: Analisis ini berdasarkan pola data historis yang tersimpan di sistem.</p>
                        `,
                        icon: 'info',
                        width: '600px',
                        confirmButtonText: 'Siap, Saya Akan Antisipasi!',
                        confirmButtonColor: '#4f46e5'
                    });
                } else {
                    Swal.close();
                    tampilkanPesanErrorAI(res?.message);
                }
            } catch (err) {
                Swal.close();
                tampilkanPesanErrorAI(err.message);
            }
        }
		
        function editItem(id) { showForm(true, id); }
        function showAbout() {
            Swal.fire({
                html: `
                    <div class="relative overflow-hidden p-2">
                        <div class="absolute -top-10 -left-10 w-32 h-32 bg-blue-500/10 rounded-full blur-2xl pointer-events-none"></div>
                        <div class="absolute -bottom-10 -right-10 w-32 h-32 bg-purple-500/10 rounded-full blur-2xl pointer-events-none"></div>
                        
                        <div class="relative z-10 flex flex-col items-center text-center">
                            <div class="w-20 h-20 bg-white dark:bg-slate-800 rounded-3xl shadow-xl flex items-center justify-center mb-5 border border-slate-100 dark:border-slate-700 p-2">
                                <img data-identitas-src="logo" src="" class="w-full h-full object-contain drop-shadow-md" alt="Logo">
                            </div>
                            
                            <h2 class="text-3xl font-black tracking-tight dark:text-white text-slate-800 mb-1">
                                SIAP-BK <span class="text-transparent bg-clip-text bg-gradient-to-r from-blue-500 to-purple-600">PRO</span>
                            </h2>
                            <div class="inline-block px-4 py-1 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 text-[10px] font-extrabold tracking-widest rounded-full mb-5 border border-blue-100 dark:border-blue-800">
                                MAPPAGURU ONLINE &bull; BUILD 2026
                            </div>
                            
                            <p class="text-sm text-slate-500 dark:text-slate-400 mb-6 px-2 leading-relaxed">
                                Sistem Informasi Administrasi & Pelayanan Bimbingan Konseling <strong class="text-slate-700 dark:text-slate-200" data-identitas="nama"></strong>.
                            </p>

                            <div class="grid grid-cols-2 gap-3 w-full text-left mb-8">
                                <div class="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-100 dark:border-slate-700 shadow-sm hover:-translate-y-1 transition-transform">
                                    <div class="w-8 h-8 rounded-full bg-purple-100 dark:bg-purple-900/40 flex items-center justify-center mb-3">
                                        <i class="fa-solid fa-wand-magic-sparkles text-purple-600 dark:text-purple-400 text-sm"></i>
                                    </div>
                                    <h4 class="text-xs font-bold dark:text-white text-slate-800">AI Analytics</h4>
                                    <p class="text-[10px] text-slate-500 mt-1 leading-tight">Prediksi Tren & Smart Insight</p>
                                </div>
                                <div class="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-100 dark:border-slate-700 shadow-sm hover:-translate-y-1 transition-transform">
                                    <div class="w-8 h-8 rounded-full bg-red-100 dark:bg-red-900/40 flex items-center justify-center mb-3">
                                        <i class="fa-solid fa-file-pdf text-red-600 dark:text-red-400 text-sm"></i>
                                    </div>
                                    <h4 class="text-xs font-bold dark:text-white text-slate-800">Pro Reports</h4>
                                    <p class="text-[10px] text-slate-500 mt-1 leading-tight">Cetak PDF & Validasi QR</p>
                                </div>
                                <div class="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-100 dark:border-slate-700 shadow-sm hover:-translate-y-1 transition-transform">
                                    <div class="w-8 h-8 rounded-full bg-green-100 dark:bg-green-900/40 flex items-center justify-center mb-3">
                                        <i class="fa-solid fa-cloud text-green-600 dark:text-green-400 text-sm"></i>
                                    </div>
                                    <h4 class="text-xs font-bold dark:text-white text-slate-800">Cloud Sync</h4>
                                    <p class="text-[10px] text-slate-500 mt-1 leading-tight">Google Sheets Database</p>
                                </div>
                                <div class="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-100 dark:border-slate-700 shadow-sm hover:-translate-y-1 transition-transform">
                                    <div class="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center mb-3">
                                        <i class="fa-solid fa-shield-halved text-blue-600 dark:text-blue-400 text-sm"></i>
                                    </div>
                                    <h4 class="text-xs font-bold dark:text-white text-slate-800">Secure Data</h4>
                                    <p class="text-[10px] text-slate-500 mt-1 leading-tight">Encrypted Traffic System</p>
                                </div>
                            </div>
                            
                            <div class="w-full pt-4">
                                <p class="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1.5">
                                    Developed with <i class="fa-solid fa-heart text-red-500 animate-pulse"></i> by 
                                    <span class="font-bold text-slate-800 dark:text-white">Muhammad Hasratul</span>
                                </p>
                            </div>
                        </div>
                    </div>
                `,
                showConfirmButton: true,
                confirmButtonText: '<i class="fa-solid fa-check mr-2"></i> Tutup',
                confirmButtonColor: '#4f46e5',
                customClass: {
                    popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 shadow-2xl',
                    htmlContainer: 'p-2 m-0',
                    confirmButton: 'rounded-xl font-bold shadow-lg shadow-indigo-500/30 w-[80%] mx-auto mb-4 hover:scale-105 transition-transform'
                },
                width: '450px',
                padding: '1rem'
            });
        }
		
		// =========================================================================
        // FITUR PREMIUM: GENERATOR JURNAL BULANAN MAGIC
        // =========================================================================

        function openJurnalGenerator() {
            if(!cachedAllServices) {
                Swal.fire("Data Belum Siap", "Sistem sedang mengumpulkan data dari cloud, mohon tunggu sebentar lalu klik lagi.", "info");
                return;
            }

            Swal.fire({
                title: '<span class="text-emerald-600 dark:text-emerald-400 font-black tracking-wide">PENGATURAN JURNAL</span>',
                html: `
					<div class="text-left mt-4">
						<div class="bg-blue-50 dark:bg-blue-900/30 p-3 rounded-xl mb-4 border border-blue-100 dark:border-blue-800 flex gap-3 items-start">
							<i class="fa-solid fa-wand-magic-sparkles text-blue-500 mt-0.5"></i>
							<p class="text-xs text-blue-700 dark:text-blue-300 leading-relaxed">Sistem akan otomatis menyatukan dan mengurutkan data dari 10 jenis layanan berdasarkan rentang waktu yang Anda pilih.</p>
						</div>
						<div class="flex flex-col gap-4">
							<div>
								<label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Tahun Ajaran</label>
								<select id="jurnal-tahun-ajar" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-emerald-500 shadow-sm outline-none cursor-pointer">
									<option value="Semua">-- Semua Tahun Ajaran --</option>
									${(metaData.tahunAjar || []).map(t => `<option value="${t}" ${t === (metaData.sekolah?.tahun_ajar || '') ? 'selected' : ''}>${t}</option>`).join('')}
								</select>
							</div>
							<div>
								<label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Mulai Tanggal</label>
								<input type="date" id="jurnal-start" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-emerald-500 shadow-sm outline-none">
							</div>
							<div>
								<label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Sampai Tanggal</label>
								<input type="date" id="jurnal-end" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-emerald-500 shadow-sm outline-none">
							</div>
						</div>
					</div>
				`,
                icon: 'none',
                showCancelButton: true,
                confirmButtonText: '<i class="fa-solid fa-gears mr-2"></i> Buat Laporan',
                cancelButtonText: 'Batal',
                buttonsStyling: false,
                customClass: {
                    popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl shadow-2xl',
                    confirmButton: 'px-6 py-3 bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-bold rounded-xl shadow-lg hover:-translate-y-1 transition-all mx-2 btn-press',
                    cancelButton: 'px-6 py-3 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-300 dark:hover:bg-slate-700 transition-all mx-2 btn-press'
                },
                preConfirm: () => {
					const s = document.getElementById('jurnal-start').value;
					const e = document.getElementById('jurnal-end').value;
					const ta = document.getElementById('jurnal-tahun-ajar').value;
					if (!s || !e) { Swal.showValidationMessage('Tentukan rentang tanggalnya, sahabat!'); return false; }
					return { start: s, end: e, tahunAjar: ta };
				}
            }).then((result) => {
                if (result.isConfirmed) processJurnalData(result.value.start, result.value.end, result.value.tahunAjar);
            });
        }

        async function processJurnalData(startDateStr, endDateStr, tahunAjar = 'Semua') {
            Swal.fire({ title: 'Menjahit Dokumen...', html: 'Menyatukan data dan merapihkan tabel Jurnal.', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

            let allData = [];
            const startDate = new Date(startDateStr); startDate.setHours(0,0,0,0);
            const endDate = new Date(endDateStr); endDate.setHours(23,59,59,999);

            const sheetLabels = {
                '7_Layanan_Individu': 'Konseling Individu', '8_Layanan_Kelompok': 'Konseling Kelompok', 
                '9_Bimbingan_Kelompok': 'Bim. Kelompok', '10_Konsultasi': 'Konsultasi', 
                '11_Layanan_Klasikal': 'Bim. Klasikal', '12_Konferensi_Kasus': 'Konferensi Kasus',
                '13_Alih_Tangan_Kasus': 'Alih Tangan Kasus', '14_Mediasi': 'Mediasi',
                '15_Advokasi': 'Advokasi', '16_Dukungan_Sistem': 'Dukungan Sistem','17_Catatan_Anekdot': 'Catatan Anekdot','18_Kunjungan_Rumah': 'Kunjungan Rumah',
                '21_Layanan_Kolaborasi': 'Kolaborasi', '22_Layanan_Lintas_Kelas': 'Lintas Kelas', '26_Kegiatan_NonBK': 'Tugas Tambahan Guru BK'
            };

            // Menyedot data dari semua sheet di memori cache
            for(const [sheet, data] of Object.entries(cachedAllServices)) {
                // BLOKIR PELANGGARAN & PRESTASI AGAR TIDAK MASUK JURNAL
                if (sheet === '19_Catatan_Pelanggaran' || sheet === '20_Catatan_Prestasi') continue;
                data.forEach(item => {
                    const dateVal = item['Tanggal_Layanan'] || item['Tanggal'] || item['Tanggal_Kegiatan'];
					// Filter Tahun Ajaran
					if (tahunAjar !== 'Semua' && item['Tahun_Ajar'] !== tahunAjar) return;
                    if(!dateVal) return;
                    const itemDate = new Date(dateVal);
                    
                    if (itemDate >= startDate && itemDate <= endDate) {
                        // Mencari kecocokan variabel target sasaran
                        let sasaran, displaySasaran;
                        if (sheet === '14_Mediasi') {
                            // Format multi-siswa: tampilkan Pihak 1 & Pihak 2 terpisah baris
                            const p1 = item['Nama_Siswa_1'] || 'Pihak 1';
                            const p2 = item['Nama_Siswa_2'] || 'Pihak 2';
                            displaySasaran = `P1: ${p1}\nP2: ${p2}`;
                            sasaran = displaySasaran;
                        } else {
                            sasaran = item['Nama_Siswa'] || item['Nama_Siswa_1'] || item['Anggota_Kelompok_Siswa'] || item['Nama_Konsulti'] || item['Sasaran_Layanan'] || item['Pihak_Terlibat'] || item['Nama_Kegiatan'] || '-';
                            let kelas = item['Kelas'] || item['Kelas_1'] || '';
                            displaySasaran = (kelas && sasaran !== '-') ? `${sasaran}\n(Kls: ${kelas})` : sasaran;
                        }
                        
                        // Mencari kecocokan variabel inti laporan
                        let uraian = item['Topik_Layanan'] || item['Identifikasi_Masalah'] || item['Deskripsi_Kasus'] || item['Pokok_Masalah'] || item['Uraian_Topik'] || item['Deskripsi_Kegiatan'] || item['Deskripsi_Peristiwa'] || item['Tujuan_Kunjungan'] || item['Bentuk_Pelanggaran'] || item['Nama_Prestasi'] || item['Topik_Bahasan'] ||'-';
                        
                        // Mencari status / hasil akhir
                        let status = "";
                        if (sheet === '16_Dukungan_Sistem') {
                            const penyelenggara = item['Penyelenggara'] || '-';
                            const peran = item['Peran_GuruBK'] || '-';
                            status = `Penyelenggara: ${penyelenggara}\nPeran: ${peran}`;
                        } else if (sheet === '26_Kegiatan_NonBK') {
                            uraian = `Jenis: ${item['Jenis_Kegiatan'] || '-'}\n\n${item['Deskripsi_Kegiatan'] || '-'}`;
                            status = `Peran/Tugas: ${item['Peran_Tugas'] || '-'}`;
                        } else if (sheet === '21_Layanan_Kolaborasi') {
                            // Khusus Kolaborasi: Gabung Topik & Hasil ke Uraian, Status pakai Status Kolaborasi
                            uraian = `Topik: ${item['Topik_Bahasan'] || '-'}\n\nHasil: ${item['Hasil_Kolaborasi'] || '-'}`;
                            status = item['Status_Kolaborasi'] || 'Terlaksana';
						} else if (sheet === '22_Layanan_Lintas_Kelas') {
                            displaySasaran = item['Sasaran_Kelas'] || '-';
                            uraian = `Tema: ${item['Topik_Tema_Kegiatan'] || '-'}\n\nEv. Proses: ${item['Evaluasi_Proses'] || '-'}\nEv. Hasil: ${item['Evaluasi_Hasil'] || '-'}`;
                            status = item['Status_Pelaksanaan'] || 'Terlaksana';
						} else if (sheet === '19_Catatan_Pelanggaran') {
                            // Khusus Pelanggaran: Gabung Jenis, Bentuk & Penjelasan
                            uraian = `Jenis: ${item['Jenis_Pelanggaran'] || '-'}\nBentuk: ${item['Bentuk_Pelanggaran'] || '-'}\nPenjelasan: ${item['Penjelasan_Pelanggaran'] || '-'}`;
                            status = item['Status_Pembinaan'] || '-';
                        } else if (sheet === '20_Catatan_Prestasi') {
                            // Khusus Prestasi
                            uraian = `Prestasi: ${item['Nama_Prestasi'] || '-'}\nTingkat: ${item['Tingkat'] || '-'}\nPenyelenggara: ${item['Penyelenggara'] || '-'}`;
                            status = "Tercatat (Selesai)";
                        } else {
                            status = item['Status_Konseling'] || item['Status_Proses'] || item['Status_Mediasi'] || item['Status_Advokasi'] || item['Status_Rujukan'] || item['Hasil_Kegiatan'] || item['Hasil_Kolaborasi'] || item['Status_Kolaborasi'] || 'Terlaksana';
                        }

                        allData.push({
                            _date: itemDate,
                            tanggalFormatted: formatTanggalIndo(dateVal),
                            layanan: sheetLabels[sheet],
                            sasaran: displaySasaran,
                            uraian: uraian,
                            status: status
                        });
                    }
                });
            }

            // Urutkan dari tanggal paling lama ke terbaru
            allData.sort((a, b) => a._date - b._date);

            if(allData.length === 0) {
                Swal.fire("Nihil", "Tidak ada layanan tercatat pada rentang tanggal tersebut.", "warning");
                return;
            }

            await printJurnalPDF(allData, startDateStr, endDateStr, tahunAjar);
            Swal.close();
        }

        async function printJurnalPDF(data, sDateStr, eDateStr, tahunAjar = 'Semua') {
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [330.2, 215.9] }); // Kertas F4 Landscape
            const s = metaData.sekolah || {};
            const pageWidth = doc.internal.pageSize.getWidth();
            const centerX = pageWidth / 2;

            // 1. KOP SURAT (EDISI ANTI-TINDIH ALAMAT)
            doc.setFont(SUPERAPP_FONT, "normal");
            const urlKiri = s.logo_kiri || ""; 
            const urlKanan = s.logo_kanan || ""; 
            
            // Render Logo Kiri
            if (urlKiri) { 
                const imgData = await getBase64FromUrl(urlKiri); 
                if (imgData) doc.addImage(imgData, 'PNG', 15, 10, 25, 25); 
            }
            // Render Logo Kanan
            if (urlKanan) { 
                const imgData2 = await getBase64FromUrl(urlKanan); 
                if (imgData2) doc.addImage(imgData2, 'PNG', pageWidth - 40, 10, 25, 25); 
            }
            
            let currentY = 15;
            currentY = window.SUPERAPP_KOP(doc, s, centerX);
            doc.setLineWidth(0.8); doc.line(15, currentY, pageWidth - 15, currentY); 
            doc.setLineWidth(0.3); doc.line(15, currentY + 1.2, pageWidth - 15, currentY + 1.2);

            // 2. JUDUL JURNAL
            currentY += 12;
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(13);
            doc.text("LAPORAN JURNAL KEGIATAN LAYANAN BIMBINGAN DAN KONSELING", centerX, currentY, { align: 'center' });
            
            // Tambahan Tahun Ajaran
            const tahunAjarText = tahunAjar === 'Semua' 
				? `TAHUN AJARAN: SEMUA TAHUN AJARAN` 
				: `TAHUN AJARAN ${tahunAjar}`;
            currentY += 6;
            doc.setFontSize(11);
            doc.text(tahunAjarText, centerX, currentY, { align: 'center' });

            const d1 = new Date(sDateStr).toLocaleDateString('id-ID', {day: 'numeric', month: 'long', year: 'numeric'});
            const d2 = new Date(eDateStr).toLocaleDateString('id-ID', {day: 'numeric', month: 'long', year: 'numeric'});
            currentY += 6;
            doc.setFont(SUPERAPP_FONT, "italic"); doc.setFontSize(11);
            doc.text(`Periode: ${d1} s.d. ${d2}`, centerX, currentY, { align: 'center' });

            // 3. TABEL ISI JURNAL
            const tableBody = data.map((d, i) => [ i + 1, d.tanggalFormatted, d.layanan, d.sasaran, d.uraian, d.status ]);
            
            doc.autoTable({
                startY: currentY + 6,
                head: [['No', 'Hari, Tanggal', 'Jenis Layanan', 'Sasaran / Terlibat', 'Uraian Kegiatan / Topik Bahasan', 'Status / Keterangan']],
                body: tableBody,
                theme: 'grid',
                styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                headStyles: { fillColor: [220, 220, 220], fontStyle: 'bold', halign: 'center', valign: 'middle' },
                columnStyles: { 
                        0: { cellWidth: 10, halign: 'center' }, // Kolom No
                        1: { cellWidth: 35, halign: 'center' }, // Kolom Hari / Tanggal (CENTER)
						2: { cellWidth: 45, halign: 'center' }, // Kolom Jenis Layanan (CENTER)
                        3: { cellWidth: 40, halign: 'center' },                   // Kolom Nama Siswa
                        4: { cellWidth: 'auto', halign: 'center' }, // Kolom Uraian Kegiatan (Justify)
                        5: { cellWidth: 30, halign: 'center' }  // Kolom Sasaran / Keterangan (CENTER)
                    },
                margin: { left: 15, right: 15, bottom: 20 }
            });

            // 3b. RINGKASAN GRAFIK KEGIATAN (halaman tersendiri setelah tabel; tabel tidak berubah)
            let yAkhirRingkasan = null;
            try {
                if (data.length > 0) {
                    doc.addPage([330.2, 215.9], 'landscape');
                    const WJ = pageWidth - 30;
                    let yJ = 20;
                    doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(13); doc.setTextColor(0, 0, 0);
                    doc.text("RINGKASAN KEGIATAN LAYANAN BIMBINGAN DAN KONSELING", centerX, yJ, { align: 'center' });
                    yJ += 10;
                    const hariUnik = new Set(data.map(d => d._date.toDateString())).size;
                    const hitungJenis = {};
                    data.forEach(d => { hitungJenis[d.layanan] = (hitungJenis[d.layanan] || 0) + 1; });
                    const urutJenis = Object.entries(hitungJenis).sort((a, b) => b[1] - a[1]);
                    yJ += bkgKartu(doc, 15, yJ, WJ, [['Total Kegiatan', data.length], ['Jenis Layanan', urutJenis.length], ['Hari Pelaksanaan', hariUnik], ['Layanan Terbanyak', urutJenis[0] ? urutJenis[0][0] : '-']]);
                    yJ += 6;
                    const tKiri = bkgBatangH(doc, 15, yJ, WJ * 0.48, 'Jumlah Kegiatan per Jenis Layanan', urutJenis.slice(0, 12));
                    const tKanan = bkgBatangV(doc, 15 + WJ * 0.53, yJ, WJ * 0.47, 55, 'Tren Kegiatan per Bulan', bkgBulan(data.map(d => d._date)));
                    yAkhirRingkasan = yJ + Math.max(tKiri, tKanan);
                }
            } catch (eGrafikJur) { console.warn('Ringkasan grafik jurnal gagal digambar:', eGrafikJur); yAkhirRingkasan = null; }

            // 4. TANDA TANGAN KEPSEK & GURU BK
            let finalY = (yAkhirRingkasan !== null ? yAkhirRingkasan : doc.lastAutoTable.finalY) + 20;
            if(finalY > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); finalY = 30; }

            doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(11);
            const namaKepsek = (s.kepsek) ? s.kepsek : "..............................";
            const nipKepsek = (s.nip_kepsek) ? s.nip_kepsek : "..................";

            doc.text("Mengetahui,", centerX - 80, finalY, { align: 'center' });
            doc.text(SUPERAPP_JABATAN(metaData.sekolah), centerX - 80, finalY + 5, { align: 'center' });
            doc.text(`${SUPERAPP_KOTA()}, ${tglCetak()}`, centerX + 80, finalY, { align: 'center' });
            doc.text("Guru Bimbingan Konseling", centerX + 80, finalY + 5, { align: 'center' });
            
            finalY += 25;
            doc.setFont(SUPERAPP_FONT, "bold"); 
            doc.text(namaKepsek, centerX - 80, finalY, { align: 'center' });
            doc.text(currentUser.nama, centerX + 80, finalY, { align: 'center' });
            
            doc.setFont(SUPERAPP_FONT, "normal"); 
            doc.text(`${SUPERAPP_NOID((metaData.sekolah || {}).status_kepsek, nipKepsek)}`, centerX - 80, finalY + 5, { align: 'center' });
            doc.text(`${SUPERAPP_NOID(currentUser.status_id, currentUser.nip || '-')}`, centerX + 80, finalY + 5, { align: 'center' });

            // OUTPUT DOKUMEN
            try { 
                const blob = doc.output('blob'); 
                window.open(URL.createObjectURL(blob), '_blank'); 
            } catch (e) { 
                doc.save(`Jurnal_Bulanan_BK.pdf`); 
            }
        }
		
		// =========================================================================
        // FITUR PREMIUM: LAPORAN STATISTIK EKSEKUTIF
        // =========================================================================
        
        function openLaporanStatistik() {
            if(!cachedAllServices) {
                Swal.fire("Data Belum Siap", "Sistem sedang mensinkronkan data, tunggu sebentar lalu klik lagi.", "info");
                return;
            }

            Swal.fire({
                title: '<span class="text-purple-600 dark:text-purple-400 font-black tracking-wide">STATISTIK KINERJA</span>',
                html: `
					<div class="text-left mt-4 space-y-4">
						<div class="bg-purple-50 dark:bg-purple-900/30 p-3 rounded-xl mb-2 border border-purple-100 dark:border-purple-800 flex gap-3 items-start">
							<i class="fa-solid fa-wand-magic-sparkles text-purple-500 mt-0.5"></i>
							<p class="text-xs text-purple-700 dark:text-purple-300 leading-relaxed">Pilih parameter untuk menghasilkan Laporan Eksekutif. Jika rentang tanggal dikosongkan, AI akan membaca semua waktu pada semester tersebut.</p>
						</div>
						<div>
							<label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Tahun Ajaran</label>
							<select id="stat-tahun-ajar" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-purple-500 shadow-sm outline-none cursor-pointer">
								<option value="Semua">-- Semua Tahun Ajaran --</option>
								${(metaData.tahunAjar || []).map(t => `<option value="${t}" ${t === (metaData.sekolah?.tahun_ajar || '') ? 'selected' : ''}>${t}</option>`).join('')}
							</select>
						</div>
						<div>
							<label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Filter Semester</label>
							<select id="stat-semester" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-purple-500 shadow-sm outline-none cursor-pointer">
								<option value="Semua">-- Semua Semester --</option>
								<option value="Ganjil">Semester Ganjil</option>
								<option value="Genap">Semester Genap</option>
							</select>
						</div>
						<div class="flex gap-2">
							<div class="flex-1">
								<label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Dari Tgl (Opsional)</label>
								<input type="date" id="stat-start" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-purple-500 shadow-sm outline-none">
							</div>
							<div class="flex-1">
								<label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Sampai (Opsional)</label>
								<input type="date" id="stat-end" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-purple-500 shadow-sm outline-none">
							</div>
						</div>
					</div>
				`,
                icon: 'none',
                showCancelButton: true,
                confirmButtonText: '<i class="fa-solid fa-print mr-2"></i> Cetak Dokumen',
                cancelButtonText: 'Batal',
                buttonsStyling: false,
                customClass: {
                    popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl shadow-2xl',
                    confirmButton: 'px-6 py-3 bg-gradient-to-r from-purple-500 to-indigo-600 text-white font-bold rounded-xl shadow-lg hover:-translate-y-1 transition-all mx-2 btn-press',
                    cancelButton: 'px-6 py-3 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-300 dark:hover:bg-slate-700 transition-all mx-2 btn-press'
                },
                preConfirm: () => {
				return {
					tahunAjar: document.getElementById('stat-tahun-ajar').value,
					semester: document.getElementById('stat-semester').value,
					start: document.getElementById('stat-start').value,
					end: document.getElementById('stat-end').value
				}
			}
            }).then((res) => {
                if (res.isConfirmed) processLaporanStatistik(res.value);
            });
        }

        async function processLaporanStatistik(filters) {
            Swal.fire({ title: 'Menyusun Laporan...', html: 'Menganalisis data, memisahkan pelanggaran & prestasi, serta memilah demografi...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

            // 1. Inisialisasi Semua Kategori
            let countLayanan = {};
            const bulanan = Array(12).fill(0);
            let countBidang = { 'Pribadi': 0, 'Sosial': 0, 'Belajar': 0, 'Karir': 0, 'Pribadi Sosial': 0 };
            let countKomponen = Object.fromEntries((metaData.komponen?.length ? metaData.komponen : ['Layanan Dasar', 'Layanan Peminatan', 'Layanan Responsif', 'Dukungan Sistem']).map(k => [k, 0]));
            let studentsMap = {}; 
            let classMap = {};
            let countGender = { 'Laki-laki': 0, 'Perempuan': 0 };

            // Penampung khusus Bagian D (Pelanggaran & Prestasi)
            let countJenisPel = {};
            let countBentukPel = {};
            let listPelanggaran = [];
            let countTingkatPres = {};
            let listPrestasi = [];

            // Inisialisasi Kelas agar semua kelas tampil (baca dari database siswa)
            if (metaData && metaData.siswa) {
                metaData.siswa.forEach(s => {
                    let c = s.kelas ? String(s.kelas).replace(/\s+/g, '').toUpperCase() : '';
                    if (c && c !== '-' && c !== 'NULL') {
                        classMap[c] = 0; 
                    }
                });
            }

            const startDate = filters.start ? new Date(filters.start).setHours(0,0,0,0) : null;
            const endDate = filters.end ? new Date(filters.end).setHours(23,59,59,999) : null;

            const sheetLabels = {
                '7_Layanan_Individu': 'Konseling Individu', '8_Layanan_Kelompok': 'Konseling Kelompok', 
                '9_Bimbingan_Kelompok': 'Bim. Kelompok', '10_Konsultasi': 'Konsultasi', 
                '11_Layanan_Klasikal': 'Bim. Klasikal', '12_Konferensi_Kasus': 'Konferensi Kasus',
                '13_Alih_Tangan_Kasus': 'Alih Tangan Kasus', '14_Mediasi': 'Mediasi',
                '15_Advokasi': 'Advokasi', '16_Dukungan_Sistem': 'Dukungan Sistem','17_Catatan_Anekdot': 'Catatan Anekdot',
                '18_Kunjungan_Rumah': 'Kunjungan Rumah', '19_Catatan_Pelanggaran': 'Pelanggaran', '20_Catatan_Prestasi': 'Prestasi', '21_Layanan_Kolaborasi': 'Kolaborasi', '22_Layanan_Lintas_Kelas': 'Lintas Kelas'
            };

            // Pre-fill Layanan dengan 0
            Object.values(sheetLabels).forEach(label => countLayanan[label] = 0);

            // Looping filter data
            for (const [sheet, data] of Object.entries(cachedAllServices)) {
                if (!sheetLabels[sheet]) continue;
                data.forEach(item => {
					// Filter Tahun Ajaran
					if (filters.tahunAjar !== 'Semua' && item['Tahun_Ajar'] !== filters.tahunAjar) return;
                    // Filter Semester
                    if (filters.semester !== 'Semua' && item['Semester'] !== filters.semester) return;
                    
                    // Filter Date
                    const dateVal = item['Tanggal_Layanan'] || item['Tanggal'] || item['Tanggal_Kegiatan'];
                    if (dateVal) {
                        const itemDate = new Date(dateVal).getTime();
                        if (startDate && itemDate < startDate) return;
                        if (endDate && itemDate > endDate) return;
                    }

                    // A. Hitung Frekuensi Semua Layanan
                    countLayanan[sheetLabels[sheet]]++;
                    if (dateVal && sheet !== '19_Catatan_Pelanggaran' && sheet !== '20_Catatan_Prestasi') {
                        const bln = new Date(dateVal).getMonth();
                        if (bln >= 0) bulanan[bln]++;
                    }

                    // --- PENGECUALIAN KHUSUS PELANGGARAN & PRESTASI ---
                    if (sheet === '19_Catatan_Pelanggaran') {
                        let j = item['Jenis_Pelanggaran'] || 'Lainnya';
                        let b = item['Bentuk_Pelanggaran'] || 'Lainnya';
                        countJenisPel[j] = (countJenisPel[j] || 0) + 1;
                        countBentukPel[b] = (countBentukPel[b] || 0) + 1;

                        let nama = item['Nama_Siswa'] || '-';
                        let kelas = item['Kelas'] || '-';
                        let jk = '-';
                        if (metaData && metaData.siswa) {
                            const ds = metaData.siswa.find(x => x.nama.toLowerCase() === nama.toLowerCase());
                            if (ds) jk = (ds.kelamin || ds.Jenis_Kelamin || '-').toUpperCase().startsWith('P') ? 'P' : 'L';
                        }
                        listPelanggaran.push([nama, jk, kelas, j, b]);
                        return; // Stop di sini, jangan masukkan ke demografi siswa terbantu
                    }

                    if (sheet === '20_Catatan_Prestasi') {
                        let t = item['Tingkat'] || 'Lainnya';
                        countTingkatPres[t] = (countTingkatPres[t] || 0) + 1;

                        let nama = item['Nama_Siswa'] || '-';
                        let kelas = item['Kelas'] || '-';
                        let prestasi = item['Nama_Prestasi'] || '-';
                        let jk = '-';
                        if (metaData && metaData.siswa) {
                            const ds = metaData.siswa.find(x => x.nama.toLowerCase() === nama.toLowerCase());
                            if (ds) jk = (ds.kelamin || ds.Jenis_Kelamin || '-').toUpperCase().startsWith('P') ? 'P' : 'L';
                        }
                        listPrestasi.push([nama, jk, kelas, prestasi, t]);
                        return; // Stop di sini, jangan masukkan ke demografi siswa terbantu
                    }
                    // --------------------------------------------------

                    // B. Hitung Komponen Layanan
                    let komp = item['Komponen_Layanan'];
                    if (komp && komp !== '-') {
                        countKomponen[komp] = (countKomponen[komp] || 0) + 1;
                    }

                    // C. Hitung Bidang (Kecuali Dukungan Sistem)
                    if (sheet !== '16_Dukungan_Sistem') {
                        let b = item['Bidang_Bimbingan'] || item['Bidang_Layanan'];
                        if (b && b !== '-') {
                            let bk = b.trim();
                            if(bk.toLowerCase().includes('pibadi')) bk = 'Pribadi'; // Auto-correct typo
                            if(countBidang[bk] !== undefined) countBidang[bk]++;
                        }
                    }

                    // D. Ekstrak Siswa (Sisa Layanan Murni BK)
                    // Hapus '10_Konsultasi' dari pencekalan awal
                    if (sheet !== '16_Dukungan_Sistem' && sheet !== '22_Layanan_Lintas_Kelas') {
                        
                        // CEKAL KONSULTASI SELAIN SISWA
                        let skipDemografi = false;
                        if (sheet === '10_Konsultasi' && item['Status_Konsulti'] !== 'Siswa') {
                            skipDemografi = true;
                        }

                        if (!skipDemografi) {
                            const addStudent = (rawName, rawClass, id) => {
                                if(!rawName || typeof rawName !== 'string') return;
                                let name = rawName.trim();
                                let c = rawClass ? String(rawClass).replace(/\s+/g, '').toUpperCase() : '-';

                                // LOGIKA V2: Ekstrak Nama & Kelas dari format "Andi (NISN: 123 | L | Kelas: 8A)"
                                if (name.includes('(') && name.includes(')')) {
                                    let parts = name.split('(');
                                    name = parts[0].trim();
                                    let detail = parts[1].replace(')', '').trim();
                                    
                                    if (detail.includes('Kelas:')) {
                                        c = detail.split('Kelas:')[1].trim();
                                    } else if (!detail.includes('NISN:')) {
                                        c = detail.replace(/\s+/g, '').toUpperCase();
                                    }
                                }
                                
                                if(!name || name.toLowerCase() === 'null' || name === '-') return;

                                // ID UNIK (Nama + Kelas) agar nama kembar tidak tergabung
                                const key = id;
                                
                                // JIKA SISWA UNIK (BARU PERTAMA KALI DITEMUKAN)
                                if (!studentsMap[key]) {
                                    let jk = '-';
                                    if (metaData && metaData.siswa) {
                                        const dataSiswa = Siswa.pilih(name, id.startsWith('n:') ? id.slice(2) : '');
                                        if (dataSiswa) jk = dataSiswa.kelamin || dataSiswa.Jenis_Kelamin || '-';
                                    }

                                    studentsMap[key] = { name: name, kelas: c, count: 0, jk: jk };
                                    
                                    if (c !== '-') {
                                        if(classMap[c] === undefined) classMap[c] = 0;
                                        classMap[c]++;
                                    }

                                    // Terjemahkan gender untuk hitungan statistik tabel B
                                    if(jk.toUpperCase().startsWith('L')) countGender['Laki-laki']++;
                                    else if(jk.toUpperCase().startsWith('P')) countGender['Perempuan']++;
                                }
                                
                                studentsMap[key].count++; 
                            };

                            Siswa.daftar(item).forEach(e => addStudent(e.nama, e.kelas || (Siswa.temukan(e) || {}).kelas, Siswa.kunci(e)));
                        }
                    }
                });
            }

            // Siapkan Data untuk PDF
            const finalData = {
                layanan: countLayanan,
                bulanan,
                bidang: countBidang,
                komponen: countKomponen,
                classes: classMap,
                students: Object.values(studentsMap),
                gender: countGender,
                pelanggaran: { jenis: countJenisPel, bentuk: countBentukPel, list: listPelanggaran },
                prestasi: { tingkat: countTingkatPres, list: listPrestasi }
            };

            await printLaporanStatistikPDF(finalData, filters);
            Swal.close();
        }
		
		// =========================================================================
        // LAPORAN AKHIR SEMESTER/TAHUNAN (TERPISAH DARI STATISTIK KINERJA)
        // =========================================================================
        function openLaporanAkhir() {
            if(!cachedAllServices) {
                Swal.fire("Data Belum Siap", "Sistem sedang mensinkronkan data, tunggu sebentar lalu klik lagi.", "info");
                return;
            }

            Swal.fire({
                title: '<span class="text-blue-700 dark:text-blue-400 font-black tracking-wide">LAPORAN AKHIR SEMESTER/TAHUNAN</span>',
                html: `
                    <div class="text-left mt-4 space-y-4">
                        <div class="bg-blue-50 dark:bg-blue-900/30 p-3 rounded-xl mb-2 border border-blue-100 dark:border-blue-800 flex gap-3 items-start">
                            <i class="fa-solid fa-circle-info text-blue-500 mt-0.5"></i>
                            <p class="text-xs text-blue-700 dark:text-blue-300 leading-relaxed">Pilih periode laporan. Sistem akan merekap seluruh 13 layanan BK pada periode ini menjadi satu Laporan Akhir resmi.</p>
                        </div>
                        <div>
                            <label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Tahun Ajaran</label>
                            <select id="lap-akhir-tahun-ajar" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-blue-500 shadow-sm outline-none cursor-pointer">
                                ${(metaData.tahunAjar || []).map(t => `<option value="${t}" ${t === (metaData.sekolah?.tahun_ajar || '') ? 'selected' : ''}>${t}</option>`).join('')}
                            </select>
                        </div>
                        <div>
                            <label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Semester</label>
                            <select id="lap-akhir-semester" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-blue-500 shadow-sm outline-none cursor-pointer">
                                <option value="Ganjil">Semester Ganjil</option>
                                <option value="Genap">Semester Genap</option>
                                <option value="Semua">Ganjil &amp; Genap (Laporan Tahunan)</option>
                            </select>
                        </div>
                        <div>
                            <label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Jumlah Siswa Asuh</label>
                            <div class="relative">
                                <span class="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"><i class="fa-solid fa-users"></i></span>
                                <input type="number" id="lap-akhir-jumlah-siswa" min="1" placeholder="Ketik jumlah siswa asuh Anda..." class="w-full pl-9 pr-4 p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-blue-500 shadow-sm outline-none">
                            </div>
                            <p class="text-[10px] text-slate-400 mt-1 ml-1">Isi manual sesuai jumlah siswa yang Anda asuh (akan muncul di PDF).</p>
                        </div>
                    </div>
                `,
                icon: 'none',
                showCancelButton: true,
                confirmButtonText: '<i class="fa-solid fa-arrow-right mr-2"></i> Lanjut Susun Laporan',
                cancelButtonText: 'Batal',
                buttonsStyling: false,
                customClass: {
                    popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl shadow-2xl',
                    confirmButton: 'px-6 py-3 bg-gradient-to-r from-blue-600 to-indigo-700 text-white font-bold rounded-xl shadow-lg hover:-translate-y-1 transition-all mx-2 btn-press',
                    cancelButton: 'px-6 py-3 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-300 dark:hover:bg-slate-700 transition-all mx-2 btn-press'
                },
                preConfirm: () => {
                    return {
                        tahunAjar: document.getElementById('lap-akhir-tahun-ajar').value,
                        semester: document.getElementById('lap-akhir-semester').value,
                        jumlahSiswaAsuh: document.getElementById('lap-akhir-jumlah-siswa').value || null
                    }
                }
            }).then((res) => {
                if (res.isConfirmed) rekapDataLaporanAkhir(res.value);
            });
        }

                // Kerahasiaan BK: nama siswa di laporan akhir hanya berupa inisial
        function inisialNama(nama) {
            return String(nama || '').split('(')[0].trim().split(/\s+/).map(k => k.replace(/[^\p{L}]/gu, '').charAt(0).toUpperCase()).filter(Boolean).map(h => h + '.').join('');
        }

        function rekapDataLaporanAkhir(filters) {
            Swal.fire({ title: 'Merekap Data...', html: 'Menganalisis 13 layanan, bidang bimbingan, dan siswa terbantu...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

            let countLayanan = {};
            let countBidang = { 'Pribadi': 0, 'Sosial': 0, 'Belajar': 0, 'Karir': 0 };
            let studentsMap = {};

            const sheetLabelsAkhir = {
                '7_Layanan_Individu': 'Konseling Individu', '8_Layanan_Kelompok': 'Konseling Kelompok',
                '9_Bimbingan_Kelompok': 'Bimbingan Kelompok', '10_Konsultasi': 'Konsultasi',
                '11_Layanan_Klasikal': 'Bimbingan Klasikal', '12_Konferensi_Kasus': 'Konferensi Kasus',
                '13_Alih_Tangan_Kasus': 'Alih Tangan Kasus', '14_Mediasi': 'Mediasi',
                '15_Advokasi': 'Advokasi', '16_Dukungan_Sistem': 'Dukungan Sistem',
                '18_Kunjungan_Rumah': 'Kunjungan Rumah', '21_Layanan_Kolaborasi': 'Layanan Kolaborasi',
                '22_Layanan_Lintas_Kelas': 'Layanan Lintas Kelas'
            };
            Object.values(sheetLabelsAkhir).forEach(label => countLayanan[label] = 0);

            const BIDANG = ['Pribadi', 'Sosial', 'Belajar', 'Karir'];
            const KOLOM_STATUS = { '7_Layanan_Individu': 'Status_Konseling', '8_Layanan_Kelompok': 'Status_Proses', '9_Bimbingan_Kelompok': 'Status_Proses', '13_Alih_Tangan_Kasus': 'Status_Rujukan', '14_Mediasi': 'Status_Mediasi', '15_Advokasi': 'Status_Advokasi' };
            const bulanan = (filters.semester === 'Ganjil' ? [7,8,9,10,11,12] : filters.semester === 'Genap' ? [1,2,3,4,5,6] : [7,8,9,10,11,12,1,2,3,4,5,6]).map(m => ({ bulan: m, jumlah: 0 }));
            let tanpaTanggal = 0, bidangKosong = 0;
            const status = {}, perKelas = {}, banding = {};
            // Peserta per kelas. Klasikal dan lintas kelas dihitung per pertemuan.
            const PER_PERTEMUAN = { '11_Layanan_Klasikal': 'Sasaran_Layanan', '22_Layanan_Lintas_Kelas': 'Sasaran_Kelas' };
            const peserta = {};

            const addStudentAkhir = (rawName, rawClass, key) => {
                if(!rawName || typeof rawName !== 'string') return;
                let name = rawName.trim();
                let c = rawClass ? String(rawClass).replace(/\s+/g, '').toUpperCase() : '-';
                if (name.includes('(') && name.includes(')')) {
                    let parts = name.split('(');
                    name = parts[0].trim();
                }
                if(!name || name.toLowerCase() === 'null' || name === '-') return;
                                if (!studentsMap[key]) studentsMap[key] = { name: name, kelas: c, count: 0 };
                studentsMap[key].count++;
            };

            for (const [sheet, data] of Object.entries(cachedAllServices)) {
                if (!sheetLabelsAkhir[sheet]) continue;
                data.forEach(item => {
                    if (filters.tahunAjar !== 'Semua' && item['Tahun_Ajar'] !== filters.tahunAjar) return;
                    if (filters.semester !== 'Semua' && item['Semester'] !== filters.semester) return;

                    const label = sheetLabelsAkhir[sheet];
                    countLayanan[label]++;

                    if (!banding[label]) banding[label] = { Ganjil: 0, Genap: 0 };
                    if (banding[label][item['Semester']] !== undefined) banding[label][item['Semester']]++;

                    const tgl = String(item['Tanggal_Layanan'] || item['Tanggal'] || item['Tanggal_Kegiatan'] || '');
                    const iso = tgl.match(/^\d{4}-(\d{1,2})/), lokal = tgl.match(/^\d{1,2}[\/-](\d{1,2})[\/-]\d{4}/);
                    const slot = bulanan.find(x => x.bulan === Number((iso || lokal || [])[1]));
                    if (slot) slot.jumlah++; else tanpaTanggal++;

                    if (KOLOM_STATUS[sheet]) {
                        const st = String(item[KOLOM_STATUS[sheet]] || '').trim() || 'Belum diisi';
                        if (!status[label]) status[label] = { total: 0, selesai: 0, rincian: {} };
                        status[label].total++;
                        status[label].rincian[st] = (status[label].rincian[st] || 0) + 1;
                        if (st === 'Selesai' || st === 'Berhasil Damai') status[label].selesai++;
                    }

                    let bk = String(item['Bidang_Bimbingan'] || item['Bidang_Layanan'] || '').trim();
                    if (bk.toLowerCase().includes('pibadi')) bk = 'Pribadi';
                    if (sheet !== '16_Dukungan_Sistem') {
                        if (countBidang[bk] !== undefined) countBidang[bk]++; else bidangKosong++;
                    }

                    if (PER_PERTEMUAN[sheet]) {
                        const sasaran = String(item[PER_PERTEMUAN[sheet]] || '').split(/[,;&+]|\bdan\b/i)
                            .map(k => k.replace(/kelas/ig, '').replace(/\s+/g, '').toUpperCase()).filter(k => k && k !== '-');
                        if (!peserta[label]) peserta[label] = { pertemuan: true, siswa: new Set(), kelas: {} };
                        new Set(sasaran.length ? sasaran : ['-']).forEach(k => peserta[label].kelas[k] = (peserta[label].kelas[k] || 0) + 1);
                    }

                    if (sheet !== '16_Dukungan_Sistem' && sheet !== '22_Layanan_Lintas_Kelas') {
                        const kelasCatatan = new Set();
                        Siswa.daftar(item).forEach(e => {
                            const kelas = String(e.kelas || (Siswa.temukan(e) || {}).kelas || '').replace(/\s+/g, '').toUpperCase() || '-';
                            const kunci = Siswa.kunci(e);
                            kelasCatatan.add(kelas);
                            addStudentAkhir(e.nama, kelas, kunci);
                            if (!PER_PERTEMUAN[sheet]) {
                                if (!peserta[label]) peserta[label] = { pertemuan: false, siswa: new Set(), kelas: {} };
                                peserta[label].siswa.add(kunci);
                                if (!peserta[label].kelas[kelas]) peserta[label].kelas[kelas] = new Set();
                                peserta[label].kelas[kelas].add(kunci);
                            }
                        });
                        kelasCatatan.forEach(k => {
                            if (!perKelas[k]) perKelas[k] = { Pribadi: 0, Sosial: 0, Belajar: 0, Karir: 0, Lain: 0 };
                            perKelas[k][BIDANG.includes(bk) ? bk : 'Lain']++;
                        });
                    }
                });
            }

            // Data di luar 13 layanan: topik, pelanggaran, prestasi, tugas tambahan
            const periode = sheet => (cachedAllServices[sheet] || []).filter(i =>
                (filters.tahunAjar === 'Semua' || i['Tahun_Ajar'] === filters.tahunAjar) && (filters.semester === 'Semua' || i['Semester'] === filters.semester));
            const isi = v => String(v || '').trim() || '-';
            const rapiKelas = v => String(v || '').replace(/\s+/g, '').toUpperCase() || '-';
            const waktu = v => { const t = String(v || ''); const l = t.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/); const d = l ? new Date(+l[3], l[2] - 1, +l[1]) : new Date(t); return isNaN(d) ? null : d; };
            const tulisTgl = v => { const d = waktu(v); return d ? d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : isi(v); };
            const urutTgl = (data, kolom) => [...data].sort((a, b) => (waktu(a[kolom]) || 0) - (waktu(b[kolom]) || 0));
            const hitung = (data, ambil) => { const h = {}; data.forEach(i => { const k = ambil(i); h[k] = (h[k] || 0) + 1; }); return Object.entries(h).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'id', { numeric: true })); };

            const topikKlasikal = urutTgl(periode('11_Layanan_Klasikal'), 'Tanggal').map(i =>
                [tulisTgl(i['Tanggal']), isi(i['Topik_Layanan']), isi(i['Sasaran_Layanan']), isi(i['Jumlah_Peserta']), isi(i['Bidang_Layanan'])]);
            const topikKelompok = urutTgl(periode('9_Bimbingan_Kelompok'), 'Tanggal_Layanan').map(i => {
                const anggota = Siswa.daftar(i);
                const kelas = [...new Set(anggota.map(e => rapiKelas(e.kelas || (Siswa.temukan(e) || {}).kelas)))].filter(k => k !== '-').join(', ');
                return [tulisTgl(i['Tanggal_Layanan']), isi(i['Topik_Layanan']), kelas || '-', anggota.length || '-', isi(i['Bidang_Layanan'])];
            });

            const dataLanggar = periode('19_Catatan_Pelanggaran');
            const bulanLanggar = bulanan.map(b => ({ bulan: b.bulan, jumlah: dataLanggar.filter(i => (waktu(i['Tanggal_Layanan']) || { getMonth: () => -1 }).getMonth() + 1 === b.bulan).length }));
            const pelanggaran = {
                total: dataLanggar.length,
                jenis: hitung(dataLanggar, i => isi(i['Jenis_Pelanggaran'])),
                kelas: hitung(dataLanggar, i => rapiKelas(i['Kelas'])),
                status: hitung(dataLanggar, i => isi(i['Status_Pembinaan'])),
                bulanan: bulanLanggar
            };

            const dataPrestasi = periode('20_Catatan_Prestasi');
            const TINGKAT = ['Sekolah', 'Kabupaten/Kota', 'Provinsi', 'Nasional', 'Internasional'];
            const prestasi = {
                total: dataPrestasi.length,
                tingkat: TINGKAT.map(t => [t, dataPrestasi.filter(i => i['Tingkat'] === t).length]),
                daftar: urutTgl(dataPrestasi, 'Tanggal_Layanan').map(i => [tulisTgl(i['Tanggal_Layanan']), isi(i['Nama_Prestasi']), isi(i['Tingkat']), rapiKelas(i['Kelas'])])
            };

            const dataTugas = urutTgl(periode('26_Kegiatan_NonBK'), 'Tanggal_Kegiatan');
            const tugas = {
                jenis: hitung(dataTugas, i => isi(i['Jenis_Kegiatan'])),
                daftar: dataTugas.map(i => [tulisTgl(i['Tanggal_Kegiatan']), isi(i['Jenis_Kegiatan']), isi(i['Nama_Kegiatan']), isi(i['Peran_Tugas'])])
            };

            const sortedStudents = Object.values(studentsMap).sort((a,b) => b.count - a.count);

            const rekapData = {
                layanan: countLayanan,
                bidang: countBidang,
                topSiswa: sortedStudents.slice(0, 10).map(x => ({ name: inisialNama(x.name), kelas: x.kelas, count: x.count })),
                peserta,
                topikKlasikal, topikKelompok, pelanggaran, prestasi, tugas,
                bulanan, tanpaTanggal, bidangKosong, status, perKelas, banding,
                totalSiswaUnik: sortedStudents.length,
                totalLayanan: Object.values(countLayanan).reduce((a,b) => a+b, 0)
            };

            Swal.close();
            tampilkanFormEvaluasiLaporanAkhir(rekapData, filters);
        }
		
		function tampilkanFormEvaluasiLaporanAkhir(rekapData, filters) {
            window._rekapLaporanAkhir = rekapData;
            window._filterLaporanAkhir = filters;

            const dataLayananArr = Object.entries(rekapData.layanan).filter(([k,v]) => v > 0);
            const previewLayanan = dataLayananArr.length > 0
                ? dataLayananArr.map(([k,v]) => `<li>${k}: <strong>${v}x</strong></li>`).join('')
                : '<li>Belum ada data layanan pada periode ini.</li>';

            const fieldList = ['Kesesuaian_Program', 'Evaluasi_Proses', 'Evaluasi_Hasil', 'Faktor_Pendukung_Penghambat', 'Tindak_Lanjut_Akhir', 'Kesimpulan_Akhir'];
            const labelMap = {
                'Kesesuaian_Program': 'Kesesuaian Program dengan Hasil Asesmen',
                'Evaluasi_Proses': 'Evaluasi Proses',
                'Evaluasi_Hasil': 'Evaluasi Hasil',
                'Faktor_Pendukung_Penghambat': 'Faktor Pendukung & Penghambat',
                'Tindak_Lanjut_Akhir': 'Tindak Lanjut',
                'Kesimpulan_Akhir': 'Kesimpulan'
            };

            Swal.fire({
                title: '<span class="text-blue-700 dark:text-blue-400 font-black tracking-wide">SUSUN EVALUASI & KESIMPULAN</span>',
                width: 700,
                didOpen: () => { Swal.hideLoading(); },
                html: `
                    <div class="text-left mt-2 space-y-4 max-h-[65vh] overflow-y-auto pr-2 custom-scroll">
                        <div class="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                            <p class="text-xs font-bold text-slate-500 uppercase mb-2">Ringkasan Data Periode Ini</p>
                            <p class="text-xs text-slate-600 dark:text-slate-300">Total ${rekapData.totalLayanan} kegiatan layanan, ${rekapData.totalSiswaUnik} siswa unik terbantu.</p>
                            <ul class="text-xs text-slate-600 dark:text-slate-300 list-disc pl-4 mt-2 grid grid-cols-2 gap-x-2">${previewLayanan}</ul>
                        </div>

                        ${fieldList.map(field => `
                            <div>
                                <div class="flex justify-between items-center mb-1">
                                    <label class="text-xs font-bold text-slate-500 uppercase tracking-wider">${labelMap[field]}</label>
                                    <button type="button" id="btn-ai-akhir-${field}" onclick="generateAIEvaluasiLaporanAkhir('${field}')" class="flex items-center gap-1.5 text-[10px] font-bold text-white bg-gradient-to-r from-purple-500 to-indigo-500 px-2.5 py-1 rounded-lg shadow-md transition-all btn-press">
                                        <i class="fa-solid fa-wand-magic-sparkles"></i> AI Asisten
                                    </button>
                                </div>
                                <textarea id="field-akhir-${field}" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white text-sm min-h-[90px] focus:ring-2 focus:ring-blue-500 outline-none"></textarea>
                            </div>
                        `).join('')}
                    </div>
                `,
                icon: 'none',
                showCancelButton: true,
                confirmButtonText: '<i class="fa-solid fa-file-pdf mr-2"></i> Cetak PDF Laporan Akhir',
                cancelButtonText: 'Batal',
                buttonsStyling: false,
                customClass: {
                    popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl shadow-2xl',
                    confirmButton: 'px-6 py-3 bg-gradient-to-r from-blue-600 to-indigo-700 text-white font-bold rounded-xl shadow-lg hover:-translate-y-1 transition-all mx-2 btn-press',
                    cancelButton: 'px-6 py-3 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-300 dark:hover:bg-slate-700 transition-all mx-2 btn-press'
                },
                preConfirm: () => {
                    const hasil = {};
                    fieldList.forEach(f => { hasil[f] = document.getElementById(`field-akhir-${f}`).value; });
                    return hasil;
                }
            }).then((res) => {
                if (res.isConfirmed) cetakPDFLaporanAkhir(window._rekapLaporanAkhir, window._filterLaporanAkhir, res.value);
            });
        }

        async function generateAIEvaluasiLaporanAkhir(field) {
            const rekapData = window._rekapLaporanAkhir;
            const filters = window._filterLaporanAkhir;
            const targetEl = document.getElementById(`field-akhir-${field}`);
            const btnEl = document.getElementById(`btn-ai-akhir-${field}`);

            const dataLayananArr = Object.entries(rekapData.layanan).filter(([k,v]) => v > 0).map(([k,v]) => `${k}: ${v} kali`).join(', ');
            const dataBidangArr = Object.entries(rekapData.bidang).filter(([k,v]) => v > 0).map(([k,v]) => `${k}: ${v} kali`).join(', ');
            const topSiswaArr = rekapData.topSiswa.slice(0,5).map(s => `${s.name} (${s.count}x)`).join(', ');
            const periodeStr = `Tahun Ajaran ${filters.tahunAjar}, Semester ${filters.semester === 'Semua' ? 'Ganjil & Genap' : filters.semester}`;

            const contextText = `Periode: ${periodeStr}.\nTotal kegiatan layanan: ${rekapData.totalLayanan}.\nRincian layanan: ${dataLayananArr || 'Tidak ada data'}.\nRekap bidang bimbingan: ${dataBidangArr || 'Tidak ada data'}.\nTotal siswa unik terbantu: ${rekapData.totalSiswaUnik}.\nSiswa paling sering menerima layanan: ${topSiswaArr || 'Tidak ada data'}.`;

            const labelMap = {
                'Kesesuaian_Program': 'Kesesuaian antara program kerja BK yang disusun berdasarkan hasil asesmen kebutuhan dengan realisasi pelaksanaan layanan pada periode ini (jelaskan secara naratif tingkat ketercapaian program terhadap rencana yang sudah disusun)',
                'Evaluasi_Proses': 'Evaluasi Proses pelaksanaan program BK (bagaimana proses pelayanan berjalan, kendala pelaksanaan, partisipasi siswa)',
                'Evaluasi_Hasil': 'Evaluasi Hasil program BK (capaian/dampak dari layanan yang sudah diberikan terhadap siswa)',
                'Faktor_Pendukung_Penghambat': 'Faktor Pendukung dan Faktor Penghambat selama pelaksanaan program BK pada periode ini',
                'Tindak_Lanjut_Akhir': 'Tindak Lanjut untuk periode berikutnya (rencana perbaikan dan langkah lanjutan program BK)',
                'Kesimpulan_Akhir': 'Kesimpulan akhir laporan program BK secara keseluruhan'
            };

            const finalPrompt = `TUGAS: Bertindaklah sebagai Guru BK senior yang menyusun Laporan Akhir Semester resmi.\nBerdasarkan data rekap pelaksanaan program BK berikut:\n${contextText}\n\nTuliskan bagian "${labelMap[field]}" dalam format paragraf formal administratif bahasa Indonesia baku, sepanjang 1-2 paragraf, siap dimasukkan langsung ke dokumen resmi. Jangan gunakan salam pembuka/penutup, jangan gunakan format markdown bintang tebal.`;

            const originalBtnText = btnEl.innerHTML;
            btnEl.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> AI Berpikir...`;
            btnEl.disabled = true;
            targetEl.value = "Meminta draft dari AI...";

            try {
                const payload = { action: 'askAI', prompt: finalPrompt, targetField: field };
                const res = await apiCall(payload, 'POST', payload);
                if(res && res.status === 'success') {
                    targetEl.value = res.data.trim();
                    btnEl.innerHTML = `<i class="fa-solid fa-check"></i> Selesai`;
                    setTimeout(() => { btnEl.innerHTML = originalBtnText; btnEl.disabled = false; }, 2000);
                } else {
                    targetEl.value = "";
                    Swal.fire("AI Gagal", res?.message || "Gagal menghasilkan draft.", "error");
                    btnEl.innerHTML = originalBtnText;
                    btnEl.disabled = false;
                }
            } catch(e) {
                targetEl.value = "";
                Swal.fire("Koneksi Gagal", "Tidak dapat terhubung ke server AI.", "error");
                btnEl.innerHTML = originalBtnText;
                btnEl.disabled = false;
            }
        }
		
        async function cetakPDFLaporanAkhir(rekapData, filters, evaluasi) {
            Swal.fire({ title: 'Menyusun Laporan Akhir...', html: 'Membuat cover, grafik, dan dokumen resmi...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

            try {
                const { jsPDF } = window.jspdf;
                const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [215.9, 330.2] }); // F4 Portrait
                const s = metaData.sekolah || {};
                const guruBK = currentUser || {};
                const pageWidth = doc.internal.pageSize.getWidth();
                const pageHeight = doc.internal.pageSize.getHeight();
                const centerX = pageWidth / 2;
                const marginLR = 15;
                const marginTop = 20;
                const marginBottom = 20;
                const contentWidth = pageWidth - (marginLR * 2);
                let lineHeight = 5.5;

                const textSemester = filters.semester === 'Semua' ? 'Ganjil dan Genap' : filters.semester;
                const tahunAjarLabel = `Tahun Ajaran ${filters.tahunAjar}`;

                // =========================================================================
                // HELPER UTAMA: MENULIS PARAGRAF RAPI, AUTO PINDAH HALAMAN, TIDAK KELUAR MARGIN
                // =========================================================================
                let y = marginTop;

                function cekHalamanBaru(tinggiButuh) {
                    if (y + tinggiButuh > pageHeight - marginBottom) {
                        doc.addPage();
                        y = marginTop;
                    }
                }

                function tulisJudulBab(nomorBab, judulBab) {
                    doc.addPage();
                    y = marginTop + 15;
                    doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(13);
                    doc.text(nomorBab, centerX, y, { align: 'center' }); y += 7;
                    doc.text(judulBab, centerX, y, { align: 'center' }); y += 4;
                    doc.setLineWidth(0.4);
                    doc.line(centerX - 25, y, centerX + 25, y);
                    y += 12;
                }

                function tulisSubJudul(teks) {
					doc.setFont(SUPERAPP_FONT, "bold"); 
					doc.setFontSize(11);

					const lineH = 5.5;
					// Teks menyesuaikan lebar konten agar otomatis turun ke bawah jika panjang
					const lines = doc.splitTextToSize(teks, contentWidth);
					const totalHeight = lines.length * lineH;

					// Cek apakah sisa ruang halaman cukup untuk sub-judul ini
					cekHalamanBaru(totalHeight + 8);

					let lineY = y + 4; // Sedikit jarak (margin top) dari elemen sebelumnya
					lines.forEach(line => {
						// Teks dicetak rata kiri dimulai dari marginLR
						doc.text(line, marginLR, lineY);
						lineY += lineH;
					});

					// Menetapkan posisi Y baru untuk paragraf selanjutnya
					y = lineY + 2; 
				}
				
				function tulisBarisJustify(teks, xPos, yPos, lebarMax) {
					const kata = teks.split(' ').filter(w => w.length > 0);
					if (kata.length <= 1) {
						doc.text(teks, xPos, yPos);
						return;
					}
					const totalLebarKata = kata.reduce((sum, w) => sum + doc.getTextWidth(w), 0);
					const sisaSpasi = lebarMax - totalLebarKata;
					const spasiTiapJarak = sisaSpasi / (kata.length - 1);

					let cx = xPos;
					kata.forEach(w => {
						doc.text(w, cx, yPos);
						cx += doc.getTextWidth(w) + spasiTiapJarak;
					});
				}

                function tulisParagraf(teks, opsi = {}) {
					const fontSize = opsi.fontSize || 11;
					const fontStyle = opsi.fontStyle || "normal";
					doc.setFont(SUPERAPP_FONT, fontStyle); doc.setFontSize(fontSize);

					const teksAman = (teks && teks.trim()) ? teks.trim() : (opsi.fallback || "Tidak ada catatan khusus untuk bagian ini.");
					const paragrafArr = teksAman.split(/\n+/).map(p => p.trim()).filter(p => p.length > 0);

					paragrafArr.forEach((pTrim, idx) => {
						const markerMatch = pTrim.match(/^(\d+\.|\d+\)|[a-zA-Z]\))\s+(.*)$/);
						const markerText = markerMatch ? markerMatch[1] : "";
						const isiTeks = markerMatch ? markerMatch[2] : pTrim;
						const indentWidth = markerText ? doc.getTextWidth(markerText + " ") : 0;
						const xPos = marginLR + indentWidth;
						const wrapWidth = contentWidth - indentWidth;

						const splitLines = doc.splitTextToSize(isiTeks, wrapWidth);

						splitLines.forEach((line, i) => {
							cekHalamanBaru(lineHeight);
							if (i === 0 && markerText) doc.text(markerText, marginLR, y);

							const isBarisTerakhir = (i === splitLines.length - 1);
							if (!isBarisTerakhir) {
								tulisBarisJustify(line, xPos, y, wrapWidth); // rata kiri-kanan manual
							} else {
								doc.text(line, xPos, y); // baris terakhir tetap rata kiri (standar dokumen resmi)
							}
							y += lineHeight;
						});

						// Jarak rapat kalau item ini & item berikutnya sama-sama bagian list bernomor (1./2./a))
						// supaya penomoran kelihatan jadi satu list rapi, bukan paragraf-paragraf lepas
						const itemBerikutnyaList = idx < paragrafArr.length - 1 &&
							/^(\d+\.|\d+\)|[a-zA-Z]\))\s+/.test(paragrafArr[idx + 1]);
						if (idx < paragrafArr.length - 1) {
							y += (markerText && itemBerikutnyaList) ? 1.5 : 3;
						}
					});
					y += 4;
				}

                function tulisTabelSederhana(headArr, bodyArr, kolomOpsi = {}) {
                    cekHalamanBaru(20);
                    doc.autoTable({
                        startY: y,
                        head: [headArr],
                        body: bodyArr,
                        theme: 'grid',
                        styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                        headStyles: { fillColor: [230,230,230], textColor: 0, fontStyle: 'bold', halign: 'center' },
                        columnStyles: kolomOpsi,
                        margin: { left: marginLR, right: marginLR, bottom: marginBottom },
                        didDrawPage: () => {} // biarkan autoTable handle page break sendiri
                    });
                    y = doc.lastAutoTable.finalY + 8;
                }

                // =========================================================================
                // HALAMAN 1: COVER — INK-SAVING PREMIUM MINIMALIST (RED ACCENT)
                // =========================================================================
                doc.setFont(SUPERAPP_FONT, "normal");
                const urlKiri = s.logo_kiri || s.logo_url || "";
                const urlKanan = s.logo_kanan || "";

                // --- AKSEN GARIS MEWAH (MERAH ELEGAN) ---
                doc.setDrawColor(180, 20, 20); 
                doc.setLineWidth(1);
                doc.line(marginLR, 15, marginLR, pageHeight - 15);

                // --- KOP SEKOLAH (KIRI ATAS) ---
                let coverY = 25;
                const paddingKiri = marginLR + 6; 
                const kananX = pageWidth - marginLR;

                // Nama Sekolah
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(16);
                doc.setTextColor(15, 30, 50); // Navy Gelap Elegan
                // Nama sekolah dibungkus agar tidak menimpa label "BIMBINGAN DAN KONSELING" di kanan atas
                const labelUnitCover = (s.judul_bk || "BIMBINGAN DAN KONSELING").toUpperCase();
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(10);
                const lebarLabelCover = doc.getTextWidth(labelUnitCover);
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(16);
                // Huruf nama sekolah otomatis mengecil (16 -> min 8) supaya muat satu baris dan tidak menimpa label
                const teksNamaCover = (s.nama || "NAMA SEKOLAH").toUpperCase();
                const lebarMaxNamaCover = Math.max(40, kananX - paddingKiri - lebarLabelCover - 10);
                let fontNamaCover = 16;
                doc.setFontSize(fontNamaCover);
                while (fontNamaCover > 8 && doc.getTextWidth(teksNamaCover) > lebarMaxNamaCover) { fontNamaCover -= 0.5; doc.setFontSize(fontNamaCover); }
                const barisNamaCover = doc.splitTextToSize(teksNamaCover, lebarMaxNamaCover); // cadangan: baru turun baris jika pada 8 pt masih terlalu panjang
                doc.text(barisNamaCover, paddingKiri, coverY);
                const tambahNamaCover = (barisNamaCover.length - 1) * (fontNamaCover * 0.44);

                // Alamat Sekolah
                doc.setFont(SUPERAPP_FONT, "italic"); doc.setFontSize(9.5);
                doc.setTextColor(100, 100, 100); 
                const alamatCover = doc.splitTextToSize(s.alamat || "", pageWidth * 0.55);
                doc.text(alamatCover, paddingKiri, coverY + 6 + tambahNamaCover);

                // --- LABEL UNIT (KANAN ATAS) ---
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(10);
                doc.setTextColor(180, 20, 20); // Merah
                doc.text((s.judul_bk || "BIMBINGAN DAN KONSELING").toUpperCase(), kananX, coverY, { align: 'right' });

                // --- TENGAH: LOGO & JUDUL UTAMA ---
                let mY = coverY + 45;

                const logoSize = 32;
                const gapAntar = 20;

                // Kalau cuma salah satu logo yang ada, taruh persis di tengah.
                // Kalau dua-duanya ada, baru pakai posisi kiri-kanan berdampingan.
                let logoKiriX, logoKananX;
                if (urlKiri && urlKanan) {
                    logoKiriX = centerX - logoSize - (gapAntar / 2);
                    logoKananX = centerX + (gapAntar / 2);
                } else {
                    logoKiriX = centerX - (logoSize / 2);
                    logoKananX = centerX - (logoSize / 2);
                }

                if (urlKiri) { const imgD = await getBase64FromUrl(urlKiri); if (imgD) doc.addImage(imgD, 'PNG', logoKiriX, mY, logoSize, logoSize); }
                if (urlKanan) { const imgD2 = await getBase64FromUrl(urlKanan); if (imgD2) doc.addImage(imgD2, 'PNG', logoKananX, mY, logoSize, logoSize); }

                mY += logoSize + 26; 

                // Tata Letak Judul Laporan 
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(14);
                doc.setTextColor(100, 100, 100); 
                doc.text("LAPORAN PELAKSANAAN PROGRAM", centerX, mY, { align: 'center' });

                mY += 12;
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(26); 
                doc.setTextColor(15, 30, 50); 
                doc.text("BIMBINGAN DAN KONSELING", centerX, mY, { align: 'center' });

                // --- KETERANGAN SEMESTER & TAHUN (BESAR SEMUA, DUA BARIS) ---
                mY += 12;
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
                doc.setTextColor(180, 20, 20); // Merah

                // Baris 1: Semester
                doc.text(`SEMESTER ${textSemester.toUpperCase()}`, centerX, mY, { align: 'center' });

                // Baris 2: Tahun Pelajaran (Otomatis menghapus kata dobel jika ada di variabel)
                mY += 6;
                let labelTahunBersih = tahunAjarLabel.toUpperCase().replace(/(TAHUN AJARAN|TAHUN PELAJARAN)\s*/g, '');
                doc.text(`TAHUN PELAJARAN ${labelTahunBersih}`, centerX, mY, { align: 'center' });

                // Garis merah tebal dipindah ke BAWAH teks semester & tahun
                mY += 10;
                doc.setDrawColor(180, 20, 20); 
                doc.setLineWidth(1.5);
                doc.line(centerX - 40, mY, centerX + 40, mY);

                // --- KANAN BAWAH: INFORMASI PENYUSUN ---
                let infoBawahY = pageHeight - 45;

                doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(10);
                doc.setTextColor(100, 100, 100);
                doc.text("Disusun oleh:", kananX, infoBawahY, { align: 'right' });

                infoBawahY += 6;
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(14);
                doc.setTextColor(15, 30, 50);
                doc.text(guruBK.nama || "Nama Guru BK", kananX, infoBawahY, { align: 'right' });

                infoBawahY += 5;
                doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(10);
                doc.setTextColor(100, 100, 100);
                doc.text(`${SUPERAPP_NOID(guruBK.status_id, guruBK.nip || '-')}`, kananX, infoBawahY, { align: 'right' });

                // Tahun Berjalan (Otomatis mengambil tahun saat ini)
                infoBawahY += 8;
                const tahunBerjalan = new Date().getFullYear().toString();
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
                doc.setTextColor(15, 30, 50); 
                doc.text(tahunBerjalan, kananX, infoBawahY, { align: 'right' });

                // Reset pengaturan awal untuk halaman selanjutnya
                doc.setDrawColor(0, 0, 0);
                doc.setTextColor(0, 0, 0);

                // =========================================================================
                // HALAMAN 2: KATA PENGANTAR
                // =========================================================================
                doc.addPage();
                y = marginTop + 15;
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(13);
                doc.text("KATA PENGANTAR", centerX, y, { align: 'center' });
                y += 4;
                doc.setLineWidth(0.4); doc.line(centerX - 25, y, centerX + 25, y);
                y += 12;

                const kataPengantarText = `Puji syukur senantiasa dipanjatkan ke hadirat Tuhan Yang Maha Esa, karena atas rahmat dan karunia-Nya, Laporan Pelaksanaan Program Bimbingan dan Konseling untuk periode ${tahunAjarLabel}, Semester ${textSemester} di ${s.nama || 'sekolah ini'} dapat diselesaikan secara komprehensif. Dokumen ini disusun sebagai manifestasi akuntabilitas kinerja dan rekam jejak empiris atas seluruh implementasi layanan Bimbingan dan Konseling yang telah difasilitasi selama satu semester berjalan.

				Laporan ini mempresentasikan secara sistematis rekapitulasi pelaksanaan layanan, sinkronisasi antara rancangan program dengan hasil asesmen kebutuhan (Need Assessment) peserta didik, evaluasi proses dan hasil, dinamika faktor pendukung dan penghambat, hingga rumusan strategi tindak lanjut. Kami berharap, hasil pelaporan ini dapat berfungsi sebagai landasan strategis evaluatif bagi peningkatan mutu program layanan di masa yang akan datang.

				Keberhasilan implementasi program dan penyusunan laporan ini tentu tidak terlepas dari sinergi, bimbingan, dan kontribusi berbagai pihak. Oleh karena itu, dengan penuh rasa hormat, kami menyampaikan apresiasi dan ucapan terima kasih yang sebesar-besarnya kepada:
				1. Kepala ${s.nama || 'Sekolah'}, atas arahan strategis, kebijakan, dan dukungan fasilitas yang optimal bagi unit Bimbingan dan Konseling.
				2. Wakil ${SUPERAPP_PIMPINAN(metaData.sekolah)} beserta jajarannya, atas koordinasi dan sinergitas yang terjalin dengan sangat baik dalam mengawal ketertiban dan perkembangan peserta didik.
				3. Rekan sejawat Guru Bimbingan dan Konseling, atas kolaborasi, dedikasi profesional, serta soliditas dalam memberikan layanan yang prima.
				4. Seluruh Pendidik (Guru Mata Pelajaran/Wali Kelas) dan Tenaga Kependidikan (Staf), atas kerja sama yang harmonis dalam proses identifikasi, pendampingan, dan penyelesaian masalah siswa.
				5. Peserta Didik beserta segenap Orang Tua/Wali, atas kepercayaan, komunikasi proaktif, dan partisipasi aktif dalam setiap tahapan layanan bimbingan.
				6. Semua pihak terkait lainnya yang tidak dapat disebutkan satu per satu, yang telah memberikan sumbangsih positif secara langsung maupun tidak langsung terhadap kelancaran program ini.

				Kami menyadari sepenuhnya bahwa laporan ini masih membuka ruang untuk penyempurnaan. Oleh karena itu, tinjauan kritis dan saran konstruktif dari seluruh pemangku kepentingan (stakeholders) sangat kami nantikan. Semoga dedikasi kita dalam mengawal perkembangan psikologis dan akademik peserta didik senantiasa memberikan dampak positif yang nyata.`;

				tulisParagraf(kataPengantarText, { fontSize: 11 });

                y += 15;
				cekHalamanBaru(40);
				const kotaTetap = SUPERAPP_KOTA();
				const tanggalKP = tglCetak();

				doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(11);
				doc.text(`${kotaTetap}, ${tanggalKP}`, centerX, y, { align: 'center' }); y += 6;
				doc.text("Guru BK Pelapor,", centerX, y, { align: 'center' }); y += 22;
				doc.setFont(SUPERAPP_FONT, "bold");
				doc.text(guruBK.nama || "Nama Guru BK", centerX, y, { align: 'center' }); y += 5;
				doc.setFont(SUPERAPP_FONT, "normal");
				doc.text(`${SUPERAPP_NOID(guruBK.status_id, guruBK.nip || '-')}`, centerX, y, { align: 'center' });

                // =========================================================================
                // HALAMAN 3: IDENTITAS PELAKSANA LAYANAN — BERSIH, TANPA IKON
                // =========================================================================
                doc.addPage();
                y = marginTop + 15;

                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(13);
                doc.text("IDENTITAS PELAKSANA LAYANAN", centerX, y, { align: 'center' });
                y += 4;
                doc.setLineWidth(0.4); doc.line(centerX - 30, y, centerX + 30, y);
                y += 12;

                const jumlahSiswaManual = filters.jumlahSiswaAsuh
                    ? `${filters.jumlahSiswaAsuh} Siswa`
                    : `${(metaData.siswa || []).length} Siswa`;

                const identitasData = [
                    { label: 'Nama Guru BK',         nilai: guruBK.nama || '-' },
                    { label: guruBK.status_id || 'NIP',                   nilai: guruBK.nip || '-' },
                    { label: 'Jabatan',               nilai: 'Guru Bimbingan dan Konseling' },
                    { label: 'Unit Kerja',            nilai: s.nama || '-' },
                    { label: 'Jumlah Siswa Asuh',     nilai: jumlahSiswaManual },
                    { label: 'Tahun Ajaran',          nilai: filters.tahunAjar },
                    { label: 'Semester',              nilai: textSemester }
                ];

                const labelColW = 55;
                const nilaiColX = marginLR + labelColW + 8;

                identitasData.forEach((item) => {
                    doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
                    doc.setTextColor(0, 0, 0);
                    doc.text(item.label, marginLR, y);
                    doc.setFont(SUPERAPP_FONT, "normal");
                    doc.text(":", marginLR + labelColW, y);
                    const nilaiSplit = doc.splitTextToSize(item.nilai, contentWidth - labelColW - 10);
                    doc.text(nilaiSplit, nilaiColX, y);
                    y += (nilaiSplit.length * 5.5);
                    // garis bawah tipis per baris
                    doc.setLineWidth(0.15);
                    doc.setDrawColor(180, 180, 180);
                    doc.line(marginLR, y + 1, pageWidth - marginLR, y + 1);
                    doc.setDrawColor(0, 0, 0);
                    y += 7;
                });

                y += 5;

                // =========================================================================
				// BAB I: PENDAHULUAN (dipadatkan khusus supaya pas 1 lembar)
				// =========================================================================
				const lineHeightAsli = lineHeight;
				lineHeight = 4.8; // rapatkan jarak baris khusus BAB I

				tulisJudulBab("BAB I", "PENDAHULUAN");

				tulisSubJudul("A. Latar Belakang");
				tulisParagraf(`Bimbingan dan Konseling merupakan bagian integral dari proses pendidikan yang bertujuan membantu peserta didik mencapai perkembangan optimal dalam aspek pribadi, sosial, belajar, dan karir. Keberadaan layanan Bimbingan dan Konseling di sekolah memiliki peran strategis dalam mendampingi peserta didik menghadapi berbagai tantangan perkembangan, baik yang bersifat akademik maupun non-akademik.\n\nPada ${tahunAjarLabel}, Semester ${textSemester}, layanan Bimbingan dan Konseling di ${s.nama || 'sekolah ini'} telah dilaksanakan secara terprogram melalui berbagai jenis layanan, meliputi layanan dasar, layanan responsif, layanan peminatan dan perencanaan individual, serta dukungan sistem. Pelaksanaan layanan tersebut didasarkan pada kebutuhan riil peserta didik yang diperoleh melalui proses asesmen kebutuhan di awal periode.`, { fontSize: 10 });

				tulisSubJudul("B. Rasional");
				tulisParagraf(`Penyusunan laporan ini dilandasi oleh kebutuhan akan adanya dokumentasi yang sistematis dan akuntabel terhadap seluruh proses pelayanan Bimbingan dan Konseling. Setiap program yang dilaksanakan perlu dievaluasi secara berkala untuk mengukur tingkat keberhasilan, mengidentifikasi kendala yang dihadapi, serta merumuskan langkah perbaikan pada periode selanjutnya.\n\nDengan adanya laporan yang komprehensif, pihak sekolah, pengawas, maupun pemangku kebijakan dapat memperoleh gambaran yang utuh mengenai pelaksanaan program Bimbingan dan Konseling, sehingga dapat memberikan dukungan yang tepat bagi peningkatan mutu layanan di masa mendatang.`, { fontSize: 10 });

				tulisSubJudul("C. Tujuan");
				tulisParagraf(`Laporan ini disusun dengan tujuan untuk:\n1. Mendokumentasikan seluruh pelaksanaan layanan Bimbingan dan Konseling selama periode ${tahunAjarLabel}, Semester ${textSemester}.\n2. Memberikan gambaran kesesuaian antara program kerja yang disusun berdasarkan hasil asesmen kebutuhan dengan realisasi pelaksanaan di lapangan.\n3. Menjadi bahan evaluasi proses dan hasil pelaksanaan program Bimbingan dan Konseling.\n4. Merumuskan tindak lanjut dan rekomendasi perbaikan untuk peningkatan mutu layanan pada periode berikutnya.`, { fontSize: 10 });

				tulisSubJudul("D. Dasar Hukum");
				tulisParagraf(`Penyusunan dan pelaksanaan program Bimbingan dan Konseling ini berlandaskan pada:\n1. Undang-Undang Nomor 20 Tahun 2003 Tentang Sistem Pendidikan Nasional, yang menegaskan pengakuan konselor sebagai salah satu kualifikasi pendidik yang berperan aktif dalam memfasilitasi perkembangan peserta didik secara optimal.\n2. Permendikbud Nomor 111 Tahun 2014 Tentang Bimbingan dan Konseling pada Pendidikan Dasar dan Pendidikan Menengah, yang menjadi payung hukum utama penyelenggaraan layanan BK komprehensif, terencana, dan berkelanjutan di sekolah.\n3. Pedoman Operasional Penyelenggaraan (POP) BK Tahun 2016 Pedoman teknis operasional resmi dari Kementerian Pendidikan dan Kebudayaan yang memandu tahap perencanaan, pelaksanaan, hingga evaluasi program layanan BK di sekolah.\n4. Program Kerja Bimbingan dan Konseling ${s.nama || 'sekolah ini'} Tahun Ajaran ${filters.tahunAjar}.`, { fontSize: 10 });

				lineHeight = lineHeightAsli; // kembalikan normal untuk BAB selanjutnya
				
                // =========================================================================
                // BAB II: PROGRAM KERJA & KESESUAIAN HASIL ASESMEN
                // =========================================================================
                tulisJudulBab("BAB II", "PROGRAM KERJA DAN KESESUAIAN RENCANA PROGRAM/ASESMEN");

                tulisSubJudul("A. Dasar Penyusunan Program");
				tulisParagraf(`Pelaksanaan Program Bimbingan dan Konseling untuk periode ${tahunAjarLabel}, Semester ${textSemester}, dilandasi oleh analisis komprehensif terhadap hasil asesmen kebutuhan (Need Assessment) peserta didik serta tingkat pencapaian Standar Kompetensi Kemandirian Peserta Didik (SKKPD). Proses asesmen ini telah diselenggarakan secara sistematis dan terstruktur sebelum program diimplementasikan, guna memastikan bahwa seluruh rancangan layanan sangat relevan, responsif, dan tepat sasaran sesuai dengan dinamika riil perkembangan siswa. 

				Selain berpedoman pada profil kebutuhan peserta didik, penyusunan program ini juga dikalibrasikan dengan visi, misi, dan tujuan pendidikan institusi sekolah, serta mengacu pada Pedoman Operasional Penyelenggaraan (POP) Bimbingan dan Konseling. Pendekatan terintegrasi ini dirancang untuk memfasilitasi perkembangan holistik peserta didik yang mencakup empat bidang layanan utama, yakni: pengembangan pribadi, sosial, belajar, dan karir. 

				Adapun rincian komprehensif terkait Dokumen Program Kerja tahunan maupun semesteran, instrumen pengumpulan data yang digunakan, beserta matriks penjabaran Hasil Asesmen Kebutuhan secara lengkap diadministrasikan dalam berkas terpisah. Dokumen tersebut berfungsi sebagai lampiran pendukung yang tidak terpisahkan dari laporan ini, sekaligus wujud nyata akuntabilitas dan profesionalitas guru Bimbingan dan Konseling dalam merencanakan layanan pendidikan yang bermutu.`);
								
                tulisSubJudul("B. Kesesuaian Program dengan Pelaksanaan");
                tulisParagraf(evaluasi.Kesesuaian_Program, { fallback: "Tidak ada catatan khusus untuk bagian ini." });

                // =========================================================================
                // BAB III: REKAPITULASI PELAKSANAAN LAYANAN
                // =========================================================================
                tulisJudulBab("BAB III", "REKAPITULASI PELAKSANAAN LAYANAN DAN LAPORAN LAYANAN");

                // Grafik digambar sebagai vektor agar tajam saat dicetak
                const NAVY = [15, 30, 50], ABU = [232, 235, 240], REDUP = [100, 100, 100];
                const WARNA_BIDANG = [[15, 30, 50], [62, 96, 140], [128, 160, 196], [190, 208, 228], [210, 210, 210]];
                const teks = (t, x, yy, o = {}) => {
                    doc.setFont(SUPERAPP_FONT, o.tebal ? 'bold' : 'normal'); doc.setFontSize(o.ukuran || 9);
                    doc.setTextColor(...(o.warna || NAVY));
                    doc.text(String(t), x, yy, { align: o.rata || 'left' });
                    doc.setTextColor(0, 0, 0);
                };
                const kotak = (x, yy, w, h, warna) => { if (w > 0 && h > 0) { doc.setFillColor(...warna); doc.rect(x, yy, w, h, 'F'); } };
                const catatan = (t) => {
                    doc.setFont(SUPERAPP_FONT, 'italic'); doc.setFontSize(9);
                    const baris = doc.splitTextToSize(t, contentWidth);
                    cekHalamanBaru(baris.length * 4.5 + 3);
                    doc.setTextColor(...REDUP); doc.text(baris, marginLR, y); doc.setTextColor(0, 0, 0);
                    y += baris.length * 4.5 + 4;
                };
                let huruf = 0;
                const bagian = (judul, tinggi) => { cekHalamanBaru(tinggi + 14); tulisSubJudul(`${String.fromCharCode(65 + huruf++)}. ${judul}`); };
                const tabel = (head, body, kolom = {}, opsi = {}) => {
                    doc.autoTable({
                        startY: y, head: [head], body, theme: 'grid',
                        styles: { font: SUPERAPP_FONT, fontSize: 9.5, cellPadding: 1.8, textColor: 20, lineColor: [190, 196, 205], lineWidth: 0.15 },
                        headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold', halign: 'center' },
                        alternateRowStyles: { fillColor: [247, 248, 250] },
                        columnStyles: kolom, margin: { left: marginLR, right: marginLR, top: marginTop, bottom: marginBottom }, ...opsi
                    });
                    y = doc.lastAutoTable.finalY + 8;
                };
                const tengah = (w) => ({ cellWidth: w, halign: 'center' });

                // --- RINGKASAN ---
                const jmlAsuh = Number(filters.jumlahSiswaAsuh) || (metaData.siswa || []).length;
                const stTotal = Object.values(rekapData.status).reduce((a, v) => a + v.total, 0);
                const stSelesai = Object.values(rekapData.status).reduce((a, v) => a + v.selesai, 0);
                const persen = (a, b) => b ? `${Math.round(a / b * 100)}%` : '-';
                bagian('Ringkasan Capaian', 28);
                const lebarKotak = (contentWidth - 9) / 4;
                [[rekapData.totalLayanan, 'Kegiatan layanan'], [rekapData.totalSiswaUnik, 'Siswa terlayani'],
                 [persen(rekapData.totalSiswaUnik, jmlAsuh), `Dibanding ${jmlAsuh} siswa asuh`], [persen(stSelesai, stTotal), 'Status layanan selesai']
                ].forEach(([angka, label], i) => {
                    const x = marginLR + i * (lebarKotak + 3);
                    kotak(x, y, lebarKotak, 22, ABU); kotak(x, y, lebarKotak, 1.2, [180, 20, 20]);
                    teks(angka, x + lebarKotak / 2, y + 12, { ukuran: 18, tebal: true, rata: 'center' });
                    teks(label, x + lebarKotak / 2, y + 18, { ukuran: 8, warna: REDUP, rata: 'center' });
                });
                y += 30;

                // --- JENIS LAYANAN (batang mendatar) ---
                const layananUrut = Object.entries(rekapData.layanan).sort((a, b) => b[1] - a[1]);
                bagian('Jumlah Kegiatan per Jenis Layanan', layananUrut.length * 6.5 + 8);
                const maksL = Math.max(1, ...layananUrut.map(a => a[1]));
                layananUrut.forEach(([nama, v]) => {
                    teks(nama, marginLR + 48, y + 3.6, { rata: 'right' });
                    const w = (contentWidth - 65) * v / maksL;
                    kotak(marginLR + 51, y, contentWidth - 65, 4.8, [244, 245, 247]);
                    kotak(marginLR + 51, y, w, 4.8, NAVY);
                    teks(v, marginLR + contentWidth, y + 3.6, { tebal: true, rata: 'right' });
                    y += 6.5;
                });
                y += 3;
                if (rekapData.totalLayanan) catatan(`Layanan terbanyak: ${layananUrut.filter(a => a[1] === maksL).map(a => a[0]).join(', ')} (${maksL} kegiatan).`);

                // --- TREN BULANAN (kolom) ---
                const NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
                bagian('Tren Kegiatan per Bulan', 62);
                const maksB = Math.max(1, ...rekapData.bulanan.map(b => b.jumlah));
                const slot = contentWidth / rekapData.bulanan.length, dasar = y + 45;
                rekapData.bulanan.forEach((b, i) => {
                    const h = 38 * b.jumlah / maksB, x = marginLR + i * slot + slot * 0.2;
                    kotak(x, dasar - h, slot * 0.6, h, NAVY);
                    teks(b.jumlah, x + slot * 0.3, dasar - h - 1.5, { tebal: true, rata: 'center' });
                    teks(NAMA_BULAN[b.bulan - 1], x + slot * 0.3, dasar + 5, { warna: REDUP, rata: 'center' });
                });
                doc.setDrawColor(150, 150, 150); doc.setLineWidth(0.2); doc.line(marginLR, dasar, marginLR + contentWidth, dasar); doc.setDrawColor(0, 0, 0);
                y = dasar + 12;
                if (rekapData.tanpaTanggal) catatan(`${rekapData.tanpaTanggal} kegiatan tidak masuk grafik karena tanggalnya kosong atau di luar periode.`);

                // --- BIDANG BIMBINGAN (batang 100%) ---
                const bidangArr = [...Object.entries(rekapData.bidang), ['Belum diisi', rekapData.bidangKosong]];
                const totalB = bidangArr.reduce((a, b) => a + b[1], 0);
                bagian('Sebaran Bidang Bimbingan', 30);
                let xb = marginLR;
                if (!totalB) kotak(xb, y, contentWidth, 8, ABU);
                bidangArr.forEach(([, v], i) => { const w = totalB ? contentWidth * v / totalB : 0; kotak(xb, y, w, 8, WARNA_BIDANG[i]); xb += w; });
                y += 13;
                bidangArr.forEach(([nama, v], i) => {
                    const x = marginLR + i * (contentWidth / 5);
                    kotak(x, y - 2.8, 3, 3, WARNA_BIDANG[i]);
                    teks(nama, x + 4.5, y);
                    teks(`${v} (${persen(v, totalB)})`, x + 4.5, y + 4.5, { tebal: true });
                });
                y += 13;

                // --- SEBARAN PER KELAS ---
                // Urutan tingkat mengikuti angka romawi (VII, VIII, IX, ...)
                const urutRomawi = k => ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'].indexOf((k.match(/^[IVX]+/) || [''])[0]);
                const kelasArr = Object.keys(rekapData.perKelas).sort((a, b) => urutRomawi(a) - urutRomawi(b) || a.localeCompare(b, 'id', { numeric: true }));
                if (kelasArr.length) {
                    bagian('Sebaran Layanan per Kelas', 30);
                    const kunciB = ['Pribadi', 'Sosial', 'Belajar', 'Karir', 'Lain'];
                    const maksK = Math.max(1, ...kelasArr.flatMap(k => kunciB.map(b => rekapData.perKelas[k][b])));
                    tabel(['Kelas', 'Pribadi', 'Sosial', 'Belajar', 'Karir', 'Belum diisi', 'Jumlah'],
                        kelasArr.map(k => [k, ...kunciB.map(b => rekapData.perKelas[k][b]), kunciB.reduce((a, b) => a + rekapData.perKelas[k][b], 0)]),
                        { 0: { fontStyle: 'bold' } },
                        { styles: { font: SUPERAPP_FONT, fontSize: 9.5, cellPadding: 1.8, textColor: 20, halign: 'center', lineColor: [190, 196, 205], lineWidth: 0.15 },
                          didParseCell: (d) => {
                              if (d.section !== 'body' || d.column.index < 1 || d.column.index > 5) return;
                              const t = Number(d.cell.raw) / maksK;
                              if (t > 0) d.cell.styles.fillColor = [Math.round(240 - 110 * t), Math.round(245 - 90 * t), Math.round(250 - 60 * t)];
                          } });
                    catatan('Kegiatan yang diikuti siswa dari beberapa kelas dihitung pada tiap kelas.');
                }

                // --- STATUS LAYANAN ---
                const statusArr = Object.entries(rekapData.status);
                if (statusArr.length) {
                    bagian('Status Tindak Lanjut Layanan', 30);
                    tabel(['Jenis Layanan', 'Rincian Status', 'Jumlah', 'Selesai'],
                        statusArr.map(([k, v]) => [k, Object.entries(v.rincian).map(([st, n]) => `${st}: ${n}`).join(', '), v.total, persen(v.selesai, v.total)]),
                        { 0: { cellWidth: 45 }, 2: tengah(22), 3: tengah(22) });
                }

                // --- GANJIL vs GENAP (khusus laporan tahunan) ---
                if (filters.semester === 'Semua') {
                    bagian('Perbandingan Semester Ganjil dan Genap', 40);
                    const selisih = (a, b) => b - a > 0 ? `+${b - a}` : `${b - a}`;
                    const isi = Object.entries(rekapData.banding).map(([k, v]) => [k, v.Ganjil, v.Genap, selisih(v.Ganjil, v.Genap)]);
                    const g = isi.reduce((a, r) => a + r[1], 0), n = isi.reduce((a, r) => a + r[2], 0);
                    tabel(['Jenis Layanan', 'Ganjil', 'Genap', 'Selisih'], [...isi, ['Jumlah', g, n, selisih(g, n)]], { 1: tengah(28), 2: tengah(28), 3: tengah(28) });
                }

                // --- REKAP PESERTA PER JENIS LAYANAN DAN PER KELAS (tanpa nama) ---
                const layananAda = Object.keys(rekapData.layanan).filter(k => rekapData.layanan[k] > 0);
                bagian('Rekapitulasi Peserta per Jenis Layanan', 30);
                if (!layananAda.length) catatan('Belum ada data pada periode ini.'); else {
                    tabel(['Jenis Layanan', 'Kegiatan', 'Jumlah Siswa'],
                        layananAda.map(k => { const p = rekapData.peserta[k]; return [k, rekapData.layanan[k], p && !p.pertemuan ? p.siswa.size : '-']; }),
                        { 1: tengah(35), 2: tengah(35) });

                }

                // --- RINCIAN PER KELAS: semua kelas tampil, jenis layanan berderet ke bawah ---
                const rapi = v => String(v || '').replace(/kelas/ig, '').replace(/\s+/g, '').toUpperCase();
                const semuaKelas = new Set((metaData.siswa || []).map(sw => rapi(sw.kelas)));
                Object.values(rekapData.peserta).forEach(p => Object.keys(p.kelas).forEach(k => semuaKelas.add(k)));
                // Urutan romawi: VII, VIII, IX, X, XI, XII
                const ROMAWI = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12 };
                const tingkat = k => (k.match(/^(XII|XI|X|IX|VIII|VII|VI|IV|V|III|II|I|\d+)/) || [''])[0];
                const nilaiTingkat = k => ROMAWI[tingkat(k)] || Number(tingkat(k)) || 99;
                const daftarKelas = [...semuaKelas].filter(k => k && k !== '-').sort((a, b) => nilaiTingkat(a) - nilaiTingkat(b) || a.localeCompare(b, 'id', { numeric: true }));
                if (semuaKelas.has('-') && Object.values(rekapData.peserta).some(p => p.kelas['-'])) daftarKelas.push('-');

                if (daftarKelas.length) {
                    bagian('Rincian Layanan per Kelas', 40);
                    let tingkatAktif = null;
                    daftarKelas.forEach(c => {
                        const baris = layananAda.filter(k => rekapData.peserta[k] && rekapData.peserta[k].kelas[c]).map(k => {
                            const p = rekapData.peserta[k], v = p.kelas[c];
                            return [k, p.pertemuan ? `${v} pertemuan` : `${v.size} siswa`];
                        });
                        const isiBaris = baris.length ? baris : [['Tidak ada layanan', '-']];
                        const tg = tingkat(c);
                        const gantiTingkat = tg && tg !== tingkatAktif;
                        // Judul tingkat dan tabel kelas tidak dipisah halaman
                        cekHalamanBaru((isiBaris.length + 1) * 6.5 + (gantiTingkat ? 10 : 2));
                        if (gantiTingkat) { teks(`KELAS ${tg}`, marginLR, y + 3, { tebal: true, ukuran: 11 }); y += 7; tingkatAktif = tg; }
                        tabel([{ content: c === '-' ? 'Kelas belum tercatat' : c, styles: { halign: 'left' } }, 'Jumlah'], isiBaris, { 1: tengah(45) }, { pageBreak: 'avoid' });
                        y -= 3;
                    });
                    y += 3;
                    catatan('Bimbingan Klasikal dan Layanan Lintas Kelas dihitung per pertemuan sesuai kelas sasaran. Layanan lain dihitung per siswa.');
                }

                const batang = (data, warna) => {
                    const maks = Math.max(1, ...data.map(a => a[1]));
                    data.forEach(([nama, v]) => {
                        doc.setFontSize(9);
                        const label = doc.splitTextToSize(String(nama), 48);
                        const tinggi = Math.max(6.5, label.length * 4 + 2);
                        cekHalamanBaru(tinggi);
                        teks(label[0], marginLR + 48, y + 3.6, { rata: 'right' });
                        label.slice(1).forEach((l, n) => teks(l, marginLR + 48, y + 7.6 + n * 4, { rata: 'right' }));
                        kotak(marginLR + 51, y, contentWidth - 65, 4.8, [244, 245, 247]);
                        kotak(marginLR + 51, y, (contentWidth - 65) * v / maks, 4.8, warna);
                        teks(v, marginLR + contentWidth, y + 3.6, { tebal: true, rata: 'right' });
                        y += tinggi;
                    });
                    y += 6;
                };
                const kosong = () => catatan('Belum ada data pada periode ini.');

                // --- TOPIK LAYANAN ---
                [['Topik Bimbingan Klasikal', rekapData.topikKlasikal, 'Sasaran'], ['Topik Bimbingan Kelompok', rekapData.topikKelompok, 'Kelas']].forEach(([judul, data, kolom]) => {
                    bagian(judul, 30);
                    if (!data.length) return kosong();
                    tabel(['Tanggal', 'Topik', kolom, 'Peserta', 'Bidang'], data, { 0: tengah(27), 2: tengah(28), 3: tengah(18), 4: tengah(24) });
                });

                // --- PELANGGARAN (data bersama seluruh Guru BK, tanpa nama) ---
                const L = rekapData.pelanggaran, MERAH = [150, 35, 35];
                bagian('Rekapitulasi Pelanggaran Tata Tertib (Tingkat Sekolah)', 40);
                if (!L.total) kosong(); else {
                    catatan(`${L.total} catatan pelanggaran dari seluruh Guru BK. Lima jenis terbanyak:`);
                    batang(L.jenis.slice(0, 5), MERAH);
                    cekHalamanBaru(55);
                    teks('Tren per bulan', marginLR, y, { tebal: true }); y += 6;
                    const maks = Math.max(1, ...L.bulanan.map(b => b.jumlah));
                    const lebar = contentWidth / L.bulanan.length, alas = y + 34;
                    L.bulanan.forEach((b, i) => {
                        const h = 28 * b.jumlah / maks, x = marginLR + i * lebar + lebar * 0.2;
                        kotak(x, alas - h, lebar * 0.6, h, MERAH);
                        teks(b.jumlah, x + lebar * 0.3, alas - h - 1.5, { tebal: true, rata: 'center' });
                        teks(NAMA_BULAN[b.bulan - 1], x + lebar * 0.3, alas + 5, { warna: REDUP, rata: 'center' });
                    });
                    y = alas + 12;
                    tabel(['Kelas', 'Jumlah Catatan'], L.kelas, { 1: tengah(45) });
                    tabel(['Status Pembinaan', 'Jumlah Catatan'], L.status, { 1: tengah(45) });
                }

                // --- PRESTASI ---
                const P = rekapData.prestasi;
                bagian('Rekapitulasi Prestasi Siswa (Tingkat Sekolah)', 50);
                if (!P.total) kosong(); else {
                    batang(P.tingkat, NAVY);
                    tabel(['Tanggal', 'Prestasi', 'Tingkat', 'Kelas'], P.daftar, { 0: tengah(27), 2: tengah(35), 3: tengah(22) });
                }

                // --- TUGAS TAMBAHAN ---
                bagian('Tugas Tambahan Guru BK', 40);
                if (!rekapData.tugas.daftar.length) kosong(); else {
                    batang(rekapData.tugas.jenis, NAVY);
                    tabel(['Tanggal', 'Jenis', 'Nama Kegiatan', 'Peran'], rekapData.tugas.daftar, { 0: tengah(27), 1: { cellWidth: 42 }, 3: { cellWidth: 35 } });
                }

                // =========================================================================
                // BAB IV: EVALUASI
                // =========================================================================
                tulisJudulBab("BAB IV", "EVALUASI");

                tulisSubJudul("A. Evaluasi Proses");
                tulisParagraf(evaluasi.Evaluasi_Proses);

                tulisSubJudul("B. Evaluasi Hasil");
                tulisParagraf(evaluasi.Evaluasi_Hasil);

                tulisSubJudul("C. Faktor Pendukung dan Penghambat");
                tulisParagraf(evaluasi.Faktor_Pendukung_Penghambat);

                tulisSubJudul("D. Tindak Lanjut");
                tulisParagraf(evaluasi.Tindak_Lanjut_Akhir);

                // =========================================================================
                // BAB V: KESIMPULAN
                // =========================================================================
                tulisJudulBab("BAB V", "KESIMPULAN");
                tulisParagraf(evaluasi.Kesimpulan_Akhir);

                // =========================================================================
                // LEMBAR PENGESAHAN
                // =========================================================================
                doc.addPage();
                y = marginTop + 15;
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(13);
                doc.text("LEMBAR PENGESAHAN", centerX, y, { align: 'center' });
                y += 4;
                doc.setLineWidth(0.4); doc.line(centerX - 25, y, centerX + 25, y);
                y += 15;

                doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(11);
				tulisParagraf(`Demikian Laporan Pelaksanaan Program Bimbingan dan Konseling untuk periode ${tahunAjarLabel}, Semester ${textSemester} ini disusun secara komprehensif sebagai wujud akuntabilitas dan profesionalitas kinerja Guru Bimbingan dan Konseling. Seluruh data, hasil evaluasi layanan, serta rekam jejak tindak lanjut yang tertuang di dalam dokumen ini telah dihimpun, diverifikasi, dan diperiksa dengan sebenar-benarnya berdasarkan pelaksanaan aktual di lapangan. Laporan ini diserahkan untuk dapat dipergunakan sebagaimana mestinya, sekaligus diharapkan mampu menjadi bahan pertimbangan evaluatif dan acuan strategis bagi pemangku kepentingan (stakeholders) sekolah dalam upaya peningkatan mutu layanan bimbingan dan konseling di masa yang akan datang.`);

                y += 10;
                cekHalamanBaru(70);

                const kotaPengesahan = SUPERAPP_KOTA();
				const tanggalPengesahan = tglCetak();

				const colKiri = centerX - 45;
				const colKanan = centerX + 45;

				doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(11);
				doc.text("Mengetahui,", colKiri, y, { align: 'center' });
				doc.text(`${kotaPengesahan}, ${tanggalPengesahan}`, colKanan, y, { align: 'center' });
				y += 6;
				doc.text(SUPERAPP_JABATAN(metaData.sekolah), colKiri, y, { align: 'center' });
				doc.text("Guru BK Pelapor,", colKanan, y, { align: 'center' });
				y += 24; // Ruang kosong untuk tanda tangan basah

				doc.setFont(SUPERAPP_FONT, "bold");
				doc.text(s.kepsek || "Nama " + SUPERAPP_JABATAN(metaData.sekolah), colKiri, y, { align: 'center' });
				doc.text(guruBK.nama || "Nama Guru BK", colKanan, y, { align: 'center' });
				y += 5;

				doc.setFont(SUPERAPP_FONT, "normal");
				doc.text(`${SUPERAPP_NOID((metaData.sekolah || {}).status_kepsek, s.nip_kepsek || '-')}`, colKiri, y, { align: 'center' });
				doc.text(`${SUPERAPP_NOID(guruBK.status_id, guruBK.nip || '-')}`, colKanan, y, { align: 'center' });

                // =========================================================================
                // TAMPILKAN FILE PDF (BUKA DI TAB BARU, BUKAN AUTO DOWNLOAD)
                // =========================================================================
                const namaFile = `Laporan_Akhir_BK_${filters.tahunAjar.replace('/','-')}_${filters.semester}.pdf`;
                const blob = doc.output('blob');
                window.open(URL.createObjectURL(blob), '_blank');
                Swal.close();

                Swal.fire({
                    icon: 'success',
                    title: '<span class="text-blue-700 dark:text-blue-400 font-black">Laporan Akhir Berhasil Dibuat!</span>',
                    html: `<p class="text-sm text-slate-500 dark:text-slate-400">Dokumen <strong>${namaFile}</strong> telah dibuka di tab baru.</p>`,
                    confirmButtonText: 'Selesai',
                    buttonsStyling: false,
                    customClass: {
                        popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl shadow-2xl',
                        confirmButton: 'px-6 py-3 bg-gradient-to-r from-blue-600 to-indigo-700 text-white font-bold rounded-xl shadow-lg hover:-translate-y-1 transition-all mx-2 btn-press'
                    }
                });

            } catch(e) {
                Swal.close();
                Swal.fire("Gagal Membuat PDF", e.message || "Terjadi kesalahan saat menyusun dokumen.", "error");
                console.error(e);
            }
        }
		
		// =========================================================================
        // COVER UNIVERSAL — POPUP INPUT
        // =========================================================================
        function bukaPopupCoverUniversal() {
            Swal.fire({
                title: '<span class="text-red-700 dark:text-red-400 font-black tracking-wide">CETAK COVER LAPORAN</span>',
                html: `
                    <div class="text-left mt-4 space-y-4">
                        <div class="bg-red-50 dark:bg-red-900/30 p-3 rounded-xl mb-2 border border-red-100 dark:border-red-800 flex gap-3 items-start">
                            <i class="fa-solid fa-circle-info text-red-500 mt-0.5"></i>
                            <p class="text-xs text-red-700 dark:text-red-300 leading-relaxed">Cover ini berlaku untuk semua jenis layanan. Isi judul sesuai laporan yang ingin Anda cetak.</p>
                        </div>
                        <div>
                            <label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Judul Cover</label>
                            <textarea id="cover-judul" rows="4" placeholder="Contoh: LAPORAN KEGIATAN KONSELING INDIVIDU" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-red-500 shadow-sm outline-none resize-y leading-relaxed">LAPORAN PELAKSANAAN PROGRAM BIMBINGAN DAN KONSELING</textarea>
                            <p class="text-[10px] text-slate-400 mt-1 ml-1">Boleh tekan Enter untuk membuat baris baru pada judul.</p>
                        </div>
                        <div>
                            <label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Tahun Ajaran</label>
                            <select id="cover-tahun-ajar" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-red-500 shadow-sm outline-none cursor-pointer">
                                ${(metaData.tahunAjar || []).map(t => `<option value="${t}" ${t === (metaData.sekolah?.tahun_ajar || '') ? 'selected' : ''}>${t}</option>`).join('')}
                            </select>
                        </div>
                        <div>
                            <label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Semester</label>
                            <select id="cover-semester" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-red-500 shadow-sm outline-none cursor-pointer">
                                <option value="Ganjil">Semester Ganjil</option>
                                <option value="Genap">Semester Genap</option>
                                <option value="Semua">Ganjil &amp; Genap (Tahunan)</option>
                            </select>
                        </div>
                    </div>
                `,
                icon: 'none',
                showCancelButton: true,
                confirmButtonText: '<i class="fa-solid fa-print mr-2"></i> Cetak Cover',
                cancelButtonText: 'Batal',
                buttonsStyling: false,
                customClass: {
                    popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl shadow-2xl',
                    confirmButton: 'px-6 py-3 bg-gradient-to-r from-rose-600 to-slate-800 text-white font-bold rounded-xl shadow-lg hover:-translate-y-1 transition-all mx-2 btn-press',
                    cancelButton: 'px-6 py-3 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-300 dark:hover:bg-slate-700 transition-all mx-2 btn-press'
                },
                preConfirm: () => {
                    const judul = document.getElementById('cover-judul').value.trim();
                    if (!judul) {
                        Swal.showValidationMessage('Judul cover tidak boleh kosong');
                        return false;
                    }
                    return {
                        judul: judul,
                        tahunAjar: document.getElementById('cover-tahun-ajar').value,
                        semester: document.getElementById('cover-semester').value
                    };
                }
            }).then((res) => {
                if (res.isConfirmed) cetakCoverUniversal(res.value);
            });
        }

        // =========================================================================
        // COVER UNIVERSAL — GENERATE PDF (1 HALAMAN, BERDIRI SENDIRI)
        // =========================================================================
        async function cetakCoverUniversal(data) {
            Swal.fire({ title: 'Menyusun Cover...', html: 'Menata logo, kop sekolah, dan judul laporan...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

            try {
                const { jsPDF } = window.jspdf;
                const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [215.9, 330.2] }); // F4 Portrait
                const s = metaData.sekolah || {};
                const guruBK = currentUser || {};
                const pageWidth = doc.internal.pageSize.getWidth();
                const pageHeight = doc.internal.pageSize.getHeight();
                const centerX = pageWidth / 2;
                const marginLR = 15;

                const textSemester = data.semester === 'Semua' ? 'Ganjil dan Genap' : data.semester;
                let labelTahunBersih = (data.tahunAjar || '').toUpperCase().replace(/(TAHUN AJARAN|TAHUN PELAJARAN)\s*/g, '');

                doc.setFont(SUPERAPP_FONT, "normal");
                const urlKiri = s.logo_kiri || s.logo_url || "";
                const urlKanan = s.logo_kanan || "";

                // --- AKSEN GARIS MEWAH (MERAH ELEGAN) ---
                doc.setDrawColor(180, 20, 20);
                doc.setLineWidth(1);
                doc.line(marginLR, 15, marginLR, pageHeight - 15);

                // --- KOP SEKOLAH (KIRI ATAS) ---
                let coverY = 25;
                const paddingKiri = marginLR + 6;
                const kananX = pageWidth - marginLR;

                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(16);
                doc.setTextColor(15, 30, 50);
                // Nama sekolah dibungkus agar tidak menimpa label "BIMBINGAN DAN KONSELING" di kanan atas
                const labelUnitCover = (s.judul_bk || "BIMBINGAN DAN KONSELING").toUpperCase();
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(10);
                const lebarLabelCover = doc.getTextWidth(labelUnitCover);
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(16);
                // Huruf nama sekolah otomatis mengecil (16 -> min 8) supaya muat satu baris dan tidak menimpa label
                const teksNamaCover = (s.nama || "NAMA SEKOLAH").toUpperCase();
                const lebarMaxNamaCover = Math.max(40, kananX - paddingKiri - lebarLabelCover - 10);
                let fontNamaCover = 16;
                doc.setFontSize(fontNamaCover);
                while (fontNamaCover > 8 && doc.getTextWidth(teksNamaCover) > lebarMaxNamaCover) { fontNamaCover -= 0.5; doc.setFontSize(fontNamaCover); }
                const barisNamaCover = doc.splitTextToSize(teksNamaCover, lebarMaxNamaCover); // cadangan: baru turun baris jika pada 8 pt masih terlalu panjang
                doc.text(barisNamaCover, paddingKiri, coverY);
                const tambahNamaCover = (barisNamaCover.length - 1) * (fontNamaCover * 0.44);

                doc.setFont(SUPERAPP_FONT, "italic"); doc.setFontSize(9.5);
                doc.setTextColor(100, 100, 100);
                const alamatCover = doc.splitTextToSize(s.alamat || "", pageWidth * 0.55);
                doc.text(alamatCover, paddingKiri, coverY + 6 + tambahNamaCover);

                // --- LABEL UNIT (KANAN ATAS) ---
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(10);
                doc.setTextColor(180, 20, 20);
                doc.text((s.judul_bk || "BIMBINGAN DAN KONSELING").toUpperCase(), kananX, coverY, { align: 'right' });

                // --- TENGAH: LOGO & JUDUL ---
                let mY = coverY + 45;

                const logoSize = 32;
                const gapAntar = 20;

                // Kalau cuma salah satu logo yang ada, taruh persis di tengah.
                // Kalau dua-duanya ada, baru pakai posisi kiri-kanan berdampingan.
                let logoKiriX, logoKananX;
                if (urlKiri && urlKanan) {
                    logoKiriX = centerX - logoSize - (gapAntar / 2);
                    logoKananX = centerX + (gapAntar / 2);
                } else {
                    logoKiriX = centerX - (logoSize / 2);
                    logoKananX = centerX - (logoSize / 2);
                }

                if (urlKiri) { const imgD = await getBase64FromUrl(urlKiri); if (imgD) doc.addImage(imgD, 'PNG', logoKiriX, mY, logoSize, logoSize); }
                if (urlKanan) { const imgD2 = await getBase64FromUrl(urlKanan); if (imgD2) doc.addImage(imgD2, 'PNG', logoKananX, mY, logoSize, logoSize); }

                mY += logoSize + 26;

                // --- JUDUL COVER (BEBAS DARI INPUT USER) ---
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(20);
                doc.setTextColor(15, 30, 50);
                const judulLines = doc.splitTextToSize((data.judul || "LAPORAN").toUpperCase(), pageWidth * 0.7);
                judulLines.forEach((line) => {
                    doc.text(line, centerX, mY, { align: 'center' });
                    mY += 9;
                });

                // --- SEMESTER & TAHUN AJARAN ---
                mY += 4;
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
                doc.setTextColor(180, 20, 20);
                doc.text(`SEMESTER ${textSemester.toUpperCase()}`, centerX, mY, { align: 'center' });

                mY += 6;
                doc.text(`TAHUN PELAJARAN ${labelTahunBersih}`, centerX, mY, { align: 'center' });

                mY += 10;
                doc.setDrawColor(180, 20, 20);
                doc.setLineWidth(1.5);
                doc.line(centerX - 40, mY, centerX + 40, mY);

                // --- KANAN BAWAH: INFORMASI PENYUSUN ---
                let infoBawahY = pageHeight - 45;

                doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(10);
                doc.setTextColor(100, 100, 100);
                doc.text("Disusun oleh:", kananX, infoBawahY, { align: 'right' });

                infoBawahY += 6;
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(14);
                doc.setTextColor(15, 30, 50);
                doc.text(guruBK.nama || "Nama Guru BK", kananX, infoBawahY, { align: 'right' });

                infoBawahY += 5;
                doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(10);
                doc.setTextColor(100, 100, 100);
                doc.text(`${SUPERAPP_NOID(guruBK.status_id, guruBK.nip || '-')}`, kananX, infoBawahY, { align: 'right' });

                infoBawahY += 8;
                const tahunBerjalan = new Date().getFullYear().toString();
                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
                doc.setTextColor(15, 30, 50);
                doc.text(tahunBerjalan, kananX, infoBawahY, { align: 'right' });

                doc.setDrawColor(0, 0, 0);
                doc.setTextColor(0, 0, 0);

                const namaFile = `Cover - ${data.judul.replace(/\n/g, ' ')} - ${textSemester} ${data.tahunAjar}.pdf`;
                const blob = doc.output('blob');
                window.open(URL.createObjectURL(blob), '_blank');
                Swal.close();

            } catch (e) {
                Swal.close();
                Swal.fire("Gagal Membuat Cover", e.message || "Terjadi kesalahan saat menyusun dokumen.", "error");
                console.error(e);
            }
        }
		
		// =========================================================================
        // LAPORAN PELANGGARAN PESERTA DIDIK — POPUP FILTER
        // =========================================================================
        function bukaPopupLaporanPelanggaran() {
            if (!cachedAllServices) {
                Swal.fire("Data Belum Siap", "Sistem sedang mensinkronkan data, tunggu sebentar lalu klik lagi.", "info");
                return;
            }

            // Kumpulkan daftar kelas unik dari database siswa
            let daftarKelas = [];
            if (metaData && metaData.siswa) {
                const setKelas = new Set();
                metaData.siswa.forEach(s => {
                    let c = s.kelas ? String(s.kelas).replace(/\s+/g, '').toUpperCase() : '';
                    if (c && c !== '-' && c !== 'NULL') setKelas.add(c);
                });
                daftarKelas = Array.from(setKelas).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
            }

            Swal.fire({
                title: '<span class="text-orange-600 dark:text-orange-400 font-black tracking-wide">LAPORAN PELANGGARAN PESERTA DIDIK</span>',
                html: `
                    <div class="text-left mt-4 space-y-4">
                        <div class="bg-orange-50 dark:bg-orange-900/30 p-3 rounded-xl mb-2 border border-orange-100 dark:border-orange-800 flex gap-3 items-start">
                            <i class="fa-solid fa-circle-info text-orange-500 mt-0.5"></i>
                            <p class="text-xs text-orange-700 dark:text-orange-300 leading-relaxed">Pilih parameter laporan. Kosongkan tanggal untuk membaca semua periode pada semester tersebut. Kosongkan kelas untuk menampilkan semua kelas.</p>
                        </div>
                        <div>
                            <label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Tahun Ajaran</label>
                            <select id="pel-tahun-ajar" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-orange-500 shadow-sm outline-none cursor-pointer">
                                <option value="Semua">-- Semua Tahun Ajaran --</option>
                                ${(metaData.tahunAjar || []).map(t => `<option value="${t}" ${t === (metaData.sekolah?.tahun_ajar || '') ? 'selected' : ''}>${t}</option>`).join('')}
                            </select>
                        </div>
                        <div>
                            <label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Filter Semester</label>
                            <select id="pel-semester" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-orange-500 shadow-sm outline-none cursor-pointer">
                                <option value="Semua">-- Semua Semester --</option>
                                <option value="Ganjil">Semester Ganjil</option>
                                <option value="Genap">Semester Genap</option>
                            </select>
                        </div>
                        <div class="flex gap-2">
                            <div class="flex-1">
                                <label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Dari Tgl (Opsional)</label>
                                <input type="date" id="pel-start" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-orange-500 shadow-sm outline-none">
                            </div>
                            <div class="flex-1">
                                <label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Sampai (Opsional)</label>
                                <input type="date" id="pel-end" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-orange-500 shadow-sm outline-none">
                            </div>
                        </div>
                        <div>
                            <label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Filter Kelas (Opsional, boleh pilih beberapa)</label>
                            <select id="pel-kelas" multiple size="5" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-orange-500 shadow-sm outline-none">
                                ${daftarKelas.map(k => `<option value="${k}">Kelas ${tampilkanNamaKelas(k)}</option>`).join('')}
                            </select>
                            <p class="text-[10px] text-slate-400 mt-1 ml-1">Tahan Ctrl (Windows) / Cmd (Mac) untuk pilih beberapa kelas. Kosongkan untuk semua kelas.</p>
                        </div>
                    </div>
                `,
                icon: 'none',
                showCancelButton: true,
                confirmButtonText: '<i class="fa-solid fa-print mr-2"></i> Cetak Laporan',
                cancelButtonText: 'Batal',
                buttonsStyling: false,
                customClass: {
                    popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl shadow-2xl',
                    confirmButton: 'px-6 py-3 bg-gradient-to-r from-orange-600 to-slate-800 text-white font-bold rounded-xl shadow-lg hover:-translate-y-1 transition-all mx-2 btn-press',
                    cancelButton: 'px-6 py-3 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-300 dark:hover:bg-slate-700 transition-all mx-2 btn-press'
                },
                preConfirm: () => {
                    const kelasSelect = document.getElementById('pel-kelas');
                    const kelasTerpilih = Array.from(kelasSelect.selectedOptions).map(o => o.value);
                    return {
                        tahunAjar: document.getElementById('pel-tahun-ajar').value,
                        semester: document.getElementById('pel-semester').value,
                        start: document.getElementById('pel-start').value,
                        end: document.getElementById('pel-end').value,
                        kelas: kelasTerpilih // [] artinya semua kelas
                    };
                }
            }).then((res) => {
                if (res.isConfirmed) processLaporanPelanggaran(res.value);
            });
        }

        // =========================================================================
        // LAPORAN PELANGGARAN PESERTA DIDIK — OLAH DATA
        // =========================================================================
        async function processLaporanPelanggaran(filters) {
            Swal.fire({ title: 'Menyusun Laporan...', html: 'Menyaring data pelanggaran sesuai filter...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

            try {
                const dataPelanggaran = (cachedAllServices && cachedAllServices['19_Catatan_Pelanggaran']) || [];
                const startDate = filters.start ? new Date(filters.start).setHours(0, 0, 0, 0) : null;
                const endDate = filters.end ? new Date(filters.end).setHours(23, 59, 59, 999) : null;
                const filterKelasSet = filters.kelas && filters.kelas.length > 0 ? new Set(filters.kelas) : null;

                // Helper ambil JK siswa dari database master
                const getJK = (nama) => {
                    let jk = '-';
                    if (metaData && metaData.siswa && nama) {
                        const ds = metaData.siswa.find(x => x.nama.toLowerCase() === String(nama).toLowerCase());
                        if (ds) jk = (ds.kelamin || ds.Jenis_Kelamin || '-').toUpperCase().startsWith('P') ? 'P' : 'L';
                    }
                    return jk;
                };

                let listFiltered = [];

                dataPelanggaran.forEach(item => {
                    // Filter Tahun Ajaran
                    if (filters.tahunAjar !== 'Semua' && item['Tahun_Ajar'] !== filters.tahunAjar) return;
                    // Filter Semester
                    if (filters.semester !== 'Semua' && item['Semester'] !== filters.semester) return;
                    // Filter Tanggal
                    const dateVal = item['Tanggal_Layanan'] || item['Tanggal'];
                    if (dateVal) {
                        const itemDate = new Date(dateVal).getTime();
                        if (startDate && itemDate < startDate) return;
                        if (endDate && itemDate > endDate) return;
                    }
                    // Filter Kelas
                    let kelasRaw = item['Kelas'] ? String(item['Kelas']).replace(/\s+/g, '').toUpperCase() : '-';
                    if (filterKelasSet && !filterKelasSet.has(kelasRaw)) return;

                    const nama = item['Nama_Siswa'] || '-';
                    listFiltered.push({
                        nama: nama,
                        jk: getJK(nama),
                        kelas: item['Kelas'] || '-',
                        jenis: item['Jenis_Pelanggaran'] || 'Lainnya',
                        bentuk: item['Bentuk_Pelanggaran'] || 'Lainnya',
                        penjelasan: item['Penjelasan_Pelanggaran'] || '-',
                        tindakLanjut: item['Tindak_Lanjut'] || '-',
                        status: item['Status_Pembinaan'] || '-',
                        tanggal: dateVal || null
                    });
                });

                // Urutkan berdasarkan tanggal (terlama -> terbaru) untuk Bagian D
                listFiltered.sort((a, b) => {
                    if (!a.tanggal) return 1;
                    if (!b.tanggal) return -1;
                    return new Date(a.tanggal) - new Date(b.tanggal);
                });

                await cetakLaporanPelanggaranPDF(listFiltered, filters);
                Swal.close();

            } catch (e) {
                Swal.close();
                Swal.fire("Gagal Membuat Laporan", e.message || "Terjadi kesalahan saat menyusun dokumen.", "error");
                console.error(e);
            }
        }

        // =========================================================================
        // LAPORAN PELANGGARAN PESERTA DIDIK — GENERATE PDF
        // =========================================================================
        async function cetakLaporanPelanggaranPDF(listData, filters) {
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [215.9, 330.2] }); // F4 Portrait
            const s = metaData.sekolah || {};
            const pageWidth = doc.internal.pageSize.getWidth();
            const centerX = pageWidth / 2;
            const marginLR = 15;
            const contentWidth = pageWidth - (marginLR * 2);

            // --- FUNGSI CETAK KOP SURAT (DIPAKAI ULANG TIAP HALAMAN BARU) ---
            const cetakKop = async () => {
                doc.setFont(SUPERAPP_FONT, "normal");
                const pw = doc.internal.pageSize.getWidth();
                const cx = pw / 2;
                const urlKiri = s.logo_kiri || s.logo_url || "";
                const urlKanan = s.logo_kanan || "";
                if (urlKiri) { const imgD = await getBase64FromUrl(urlKiri); if (imgD) doc.addImage(imgD, 'PNG', 10, 10, 25, 25); }
                if (urlKanan) { const imgD2 = await getBase64FromUrl(urlKanan); if (imgD2) doc.addImage(imgD2, 'PNG', pw - 35, 10, 25, 25); }

                let y = 15;
                doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(12);
                y = window.SUPERAPP_KOP(doc, s, cx);
                doc.setLineWidth(0.8); doc.line(10, y, pw - 10, y);
                doc.setLineWidth(0.3); doc.line(10, y + 1.2, pw - 10, y + 1.2);

                return y;
            };

            // --- 1. KOP SURAT ---
            let currentY = await cetakKop();

            // --- 2. JUDUL LAPORAN ---
            currentY += 10;
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
            doc.text("LAPORAN PELANGGARAN PESERTA DIDIK", centerX, currentY, { align: 'center' });

            currentY += 5;
            const textSemester = filters.semester === 'Semua' ? 'Ganjil dan Genap' : filters.semester;
            const tahunAjarLabel = filters.tahunAjar === 'Semua' ? 'Semua Tahun Ajaran' : `Tahun Ajaran ${filters.tahunAjar}`;
            let periodeStr = `${tahunAjarLabel} | Semester: ${textSemester}`;
            if (filters.start && filters.end) {
                const d1 = new Date(filters.start).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
                const d2 = new Date(filters.end).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
                periodeStr += ` | Periode: ${d1} s.d. ${d2}`;
            }
            doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(10);
            doc.text(periodeStr, centerX, currentY, { align: 'center' });

            if (filters.kelas && filters.kelas.length > 0) {
                currentY += 5;
                doc.text(`Kelas: ${filters.kelas.join(', ')}`, centerX, currentY, { align: 'center' });
            }

            // --- 3. BAGIAN A: RINCIAN PELANGGARAN PER KELAS ---
            currentY += 10;
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
            doc.text("A. RINCIAN PELANGGARAN PER KELAS", marginLR, currentY);

            let rekapKelas = {};

            // PRE-FILL: tampilkan SEMUA kelas yang dipilih di filter (atau semua kelas sekolah jika filter kosong)
            // walaupun belum ada kasus pelanggarannya (nilainya 0)
            let daftarKelasTampil = [];
            if (filters.kelas && filters.kelas.length > 0) {
                daftarKelasTampil = filters.kelas;
            } else if (metaData && metaData.siswa) {
                const setKelas = new Set();
                metaData.siswa.forEach(s => {
                    let c = s.kelas ? String(s.kelas).replace(/\s+/g, '').toUpperCase() : '';
                    if (c && c !== '-' && c !== 'NULL') setKelas.add(c);
                });
                daftarKelasTampil = Array.from(setKelas);
            }
            daftarKelasTampil.forEach(kls => { rekapKelas[kls] = { L: 0, P: 0 }; });

            // Baru tambahkan data pelanggaran yang sudah difilter
            listData.forEach(p => {
                let kls = p.kelas ? String(p.kelas).replace(/\s+/g, '').toUpperCase() : '-';
                if (!rekapKelas[kls]) rekapKelas[kls] = { L: 0, P: 0 }; // jaga-jaga kelas di luar daftar (data lama/manual)
                if (p.jk === 'P') rekapKelas[kls].P++; else rekapKelas[kls].L++;
            });
            const sortedKelas = Object.entries(rekapKelas).sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));

            let totalL = 0, totalP = 0;
            const bodyA = sortedKelas.map((item, i) => {
                const total = item[1].L + item[1].P;
                totalL += item[1].L; totalP += item[1].P;
                return [i + 1, `Kelas ${tampilkanNamaKelas(item[0])}`, item[1].L, item[1].P, total];
            });
            bodyA.push([
                { content: 'TOTAL', colSpan: 2, styles: { halign: 'center', fontStyle: 'bold', fillColor: [240, 240, 240] } },
                { content: totalL, styles: { halign: 'center', fontStyle: 'bold', fillColor: [240, 240, 240] } },
                { content: totalP, styles: { halign: 'center', fontStyle: 'bold', fillColor: [240, 240, 240] } },
                { content: totalL + totalP, styles: { halign: 'center', fontStyle: 'bold', fillColor: [240, 240, 240] } }
            ]);

            doc.autoTable({
                startY: currentY + 3,
                showHead: 'firstPage',
                head: [['No', 'Kelas', 'Laki-laki', 'Perempuan', 'Total']],
                body: bodyA.length > 1 ? bodyA : [['-', 'Belum ada data', '-', '-', '-']],
                theme: 'grid',
                styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold', halign: 'center' },
                columnStyles: {
                    0: { cellWidth: 12, halign: 'center' },
                    1: { cellWidth: 'auto', fontStyle: 'bold' },
                    2: { cellWidth: 30, halign: 'center' },
                    3: { cellWidth: 30, halign: 'center' },
                    4: { cellWidth: 30, halign: 'center', fontStyle: 'bold' }
                },
                margin: { left: marginLR, right: marginLR }
            });

            // --- 4. BAGIAN B: RINCIAN PER JENIS PELANGGARAN ---
            currentY = doc.lastAutoTable.finalY + 10;
            if (currentY > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); currentY = 20; } // kop surat hanya di halaman pertama

            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
            doc.text("B. RINCIAN PELANGGARAN PER JENIS PELANGGARAN", marginLR, currentY);

            let countJenis = {};
            listData.forEach(p => { countJenis[p.jenis] = (countJenis[p.jenis] || 0) + 1; });
            const bodyB = Object.entries(countJenis).sort((a, b) => b[1] - a[1]).map((x, i) => [i + 1, x[0], `${x[1]} Kasus`]);

            doc.autoTable({
                startY: currentY + 3,
                showHead: 'firstPage',
                head: [['No', 'Jenis Pelanggaran', 'Total']],
                body: bodyB.length > 0 ? bodyB : [['-', 'Belum ada data', '-']],
                theme: 'grid',
                styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold', halign: 'center' },
                columnStyles: {
                    0: { cellWidth: 12, halign: 'center' },
                    1: { cellWidth: 'auto' },
                    2: { cellWidth: 30, halign: 'center', fontStyle: 'bold' }
                },
                margin: { left: marginLR, right: marginLR }
            });

            // --- 5. BAGIAN C: RINCIAN PER KATEGORI (BENTUK) PELANGGARAN ---
            currentY = doc.lastAutoTable.finalY + 10;
            if (currentY > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); currentY = 20; } // kop surat hanya di halaman pertama

            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
            doc.text("C. RINCIAN PELANGGARAN PER KATEGORI PELANGGARAN", marginLR, currentY);

            let countBentuk = {};
            listData.forEach(p => { countBentuk[p.bentuk] = (countBentuk[p.bentuk] || 0) + 1; });
            const bodyC = Object.entries(countBentuk).sort((a, b) => b[1] - a[1]).map((x, i) => [i + 1, x[0], `${x[1]} Kasus`]);

            doc.autoTable({
                startY: currentY + 3,
                showHead: 'firstPage',
                head: [['No', 'Kategori / Bentuk Pelanggaran', 'Total']],
                body: bodyC.length > 0 ? bodyC : [['-', 'Belum ada data', '-']],
                theme: 'grid',
                styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold', halign: 'center' },
                columnStyles: {
                    0: { cellWidth: 12, halign: 'center' },
                    1: { cellWidth: 'auto' },
                    2: { cellWidth: 30, halign: 'center', fontStyle: 'bold' }
                },
                margin: { left: marginLR, right: marginLR }
            });

            doc.setTextColor(0, 0, 0);

            // --- GRAFIK RINGKASAN PELANGGARAN (halaman tersendiri, tabel di atas dan di bawah tidak berubah) ---
            try {
                if (listData.length > 0) {
                    doc.addPage([215.9, 330.2], 'portrait');
                    let yG = 20;
                    doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12); doc.setTextColor(0, 0, 0);
                    doc.text("GRAFIK RINGKASAN PELANGGARAN PESERTA DIDIK", centerX, yG, { align: 'center' });
                    yG += 8;
                    const WG = pageWidth - (marginLR * 2);
                    const siswaUnikG = new Set(listData.map(p => String(p.nama || '').toLowerCase() + '|' + p.kelas)).size;
                    yG += bkgKartu(doc, marginLR, yG, WG, [['Total Kasus', listData.length], ['Siswa Terlibat', siswaUnikG], ['Laki-laki', totalL], ['Perempuan', totalP]]);
                    yG += bkgKelompok(doc, marginLR, yG, WG, 40, 'Jumlah Kasus per Kelas (Laki-laki dan Perempuan)',
                        sortedKelas.map(([k, v]) => ({ label: tampilkanNamaKelas(k), a: v.L, b: v.P })), 'Laki-laki', 'Perempuan');
                    yG += 4;
                    yG += bkgBatangH(doc, marginLR, yG, WG, 'Jenis Pelanggaran Terbanyak', Object.entries(countJenis).sort((a, b) => b[1] - a[1]).slice(0, 8));
                    yG += 6;
                    bkgDonat(doc, marginLR, yG, WG * 0.45, 'Proporsi Laki-laki dan Perempuan', totalL, totalP, 'Laki-laki', 'Perempuan');
                    bkgBatangV(doc, marginLR + WG * 0.5, yG, WG * 0.5, 30, 'Tren Kasus per Bulan', bkgBulan(listData.map(p => p.tanggal)));
                }
            } catch (eGrafikPel) { console.warn('Grafik ringkasan pelanggaran gagal digambar:', eGrafikPel); }

            // --- 6. BAGIAN D: RINCIAN PER PENJELASAN PELANGGARAN (HALAMAN LANDSCAPE) ---
            // Pindah ke halaman baru orientasi LANDSCAPE karena kolomnya lebar (perlu muat teks penjelasan)
            doc.addPage([330.2, 215.9], 'landscape');
            const pwL = doc.internal.pageSize.getWidth();
            const cxL = pwL / 2;
            const marginLRL = 15;
            const contentWidthL = pwL - (marginLRL * 2);

            let currentYL = 10;
            currentYL += 10;
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
            doc.text("D. RINCIAN PELANGGARAN PER PENJELASAN PELANGGARAN", marginLRL, currentYL);
            currentYL += 3;

            const bodyD = listData.map((p, i) => [
                i + 1,
                p.tanggal ? new Date(p.tanggal).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-',
                p.nama,
                p.jk,
                p.kelas,
                p.jenis,
                p.bentuk,
                p.penjelasan,
                p.tindakLanjut,
                p.status
            ]);

            // Kolom fix (kecil & tidak perlu lebar)
            const colNo = 9, colTgl = 20, colJK = 10, colKelas = 16, colStatus = 26;
            // Nama Siswa dikunci wajar (bukan ikut melebar)
            const colNama = 38;

            // Sisa ruang dibagi proporsional ke Jenis, Bentuk, Penjelasan, Tindak Lanjut
            const sisaRuang = contentWidthL - (colNo + colTgl + colJK + colKelas + colStatus + colNama);
            const colJenis = sisaRuang * 0.16;
            const colBentuk = sisaRuang * 0.18;
            const colTindak = sisaRuang * 0.18;
            // Penjelasan ambil porsi terbesar (pakai 'auto' di columnStyles, jadi tidak dihitung manual)

            doc.autoTable({
                startY: currentYL,
                showHead: 'everyPage',
                head: [['No', 'Tanggal', 'Nama Siswa', 'L/P', 'Kelas', 'Jenis', 'Bentuk', 'Penjelasan', 'Tindak Lanjut', 'Status']],
                body: bodyD.length > 0 ? bodyD : [['-', '-', 'Belum ada data', '-', '-', '-', '-', '-', '-', '-']],
                theme: 'grid',
                styles: { font: SUPERAPP_FONT, fontSize: 8.5, cellPadding: 1.8, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold', halign: 'center' },
                columnStyles: {
                    0: { cellWidth: colNo, halign: 'center' },
                    1: { cellWidth: colTgl, halign: 'center' },
                    2: { cellWidth: colNama },
                    3: { cellWidth: colJK, halign: 'center' },
                    4: { cellWidth: colKelas, halign: 'center' },
                    5: { cellWidth: colJenis },
                    6: { cellWidth: colBentuk },
                    7: { cellWidth: 'auto' },           // Penjelasan — otomatis ambil sisa ruang terbesar
                    8: { cellWidth: colTindak },
                    9: { cellWidth: colStatus, halign: 'center' }
                },
                margin: { left: marginLRL, right: marginLRL }
            });

            // --- 7. BAGIAN E: RINCIAN NAMA SISWA & TOTAL SEMUA KELAS (KEMBALI KE PORTRAIT) ---
            doc.addPage([215.9, 330.2], 'portrait');
            let currentYE = 10;
            currentYE += 10;
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
            doc.text("E. RINCIAN NAMA SISWA MENDAPAT PELANGGARAN (SEMUA KELAS)", marginLR, currentYE);
            currentYE += 3;

            const pelMap = {};
            listData.forEach(p => {
                const key = p.nama.toLowerCase() + "|" + p.kelas;
                if (!pelMap[key]) pelMap[key] = { nama: p.nama, jk: p.jk, kelas: p.kelas, total: 0 };
                pelMap[key].total++;
            });
            const bodyE = Object.values(pelMap)
                .sort((a, b) => b.total - a.total || a.nama.localeCompare(b.nama))
                .map((p, i) => [i + 1, p.nama, p.jk, p.kelas, `${p.total} Kasus`]);

            doc.autoTable({
                startY: currentYE,
                showHead: 'everyPage',
                head: [['No', 'Nama Siswa', 'L/P', 'Kelas', 'Total Pelanggaran']],
                body: bodyE.length > 0 ? bodyE : [['-', 'Belum ada data', '-', '-', '-']],
                theme: 'grid',
                styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold', halign: 'center' },
                columnStyles: {
                    0: { cellWidth: 12, halign: 'center' },
                    1: { cellWidth: 'auto' },
                    2: { cellWidth: 15, halign: 'center' },
                    3: { cellWidth: 25, halign: 'center' },
                    4: { cellWidth: 40, halign: 'center', fontStyle: 'bold' }
                },
                margin: { left: marginLR, right: marginLR }
            });

            // Baris Grand Total
            const totalKasusAll = listData.length;
            const totalSiswaUnik = Object.keys(pelMap).length;
            let totalY = doc.lastAutoTable.finalY + 6;
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(10);
            doc.text(`Total Siswa Terlibat: ${totalSiswaUnik} Siswa  |  Total Kasus Pelanggaran: ${totalKasusAll} Kasus`, marginLR, totalY);

            // --- 8. TANDA TANGAN ---
            let finalY = totalY + 20;
            if (finalY > doc.internal.pageSize.getHeight() - 40) { doc.addPage([215.9, 330.2], 'portrait'); finalY = 30; }

            doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(11);
            const dateStr = tglCetak();
            const pw2 = doc.internal.pageSize.getWidth();
            const cx2 = pw2 / 2;

            doc.text(`${SUPERAPP_KOTA()}, ${dateStr}`, cx2, finalY, { align: 'center' });
            doc.text("Guru Bimbingan dan Konseling", cx2, finalY + 5, { align: 'center' });

            finalY += 25;
            doc.setFont(SUPERAPP_FONT, "bold");
            doc.text(currentUser.nama, cx2, finalY, { align: 'center' });

            doc.setFont(SUPERAPP_FONT, "normal");
            doc.text(`${SUPERAPP_NOID(currentUser.status_id, currentUser.nip || '-')}`, cx2, finalY + 5, { align: 'center' });

            // --- OUTPUT DOKUMEN ---
            const namaFile = `Laporan_Pelanggaran_${filters.tahunAjar.replace('/', '-')}_${filters.semester}.pdf`;
            const blob = doc.output('blob');
            window.open(URL.createObjectURL(blob), '_blank');

            Swal.fire({
                icon: 'success',
                title: '<span class="text-orange-700 dark:text-orange-400 font-black">Laporan Berhasil Dibuat!</span>',
                html: `<p class="text-sm text-slate-500 dark:text-slate-400">Dokumen <strong>${namaFile}</strong> telah dibuka di tab baru.</p>`,
                confirmButtonText: 'Selesai',
                buttonsStyling: false,
                customClass: {
                    popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl shadow-2xl',
                    confirmButton: 'px-6 py-3 bg-gradient-to-r from-orange-600 to-slate-800 text-white font-bold rounded-xl shadow-lg hover:-translate-y-1 transition-all mx-2 btn-press'
                }
            });
        }
		
		// =========================================================================
        // LAPORAN PRESTASI PESERTA DIDIK — POPUP FILTER
        // =========================================================================
        function bukaPopupLaporanPrestasi() {
            if (!cachedAllServices) {
                Swal.fire("Data Belum Siap", "Sistem sedang mensinkronkan data, tunggu sebentar lalu klik lagi.", "info");
                return;
            }

            let daftarKelas = [];
            if (metaData && metaData.siswa) {
                const setKelas = new Set();
                metaData.siswa.forEach(s => {
                    let c = s.kelas ? String(s.kelas).replace(/\s+/g, '').toUpperCase() : '';
                    if (c && c !== '-' && c !== 'NULL') setKelas.add(c);
                });
                daftarKelas = Array.from(setKelas).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
            }

            Swal.fire({
                title: '<span class="text-emerald-600 dark:text-emerald-400 font-black tracking-wide">LAPORAN PRESTASI PESERTA DIDIK</span>',
                html: `
                    <div class="text-left mt-4 space-y-4">
                        <div class="bg-emerald-50 dark:bg-emerald-900/30 p-3 rounded-xl mb-2 border border-emerald-100 dark:border-emerald-800 flex gap-3 items-start">
                            <i class="fa-solid fa-circle-info text-emerald-500 mt-0.5"></i>
                            <p class="text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">Pilih parameter laporan. Kosongkan tanggal untuk membaca semua periode pada semester tersebut. Kosongkan kelas untuk menampilkan semua kelas.</p>
                        </div>
                        <div>
                            <label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Tahun Ajaran</label>
                            <select id="pres-tahun-ajar" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-emerald-500 shadow-sm outline-none cursor-pointer">
                                <option value="Semua">-- Semua Tahun Ajaran --</option>
                                ${(metaData.tahunAjar || []).map(t => `<option value="${t}" ${t === (metaData.sekolah?.tahun_ajar || '') ? 'selected' : ''}>${t}</option>`).join('')}
                            </select>
                        </div>
                        <div>
                            <label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Filter Semester</label>
                            <select id="pres-semester" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-emerald-500 shadow-sm outline-none cursor-pointer">
                                <option value="Semua">-- Semua Semester --</option>
                                <option value="Ganjil">Semester Ganjil</option>
                                <option value="Genap">Semester Genap</option>
                            </select>
                        </div>
                        <div class="flex gap-2">
                            <div class="flex-1">
                                <label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Dari Tgl (Opsional)</label>
                                <input type="date" id="pres-start" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-emerald-500 shadow-sm outline-none">
                            </div>
                            <div class="flex-1">
                                <label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Sampai (Opsional)</label>
                                <input type="date" id="pres-end" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-emerald-500 shadow-sm outline-none">
                            </div>
                        </div>
                        <div>
                            <label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Filter Kelas (Opsional, boleh pilih beberapa)</label>
                            <select id="pres-kelas" multiple size="5" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-emerald-500 shadow-sm outline-none">
                                ${daftarKelas.map(k => `<option value="${k}">Kelas ${tampilkanNamaKelas(k)}</option>`).join('')}
                            </select>
                            <p class="text-[10px] text-slate-400 mt-1 ml-1">Tahan Ctrl (Windows) / Cmd (Mac) untuk pilih beberapa kelas. Kosongkan untuk semua kelas.</p>
                        </div>
                    </div>
                `,
                icon: 'none',
                showCancelButton: true,
                confirmButtonText: '<i class="fa-solid fa-print mr-2"></i> Cetak Laporan',
                cancelButtonText: 'Batal',
                buttonsStyling: false,
                customClass: {
                    popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl shadow-2xl',
                    confirmButton: 'px-6 py-3 bg-gradient-to-r from-emerald-600 to-slate-800 text-white font-bold rounded-xl shadow-lg hover:-translate-y-1 transition-all mx-2 btn-press',
                    cancelButton: 'px-6 py-3 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-300 dark:hover:bg-slate-700 transition-all mx-2 btn-press'
                },
                preConfirm: () => {
                    const kelasSelect = document.getElementById('pres-kelas');
                    const kelasTerpilih = Array.from(kelasSelect.selectedOptions).map(o => o.value);
                    return {
                        tahunAjar: document.getElementById('pres-tahun-ajar').value,
                        semester: document.getElementById('pres-semester').value,
                        start: document.getElementById('pres-start').value,
                        end: document.getElementById('pres-end').value,
                        kelas: kelasTerpilih
                    };
                }
            }).then((res) => {
                if (res.isConfirmed) processLaporanPrestasi(res.value);
            });
        }

        // =========================================================================
        // LAPORAN PRESTASI PESERTA DIDIK — OLAH DATA
        // =========================================================================
        async function processLaporanPrestasi(filters) {
            Swal.fire({ title: 'Menyusun Laporan...', html: 'Menyaring data prestasi sesuai filter...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

            try {
                const dataPrestasi = (cachedAllServices && cachedAllServices['20_Catatan_Prestasi']) || [];
                const startDate = filters.start ? new Date(filters.start).setHours(0, 0, 0, 0) : null;
                const endDate = filters.end ? new Date(filters.end).setHours(23, 59, 59, 999) : null;
                const filterKelasSet = filters.kelas && filters.kelas.length > 0 ? new Set(filters.kelas) : null;

                const getJK = (nama) => {
                    let jk = '-';
                    if (metaData && metaData.siswa && nama) {
                        const ds = metaData.siswa.find(x => x.nama.toLowerCase() === String(nama).toLowerCase());
                        if (ds) jk = (ds.kelamin || ds.Jenis_Kelamin || '-').toUpperCase().startsWith('P') ? 'P' : 'L';
                    }
                    return jk;
                };

                let listFiltered = [];

                dataPrestasi.forEach(item => {
                    if (filters.tahunAjar !== 'Semua' && item['Tahun_Ajar'] !== filters.tahunAjar) return;
                    if (filters.semester !== 'Semua' && item['Semester'] !== filters.semester) return;

                    const dateVal = item['Tanggal_Layanan'] || item['Tanggal'];
                    if (dateVal) {
                        const itemDate = new Date(dateVal).getTime();
                        if (startDate && itemDate < startDate) return;
                        if (endDate && itemDate > endDate) return;
                    }

                    let kelasRaw = item['Kelas'] ? String(item['Kelas']).replace(/\s+/g, '').toUpperCase() : '-';
                    if (filterKelasSet && !filterKelasSet.has(kelasRaw)) return;

                    const nama = item['Nama_Siswa'] || '-';
                    listFiltered.push({
                        nama: nama,
                        jk: getJK(nama),
                        kelas: item['Kelas'] || '-',
                        namaPrestasi: item['Nama_Prestasi'] || '-',
                        tingkat: item['Tingkat'] || 'Lainnya',
                        penyelenggara: item['Penyelenggara'] || '-',
                        linkSertifikat: item['Link_Sertifikat'] || '-',
                        tanggal: dateVal || null
                    });
                });

                listFiltered.sort((a, b) => {
                    if (!a.tanggal) return 1;
                    if (!b.tanggal) return -1;
                    return new Date(a.tanggal) - new Date(b.tanggal);
                });

                await cetakLaporanPrestasiPDF(listFiltered, filters);
                Swal.close();

            } catch (e) {
                Swal.close();
                Swal.fire("Gagal Membuat Laporan", e.message || "Terjadi kesalahan saat menyusun dokumen.", "error");
                console.error(e);
            }
        }

        // =========================================================================
        // LAPORAN PRESTASI PESERTA DIDIK — GENERATE PDF
        // =========================================================================
        async function cetakLaporanPrestasiPDF(listData, filters) {
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [215.9, 330.2] });
            const s = metaData.sekolah || {};
            const pageWidth = doc.internal.pageSize.getWidth();
            const centerX = pageWidth / 2;
            const marginLR = 15;
            const contentWidth = pageWidth - (marginLR * 2);

            const cetakKop = async () => {
                doc.setFont(SUPERAPP_FONT, "normal");
                const pw = doc.internal.pageSize.getWidth();
                const cx = pw / 2;
                const urlKiri = s.logo_kiri || s.logo_url || "";
                const urlKanan = s.logo_kanan || "";
                if (urlKiri) { const imgD = await getBase64FromUrl(urlKiri); if (imgD) doc.addImage(imgD, 'PNG', 10, 10, 25, 25); }
                if (urlKanan) { const imgD2 = await getBase64FromUrl(urlKanan); if (imgD2) doc.addImage(imgD2, 'PNG', pw - 35, 10, 25, 25); }

                let y = 15;
                doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(12);
                y = window.SUPERAPP_KOP(doc, s, cx);
                doc.setLineWidth(0.8); doc.line(10, y, pw - 10, y);
                doc.setLineWidth(0.3); doc.line(10, y + 1.2, pw - 10, y + 1.2);

                return y;
            };

            // --- 1. KOP SURAT ---
            let currentY = await cetakKop();

            // --- 2. JUDUL LAPORAN ---
            currentY += 10;
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
            doc.text("LAPORAN PRESTASI PESERTA DIDIK", centerX, currentY, { align: 'center' });

            currentY += 5;
            const textSemester = filters.semester === 'Semua' ? 'Ganjil dan Genap' : filters.semester;
            const tahunAjarLabel = filters.tahunAjar === 'Semua' ? 'Semua Tahun Ajaran' : `Tahun Ajaran ${filters.tahunAjar}`;
            let periodeStr = `${tahunAjarLabel} | Semester: ${textSemester}`;
            if (filters.start && filters.end) {
                const d1 = new Date(filters.start).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
                const d2 = new Date(filters.end).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
                periodeStr += ` | Periode: ${d1} s.d. ${d2}`;
            }
            doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(10);
            doc.text(periodeStr, centerX, currentY, { align: 'center' });

            if (filters.kelas && filters.kelas.length > 0) {
                currentY += 5;
                doc.text(`Kelas: ${filters.kelas.join(', ')}`, centerX, currentY, { align: 'center' });
            }

            // --- 3. BAGIAN A: RINCIAN PRESTASI PER KELAS (TAMPILKAN SEMUA KELAS TERPILIH) ---
            currentY += 10;
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
            doc.text("A. RINCIAN PRESTASI PER KELAS", marginLR, currentY);

            let rekapKelas = {};
            let daftarKelasTampil = [];
            if (filters.kelas && filters.kelas.length > 0) {
                daftarKelasTampil = filters.kelas;
            } else if (metaData && metaData.siswa) {
                const setKelas = new Set();
                metaData.siswa.forEach(s2 => {
                    let c = s2.kelas ? String(s2.kelas).replace(/\s+/g, '').toUpperCase() : '';
                    if (c && c !== '-' && c !== 'NULL') setKelas.add(c);
                });
                daftarKelasTampil = Array.from(setKelas);
            }
            daftarKelasTampil.forEach(kls => { rekapKelas[kls] = { L: 0, P: 0 }; });

            listData.forEach(p => {
                let kls = p.kelas ? String(p.kelas).replace(/\s+/g, '').toUpperCase() : '-';
                if (!rekapKelas[kls]) rekapKelas[kls] = { L: 0, P: 0 };
                if (p.jk === 'P') rekapKelas[kls].P++; else rekapKelas[kls].L++;
            });
            const sortedKelas = Object.entries(rekapKelas).sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));

            let totalL = 0, totalP = 0;
            const bodyA = sortedKelas.map((item, i) => {
                const total = item[1].L + item[1].P;
                totalL += item[1].L; totalP += item[1].P;
                return [i + 1, `Kelas ${tampilkanNamaKelas(item[0])}`, item[1].L, item[1].P, total];
            });
            bodyA.push([
                { content: 'TOTAL', colSpan: 2, styles: { halign: 'center', fontStyle: 'bold', fillColor: [240, 240, 240] } },
                { content: totalL, styles: { halign: 'center', fontStyle: 'bold', fillColor: [240, 240, 240] } },
                { content: totalP, styles: { halign: 'center', fontStyle: 'bold', fillColor: [240, 240, 240] } },
                { content: totalL + totalP, styles: { halign: 'center', fontStyle: 'bold', fillColor: [240, 240, 240] } }
            ]);

            doc.autoTable({
                startY: currentY + 3,
                showHead: 'firstPage',
                head: [['No', 'Kelas', 'Laki-laki', 'Perempuan', 'Total']],
                body: bodyA.length > 1 ? bodyA : [['-', 'Belum ada data', '-', '-', '-']],
                theme: 'grid',
                styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold', halign: 'center' },
                columnStyles: {
                    0: { cellWidth: 12, halign: 'center' },
                    1: { cellWidth: 'auto', fontStyle: 'bold' },
                    2: { cellWidth: 30, halign: 'center' },
                    3: { cellWidth: 30, halign: 'center' },
                    4: { cellWidth: 30, halign: 'center', fontStyle: 'bold' }
                },
                margin: { left: marginLR, right: marginLR }
            });

            // --- 4. BAGIAN B: RINCIAN PER TINGKAT PRESTASI ---
            currentY = doc.lastAutoTable.finalY + 10;
            if (currentY > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); currentY = 20; } // kop surat hanya di halaman pertama

            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
            doc.text("B. RINCIAN PRESTASI PER TINGKAT", marginLR, currentY);

            let countTingkat = {};
            listData.forEach(p => { countTingkat[p.tingkat] = (countTingkat[p.tingkat] || 0) + 1; });
            const urutanTingkat = ['Internasional', 'Nasional', 'Provinsi', 'Kabupaten/Kota', 'Sekolah'];
            const bodyB = Object.entries(countTingkat)
                .sort((a, b) => {
                    const ia = urutanTingkat.indexOf(a[0]); const ib = urutanTingkat.indexOf(b[0]);
                    if (ia === -1 && ib === -1) return b[1] - a[1];
                    if (ia === -1) return 1; if (ib === -1) return -1;
                    return ia - ib;
                })
                .map((x, i) => [i + 1, x[0], `${x[1]} Prestasi`]);

            doc.autoTable({
                startY: currentY + 3,
                showHead: 'firstPage',
                head: [['No', 'Tingkat Prestasi', 'Total']],
                body: bodyB.length > 0 ? bodyB : [['-', 'Belum ada data', '-']],
                theme: 'grid',
                styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold', halign: 'center' },
                columnStyles: {
                    0: { cellWidth: 12, halign: 'center' },
                    1: { cellWidth: 'auto' },
                    2: { cellWidth: 30, halign: 'center', fontStyle: 'bold' }
                },
                margin: { left: marginLR, right: marginLR }
            });

            // --- 5. BAGIAN C: RINCIAN PER PENYELENGGARA ---
            currentY = doc.lastAutoTable.finalY + 10;
            if (currentY > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); currentY = 20; } // kop surat hanya di halaman pertama

            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
            doc.text("C. RINCIAN PRESTASI PER PENYELENGGARA", marginLR, currentY);

            let countPenyelenggara = {};
            listData.forEach(p => { countPenyelenggara[p.penyelenggara] = (countPenyelenggara[p.penyelenggara] || 0) + 1; });
            const bodyC = Object.entries(countPenyelenggara).sort((a, b) => b[1] - a[1]).map((x, i) => [i + 1, x[0], `${x[1]} Prestasi`]);

            doc.autoTable({
                startY: currentY + 3,
                showHead: 'firstPage',
                head: [['No', 'Penyelenggara', 'Total']],
                body: bodyC.length > 0 ? bodyC : [['-', 'Belum ada data', '-']],
                theme: 'grid',
                styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold', halign: 'center' },
                columnStyles: {
                    0: { cellWidth: 12, halign: 'center' },
                    1: { cellWidth: 'auto' },
                    2: { cellWidth: 30, halign: 'center', fontStyle: 'bold' }
                },
                margin: { left: marginLR, right: marginLR }
            });

            doc.setTextColor(0, 0, 0);

            // --- GRAFIK RINGKASAN PRESTASI (halaman tersendiri, tabel di atas dan di bawah tidak berubah) ---
            try {
                if (listData.length > 0) {
                    doc.addPage([215.9, 330.2], 'portrait');
                    let yG = 20;
                    doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12); doc.setTextColor(0, 0, 0);
                    doc.text("GRAFIK RINGKASAN PRESTASI PESERTA DIDIK", centerX, yG, { align: 'center' });
                    yG += 8;
                    const WG = pageWidth - (marginLR * 2);
                    const siswaUnikG = new Set(listData.map(p => String(p.nama || '').toLowerCase() + '|' + p.kelas)).size;
                    yG += bkgKartu(doc, marginLR, yG, WG, [['Total Prestasi', listData.length], ['Siswa Berprestasi', siswaUnikG], ['Laki-laki', totalL], ['Perempuan', totalP]]);
                    yG += bkgKelompok(doc, marginLR, yG, WG, 40, 'Jumlah Prestasi per Kelas (Laki-laki dan Perempuan)',
                        sortedKelas.map(([k, v]) => ({ label: tampilkanNamaKelas(k), a: v.L, b: v.P })), 'Laki-laki', 'Perempuan');
                    yG += 4;
                    const urutG = ['Sekolah', 'Kabupaten/Kota', 'Provinsi', 'Nasional', 'Internasional'];
                    const tingkatG = urutG.map(k => [k, countTingkat[k] || 0]).concat(Object.entries(countTingkat).filter(([k]) => !urutG.includes(k)));
                    yG += bkgBatangH(doc, marginLR, yG, WG, 'Prestasi per Tingkat', tingkatG);
                    yG += 6;
                    bkgDonat(doc, marginLR, yG, WG * 0.45, 'Proporsi Laki-laki dan Perempuan', totalL, totalP, 'Laki-laki', 'Perempuan');
                    bkgBatangV(doc, marginLR + WG * 0.5, yG, WG * 0.5, 30, 'Tren Prestasi per Bulan', bkgBulan(listData.map(p => p.tanggal)));
                }
            } catch (eGrafikPres) { console.warn('Grafik ringkasan prestasi gagal digambar:', eGrafikPres); }

            // --- 6. BAGIAN D: RINCIAN DETAIL PRESTASI (LANDSCAPE) ---
            doc.addPage([330.2, 215.9], 'landscape');
            let currentYL = 10;
            currentYL += 10;
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
            doc.text("D. RINCIAN DETAIL PRESTASI PESERTA DIDIK", marginLR, currentYL);
            currentYL += 3;

            const pwL = doc.internal.pageSize.getWidth();
            const marginLRL = 15;
            const contentWidthL = pwL - (marginLRL * 2);

            const bodyD = listData.map((p, i) => [
                i + 1,
                p.tanggal ? new Date(p.tanggal).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-',
                p.nama,
                p.jk,
                p.kelas,
                p.namaPrestasi,
                p.tingkat,
                p.penyelenggara
            ]);

            // Kolom fix kecil, Nama Siswa dilebarkan agar tidak turun baris, Nama Prestasi & Penyelenggara dapat porsi lebar
            const colNo = 10, colTgl = 22, colJK = 12, colKelas = 18, colTingkat = 32;
            const colNama = 55; // dilebarkan agar nama siswa panjang tetap 1 baris
            const sisaRuang = contentWidthL - (colNo + colTgl + colJK + colKelas + colTingkat + colNama);
            const colPrestasi = sisaRuang * 0.55; // Nama Prestasi/Lomba — porsi terbesar
            // Penyelenggara pakai 'auto' agar mengisi sisa ruang

            doc.autoTable({
                startY: currentYL,
                showHead: 'everyPage',
                head: [['No', 'Tanggal', 'Nama Siswa', 'L/P', 'Kelas', 'Nama Prestasi/Lomba', 'Tingkat', 'Penyelenggara']],
                body: bodyD.length > 0 ? bodyD : [['-', '-', 'Belum ada data', '-', '-', '-', '-', '-']],
                theme: 'grid',
                styles: { font: SUPERAPP_FONT, fontSize: 8.5, cellPadding: 1.8, lineColor: 0, lineWidth: 0.1, textColor: 0, halign: 'center' },
                headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold', halign: 'center' },
                columnStyles: {
                    0: { cellWidth: colNo, halign: 'center' },
                    1: { cellWidth: colTgl, halign: 'center' },
                    2: { cellWidth: colNama, halign: 'left' },   // Nama Siswa tetap rata kiri
                    3: { cellWidth: colJK, halign: 'center' },
                    4: { cellWidth: colKelas, halign: 'center' },
                    5: { cellWidth: colPrestasi, halign: 'center' },
                    6: { cellWidth: colTingkat, halign: 'center' },
                    7: { cellWidth: 'auto', halign: 'center' }
                },
                margin: { left: marginLRL, right: marginLRL }
            });

            // --- 7. BAGIAN E: RINCIAN NAMA SISWA MERAIH PRESTASI (SEMUA KELAS) DAN TOTAL ---
            doc.addPage([215.9, 330.2], 'portrait');
            let currentYE = 10;
            currentYE += 10;
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
            doc.text("E. RINCIAN NAMA SISWA MERAIH PRESTASI (SEMUA KELAS)", marginLR, currentYE);
            currentYE += 3;

            const presMap = {};
            listData.forEach(p => {
                const key = p.nama.toLowerCase() + "|" + p.kelas;
                if (!presMap[key]) presMap[key] = { nama: p.nama, jk: p.jk, kelas: p.kelas, total: 0 };
                presMap[key].total++;
            });
            const bodyE = Object.values(presMap)
                .sort((a, b) => b.total - a.total || a.nama.localeCompare(b.nama))
                .map((p, i) => [i + 1, p.nama, p.jk, p.kelas, `${p.total} Prestasi`]);

            doc.autoTable({
                startY: currentYE,
                showHead: 'everyPage',
                head: [['No', 'Nama Siswa', 'L/P', 'Kelas', 'Total Prestasi']],
                body: bodyE.length > 0 ? bodyE : [['-', 'Belum ada data', '-', '-', '-']],
                theme: 'grid',
                styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold', halign: 'center' },
                columnStyles: {
                    0: { cellWidth: 12, halign: 'center' },
                    1: { cellWidth: 'auto' },
                    2: { cellWidth: 15, halign: 'center' },
                    3: { cellWidth: 25, halign: 'center' },
                    4: { cellWidth: 40, halign: 'center', fontStyle: 'bold' }
                },
                margin: { left: marginLR, right: marginLR }
            });

            const totalPrestasiAll = listData.length;
            const totalSiswaUnik = Object.keys(presMap).length;
            let totalY = doc.lastAutoTable.finalY + 6;
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(10);
            doc.text(`Total Siswa Berprestasi: ${totalSiswaUnik} Siswa  |  Total Capaian Prestasi: ${totalPrestasiAll} Prestasi`, marginLR, totalY);

            // --- 8. TANDA TANGAN ---
            let finalY = totalY + 20;
            if (finalY > doc.internal.pageSize.getHeight() - 40) { doc.addPage([215.9, 330.2], 'portrait'); finalY = 30; }

            doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(11);
            const dateStr = tglCetak();
            const pw2 = doc.internal.pageSize.getWidth();
            const cx2 = pw2 / 2;

            doc.text(`${SUPERAPP_KOTA()}, ${dateStr}`, cx2, finalY, { align: 'center' });
            doc.text("Guru Bimbingan dan Konseling", cx2, finalY + 5, { align: 'center' });

            finalY += 25;
            doc.setFont(SUPERAPP_FONT, "bold");
            doc.text(currentUser.nama, cx2, finalY, { align: 'center' });

            doc.setFont(SUPERAPP_FONT, "normal");
            doc.text(`${SUPERAPP_NOID(currentUser.status_id, currentUser.nip || '-')}`, cx2, finalY + 5, { align: 'center' });

            // --- OUTPUT DOKUMEN ---
            const namaFile = `Laporan_Prestasi_${filters.tahunAjar.replace('/', '-')}_${filters.semester}.pdf`;
            const blob = doc.output('blob');
            window.open(URL.createObjectURL(blob), '_blank');

            Swal.fire({
                icon: 'success',
                title: '<span class="text-emerald-700 dark:text-emerald-400 font-black">Laporan Berhasil Dibuat!</span>',
                html: `<p class="text-sm text-slate-500 dark:text-slate-400">Dokumen <strong>${namaFile}</strong> telah dibuka di tab baru.</p>`,
                confirmButtonText: 'Selesai',
                buttonsStyling: false,
                customClass: {
                    popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl shadow-2xl',
                    confirmButton: 'px-6 py-3 bg-gradient-to-r from-emerald-600 to-slate-800 text-white font-bold rounded-xl shadow-lg hover:-translate-y-1 transition-all mx-2 btn-press'
                }
            });
        }
		
		function kalenderGeserBulan(arah) {
            kalenderTanggalAktif.setMonth(kalenderTanggalAktif.getMonth() + arah);
            renderKalenderAktivitas();
        }

        function kalenderKeHariIni() {
            kalenderTanggalAktif = new Date();
            renderKalenderAktivitas();
        }

        function renderKalenderAktivitas() {
            const grid = document.getElementById('kalender-grid');
            const label = document.getElementById('kalender-label-bulan');
            if (!grid || !label) return;

            const tahun = kalenderTanggalAktif.getFullYear();
            const bulan = kalenderTanggalAktif.getMonth(); // 0-11

            const namaBulan = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
            label.innerText = `${namaBulan[bulan]} ${tahun}`;

            if (!cachedAllServices || !currentUser) {
                grid.innerHTML = `<div class="col-span-7 text-center text-xs text-slate-400 py-10">Data sedang dimuat...</div>`;
                return;
            }

            // --- 1. KUMPULKAN AKTIVITAS MILIK SAYA, DI-GROUP PER TANGGAL (YYYY-MM-DD) ---
            const aktivitasPerTanggal = {};

            for (const [sheet, data] of Object.entries(cachedAllServices)) {
                const cfg = kalenderSheetConfig[sheet];
                if (!cfg) continue; // skip sheet yang tidak terdaftar (misal master data lain)

                data.forEach(item => {
                    if (item['Created_By'] !== currentUser.username) return; // hanya milik guru BK yang login

                    const dateVal = item['Tanggal_Layanan'] || item['Tanggal'] || item['Tanggal_Kegiatan'];
                    if (!dateVal) return;

                    const d = new Date(dateVal);
                    if (isNaN(d.getTime())) return;

                    const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

                    let judul = item['Uraian_Topik'] || item['Topik_Layanan'] || item['Identifikasi_Masalah'] || item['Deskripsi_Kasus'] ||
                                item['Pokok_Masalah'] || item['Nama_Kegiatan'] || item['Deskripsi_Peristiwa'] ||
                                item['Tujuan_Kunjungan'] || item['Jenis_Pelanggaran'] || item['Nama_Prestasi'] ||
                                item['Topik_Bahasan'] || cfg.label;

                    const namaSiswa = item['Nama_Siswa'] || item['Nama_Konsulti'] || item['Anggota_Kelompok_Siswa'] || '-';

                    if (!aktivitasPerTanggal[key]) aktivitasPerTanggal[key] = [];
                    aktivitasPerTanggal[key].push({
                        sheet: sheet,
                        label: cfg.label,
                        icon: cfg.icon,
                        color: cfg.color,
                        judul: judul,
                        siswa: namaSiswa
                    });
                });
            }

            // --- 2. HITUNG GRID KALENDER (TANGGAL KOSONG DI AWAL + TANGGAL 1..AKHIR BULAN) ---
            const tanggal1 = new Date(tahun, bulan, 1);
            const jumlahHariBulan = new Date(tahun, bulan + 1, 0).getDate();
            const startOffset = tanggal1.getDay(); // 0 = Minggu

            const hariIni = new Date();
            const isHariIni = (tgl) => hariIni.getFullYear() === tahun && hariIni.getMonth() === bulan && hariIni.getDate() === tgl;

            let html = '';

            // Sel kosong sebelum tanggal 1
            for (let i = 0; i < startOffset; i++) {
                html += `<div class="aspect-square md:aspect-auto md:h-24 rounded-xl bg-transparent"></div>`;
            }

            // Sel tanggal 1 .. akhir bulan
            for (let tgl = 1; tgl <= jumlahHariBulan; tgl++) {
                const key = `${tahun}-${String(bulan+1).padStart(2,'0')}-${String(tgl).padStart(2,'0')}`;
                const aktivitas = aktivitasPerTanggal[key] || [];
                const totalAktivitas = aktivitas.length;

                const ringTodayClass = isHariIni(tgl) ? 'ring-2 ring-blue-500' : '';
                const bgClass = totalAktivitas > 0 
                    ? 'bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800/60 hover:-translate-y-0.5 hover:shadow-md hover:bg-blue-100 dark:hover:bg-blue-900/50 cursor-pointer' 
                    : 'bg-slate-50/50 dark:bg-slate-800/30 border border-slate-200 dark:border-slate-700';

                // Maksimal 3 titik warna ditampilkan, sisanya diringkas "+N"
                const dotsToShow = aktivitas.slice(0, 3);
                const sisaDots = totalAktivitas - dotsToShow.length;

                let dotsHtml = dotsToShow.map(a => `<span class="w-2 h-2 rounded-full inline-block ring-2 ring-white dark:ring-slate-900 shadow-sm" style="background-color:${a.color}"></span>`).join('');
                if (sisaDots > 0) dotsHtml += `<span class="text-[9px] font-bold text-slate-400 ml-0.5">+${sisaDots}</span>`;

                html += `
                    <div onclick="${totalAktivitas > 0 ? `kalenderLihatDetailHari('${key}')` : ''}" class="aspect-square md:aspect-auto md:h-24 rounded-xl p-1.5 md:p-2 flex flex-col justify-between transition-all duration-200 ${ringTodayClass} ${bgClass}">
                        <span class="text-[11px] md:text-xs font-bold ${isHariIni(tgl) ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-300'}">${tgl}</span>
                        ${totalAktivitas > 0 ? `<div class="flex flex-wrap items-center gap-1">${dotsHtml}</div>` : ''}
                    </div>
                `;
            }

            grid.innerHTML = html;

            // Simpan data bulan ini untuk dipakai modal detail
            window._kalenderDataBulanIni = aktivitasPerTanggal;
        }

        function kalenderLihatDetailHari(key) {
            const data = (window._kalenderDataBulanIni && window._kalenderDataBulanIni[key]) || [];
            if (data.length === 0) return;

            const tglFmt = new Date(key).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

            const listHtml = data.map(a => `
                <div class="flex items-start gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border-l-4" style="border-color:${a.color}">
                    <div class="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" style="background-color:${a.color}22">
                        <i class="fa-solid ${a.icon}" style="color:${a.color}"></i>
                    </div>
                    <div class="text-left">
                        <p class="text-xs font-black uppercase tracking-wide" style="color:${a.color}">${a.label}</p>
                        <p class="text-sm font-bold text-slate-700 dark:text-white mt-0.5">${a.judul}</p>
                        ${a.siswa && a.siswa !== '-' ? `<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5"><i class="fa-solid fa-user-graduate mr-1"></i>${a.siswa}</p>` : ''}
                    </div>
                </div>
            `).join('');

            Swal.fire({
                title: `<span class="text-blue-600 dark:text-blue-400 font-black tracking-wide text-sm md:text-base">${tglFmt}</span>`,
                html: `<div class="text-left mt-4 space-y-2 max-h-[60vh] overflow-y-auto custom-scroll pr-1">${listHtml}</div>`,
                icon: 'none',
                confirmButtonText: 'Tutup',
                buttonsStyling: false,
                customClass: {
                    popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl shadow-2xl',
                    confirmButton: 'px-6 py-3 bg-gradient-to-r from-blue-600 to-indigo-700 text-white font-bold rounded-xl shadow-lg hover:-translate-y-1 transition-all mx-2 btn-press'
                }
            });
        }

		// GRAFIK STATISTIK KINERJA (gaya sama dengan Laporan Tahunan)
		function grafikStatistikKinerja(doc, data, filters, mulaiY) {
			const NAVY = [15, 30, 50], ABU = [232, 235, 240], REDUP = [100, 100, 100], MERAH = [180, 20, 20];
			const WARNA = [[15, 30, 50], [62, 96, 140], [128, 160, 196], [190, 208, 228], [210, 210, 210]];
			const X = 15, W = doc.internal.pageSize.getWidth() - 30, BAWAH = doc.internal.pageSize.getHeight() - 18;
			let y = mulaiY, nomor = 0;
			const teks = (t, x, yy, o = {}) => {
				doc.setFont(SUPERAPP_FONT, o.tebal ? 'bold' : 'normal'); doc.setFontSize(o.ukuran || 9);
				doc.setTextColor(...(o.warna || NAVY)); doc.text(String(t), x, yy, { align: o.rata || 'left' });
			};
			const kotak = (x, yy, w, h, c) => { if (w > 0 && h > 0) { doc.setFillColor(...c); doc.rect(x, yy, w, h, 'F'); } };
			const ruang = t => { if (y + t > BAWAH) { doc.addPage(); y = 20; } };
			const bagian = (judul, tinggi) => {
				ruang(tinggi + 8);
				teks(`E.${++nomor} ${judul}`, X, y, { tebal: true, ukuran: 11 });
				y += 7;
			};
			const batang = (judul, baris) => {
				bagian(judul, Math.min(baris.length, 8) * 6 + 2);
				if (!baris.length) { teks('Belum ada data pada periode ini.', X, y + 2, { warna: REDUP }); y += 11; return; }
				const maks = Math.max(1, ...baris.map(b => b[1]));
				baris.forEach(([nama, v]) => {
					doc.setFont(SUPERAPP_FONT, 'normal'); doc.setFontSize(9); // ukur dengan font yang sama saat dicetak
					const label = doc.splitTextToSize(String(nama), 60);
					const tinggi = Math.max(6, label.length * 3.8 + 2.2), geser = (tinggi - 6) / 2;
					ruang(tinggi);
					label.forEach((l, n) => teks(l, X + 60, y + 3.6 + n * 3.8, { rata: 'right' }));
					kotak(X + 63, y + geser, W - 77, 4.6, [244, 245, 247]);
					kotak(X + 63, y + geser, (W - 77) * v / maks, 4.6, NAVY);
					teks(v, X + W, y + geser + 3.6, { tebal: true, rata: 'right' });
					y += tinggi;
				});
				y += 6;
			};
			const proporsi = (judul, baris) => {
				bagian(judul, 8 + Math.ceil(baris.length / 4) * 11);
				const total = baris.reduce((a, b) => a + b[1], 0);
				let x = X;
				if (!total) kotak(X, y, W, 8, ABU);
				baris.forEach(([, v], i) => { const w = total ? W * v / total : 0; kotak(x, y, w, 8, WARNA[i % 5]); x += w; });
				y += 13;
				baris.forEach(([nama, v], i) => {
					const lx = X + (i % 4) * (W / 4), ly = y + Math.floor(i / 4) * 11;
					kotak(lx, ly - 2.8, 3, 3, WARNA[i % 5]);
					teks(doc.splitTextToSize(String(nama), W / 4 - 7)[0], lx + 4.5, ly);
					teks(`${v} (${total ? Math.round(v / total * 100) : 0}%)`, lx + 4.5, ly + 4.5, { tebal: true });
				});
				y += Math.ceil(baris.length / 4) * 11 + 4;
			};

			ruang(50);
			teks('E. GRAFIK STATISTIK PELAYANAN BK', X, y, { tebal: true, ukuran: 11 });
			y += 6;

			const layanan = Object.entries(data.layanan).filter(([k]) => k !== 'Pelanggaran' && k !== 'Prestasi').sort((a, b) => b[1] - a[1]);
			const lebar = (W - 9) / 4;
			[[layanan.reduce((a, b) => a + b[1], 0), 'Kegiatan layanan'], [data.students.length, 'Siswa terbantu'],
			 [data.pelanggaran.list.length, 'Kasus pelanggaran'], [data.prestasi.list.length, 'Catatan prestasi']].forEach(([angka, label], i) => {
				const x = X + i * (lebar + 3);
				kotak(x, y, lebar, 22, ABU); kotak(x, y, lebar, 1.2, MERAH);
				teks(angka, x + lebar / 2, y + 12, { ukuran: 18, tebal: true, rata: 'center' });
				teks(label, x + lebar / 2, y + 18, { ukuran: 8, warna: REDUP, rata: 'center' });
			});
			y += 32;

			batang('Jumlah Kegiatan per Jenis Layanan', layanan);

			// Tren bulanan, urut tahun ajaran (Juli - Juni)
			const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
			const urut = filters.semester === 'Ganjil' ? [6, 7, 8, 9, 10, 11] : filters.semester === 'Genap' ? [0, 1, 2, 3, 4, 5] : [6, 7, 8, 9, 10, 11, 0, 1, 2, 3, 4, 5];
			bagian('Tren Kegiatan per Bulan', 50);
			const maks = Math.max(1, ...urut.map(m => data.bulanan[m])), slot = W / urut.length, dasar = y + 40;
			urut.forEach((m, i) => {
				const h = 33 * data.bulanan[m] / maks, x = X + i * slot;
				kotak(x + slot * 0.2, dasar - h, slot * 0.6, h, NAVY);
				teks(data.bulanan[m], x + slot / 2, dasar - h - 1.5, { tebal: true, rata: 'center' });
				teks(BULAN[m], x + slot / 2, dasar + 5, { warna: REDUP, rata: 'center' });
			});
			kotak(X, dasar, W, 0.2, REDUP);
			y = dasar + 14;

			proporsi('Komponen Layanan', Object.entries(data.komponen).sort((a, b) => b[1] - a[1]));
			proporsi('Bidang Layanan', Object.entries(data.bidang).filter(([k, v]) => v || k !== 'Pribadi Sosial'));
			proporsi('Siswa Terbantu menurut Jenis Kelamin', [['Laki-laki', data.gender['Laki-laki'] || 0], ['Perempuan', data.gender['Perempuan'] || 0]]);

			// Hanya kelas yang ada datanya
			const kunci = k => String(k || '').replace(/\s+/g, '').toUpperCase();
			const semua = new Set([...Object.keys(data.classes), ...data.pelanggaran.list.map(p => p[2]), ...data.prestasi.list.map(p => p[2])].map(kunci));
			const romawi = k => ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'].indexOf((k.match(/^[IVX]+/) || [''])[0]);
			const kelas = [...semua].filter(k => k && k !== '-').sort((a, b) => romawi(a) - romawi(b) || a.localeCompare(b, 'id', { numeric: true }));
			const siswaKelas = {};
			Object.entries(data.classes).forEach(([k, v]) => siswaKelas[kunci(k)] = (siswaKelas[kunci(k)] || 0) + v);
			const perKelas = hitung => kelas.map(k => ['Kelas ' + tampilkanNamaKelas(k), hitung(k)]).filter(b => b[1] > 0);

			batang('Siswa Terbantu per Kelas', perKelas(k => siswaKelas[k] || 0));
			batang('Jenis Pelanggaran', Object.entries(data.pelanggaran.jenis).sort((a, b) => b[1] - a[1]));
			batang('Pelanggaran per Kelas', perKelas(k => data.pelanggaran.list.filter(p => kunci(p[2]) === k).length));
			batang('Tingkat Prestasi', Object.entries({ Sekolah: 0, 'Kabupaten/Kota': 0, Provinsi: 0, Nasional: 0, Internasional: 0, ...data.prestasi.tingkat }));
			batang('Prestasi per Kelas', perKelas(k => data.prestasi.list.filter(p => kunci(p[2]) === k).length));
			doc.setTextColor(0, 0, 0);
			return y;
		}

        async function printLaporanStatistikPDF(statData, filters) {
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [215.9, 330.2] }); // F4 Portrait
            const s = metaData.sekolah || {};
            const pageWidth = doc.internal.pageSize.getWidth();
            const centerX = pageWidth / 2;

            // --- RUMUS MATEMATIKA PRESISI UNTUK LEBAR TABEL ---
            const marginLR = 15; // Margin Kiri & Kanan
            const contentWidth = pageWidth - (marginLR * 2); // Total lebar area yang bisa dicetak

            // --- 1. KOP SURAT ---
            doc.setFont(SUPERAPP_FONT, "normal");
            const urlKiri = s.logo_kiri || s.logo_url || "";
            const urlKanan = s.logo_kanan || ""; 
            if (urlKiri) { const imgD = await getBase64FromUrl(urlKiri); if (imgD) doc.addImage(imgD, 'PNG', 10, 10, 25, 25); }
            if (urlKanan) { const imgD2 = await getBase64FromUrl(urlKanan); if (imgD2) doc.addImage(imgD2, 'PNG', pageWidth - 35, 10, 25, 25); }

            let currentY = 15;
            currentY = window.SUPERAPP_KOP(doc, s, centerX);
            doc.setLineWidth(0.8); doc.line(10, currentY, pageWidth - 10, currentY); 
            doc.setLineWidth(0.3); doc.line(10, currentY + 1.2, pageWidth - 10, currentY + 1.2);

            // --- 2. JUDUL LAPORAN ---
            currentY += 10;
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
            doc.text("LAPORAN STATISTIK PELAYANAN BIMBINGAN & KONSELING", centerX, currentY, { align: 'center' });
            
            currentY += 5;
            let textSemester = filters.semester === 'Semua' ? 'Ganjil dan Genap' : filters.semester;
            const tahunAjarLabel = filters.tahunAjar === 'Semua' ? 'Semua Tahun Ajaran' : `Tahun Ajaran ${filters.tahunAjar}`;
			let periodeStr = `${tahunAjarLabel} | Semester: ${textSemester}`;
            
            if(filters.start && filters.end) {
                const d1 = new Date(filters.start).toLocaleDateString('id-ID', {day: 'numeric', month: 'long', year: 'numeric'});
                const d2 = new Date(filters.end).toLocaleDateString('id-ID', {day: 'numeric', month: 'long', year: 'numeric'});
                periodeStr += ` | Periode: ${d1} s.d. ${d2}`;
            }
            doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(10);
            doc.text(periodeStr, centerX, currentY, { align: 'center' });

            // --- 3. BAGIAN A: TABEL TERPADU (LAYANAN, KOMPONEN, BIDANG) ---
            currentY += 10;
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
            doc.text("A. RINCIAN PELAKSANAAN LAYANAN", marginLR, currentY);

            const dataLayanan = Object.entries(statData.layanan).filter(([key]) => key !== 'Pelanggaran' && key !== 'Prestasi').sort((a,b) => b[1] - a[1]);
            const dataKomponen = Object.entries(statData.komponen).sort((a,b) => b[1] - a[1]);
            const dataBidang = Object.entries(statData.bidang).sort((a,b) => b[1] - a[1]);

            const maxRowsA = Math.max(dataLayanan.length, dataKomponen.length, dataBidang.length);
            const tableBodyA = [];

            for(let i = 0; i < maxRowsA; i++) {
                tableBodyA.push([
                    dataLayanan[i] ? dataLayanan[i][0] : '-', dataLayanan[i] ? dataLayanan[i][1] : '-',
                    dataKomponen[i] ? dataKomponen[i][0] : '-', dataKomponen[i] ? dataKomponen[i][1] : '-',
                    dataBidang[i] ? dataBidang[i][0] : '-', dataBidang[i] ? dataBidang[i][1] : '-'
                ]);
            }

            const colJmlA = 15; 
            const colTeksA = (contentWidth - (colJmlA * 3)) / 3; 

            doc.autoTable({
                startY: currentY + 3,
                showHead: 'firstPage',
                head: [[
                    { content: 'Jenis Layanan BK', styles: { halign: 'center' } }, { content: 'Jml', styles: { halign: 'center' } },
                    { content: 'Komponen Layanan', styles: { halign: 'center' } }, { content: 'Jml', styles: { halign: 'center' } },
                    { content: 'Bidang Layanan', styles: { halign: 'center' } }, { content: 'Jml', styles: { halign: 'center' } }
                ]],
                body: tableBodyA.length > 0 ? tableBodyA : [['-', '-', '-', '-', '-', '-']],
                theme: 'grid', 
                styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                headStyles: { fillColor: [230, 230, 230], textColor: 0, fontStyle: 'bold' },
                columnStyles: { 
                    0: { cellWidth: colTeksA }, 1: { cellWidth: colJmlA, halign: 'center', fontStyle: 'bold' },
                    2: { cellWidth: colTeksA }, 3: { cellWidth: colJmlA, halign: 'center', fontStyle: 'bold' },
                    4: { cellWidth: colTeksA }, 5: { cellWidth: colJmlA, halign: 'center', fontStyle: 'bold' }
                },
                margin: { left: marginLR, right: marginLR }
            });

            // --- 4. BAGIAN B: DEMOGRAFI SISWA ---
            currentY = doc.lastAutoTable.finalY + 10;
            const totalSiswaUnik = statData.students.length;
            doc.setFont(SUPERAPP_FONT, "bold");
            doc.text(`B. DEMOGRAFI SISWA TERBANTU (TOTAL: ${totalSiswaUnik} SISWA)`, marginLR, currentY);

            const classDataArray = Object.entries(statData.classes).map(([kls, count]) => [ `Kelas ${tampilkanNamaKelas(kls)}`, count ]).sort((a, b) => a[0].localeCompare(b[0]));
            
            const rightSideDataB = [
                ['Laki-laki (L)', statData.gender['Laki-laki'] || 0],
                ['Perempuan (P)', statData.gender['Perempuan'] || 0],
                ['Total Pelanggaran (Kasus)', statData.layanan['Pelanggaran'] || 0],
                ['Total Prestasi (Siswa)', statData.layanan['Prestasi'] || 0]
            ];

            const maxRowsB = Math.max(classDataArray.length, rightSideDataB.length);
            const tableBodyB = [];

            for(let i = 0; i < maxRowsB; i++) {
                tableBodyB.push([
                    classDataArray[i] ? classDataArray[i][0] : '-', classDataArray[i] ? classDataArray[i][1] : '-',
                    rightSideDataB[i] ? rightSideDataB[i][0] : '-', rightSideDataB[i] ? rightSideDataB[i][1] : '-'
                ]);
            }

            const colJmlB = 25; 
            const colTeksB = (contentWidth - (colJmlB * 2)) / 2; 

            doc.autoTable({
                startY: currentY + 3,
                showHead: 'firstPage',
                head: [[
                    { content: 'Daftar Kelas Terlayani', styles: { halign: 'center' } }, { content: 'Total', styles: { halign: 'center' } },
                    { content: 'Demografi Jenis Kelamin & Catatan Khusus', styles: { halign: 'center' } }, { content: 'Total', styles: { halign: 'center' } }
                ]],
                body: tableBodyB.length > 0 ? tableBodyB : [['-', '-', '-', '-']],
                theme: 'grid', 
                styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                headStyles: { fillColor: [230, 230, 230], textColor: 0, fontStyle: 'bold' },
                columnStyles: { 
                    0: { cellWidth: colTeksB }, 1: { cellWidth: colJmlB, halign: 'center', fontStyle: 'bold' },
                    2: { cellWidth: colTeksB }, 3: { cellWidth: colJmlB, halign: 'center', fontStyle: 'bold' }
                },
                margin: { left: marginLR, right: marginLR }
            });

            // --- 5. BAGIAN C: DAFTAR NAMA SISWA ---
            currentY = doc.lastAutoTable.finalY + 15;
            if(currentY > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); currentY = 20; }
            
            doc.setFont(SUPERAPP_FONT, "bold");
            doc.text("C. DAFTAR RINCIAN SISWA TERBANTU", marginLR, currentY);

            const sortedStudents = statData.students.sort((a, b) => {
                const classCompare = a.kelas.localeCompare(b.kelas);
                if (classCompare !== 0) return classCompare;
                return a.name.localeCompare(b.name);
            });

            const studentTableBody = sortedStudents.map((s, index) => [
                index + 1,
                s.kelas !== '-' ? s.kelas : 'Lainnya',
                s.jk !== '-' ? s.jk.charAt(0).toUpperCase() : '-',
                s.name,
                `${s.count} Kali`
            ]);

            const colNo = 10;
            const colKelas = 20;
            const colLP = 15;
            const colIntens = 35;
            const colNama = contentWidth - (colNo + colKelas + colLP + colIntens); 

            doc.autoTable({
                startY: currentY + 3,
                showHead: 'everyPage', 
                head: [['No', 'Kelas', 'L/P', 'Nama Siswa', 'Intensitas Layanan']],
                body: studentTableBody.length > 0 ? studentTableBody : [['-', '-', '-', 'Belum ada data', '-']],
                theme: 'grid', 
                styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold', halign: 'center' },
                columnStyles: { 
                    0: { cellWidth: colNo, halign: 'center' }, 
                    1: { cellWidth: colKelas, halign: 'center' }, 
                    2: { cellWidth: colLP, halign: 'center' }, 
                    3: { cellWidth: colNama }, 
                    4: { cellWidth: colIntens, halign: 'center', fontStyle: 'bold' } 
                },
                margin: { left: marginLR, right: marginLR }
            });

            // --- 6. BAGIAN D: REKAPITULASI PELANGGARAN & PRESTASI ---
            currentY = doc.lastAutoTable.finalY + 15;
            if(currentY > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); currentY = 20; }
            
            doc.setFont(SUPERAPP_FONT, "bold");
            doc.text("D. REKAPITULASI PELANGGARAN DAN PRESTASI SISWA", marginLR, currentY);
            currentY += 5;

            // --- TABEL STATISTIK JENIS, BENTUK, DAN TINGKAT ---
            const summaryBody = [];
            Object.entries(statData.pelanggaran.jenis).sort((a,b)=>b[1]-a[1]).forEach(x => summaryBody.push(['Jenis Pelanggaran', x[0], `${x[1]} Kasus`]));
            Object.entries(statData.pelanggaran.bentuk).sort((a,b)=>b[1]-a[1]).forEach(x => summaryBody.push(['Bentuk Pelanggaran', x[0], `${x[1]} Kasus`]));
            Object.entries(statData.prestasi.tingkat).sort((a,b)=>b[1]-a[1]).forEach(x => summaryBody.push(['Tingkat Prestasi', x[0], `${x[1]} Prestasi`]));

            doc.autoTable({
                startY: currentY,
                showHead: 'firstPage',
                head: [['Kategori', 'Parameter / Keterangan', 'Total']],
                body: summaryBody.length > 0 ? summaryBody : [['-', 'Belum ada data', '-']],
                theme: 'grid',
                styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold', halign: 'center' },
                columnStyles: { 
                    0: {cellWidth: 40, fontStyle: 'bold'}, 
                    1: {cellWidth: 'auto'}, 
                    2: {cellWidth: 30, halign:'center', fontStyle: 'bold'} 
                },
                margin: { left: marginLR, right: marginLR }
            });

            currentY = doc.lastAutoTable.finalY + 10;

            // --- GROUPING DATA SISWA UNTUK TABEL D.1 & D.2 ---
            const pelMap = {};
            statData.pelanggaran.list.forEach(p => {
                const key = p[0].toLowerCase() + "|" + p[2]; 
                if(!pelMap[key]) pelMap[key] = { nama: p[0], jk: p[1], kelas: p[2], total: 0 };
                pelMap[key].total++;
            });
            const bodyPelanggaran = Object.values(pelMap).sort((a,b) => b.total - a.total).map((p, i) => [i + 1, p.nama, p.jk, p.kelas, `${p.total} Kasus`]);

            const presMap = {};
            statData.prestasi.list.forEach(p => {
                const key = p[0].toLowerCase() + "|" + p[2];
                if(!presMap[key]) presMap[key] = { nama: p[0], jk: p[1], kelas: p[2], total: 0 };
                presMap[key].total++;
            });
            const bodyPrestasi = Object.values(presMap).sort((a,b) => b.total - a.total).map((p, i) => [i + 1, p.nama, p.jk, p.kelas, `${p.total} Prestasi`]);

            // --- TABEL D.1: DAFTAR PELANGGARAN SISWA ---
            if(currentY > doc.internal.pageSize.getHeight() - 30) { doc.addPage(); currentY = 20; }
            
            // Cetak judul tabel terpisah dari autoTable agar tidak berulang
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(10);
            doc.text('Tabel D.1 Daftar Siswa dengan Catatan Pelanggaran', marginLR, currentY);
            currentY += 3;

            doc.autoTable({
                startY: currentY,
                showHead: 'everyPage', // Sekarang hanya mengulang nama kolom (No, Nama, dll)
                head: [['No', 'Nama Siswa', 'L/P', 'Kelas', 'Total Pelanggaran']],
                body: bodyPelanggaran.length > 0 ? bodyPelanggaran : [['-', 'Belum ada catatan pelanggaran', '-', '-', '-']],
                theme: 'grid',
                styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold', halign: 'center' },
                columnStyles: { 
                    0: {cellWidth: 10, halign:'center'}, 
                    1: {cellWidth: 'auto'}, 
                    2: {cellWidth: 15, halign:'center'}, 
                    3: {cellWidth: 20, halign:'center'},
                    4: {cellWidth: 35, halign:'center', fontStyle: 'bold'}
                },
                margin: { left: marginLR, right: marginLR }
            });

            currentY = doc.lastAutoTable.finalY + 10;
            
            // --- TABEL D.2: DAFTAR PRESTASI SISWA ---
            if(currentY > doc.internal.pageSize.getHeight() - 30) { doc.addPage(); currentY = 20; }
            
            // Cetak judul tabel terpisah dari autoTable
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(10);
            doc.text('Tabel D.2 Daftar Siswa dengan Catatan Prestasi', marginLR, currentY);
            currentY += 3;

            doc.autoTable({
                startY: currentY,
                showHead: 'everyPage',
                head: [['No', 'Nama Siswa', 'L/P', 'Kelas', 'Total Prestasi']],
                body: bodyPrestasi.length > 0 ? bodyPrestasi : [['-', 'Belum ada catatan prestasi', '-', '-', '-']],
                theme: 'grid',
                styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold', halign: 'center' },
                columnStyles: { 
                    0: {cellWidth: 10, halign:'center'}, 
                    1: {cellWidth: 'auto'}, 
                    2: {cellWidth: 15, halign:'center'}, 
                    3: {cellWidth: 20, halign:'center'},
                    4: {cellWidth: 35, halign:'center', fontStyle: 'bold'}
                },
                margin: { left: marginLR, right: marginLR }
            });
			
			// --- TABEL D.3: REKAP PER KELAS ---
            let rekapKelas = {};
            
            // 1. Pancing (Pre-fill) semua kelas dari database agar muncul meski nilainya 0
            Object.keys(statData.classes).forEach(kls => {
                if (kls !== '-' && kls !== '') {
                    rekapKelas[kls] = { pelanggaran: 0, prestasi: 0 };
                }
            });
            
            // 2. Hitung Pelanggaran per Kelas
            statData.pelanggaran.list.forEach(p => {
                let kls = p[2] || '-';
                // Jaga-jaga jika ada input manual tanpa kelas di database
                if (kls !== '-' && !rekapKelas[kls]) rekapKelas[kls] = { pelanggaran: 0, prestasi: 0 };
                if (rekapKelas[kls]) rekapKelas[kls].pelanggaran++;
            });
            
            // 3. Hitung Prestasi per Kelas
            statData.prestasi.list.forEach(p => {
                let kls = p[2] || '-';
                if (kls !== '-' && !rekapKelas[kls]) rekapKelas[kls] = { pelanggaran: 0, prestasi: 0 };
                if (rekapKelas[kls]) rekapKelas[kls].prestasi++;
            });

            // Urutkan kelas secara cerdas (angka dulu baru huruf, misal 8A lalu 8B)
            const sortedRekapKelas = Object.entries(rekapKelas).sort((a, b) => a[0].localeCompare(b[0], undefined, {numeric: true}));
            
            const bodyD3 = sortedRekapKelas.map((item, index) => [
                index + 1,
                `Kelas ${tampilkanNamaKelas(item[0])}`,
                `${item[1].pelanggaran} Kasus`,
                `${item[1].prestasi} Prestasi`
            ]);

            currentY = doc.lastAutoTable.finalY + 10;
            if(currentY > doc.internal.pageSize.getHeight() - 30) { doc.addPage(); currentY = 20; }
            
            // Cetak judul tabel terpisah
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(10);
            doc.text('Tabel D.3 Rekapitulasi Pelanggaran dan Prestasi per Kelas', marginLR, currentY);
            currentY += 3;

            doc.autoTable({
                startY: currentY,
                showHead: 'everyPage', // Hanya mengulang header kolom
                head: [['No', 'Nama Kelas', 'Total Pelanggaran', 'Total Prestasi']],
                body: bodyD3.length > 0 ? bodyD3 : [['-', '-', '-', '-']],
                theme: 'grid',
                styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold', halign: 'center' },
                columnStyles: { 
                    0: {cellWidth: 15, halign:'center'}, 
                    1: {cellWidth: 'auto', fontStyle: 'bold'}, 
                    2: {cellWidth: 40, halign:'center'}, 
                    3: {cellWidth: 40, halign:'center'}
                },
                margin: { left: marginLR, right: marginLR }
            });

            // --- TABEL D.4: REKAP PER JENIS KELAMIN ---
            let rekapJK = { 'L': { pelanggaran: 0, prestasi: 0 }, 'P': { pelanggaran: 0, prestasi: 0 } };
            let totalPelanggaranAll = 0;
            let totalPrestasiAll = 0;

            statData.pelanggaran.list.forEach(p => {
                let jk = p[1] === 'P' ? 'P' : 'L'; // Jika bukan P, anggap L
                rekapJK[jk].pelanggaran++;
                totalPelanggaranAll++;
            });
            statData.prestasi.list.forEach(p => {
                let jk = p[1] === 'P' ? 'P' : 'L'; 
                rekapJK[jk].prestasi++;
                totalPrestasiAll++;
            });

            const bodyD4 = [
                [1, 'Laki-laki (L)', `${rekapJK['L'].pelanggaran} Kasus`, `${rekapJK['L'].prestasi} Prestasi`],
                [2, 'Perempuan (P)', `${rekapJK['P'].pelanggaran} Kasus`, `${rekapJK['P'].prestasi} Prestasi`],
                // Baris Grand Total dengan warna latar belakang khusus
                [
                    { content: 'TOTAL KESELURUHAN', colSpan: 2, styles: { halign: 'center', fontStyle: 'bold', fillColor: [240, 240, 240] } }, 
                    { content: `${totalPelanggaranAll} Kasus`, styles: { halign: 'center', fontStyle: 'bold', fillColor: [240, 240, 240] } }, 
                    { content: `${totalPrestasiAll} Prestasi`, styles: { halign: 'center', fontStyle: 'bold', fillColor: [240, 240, 240] } }
                ]
            ];

            currentY = doc.lastAutoTable.finalY + 10;
            if(currentY > doc.internal.pageSize.getHeight() - 35) { doc.addPage(); currentY = 20; }
            
            // Cetak judul tabel terpisah
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(10);
            doc.text('Tabel D.4 Rekapitulasi Pelanggaran dan Prestasi Berdasarkan Jenis Kelamin', marginLR, currentY);
            currentY += 3;

            doc.autoTable({
                startY: currentY,
                showHead: 'everyPage',
                head: [['No', 'Jenis Kelamin', 'Total Pelanggaran', 'Total Prestasi']],
                body: bodyD4,
                theme: 'grid',
                styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold', halign: 'center' },
                columnStyles: { 
                    0: {cellWidth: 15, halign:'center'}, 
                    1: {cellWidth: 'auto', fontStyle: 'bold'}, 
                    2: {cellWidth: 40, halign:'center'}, 
                    3: {cellWidth: 40, halign:'center'}
                },
                margin: { left: marginLR, right: marginLR }
            });

            // --- GRAFIK STATISTIK (sebelum tanda tangan) ---
            const akhirGrafik = grafikStatistikKinerja(doc, statData, filters, doc.lastAutoTable.finalY + 10);

            // --- 7. TANDA TANGAN ---
            let finalY = akhirGrafik + 9;
            if(finalY > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); finalY = 30; }

            doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(11);
            const namaKepsek = s.kepsek || "..............................";
            const nipKepsek = s.nip_kepsek || "..................";
            const dateStr = tglCetak();

            const kiriX = centerX - 45;
            const kananX = centerX + 45;

            doc.text("Mengetahui,", kiriX, finalY, { align: 'center' });
            doc.text(SUPERAPP_JABATAN(metaData.sekolah), kiriX, finalY + 5, { align: 'center' });
            doc.text(`${SUPERAPP_KOTA()}, ${dateStr}`, kananX, finalY, { align: 'center' });
            doc.text("Guru Bimbingan dan Konseling", kananX, finalY + 5, { align: 'center' });
            
            finalY += 25;
            doc.setFont(SUPERAPP_FONT, "bold"); 
            doc.text(namaKepsek, kiriX, finalY, { align: 'center' });
            doc.text(currentUser.nama, kananX, finalY, { align: 'center' });
            
            doc.setFont(SUPERAPP_FONT, "normal"); 
            doc.text(`${SUPERAPP_NOID((metaData.sekolah || {}).status_kepsek, nipKepsek)}`, kiriX, finalY + 5, { align: 'center' });
            doc.text(`${SUPERAPP_NOID(currentUser.status_id, currentUser.nip || '-')}`, kananX, finalY + 5, { align: 'center' });

            // OUTPUT DOKUMEN
            try { 
                const blob = doc.output('blob'); 
                window.open(URL.createObjectURL(blob), '_blank'); 
            } catch (e) { 
                doc.save(`Laporan_Statistik_BK.pdf`); 
            }
        }
		
		// =========================================================================
        // FITUR DEWA: GENERATOR RPL KONSELING INDIVIDU (AI FULL-AUTOPILOT & MIN 3 POIN EVALUASI)
        // =========================================================================
        async function generateRPL_Individu(id) {
            const item = activeDataList.find(x => x.ID_Unik === id);
            if(!item) return;

            // 1. Tampilkan Loading AI
            Swal.fire({ 
                title: 'AI Menganalisis Kasus...', 
                html: 'Menentukan pendekatan psikologi terbaik, teknik, dan skenario intervensi secara otomatis...', 
                allowOutsideClick: false, 
                didOpen: () => Swal.showLoading() 
            });

            // Hanya butuh masalah dari inputan, sisanya biarkan AI yang berpikir!
            const masalah = item['Identifikasi_Masalah'] || item['Topik_Layanan'] || item['Masalah'] || item['Deskripsi_Masalah'] || 'Masalah pribadi/sosial/belajar/karir';
            
            // Format Tanggal TANPA Hari
            const tglMentah = getItemDate(item);
            const tglCetak = tglMentah ? new Date(tglMentah).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-';

            // 2. Prompt Cerdas (Super Prompting - Full Autopilot & Evaluasi Detail)
            const promptRPL = `
                TUGAS: Anda adalah Konselor Klinis Senior. Buatkan Rencana Pelaksanaan Layanan (RPL) Konseling Individu.
                DATA KLIEN:
                - Kasus/Masalah: ${masalah}

                INSTRUKSI PENTING: 
                - ANDA WAJIB MENGANALISIS MASALAH TERSEBUT, lalu MENENTUKAN SENDIRI "Pendekatan Konseling" (misal: CBT, Realita, SFBT, dll) dan "Teknik Konseling" yang paling ampuh.
                - Susunlah setiap bagian dalam bentuk DAFTAR POIN MENGGUNAKAN HURUF (a., b., c., dst). 
                - DILARANG menggunakan simbol peluru (bullet) seperti *, -, atau •.
                - Pada tahap [INTI], jabarkan skenario penerapan teknik yang Anda pilih secara spesifik dan nyata.
                - KHUSUS PADA [EVALUASI_TINDAKLANJUT], Anda WAJIB membuat minimal 3 poin (a., b., c.) untuk masing-masing kategori (Evaluasi Proses, Evaluasi Hasil, dan Tindak Lanjut).

                FORMAT JAWABAN WAJIB SEPERTI INI (Patuhi Tag Kurung Siku Ini):
                [PENDEKATAN_TEKNIK]
                Pendekatan Konseling: (Sebutkan Pendekatan yang Anda pilih)
                Teknik Konseling: (Sebutkan Teknik spesifiknya)

                [TUJUAN]
                a. (Tujuan pengentasan masalah...)
                b. (Tujuan spesifik kognitif/perilaku...)
                
                [AWAL]
                a. Membangun rapport (hubungan baik) dan menanyakan kabar.
                b. Menyepakati asas kerahasiaan dan menjelaskan tujuan konseling.
                c. (Langkah eksplorasi awal masalah...)
                
                [INTI]
                a. (Skenario langkah pertama penerapan teknik yang Anda pilih...)
                b. (Skenario langkah kedua intervensi...)
                c. (Skenario langkah ketiga penguatan kognitif/perilaku...)
                
                [PENUTUP]
                a. Menyimpulkan hasil sesi konseling.
                b. Mengevaluasi perasaan dan kelegaan konseli (BMB3).
                c. Menyepakati komitmen/rencana tindak lanjut dan terminasi.

                [EVALUASI_TINDAKLANJUT]
                Evaluasi Proses: 
                a. (indikator 1 keterbukaan/antusiasme konseli...)
                b. (indikator 2...)
                c. (indikator 3...)
                Evaluasi Hasil: 
                a. (perubahan 1 pemahaman/perasaan/tindakan...)
                b. (perubahan 2...)
                c. (perubahan 3...)
                Tindak Lanjut: 
                a. (langkah 1 pemantauan pasca konseling...)
                b. (langkah 2...)
                c. (langkah 3...)
            `;

            try {
                // Tembak ke Backend AI
                const payload = { action: 'askAI', prompt: promptRPL, targetField: 'RPL Generator' };
                const res = await apiCall(payload, 'POST', payload);

                if(res && res.status === 'success') {
                    // Ekstrak jawaban AI menggunakan regex
                    const aiText = res.data;
                    const pendekatanTeknik = (aiText.match(/\[PENDEKATAN_TEKNIK\]([\s\S]*?)\[TUJUAN\]/i) || [])[1]?.trim() || "Pendekatan: Eklektik\nTeknik: Wawancara Konseling";
                    const tujuan = (aiText.match(/\[TUJUAN\]([\s\S]*?)\[AWAL\]/i) || [])[1]?.trim() || "Konseli mampu menyelesaikan permasalahannya.";
                    const tahapAwal = (aiText.match(/\[AWAL\]([\s\S]*?)\[INTI\]/i) || [])[1]?.trim() || "-";
                    const tahapInti = (aiText.match(/\[INTI\]([\s\S]*?)\[PENUTUP\]/i) || [])[1]?.trim() || "-";
                    const tahapPenutup = (aiText.match(/\[PENUTUP\]([\s\S]*?)\[EVALUASI_TINDAKLANJUT\]/i) || [])[1]?.trim() || "-";
                    const evaluasiTindakLanjut = (aiText.match(/\[EVALUASI_TINDAKLANJUT\]([\s\S]*?)$/i) || [])[1]?.trim() || "-";

                    // 3. MULAI CETAK PDF
                    const { jsPDF } = window.jspdf;
                    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [215.9, 330.2] }); // F4
                    const s = metaData.sekolah || {};
                    const pageWidth = doc.internal.pageSize.getWidth();
                    const centerX = pageWidth / 2;

                    // -- KOP SURAT --
                    doc.setFont(SUPERAPP_FONT, "normal");
                    const urlKiri = s.logo_kiri || s.logo_url || ""; 
                    const urlKanan = s.logo_kanan || ""; 
                    if (urlKiri) { const imgData = await getBase64FromUrl(urlKiri); if (imgData) doc.addImage(imgData, 'PNG', 10, 10, 25, 25); }
                    if (urlKanan) { const imgData2 = await getBase64FromUrl(urlKanan); if (imgData2) doc.addImage(imgData2, 'PNG', pageWidth - 35, 10, 25, 25); }

                    let currentY = 15;
                    currentY = window.SUPERAPP_KOP(doc, s, centerX);
                    doc.setLineWidth(0.8); doc.line(10, currentY, pageWidth - 10, currentY); 
                    doc.setLineWidth(0.3); doc.line(10, currentY + 1.2, pageWidth - 10, currentY + 1.2); 

                    // -- JUDUL RPL --
                    currentY += 10; 
                    doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
                    doc.text(`RENCANA PELAKSANAAN LAYANAN BIMBINGAN DAN KONSELING`, centerX, currentY, { align: 'center' });
                    currentY += 5;
                    doc.text(`KONSELING INDIVIDU`, centerX, currentY, { align: 'center' });

                    // -- A. IDENTITAS --
                    currentY += 5;
                    doc.autoTable({
                        startY: currentY,
                        showHead: 'firstPage', // Anti Tabel Dobel
                        pageBreak: 'auto',
                        head: [[{ content: 'A. IDENTITAS KEGIATAN', colSpan: 3, styles: { fillColor: [230, 230, 230], fontStyle: 'bold', halign: 'left', textColor: 0 } }]],
                        body: [
                            ['1', 'Nama Guru BK / Konselor', currentUser.nama || '-'],
                            ['2', 'Komponen Layanan', item['Komponen_Layanan'] || 'Layanan Responsif'],
                            ['3', 'Bidang Layanan', item['Bidang_Bimbingan'] || '-'],
                            ['4', 'Tahun Ajaran / Semester', `${item['Tahun_Ajar'] || s.tahun_ajar || '-'} / ${item['Semester'] || s.semester || '-'}`],
                            ['5', 'Nama Konseli', `${item['Nama_Siswa'] || 'Siswa'} (Kelas ${item['Kelas'] || '-'})`],
                            ['6', 'Topik / Pokok Masalah', masalah],
                            ['7', 'Pendekatan & Teknik', pendekatanTeknik], // Hasil Mikir AI Langsung Disuntik Kesini
                            ['8', 'Waktu & Tempat', `${item['Durasi'] || '1 x 45 Menit'} di Ruang BK`],
                            ['9', 'Tanggal Pelaksanaan', tglCetak]
                        ],
                        theme: 'grid',
                        styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 2.5, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                        columnStyles: { 
                            0: { cellWidth: 10, halign: 'center' }, 
                            1: { cellWidth: 50, fontStyle: 'bold' }, // Kolom kiri diperlebar agar rapi
                            2: { cellWidth: 'auto' } 
                        },
                        margin: { left: 15, right: 15 }
                    });

                    // -- B. TUJUAN --
                    doc.autoTable({
                        startY: doc.lastAutoTable.finalY + 4,
                        showHead: 'firstPage',
                        pageBreak: 'auto',
                        head: [[{ content: 'B. TUJUAN LAYANAN', styles: { fillColor: [230, 230, 230], fontStyle: 'bold', halign: 'left', textColor: 0 } }]],
                        body: [[tujuan]],
                        theme: 'grid',
                        styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 3, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                        margin: { left: 15, right: 15 }
                    });

                    // -- C. LANGKAH KEGIATAN --
                    doc.autoTable({
                        startY: doc.lastAutoTable.finalY + 4,
                        showHead: 'firstPage',
                        pageBreak: 'auto',
                        head: [[{ content: 'C. TAHAP KEGIATAN KONSELING', colSpan: 2, styles: { fillColor: [230, 230, 230], fontStyle: 'bold', halign: 'left', textColor: 0 } }]],
                        body: [
                            ['1. Tahap Awal\n(Pendahuluan)', tahapAwal],
                            ['2. Tahap Inti\n(Kerja / Intervensi)', tahapInti],
                            ['3. Tahap Penutup\n(Pengakhiran)', tahapPenutup]
                        ],
                        theme: 'grid',
                        styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 3, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                        columnStyles: { 
                            0: { cellWidth: 40, fontStyle: 'bold', valign: 'top' }, 
                            1: { cellWidth: 'auto' } 
                        },
                        margin: { left: 15, right: 15 }
                    });

                    // -- D. EVALUASI DAN TINDAK LANJUT --
                    doc.autoTable({
                        startY: doc.lastAutoTable.finalY + 4,
                        showHead: 'firstPage',
                        pageBreak: 'auto',
                        head: [[{ content: 'D. EVALUASI DAN TINDAK LANJUT', styles: { fillColor: [230, 230, 230], fontStyle: 'bold', halign: 'left', textColor: 0 } }]],
                        body: [[evaluasiTindakLanjut]],
                        theme: 'grid',
                        styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 3, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                        margin: { left: 15, right: 15 }
                    });

                    // --- TANDA TANGAN (HANYA GURU BK - TANPA QR CODE / TANPA HARI) ---
                    currentY = doc.lastAutoTable.finalY + 15;
                    if(currentY + 40 > doc.internal.pageSize.getHeight() - 20) { doc.addPage(); currentY = 20; }
                    
                    doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(11);
                    const kananX = centerX; 

                    doc.text(`${SUPERAPP_KOTA()}, ${window.tglCetak(tglCetak)}`, kananX, currentY, { align: 'center' });
                    doc.text("Guru Bimbingan dan Konseling", kananX, currentY + 5, { align: 'center' });
                    
                    currentY += 32;
                    doc.setFont(SUPERAPP_FONT, "bold"); 
                    doc.text(currentUser.nama || "Nama Guru BK", kananX, currentY, { align: 'center' });
                    
                    doc.setFont(SUPERAPP_FONT, "normal"); 
                    doc.text(`${SUPERAPP_NOID(currentUser.status_id, currentUser.nip || '-')}`, kananX, currentY + 5, { align: 'center' });

                    // -- OUTPUT --
                    Swal.close();
                    try { 
                        const blob = doc.output('blob'); 
                        window.open(URL.createObjectURL(blob), '_blank'); 
                    } catch (e) { 
                        doc.save(`RPL_Konseling_${item['Nama_Siswa'] || 'Individu'}.pdf`); 
                    }

                } else {
                    Swal.close();
                    tampilkanPesanErrorAI(res?.message);
                }
            } catch (err) {
                Swal.close();
                tampilkanPesanErrorAI("Sirkuit AI terputus. Pastikan koneksi stabil.");
            }
        }
		
		// =========================================================================
        // FITUR DEWA: GENERATOR RPL BIMBINGAN KELOMPOK (AI POWERED)
        // =========================================================================
        async function generateRPL_BimbinganKelompok(id) {
            const item = activeDataList.find(x => x.ID_Unik === id);
            if(!item) return;

            Swal.fire({ 
                title: 'AI Meracik Bimbingan Kelompok...', 
                html: 'Menyusun metode, media, skenario edukatif, dan instrumen evaluasi...', 
                allowOutsideClick: false, 
                didOpen: () => Swal.showLoading() 
            });

            // Ambil data dasar
            const topik = item['Topik_Layanan'] || 'Topik Edukasi Umum';
            const anggota = item['Anggota_Kelompok_Siswa'] || 'Anggota Kelompok';
            const bidangLayanan = item['Bidang_Bimbingan'] || item['Bidang_Layanan'] || 'Pribadi/Sosial';
            const komponenLayanan = item['Komponen_Layanan'] || item['Komponen'] || 'Layanan Dasar';
            const waktu = item['Durasi'] || '1x45 Menit';
            const tempat = item['Tempat'] || 'Ruang BK / Ruang Kelas';
            
            // Format Tanggal TANPA Hari
            const tglMentah = getItemDate(item);
            const tglCetak = tglMentah ? new Date(tglMentah).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-';

            const promptRPL = `
                TUGAS: Anda adalah Konselor Senior yang ahli merancang RPL Bimbingan Kelompok.
                DATA LAYANAN:
                - Topik/Materi: ${topik}
                - Sasaran: ${anggota.split(',').length} Siswa
                - Bidang Layanan: ${bidangLayanan}
                - Komponen Layanan: ${komponenLayanan}

                INSTRUKSI PENTING: 
                - Susunlah setiap bagian dalam bentuk DAFTAR POIN MENGGUNAKAN HURUF (a., b., c., dst). DILARANG menggunakan bullet (*, -).
                - Tentukan Metode, Teknik, Media/Alat, dan Sumber Materi yang paling relevan.
                - JABARKAN TAHAP KEGIATAN SECARA DETAIL, JELAS, DAN RAPI. Pada [INTI], WAJIB sertakan skenario aktivitas/games.
                - Pada [EVALUASI_PROSES] dan [EVALUASI_HASIL] wajib buat minimal 3 poin.

                FORMAT JAWABAN WAJIB:
                [TUJUAN]
                a. (Tujuan Umum...)
                b. (Tujuan Khusus 1...)
                c. (Tujuan Khusus 2...)
                
                [METODE_MEDIA]
                Metode/Teknik: (Sebutkan metode/teknik, misal: Diskusi Kelompok, Sosiodrama)
                Media/Alat: (Sebutkan media/alat)
                Sumber Materi: (Sebutkan referensi bacaan/buku/artikel)

                [PEMBENTUKAN]
                a. Mengucapkan salam, doa, dan membangun keakraban (ice breaking).
                b. Menjelaskan pengertian, tujuan, dan asas bimbingan kelompok.
                
                [PERALIHAN]
                a. Menjelaskan kembali kegiatan kelompok.
                b. Menanyakan kesiapan anggota.

                [INTI]
                a. (Detail pemaparan materi / instruksi aktivitas...)
                b. (Detail dinamika/diskusi anggota...)
                c. (Refleksi dan penguatan materi...)
                
                [PENGAKHIRAN]
                a. Meminta anggota menyimpulkan kegiatan (BMB3).
                b. Merencanakan tindak lanjut dan doa penutup.

                [EVALUASI_PROSES]
                a. (Poin evaluasi proses 1...)
                b. (Poin evaluasi proses 2...)
                c. (Poin evaluasi proses 3...)

                [EVALUASI_HASIL]
                a. (Understanding...)
                b. (Comfort...)
                c. (Action...)
            `;

            try {
                const res = await apiCall({ action: 'askAI', prompt: promptRPL, targetField: 'RPL BKP' }, 'POST', { action: 'askAI', prompt: promptRPL, targetField: 'RPL BKP' });
                
                if(res && res.status === 'success') {
                    const aiText = res.data;
                    const tujuan = (aiText.match(/\[TUJUAN\]([\s\S]*?)\[METODE_MEDIA\]/i) || [])[1]?.trim() || "-";
                    const metodeMedia = (aiText.match(/\[METODE_MEDIA\]([\s\S]*?)\[PEMBENTUKAN\]/i) || [])[1]?.trim() || "-";
                    const tahapAwal = (aiText.match(/\[PEMBENTUKAN\]([\s\S]*?)\[PERALIHAN\]/i) || [])[1]?.trim() || "-";
                    const tahapPeralihan = (aiText.match(/\[PERALIHAN\]([\s\S]*?)\[INTI\]/i) || [])[1]?.trim() || "-";
                    const tahapInti = (aiText.match(/\[INTI\]([\s\S]*?)\[PENGAKHIRAN\]/i) || [])[1]?.trim() || "-";
                    const tahapPenutup = (aiText.match(/\[PENGAKHIRAN\]([\s\S]*?)\[EVALUASI_PROSES\]/i) || [])[1]?.trim() || "-";
                    const evalProses = (aiText.match(/\[EVALUASI_PROSES\]([\s\S]*?)\[EVALUASI_HASIL\]/i) || [])[1]?.trim() || "-";
                    const evalHasil = (aiText.match(/\[EVALUASI_HASIL\]([\s\S]*?)$/i) || [])[1]?.trim() || "-";

                    const { jsPDF } = window.jspdf;
                    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [215.9, 330.2] });
                    const s = metaData.sekolah || {};
                    const pageWidth = doc.internal.pageSize.getWidth();
                    const centerX = pageWidth / 2;

                    // --- KOP SURAT ---
                    doc.setFont(SUPERAPP_FONT, "normal");
                    const urlKiri = s.logo_kiri || s.logo_url || ""; 
                    const urlKanan = s.logo_kanan || ""; 
                    if (urlKiri) { const imgD = await getBase64FromUrl(urlKiri); if (imgD) doc.addImage(imgD, 'PNG', 10, 10, 25, 25); }
                    if (urlKanan) { const imgD2 = await getBase64FromUrl(urlKanan); if (imgD2) doc.addImage(imgD2, 'PNG', pageWidth - 35, 10, 25, 25); }

                    let currentY = 15;
                    currentY = window.SUPERAPP_KOP(doc, s, centerX);
                    doc.setLineWidth(0.8); doc.line(10, currentY, pageWidth - 10, currentY); 
                    doc.setLineWidth(0.3); doc.line(10, currentY + 1.2, pageWidth - 10, currentY + 1.2); 
                    
                    // --- JUDUL ---
                    currentY += 10;
                    doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
                    doc.text(`RENCANA PELAKSANAAN LAYANAN BIMBINGAN DAN KONSELING`, centerX, currentY, { align: 'center' });
                    currentY += 5; doc.text(`BIMBINGAN KELOMPOK (BKP)`, centerX, currentY, { align: 'center' });
                    
                    // --- TABEL A. IDENTITAS ---
                    currentY += 8;
                    doc.autoTable({
                        startY: currentY,
                        showHead: 'firstPage', // PERBAIKAN: Mencegah tabel dobel saat pindah halaman
                        pageBreak: 'auto',
                        head: [[{ content: 'A. IDENTITAS KEGIATAN', colSpan: 3, styles: { fillColor: [230, 230, 230], fontStyle: 'bold', textColor: 0 } }]],
                        body: [
                            ['1', 'Nama Guru BK', currentUser.nama || '-'],
                            ['2', 'Komponen Layanan', komponenLayanan],
                            ['3', 'Bidang Layanan', bidangLayanan],
                            ['4', 'Fungsi Layanan', 'Pemahaman dan Pencegahan'],
                            ['5', 'Topik / Materi', topik],
                            ['6', 'Tahun Ajaran / Semester', `${item['Tahun_Ajar'] || s.tahun_ajar || '-'} / ${item['Semester'] || s.semester || '-'}`],
                            ['7', 'Sasaran / Anggota', anggota],
                            ['8', 'Waktu / Tempat', `${waktu} di ${tempat}`],
                            ['9', 'Tanggal Pelaksanaan', tglCetak]
                        ],
                        theme: 'grid', styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                        columnStyles: { 0: { cellWidth: 10, halign: 'center' }, 1: { cellWidth: 55, fontStyle: 'bold' } }, 
                        margin: { left: 15, right: 15 }
                    });

                    // --- B. TUJUAN ---
                    doc.autoTable({
                        startY: doc.lastAutoTable.finalY + 3,
                        showHead: 'firstPage',
                        pageBreak: 'auto',
                        head: [[{ content: 'B. TUJUAN LAYANAN', styles: { fillColor: [230, 230, 230], fontStyle: 'bold', textColor: 0 } }]],
                        body: [[tujuan]], theme: 'grid', styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 3, lineColor: 0, lineWidth: 0.1, textColor: 0 }, margin: { left: 15, right: 15 }
                    });

                    // --- C. METODE, MEDIA & SUMBER ---
                    doc.autoTable({
                        startY: doc.lastAutoTable.finalY + 3,
                        showHead: 'firstPage',
                        pageBreak: 'auto',
                        head: [[{ content: 'C. METODE, MEDIA/ALAT, DAN SUMBER MATERI', styles: { fillColor: [230, 230, 230], fontStyle: 'bold', textColor: 0 } }]],
                        body: [[metodeMedia]], theme: 'grid', styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 3, lineColor: 0, lineWidth: 0.1, textColor: 0 }, margin: { left: 15, right: 15 }
                    });

                    // --- D. TAHAP KEGIATAN ---
                    doc.autoTable({
                        startY: doc.lastAutoTable.finalY + 3,
                        showHead: 'firstPage',
                        pageBreak: 'auto',
                        head: [[{ content: 'D. TAHAP KEGIATAN KELOMPOK', colSpan: 2, styles: { fillColor: [230, 230, 230], fontStyle: 'bold', textColor: 0 } }]],
                        body: [
                            ['1. Tahap Pembentukan', tahapAwal],
                            ['2. Tahap Peralihan', tahapPeralihan],
                            ['3. Tahap Inti\n(Aktivitas & Materi)', tahapInti],
                            ['4. Tahap Pengakhiran', tahapPenutup]
                        ],
                        theme: 'grid', styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 3, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                        columnStyles: { 0: { cellWidth: 40, fontStyle: 'bold', valign: 'top' } }, margin: { left: 15, right: 15 }
                    });

                    // --- E. EVALUASI ---
                    doc.autoTable({
                        startY: doc.lastAutoTable.finalY + 3,
                        showHead: 'firstPage',
                        pageBreak: 'auto',
                        head: [[{ content: 'E. EVALUASI DAN TINDAK LANJUT', colSpan: 2, styles: { fillColor: [230, 230, 230], fontStyle: 'bold', textColor: 0 } }]],
                        body: [ ['1. Evaluasi Proses', evalProses], ['2. Evaluasi Hasil', evalHasil] ],
                        theme: 'grid', styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 3, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                        columnStyles: { 0: { cellWidth: 40, fontStyle: 'bold', valign: 'top' } }, margin: { left: 15, right: 15 }
                    });

                    // --- TANDA TANGAN (TANPA QR CODE) ---
                    currentY = doc.lastAutoTable.finalY + 15;
                    if(currentY + 40 > doc.internal.pageSize.getHeight() - 20) { doc.addPage(); currentY = 20; }
                    
                    doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(11);
                    const kananX = centerX;

                    doc.text(`${SUPERAPP_KOTA()}, ${window.tglCetak(tglCetak)}`, kananX, currentY, { align: 'center' });
                    doc.text("Guru Bimbingan Konseling", kananX, currentY + 5, { align: 'center' });

                    currentY += 32;
                    doc.setFont(SUPERAPP_FONT, "bold");
                    doc.text(currentUser.nama, kananX, currentY, { align: 'center' });
                    doc.setFont(SUPERAPP_FONT, "normal");
                    doc.text(`${SUPERAPP_NOID(currentUser.status_id, currentUser.nip || '-')}`, kananX, currentY + 5, { align: 'center' });

                    Swal.close();
                    try { window.open(URL.createObjectURL(doc.output('blob')), '_blank'); } catch (e) { doc.save(`RPL_BKP.pdf`); }
                } else { Swal.close(); tampilkanPesanErrorAI(res?.message); }
            } catch (err) { Swal.close(); tampilkanPesanErrorAI("Sirkuit AI terputus."); }
        }

        // =========================================================================
        // FITUR DEWA: GENERATOR RPL KONSELING KELOMPOK (AI POWERED)
        // =========================================================================
        async function generateRPL_KonselingKelompok(id) {
            const item = activeDataList.find(x => x.ID_Unik === id);
            if(!item) return;

            Swal.fire({ 
                title: 'AI Meracik Konseling Kelompok...', 
                html: 'Menganalisis masalah, menentukan pendekatan, dan menyusun skenario intervensi...', 
                allowOutsideClick: false, 
                didOpen: () => Swal.showLoading() 
            });

            const masalah = item['Identifikasi_Masalah'] || item['Topik_Layanan'] || item['Topik'] || item['Masalah'] || item['Uraian_Masalah'] || item['Deskripsi_Masalah'] || '-';
            const anggota = item['Anggota_Kelompok_Siswa'] || item['Nama_Siswa'] || item['Sasaran'] || '-';
            const bidangLayanan = item['Bidang_Bimbingan'] || item['Bidang_Layanan'] || 'Pribadi/Sosial';
            const waktu = item['Durasi'] || '1x45 Menit';
            const tempat = item['Tempat'] || 'Ruang Konseling';
            
            // Format Tanggal TANPA Hari
            const tglMentah = getItemDate(item);
            const tglCetak = tglMentah ? new Date(tglMentah).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-';

            const promptRPL = `
                TUGAS: Anda adalah Konselor Klinis Senior yang ahli merancang RPL Konseling Kelompok.
                DATA LAYANAN:
                - Fokus Masalah: ${masalah}
                - Sasaran: ${anggota.split(',').length} Klien (Siswa)
                - Bidang Layanan: ${bidangLayanan}

                INSTRUKSI PENTING: 
                - Susun setiap bagian dalam bentuk DAFTAR POIN (a., b., c., dst). DILARANG menggunakan bullet (*, -).
                - Tentukan PENDEKATAN KONSELING dan TEKNIK KONSELING yang paling ampuh.
                - JABARKAN TAHAP KEGIATAN SECARA DETAIL, JELAS, DAN RAPI. Pada [INTI], buat skenario penerapan teknik konseling.
                - Wajib sebutkan Ikrar/Asas Kerahasiaan di tahap [PEMBENTUKAN].
                - Pada [EVALUASI_PROSES] dan [EVALUASI_HASIL] wajib buat minimal 3 poin.

                FORMAT JAWABAN WAJIB:
                [TUJUAN]
                a. (Tujuan pengentasan masalah...)
                b. (Tujuan spesifik...)
                
                [PENDEKATAN_TEKNIK]
                Pendekatan Konseling: (Sebutkan Pendekatan)
                Teknik Konseling: (Sebutkan Teknik)
                Media/Alat: (Lembar Kontrak, dsb jika ada)

                [PEMBENTUKAN]
                a. Membangun rasa aman (trust building).
                b. Menjelaskan tujuan konseling.
                c. Melaksanakan Ikrar Asas Kerahasiaan.
                
                [PERALIHAN]
                a. Menjelaskan kembali peran anggota.
                b. Menanyakan kesiapan untuk bercerita.

                [INTI]
                a. (Detail anggota saling mengungkapkan masalah...)
                b. (Detail penerapan teknik konseling oleh Guru BK...)
                c. (Detail intervensi dan penguatan kognitif/perilaku...)
                
                [PENGAKHIRAN]
                a. Evaluasi perasaan setelah konseling.
                b. Menyepakati komitmen dan rencana tindak lanjut.

                [EVALUASI_PROSES]
                a. (Keterbukaan klien...)
                b. (Empati antar anggota...)
                c. (Kelancaran penerapan teknik...)

                [EVALUASI_HASIL]
                a. (Pemahaman akar masalah...)
                b. (Penurunan intensitas masalah...)
                c. (Rencana tindakan...)
            `;

            try {
                const res = await apiCall({ action: 'askAI', prompt: promptRPL, targetField: 'RPL KKP' }, 'POST', { action: 'askAI', prompt: promptRPL, targetField: 'RPL KKP' });
                
                if(res && res.status === 'success') {
                    const aiText = res.data;
                    const tujuan = (aiText.match(/\[TUJUAN\]([\s\S]*?)\[PENDEKATAN_TEKNIK\]/i) || [])[1]?.trim() || "-";
                    const pendekatanTeknik = (aiText.match(/\[PENDEKATAN_TEKNIK\]([\s\S]*?)\[PEMBENTUKAN\]/i) || [])[1]?.trim() || "-";
                    const tahapAwal = (aiText.match(/\[PEMBENTUKAN\]([\s\S]*?)\[PERALIHAN\]/i) || [])[1]?.trim() || "-";
                    const tahapPeralihan = (aiText.match(/\[PERALIHAN\]([\s\S]*?)\[INTI\]/i) || [])[1]?.trim() || "-";
                    const tahapInti = (aiText.match(/\[INTI\]([\s\S]*?)\[PENGAKHIRAN\]/i) || [])[1]?.trim() || "-";
                    const tahapPenutup = (aiText.match(/\[PENGAKHIRAN\]([\s\S]*?)\[EVALUASI_PROSES\]/i) || [])[1]?.trim() || "-";
                    const evalProses = (aiText.match(/\[EVALUASI_PROSES\]([\s\S]*?)\[EVALUASI_HASIL\]/i) || [])[1]?.trim() || "-";
                    const evalHasil = (aiText.match(/\[EVALUASI_HASIL\]([\s\S]*?)$/i) || [])[1]?.trim() || "-";

                    const { jsPDF } = window.jspdf;
                    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [215.9, 330.2] });
                    const s = metaData.sekolah || {};
                    const pageWidth = doc.internal.pageSize.getWidth();
                    const centerX = pageWidth / 2;

                    // --- KOP SURAT ---
                    doc.setFont(SUPERAPP_FONT, "normal");
                    const urlKiri = s.logo_kiri || s.logo_url || ""; 
                    const urlKanan = s.logo_kanan || ""; 
                    if (urlKiri) { const imgD = await getBase64FromUrl(urlKiri); if (imgD) doc.addImage(imgD, 'PNG', 10, 10, 25, 25); }
                    if (urlKanan) { const imgD2 = await getBase64FromUrl(urlKanan); if (imgD2) doc.addImage(imgD2, 'PNG', pageWidth - 35, 10, 25, 25); }

                    let currentY = 15;
                    currentY = window.SUPERAPP_KOP(doc, s, centerX);
                    doc.setLineWidth(0.8); doc.line(10, currentY, pageWidth - 10, currentY); 
                    doc.setLineWidth(0.3); doc.line(10, currentY + 1.2, pageWidth - 10, currentY + 1.2); 
                    
                    // --- JUDUL ---
                    currentY += 10;
                    doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
                    doc.text(`RENCANA PELAKSANAAN LAYANAN BIMBINGAN DAN KONSELING`, centerX, currentY, { align: 'center' });
                    currentY += 5; doc.text(`KONSELING KELOMPOK (KKP)`, centerX, currentY, { align: 'center' });
                    
                    // --- TABEL A. IDENTITAS ---
                    currentY += 8;
                    doc.autoTable({
                        startY: currentY,
                        showHead: 'firstPage', // PERBAIKAN: Mencegah tabel dobel
                        pageBreak: 'auto',
                        head: [[{ content: 'A. IDENTITAS KEGIATAN', colSpan: 3, styles: { fillColor: [230, 230, 230], fontStyle: 'bold', textColor: 0 } }]],
                        body: [
                            ['1', 'Nama Guru BK / Konselor', currentUser.nama || '-'],
                            ['2', 'Komponen Layanan', 'Layanan Responsif'],
                            ['3', 'Bidang Layanan', bidangLayanan],
                            ['4', 'Fungsi Layanan', 'Pengentasan dan Advokasi'],
                            ['5', 'Fokus Masalah', masalah],
                            ['6', 'Tahun Ajaran / Semester', `${item['Tahun_Ajar'] || s.tahun_ajar || '-'} / ${item['Semester'] || s.semester || '-'}`],
                            ['7', 'Klien / Anggota Kelompok', anggota],
                            ['8', 'Waktu / Tempat', `${waktu} di ${tempat}`],
                            ['9', 'Tanggal Pelaksanaan', tglCetak]
                        ],
                        theme: 'grid', styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                        columnStyles: { 0: { cellWidth: 10, halign: 'center' }, 1: { cellWidth: 55, fontStyle: 'bold' } },
                        margin: { left: 15, right: 15 }
                    });

                    // --- B. TUJUAN ---
                    doc.autoTable({
                        startY: doc.lastAutoTable.finalY + 3,
                        showHead: 'firstPage',
                        pageBreak: 'auto',
                        head: [[{ content: 'B. TUJUAN KONSELING', styles: { fillColor: [230, 230, 230], fontStyle: 'bold', textColor: 0 } }]],
                        body: [[tujuan]], theme: 'grid', styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 3, lineColor: 0, lineWidth: 0.1, textColor: 0 }, margin: { left: 15, right: 15 }
                    });

                    // --- C. PENDEKATAN & TEKNIK ---
                    doc.autoTable({
                        startY: doc.lastAutoTable.finalY + 3,
                        showHead: 'firstPage',
                        pageBreak: 'auto',
                        head: [[{ content: 'C. PENDEKATAN DAN TEKNIK KONSELING', styles: { fillColor: [230, 230, 230], fontStyle: 'bold', textColor: 0 } }]],
                        body: [[pendekatanTeknik]], theme: 'grid', styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 3, lineColor: 0, lineWidth: 0.1, textColor: 0 }, margin: { left: 15, right: 15 }
                    });

                    // --- D. TAHAP KEGIATAN ---
                    doc.autoTable({
                        startY: doc.lastAutoTable.finalY + 3,
                        showHead: 'firstPage',
                        pageBreak: 'auto',
                        head: [[{ content: 'D. TAHAP KEGIATAN KONSELING (SKENARIO)', colSpan: 2, styles: { fillColor: [230, 230, 230], fontStyle: 'bold', textColor: 0 } }]],
                        body: [
                            ['1. Tahap Pembentukan\n(Eksplorasi)', tahapAwal],
                            ['2. Tahap Transisi\n(Peralihan)', tahapPeralihan],
                            ['3. Tahap Kerja\n(Intervensi Inti)', tahapInti],
                            ['4. Tahap Terminasi\n(Pengakhiran)', tahapPenutup]
                        ],
                        theme: 'grid', styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 3, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                        columnStyles: { 0: { cellWidth: 40, fontStyle: 'bold', valign: 'top' } }, margin: { left: 15, right: 15 }
                    });

                    // --- E. EVALUASI ---
                    doc.autoTable({
                        startY: doc.lastAutoTable.finalY + 3,
                        showHead: 'firstPage',
                        pageBreak: 'auto',
                        head: [[{ content: 'E. EVALUASI DAN TINDAK LANJUT', colSpan: 2, styles: { fillColor: [230, 230, 230], fontStyle: 'bold', textColor: 0 } }]],
                        body: [ ['1. Evaluasi Proses', evalProses], ['2. Evaluasi Hasil', evalHasil] ],
                        theme: 'grid', styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 3, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                        columnStyles: { 0: { cellWidth: 40, fontStyle: 'bold', valign: 'top' } }, margin: { left: 15, right: 15 }
                    });

                    // --- TANDA TANGAN (HANYA GURU BK - TANPA QR CODE) ---
                    currentY = doc.lastAutoTable.finalY + 15;
                    if(currentY + 40 > doc.internal.pageSize.getHeight() - 20) { doc.addPage(); currentY = 20; }
                    
                    doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(11);
                    const kananX = centerX; 

                    doc.text(`${SUPERAPP_KOTA()}, ${window.tglCetak(tglCetak)}`, kananX, currentY, { align: 'center' });
                    doc.text("Guru Bimbingan dan Konseling", kananX, currentY + 5, { align: 'center' });
                    
                    currentY += 32;
                    doc.setFont(SUPERAPP_FONT, "bold"); 
                    doc.text(currentUser.nama || "Nama Guru BK", kananX, currentY, { align: 'center' });
                    
                    doc.setFont(SUPERAPP_FONT, "normal"); 
                    doc.text(`${SUPERAPP_NOID(currentUser.status_id, currentUser.nip || '-')}`, kananX, currentY + 5, { align: 'center' });

                    Swal.close();
                    try { window.open(URL.createObjectURL(doc.output('blob')), '_blank'); } catch (e) { doc.save(`RPL_KKP.pdf`); }
                } else { Swal.close(); tampilkanPesanErrorAI(res?.message); }
            } catch (err) { Swal.close(); tampilkanPesanErrorAI("Sirkuit AI terputus."); }
        }
        
        // --- FITUR DEWA: AI GENERATOR KONFERENSI KASUS (UPDATED: ANTI-OVERLAP, NO QRCODE, NO HARI, FIX TUJUAN) ---
        async function generateSkenario_Konferensi(id) {
            const item = activeDataList.find(x => x.ID_Unik === id);
            if(!item) return;

            Swal.fire({ title: 'Menyusun Skenario Konferensi...', html: 'AI sedang merancang peran setiap pihak yang terlibat dan instrumen evaluasinya.', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

            const kasus = item['Deskripsi_Kasus'] || 'Kasus belum dideskripsikan';
            const pihak = item['Pihak_Terlibat'] || 'Orang Tua dan Wali Kelas';
            const siswa = item['Nama_Siswa'] || 'Siswa';
            
            // Mengambil dinamis dari inputan baris data di database/sheet Anda
            const bidangLayanan = item['Bidang_Bimbingan'] || item['Bidang_Layanan'] || '-';
            const komponenLayanan = item['Komponen_Layanan'] || item['Komponen'] || '-';

            // PROMPT DIPERKETAT: Agar AI tidak merusak tag [TUJUAN]
            const promptSkenario = `
                TUGAS: Anda adalah Konselor Senior. Buatkan Skenario Pelaksanaan "Konferensi Kasus" untuk membahas kasus siswa bernama ${siswa}.
                - Deskripsi Kasus: ${kasus}
                - Pihak yang Diundang: ${pihak}
                - Bidang Layanan: ${bidangLayanan}
                - Komponen Layanan: ${komponenLayanan}

                INSTRUKSI PENTING: 
                Susun dalam bentuk poin-poin (a., b., c.). DILARANG menggunakan bullet.
                ANDA WAJIB MENGGUNAKAN TAG KURUNG SIKU BERIKUT TEPAT SEPERTI INI (DILARANG DIUBAH/DIBOLD/DITAMBAH TITIK DUA):
                
                [TUJUAN]
                a. (tujuan 1 pertemuan ini untuk apa...)
                b. (tujuan 2 pertemuan ini untuk apa...)
                c. (tujuan 3 pertemuan ini untuk apa...)
                
                [SUSUNAN_ACARA]
                a. Pembukaan oleh ${SUPERAPP_PIMPINAN(metaData.sekolah)} / Guru BK.
                b. Penyajian data objektif oleh Guru BK mengenai kasus ${siswa}.
                c. Tanggapan dari ${pihak}.
                d. (tahap curah pendapat mencari solusi...)
                e. Penyimpulan komitmen bersama.
                
                [PERAN_PIHAK]
                a. Guru BK: (tugasnya apa di rapat ini...)
                b. Wali Kelas / Guru Mapel: (tugasnya apa...)
                c. Orang Tua / Wali: (harapan yang ingin digali dari orang tua...)
                d. Kesiswaan / ${SUPERAPP_PIMPINAN(metaData.sekolah)} : (Tugasnya apa...)

                [EVALUASI_PROSES]
                (analisis AI terhadap kolaborasi dan antusiasme pihak yang hadir...)

                [EVALUASI_HASIL]
                (analisis AI terhadap dampak/komitmen dari hasil rapat untuk perubahan siswa...)
            `;

            try {
                const res = await apiCall({ action: 'askAI', prompt: promptSkenario, targetField: 'Konferensi' }, 'POST', { action: 'askAI', prompt: promptSkenario, targetField: 'Konferensi' });
                if(res && res.status === 'success') {
                    const aiText = res.data;
                    const tujuan = (aiText.match(/\[TUJUAN\]([\s\S]*?)\[SUSUNAN_ACARA\]/i) || [])[1]?.trim() || "-";
                    const acara = (aiText.match(/\[SUSUNAN_ACARA\]([\s\S]*?)\[PERAN_PIHAK\]/i) || [])[1]?.trim() || "-";
                    const peran = (aiText.match(/\[PERAN_PIHAK\]([\s\S]*?)\[EVALUASI_PROSES\]/i) || [])[1]?.trim() || "-";
                    const evalProses = (aiText.match(/\[EVALUASI_PROSES\]([\s\S]*?)\[EVALUASI_HASIL\]/i) || [])[1]?.trim() || "-";
                    const evalHasil = (aiText.match(/\[EVALUASI_HASIL\]([\s\S]*?)$/i) || [])[1]?.trim() || "-";

                    const { jsPDF } = window.jspdf;
                    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [215.9, 330.2] });
                    const s = metaData.sekolah || {};
                    const pageWidth = doc.internal.pageSize.getWidth();
                    const centerX = pageWidth / 2;

                    // Format Tanggal TTD murni Tanggal Bulan Tahun tanpa hari
                    const tglMentah = getItemDate(item);
                    const tglCetak = tglMentah ? new Date(tglMentah).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-';

                    // -- 1. KOP SURAT LENGKAP --
                    doc.setFont(SUPERAPP_FONT, "normal");
                    const urlKiri = s.logo_kiri || s.logo_url || ""; 
                    const urlKanan = s.logo_kanan || ""; 
                    if (urlKiri) { const imgData = await getBase64FromUrl(urlKiri); if (imgData) doc.addImage(imgData, 'PNG', 10, 10, 25, 25); }
                    if (urlKanan) { const imgData2 = await getBase64FromUrl(urlKanan); if (imgData2) doc.addImage(imgData2, 'PNG', pageWidth - 35, 10, 25, 25); }

                    let currentY = 15;
                    currentY = window.SUPERAPP_KOP(doc, s, centerX);
                    doc.setLineWidth(0.8); doc.line(10, currentY, pageWidth - 10, currentY); 
                    doc.setLineWidth(0.3); doc.line(10, currentY + 1.2, pageWidth - 10, currentY + 1.2); 

                    // -- 2. JUDUL DOKUMEN --
                    currentY += 10;
                    doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
                    doc.text(`RENCANA PELAKSANAAN KONFERENSI KASUS`, centerX, currentY, { align: 'center' });
                    
                    currentY += 8;
                    // PERBAIKAN: Mengganti 'first' menjadi 'firstPage' agar kolom judul kembali muncul
                    doc.autoTable({
                        startY: currentY,
                        showHead: 'firstPage',
                        pageBreak: 'auto',
                        head: [[{ content: 'A. IDENTITAS KONFERENSI', colSpan: 3, styles: { fillColor: [230, 230, 230], fontStyle: 'bold', textColor: 0 } }]],
                        body: [
                            ['1', 'Nama Guru BK', currentUser.nama || '-'],
                            ['2', 'Komponen Layanan', komponenLayanan],
                            ['3', 'Bidang Layanan', bidangLayanan],
                            ['4', 'Tahun Ajaran / Semester', `${item['Tahun_Ajar'] || s.tahun_ajar || '-'} / ${item['Semester'] || s.semester || '-'}`],
                            ['5', 'Kasus yang Dibahas', kasus],
                            ['6', 'Nama Siswa (Kasus)', `${siswa} (Kelas ${item['Kelas'] || '-'})`],
                            ['7', 'Pihak Terlibat', pihak],
                            ['8', 'Waktu / Tempat', `${item['Durasi'] || '1x45 Menit'} di ${item['Tempat_Pertemuan'] || 'Ruang Rapat / BK'}`],
                            ['9', 'Tanggal Pelaksanaan', tglCetak]
                        ],
                        theme: 'grid', styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 2.5, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                        columnStyles: { 0: { cellWidth: 10, halign: 'center' }, 1: { cellWidth: 50, fontStyle: 'bold' } }, margin: { left: 15, right: 15 }
                    });

                    doc.autoTable({
                        startY: doc.lastAutoTable.finalY + 3,
                        showHead: 'firstPage',
                        pageBreak: 'auto',
                        head: [[{ content: 'B. TUJUAN KONFERENSI', styles: { fillColor: [230, 230, 230], fontStyle: 'bold', textColor: 0 } }]],
                        body: [[tujuan]], theme: 'grid', styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 3, lineColor: 0, lineWidth: 0.1, textColor: 0 }, margin: { left: 15, right: 15 }
                    });

                    doc.autoTable({
                        startY: doc.lastAutoTable.finalY + 3,
                        showHead: 'firstPage',
                        pageBreak: 'auto',
                        head: [[{ content: 'C. SUSUNAN ACARA & PERAN PIHAK', colSpan: 2, styles: { fillColor: [230, 230, 230], fontStyle: 'bold', textColor: 0 } }]],
                        body: [ ['Susunan Acara', acara], ['Peran Pihak Terlibat', peran] ],
                        theme: 'grid', styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 3, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                        columnStyles: { 0: { cellWidth: 40, fontStyle: 'bold', valign: 'top' } }, margin: { left: 15, right: 15 }
                    });

                    doc.autoTable({
                        startY: doc.lastAutoTable.finalY + 3,
                        showHead: 'firstPage',
                        pageBreak: 'auto',
                        head: [[{ content: 'D. EVALUASI DAN TINDAK LANJUT', colSpan: 2, styles: { fillColor: [230, 230, 230], fontStyle: 'bold', textColor: 0 } }]],
                        body: [ ['Evaluasi Proses', evalProses], ['Evaluasi Hasil', evalHasil] ],
                        theme: 'grid', styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 3, lineColor: 0, lineWidth: 0.1, textColor: 0 },
                        columnStyles: { 0: { cellWidth: 40, fontStyle: 'bold', valign: 'top' } }, margin: { left: 15, right: 15 }
                    });

                    // --- RESTRUKTURISASI TANDA TANGAN: KONFERENSI KASUS (SEJAJAR, TANPA QRCODE) ---
                    currentY = doc.lastAutoTable.finalY + 15;
                    if(currentY + 40 > doc.internal.pageSize.getHeight() - 20) { doc.addPage(); currentY = 20; }

                    doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(11);

                    const kananX = centerX; // hanya Guru BK, di tengah

                    doc.text(`${SUPERAPP_KOTA()}, ${window.tglCetak(tglCetak)}`, kananX, currentY, { align: 'center' });
                    doc.text("Guru Bimbingan dan Konseling", kananX, currentY + 5, { align: 'center' });

                    currentY += 32;
                    doc.setFont(SUPERAPP_FONT, "bold");
                    doc.text(currentUser.nama || "Nama Guru BK", kananX, currentY, { align: 'center' });
                    doc.setFont(SUPERAPP_FONT, "normal");
                    doc.text(`${SUPERAPP_NOID(currentUser.status_id, currentUser.nip || '-')}`, kananX, currentY + 5, { align: 'center' });

                    Swal.close();
                    try { window.open(URL.createObjectURL(doc.output('blob')), '_blank'); } catch (e) { doc.save(`Konferensi_${siswa}.pdf`); }
                } else { Swal.close(); tampilkanPesanErrorAI(res?.message); }
            } catch (err) { Swal.close(); tampilkanPesanErrorAI("Sirkuit AI terputus."); }
        }
		
		// --- FUNGSI PENJINAK ERROR AI KHUSUS SIAP-BK ---
        function tampilkanPesanErrorAI(errorMessage) {
            let title = "🤖 AI Sedang Gangguan";
            let text = "Maaf, sirkuit AI sedang terputus atau ada gangguan jaringan.";
            let icon = "error";
            let color = "#ef4444"; // Merah

            // Cek apakah error karena Kuota Habis (Terlalu cepat klik)
            if (errorMessage && errorMessage.includes("Quota exceeded")) {
                title = "☕ AI Butuh Istirahat";
                text = "Wah, Bapak/Ibu terlalu bersemangat memberi perintah! Jatah gratis dari Google untuk menit ini sudah habis. <br><br><b>Tarik napas dulu 1 menit</b>, lalu silakan klik tombolnya lagi ya.";
                icon = "warning";
                color = "#f59e0b"; // Kuning
            } 
            // Cek apakah error karena Server Google sedang sibuk
            else if (errorMessage && errorMessage.includes("high demand")) {
                title = "🚀 Server Global Penuh";
                text = "Server AI Google sedang melayani jutaan antrean dari seluruh dunia. <br><br><b>Tunggu sekitar 10 detik</b>, lalu coba klik lagi ya!";
                icon = "info";
                color = "#3b82f6"; // Biru
            } 
            // Error lainnya
            else if (errorMessage) {
                text = errorMessage;
            }

            // Tampilkan Alert Keren
            Swal.fire({
                icon: icon,
                iconColor: color,
                title: `<span class="text-xl font-bold dark:text-white text-slate-800">${title}</span>`,
                html: `<p class="text-sm text-slate-500 dark:text-slate-400 mt-2">${text}</p>`,
                confirmButtonText: '<i class="fa-solid fa-thumbs-up mr-2"></i>Baik, Saya Paham',
                buttonsStyling: false,
                customClass: { 
                    popup: 'rounded-[2rem] border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl shadow-2xl',
                    confirmButton: 'px-6 py-2.5 bg-slate-800 dark:bg-slate-700 text-white font-bold rounded-xl shadow-md mt-4 hover:-translate-y-1 transition-transform btn-press'
                }
            });
        }
		
		// =========================================================================
        // FITUR PREMIUM: REKAM JEJAK LAYANAN SISWA (BUKU PRIBADI DIGITAL)
        // =========================================================================

        function openBukuPribadi() {
            if(!cachedAllServices || !metaData || !metaData.siswa) {
                Swal.fire("Data Belum Siap", "Tunggu sistem memuat data sebentar lagi...", "info");
                return;
            }

            // Buat datalist dari database siswa agar auto-complete
            let datalistOptions = metaData.siswa.map(s => `<option value="${escapeHtml(Siswa.label(s))}">`).join('');

            Swal.fire({
                title: '<span class="text-blue-600 font-black">REKAM JEJAK LAYANAN SISWA</span>',
                html: `
                    <p class="text-sm text-slate-500 mb-4">Lacak riwayat pembinaan siswa lintas layanan.</p>
                    <div class="mb-3 text-left">
                        <label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Tahun Ajaran</label>
                        <select id="input-tahun-360" class="w-full p-3 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none cursor-pointer">
                            <option value="Semua">-- Semua Tahun Ajaran --</option>
                            ${(metaData.tahunAjar || []).map(t => `<option value="${t}" ${t === (metaData.sekolah?.tahun_ajar || '') ? 'selected' : ''}>${t}</option>`).join('')}
                        </select>
                    </div>
                    <div class="text-left">
                        <label class="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Nama Siswa</label>
                        <input list="siswa-list-360" id="input-siswa-360" class="w-full p-4 border-2 border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:border-blue-500 bg-white dark:bg-slate-800 dark:text-white text-left font-semibold shadow-inner outline-none" placeholder="🔍 Ketik nama siswa...">
                        <datalist id="siswa-list-360">
                            ${datalistOptions}
                        </datalist>
                    </div>
                `,
                showCancelButton: true,
                confirmButtonText: '<i class="fa-solid fa-radar text-white mr-2"></i> Lacak Riwayat',
                cancelButtonText: 'Batal',
                customClass: {
                    confirmButton: 'px-6 py-3 bg-blue-600 text-white font-bold rounded-xl shadow hover:bg-blue-700 mx-2',
                    cancelButton: 'px-6 py-3 bg-slate-200 text-slate-700 font-bold rounded-xl hover:bg-slate-300 mx-2'
                },
                buttonsStyling: false,
                preConfirm: () => {
                    const val = document.getElementById('input-siswa-360').value;
                    const tahun = document.getElementById('input-tahun-360').value;
                    if(!val) Swal.showValidationMessage("Ketik nama siswa terlebih dahulu!");
                    const siswa = Siswa.dariLabel(val);
                    if(val && !siswa) Swal.showValidationMessage("Pilih siswa dari daftar (cek kelas dan NISN).");
                    return { siswa: siswa, tahunAjar: tahun };
                }
            }).then((res) => {
                if(res.isConfirmed) processBukuPribadi(res.value.siswa, res.value.tahunAjar);
            });
        }

        function processBukuPribadi(siswa, tahunAjar = 'Semua') {
            const studentName = siswa.nama;
            Swal.fire({ title: 'Melacak Data...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
            
            let history = [];
            const searchName = studentName.toLowerCase();

            // Label warna agar timeline estetik
            const uiConfig = {
                '7_Layanan_Individu': { title: 'Konseling Individu', dot: 'bg-blue-500', badge: 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300', icon: 'fa-user' },
                '8_Layanan_Kelompok': { title: 'Konseling Kelompok', dot: 'bg-indigo-500', badge: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300', icon: 'fa-users' },
                '9_Bimbingan_Kelompok': { title: 'Bim. Kelompok', dot: 'bg-purple-500', badge: 'bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300', icon: 'fa-people-group' },
                '10_Konsultasi': { title: 'Konsultasi', dot: 'bg-teal-500', badge: 'bg-teal-100 text-teal-700 dark:bg-teal-900/50 dark:text-teal-300', icon: 'fa-comments' },
                '11_Layanan_Klasikal': { title: 'Bim. Klasikal', dot: 'bg-emerald-500', badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300', icon: 'fa-chalkboard-user' },
                '12_Konferensi_Kasus': { title: 'Konferensi Kasus', dot: 'bg-orange-500', badge: 'bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300', icon: 'fa-handshake-angle' },
                '13_Alih_Tangan_Kasus': { title: 'Alih Tangan Kasus', dot: 'bg-red-500', badge: 'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300', icon: 'fa-truck-medical' },
                '14_Mediasi': { title: 'Mediasi', dot: 'bg-amber-500', badge: 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300', icon: 'fa-scale-balanced' },
                '15_Advokasi': { title: 'Advokasi', dot: 'bg-cyan-500', badge: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/50 dark:text-cyan-300', icon: 'fa-shield-halved' },
                '16_Dukungan_Sistem': { title: 'Dukungan Sistem', dot: 'bg-slate-500', badge: 'bg-slate-100 text-slate-700 dark:bg-slate-900/50 dark:text-slate-300', icon: 'fa-server' },
				'18_Kunjungan_Rumah': { title: 'Kunjungan Rumah', dot: 'bg-rose-500', badge: 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300', icon: 'fa-house-chimney-user' },
				'19_Catatan_Pelanggaran': { title: 'Pelanggaran', dot: 'bg-red-600', badge: 'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300', icon: 'fa-triangle-exclamation' },
				'20_Catatan_Prestasi': { title: 'Prestasi', dot: 'bg-emerald-600', badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300', icon: 'fa-medal' },
				'21_Layanan_Kolaborasi': { title: 'Layanan Kolaborasi', dot: 'bg-fuchsia-500', badge: 'bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-900/50 dark:text-fuchsia-300', icon: 'fa-hands-holding-circle' },
				'22_Layanan_Lintas_Kelas': { title: 'Layanan Lintas Kelas', dot: 'bg-sky-500', badge: 'bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300', icon: 'fa-users-viewfinder' }

            };

            // Menyelam ke 10 layanan mencari nama siswa
            for (const [sheet, data] of Object.entries(cachedAllServices)) {
				data.forEach(item => {
					// Filter tahun ajaran
					if (tahunAjar !== 'Semua' && item['Tahun_Ajar'] !== tahunAjar) return;

					const cocok = Siswa.ada(item, siswa);
					if (cocok) {
						
						const dateVal = item['Tanggal_Layanan'] || item['Tanggal'] || item['Tanggal_Kegiatan'];
						const jenis = Siswa.jenis(item, cocok, (uiConfig[sheet] || {}).title || sheet);
						history.push({
							...item,
							_type: { label: jenis }, _date: dateVal || '0000-00-00', ortu: cocok.ortu,
							sheet: sheet,
							date: dateVal ? new Date(dateVal) : new Date(0),
							dateStr: formatTanggalIndo(dateVal) || '-',
							// Deteksi Topik dari layanan baru
							topic: item['Uraian_Topik'] || item['Topik_Layanan'] || item['Identifikasi_Masalah'] || item['Pokok_Masalah'] || 
							   item['Deskripsi_Kasus'] || item['Deskripsi_Peristiwa'] || item['Tujuan_Kunjungan'] || 
							   item['Bentuk_Pelanggaran'] || item['Nama_Prestasi'] || item['Topik_Bahasan'] || '-',
						// Deteksi Hasil dari layanan baru dan Konsultasi
						result: item['Hasil_Konsultasi'] || item['Hasil'] || item['Hasil_Kesepakatan'] || item['Hasil_Keputusan'] || 
								item['Hasil_Advokasi'] || item['Kesepakatan'] || item['Tindak_Lanjut'] || 
								item['Penyelenggara'] || '-'
					});
					}
				});
			}

            // Urutkan dari Terkini ke Terlama (Descending)
            history.sort((a, b) => b.date - a.date);

            // --- AMBIL DATA PROFIL SISWA DARI DATABASE ---
            let profil = { nisn: '-', kelas: '-', jk: '-' };
            if (metaData && metaData.siswa) {
                const dataSiswa = siswa;
                if (dataSiswa) {
                    profil.nisn = dataSiswa.nisn || '-';
                    profil.kelas = dataSiswa.kelas || '-';
                    profil.jk = dataSiswa.kelamin || '-';
                }
            }
            let avatarIcon = profil.jk.toUpperCase().includes('P') ? 'fa-person-dress' : 'fa-person';

            // --- RANCANG VISUAL HTML ---
            let htmlContent = `<div class="text-left mt-2 max-h-[75vh] overflow-y-auto pr-2 custom-scrollbar">`;
            
            if (history.length === 0) {
                htmlContent += `
                    <div class="text-center p-10 text-slate-500">
                        <i class="fa-solid fa-folder-open text-7xl mb-5 text-slate-200 dark:text-slate-700"></i>
                        <p class="text-xl font-bold">Data Bersih!</p>
                        <p class="text-md mt-2">Belum ada rekam jejak pembinaan untuk <b>${studentName}</b>.</p>
                    </div>`;
            } else {
                // KARTU PROFIL ELEGAN
                htmlContent += `
                    <div class="bg-gradient-to-br from-blue-600 to-indigo-800 rounded-3xl p-6 md:p-8 mb-8 shadow-2xl shadow-blue-500/20 text-white relative overflow-hidden flex flex-col md:flex-row items-center gap-6">
                        <div class="absolute -right-10 -bottom-10 opacity-10 transform rotate-12 transition-transform hover:rotate-0 duration-500"><i class="fa-solid fa-id-badge text-[12rem]"></i></div>
                        
                        <div class="w-24 h-24 bg-white/10 backdrop-blur-md rounded-full flex justify-center items-center text-5xl shrink-0 border-4 border-white/30 shadow-inner z-10">
                            <i class="fa-solid ${avatarIcon}"></i>
                        </div>
                        
                        <div class="relative z-10 text-center md:text-left">
                            <h2 class="text-2xl md:text-3xl font-black tracking-wide leading-tight uppercase drop-shadow-lg mb-3">${studentName}</h2>
                            <div class="flex flex-wrap justify-center md:justify-start gap-3 text-xs font-bold tracking-wider">
                                <span class="bg-white/20 px-3 py-1.5 rounded-lg backdrop-blur-sm border border-white/10 shadow-sm"><i class="fa-solid fa-graduation-cap mr-1"></i> Kelas ${profil.kelas}</span>
                                <span class="bg-white/20 px-3 py-1.5 rounded-lg backdrop-blur-sm border border-white/10 shadow-sm"><i class="fa-solid fa-venus-mars mr-1"></i> ${profil.jk}</span>
                                <span class="bg-white/20 px-3 py-1.5 rounded-lg backdrop-blur-sm border border-white/10 shadow-sm"><i class="fa-solid fa-id-card mr-1"></i> NISN: ${profil.nisn}</span>
                                <span class="bg-yellow-400/90 text-yellow-900 px-3 py-1.5 rounded-lg backdrop-blur-sm border border-yellow-300 shadow-sm"><i class="fa-solid fa-fire mr-1"></i> ${history.length} Laporan</span>${Siswa.ringkas(history) ? `<span class="bg-white/20 px-3 py-1.5 rounded-lg">${Siswa.ringkas(history)}</span>` : ''}
                            </div>
                        </div>
                    </div>

                    <div class="sticky top-0 z-10 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md pb-4 mb-5 border-b-2 border-slate-100 dark:border-slate-800">
                        <h3 class="font-black text-slate-700 dark:text-slate-200 text-lg tracking-wide uppercase"><i class="fa-solid fa-clock-rotate-left text-blue-500 mr-2"></i> Timeline Riwayat Pembinaan</h3>
                    </div>
                    
                    <div class="relative border-l-4 border-slate-200 dark:border-slate-700 ml-6 space-y-8 pb-8">`;
                
                // TIMELINE ITERATION
                history.forEach(h => {
                    const dasar = uiConfig[h.sheet] || uiConfig['16_Dukungan_Sistem'];
                    const ui = h.Status_Konsulti ? { ...dasar, title: (h.ortu ? '👪 ' : '👤 ') + escapeHtml(h._type.label), badge: Siswa.warna(h) } : dasar;
                    htmlContent += `
                        <div class="relative pl-8 group">
                            <div class="absolute -left-[14px] top-1.5 w-6 h-6 ${ui.dot} rounded-full border-4 border-white dark:border-slate-900 shadow-md group-hover:scale-125 transition-transform"></div>
                            <div class="bg-slate-50 dark:bg-slate-800/60 p-5 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 hover:border-blue-400 hover:shadow-md transition-all">
                                <div class="flex flex-col md:flex-row md:justify-between md:items-center mb-4 gap-2">
                                    <span class="text-xs font-bold px-3 py-1.5 ${ui.badge} rounded-lg self-start border"><i class="fa-solid ${ui.icon} mr-1.5"></i> ${ui.title}</span>
                                    <span class="text-sm text-slate-500 dark:text-slate-400 font-bold flex items-center gap-1.5"><i class="fa-regular fa-calendar-check text-blue-500"></i> ${h.dateStr}</span>
                                </div>
                                <div class="mb-4">
                                    <p class="text-[11px] font-black uppercase text-slate-400 tracking-wider mb-1">Topik / Masalah Siswa</p>
                                    <p class="text-sm md:text-base text-slate-700 dark:text-slate-200 leading-relaxed font-semibold">${h.topic}</p>
                                </div>
                                <div class="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-inner">
                                    <p class="text-[11px] font-black uppercase text-slate-400 tracking-wider mb-1 text-blue-600 dark:text-blue-400">Hasil / Tindak Lanjut</p>
                                    <p class="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">${h.result}</p>
                                </div>
                            </div>
                        </div>`;
                });
                htmlContent += `</div>`;
            }
            htmlContent += `</div>`;

            // PERBESAR UKURAN POPUP DI SINI (width: '850px')
            Swal.fire({
                html: htmlContent,
                showCloseButton: true,
                showConfirmButton: history.length > 0,
                confirmButtonText: '<i class="fa-solid fa-file-pdf mr-2"></i> Cetak PDF',
                confirmButtonColor: '#7c3aed',
                width: '850px',
                customClass: {
                    popup: 'rounded-[2.5rem] bg-white dark:bg-slate-900 shadow-2xl border border-slate-200 dark:border-slate-800 p-2 md:p-6'
                }
            }).then(result => {
                if (result.isConfirmed) printStudentProfile(history, studentName, tahunAjar, siswa);
            });
        }
		
		function showDeveloperProfile() {
			Swal.fire({
				title: '<span class="text-blue-600 dark:text-blue-400 text-lg">SIAP BK | PRO</span>',
				html: `
					<div class="mt-4">
						<!-- Bagian Profil: Foto, Nama, dan Jabatan (Tengah) -->
						<div class="flex flex-col items-center mb-6 text-center">
							<img src="https://drive.google.com/thumbnail?id=1ZFIfyZeLeNJQ-kHG6VSrpKSA_e_GgYYg" alt="Foto Profil" class="w-20 h-20 rounded-full shadow-lg mb-3 border-4 border-white dark:border-slate-700 object-cover">
							<h3 class="text-lg font-bold text-slate-800 dark:text-white mb-1">Muhammad Hasratul</h3>
							<p class="text-[10px] bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 px-3 py-1 rounded-full font-bold uppercase tracking-wider inline-block">
								Developer & Founder
							</p>
						</div>
						
						<div class="space-y-5 text-sm bg-slate-50 dark:bg-slate-800/50 p-6 rounded-2xl border border-slate-100 dark:border-slate-700">
    
							<div class="flex flex-col items-center text-center gap-1">
								<div class="w-8 h-8 flex items-center justify-center bg-blue-100 dark:bg-blue-900/30 rounded-full mb-1">
									<i class="fa-solid fa-id-card text-blue-500"></i>
								</div>
								<p class="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Tempat, Tanggal Lahir</p>
								<p class="font-medium text-slate-700 dark:text-slate-200">Bone, 21 Maret 1991</p>
							</div>

							<hr class="border-slate-200 dark:border-slate-700 w-1/2 mx-auto">

							<div class="flex flex-col items-center text-center gap-1">
								<div class="w-8 h-8 flex items-center justify-center bg-blue-100 dark:bg-blue-900/30 rounded-full mb-1">
									<i class="fa-solid fa-location-dot text-blue-500"></i>
								</div>
								<p class="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Domisili</p>
								<p class="font-medium text-slate-700 dark:text-slate-200">Makassar, Sulawesi Selatan</p>
							</div>

							<hr class="border-slate-200 dark:border-slate-700 w-1/2 mx-auto">

							<div class="flex flex-col items-center text-center gap-1">
								<div class="w-8 h-8 flex items-center justify-center bg-blue-100 dark:bg-blue-900/30 rounded-full mb-1">
									<i class="fa-solid fa-building-columns text-blue-500"></i>
								</div>
								<p class="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Instansi</p>
								<p class="font-medium text-slate-700 dark:text-slate-200">UPTD SPF SMP Negeri 16 Makassar</p>
							</div>

						</div>

						<div class="mt-6 grid grid-cols-2 gap-3">
							<a href="https://wa.me/6285259259767" target="_blank" class="flex items-center justify-center gap-2 bg-green-500 hover:bg-green-600 text-white py-3 rounded-xl text-xs font-bold transition-all shadow-lg shadow-green-500/20">
								<i class="fa-brands fa-whatsapp text-lg"></i> WhatsApp
							</a>
							<a href="mailto:mappaguruonline01@gmail.com" class="flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-xl text-xs font-bold transition-all shadow-lg shadow-blue-500/20">
								<i class="fa-solid fa-envelope text-lg"></i> Email
							</a>
						</div>
					</div>
				`,
				showConfirmButton: false,
				showCloseButton: true,
				background: document.documentElement.classList.contains('dark') ? '#0f172a' : '#ffffff',
				customClass: {
					popup: 'rounded-[2.5rem] border-none shadow-2xl'
				}
			});
		}
		
		// ==========================================
        // FITUR CETAK BUKU SISWA (PROFIL PROFESIONAL)
        // ==========================================

        // 1. Fungsi Membuka Modal (Sekarang otomatis mengisi daftar nama siswa)
		function openModalBukuSiswa() {
			// ISIAN CHECKBOX TAHUN AJARAN
			const listOptions = document.getElementById('listTahunAjarBukuOptions');
			const checkSemua = document.getElementById('checkSemuaTahunAjarBuku');
			if (listOptions && metaData.tahunAjar) {
				listOptions.innerHTML = metaData.tahunAjar.map(t => `
					<label class="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200 cursor-pointer">
						<input type="checkbox" class="check-tahun-ajar-buku w-4 h-4 rounded accent-indigo-600" value="${t}" onchange="handleCheckTahunAjarBuku(this)">
						<span>${t}</span>
					</label>
				`).join('');
			}
			// Default: centang "Semua Tahun Ajaran"
			if (checkSemua) checkSemua.checked = true;

			// Isi datalist siswa agar muncul saat diketik
			const datalist = document.getElementById('siswaListBuku');
			if (metaData && metaData.siswa) {
				datalist.innerHTML = metaData.siswa.map(s => `<option value="${escapeHtml(Siswa.label(s))}">`).join('');
			}

			document.getElementById('modalBukuSiswa').classList.remove('hidden');
			setTimeout(() => {
				document.getElementById('modalBukuSiswaContent').classList.remove('scale-95', 'opacity-0');
			}, 10);
		}

		// Saat "Semua Tahun Ajaran" dicentang -> uncheck semua checkbox tahun ajaran spesifik
		function handleCheckSemuaTahunAjarBuku(checkbox) {
			if (checkbox.checked) {
				document.querySelectorAll('.check-tahun-ajar-buku').forEach(cb => cb.checked = false);
			}
		}

		// Saat salah satu tahun ajaran spesifik dicentang -> uncheck "Semua Tahun Ajaran"
		function handleCheckTahunAjarBuku(checkbox) {
			if (checkbox.checked) {
				const checkSemua = document.getElementById('checkSemuaTahunAjarBuku');
				if (checkSemua) checkSemua.checked = false;
			}
		}
		
		// Fungsi Menutup Modal (Ini yang terhapus sebelumnya)
        function closeModalBukuSiswa() {
            document.getElementById('modalBukuSiswaContent').classList.add('scale-95', 'opacity-0');
            setTimeout(() => {
                document.getElementById('modalBukuSiswa').classList.add('hidden');
                document.getElementById('inputCetakBukuSiswa').value = ''; // Reset input
            }, 300);
        }
		
		// ==========================================
		// FITUR CETAK LAPORAN KELAS
		// =========================================================================
		// PUSTAKA GRAFIK RINGKASAN (dipakai Laporan Pelanggaran, Prestasi, dan Jurnal)
		// Semua fungsi menggambar vektor dan mengembalikan tinggi yang dipakai (mm).
		// =========================================================================
		const BKG_NAVY = [15, 30, 50], BKG_BIRU = [128, 160, 196], BKG_ABU = [232, 235, 240], BKG_REDUP = [100, 100, 100];
		function bkgTeks(doc, tx, x, y, o = {}) {
			doc.setFont(SUPERAPP_FONT, o.tebal ? 'bold' : 'normal'); doc.setFontSize(o.ukuran || 9);
			doc.setTextColor(...(o.warna || BKG_NAVY)); doc.text(String(tx), x, y, { align: o.rata || 'left' });
		}
		function bkgSumbu(maksData) {
			const langkah = maksData <= 8 ? 2 : (maksData <= 20 ? 5 : (maksData <= 50 ? 10 : (maksData <= 200 ? 25 : 100)));
			return { langkah, maks: Math.max(langkah, Math.ceil(maksData / langkah) * langkah) };
		}
		function bkgReset(doc) { doc.setTextColor(0, 0, 0); doc.setDrawColor(0, 0, 0); doc.setLineWidth(0.1); }
		// data tanggal -> [[label bulan, jumlah]] berurutan menurut waktu
		function bkgBulan(daftarTanggal) {
			const NAMA = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
			const hitung = {};
			(daftarTanggal || []).forEach(tg => {
				const d = new Date(tg); if (!tg || isNaN(d)) return;
				const k = d.getFullYear() * 100 + d.getMonth(); hitung[k] = (hitung[k] || 0) + 1;
			});
			return Object.keys(hitung).map(Number).sort((a, b) => a - b).map(k => [`${NAMA[k % 100]} ${String(Math.floor(k / 100)).slice(2)}`, hitung[k]]);
		}
		function bkgKartu(doc, x, y, w, kartu) {
			const jarak = 4, lebar = (w - jarak * (kartu.length - 1)) / kartu.length;
			kartu.forEach((k, n) => {
				const kx = x + n * (lebar + jarak);
				doc.setFillColor(...BKG_ABU); doc.rect(kx, y, lebar, 20, 'F');
				doc.setFillColor(...BKG_NAVY); doc.rect(kx, y, lebar, 1.2, 'F');
				bkgTeks(doc, k[1], kx + lebar / 2, y + 11.5, { tebal: true, ukuran: 16, rata: 'center' });
				bkgTeks(doc, k[0], kx + lebar / 2, y + 17, { ukuran: 8, warna: BKG_REDUP, rata: 'center' });
			});
			bkgReset(doc); return 28;
		}
		function bkgBatangH(doc, x, y, w, judul, data) {
			const tBaris = 6.5;
			bkgTeks(doc, judul, x, y, { tebal: true, ukuran: 11 }); y += 5;
			if (!data.length) { bkgTeks(doc, 'Belum ada data', x, y + 4, { ukuran: 9, warna: BKG_REDUP }); bkgReset(doc); return 15; }
			doc.setFont(SUPERAPP_FONT, 'normal'); doc.setFontSize(8);
			const lblW = Math.min(w * 0.42, Math.max(...data.map(d => doc.getTextWidth(String(d[0])))) + 2);
			const maks = Math.max(...data.map(d => d[1]), 1), area = w - lblW - 14;
			let yy = y;
			data.forEach(d => {
				doc.setFont(SUPERAPP_FONT, 'normal'); doc.setFontSize(8);
				const label = doc.splitTextToSize(String(d[0]), lblW - 1);
				const tinggi = Math.max(tBaris, label.length * 3.4 + 2), geser = (tinggi - tBaris) / 2;
				label.forEach((l, n) => bkgTeks(doc, l, x + lblW - 1, yy + 4 + n * 3.4, { ukuran: 8, rata: 'right' }));
				const bw = Math.max((d[1] / maks) * area, d[1] > 0 ? 0.8 : 0);
				doc.setFillColor(...BKG_NAVY); doc.rect(x + lblW + 1, yy + geser + 0.8, bw, 4.4, 'F');
				bkgTeks(doc, d[1], x + lblW + bw + 3, yy + geser + 4, { tebal: true, ukuran: 8 });
				yy += tinggi;
			});
			bkgReset(doc); return 5 + (yy - y) + 4;
		}
		function bkgBatangV(doc, x, y, w, h, judul, data) {
			bkgTeks(doc, judul, x, y, { tebal: true, ukuran: 11 }); y += 5;
			if (!data.length) { bkgTeks(doc, 'Belum ada data', x, y + 4, { ukuran: 9, warna: BKG_REDUP }); bkgReset(doc); return 15; }
			const sb = bkgSumbu(Math.max(...data.map(d => d[1]), 1)), xp = x + 8, wp = w - 8, yDasar = y + 4 + h;
			doc.setDrawColor(210, 214, 220); doc.setLineWidth(0.15);
			for (let v = 0; v <= sb.maks; v += sb.langkah) {
				const yy = yDasar - (v / sb.maks) * h; doc.line(xp, yy, x + w, yy);
				bkgTeks(doc, v, xp - 2, yy + 1, { ukuran: 7, warna: BKG_REDUP, rata: 'right' });
			}
			const slot = wp / data.length, lb = Math.min(slot * 0.62, 14), uk = slot < 9 ? 6 : 7;
			data.forEach((d, n) => {
				const bx = xp + n * slot + (slot - lb) / 2, th = (d[1] / sb.maks) * h;
				if (th > 0) { doc.setFillColor(...BKG_NAVY); doc.rect(bx, yDasar - th, lb, th, 'F'); }
				bkgTeks(doc, d[1], bx + lb / 2, yDasar - th - 1.5, { tebal: true, ukuran: uk + 1, rata: 'center' });
				bkgTeks(doc, d[0], bx + lb / 2, yDasar + 4.5, { ukuran: uk, rata: 'center' });
			});
			doc.setDrawColor(...BKG_NAVY); doc.setLineWidth(0.3); doc.line(xp, yDasar, x + w, yDasar);
			bkgReset(doc); return 5 + 4 + h + 10;
		}
		function bkgKelompok(doc, x, y, w, h, judul, data, namaA, namaB) {
			bkgTeks(doc, judul, x, y, { tebal: true, ukuran: 11 }); y += 5;
			if (!data.length) { bkgTeks(doc, 'Belum ada data', x, y + 4, { ukuran: 9, warna: BKG_REDUP }); bkgReset(doc); return 15; }
			const sb = bkgSumbu(Math.max(...data.map(d => Math.max(d.a, d.b)), 1)), xp = x + 8, wp = w - 8, yDasar = y + 4 + h;
			doc.setDrawColor(210, 214, 220); doc.setLineWidth(0.15);
			for (let v = 0; v <= sb.maks; v += sb.langkah) {
				const yy = yDasar - (v / sb.maks) * h; doc.line(xp, yy, x + w, yy);
				bkgTeks(doc, v, xp - 2, yy + 1, { ukuran: 7, warna: BKG_REDUP, rata: 'right' });
			}
			const slot = wp / data.length, satu = Math.min(slot * 0.34, 8), uk = slot < 9 ? 6 : 7;
			data.forEach((d, n) => {
				const x0 = xp + n * slot + (slot - satu * 2 - 0.6) / 2;
				[[d.a, BKG_NAVY, 0], [d.b, BKG_BIRU, 1]].forEach(([nilai, warna, u]) => {
					const bx = x0 + u * (satu + 0.6), th = (nilai / sb.maks) * h;
					if (th > 0) { doc.setFillColor(...warna); doc.rect(bx, yDasar - th, satu, th, 'F'); }
					bkgTeks(doc, nilai, bx + satu / 2, yDasar - th - 1.5, { tebal: true, ukuran: uk + 1, rata: 'center' });
				});
				bkgTeks(doc, d.label, xp + n * slot + slot / 2, yDasar + 4.5, { ukuran: uk, rata: 'center' });
			});
			doc.setDrawColor(...BKG_NAVY); doc.setLineWidth(0.3); doc.line(xp, yDasar, x + w, yDasar);
			doc.setFillColor(...BKG_NAVY); doc.rect(x + w - 52, yDasar + 8, 3, 3, 'F'); bkgTeks(doc, namaA, x + w - 48, yDasar + 10.5, { ukuran: 8 });
			doc.setFillColor(...BKG_BIRU); doc.rect(x + w - 26, yDasar + 8, 3, 3, 'F'); bkgTeks(doc, namaB, x + w - 22, yDasar + 10.5, { ukuran: 8 });
			bkgReset(doc); return 5 + 4 + h + 18;
		}
		function bkgDonat(doc, x, y, w, judul, a, b, namaA, namaB) {
			bkgTeks(doc, judul, x, y, { tebal: true, ukuran: 11 }); y += 5;
			const rL = 17, rD = 10.5, cx = x + rL + 2, cy = y + rL + 2, tot = a + b;
			if (tot > 0) {
				let sudut = -Math.PI / 2;
				[[a, BKG_NAVY], [b, BKG_BIRU]].forEach(([nilai, warna]) => {
					if (nilai <= 0) return;
					const akhir = sudut + (nilai / tot) * 2 * Math.PI, n = Math.max(6, Math.ceil((akhir - sudut) / (Math.PI / 36))), pt = [];
					for (let k = 0; k <= n; k++) { const s = sudut + (akhir - sudut) * k / n; pt.push([cx + rL * Math.cos(s), cy + rL * Math.sin(s)]); }
					for (let k = n; k >= 0; k--) { const s = sudut + (akhir - sudut) * k / n; pt.push([cx + rD * Math.cos(s), cy + rD * Math.sin(s)]); }
					doc.setFillColor(...warna); doc.setDrawColor(255, 255, 255); doc.setLineWidth(0.4);
					doc.lines(pt.slice(1).map((q, k) => [q[0] - pt[k][0], q[1] - pt[k][1]]), pt[0][0], pt[0][1], [1, 1], 'FD', true);
					sudut = akhir;
				});
			}
			bkgTeks(doc, tot, cx, cy + 1, { tebal: true, ukuran: 13, rata: 'center' });
			bkgTeks(doc, 'Total', cx, cy + 5.5, { ukuran: 7, warna: BKG_REDUP, rata: 'center' });
			const persen = n => tot > 0 ? (Math.round(n / tot * 1000) / 10).toString().replace('.', ',') : '0';
			[[namaA, a, BKG_NAVY], [namaB, b, BKG_BIRU]].forEach((r, n) => {
				const yy = cy - 6 + n * 12, lx = x + rL * 2 + 10;
				doc.setFillColor(...r[2]); doc.rect(lx, yy - 3.2, 4, 4, 'F');
				bkgTeks(doc, r[0], lx + 7, yy, { tebal: true, ukuran: 10 });
				bkgTeks(doc, `${r[1]}  (${persen(r[1])}%)`, lx + 7, yy + 5, { ukuran: 9, warna: BKG_REDUP });
			});
			bkgReset(doc); return 5 + rL * 2 + 6;
		}

		// ==========================================
		function openModalLaporanKelas() {
			// ISIAN DROPDOWN TAHUN AJARAN
			const selLaporan = document.getElementById('selectTahunAjarLaporan');
			if (selLaporan && metaData.tahunAjar) {
				selLaporan.innerHTML = '<option value="Semua">-- Semua Tahun Ajaran --</option>' +
					metaData.tahunAjar.map(t => `<option value="${t}" ${t === (metaData.sekolah?.tahun_ajar || '') ? 'selected' : ''}>${t}</option>`).join('');
			}
			// ISIAN DROPDOWN KELAS
			const selKelas = document.getElementById('inputCetakLaporanKelas');
			const kelasSet = new Set();
			(metaData?.siswa || []).forEach(s => {
				const k = String(s.kelas || '').replace(/\s+/g, '').toUpperCase();
				if (k && k !== '-' && k !== 'NULL') kelasSet.add(k);
			});
			const kelasArray = Array.from(kelasSet).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
			selKelas.innerHTML = `<option value="">${kelasArray.length ? '-- Pilih Kelas --' : 'Data siswa belum siap, tutup lalu buka lagi'}</option>` +
				kelasArray.map(k => `<option value="${escapeHtml(k)}">Kelas ${escapeHtml(tampilkanNamaKelas(k))}</option>`).join('');
			document.getElementById('modalLaporanKelas').classList.remove('hidden');
			setTimeout(() => { document.getElementById('modalLaporanKelasContent').classList.remove('scale-95', 'opacity-0'); }, 10);
		}

		function closeModalLaporanKelas() {
			document.getElementById('modalLaporanKelasContent').classList.add('scale-95', 'opacity-0');
			setTimeout(() => {
				document.getElementById('modalLaporanKelas').classList.add('hidden');
				document.getElementById('inputCetakLaporanKelas').value = ''; 
			}, 300);
		}

		// GRAFIK LAPORAN KELAS (dihitung per pertemuan; yang nilainya 0 tidak ditampilkan)
		function grafikLaporanKelas(doc, rekap, siswaKelas, mulaiY, huruf = 'C') {
			const NAVY = [15, 30, 50], ABU = [232, 235, 240], REDUP = [100, 100, 100];
			const WARNA = [[15, 30, 50], [128, 160, 196]];
			const X = 15, W = doc.internal.pageSize.getWidth() - 30, BAWAH = doc.internal.pageSize.getHeight() - 18;
			let y = mulaiY, nomor = 0;
			const teks = (t, x, yy, o = {}) => {
				doc.setFont(SUPERAPP_FONT, o.tebal ? 'bold' : 'normal'); doc.setFontSize(o.ukuran || 9);
				doc.setTextColor(...(o.warna || NAVY)); doc.text(String(t), x, yy, { align: o.rata || 'left' });
			};
			const kotak = (x, yy, w, h, c) => { if (w > 0 && h > 0) { doc.setFillColor(...c); doc.rect(x, yy, w, h, 'F'); } };
			const ruang = t => { if (y + t > BAWAH) { doc.addPage(); y = 20; } };
			const bagian = (judul, tinggi) => { ruang(tinggi + 8); teks(`${huruf}.${++nomor} ${judul}`, X, y, { tebal: true, ukuran: 11 }); y += 6; };
			const batang = (judul, data) => {
				const baris = Object.entries(data).filter(b => b[1] > 0).sort((a, b) => b[1] - a[1]);
				bagian(judul, Math.min(baris.length, 8) * 6 + 2);
				if (!baris.length) { teks('Belum ada data.', X, y + 2, { warna: REDUP }); y += 11; return; }
				const maks = baris[0][1];
				baris.forEach(([nama, v]) => {
					doc.setFont(SUPERAPP_FONT, 'normal'); doc.setFontSize(9); // ukur dengan font yang sama saat dicetak
					const label = doc.splitTextToSize(nama, 60);
					const tinggi = Math.max(6, label.length * 3.8 + 2.2), geser = (tinggi - 6) / 2;
					ruang(tinggi);
					label.forEach((l, n) => teks(l, X + 60, y + 3.6 + n * 3.8, { rata: 'right' }));
					kotak(X + 63, y + geser, W - 77, 4.6, [244, 245, 247]);
					kotak(X + 63, y + geser, (W - 77) * v / maks, 4.6, NAVY);
					teks(v, X + W, y + geser + 3.6, { tebal: true, rata: 'right' });
					y += tinggi;
				});
				y += 6;
			};
			const proporsi = (judul, data) => {
				const total = data.reduce((a, b) => a + b[1], 0);
				if (!total) return;
				bagian(judul, 20);
				let x = X;
				data.forEach(([, v], i) => { const w = W * v / total; kotak(x, y, w, 8, WARNA[i]); x += w; });
				y += 13;
				data.forEach(([nama, v], i) => {
					if (!v) return;
					const lx = X + i * 60;
					kotak(lx, y - 2.8, 3, 3, WARNA[i]);
					teks(`${nama}: ${v} (${Math.round(v / total * 100)}%)`, lx + 4.5, y);
				});
				y += 9;
			};
			const hitung = (data, kunci) => data.reduce((o, r) => { const k = kunci(r); if (k) o[k] = (o[k] || 0) + 1; return o; }, {});

			ruang(50);
			teks(`${huruf}. GRAFIK LAYANAN KELAS`, X, y, { tebal: true, ukuran: 11 });
			y += 6;

			const langgar = rekap.filter(r => r.layanan === 'Pelanggaran');
			const lebar = (W - 9) / 4;
			[[siswaKelas.length, 'Jumlah siswa'], [rekap.length, 'Total kegiatan'], [langgar.length, 'Kasus pelanggaran'],
			 [rekap.filter(r => r.layanan === 'Prestasi').length, 'Catatan prestasi']].forEach(([angka, label], i) => {
				const x = X + i * (lebar + 3);
				kotak(x, y, lebar, 22, ABU);
				teks(angka, x + lebar / 2, y + 12, { ukuran: 18, tebal: true, rata: 'center' });
				teks(label, x + lebar / 2, y + 18, { ukuran: 8, warna: REDUP, rata: 'center' });
			});
			y += 32;

			batang('Jumlah Kegiatan per Jenis Layanan', hitung(rekap, r => r.layanan));

			// Tren bulanan, urut tahun ajaran (Juli - Juni); bulan kosong tidak ditampilkan
			const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
			const perBulan = hitung(rekap.filter(r => r.bulan >= 0), r => String(r.bulan));
			const urut = [6, 7, 8, 9, 10, 11, 0, 1, 2, 3, 4, 5].filter(m => perBulan[m]);
			if (urut.length) {
				bagian('Tren Kegiatan per Bulan', 50);
				const maks = Math.max(...urut.map(m => perBulan[m])), slot = W / 12, dasar = y + 40;
				urut.forEach((m, i) => {
					const h = 33 * perBulan[m] / maks, x = X + i * slot;
					kotak(x + slot * 0.2, dasar - h, slot * 0.6, h, NAVY);
					teks(perBulan[m], x + slot / 2, dasar - h - 1.5, { tebal: true, rata: 'center' });
					teks(BULAN[m], x + slot / 2, dasar + 5, { warna: REDUP, rata: 'center' });
				});
				kotak(X, dasar, W, 0.2, REDUP);
				y = dasar + 14;
			}

			const perempuan = siswaKelas.filter(s => String(s.kelamin || s.Jenis_Kelamin || '').toUpperCase().startsWith('P')).length;
			proporsi('Komposisi Jenis Kelamin', [['Laki-laki', siswaKelas.length - perempuan], ['Perempuan', perempuan]]);

			// Cakupan: tanpa klasikal/lintas kelas, serta tanpa catatan pelanggaran/prestasi
			const bukan = ['Klasikal', 'Lintas Kelas', 'Pelanggaran', 'Prestasi'];
			const dilayani = new Set(rekap.filter(r => !bukan.includes(r.layanan)).flatMap(r => r.siswa).map(n => n.toLowerCase()));
			const sudah = siswaKelas.filter(s => dilayani.has(String(s.nama || '').toLowerCase())).length;
			proporsi('Cakupan Layanan Perorangan dan Kelompok', [['Sudah dilayani', sudah], ['Belum dilayani', siswaKelas.length - sudah]]);

			batang('Jenis Pelanggaran', hitung(langgar, r => r.jenis || 'Lainnya'));
			doc.setTextColor(0, 0, 0);
			return y;
		}

		async function generateLaporanKelasPDF() {
			try { // SISTEM PELINDUNG ANTI-ERROR DIMULAI
				const tahunAjarLaporan = document.getElementById('selectTahunAjarLaporan')?.value || 'Semua';
				const targetKelas = document.getElementById('inputCetakLaporanKelas').value.trim();
				if (!targetKelas) { Swal.fire('Oops!', 'Silakan pilih kelas terlebih dahulu.', 'warning'); return; }
				if (!cachedAllServices || !metaData || !metaData.siswa) { Swal.fire('Tunggu', 'Sistem sedang menyiapkan data...', 'info'); return; }

				Swal.fire({ title: 'Menyusun Laporan...', text: 'Memilah data siswa dan merekap layanan kelas.', allowOutsideClick: false, didOpen: () => { Swal.showLoading(); } });

				// 1. DATA MASTER SISWA KELAS (BAGIAN A)
				let dataSiswaKelas = metaData.siswa.filter(s => s.kelas && String(s.kelas).replace(/\s+/g, '').toUpperCase() === targetKelas.replace(/\s+/g, '').toUpperCase());
				dataSiswaKelas.sort((a, b) => (a.nama || '').localeCompare(b.nama || ''));
				
				const hitungLayananSiswa = {};
				dataSiswaKelas.forEach(s => {
					if(s.nama) hitungLayananSiswa[s.nama.toLowerCase()] = 0;
				});

				// 2. REKAP LAYANAN (BAGIAN B)
				let daftarRekapLayanan = [];
				const sheetsToSearch = ['7_Layanan_Individu', '8_Layanan_Kelompok', '9_Bimbingan_Kelompok', '10_Konsultasi', '11_Layanan_Klasikal', '12_Konferensi_Kasus', '13_Alih_Tangan_Kasus', '14_Mediasi', '15_Advokasi', '16_Dukungan_Sistem', '17_Catatan_Anekdot', '18_Kunjungan_Rumah', '19_Catatan_Pelanggaran', '20_Catatan_Prestasi', '21_Layanan_Kolaborasi', '22_Layanan_Lintas_Kelas'];
				const labelsMap = { '7_Layanan_Individu': 'Individu', '8_Layanan_Kelompok': 'Kelompok', '9_Bimbingan_Kelompok': 'Bim. Kelompok', '10_Konsultasi': 'Konsultasi', '11_Layanan_Klasikal': 'Klasikal', '12_Konferensi_Kasus': 'Konferensi Kasus', '13_Alih_Tangan_Kasus': 'Alih Tangan Kasus', '14_Mediasi': 'Mediasi', '15_Advokasi': 'Advokasi', '16_Dukungan_Sistem': 'Dukungan Sistem', '17_Catatan_Anekdot': 'Catatan Anekdot', '18_Kunjungan_Rumah': 'Kunjungan Rumah', '19_Catatan_Pelanggaran': 'Pelanggaran', '20_Catatan_Prestasi': 'Prestasi', '21_Layanan_Kolaborasi': 'Kolaborasi', '22_Layanan_Lintas_Kelas': 'Lintas Kelas' };

				sheetsToSearch.forEach(sheet => {
					if (cachedAllServices && cachedAllServices[sheet]) {
						cachedAllServices[sheet].forEach(item => {
							// ✅ Filter tahun ajaran di tempat yang benar (item sudah ada)
							if (tahunAjarLaporan !== 'Semua' && item['Tahun_Ajar'] !== tahunAjarLaporan) return;
							let isMatchKelas = false;
							let siswaTerlibat = []; 

							const cekDanTambahSiswa = (namaSiswa, kelasSiswa) => {
								if (!namaSiswa || namaSiswa === '-') return;
								let n = String(namaSiswa).trim();
								let k = kelasSiswa ? String(kelasSiswa).replace(/\s+/g, '').toUpperCase() : '';
								
								// MESIN PEMBEDAH V2 (Mencari teks setelah kata "Kelas:")
								if (n.includes('(') && n.includes(')')) {
									let parts = n.split('(');
									n = parts[0].trim();
									let detail = parts[1].replace(')', '').trim();
									
									if (detail.includes('Kelas:')) {
										k = detail.split('Kelas:')[1].replace(/\s+/g, '').toUpperCase();
									} else if (!detail.includes('NISN:')) {
										k = detail.replace(/\s+/g, '').toUpperCase(); // Format klasik (8A)
									}
								}
								
								if (k === targetKelas.replace(/\s+/g, '').toUpperCase()) {
									isMatchKelas = true;
									if(!siswaTerlibat.includes(n)) siswaTerlibat.push(n);
									if (hitungLayananSiswa[n.toLowerCase()] !== undefined) {
										hitungLayananSiswa[n.toLowerCase()]++;
									} else {
										hitungLayananSiswa[n.toLowerCase()] = 1; 
									}
								}
							};

							if (sheet === '11_Layanan_Klasikal') {
								let sasaran = item['Sasaran_Layanan'] ? String(item['Sasaran_Layanan']).replace(/\s+/g, '').toUpperCase() : '';
								if (sasaran === targetKelas.replace(/\s+/g, '').toUpperCase()) {
									isMatchKelas = true;
									siswaTerlibat.push('Seluruh Siswa Kelas');
									dataSiswaKelas.forEach(s => { if(s.nama) hitungLayananSiswa[s.nama.toLowerCase()]++; });
								}
							} else if (sheet === '22_Layanan_Lintas_Kelas') {
								let sasaran = item['Sasaran_Kelas'] ? String(item['Sasaran_Kelas']).replace(/\s+/g, '').toUpperCase() : '';
								if (sasaran.includes(targetKelas.replace(/\s+/g, '').toUpperCase())) {
									isMatchKelas = true;
									siswaTerlibat.push('Seluruh Siswa Kelas');
									dataSiswaKelas.forEach(s => { if(s.nama) hitungLayananSiswa[s.nama.toLowerCase()]++; });
								}
							} else if (sheet === '16_Dukungan_Sistem') {
								// Abaikan dukungan sistem
							} else {
								Siswa.daftar(item).forEach(e => cekDanTambahSiswa(e.nama, e.kelas || (Siswa.temukan(e) || {}).kelas));
							}

							if (isMatchKelas) {
								let tgl = item['Tanggal_Layanan'] || item['Tanggal'] || item['Tanggal_Kegiatan'] || '-';

								// Uraian spesifik per jenis layanan
								let uraian = '-';
								if (sheet === '7_Layanan_Individu')        uraian = item['Identifikasi_Masalah'] || item['Topik_Layanan'] || '-';
								else if (sheet === '8_Layanan_Kelompok')   uraian = item['Identifikasi_Masalah'] || item['Topik_Layanan'] || '-';
								else if (sheet === '9_Bimbingan_Kelompok') uraian = item['Topik_Layanan'] || item['Tujuan_Layanan'] || '-';
								else if (sheet === '10_Konsultasi')        uraian = item['Uraian_Topik'] || item['Topik_Layanan'] || '-';
								else if (sheet === '11_Layanan_Klasikal')  uraian = item['Topik_Layanan'] || item['Capaian_Layanan'] || '-';
								else if (sheet === '12_Konferensi_Kasus')  uraian = item['Deskripsi_Kasus'] || item['Pokok_Masalah'] || '-';
								else if (sheet === '13_Alih_Tangan_Kasus') uraian = item['Alasan_Rujukan'] || item['Deskripsi_Kasus'] || '-';
								else if (sheet === '14_Mediasi')           uraian = item['Pokok_Masalah'] || item['Hasil_Kesepakatan'] || '-';
								else if (sheet === '15_Advokasi')          uraian = item['Kronologi_Masalah'] || item['Bentuk_Advokasi'] || '-';
								else if (sheet === '16_Dukungan_Sistem')   uraian = item['Nama_Kegiatan'] || item['Deskripsi_Kegiatan'] || '-';
								else if (sheet === '17_Catatan_Anekdot')   uraian = item['Deskripsi_Peristiwa'] || item['Tafsiran_Analisis'] || '-';
								else if (sheet === '18_Kunjungan_Rumah')   uraian = item['Tujuan_Kunjungan'] || item['Hasil_Wawancara'] || '-';
								else if (sheet === '19_Catatan_Pelanggaran') uraian = item['Jenis_Pelanggaran'] ? `${item['Jenis_Pelanggaran']}: ${item['Bentuk_Pelanggaran'] || '-'}` : item['Bentuk_Pelanggaran'] || '-';
								else if (sheet === '20_Catatan_Prestasi')  uraian = item['Nama_Prestasi'] ? `${item['Nama_Prestasi']} (${item['Tingkat'] || '-'})` : '-';
								else if (sheet === '21_Layanan_Kolaborasi') uraian = item['Topik_Bahasan'] || item['Hasil_Kolaborasi'] || '-';
								else if (sheet === '22_Layanan_Lintas_Kelas') uraian = item['Topik_Tema_Kegiatan'] || item['Topik_Layanan'] || '-';
								else uraian = item['Topik_Layanan'] || item['Identifikasi_Masalah'] || '-';

								daftarRekapLayanan.push({
									bulan: new Date(tgl).getMonth(),
									jenis: item['Jenis_Pelanggaran'],
									layanan: labelsMap[sheet] || sheet,
									tanggal: formatTanggalIndo(tgl),
									uraian: String(uraian),
									siswa: siswaTerlibat,
									tingkat: sheet === '20_Catatan_Prestasi' ? (item['Tingkat'] || 'Lainnya') : undefined,
									namaPrestasi: sheet === '20_Catatan_Prestasi' ? (item['Nama_Prestasi'] || '-') : undefined
								});
							}
						});
					}
				});

				// 3. GENERATE PDF (KOP SURAT + ISI)
				const { jsPDF } = window.jspdf;
				const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [215.9, 330.2] });
				const s = metaData.sekolah || {};
				const pageWidth = doc.internal.pageSize.getWidth();
				const centerX = pageWidth / 2;

				doc.setFont(SUPERAPP_FONT, "normal");
				const urlKiri = s.logo_kiri || s.logo_url || ""; 
				if (urlKiri) { const imgD = await getBase64FromUrl(urlKiri); if (imgD) doc.addImage(imgD, 'PNG', 10, 10, 25, 25); }
				const urlKanan = s.logo_kanan || ""; 
				if (urlKanan) { const imgD2 = await getBase64FromUrl(urlKanan); if (imgD2) doc.addImage(imgD2, 'PNG', pageWidth - 35, 10, 25, 25); }

				let currentY = 15;
				currentY = window.SUPERAPP_KOP(doc, s, centerX);
				doc.setLineWidth(0.8); doc.line(10, currentY, pageWidth - 10, currentY); 
				doc.setLineWidth(0.3); doc.line(10, currentY + 1.2, pageWidth - 10, currentY + 1.2); 

				// Judul
				currentY += 10;
				doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
				doc.text(`LAPORAN REKAPITULASI LAYANAN KELAS`, centerX, currentY, { align: 'center' });
				currentY += 5;
				doc.setFont(SUPERAPP_FONT, "bold");
				const labelTALaporan = tahunAjarLaporan === 'Semua' ? 'SEMUA TAHUN AJARAN' : tahunAjarLaporan;
				doc.text(`KELAS: ${targetKelas.toUpperCase()} | TAHUN AJARAN: ${labelTALaporan}`, centerX, currentY, { align: 'center' });

				// TABEL A: DAFTAR SISWA (Versi Anti-Double Total)
				currentY += 10;
				doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
				doc.text(`A. DAFTAR SISWA KELAS ${targetKelas.toUpperCase()}`, 15, currentY);
				
				let dataBagianA = dataSiswaKelas.map((siswa, i) => {
					let kelaminLengkap = (siswa.kelamin || siswa.Jenis_Kelamin || '').toUpperCase().startsWith('P') ? 'P' : 'L';
					let jumlahLayanan = hitungLayananSiswa[siswa.nama.toLowerCase()] || 0;
					return [i + 1, siswa.nama || '-', siswa.nisn || '-', kelaminLengkap, `${jumlahLayanan}`, '']; 
				});

				// Hitung Total Seluruh Layanan
				let totalSemuaLayananKelas = 0;
				dataSiswaKelas.forEach(s => {
					if(s.nama) totalSemuaLayananKelas += (hitungLayananSiswa[s.nama.toLowerCase()] || 0);
				});

				if(dataBagianA.length === 0) dataBagianA.push(['-', 'Data siswa tidak ditemukan di master', '-', '-', '-', '']);
				
				// TAMBAHKAN BARIS TOTAL KE DALAM DATA BODY SECARA MANUAL
				dataBagianA.push([
					{ content: 'TOTAL SEMUA LAYANAN KELAS', colSpan: 4, styles: { halign: 'center', fontStyle: 'bold' } }, 
					{ content: `${daftarRekapLayanan.length}`, styles: { halign: 'center', fontStyle: 'bold' } },
					{ content: '', styles: { halign: 'center' } }
				]);

				doc.autoTable({
					startY: currentY + 3,
					head: [['No', 'Nama Siswa', 'NISN', 'L/P', 'Total Layanan', 'Keterangan']],
					body: dataBagianA,
					// KOSONGKAN FOOT agar tidak muncul dobel
					foot: [], 
					theme: 'grid',
					showHead: 'firstPage', 
					styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
					headStyles: { fillColor: [230, 230, 230], fontStyle: 'bold', halign: 'center', valign: 'middle' },
					columnStyles: { 
						0: { cellWidth: 14, halign: 'center', cellPadding: 1 },
						2: { cellWidth: 25, halign: 'center' },
						3: { cellWidth: 15, halign: 'center' },
						4: { cellWidth: 25, halign: 'center', fontStyle: 'bold' },
						5: { cellWidth: 40 }
					},
					margin: { left: 15, right: 15 },
					// Tambahan: Memberi warna khusus pada baris total agar tetap terlihat
					didParseCell: function(data) {
						if (data.section === 'body' && data.row.index === data.table.body.length - 1) {
							data.cell.styles.fillColor = [240, 240, 240];
						}
					}
				});

				// TABEL B: REKAP LAYANAN
				currentY = doc.lastAutoTable.finalY + 10;
				if(currentY > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); currentY = 20; }
				
				doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
				doc.text(`B. DAFTAR REKAP LAYANAN KELAS ${targetKelas.toUpperCase()}`, 15, currentY);

				// Grouping rincian dengan Penanda Tebal
				let groupedLayanan = {};
				daftarRekapLayanan.forEach(rkp => {
					if(!groupedLayanan[rkp.layanan]) {
						groupedLayanan[rkp.layanan] = { jumlah: 0, rincian: [] };
					}
					groupedLayanan[rkp.layanan].jumlah++;

					// Format nama siswa: penomoran jika lebih dari 1, tanpa nomor jika hanya 1
					const siswaArr = Array.isArray(rkp.siswa)
						? rkp.siswa.filter(n => n && n.trim())
						: (rkp.siswa ? String(rkp.siswa).split(',').map(n => n.trim()).filter(Boolean) : []);

					let siswaFormatted = '';
					if (siswaArr.length === 0) {
						siswaFormatted = '-';
					} else if (siswaArr.length === 1) {
						// Hanya 1 siswa — tanpa nomor urut
						siswaFormatted = `**${siswaArr[0]}**`;
					} else {
						// Lebih dari 1 — pakai penomoran
						siswaFormatted = siswaArr.map((n, i) => `${i + 1}. **${n}**`).join('\n');
					}

					groupedLayanan[rkp.layanan].rincian.push(
						`**${rkp.tanggal}**\n${rkp.uraian}\nSiswa: ${siswaArr.length > 1 ? '\n' : ''}${siswaFormatted}`
					);
				});

				const dataBagianB = Object.keys(groupedLayanan).map((key, i) => {
					let rincianTxt = groupedLayanan[key].rincian.join('\n\n');
					return [i + 1, key, `${groupedLayanan[key].jumlah} Kali`, rincianTxt];
				});

				if(dataBagianB.length === 0) dataBagianB.push(['-', 'Belum ada layanan tercatat untuk kelas ini', '-', '-']);

				doc.autoTable({
					startY: currentY + 3,
					head: [['No', 'Jenis Layanan', 'Jumlah', 'Rincian Pelaksanaan (Tanggal, Topik, & Siswa Terlibat)']],
					body: dataBagianB,
					theme: 'grid',
					styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 3, lineColor: 0, lineWidth: 0.1, textColor: 0 },
					headStyles: { fillColor: [230, 230, 230], fontStyle: 'bold', halign: 'center', valign: 'middle' },
					columnStyles: { 
						0: { cellWidth: 14, halign: 'center', cellPadding: 1 },
						1: { cellWidth: 40, fontStyle: 'bold', valign: 'top' },
						2: { cellWidth: 20, halign: 'center', fontStyle: 'bold', valign: 'top' },
						3: { cellWidth: 'auto', halign: 'left' }
					},
					margin: { left: 15, right: 15 },
					// LOGIKA TEKS TEBAL ANTI-ERROR (BULLETPROOF)
					willDrawCell: function(data) {
						try {
							if (data.section === 'body' && data.column.index === 3) {
								data.cell.rawTextLines = data.cell.text;
								data.cell.text = []; 
							}
						} catch (e) { console.warn(e); }
					},
					didDrawCell: function(data) {
						try {
							if (data.section === 'body' && data.column.index === 3) {
								let ctx = data.doc;
								let lines = data.cell.rawTextLines || [];
								
								let padLeft = 3; // Hardcode padding yang dijamin aman
								let padTop = 3; 
								
								let startX = data.cell.x + padLeft;
								let startY = data.cell.y + padTop + (ctx.getFontSize() * 0.35);
								
								// Ambil tinggi baris secara aman
								let fontHeight = ctx.getLineHeight ? (ctx.getLineHeight() / ctx.internal.scaleFactor) : (ctx.getFontSize() * 1.15 / ctx.internal.scaleFactor);

								lines.forEach((line, index) => {
									let currentY = startY + (index * fontHeight);
									let parts = String(line).split('**'); 
									let currentX = startX;
									let isBold = false; 

									parts.forEach((part) => {
										if (part === '') {
											isBold = !isBold; 
											return;
										}
										ctx.setFont(SUPERAPP_FONT, isBold ? "bold" : "normal");
										ctx.text(part, currentX, currentY);
										currentX += ctx.getTextWidth(part); 
										isBold = !isBold; 
									});
								});
							}
						} catch (e) { console.warn("Error drawing text:", e); }
					}
				});

				// TABEL C: PRESTASI SISWA PER TINGKAT (tampil jika ada prestasi di kelas ini)
				const prestasiKelas = daftarRekapLayanan.filter(r => r.tingkat !== undefined);
				if (prestasiKelas.length) {
					currentY = doc.lastAutoTable.finalY + 10;
					if (currentY > doc.internal.pageSize.getHeight() - 60) { doc.addPage(); currentY = 20; }
					doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
					doc.text(`C. REKAP PRESTASI SISWA KELAS ${targetKelas.toUpperCase()} PER TINGKAT`, 15, currentY);

					const urutanTingkatPrestasi = ['Sekolah', 'Kabupaten/Kota', 'Provinsi', 'Nasional', 'Internasional'];
					const hitungTingkatPrestasi = {};
					prestasiKelas.forEach(r => { hitungTingkatPrestasi[r.tingkat] = (hitungTingkatPrestasi[r.tingkat] || 0) + 1; });
					const semuaTingkatPrestasi = urutanTingkatPrestasi.concat(Object.keys(hitungTingkatPrestasi).filter(k => !urutanTingkatPrestasi.includes(k)));
					const barisTingkat = semuaTingkatPrestasi.map((k, i) => [i + 1, k, `${hitungTingkatPrestasi[k] || 0}`]);
					barisTingkat.push([{ content: 'TOTAL PRESTASI', colSpan: 2, styles: { halign: 'center', fontStyle: 'bold' } }, { content: `${prestasiKelas.length}`, styles: { halign: 'center', fontStyle: 'bold' } }]);

					doc.autoTable({
						startY: currentY + 3,
						head: [['No', 'Tingkat Prestasi', 'Jumlah']],
						body: barisTingkat,
						theme: 'grid',
						styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
						headStyles: { fillColor: [230, 230, 230], fontStyle: 'bold', halign: 'center', valign: 'middle' },
						columnStyles: { 0: { cellWidth: 14, halign: 'center', cellPadding: 1 }, 1: { cellWidth: 'auto' }, 2: { cellWidth: 25, halign: 'center' } },
						margin: { left: 15, right: 15 }
					});

					const barisDaftarPrestasi = prestasiKelas.map((r, i) => [i + 1, r.tanggal, (r.siswa || []).join(', ') || '-', r.namaPrestasi, r.tingkat]);
					doc.autoTable({
						startY: doc.lastAutoTable.finalY + 5,
						head: [['No', 'Tanggal', 'Nama Siswa', 'Nama Prestasi', 'Tingkat']],
						body: barisDaftarPrestasi,
						theme: 'grid',
						styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0, valign: 'middle', halign: 'center' },
						headStyles: { fillColor: [230, 230, 230], fontStyle: 'bold', halign: 'center', valign: 'middle' },
						columnStyles: { 0: { cellWidth: 14, halign: 'center', cellPadding: 1 }, 1: { cellWidth: 32, halign: 'center' }, 2: { cellWidth: 50, halign: 'center' }, 3: { halign: 'center' }, 4: { cellWidth: 32, halign: 'center' } },
						margin: { left: 15, right: 15 }
					});
				}

				// TTD
				// --- GRAFIK KELAS (sebelum tanda tangan) ---
				const akhirGrafik = grafikLaporanKelas(doc, daftarRekapLayanan, dataSiswaKelas, doc.lastAutoTable.finalY + 10, prestasiKelas.length ? 'D' : 'C');

				// TTD
				let finalY = akhirGrafik + 9;
				if(finalY > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); finalY = 30; }

				doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(11);
				const dateStr = tglCetak();

				doc.text(`${SUPERAPP_KOTA()}, ${dateStr}`, pageWidth / 2, finalY, { align: 'center' });
				doc.text("Guru Bimbingan Konseling", pageWidth / 2, finalY + 5, { align: 'center' });

				finalY += 25;
				doc.setFont(SUPERAPP_FONT, "bold"); 
				doc.text(currentUser.nama || "Guru BK", pageWidth / 2, finalY, { align: 'center' });
				
				doc.setFont(SUPERAPP_FONT, "normal"); 
				doc.text(`${SUPERAPP_NOID(currentUser.status_id, currentUser.nip || '-')}`, pageWidth / 2, finalY + 5, { align: 'center' });

				Swal.close();
				closeModalLaporanKelas();
				try { 
					const blob = doc.output('blob'); 
					window.open(URL.createObjectURL(blob), '_blank'); 
				} catch (e) { 
					doc.save(`Laporan_Kelas_${targetKelas.toUpperCase()}.pdf`); 
				}

			} catch (globalError) {
				// JIKA MASIH ADA ERROR, LOADING PASTI BERHENTI DAN ERROR MUNCUL
				Swal.close();
				console.error("Kesalahan Fatal Cetak PDF:", globalError);
				Swal.fire({
					icon: 'error',
					title: 'Terjadi Kesalahan Teknis',
					text: globalError.message || "Gagal menyusun PDF. Terdapat data yang tidak valid."
				});
			}
		}

		// ==========================================
		// FITUR CETAK BUKU SISWA (MENGGUNAKAN MESIN jsPDF SEPERTI JURNAL - 100% SUPPORT HP)
		// ==========================================
		async function generateDanCetakBukuSiswa() {
			const checkSemua = document.getElementById('checkSemuaTahunAjarBuku');
			const isSemua = checkSemua ? checkSemua.checked : true;
			const tahunAjarTerpilih = Array.from(document.querySelectorAll('.check-tahun-ajar-buku:checked')).map(cb => cb.value);

			if (!isSemua && tahunAjarTerpilih.length === 0) {
				Swal.fire('Oops!', 'Silakan pilih minimal satu Tahun Ajaran terlebih dahulu.', 'warning');
				return;
			}

			const namaSiswa = document.getElementById('inputCetakBukuSiswa').value;
			if (!namaSiswa) {
				Swal.fire('Oops!', 'Silakan pilih nama siswa terlebih dahulu.', 'warning');
				return;
			}

			Swal.fire({
				title: 'Menyusun Dokumen PDF...',
				text: 'Merekap data dan menghitung statistik layanan.',
				allowOutsideClick: false,
				didOpen: () => { Swal.showLoading(); }
			});

			// 1. CARI DATA SISWA UNTUK GENDER
			let kelasSiswa = '-'; let nisnSiswa = '-'; let jkSiswa = '-';
			if (metaData && metaData.siswa) {
				const ds = metaData.siswa.find(x => x.nama === namaSiswa);
				if (ds) {
					kelasSiswa = ds.kelas || '-';
					nisnSiswa = ds.nisn || '-';
					let genderRaw = (ds.kelamin || ds.Jenis_Kelamin || '-').toUpperCase();
					jkSiswa = genderRaw.startsWith('L') ? 'Laki-laki' : (genderRaw.startsWith('P') ? 'Perempuan' : genderRaw);
				}
			}

			// 2. PROSES DATA LAYANAN & HITUNG REKAP
			const rekapCounts = {}; 
			const riwayatData = []; // Array untuk tabel jsPDF
			const rekapData = [];   // Array untuk tabel jsPDF

			const sheetsToSearch = [
				'7_Layanan_Individu', '8_Layanan_Kelompok', '9_Bimbingan_Kelompok', '10_Konsultasi', '11_Layanan_Klasikal',
				'12_Konferensi_Kasus', '13_Alih_Tangan_Kasus', '14_Mediasi', '15_Advokasi', '16_Dukungan_Sistem', 
				'17_Catatan_Anekdot', '18_Kunjungan_Rumah', '19_Catatan_Pelanggaran', '20_Catatan_Prestasi', '21_Layanan_Kolaborasi'
			];
			
			const labelsMap = {
				'7_Layanan_Individu': 'Individu', '8_Layanan_Kelompok': 'Kelompok', 
				'9_Bimbingan_Kelompok': 'Bim. Kelompok', '10_Konsultasi': 'Konsultasi', 
				'11_Layanan_Klasikal': 'Klasikal', '12_Konferensi_Kasus': 'Konferensi',
				'13_Alih_Tangan_Kasus': 'Alih Tangan', '14_Mediasi': 'Mediasi',
				'15_Advokasi': 'Advokasi', '16_Dukungan_Sistem': 'Dukungan', 
				'17_Catatan_Anekdot': 'C. Anekdot', '18_Kunjungan_Rumah': 'Home Visit',
				'19_Catatan_Pelanggaran': 'Pelanggaran', '20_Catatan_Prestasi': 'Prestasi', '21_Layanan_Kolaborasi': 'Kolaborasi', '22_Layanan_Lintas_Kelas': 'Lintas Kelas'
			};

			Object.values(labelsMap).forEach(lbl => rekapCounts[lbl] = 0);

			sheetsToSearch.forEach(sheet => {
				if (cachedAllServices && cachedAllServices[sheet]) {
					cachedAllServices[sheet].forEach(item => {
						// ✅ Filter tahun ajaran di tempat yang benar (item sudah ada)
						if (!isSemua && !tahunAjarTerpilih.includes(item['Tahun_Ajar'])) return;
						const match = item['Nama_Siswa'] === namaSiswa ||
									  (item['Nama_Siswa_1'] && item['Nama_Siswa_1'].includes(namaSiswa)) ||
									  (item['Nama_Siswa_2'] && item['Nama_Siswa_2'].includes(namaSiswa)) ||
									  (item['Anggota_Kelompok_Siswa'] && item['Anggota_Kelompok_Siswa'].includes(namaSiswa)) ||
									  // TAMBAHAN KHUSUS KONSULTASI V2: Ekstrak Nama_Konsulti yang mengandung siswa ini
									  (sheet === '10_Konsultasi' && item['Status_Konsulti'] === 'Siswa' && item['Nama_Konsulti'] && item['Nama_Konsulti'].split('(')[0].trim() === namaSiswa);

						if (match) {
							if (kelasSiswa === '-' && item['Kelas']) kelasSiswa = item['Kelas'];
							if (nisnSiswa === '-' && item['NISN']) nisnSiswa = item['NISN'];

							const namaLayanan = labelsMap[sheet] || sheet;
							rekapCounts[namaLayanan]++; 

							// Ambil tanggal mentah
							let rawTgl = item['Tanggal_Layanan'] || item['Tanggal'] || item['Tanggal_Kegiatan'];
							let tgl = '-';
							let timestamp = 0; // Digunakan sebagai acuan sorting yang akurat

							if (rawTgl && rawTgl !== '-') {
								const parsedDate = new Date(rawTgl);
								timestamp = isNaN(parsedDate.getTime()) ? 0 : parsedDate.getTime();
								
								// Mengubah format menjadi "20 Mei 2026"
								tgl = parsedDate.toLocaleDateString('id-ID', {
									day: 'numeric',
									month: 'long',
									year: 'numeric'
								});
							}
							// Uraian spesifik per jenis layanan agar tidak ada yang tampil '-'
							let uraian = '-';
							const namaLayananItem = labelsMap[sheet] || sheet;
							if (sheet === '7_Layanan_Individu') {
								uraian = item['Identifikasi_Masalah'] || item['Topik_Layanan'] || '-';
							} else if (sheet === '8_Layanan_Kelompok') {
								uraian = item['Identifikasi_Masalah'] || item['Topik_Layanan'] || '-';
							} else if (sheet === '9_Bimbingan_Kelompok') {
								uraian = item['Topik_Layanan'] || item['Tujuan_Layanan'] || '-';
							} else if (sheet === '10_Konsultasi') {
								uraian = item['Uraian_Topik'] || item['Topik_Layanan'] || '-';
							} else if (sheet === '11_Layanan_Klasikal') {
								uraian = item['Topik_Layanan'] || item['Capaian_Layanan'] || '-';
							} else if (sheet === '12_Konferensi_Kasus') {
								uraian = item['Deskripsi_Kasus'] || item['Pokok_Masalah'] || '-';
							} else if (sheet === '13_Alih_Tangan_Kasus') {
								uraian = item['Alasan_Rujukan'] || item['Deskripsi_Kasus'] || '-';
							} else if (sheet === '14_Mediasi') {
								uraian = item['Pokok_Masalah'] || item['Hasil_Kesepakatan'] || '-';
							} else if (sheet === '15_Advokasi') {
								uraian = item['Kronologi_Masalah'] || item['Bentuk_Advokasi'] || '-';
							} else if (sheet === '16_Dukungan_Sistem') {
								uraian = item['Nama_Kegiatan'] || item['Deskripsi_Kegiatan'] || '-';
							} else if (sheet === '17_Catatan_Anekdot') {
								uraian = item['Deskripsi_Peristiwa'] || item['Tafsiran_Analisis'] || '-';
							} else if (sheet === '18_Kunjungan_Rumah') {
								uraian = item['Tujuan_Kunjungan'] || item['Hasil_Wawancara'] || '-';
							} else if (sheet === '19_Catatan_Pelanggaran') {
								uraian = item['Jenis_Pelanggaran'] ? `${item['Jenis_Pelanggaran']}: ${item['Bentuk_Pelanggaran'] || '-'}` : item['Bentuk_Pelanggaran'] || '-';
							} else if (sheet === '20_Catatan_Prestasi') {
								uraian = item['Nama_Prestasi'] ? `${item['Nama_Prestasi']} (${item['Tingkat'] || '-'})` : '-';
							} else if (sheet === '21_Layanan_Kolaborasi') {
								uraian = item['Topik_Bahasan'] || item['Hasil_Kolaborasi'] || '-';
							} else if (sheet === '22_Layanan_Lintas_Kelas') {
								uraian = item['Topik_Tema_Kegiatan'] || item['Topik_Layanan'] || '-';
							} else {
								uraian = item['Topik_Layanan'] || item['Identifikasi_Masalah'] || item['Deskripsi_Kasus'] || '-';
							}

							// Simpan data mentah beserta timestamp di posisi paling akhir sementara waktu
							riwayatData.push([tgl, namaLayanan, uraian, timestamp]);
						}
					});
				}
			});

			// PROSES SORTING: Urutkan data berdasarkan timestamp (index ke-3) dari Lama ke Baru
			riwayatData.sort((a, b) => a[3] - b[3]);

			// RE-MAPPING: Buat nomor urut baru (counter) berdasarkan hasil urutan tanggal terbaru
			const sortedRiwayat = riwayatData.map((row, index) => [index + 1, row[0], row[1], row[2]]);

			// Kembalikan isi data yang sudah rapi ke array utama 'riwayatData'
			riwayatData.length = 0; 
			if (sortedRiwayat.length === 0) {
				riwayatData.push([{ content: 'Belum ada riwayat layanan.', colSpan: 4, styles: { halign: 'center', fontStyle: 'italic' } }]);
			} else {
				sortedRiwayat.forEach(row => riwayatData.push(row));
			}

			Object.entries(rekapCounts).forEach(([layanan, count]) => {
				if (count > 0) rekapData.push([layanan, `${count} Kali`]);
			});

			if (rekapData.length === 0) rekapData.push(["Belum ada riwayat layanan", "-"]);
			// --------------------------------------------------------


			// ==========================================
			// 3. MULAI MENGGAMBAR PDF SEPERTI JURNAL
			// ==========================================
			const { jsPDF } = window.jspdf;
			const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [215.9, 330.2] }); // Kertas F4 Portrait
			const s = metaData.sekolah || {};
			const pageWidth = doc.internal.pageSize.getWidth();
			const centerX = pageWidth / 2;

			// --- KOP SURAT ---
			doc.setFont(SUPERAPP_FONT, "normal");
			const urlKiri = s.logo_kiri || s.logo_url || ""; 
			const urlKanan = s.logo_kanan || ""; 
			
			if (urlKiri) { 
				const imgData = await getBase64FromUrl(urlKiri); 
				if (imgData) doc.addImage(imgData, 'PNG', 15, 10, 25, 25); 
			}
			if (urlKanan) { 
				const imgData2 = await getBase64FromUrl(urlKanan); 
				if (imgData2) doc.addImage(imgData2, 'PNG', pageWidth - 40, 10, 25, 25); 
			}
			
			let currentY = 15;
			currentY = window.SUPERAPP_KOP(doc, s, centerX);
			doc.setLineWidth(0.8); doc.line(15, currentY, pageWidth - 15, currentY); 
			doc.setLineWidth(0.3); doc.line(15, currentY + 1.2, pageWidth - 15, currentY + 1.2);

			// --- JUDUL BUKU SISWA ---
			currentY += 12;
			doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(13);
			doc.text("BUKU PRIBADI SISWA (REKAM JEJAK)", centerX, currentY, { align: 'center', textDecoration: 'underline' });

			// --- PROFIL SISWA & PAS FOTO ---
			currentY += 12;
			const fotoY = currentY; // Simpan posisi awal untuk sinkronisasi

			// 1. Kotak Pas Foto (Di sebelah kiri)
			doc.setLineWidth(0.5);
			doc.rect(15, fotoY, 30, 40); 
			doc.setFontSize(9);
			doc.text("PAS FOTO", 30, fotoY + 18, { align: 'center' });
			doc.text("3 X 4", 30, fotoY + 23, { align: 'center' });

			// 2. Ruang Data Sekolah (Di sebelah kanan foto)
			const startXBiodata = 50; 
			let bioY = fotoY + 2; // Memberi sedikit jarak dari atas kotak foto
			doc.setFontSize(11); 
			doc.setFont(SUPERAPP_FONT, "normal");

			// Fungsi pembantu untuk mencetak teks agar titik dua rata
			const printRow = (label, value) => {
				doc.text(label, startXBiodata, bioY);
				doc.text(":", startXBiodata + 35, bioY); 
				// Menggunakan splitTextToSize agar teks panjang tidak keluar kertas
				const valSplit = doc.splitTextToSize(value, pageWidth - (startXBiodata + 45));
				doc.text(valSplit, startXBiodata + 40, bioY);
				bioY += 7; // Spasi antar baris biodata
			};

			printRow("Nama Lengkap", namaSiswa);
			printRow("NISN", nisnSiswa);
			printRow("Kelas", kelasSiswa);
			printRow("Jenis Kelamin", jkSiswa);
			printRow("Tahun Ajaran", `${isSemua ? 'Semua Tahun Ajaran' : tahunAjarTerpilih.join(', ')}`);

			// Menentukan posisi Y setelah blok profil (ambil yang paling bawah antara foto atau biodata)
			currentY = Math.max(fotoY + 45, bioY + 5); 

			// --- TABEL 1: REKAPITULASI ---
			doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
			doc.text("A. REKAPITULASI JUMLAH LAYANAN / PEMBINAAN", 15, currentY);

			doc.autoTable({
				startY: currentY + 3,
				head: [['Kategori Data', 'Intensitas']],
				body: rekapData,
				theme: 'grid',
				styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
				headStyles: { fillColor: [220, 220, 220], fontStyle: 'bold', halign: 'center', valign: 'middle' },
				columnStyles: { 
					0: { cellWidth: 70 }, 
					1: { cellWidth: 40, halign: 'center' } 
				},
				margin: { left: 15, right: 15 }
			});

			currentY = doc.lastAutoTable.finalY + 10;

			// --- TABEL 2: RIWAYAT LAYANAN ---
			doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
			doc.text("B. RINCIAN RIWAYAT LAYANAN & PERKEMBANGAN", 15, currentY);

			doc.autoTable({
				startY: currentY + 3,
				head: [['No', 'Tanggal', 'Jenis Layanan', 'Uraian / Keterangan']],
				body: riwayatData,
				theme: 'grid',
				styles: { 
					font: SUPERAPP_FONT, 
					fontSize: 10, 
					cellPadding: 3, // Diperbesar sedikit agar teks tidak menempel garis
					lineColor: 0, 
					lineWidth: 0.1, 
					textColor: 0,
					overflow: 'linebreak' 
				},
				headStyles: { fillColor: [220, 220, 220], fontStyle: 'bold', halign: 'center', valign: 'middle' },
				columnStyles: { 
					0: { cellWidth: 10, halign: 'center', valign: 'top', cellPadding: 1 },
					1: { cellWidth: 35, halign: 'center', valign: 'top' },
					2: { cellWidth: 40, halign: 'center', valign: 'top' },
					3: { 
                        cellWidth: 'auto', 
                        halign: 'left', 
                        valign: 'top',
                        minCellHeight: 10 // Tambahkan ini agar sel punya tinggi minimum
                    } 
				}
			});

			// --- TANDA TANGAN ---
			let finalY = doc.lastAutoTable.finalY + 20;
			if(finalY > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); finalY = 30; }

			doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(11);
			doc.text(`${SUPERAPP_KOTA()}, ${tglCetak()}`, pageWidth - 50, finalY, { align: 'center' });
			doc.text("Guru Bimbingan dan Konseling", pageWidth - 50, finalY + 5, { align: 'center' });
			
			finalY += 25;
			doc.setFont(SUPERAPP_FONT, "bold"); 
			doc.text(currentUser.nama, pageWidth - 50, finalY, { align: 'center' });
			
			doc.setFont(SUPERAPP_FONT, "normal"); 
			doc.text(`${SUPERAPP_NOID(currentUser.status_id, currentUser.nip || '-')}`, pageWidth - 50, finalY + 5, { align: 'center' });

			// ==========================================
			// 4. OUTPUT DOKUMEN (SAMA PERSIS DENGAN JURNAL)
			// ==========================================
			Swal.close();
			closeModalBukuSiswa();
			
			try { 
				const blob = doc.output('blob'); 
				window.open(URL.createObjectURL(blob), '_blank'); 
			} catch (e) { 
				doc.save(`Buku_Pribadi_${namaSiswa.replace(/\s+/g, '_')}.pdf`); 
			}
		}
		// ==========================================
		// 4. LOGIKA 3D PARALLAX & SPOTLIGHT SEARCH
		// ==========================================

		// --- A. Logika Spotlight Search (Ctrl + K) ---
		document.addEventListener('keydown', (e) => {
			if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
				e.preventDefault(); toggleSpotlight(true);
			}
			if (e.key === 'Escape') toggleSpotlight(false);
		});

		const spotlightModal = document.getElementById('spotlight-modal');
		const spotlightContent = document.getElementById('spotlight-content');
		const spotlightInput = document.getElementById('spotlight-input');

		function toggleSpotlight(show) {
			if(!spotlightModal) return;
			if (show) {
				spotlightModal.classList.remove('hidden'); spotlightModal.classList.add('flex');
				setTimeout(() => { spotlightModal.classList.remove('opacity-0'); spotlightContent.classList.remove('scale-95'); spotlightInput.focus(); }, 10);
			} else {
				spotlightModal.classList.add('opacity-0'); spotlightContent.classList.add('scale-95');
				setTimeout(() => { spotlightModal.classList.add('hidden'); spotlightModal.classList.remove('flex'); spotlightInput.value = ''; }, 300);
			}
		}
		if(spotlightModal) {
			spotlightModal.addEventListener('click', (e) => { if (e.target === spotlightModal) toggleSpotlight(false); });
		}
		
		// ======================================================
		// MESIN UNIVERSAL LIVE SEARCH (SPOTLIGHT)
		// ======================================================
		if (spotlightInput) {
			spotlightInput.addEventListener('input', (e) => {
				const keyword = e.target.value.toLowerCase().trim();
				const resultsContainer = document.getElementById('spotlight-results');

				// Jika kotak pencarian kosong
				if (!keyword) {
					resultsContainer.innerHTML = `
						<div class="py-8 text-center text-slate-400 dark:text-slate-500 text-sm flex flex-col items-center justify-center gap-3">
							<i class="fa-solid fa-satellite-dish text-3xl opacity-50"></i>
							<span>Menunggu perintah pencarian...</span>
						</div>`;
					return;
				}

				let htmlContent = '';
				let hasResults = false;

				// 1. PENCARIAN MENU LAYANAN (Quick Nav)
				const menuList = [
					{ key: '7_Layanan_Individu', title: 'Konseling Individu', icon: 'fa-user-shield', color: 'blue' },
					{ key: '8_Layanan_Kelompok', title: 'Konseling Kelompok', icon: 'fa-users-rays', color: 'green' },
					{ key: '9_Bimbingan_Kelompok', title: 'Bimbingan Kelompok', icon: 'fa-chalkboard-user', color: 'purple' },
					{ key: '11_Layanan_Klasikal', title: 'Layanan Klasikal', icon: 'fa-person-chalkboard', color: 'red' },
					{ key: '10_Konsultasi', title: 'Konsultasi', icon: 'fa-handshake-simple', color: 'orange' },
					{ key: '12_Konferensi_Kasus', title: 'Konferensi Kasus', icon: 'fa-users-gear', color: 'cyan' },
					{ key: '13_Alih_Tangan_Kasus', title: 'Alih Tangan Kasus', icon: 'fa-share-from-square', color: 'teal' },
					{ key: '14_Mediasi', title: 'Mediasi', icon: 'fa-handshake-angle', color: 'pink' },
					{ key: '15_Advokasi', title: 'Advokasi', icon: 'fa-gavel', color: 'indigo' },
					{ key: '18_Kunjungan_Rumah', title: 'Kunjungan Rumah', icon: 'fa-house-chimney-user', color: 'rose' },
					{ key: '21_Layanan_Kolaborasi', title: 'Layanan Kolaborasi', icon: 'fa-hands-holding-circle', color: 'fuchsia' },
					{ key: '22_Layanan_Lintas_Kelas', title: 'Layanan Lintas Kelas', icon: 'fa-users-viewfinder', color: 'sky' },
					{ key: '16_Dukungan_Sistem', title: 'Dukungan Sistem', icon: 'fa-network-wired', color: 'slate' },
					{ key: '26_Kegiatan_NonBK', title: 'Tugas Tambahan Guru BK', icon: 'fa-briefcase', color: 'gray' },
					{ key: '17_Catatan_Anekdot', title: 'Catatan Anekdot', icon: 'fa-clipboard-list', color: 'yellow' },
					{ key: '19_Catatan_Pelanggaran', title: 'Catatan Pelanggaran', icon: 'fa-triangle-exclamation', color: 'red' },
					{ key: '20_Catatan_Prestasi', title: 'Catatan Prestasi', icon: 'fa-medal', color: 'emerald' }
				];

				const matchedMenus = menuList.filter(m => m.title.toLowerCase().includes(keyword));
				
				if (matchedMenus.length > 0) {
					hasResults = true;
					htmlContent += `<div class="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2 mt-1 px-2">Menu Layanan</div>`;
					matchedMenus.forEach(m => {
						// Saat diklik: Tutup modal Spotlight -> Langsung buka tabel layanan
						htmlContent += `
							<div onclick="toggleSpotlight(false); openService('${m.key}', '${m.title}')" class="flex items-center gap-4 p-3 mb-2 rounded-xl hover:bg-slate-200/50 dark:hover:bg-slate-700/50 cursor-pointer transition-all duration-300 group shadow-sm border border-transparent hover:border-slate-300 dark:hover:border-slate-600">
								<div class="w-10 h-10 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center group-hover:scale-110 transition-transform shadow-inner">
									<i class="fa-solid ${m.icon}"></i>
								</div>
								<div class="flex-1">
									<h4 class="font-bold text-slate-800 dark:text-white group-hover:text-blue-500 transition-colors">${m.title}</h4>
									<p class="text-[10px] text-slate-500">Masuk ke tabel kelola data</p>
								</div>
								<i class="fa-solid fa-arrow-right text-slate-300 opacity-0 group-hover:opacity-100 group-hover:-translate-x-1 transition-all"></i>
							</div>
						`;
					});
				}

				// 2. PENCARIAN DATA SISWA (Untuk Buka Rekam Jejak 360)
				if (metaData && metaData.siswa) {
					// Ambil maksimal 5 siswa teratas yang namanya cocok (agar tidak menumpuk)
					const matchedStudents = metaData.siswa.filter(s => s.nama.toLowerCase().includes(keyword)).slice(0, 5);
					
					if (matchedStudents.length > 0) {
						hasResults = true;
						htmlContent += `<div class="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2 mt-4 px-2">Data Siswa (Rekam Jejak 360)</div>`;
						matchedStudents.forEach(s => {
							// Saat diklik: Tutup modal -> Isi kotak pencarian utama -> Buka timeline 360
							htmlContent += `
								<div onclick="toggleSpotlight(false); document.getElementById('global-student-search').value='${s.nama}'; searchStudentHistory('${s.nisn}');" class="flex items-center gap-4 p-3 mb-2 rounded-xl hover:bg-blue-50 dark:hover:bg-slate-800/80 cursor-pointer transition-all duration-300 group shadow-sm border border-transparent hover:border-blue-200 dark:hover:border-blue-900/50">
									<div class="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center group-hover:scale-110 transition-transform shadow-md">
										<i class="fa-solid fa-user-graduate"></i>
									</div>
									<div class="flex-1">
										<h4 class="font-bold text-slate-800 dark:text-white group-hover:text-blue-500 transition-colors">${s.nama}</h4>
										<p class="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-2 mt-0.5">
											<span class="bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 rounded text-slate-700 dark:text-slate-300">Kelas ${s.kelas || '-'}</span> 
											<span>NISN: ${s.nisn || '-'}</span>
										</p>
									</div>
									<div class="text-[10px] bg-blue-100 text-blue-600 dark:bg-blue-900/50 dark:text-blue-300 px-2 py-1 rounded font-bold opacity-0 group-hover:opacity-100 transition-opacity">
										<i class="fa-solid fa-radar animate-spin-slow"></i> Lacak
									</div>
								</div>
							`;
						});
					}
				}

				// Jika mengetik nama hantu yang tidak ada di database
				if (!hasResults) {
					htmlContent = `
						<div class="py-10 text-center text-slate-400 dark:text-slate-500 text-sm flex flex-col items-center justify-center gap-3">
							<i class="fa-solid fa-ghost text-4xl opacity-50 mb-2"></i>
							<span>Pencarian <strong>"${e.target.value}"</strong> tidak ditemukan.</span>
							<span class="text-[10px] mt-1">Coba gunakan kata kunci lain (contoh: "Individu" atau "Budi").</span>
						</div>`;
				}

				resultsContainer.innerHTML = htmlContent;
			});
		}
		// ======================================================

		// --- B. Logika Magnetic 3D Parallax Hover ---
		document.addEventListener('mousemove', (e) => {
			const cards = document.querySelectorAll('#page-layanan [onclick^="openService"]');
			cards.forEach(card => {
				const rect = card.getBoundingClientRect();
				const x = e.clientX - rect.left; 
				const y = e.clientY - rect.top;  
				if (x > 0 && y > 0 && x < rect.width && y < rect.height) {
					const centerX = rect.width / 2; const centerY = rect.height / 2;
					const rotateX = ((y - centerY) / centerY) * -8; 
					const rotateY = ((x - centerX) / centerX) * 8;
					card.style.transform = `perspective(1000px) scale(1.03) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;
					card.style.transition = 'transform 0.1s ease-out';
					card.style.zIndex = '50';
				} else {
					card.style.transform = 'perspective(1000px) scale(1) rotateX(0deg) rotateY(0deg)';
					card.style.transition = 'transform 0.5s ease-out';
					card.style.zIndex = '1';
				}
			});
		});
		// ==========================================
		
		// ======================================================
		// 5. OFFLINE DRAFT AUTO-SAVE (GAYA GOOGLE DOCS)
		// ======================================================

		// 1. Membuat Elemen Indikator secara Dinamis (Tanpa ubah HTML asli)
		const draftStatus = document.createElement('div');
		draftStatus.className = "fixed bottom-5 right-5 bg-slate-800/90 dark:bg-slate-700/90 text-white text-[11px] font-medium px-4 py-2 rounded-full shadow-lg backdrop-blur flex items-center gap-2 transition-all duration-300 opacity-0 translate-y-5 pointer-events-none z-[100] border border-slate-600/50";
		draftStatus.innerHTML = `<i class="fa-solid fa-spinner fa-spin text-blue-400" id="draft-icon"></i> <span id="draft-text">Menunggu...</span>`;
		document.body.appendChild(draftStatus);

		let typingTimer;

		// 2. Mendengarkan setiap ketikan di semua input dan textarea
		document.addEventListener('input', (e) => {
			// Kita targetkan hanya area teks dan inputan biasa
			if (e.target.tagName === 'TEXTAREA' || (e.target.tagName === 'INPUT' && (e.target.type === 'text' || e.target.type === 'number'))) {
				
				// Tampilkan popup kecil "Menyimpan draft..."
				draftStatus.classList.remove('opacity-0', 'translate-y-5');
				document.getElementById('draft-text').innerText = 'Menyimpan draft...';
				document.getElementById('draft-icon').className = 'fa-solid fa-spinner fa-spin text-blue-400';

				// Simpan ke brankas browser berdasarkan ID atau Name kolom tersebut
				const fieldKey = 'draft_' + (e.target.id || e.target.name || 'unnamed_field');
				localStorage.setItem(fieldKey, e.target.value);

				// Tunggu Bapak berhenti mengetik selama 1 detik, lalu ubah status jadi "Tersimpan"
				clearTimeout(typingTimer);
				typingTimer = setTimeout(() => {
					document.getElementById('draft-text').innerText = 'Draft tersimpan lokal';
					document.getElementById('draft-icon').className = 'fa-solid fa-cloud-check text-green-400';
					
					// Sembunyikan popup perlahan setelah 3 detik agar tidak mengganggu layar
					setTimeout(() => {
						draftStatus.classList.add('opacity-0', 'translate-y-5');
					}, 3000);
				}, 1000);
			}
		});

		// 3. Keajaiban: Mengembalikan draft (Sekarang berupa fungsi agar bisa dipanggil kapan saja)
        window.restoreOfflineDrafts = function() {
            const inputs = document.querySelectorAll('#dynamic-form textarea, #dynamic-form input[type="text"], #dynamic-form input[type="number"]');
            inputs.forEach(input => {
                const fieldKey = 'draft_' + (input.id || input.name || 'unnamed_field');
                const savedDraft = localStorage.getItem(fieldKey);
                
                // Jika ada draft lama DAN formnya saat ini sedang kosong
                if (savedDraft && !input.value) {
                    input.value = savedDraft;
                    // Beri efek highlight hijau sejenak agar Bapak sadar datanya dikembalikan
                    input.classList.add('ring-2', 'ring-green-400', 'bg-green-50', 'dark:bg-green-900/20');
                    setTimeout(() => input.classList.remove('ring-2', 'ring-green-400', 'bg-green-50', 'dark:bg-green-900/20'), 2500);
                }
            });
        };
		
		// --- LOGIKA SEARCHABLE DROPDOWN CUSTOM ---

		// Fungsi menyusun opsi dropdown dari database
		function renderDropdown(dropdownId, dataArray, inputId) {
		  const dropdown = document.getElementById(dropdownId);
		  dropdown.innerHTML = ""; // Bersihkan dulu
		  
		  if(dataArray && dataArray.length > 0) {
			dataArray.forEach(item => {
			  let div = document.createElement("div");
			  div.className = "px-4 py-2 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600 text-gray-800 dark:text-white transition-colors";
			  div.innerText = item;
			  div.onclick = function() {
				document.getElementById(inputId).value = item;
				dropdown.classList.add("hidden"); // Tutup setelah dipilih
			  };
			  dropdown.appendChild(div);
			});
		  }
		}

		// Fungsi filter saat mengetik
		function filterDropdown(inputId, dropdownId) {
		  const inputVal = document.getElementById(inputId).value.toLowerCase();
		  const dropdown = document.getElementById(dropdownId);
		  const items = dropdown.getElementsByTagName("div");
		  
		  dropdown.classList.remove("hidden"); // Munculkan saat mengetik
		  let adaYangCocok = false;
		  
		  for (let i = 0; i < items.length; i++) {
			let teksOpsi = items[i].innerText.toLowerCase();
			if (teksOpsi.indexOf(inputVal) > -1) {
			  items[i].style.display = "";
			  adaYangCocok = true;
			} else {
			  items[i].style.display = "none";
			}
		  }
		  
		  // Jika sedang mengetik dan tidak ada di database, biarkan dropdown tertutup (jadi teks bebas)
		  if (!adaYangCocok) {
			dropdown.classList.add("hidden");
		  }
		}

		// Fungsi buka/tutup saat diklik
		function toggleDropdown(dropdownId) {
		  document.getElementById(dropdownId).classList.toggle("hidden");
		}

		// Menutup dropdown jika pengguna mengklik area luar
		document.addEventListener('click', function(event) {
		  if (!event.target.closest('.relative')) {
			const dJenis = document.getElementById('jenisDropdown');
			const dBentuk = document.getElementById('bentukDropdown');
			if(dJenis) dJenis.classList.add('hidden');
			if(dBentuk) dBentuk.classList.add('hidden');
		  }
		});
		
		// =========================================================================
		// LOGIKA FORM DINAMIS KONSULTASI (VERSI 2.0 - REAL-TIME & AUTO-FILL FIX)
		// =========================================================================

		// 1. Mesin Pemroses Auto-Fill & Rangkuman secara Real-Time
		function prosesKonsultasiRealTime() {
			const statusField = document.querySelector('[name="Status_Konsulti"]');
			const targetMainField = document.querySelector('[name="Nama_Konsulti"]');
			
			// Jika form saat ini bukan form Konsultasi, matikan mesin
			if (!statusField || !targetMainField) return;

			const status = statusField.value;
			let hasilRangkuman = targetMainField.value; // Ambil value asli jika ada (untuk edit mode)

			// --- GRUP SISWA ---
			if (status === 'Siswa') {
				const namaField = document.querySelector('[name="dyn_Siswa_Nama"]');
				const jkField = document.querySelector('[name="dyn_Siswa_JK"]');
				const kelasField = document.querySelector('[name="dyn_Siswa_Kelas"]');
				const nisnField = document.querySelector('[name="dyn_Siswa_NISN"]');
				
				// Auto-Fill Paksa: Mencari data siswa meskipun diklik dari dropdown cerdas
				if (namaField && namaField.value && metaData.siswa) {
					const dataSiswa = Siswa.pilih(namaField.value, namaField.dataset.nisn);
					if(!dataSiswa && nisnField) nisnField.value = '-';
					if (dataSiswa) {
						if(nisnField && nisnField.value !== (dataSiswa.nisn || '-')) nisnField.value = dataSiswa.nisn || '-';
						if(kelasField && kelasField.value !== dataSiswa.kelas) kelasField.value = dataSiswa.kelas || '-';
						if(jkField && jkField.value !== dataSiswa.kelamin) jkField.value = dataSiswa.kelamin || '-';
					}
				}
				
				if (namaField && namaField.value) {
					hasilRangkuman = `${namaField.value} (NISN: ${nisnField ? nisnField.value : '-'} | ${jkField ? jkField.value : '-'} | Kelas: ${kelasField ? kelasField.value : '-'})`;
				}
			} 
			// --- GRUP ORANG TUA ---
			else if (status === 'Orangtua') {
				const namaOrtu = document.querySelector('[name="dyn_Orangtua_Nama"]');
				const hp = document.querySelector('[name="dyn_Orangtua_HP"]');
				const namaAnakField = document.querySelector('[name="dyn_Orangtua_Siswa"]');
				const kelasAnakField = document.querySelector('[name="dyn_Orangtua_Kelas"]');
				const nisnAnakField = document.querySelector('[name="dyn_Orangtua_NISN"]');
				
				// Auto-Fill Paksa untuk Anak dari Orang Tua
				if (namaAnakField && namaAnakField.value && metaData.siswa) {
					const dataSiswa = Siswa.pilih(namaAnakField.value, namaAnakField.dataset.nisn);
					if(!dataSiswa && nisnAnakField) nisnAnakField.value = '-';
					if (dataSiswa) {
						if(nisnAnakField && nisnAnakField.value !== dataSiswa.nisn) nisnAnakField.value = dataSiswa.nisn || '-';
						if(kelasAnakField && kelasAnakField.value !== dataSiswa.kelas) kelasAnakField.value = dataSiswa.kelas || '-';
					}
				}

				if (namaOrtu && namaOrtu.value) {
					hasilRangkuman = `${namaOrtu.value} (HP: ${hp && hp.value ? hp.value : '-'}) - Orangtua dari: ${namaAnakField && namaAnakField.value ? namaAnakField.value : '-'} [Kelas ${kelasAnakField && kelasAnakField.value ? kelasAnakField.value : '-'}]`;
				}
			} 
			// --- GRUP GURU ---
			else if (status === 'Guru') {
				const namaGuru = document.querySelector('[name="dyn_Guru_Nama"]');
				const statusGuru = document.querySelector('[name="dyn_Guru_Status"]');
				if (namaGuru && namaGuru.value) {
					hasilRangkuman = `${namaGuru.value} (${statusGuru && statusGuru.value ? statusGuru.value : ''})`;
				}
			} 
			// --- GRUP UMUM ---
			else if (status === 'Umum') {
				const namaUmum = document.querySelector('[name="dyn_Umum_Nama"]');
				const statusUmum = document.querySelector('[name="dyn_Umum_Status"]');
				if (namaUmum && namaUmum.value) {
					hasilRangkuman = `${namaUmum.value} (${statusUmum && statusUmum.value ? statusUmum.value : 'Umum'})`;
				}
			}

			// Injeksi hasil ke kolom utama yang disembunyikan agar terkirim ke Database
			if (hasilRangkuman !== "") {
				targetMainField.value = hasilRangkuman;
			}
		}

		// 2. Observer untuk mereset tampilan awal saat form terbuka
		const formObserver = new MutationObserver((mutations) => {
			for (const mutation of mutations) {
				if (mutation.addedNodes.length) {
					const statusField = document.querySelector('[name="Status_Konsulti"]');
					if (statusField) {
						statusField.dispatchEvent(new Event('change', { bubbles: true }));
					}
				}
			}
		});
		const formContainer = document.getElementById('dynamic-form');
		if(formContainer) {
			formObserver.observe(formContainer, { childList: true, subtree: true });
		}

		// 3. Event Listener untuk mengatur Buka/Tutup kolom sesuai Status Konsulti & Ekstraksi Edit
		document.addEventListener('change', function(e) {
			if (e.target && e.target.name === 'Status_Konsulti') {
				const status = e.target.value;
				const allDynamicInputs = document.querySelectorAll('[name^="dyn_"]');
				const mainInputRow = document.querySelector('[name="Nama_Konsulti"]');
				
				// Sembunyikan kolom Nama_Konsulti asli (agar tidak membingungkan pengguna)
				if (mainInputRow) {
					const wrap = mainInputRow.closest('.flex-col') || mainInputRow.closest('div');
					if(wrap) wrap.style.display = 'none';
				}

				// Sembunyikan semua form khusus (dyn_) terlebih dahulu
				allDynamicInputs.forEach(input => {
					const wrapper = input.closest('.flex-col') || input.closest('div'); 
					if (wrapper) wrapper.style.display = 'none';
				});

				// Tampilkan hanya form khusus yang sesuai dengan pilihan dropdown
				if (status && status !== '--- Pilih Status ---') {
					const targetInputs = document.querySelectorAll(`[name^="dyn_${status}_"]`);
					targetInputs.forEach(input => {
						const wrapper = input.closest('.flex-col') || input.closest('div');
						if (wrapper) wrapper.style.display = 'flex'; 
					});

					// =========================================================
					// MESIN EKSTRAKSI BALIK (KHUSUS MODE EDIT)
					// =========================================================
					const dbKonsulti = mainInputRow ? mainInputRow.value : '';
					
					if (status === 'Siswa') {
						const fSiswa = document.querySelector('[name="dyn_Siswa_Nama"]');
						if (fSiswa && !fSiswa.value && dbKonsulti) {
							fSiswa.value = dbKonsulti.split(' (NISN:')[0].trim();
						}
					} 
					else if (status === 'Orangtua') {
						const fOrtu = document.querySelector('[name="dyn_Orangtua_Nama"]');
						const fHP = document.querySelector('[name="dyn_Orangtua_HP"]');
						const fAnak = document.querySelector('[name="dyn_Orangtua_Siswa"]');
						
						if (fOrtu && !fOrtu.value && dbKonsulti) {
							fOrtu.value = dbKonsulti.split(' (HP:')[0].trim();
							if (dbKonsulti.includes('(HP:')) {
								fHP.value = dbKonsulti.split('(HP: ')[1].split(')')[0].trim();
							}
							if (dbKonsulti.includes('- Orangtua dari: ')) {
								fAnak.value = dbKonsulti.split('- Orangtua dari: ')[1].split(' [')[0].trim();
							}
						}
					} 
					else if (status === 'Guru') {
						const fGuru = document.querySelector('[name="dyn_Guru_Nama"]');
						const fStatus = document.querySelector('[name="dyn_Guru_Status"]');
						
						if (fGuru && !fGuru.value && dbKonsulti) {
							fGuru.value = dbKonsulti.split(' (')[0].trim();
							if (dbKonsulti.includes('(')) {
								fStatus.value = dbKonsulti.split('(')[1].replace(')', '').trim();
							}
						}
					} 
					else if (status === 'Umum') {
						const fUmum = document.querySelector('[name="dyn_Umum_Nama"]');
						const fStatusUmum = document.querySelector('[name="dyn_Umum_Status"]');
						
						if (fUmum && !fUmum.value && dbKonsulti) {
							fUmum.value = dbKonsulti.split(' (')[0].trim();
							if (dbKonsulti.includes('(')) {
								fStatusUmum.value = dbKonsulti.split('(')[1].replace(')', '').trim();
							}
						}
					}
				}
			}
		});

		// 4. Memasang Sensor Ganda (Sensor Pintar)
		// Memantau setiap ketikan, perubahan, dan klik pada form agar data dirangkum seketika
		document.addEventListener('input', prosesKonsultasiRealTime);
		document.addEventListener('change', prosesKonsultasiRealTime);
		document.addEventListener('keyup', prosesKonsultasiRealTime);
		document.addEventListener('click', () => {
			// Jeda 100 milidetik memberikan waktu agar teks dari klik 'dropdown cerdas' masuk ke kolom input, baru dirangkum
			setTimeout(prosesKonsultasiRealTime, 100); 
		});
		
		// =========================================================================
		// LOGIKA DROPDOWN BERSARANG - PELANGGARAN FINAL
		// =========================================================================
		document.addEventListener('change', function(e) {
			if (e.target && e.target.name === 'Jenis_Pelanggaran') {
				const jenisTerpilih = e.target.value;
				const bentukField = document.querySelector('[name="Bentuk_Pelanggaran"]');

				if (bentukField) {
					bentukField.innerHTML = '<option value="">--- Pilih Bentuk Pelanggaran ---</option>';
					
					// Pasangkan datanya
					if (jenisTerpilih && jenisTerpilih !== '--- Pilih Jenis ---' && typeof metaData !== 'undefined' && metaData.bentukPelanggaran) {
						const bentukCocok = metaData.bentukPelanggaran.filter(b => b.Jenis_Pelanggaran === jenisTerpilih);
						
						bentukCocok.forEach(item => {
							if (item.Bentuk_Pelanggaran) {
								const opt = document.createElement('option');
								opt.value = item.Bentuk_Pelanggaran;
								opt.textContent = item.Bentuk_Pelanggaran;
								bentukField.appendChild(opt);
							}
						});
					}
				}
			}
		});
		
		// ==========================================
		// FITUR CETAK DAFTAR SISWA ASUH
		// ==========================================
		
		function openModalSiswaAsuh() {
			const gridContainer = document.getElementById('grid-kelas-asuh');
			document.getElementById('togglePilihSemua').checked = false;

			// Isi dropdown tahun ajaran
			const selAsuh = document.getElementById('selectTahunAjarAsuh');
			if (selAsuh && metaData.tahunAjar) {
				selAsuh.innerHTML = '<option value="Semua">-- Semua Tahun Ajaran --</option>' +
					metaData.tahunAjar.map(t => `<option value="${t}" ${t === (metaData.sekolah?.tahun_ajar || '') ? 'selected' : ''}>${t}</option>`).join('');
			} // Reset toggle
			gridContainer.innerHTML = ''; // Bersihkan

			if (metaData && metaData.siswa) {
				// 1. Ekstrak nama kelas yang unik dan urutkan
				const kelasSet = new Set();
				metaData.siswa.forEach(s => {
					if (s.kelas && s.kelas !== '-' && s.kelas !== 'NULL') kelasSet.add(s.kelas.trim());
				});
				
				// Urutkan kelas dengan cerdas (angka dulu baru huruf)
				const kelasArray = Array.from(kelasSet).sort((a, b) => a.localeCompare(b, undefined, {numeric: true}));

				// 2. Render Checkbox Modern (Warna Solid Saat Dipilih)
				kelasArray.forEach(kls => {
					gridContainer.innerHTML += `
						<label class="cursor-pointer relative group">
							<input type="checkbox" value="${kls}" class="peer sr-only checkbox-kelas-asuh" onchange="checkToggleSemuaStatus()" />
							<div class="rounded-xl border-2 border-slate-200 dark:border-slate-700 px-4 py-3 bg-white dark:bg-slate-800 hover:border-teal-400 dark:hover:border-teal-500 transition-all duration-300 peer-checked:border-teal-500 peer-checked:bg-teal-500 peer-checked:text-white dark:peer-checked:bg-teal-600 dark:peer-checked:border-teal-400 shadow-sm peer-checked:shadow-lg peer-checked:shadow-teal-500/40 flex items-center justify-between">
								<span class="font-bold text-sm tracking-wide text-slate-700 dark:text-slate-300 peer-checked:text-white dark:peer-checked:text-white transition-colors">${kls}</span>
								<i class="fa-solid fa-circle-check opacity-0 peer-checked:opacity-100 text-white transition-all transform scale-50 peer-checked:scale-125 drop-shadow-md"></i>
							</div>
						</label>
					`;
				});
			}

			// Tampilkan Animasi Buka
			document.getElementById('modalSiswaAsuh').classList.remove('hidden');
			setTimeout(() => { document.getElementById('modalSiswaAsuhContent').classList.remove('scale-95', 'opacity-0'); }, 10);
		}

		function closeModalSiswaAsuh() {
			document.getElementById('modalSiswaAsuhContent').classList.add('scale-95', 'opacity-0');
			setTimeout(() => { document.getElementById('modalSiswaAsuh').classList.add('hidden'); }, 300);
		}

		// Fungsi Sakelar Pilih Semua
		function toggleSemuaKelasAsuh(checkbox) {
			const checkboxes = document.querySelectorAll('.checkbox-kelas-asuh');
			checkboxes.forEach(cb => { cb.checked = checkbox.checked; });
		}

		// Fungsi agar sakelar 'Pilih Semua' mati otomatis jika ada satu kelas yang dibatalkan centangnya
		function checkToggleSemuaStatus() {
			const total = document.querySelectorAll('.checkbox-kelas-asuh').length;
			const checked = document.querySelectorAll('.checkbox-kelas-asuh:checked').length;
			document.getElementById('togglePilihSemua').checked = (total === checked && total > 0);
		}

		async function generateSiswaAsuhPDF() {
			// 1. Ambil Kelas yang dicentang
			const selectedCheckboxes = document.querySelectorAll('.checkbox-kelas-asuh:checked');
			if (selectedCheckboxes.length === 0) {
				Swal.fire('Pilih Kelas', 'Centang minimal satu kelas untuk dicetak.', 'warning');
				return;
			}
			
			const selectedClasses = Array.from(selectedCheckboxes).map(cb => cb.value);

			Swal.fire({ title: 'Menyusun Daftar Siswa...', html: 'Menggabungkan data dan menghitung demografi.', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

			// 2. Siapkan jsPDF
			const { jsPDF } = window.jspdf;
			const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [215.9, 330.2] });
			const s = metaData.sekolah || {};
			const pageWidth = doc.internal.pageSize.getWidth();
			const centerX = pageWidth / 2;

			// --- KOP SURAT ---
			doc.setFont(SUPERAPP_FONT, "normal");
			const urlKiri = s.logo_kiri || s.logo_url || ""; 
			if (urlKiri) { const imgD = await getBase64FromUrl(urlKiri); if (imgD) doc.addImage(imgD, 'PNG', 10, 10, 25, 25); }
			const urlKanan = s.logo_kanan || ""; 
			if (urlKanan) { const imgD2 = await getBase64FromUrl(urlKanan); if (imgD2) doc.addImage(imgD2, 'PNG', pageWidth - 35, 10, 25, 25); }

			let currentY = 15;
			currentY = window.SUPERAPP_KOP(doc, s, centerX);
			doc.setLineWidth(0.8); doc.line(10, currentY, pageWidth - 10, currentY); 
			doc.setLineWidth(0.3); doc.line(10, currentY + 1.2, pageWidth - 10, currentY + 1.2); 

			// --- JUDUL DOKUMEN ---
			currentY += 10;
			doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
			doc.text(`DAFTAR SISWA ASUH BIMBINGAN DAN KONSELING`, centerX, currentY, { align: 'center' });
			
			currentY += 5;
			doc.setFontSize(10);
			const tahunAsuh = document.getElementById('selectTahunAjarAsuh')?.value || 'Semua';
			const labelTahunAsuh = tahunAsuh === 'Semua' ? 'SEMUA TAHUN AJARAN' : tahunAsuh;
			doc.text(`TAHUN AJARAN ${labelTahunAsuh}`, centerX, currentY, { align: 'center' });
			
			currentY += 5;
			doc.setFont(SUPERAPP_FONT, "normal"); // Font normal, tidak bold
			// currentUser.nama tidak di-toUpperCase() agar mengikuti huruf kapital/kecil aslinya dari database
			doc.text(`Guru Bimbingan dan Konseling: ${currentUser.nama}`, centerX, currentY, { align: 'center' });
			
			currentY += 10;

			// =====================================================================
			// RINGKASAN GRAFIK (BARU): kartu angka, sebaran per kelas, proporsi L/P
			// Hanya menambah grafik di atas; tabel & grand total di bawah tidak diubah.
			// =====================================================================
			try {
				const NAVY_G = [15, 30, 50], BIRU_G = [128, 160, 196], ABU_G = [232, 235, 240], REDUP_G = [100, 100, 100];
				const dataGrafik = selectedClasses.map(kls => {
					const daftar = metaData.siswa.filter(st => st.kelas && st.kelas.trim() === kls);
					let l = 0, p = 0;
					daftar.forEach(st => {
						const g = String(st.kelamin || st.Jenis_Kelamin || '').toUpperCase();
						if (g.startsWith('L')) l++; else if (g.startsWith('P')) p++;
					});
					return { kelas: kls, l, p, total: daftar.length };
				});
				const totalSiswaG = dataGrafik.reduce((n, d) => n + d.total, 0);
				const totalLG = dataGrafik.reduce((n, d) => n + d.l, 0);
				const totalPG = dataGrafik.reduce((n, d) => n + d.p, 0);

				if (totalSiswaG > 0) {
					const XG = 15, WG = pageWidth - 30;
					const bawahG = doc.internal.pageSize.getHeight() - 18;
					const ruangG = tinggi => { if (currentY + tinggi > bawahG) { doc.addPage(); currentY = 20; } };
					const teksG = (tx, x, y, o = {}) => {
						doc.setFont(SUPERAPP_FONT, o.tebal ? 'bold' : 'normal'); doc.setFontSize(o.ukuran || 9);
						doc.setTextColor(...(o.warna || NAVY_G)); doc.text(String(tx), x, y, { align: o.rata || 'left' });
					};
					const judulG = tx => { teksG(tx, XG, currentY, { tebal: true, ukuran: 11 }); currentY += 6; };

					// 1) KARTU ANGKA
					ruangG(34);
					judulG('RINGKASAN SISWA ASUH');
					const kartu = [['Total Siswa Asuh', totalSiswaG], ['Laki-laki', totalLG], ['Perempuan', totalPG], ['Jumlah Kelas', selectedClasses.length]];
					const jarakK = 4, lebarK = (WG - jarakK * 3) / 4;
					kartu.forEach((k, n) => {
						const x = XG + n * (lebarK + jarakK);
						doc.setFillColor(...ABU_G); doc.rect(x, currentY, lebarK, 20, 'F');
						doc.setFillColor(...NAVY_G); doc.rect(x, currentY, lebarK, 1.2, 'F');
						teksG(k[1], x + lebarK / 2, currentY + 11.5, { tebal: true, ukuran: 16, rata: 'center' });
						teksG(k[0], x + lebarK / 2, currentY + 17, { ukuran: 8, warna: REDUP_G, rata: 'center' });
					});
					currentY += 28;

					// 2) BATANG BERSUSUN: SEBARAN SISWA PER KELAS
					const tinggiPlot = 45;
					ruangG(tinggiPlot + 24);
					judulG('Sebaran Siswa Asuh per Kelas');
					const maksData = Math.max(...dataGrafik.map(d => d.total), 1);
					const langkah = maksData <= 8 ? 2 : (maksData <= 20 ? 5 : (maksData <= 50 ? 10 : 20));
					const maksSumbu = Math.ceil(maksData / langkah) * langkah;
					const xPlot = XG + 8, wPlot = WG - 8, yAtas = currentY + 4, yDasar = yAtas + tinggiPlot;
					doc.setDrawColor(210, 214, 220); doc.setLineWidth(0.15);
					for (let v = 0; v <= maksSumbu; v += langkah) {
						const y = yDasar - (v / maksSumbu) * tinggiPlot;
						doc.line(xPlot, y, XG + WG, y);
						teksG(v, xPlot - 2, y + 1, { ukuran: 7, warna: REDUP_G, rata: 'right' });
					}
					const slot = wPlot / dataGrafik.length, lebarBatang = Math.min(slot * 0.62, 16);
					const ukuranLabel = slot < 9 ? 6 : 7;
					dataGrafik.forEach((d, n) => {
						const x = xPlot + n * slot + (slot - lebarBatang) / 2;
						const tL = (d.l / maksSumbu) * tinggiPlot, tP = (d.p / maksSumbu) * tinggiPlot;
						if (tL > 0) { doc.setFillColor(...NAVY_G); doc.rect(x, yDasar - tL, lebarBatang, tL, 'F'); }
						if (tP > 0) { doc.setFillColor(...BIRU_G); doc.rect(x, yDasar - tL - tP, lebarBatang, tP, 'F'); }
						teksG(d.total, x + lebarBatang / 2, yDasar - tL - tP - 1.5, { tebal: true, ukuran: ukuranLabel + 1, rata: 'center' });
						teksG(d.kelas, x + lebarBatang / 2, yDasar + 4.5, { ukuran: ukuranLabel, rata: 'center' });
					});
					doc.setDrawColor(...NAVY_G); doc.setLineWidth(0.3); doc.line(xPlot, yDasar, XG + WG, yDasar);
					// Legenda
					doc.setFillColor(...NAVY_G); doc.rect(XG + WG - 52, yDasar + 8, 3, 3, 'F'); teksG('Laki-laki', XG + WG - 48, yDasar + 10.5, { ukuran: 8 });
					doc.setFillColor(...BIRU_G); doc.rect(XG + WG - 26, yDasar + 8, 3, 3, 'F'); teksG('Perempuan', XG + WG - 22, yDasar + 10.5, { ukuran: 8 });
					currentY = yDasar + 20;

					// 2b) BATANG BERDAMPINGAN: JENIS KELAMIN PER KELAS
					{
						const tinggiPlot2 = 40;
						ruangG(tinggiPlot2 + 24);
						judulG('Perbandingan Laki-laki dan Perempuan per Kelas');
						const maksData2 = Math.max(...dataGrafik.map(d => Math.max(d.l, d.p)), 1);
						const langkah2 = maksData2 <= 8 ? 2 : (maksData2 <= 20 ? 5 : (maksData2 <= 50 ? 10 : 20));
						const maksSumbu2 = Math.ceil(maksData2 / langkah2) * langkah2;
						const xPlot2 = XG + 8, wPlot2 = WG - 8, yAtas2 = currentY + 4, yDasar2 = yAtas2 + tinggiPlot2;
						doc.setDrawColor(210, 214, 220); doc.setLineWidth(0.15);
						for (let v = 0; v <= maksSumbu2; v += langkah2) {
							const y = yDasar2 - (v / maksSumbu2) * tinggiPlot2;
							doc.line(xPlot2, y, XG + WG, y);
							teksG(v, xPlot2 - 2, y + 1, { ukuran: 7, warna: REDUP_G, rata: 'right' });
						}
						const slot2 = wPlot2 / dataGrafik.length, lebarSatu = Math.min(slot2 * 0.34, 8);
						const ukuranLabel2 = slot2 < 9 ? 6 : 7;
						dataGrafik.forEach((d, n) => {
							const xMulai = xPlot2 + n * slot2 + (slot2 - lebarSatu * 2 - 0.6) / 2;
							[[d.l, NAVY_G, 0], [d.p, BIRU_G, 1]].forEach(([nilai, warna, urut]) => {
								const x = xMulai + urut * (lebarSatu + 0.6), tinggi = (nilai / maksSumbu2) * tinggiPlot2;
								if (tinggi > 0) { doc.setFillColor(...warna); doc.rect(x, yDasar2 - tinggi, lebarSatu, tinggi, 'F'); }
								teksG(nilai, x + lebarSatu / 2, yDasar2 - tinggi - 1.5, { tebal: true, ukuran: ukuranLabel2 + 1, rata: 'center' });
							});
							teksG(d.kelas, xPlot2 + n * slot2 + slot2 / 2, yDasar2 + 4.5, { ukuran: ukuranLabel2, rata: 'center' });
						});
						doc.setDrawColor(...NAVY_G); doc.setLineWidth(0.3); doc.line(xPlot2, yDasar2, XG + WG, yDasar2);
						doc.setFillColor(...NAVY_G); doc.rect(XG + WG - 52, yDasar2 + 8, 3, 3, 'F'); teksG('Laki-laki', XG + WG - 48, yDasar2 + 10.5, { ukuran: 8 });
						doc.setFillColor(...BIRU_G); doc.rect(XG + WG - 26, yDasar2 + 8, 3, 3, 'F'); teksG('Perempuan', XG + WG - 22, yDasar2 + 10.5, { ukuran: 8 });
						currentY = yDasar2 + 20;
					}

					// 3) DONAT PROPORSI L/P
					ruangG(50);
					judulG('Proporsi Laki-laki dan Perempuan');
					const pusatX = XG + 24, pusatY = currentY + 22, rLuar = 20, rDalam = 12.5;
					const sektor = (a0, a1, warna) => {
						const n = Math.max(6, Math.ceil((a1 - a0) / (Math.PI / 36)));
						const titik = [];
						for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; titik.push([pusatX + rLuar * Math.cos(a), pusatY + rLuar * Math.sin(a)]); }
						for (let k = n; k >= 0; k--) { const a = a0 + (a1 - a0) * k / n; titik.push([pusatX + rDalam * Math.cos(a), pusatY + rDalam * Math.sin(a)]); }
						const rel = titik.slice(1).map((pt, k) => [pt[0] - titik[k][0], pt[1] - titik[k][1]]);
						doc.setFillColor(...warna); doc.setDrawColor(255, 255, 255); doc.setLineWidth(0.4);
						doc.lines(rel, titik[0][0], titik[0][1], [1, 1], 'FD', true);
					};
					const jumlahLP = totalLG + totalPG;
					if (jumlahLP > 0) {
						let sudut = -Math.PI / 2;
						[[totalLG, NAVY_G], [totalPG, BIRU_G]].forEach(([nilai, warna]) => {
							if (nilai > 0) { const akhir = sudut + (nilai / jumlahLP) * 2 * Math.PI; sektor(sudut, akhir, warna); sudut = akhir; }
						});
					}
					teksG(totalSiswaG, pusatX, pusatY + 1, { tebal: true, ukuran: 14, rata: 'center' });
					teksG('Siswa', pusatX, pusatY + 6, { ukuran: 8, warna: REDUP_G, rata: 'center' });
					const persen = n => jumlahLP > 0 ? Math.round((n / jumlahLP) * 1000) / 10 : 0;
					const xLegenda = XG + 58;
					[['Laki-laki', totalLG, NAVY_G], ['Perempuan', totalPG, BIRU_G]].forEach((r, n) => {
						const y = pusatY - 6 + n * 12;
						doc.setFillColor(...r[2]); doc.rect(xLegenda, y - 3.2, 4, 4, 'F');
						teksG(r[0], xLegenda + 7, y, { tebal: true, ukuran: 10 });
						teksG(`${r[1]} siswa  (${persen(r[1]).toString().replace('.', ',')}%)`, xLegenda + 7, y + 5, { ukuran: 9, warna: REDUP_G });
					});
					currentY = pusatY + rLuar + 10;

					// kembalikan pengaturan warna agar tabel di bawah tidak terpengaruh
					doc.setTextColor(0, 0, 0); doc.setDrawColor(0, 0, 0); doc.setLineWidth(0.1);
				}
			} catch (eGrafik) { console.warn('Grafik ringkasan siswa asuh gagal digambar:', eGrafik); }

			// --- VARIABEL GRAND TOTAL ---
			let grandTotalL = 0;
			let grandTotalP = 0;
			let grandTotalSiswa = 0;

			// --- LOOPING PER KELAS ---
			selectedClasses.forEach((kelas, idx) => {
				
				// Pastikan tidak menabrak batas bawah halaman sebelum mencetak judul kelas
				if (currentY > doc.internal.pageSize.getHeight() - 40) {
					doc.addPage();
					currentY = 20;
				}

				// Saring siswa khusus kelas ini dan urutkan abjad
				let siswaKelasIni = metaData.siswa.filter(student => student.kelas && student.kelas.trim() === kelas);
				siswaKelasIni.sort((a, b) => (a.nama || '').localeCompare(b.nama || ''));

				// Hitung L/P kelas ini
				let totalL = 0;
				let totalP = 0;

				const bodyData = siswaKelasIni.map((std, i) => {
					let genderRaw = (std.kelamin || std.Jenis_Kelamin || '-').toUpperCase();
					let jk = genderRaw.startsWith('P') ? 'P' : (genderRaw.startsWith('L') ? 'L' : '-');
					
					if (jk === 'L') { totalL++; grandTotalL++; }
					else if (jk === 'P') { totalP++; grandTotalP++; }
					
					grandTotalSiswa++;

					return [i + 1, std.nisn || '-', std.nama || '-', jk, std.kelas || '-', '']; // Kolom Keterangan Kosong
				});

				// Cetak Judul Kelas di atas Tabel
				doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
				doc.text(`Kelas: ${kelas}`, 15, currentY);

				// Tambahkan baris khusus "Rangkuman Kelas" di index paling bawah (Bottom Row)
				let totalKelas = totalL + totalP;
				bodyData.push([
					{ content: `Rangkuman Kelas ${kelas} :   Laki-laki = ${totalL} Siswa,   Perempuan = ${totalP} Siswa   |   Total Siswa = ${totalKelas} Siswa`, colSpan: 6, styles: { halign: 'center', fontStyle: 'bold', fillColor: [240, 248, 255], textColor: [0, 100, 150] } } // FillColor biru sangat pudar agar elegan
				]);

				// Render Tabel Kelas
				doc.autoTable({
					startY: currentY + 3,
					showHead: 'everyPage', // Header kolom ikut jika pindah halaman
					head: [['No', 'NISN', 'Nama Lengkap Siswa', 'L/P', 'Kelas', 'Keterangan']],
					body: bodyData,
					theme: 'grid',
					styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 2, lineColor: 0, lineWidth: 0.1, textColor: 0 },
					headStyles: { fillColor: [230, 230, 230], fontStyle: 'bold', halign: 'center', valign: 'middle' },
					columnStyles: { 
						0: { cellWidth: 10, halign: 'center' },
						1: { cellWidth: 25, halign: 'center' },
						2: { cellWidth: 'auto' }, // Nama ambil sisa ruang
						3: { cellWidth: 12, halign: 'center' },
						4: { cellWidth: 20, halign: 'center' },
						5: { cellWidth: 35 } // Keterangan
					},
					margin: { left: 15, right: 15 }
				});

				// Update kursor Y untuk kelas berikutnya (diberi jarak spasi sedikit)
				currentY = doc.lastAutoTable.finalY + 12;
			});

			// --- GRAND TOTAL AKBAR ---
			if (currentY > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); currentY = 20; }
			
			doc.autoTable({
				startY: currentY,
				body: [
					['Total Kelas yang Diasuh', `${selectedClasses.length} Kelas`],
					['Total Semua Siswa Laki-laki (L)', `${grandTotalL} Siswa`],
					['Total Semua Siswa Perempuan (P)', `${grandTotalP} Siswa`],
					['Total Seluruh Siswa', `${grandTotalSiswa} Siswa`]
				],
				theme: 'grid',
				styles: { font: SUPERAPP_FONT, fontSize: 11, cellPadding: 3, lineColor: 0, lineWidth: 0.1, textColor: 0 },
				columnStyles: { 
					0: { cellWidth: 80, fontStyle: 'bold', fillColor: [245, 245, 245] }, 
					1: { cellWidth: 40, halign: 'center', fontStyle: 'bold' } 
				},
				margin: { left: 15 } // Rata kiri elegan
			});

			// --- TANDA TANGAN ---
			let finalY = doc.lastAutoTable.finalY + 15;
			if(finalY > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); finalY = 30; }

			doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(11);
			doc.text(`${SUPERAPP_KOTA()}, ${tglCetak()}`, centerX, finalY, { align: 'center' });
			doc.text("Guru Bimbingan dan Konseling", centerX, finalY + 5, { align: 'center' });
			
			finalY += 25;
			doc.setFont(SUPERAPP_FONT, "bold"); 
			doc.text(currentUser.nama, centerX, finalY, { align: 'center' });
			
			doc.setFont(SUPERAPP_FONT, "normal"); 
			doc.text(`${SUPERAPP_NOID(currentUser.status_id, currentUser.nip || '-')}`, centerX, finalY + 5, { align: 'center' });

			Swal.close();
			closeModalSiswaAsuh();
			try { 
				const blob = doc.output('blob'); 
				window.open(URL.createObjectURL(blob), '_blank'); 
			} catch (e) { 
				doc.save(`Daftar_Siswa_Asuh_BK.pdf`); 
			}
		}
// PILIHAN AWAL laporan/cetak mengikuti periode aktif di Ruang Data (tetap bisa diganti, termasuk "Semua").
(function () {
    const tahun = ['stat', 'lap-akhir', 'cover', 'pel', 'pres', 'jurnal'].map(p => '#' + p + '-tahun-ajar').concat('#input-tahun-360', '#selectTahunAjarLaporan', '#selectTahunAjarAsuh');
    const smt = ['stat', 'lap-akhir', 'cover', 'pel', 'pres'].map(p => '#' + p + '-semester');
    function isi(ids, nilai) {
        if (!nilai) return;
        document.querySelectorAll(ids.join(',')).forEach(el => {
            if (el.dataset.periodeAwal || ![...el.options].some(o => o.value === nilai)) return;
            el.value = nilai;
            el.dataset.periodeAwal = '1';
        });
    }
    new MutationObserver(() => {
        isi(tahun, metaData?.sekolah?.tahun_ajar);
        isi(smt, metaData?.sekolah?.semester);
    }).observe(document.body, { childList: true, subtree: true });
})();
