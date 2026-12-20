// ==========================================
        // KONFIGURASI API & TEMA ALERT (FORMAL)
        // ==========================================
        const API_URL = SUPERAPP_CONFIG.fn("biodata-api");
        const SUPABASE_ANON_KEY = SUPERAPP_CONFIG.SUPABASE_ANON_KEY; // ambil dari Settings -> API -> anon public

        const Toast = Swal.mixin({ 
            toast: true, position: 'top-end', showConfirmButton: false, timer: 3000,
            customClass: { popup: 'shadow-sm border rounded' }
        });

        // Tema Alert Kontrol Panel
        const swalFormal = Swal.mixin({
            customClass: {
                popup: 'rounded border shadow-lg',
                confirmButton: 'btn btn-primary-custom px-4 mx-2 fw-bold',
                cancelButton: 'btn btn-light border px-4 mx-2 text-dark'
            },
            buttonsStyling: false
        });

        // Ganti fungsi bawaan Swal agar otomatis memanggil tema formal
        window.Swal = swalFormal;
        
        // DROPDOWN DATA
        const DROPDOWN_OPTIONS = {
            "Jenis_Kelamin": ["Laki-laki", "Perempuan"],
            "Agama": ["Islam", "Kristen", "Katolik", "Hindu", "Buddha", "Khonghucu"],
            "Status_Sekolah": ["Aktif", "Lulus", "Keluar", "Pindah"],
            "Status_Anak": ["Kandung", "Tiri", "Angkat", "Yatim", "Piatu", "Yatim Piatu"],
            "Status_Ayah": ["Hidup", "Hidup - Cerai", "Hidup - Pisah", "Meninggal", "Tidak Diketahui", "Tiri/Sambung", "Angkat"],
            "Status_Ibu": ["Hidup", "Hidup - Cerai", "Hidup - Pisah", "Meninggal", "Tidak Diketahui", "Tiri/Sambung", "Angkat"],
            "Gol_Darah": ["A", "B", "AB", "O", "-"],
            "Kelas": [] 
        };

        // FIELD MAP
        const fieldMap = {
            "DATA UTAMA": { "NISN": "NISN", "Nama Lengkap": "Nama_Lengkap", "Kelas": "Kelas", "Status Sekolah": "Status_Sekolah" },
            "IDENTITAS PRIBADI": { "Nama Panggilan": "Nama_Panggilan", "Tempat Lahir": "Tempat_Lahir", "Tanggal Lahir": "Tanggal_Lahir", "Jenis Kelamin": "Jenis_Kelamin", "Agama": "Agama", "Anak Ke-": "Anak_Ke", "Dari Bersaudara": "Dari_Bersaudara", "Status Anak": "Status_Anak", "Alamat Lengkap": "Alamat_Siswa", "Tinggal Bersama": "Tinggal_Bersama", "Jarak Rumah (km)": "Jarak_Rumah", "No HP Siswa": "No_HP_Siswa" },
            "FISIK & KESEHATAN": { "Gol. Darah": "Gol_Darah", "Tinggi (cm)": "Tinggi_Badan", "Berat (kg)": "Berat_Badan", "Riwayat Penyakit": "Riwayat_Penyakit", "Riwayat Pengobatan": "Riwayat_Pengobatan" },
            "MINAT & BAKAT": { "Hobi": "Hobi", "Minat": "Minat", "Minat Mata Pelajaran": "Minat_Mapel", "Hal Disukai": "Hal_Disukai", "Hal Tidak Disukai": "Hal_Tidak_Disukai", "Cita-cita": "Cita_Cita" },
            "AKADEMIK": { "Asal Sekolah Sebelumnya": "Asal_Sekolah", "Riwayat Tinggal Kelas": "Riwayat_Tinggal_Kelas" },
            "DATA AYAH": { "Nama Ayah": "Nama_Ayah", "Status Ayah": "Status_Ayah", "Pekerjaan": "Pek_Ayah", "Penghasilan": "Penghasilan_Ayah", "Alamat": "Alamat_Ayah", "No HP": "No_HP_Ayah" },
            "DATA IBU": { "Nama Ibu": "Nama_Ibu", "Status Ibu": "Status_Ibu", "Pekerjaan": "Pek_Ibu", "Penghasilan": "Penghasilan_Ibu", "Alamat": "Alamat_Ibu", "No HP": "No_HP_Ibu" },
            "WALI SISWA": { "Nama Wali": "Nama_Wali", "Hubungan": "Hubungan_Wali", "Alamat Wali": "Alamat_Wali", "No HP Wali": "No_HP_Wali" }
        };

        let currentUser = null; let currentSiswaData = null; let isGuruEditing = false; let appConfig = {};

        // --- ROLE & HAK AKSES ---
        function isAdmin() { return !!(currentUser && currentUser.role === 'ADMIN'); }
        function applyRoleUI() {
            document.querySelectorAll('.admin-only').forEach(el => el.classList.toggle('d-none', !isAdmin()));
        }
        let allStudentsData = []; let currentDataPage = 1; let dataRowsPerPage = 10; let filterKelasValue = ""; let searchKeywordValue = "";
        let filterGenderValue = ""; let filterStatusValue = ""; let sortField = "Nama_Lengkap"; let sortDir = "asc"; let lastFilteredStudents = [];
        let chartKelasInstance = null; let chartGenderInstance = null; let chartStatusInstance = null;
        let allPendingRequests = []; let reqCurrentPage = 1; let reqRowsPerPage = 5;
        let formDirty = false;
        const FIELD_WAJIB_LENGKAP = ["Nama_Lengkap", "NISN", "Kelas", "Status_Sekolah", "Jenis_Kelamin"];
        // Field ini hanya boleh diubah oleh Guru BK (ADMIN). Kalau siswa yang edit, field ini dikunci (read-only)
        // di form, dan kalaupun tetap terkirim, backend akan mengabaikan perubahannya.
        const FIELD_TERKUNCI_SISWA = ["NISN", "Nama_Lengkap", "Kelas", "Status_Sekolah", "Jenis_Kelamin"];

        // Header kolom template Excel Import Massal, urutannya sengaja mengikuti
        // key PascalCase yang sama dipakai form Tambah/Edit Siswa & backend (SISWA_COLUMN_MAP).
        const TEMPLATE_HEADERS = [
            "NISN", "Nama_Lengkap", "Kelas", "Jenis_Kelamin", "Nama_Panggilan", "Tempat_Lahir", "Tanggal_Lahir",
            "Agama", "Anak_Ke", "Dari_Bersaudara", "Alamat_Siswa", "Tinggal_Bersama", "Jarak_Rumah", "No_HP_Siswa",
            "Gol_Darah", "Riwayat_Penyakit", "Riwayat_Pengobatan", "Tinggi_Badan", "Berat_Badan",
            "Hobi", "Minat", "Minat_Mapel", "Hal_Disukai", "Hal_Tidak_Disukai", "Cita_Cita", "Asal_Sekolah", "Riwayat_Tinggal_Kelas",
            "Status_Sekolah", "Nama_Ayah", "Status_Ayah", "Pek_Ayah", "Penghasilan_Ayah", "Alamat_Ayah", "No_HP_Ayah",
            "Nama_Ibu", "Status_Ibu", "Pek_Ibu", "Penghasilan_Ibu", "Alamat_Ibu", "No_HP_Ibu", "Status_Anak",
            "Nama_Wali", "Alamat_Wali", "No_HP_Wali", "Hubungan_Wali"
        ];
        let importPreviewRows = [];
        let allTeachersData = [];
        let importTeacherPreviewRows = [];
        const TEACHER_TEMPLATE_HEADERS = ["Nama", "Status_ID", "Nomor_Identitas", "Jabatan", "Pangkat", "Golongan", "Kelamin", "Kelas"];

        // --- INIT ---
        window.onload = async () => {
            try { const savedTheme = localStorage.getItem('biodata_theme'); if (savedTheme === 'dark') setTheme('dark'); } catch(e) {}
            if(API_URL.includes("APPS_SCRIPT_KAMU")) return Swal.fire('Perhatian', 'Konfigurasi URL API belum diatur!', 'warning');
            
            const res = await postData('get_config');
            if(res && res.status === 'success') {
                appConfig = res;
                applyKelasDropdowns(res.listKelas);
            }
            showLoading(false);
        };

        // Isi ulang semua dropdown "Kelas" di seluruh aplikasi dari satu sumber
        // (dipanggil saat load awal & setiap kali daftar kelas berubah lewat
        // menu Pengaturan > Manajemen Kelas).
        function applyKelasDropdowns(listKelas) {
            DROPDOWN_OPTIONS["Kelas"] = listKelas || [];
            const selAdd = document.getElementById('addKelas');
            if (selAdd) { selAdd.innerHTML = '<option value="">- Pilih -</option>'; DROPDOWN_OPTIONS["Kelas"].forEach(k => selAdd.innerHTML += `<option value="${k}">${k}</option>`); }
            const selTeacherKelas = document.getElementById('teacherKelas');
            if (selTeacherKelas) { selTeacherKelas.innerHTML = '<option value="">- Bukan Wali Kelas -</option>'; DROPDOWN_OPTIONS["Kelas"].forEach(k => selTeacherKelas.innerHTML += `<option value="${k}">${k}</option>`); }
            const selFilter = document.getElementById('filterKelasInput');
            if (selFilter) { selFilter.innerHTML = '<option value="">Semua Kelas</option>'; DROPDOWN_OPTIONS["Kelas"].forEach(k => selFilter.innerHTML += `<option value="${k}">${k}</option>`); }
            populatePromoteKelasSelects();
        }

        // --- UTILS ---
        function togglePassword() {
            const input = document.getElementById('password'); const icon = document.getElementById('toggleIcon');
            if(input.type === "password") { input.type = "text"; icon.classList.replace("fa-eye", "fa-eye-slash"); } 
            else { input.type = "password"; icon.classList.replace("fa-eye-slash", "fa-eye"); }
        }
        // peringatan Caps Lock pada kolom password
        (function () {
            const pw = document.getElementById('password'), w = document.getElementById('capsPeringatan');
            if (!pw || !w) return;
            const cek = e => { if (e.getModifierState) w.hidden = !e.getModifierState('CapsLock'); };
            pw.addEventListener('keydown', cek); pw.addEventListener('keyup', cek); pw.addEventListener('blur', () => { w.hidden = true; });
        })();
        function showAppInfo() { new bootstrap.Modal(document.getElementById('infoModal')).show(); }
        function convertToLH3(url) {
            if (!url) return "https://via.placeholder.com/150";
            if (url.startsWith('data:')) return url;
            if (url.includes('lh3.googleusercontent')) return url;
            let id = "";
            if (url.includes('id=')) id = url.split('id=')[1];
            else if (url.includes('/d/')) id = url.match(/\/d\/(.+?)\//)?.[1];
            return id ? `https://lh3.googleusercontent.com/d/${id}` : url;
        }
        // --- FOTO SISWA: bila belum ada foto, tampilkan ikon laki-laki / perempuan ---
        function avatarGender(jk) {
            const j = String(jk || '').toLowerCase();
            const p = j.startsWith('p'), l = j.startsWith('l');
            const bg = p ? '#ffedd5' : l ? '#dbeafe' : '#e2e8f0', tubuh = p ? '#f97316' : l ? '#1e3a8a' : '#64748b', kulit = p ? '#fdba74' : l ? '#93c5fd' : '#cbd5e1';
            const rambut = p ? '<path d="M28 50c-2-22 8-32 22-32s24 10 22 32c0 8-3 14-6 16V46H34v20c-3-2-6-8-6-16z" fill="'+tubuh+'"/>'
                             : l ? '<path d="M35 43C33 27 41 23 50 23S67 27 65 43C61 37 57 35 50 35S39 37 35 43z" fill="'+tubuh+'"/>' : '';
            const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="'+bg+'"/>'
                + (p ? rambut : '') + '<path d="M16 100c2-18 16-28 34-28s32 10 34 28z" fill="'+tubuh+'"/>'
                + '<rect x="44" y="60" width="12" height="14" rx="5" fill="'+kulit+'"/><ellipse cx="50" cy="45" rx="14" ry="16" fill="'+kulit+'"/>' + (l ? rambut : '')
                + (p ? '<path d="M36 40c6-2 12-6 14-12 4 6 9 10 14 12-1-10-7-16-14-16s-13 6-14 16z" fill="'+tubuh+'"/>' : '') + '</svg>';
            return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        }
        function fotoSiswaSrc(s) { return bdKosong(s && s.Foto_URL) ? avatarGender(s && s.Jenis_Kelamin) : convertToLH3(s.Foto_URL); }
        // atribut untuk <img>: jatuh ke ikon bila tautan foto rusak
        function fotoOnError(s) { return `onerror="this.onerror=null;this.src=avatarGender('${(s && s.Jenis_Kelamin) || ''}')"`; }
        function setFotoEl(el, s) { if (!el) return; el.onerror = () => { el.onerror = null; el.src = avatarGender(s && s.Jenis_Kelamin); }; el.src = fotoSiswaSrc(s); }

        function formatRupiah(n) { return n ? new Intl.NumberFormat('id-ID', {style:'currency', currency:'IDR', minimumFractionDigits:0}).format(String(n).replace(/[^0-9]/g,'')) : "-"; }
        function formatTanggal(d) { if(!d) return "-"; const date = new Date(d); return isNaN(date) ? d : new Intl.DateTimeFormat('id-ID', {dateStyle:'long'}).format(date); }
        function showLoading(show) { document.getElementById('loading').style.display = show ? 'flex' : 'none'; }

        // --- DARK MODE ---
        function toggleDarkMode() {
            const isDark = document.body.getAttribute('data-theme') === 'dark';
            setTheme(isDark ? 'light' : 'dark');
        }
        function setTheme(theme) {
            document.body.setAttribute('data-theme', theme);
            const btn = document.getElementById('themeToggleBtn');
            if (btn) btn.innerHTML = theme === 'dark' ? '<i class="fas fa-sun"></i>' : '<i class="fas fa-moon"></i>';
            try { localStorage.setItem('biodata_theme', theme); } catch(e) {}
            try { if (typeof allStudentsData !== 'undefined' && allStudentsData.length) renderCharts(bhCakupan()); } catch(e) {}
        }

        // --- SALIN NISN ---
        function copyNISN(nisn) {
            const text = String(nisn);
            const done = () => Toast.fire({ icon: 'success', title: `NISN disalin: ${text}` });
            const fail = () => Toast.fire({ icon: 'error', title: 'Gagal menyalin NISN' });
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).then(done).catch(fail);
            } else {
                try {
                    const tmp = document.createElement('textarea'); tmp.value = text; document.body.appendChild(tmp);
                    tmp.select(); document.execCommand('copy'); document.body.removeChild(tmp); done();
                } catch (e) { fail(); }
            }
        }

        // --- HIGHLIGHT KATA KUNCI PENCARIAN ---
        function highlightText(text, keyword) {
            const safeText = text || '';
            if (!keyword) return safeText;
            const idx = safeText.toLowerCase().indexOf(keyword.toLowerCase());
            if (idx === -1) return safeText;
            return safeText.substring(0, idx) + '<mark class="search-hit">' + safeText.substring(idx, idx + keyword.length) + '</mark>' + safeText.substring(idx + keyword.length);
        }

        // --- SKELETON LOADING (Tabel & Kartu Mobile) ---
        function renderTableSkeleton(rows = 5) {
            const tbody = document.getElementById('tabelSiswaBody');
            if (tbody) {
                tbody.innerHTML = Array.from({ length: rows }).map(() => `
                    <tr>
                        <td class="text-center"><div class="skeleton-line" style="width:16px;height:16px;display:inline-block;"></div></td>
                        <td class="text-center"><div class="skeleton-line" style="width:20px;margin:0 auto;"></div></td>
                        <td class="text-center"><div class="skeleton-line skeleton-circle mx-auto"></div></td>
                        <td><div class="skeleton-line mb-2" style="width:70%;"></div><div class="skeleton-line" style="width:40%;"></div></td>
                        <td><div class="skeleton-line" style="width:60%;"></div></td>
                        <td><div class="skeleton-line" style="width:40%;"></div></td>
                        <td><div class="skeleton-line" style="width:50%;"></div></td>
                        <td class="text-center"><div class="skeleton-line" style="width:60%;"></div></td>
                    </tr>`).join('');
            }
            const cards = document.getElementById('dataCardsMobile');
            if (cards) {
                cards.innerHTML = Array.from({ length: 3 }).map(() => `
                    <div class="student-mobile-card">
                        <div class="sm-top">
                            <div class="skeleton-line skeleton-circle"></div>
                            <div class="flex-grow-1">
                                <div class="skeleton-line mb-2" style="width:60%;"></div>
                                <div class="skeleton-line" style="width:40%;"></div>
                            </div>
                        </div>
                    </div>`).join('');
            }
        }

        // --- FILTER PERSISTEN (localStorage) ---
        let filtersRestored = false;
        function saveFiltersToStorage() {
            try {
                localStorage.setItem('biodata_filters', JSON.stringify({
                    kelas: filterKelasValue, gender: filterGenderValue, status: filterStatusValue, search: searchKeywordValue
                }));
            } catch (e) {}
        }
        function restoreFiltersFromStorage() {
            if (filtersRestored) return;
            filtersRestored = true;
            try {
                const saved = JSON.parse(localStorage.getItem('biodata_filters') || 'null');
                if (!saved) return;
                if (saved.kelas) document.getElementById('filterKelasInput').value = saved.kelas;
                if (saved.gender) document.getElementById('filterGenderInput').value = saved.gender;
                if (saved.status) document.getElementById('filterStatusInput').value = saved.status;
                if (saved.search) document.getElementById('searchNameInput').value = saved.search;
                filterKelasValue = saved.kelas || ""; filterGenderValue = saved.gender || "";
                filterStatusValue = saved.status || ""; searchKeywordValue = saved.search || "";
            } catch (e) {}
        }

        // Sesi (token) habis/tidak valid: muat ulang ke halaman login.
        let _sesiBerakhirTampil = false;
        function sesiBerakhir(pesan) {
            if (_sesiBerakhirTampil) return;
            _sesiBerakhirTampil = true;
            Swal.fire({ icon: 'info', title: 'Sesi Berakhir', text: pesan || 'Silakan login ulang.', confirmButtonText: 'OK' })
                .then(() => location.reload());
        }

        // --- API ---
        async function postData(action, data = {}, silent = false) {
            if (!silent) showLoading(true);
            try {
                const res = await fetch(API_URL, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'apikey': SUPABASE_ANON_KEY,
                        'Authorization': 'Bearer ' + SUPABASE_ANON_KEY
                    },
                    body: JSON.stringify({ action, username: currentUser ? currentUser.username : null, token: currentUser ? currentUser.token : undefined, ...data })
                });
                const json = await res.json();
                if (!silent) showLoading(false);
                if (json && json.code === 'SESI_HABIS') { sesiBerakhir(json.message); return null; }
                return json;
            } catch (e) {
                if (!silent) showLoading(false);
                Swal.fire('Koneksi Gagal', 'Sistem tidak dapat terhubung ke server database.', 'error'); return null;
            }
        }

        // --- AUTH ---
        document.getElementById('loginForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const res = await postData('login', { username: document.getElementById('username').value, password: document.getElementById('password').value });
            if (res && res.status === 'success') {
                currentUser = res;
                await refreshAppConfig();   // setelah login: muat konfigurasi LENGKAP (sebelum login hanya versi terbatas)
                
                // Pisahkan sapaan berdasarkan Role
                let kalimatSapaan = (res.role === 'ADMIN' || res.role === 'GURU') ? `Selamat bertugas, ${res.nama || 'Guru BK'}` : `Halo, Selamat datang ${res.nama || 'Siswa'}!`;
                
                Swal.fire({
                    icon: 'success', title: 'Otentikasi Berhasil', text: kalimatSapaan, timer: 2000, showConfirmButton: false
                }).then(() => {
                    document.getElementById('loginPage').classList.add('d-none');
                    if (res.role === 'ADMIN' || res.role === 'GURU') {
                        document.getElementById('guruPage').classList.remove('d-none');
                        document.getElementById('guruNameDisplay').innerText = res.nama;
                        document.getElementById('guruNipDisplay').innerText = (res.status_id || "NIP") + ": " + (res.nip || "-");
                        applyRoleUI();
                        loadDashboard();
                    } else {
                        document.getElementById('siswaPage').classList.remove('d-none');
                        renderSiswaProfile(res.data);
                    }
                });
            } else {
                Swal.fire({ icon: 'error', title: 'Akses Ditolak', text: 'Pastikan Username dan Password yang Anda masukkan benar.' });
            }
        });

        function logout() { 
            Swal.fire({
                title: 'Konfirmasi Keluar', text: "Apakah Anda yakin ingin mengakhiri sesi ini?", icon: 'question',
                showCancelButton: true, confirmButtonText: 'Ya, Keluar'
            }).then((result) => {
                if (result.isConfirmed) { Swal.fire({ title: 'Sesi Diakhiri', timer: 1000, showConfirmButton: false }).then(() => location.reload()); }
            });
        }

        // --- GURU DASHBOARD MAIN ---
        async function loadDashboard() { loadAllStudents(); loadRequests(); }

        // --- FITUR DATA SISWA ---
        async function loadAllStudents() {
            renderTableSkeleton();
            const res = await postData('get_all_students', {}, true);
            if (res && res.status === 'success') {
                allStudentsData = res.data; populateClassFilter(); restoreFiltersFromStorage(); updateBerandaOverview(); renderDataStudentTable(); 
            }
        }

        function populateClassFilter() {
            const sel = document.getElementById('filterKelasInput');
            if(sel.options.length <= 1 && DROPDOWN_OPTIONS["Kelas"]){
                 DROPDOWN_OPTIONS["Kelas"].forEach(k => { sel.innerHTML += `<option value="${k}">${k}</option>`; });
            }
        }

        function isDataIncomplete(s) {
            return FIELD_WAJIB_LENGKAP.some(key => !s[key] || String(s[key]).trim() === '');
        }

        // --- BERANDA (ringkasan menyeluruh, tidak terpengaruh filter tabel) ---
        // --- SIDEBAR: laptop = sembunyikan/tampilkan (diingat), HP = buka/tutup ---
        function toggleSidebar() {
            if (window.matchMedia('(max-width: 768px)').matches) {
                document.getElementById('sidebarMenu').classList.toggle('show');
                return;
            }
            const tutup = document.body.classList.toggle('sidebar-tutup');
            try { localStorage.setItem('biodata_sidebar_tutup', tutup ? '1' : '0'); } catch (e) {}
            // grafik menyesuaikan lebar baru
            setTimeout(() => { Object.values(bhInst).forEach(c => { try { c.resize(); } catch (e) {} }); }, 320);
        }
        try { if (localStorage.getItem('biodata_sidebar_tutup') === '1') document.body.classList.add('sidebar-tutup'); } catch (e) {}

        // --- BERANDA: ambil ulang dari server ---
        async function refreshBeranda() {
            const btn = document.getElementById('btnRefreshBeranda');
            if (!btn || btn.disabled) return;
            btn.disabled = true; btn.classList.add('memuat');
            try {
                await Promise.all([loadAllStudents(), loadRequests()]);
                Toast.fire({ icon: 'success', title: 'Data berhasil disegarkan' });
            } finally { btn.disabled = false; btn.classList.remove('memuat'); }
        }

        function updateBerandaOverview() {
            const cakupan = bhCakupan();
            updateDashboardUI(cakupan);
            renderCharts(cakupan);

            // lencana menu "Data Peserta Didik" menghitung seluruh siswa (sama dengan isi tabel)
            const belumSemua = allStudentsData.filter(isDataIncomplete).length;
            const badgeBL = document.getElementById('badgeBelumLengkap');
            if (badgeBL) { badgeBL.innerText = belumSemua; badgeBL.style.display = belumSemua > 0 ? 'inline-block' : 'none'; }

            const aktif = document.getElementById('bhScopeAktif'), semua = document.getElementById('bhScopeSemua');
            if (aktif) aktif.classList.toggle('on', berandaScope === 'aktif');
            if (semua) semua.classList.toggle('on', berandaScope === 'semua');

            const conf = appConfig.config || {};
            const waktu = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date());
            const guru = (currentUser && currentUser.nama) ? currentUser.nama : '-';
            const isi = (id, v) => { const e = document.getElementById(id); if (e) e.innerText = v; };
            isi('berandaSekolahNama', conf.NAMA_SEKOLAH || '-'); isi('berandaSekolahAlamat', conf.ALAMAT || '-');
            isi('berandaHeroSekolah', conf.NAMA_SEKOLAH || 'Ringkasan Data Kesiswaan');
            isi('berandaGuruNama', guru); isi('berandaHeroGuru', guru);
            isi('berandaWaktuUpdate', waktu); isi('berandaHeroWaktu', waktu);

            renderPerluPerhatian();
        }

        function renderPerluPerhatian() {
            const container = document.getElementById('berandaPerluPerhatian');
            if (!container) return;
            const incomplete = bhCakupan().filter(isDataIncomplete);

            if (incomplete.length === 0) {
                container.innerHTML = '<p class="text-muted small text-center py-3 mb-0"><i class="fas fa-check-circle text-success me-1"></i>Semua data siswa sudah lengkap.</p>';
                return;
            }

            container.innerHTML = incomplete.slice(0, 6).map(s => `
                <div class="d-flex justify-content-between align-items-center py-2 border-bottom small">
                    <span class="text-dark">${bdEsc(s.Nama_Lengkap || '(tanpa nama)')} <span class="text-muted">(${bdEsc(s.Kelas || '-')})</span></span>
                    <button class="btn btn-sm btn-outline-warning" title="Lengkapi data" onclick="gotoBiodataSiswa('${(s.Nama_Lengkap || '').replace(/'/g, "\\'")}')"><i class="fas fa-arrow-right"></i></button>
                </div>`).join('');

            if (incomplete.length > 6) {
                container.innerHTML += `<p class="text-muted small text-center mt-2 mb-0">+${incomplete.length - 6} siswa lainnya</p>`;
            }
        }

        function gotoBiodataSiswa(nama) {
            document.getElementById('pills-data-tab').click();
            setTimeout(() => {
                document.getElementById('searchNameInput').value = nama;
                applyFilters();
            }, 150);
        }

        function renderDataStudentTable() {
			let filtered = allStudentsData;
			
			if (filterKelasValue) filtered = filtered.filter(s => s.Kelas === filterKelasValue);
			if (filterGenderValue) filtered = filtered.filter(s => s.Jenis_Kelamin === filterGenderValue);
			if (filterStatusValue) filtered = filtered.filter(s => s.Status_Sekolah === filterStatusValue);
			
			if (searchKeywordValue) {
				const keyword = searchKeywordValue.toLowerCase();
				// PERBAIKAN 1: Tambahkan pengaman (s.Nama_Lengkap || '') agar tidak error jika ada nama yang kosong
				filtered = filtered.filter(s => (s.Nama_Lengkap || '').toLowerCase().includes(keyword) || String(s.NISN).includes(keyword));
			}

			// === LOGIKA PENGURUTAN (bisa diklik di header tabel) ===
			filtered = [...filtered].sort((a, b) => {
				const valA = (a[sortField] || '').toString().toLowerCase();
				const valB = (b[sortField] || '').toString().toLowerCase();
				let cmp = 0;
				if (valA < valB) cmp = -1; else if (valA > valB) cmp = 1;
				return sortDir === 'asc' ? cmp : -cmp;
			});
			// ===============================
			lastFilteredStudents = filtered;

			updateSortIcons();
			updateDataStatBar(filtered);

			const total = filtered.length; const start = (currentDataPage - 1) * dataRowsPerPage; const end = start + parseInt(dataRowsPerPage);
			const paginated = filtered.slice(start, end);

			const tbody = document.getElementById('tabelSiswaBody'); tbody.innerHTML = '';
			const cardsMobile = document.getElementById('dataCardsMobile'); if (cardsMobile) cardsMobile.innerHTML = '';
			if (paginated.length === 0) {
				tbody.innerHTML = '<tr><td colspan="8" class="text-center py-4 text-muted">Data arsip tidak ditemukan.</td></tr>';
				if (cardsMobile) cardsMobile.innerHTML = '<p class="text-center py-4 text-muted mb-0">Data arsip tidak ditemukan.</p>';
			}

			paginated.forEach((s, idx) => {
				// PERBAIKAN 2: Ubah escape string agar tombol action tidak rusak saat data mengandung tanda petik (misal: d'Arc)
				const sStr = JSON.stringify(s).replace(/'/g, "\\'");
				const genderBadge = s.Jenis_Kelamin === 'Laki-laki' ? '<span class="badge bg-primary bg-opacity-10 text-primary border border-primary-subtle">L</span>' : '<span class="badge bg-warning bg-opacity-10 text-warning border border-warning-subtle">P</span>';
				const incomplete = isDataIncomplete(s);
				const rowClass = incomplete ? 'table-warning bg-opacity-25' : '';
				const incompleteBadge = incomplete ? '<span class="badge bg-danger bg-opacity-10 text-danger border border-danger-subtle ms-1" title="Ada data wajib yang masih kosong"><i class="fas fa-exclamation-circle"></i> Belum Lengkap</span>' : '';
				const namaHighlight = highlightText(s.Nama_Lengkap, searchKeywordValue);
				const copyBtn = `<button class="copy-nisn-btn" onclick="copyNISN('${s.NISN}')" title="Salin NISN"><i class="fas fa-copy"></i></button>`;
				
				tbody.innerHTML += `
					<tr class="${rowClass}">
						<td class="text-center">
							<input class="form-check-input student-checkbox border-secondary shadow-sm" type="checkbox" value="${s.NISN}" onchange="updateStudentBulkUI()">
						</td>
						<td class="text-center fw-bold text-muted">${start + idx + 1}</td>
						<td class="text-center"><img src="${fotoSiswaSrc(s)}" ${fotoOnError(s)} loading="lazy" alt="" class="thumb-img shadow-sm"></td>
						<td><div class="fw-bold text-dark mb-1" style="font-size:0.95rem;">${namaHighlight} ${incompleteBadge}</div><small class="text-muted"><i class="fas fa-id-badge me-1"></i>${s.NISN} ${copyBtn}</small></td>
						<td><span class="badge bg-light text-dark border border-secondary-subtle px-2 py-1">${s.Kelas}</span></td>
						<td>${genderBadge}</td>
						<td><span class="badge bg-success bg-opacity-10 text-success border border-success-subtle px-2 py-1"><i class="fas fa-circle me-1" style="font-size:0.5rem; vertical-align:middle;"></i>${s.Status_Sekolah}</span></td>
						<td class="text-center">
							<div class="btn-group btn-group-sm shadow-sm">
								<button class="btn btn-light text-primary border" title="Lihat Profil" onclick='viewDetailSiswa(${sStr})'><i class="fas fa-eye"></i></button>
								${isAdmin() ? `
								<button class="btn btn-light text-warning border" title="Edit Data" onclick='guruEditSiswa(${sStr})'><i class="fas fa-pen"></i></button>
								<button class="btn btn-light text-danger border" title="Hapus Data" onclick='deleteSiswa("${s.NISN}")'><i class="fas fa-trash"></i></button>` : ''}
							</div>
						</td>
					</tr>`;

				if (cardsMobile) {
					cardsMobile.innerHTML += `
						<div class="student-mobile-card">
							<div class="sm-top">
								<input class="form-check-input student-checkbox border-secondary shadow-sm" type="checkbox" value="${s.NISN}" onchange="updateStudentBulkUI()">
								<img src="${fotoSiswaSrc(s)}" ${fotoOnError(s)} loading="lazy" alt="" class="thumb-img shadow-sm">
								<div class="flex-grow-1">
									<div class="fw-bold text-dark" style="font-size:0.9rem;">${start + idx + 1}. ${namaHighlight} ${incompleteBadge}</div>
									<small class="text-muted"><i class="fas fa-id-badge me-1"></i>${s.NISN} ${copyBtn}</small>
								</div>
							</div>
							<div class="d-flex flex-wrap gap-2 mt-2">
								<span class="badge bg-light text-dark border border-secondary-subtle px-2 py-1">${s.Kelas}</span>
								${genderBadge}
								<span class="badge bg-success bg-opacity-10 text-success border border-success-subtle px-2 py-1">${s.Status_Sekolah}</span>
							</div>
							<div class="sm-actions">
								<button class="btn btn-sm btn-light text-primary border flex-fill" onclick='viewDetailSiswa(${sStr})'><i class="fas fa-eye"></i> Lihat</button>
								${isAdmin() ? `
								<button class="btn btn-sm btn-light text-warning border flex-fill" onclick='guruEditSiswa(${sStr})'><i class="fas fa-pen"></i> Edit</button>
								<button class="btn btn-sm btn-light text-danger border flex-fill" onclick='deleteSiswa("${s.NISN}")'><i class="fas fa-trash"></i> Hapus</button>` : ''}
							</div>
						</div>`;
				}
			});

			document.getElementById('dataPageInfo').innerText = `${total === 0 ? 0 : start + 1}-${Math.min(end, total)} dari ${total}`;
			document.getElementById('btnDataPrev').disabled = currentDataPage === 1; document.getElementById('btnDataNext').disabled = end >= total;
		}

        function updateDataStatBar(filtered) {
            const elTotal = document.getElementById('dataStatTotal');
            const elL = document.getElementById('dataStatL');
            const elP = document.getElementById('dataStatP');
            const elBelum = document.getElementById('dataStatBelumLengkap');
            if (!elTotal) return;

            elTotal.innerText = filtered.length;
            elL.innerText = filtered.filter(s => s.Jenis_Kelamin === 'Laki-laki').length;
            elP.innerText = filtered.filter(s => s.Jenis_Kelamin === 'Perempuan').length;
            elBelum.innerText = filtered.filter(isDataIncomplete).length;

            const elInfo = document.getElementById('dataStatFilterInfo');
            if (elInfo) {
                const filterAktif = filterKelasValue || filterGenderValue || filterStatusValue || searchKeywordValue;
                elInfo.innerHTML = filterAktif
                    ? '<i class="fas fa-filter me-1"></i>Statistik mengikuti filter yang sedang aktif.'
                    : '<i class="fas fa-info-circle me-1"></i>Statistik untuk seluruh data siswa (belum ada filter aktif).';
            }
        }

        function sortTable(field) {
            if (sortField === field) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
            else { sortField = field; sortDir = 'asc'; }
            currentDataPage = 1; renderDataStudentTable();
        }

        function updateSortIcons() {
            ['Nama_Lengkap', 'Kelas', 'Jenis_Kelamin', 'Status_Sekolah'].forEach(f => {
                const icon = document.getElementById(`sortIcon_${f}`);
                if (!icon) return;
                if (f === sortField) icon.className = `fas ${sortDir === 'asc' ? 'fa-sort-up' : 'fa-sort-down'} text-dark small`;
                else icon.className = 'fas fa-sort text-muted small';
            });
        }

        // =====================================================================
        // BERANDA PROFESIONAL: kartu ringkasan, grafik, temuan otomatis
        // =====================================================================
        let berandaScope = 'aktif';
        try { berandaScope = localStorage.getItem('biodata_beranda_scope') || 'aktif'; } catch (e) {}
        const bhInst = {};
        const BH_TUTUP_STATUS = ['Lulus', 'Keluar', 'Pindah'];
        const BH_GRUP_OPSIONAL = ['WALI SISWA'];
        const BH_KATEGORI = { biru: '#1e3a8a', biruTerang: '#3b82f6', oranye: '#f97316', hijau: '#10b981', merah: '#dc3545', kuning: '#f59e0b', ungu: '#7c3aed', tosca: '#0d9488', pink: '#db2777', abu: '#94a3b8' };
        const BH_SERI = ['#3b82f6', '#f97316', '#10b981', '#7c3aed', '#f59e0b', '#0d9488', '#db2777', '#64748b'];

        const bhPersen = (n, total) => total ? Math.round(n * 1000 / total) / 10 : 0;
        const bhFmt = n => new Intl.NumberFormat('id-ID').format(n);
        const bhPct = n => String(n).replace('.', ',') + '%';
        const BH_ROMAWI = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12 };
        function bhTingkat(k) {
            const m = String(k).trim().toUpperCase().match(/^(\d+|[IVX]+)\b/);
            if (!m) return 999;
            return /^\d+$/.test(m[1]) ? parseInt(m[1], 10) : (BH_ROMAWI[m[1]] || 999);
        }
        const bhCmpKelas = (a, b) => (bhTingkat(a) - bhTingkat(b)) || String(a).localeCompare(String(b), 'id', { numeric: true });
        const bhIsi = v => !bdKosong(v);
        function bhTema() {
            const gelap = document.body.getAttribute('data-theme') === 'dark';
            return { gelap, teks: gelap ? '#cbd5e1' : '#475569', grid: gelap ? '#334155' : '#e2e8f0', putih: gelap ? '#1e293b' : '#ffffff',
                     laki: gelap ? '#60a5fa' : '#1e3a8a', kosong: gelap ? '#475569' : '#cbd5e1' };
        }
        function bhCakupan() {
            const semua = allStudentsData || [];
            if (berandaScope === 'semua') return semua;
            return semua.filter(s => !BH_TUTUP_STATUS.includes(String(s.Status_Sekolah || '').trim()));
        }
        function setBerandaScope(s) {
            berandaScope = s === 'semua' ? 'semua' : 'aktif';
            try { localStorage.setItem('biodata_beranda_scope', berandaScope); } catch (e) {}
            updateBerandaOverview();
        }

        // ---------- plugin Chart.js: angka pada batang & teks di tengah donat ----------
        const bhPlugin = {
            id: 'bh',
            afterDatasetsDraw(chart, args, o) {
                if (!o || !o.mode) return;
                const t = bhTema(), ctx = chart.ctx;
                ctx.save(); ctx.font = '700 11px Inter, sans-serif';
                const horiz = chart.options.indexAxis === 'y';
                if (o.mode === 'total') {          // batang menumpuk vertikal: total di atas
                    const last = chart.data.datasets.length - 1, meta = chart.getDatasetMeta(last);
                    ctx.fillStyle = t.teks; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
                    meta.data.forEach((el, j) => {
                        const sum = chart.data.datasets.reduce((a, d, i) => a + (chart.getDatasetMeta(i).hidden ? 0 : (d.data[j] || 0)), 0);
                        if (sum) ctx.fillText(sum, el.x, el.y - 5);
                    });
                } else if (o.mode === 'ujung') {    // batang tunggal: nilai di ujung
                    ctx.fillStyle = t.teks;
                    chart.data.datasets.forEach((d, i) => chart.getDatasetMeta(i).data.forEach((el, j) => {
                        const v = d.data[j]; if (!v && v !== 0) return;
                        const txt = o.format ? o.format(v, j) : v;
                        if (horiz) { ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(txt, el.x + 6, el.y); }
                        else { ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(txt, el.x, el.y - 4); }
                    }));
                } else if (o.mode === 'segmen') {   // batang menumpuk mendatar: angka di dalam segmen
                    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                    chart.data.datasets.forEach((d, i) => { const m = chart.getDatasetMeta(i); if (m.hidden) return; ctx.fillStyle = d.label === 'Belum diisi' ? t.teks : '#fff';
                        m.data.forEach((el, j) => { const v = d.data[j]; if (v && Math.abs(el.x - el.base) > 26) ctx.fillText(v, (el.x + el.base) / 2, el.y); }); });
                } else if (o.mode === 'donat') {    // tulisan di tengah donat
                    const a = chart.chartArea, cx = (a.left + a.right) / 2, cy = (a.top + a.bottom) / 2;
                    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                    ctx.fillStyle = t.gelap ? '#f1f5f9' : '#1e293b'; ctx.font = '800 26px Inter, sans-serif'; ctx.fillText(o.angka, cx, cy - 8);
                    ctx.fillStyle = t.teks; ctx.font = '600 11px Inter, sans-serif'; ctx.fillText(o.label, cx, cy + 14);
                }
                ctx.restore();
            }
        };

        // ---------- pembuat grafik: otomatis tampilkan "belum ada data" bila kosong ----------
        function bhGambar(id, wrapId, cfg, ada) {
            const wrap = document.getElementById(wrapId), cv = document.getElementById(id);
            if (!wrap || !cv || typeof Chart === 'undefined') return;
            if (bhInst[id]) { bhInst[id].destroy(); delete bhInst[id]; }
            let pesan = wrap.querySelector('.bh-kosong-msg');
            if (!ada) {
                cv.style.display = 'none';
                if (!pesan) { pesan = document.createElement('div'); pesan.className = 'bh-kosong-msg'; wrap.appendChild(pesan); }
                pesan.innerHTML = '<i class="fas fa-chart-simple"></i><span>Belum ada data untuk ditampilkan</span>';
                return;
            }
            if (pesan) pesan.remove();
            cv.style.display = '';
            Chart.defaults.font.family = 'Inter, sans-serif';
            cfg.plugins = (cfg.plugins || []).concat([bhPlugin]);
            bhInst[id] = new Chart(cv.getContext('2d'), cfg);
        }
        function bhAksen(t) { return { grid: { color: t.grid, drawBorder: false }, border: { display: false }, ticks: { color: t.teks, font: { size: 11 }, precision: 0 } }; }
        function bhDonat(id, wrapId, labels, nilai, warna, angka, labelTengah) {
            const t = bhTema(), total = nilai.reduce((a, b) => a + b, 0);
            bhGambar(id, wrapId, {
                type: 'doughnut',
                data: { labels, datasets: [{ data: nilai, backgroundColor: warna, borderWidth: 2, borderColor: t.putih, hoverOffset: 6 }] },
                options: { responsive: true, maintainAspectRatio: false, cutout: '64%', layout: { padding: 4 },
                    plugins: {
                        bh: { mode: 'donat', angka: bhFmt(angka), label: labelTengah },
                        legend: { position: 'bottom', labels: { color: t.teks, usePointStyle: true, pointStyle: 'circle', boxWidth: 8, padding: 12, font: { size: 11 },
                            generateLabels(ch) { return ch.data.labels.map((l, i) => ({ text: `${l}: ${bhFmt(nilai[i])} (${bhPct(bhPersen(nilai[i], total))})`, fillStyle: warna[i], strokeStyle: warna[i], fontColor: t.teks, index: i, hidden: !ch.getDataVisibility(i), pointStyle: 'circle' })); } } },
                        tooltip: { callbacks: { label: c => ` ${c.label}: ${bhFmt(c.parsed)} siswa (${bhPct(bhPersen(c.parsed, total))})` } }
                    } }
            }, total > 0);
        }
        function bhBatang(id, wrapId, labels, nilai, warna, opsi) {
            opsi = opsi || {}; const t = bhTema(), horiz = !!opsi.horiz, total = nilai.reduce((a, b) => a + b, 0);
            const sk = bhAksen(t); const sumbuKat = { grid: { display: false }, border: { display: false }, ticks: { color: t.teks, font: { size: 11 }, autoSkip: false, maxRotation: horiz ? 0 : 40 } };
            if (opsi.maks) sk.ticks = Object.assign({}, sk.ticks, { callback: v => v + '%' });
            const skala = horiz ? { x: Object.assign({ beginAtZero: true, grace: opsi.maks ? 0 : '12%' }, sk, opsi.maks ? { max: opsi.maks } : {}), y: sumbuKat }
                                : { y: Object.assign({ beginAtZero: true, grace: '12%' }, sk), x: sumbuKat };
            bhGambar(id, wrapId, {
                type: 'bar',
                data: { labels, datasets: [{ label: opsi.nama || 'Siswa', data: nilai, backgroundColor: warna, borderRadius: 6, maxBarThickness: horiz ? 22 : 46 }] },
                options: { responsive: true, maintainAspectRatio: false, indexAxis: horiz ? 'y' : 'x', layout: { padding: { top: 14, right: horiz ? 40 : 6 } },
                    scales: skala,
                    plugins: { legend: { display: false }, bh: { mode: 'ujung', format: opsi.format },
                        tooltip: { callbacks: { label: c => opsi.tip ? opsi.tip(c.parsed[horiz ? 'x' : 'y'], c.dataIndex) : ` ${bhFmt(c.parsed[horiz ? 'x' : 'y'])} siswa (${bhPct(bhPersen(c.parsed[horiz ? 'x' : 'y'], total))})` } } } }
            }, opsi.ada !== undefined ? opsi.ada : total > 0);
        }
        function bhHitungKategori(data, fn, urutan) {
            const m = {}; data.forEach(s => { const k = fn(s); m[k] = (m[k] || 0) + 1; });
            const kunci = (urutan || Object.keys(m).sort((a, b) => m[b] - m[a])).filter(k => m[k]);
            return { kunci, nilai: kunci.map(k => m[k]) };
        }

        // ---------- klasifikasi data biodata ----------
        function bhStatusOrtu(v) {
            const t = String(v || '').trim().toLowerCase();
            if (!t || t === '-') return 'Belum diisi';
            if (t.startsWith('hidup')) return /cerai|pisah/.test(t) ? 'Cerai/Pisah' : 'Hidup';
            if (t === 'meninggal') return 'Meninggal';
            if (/tiri|sambung|angkat/.test(t)) return 'Tiri/Angkat';
            return 'Tidak diketahui';
        }
        function bhTinggal(v) {
            const t = String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
            if (!t || t === '-') return 'Belum diisi';
            if (/orang\s*tua|ortu|ayah.*ibu|ibu.*ayah/.test(t)) return 'Orang tua';
            if (/\bibu\b/.test(t)) return 'Ibu saja';
            if (/\bayah\b/.test(t)) return 'Ayah saja';
            if (/kakek|nenek/.test(t)) return 'Kakek/Nenek';
            if (/wali|paman|bibi|tante|\bom\b|saudara|kakak|abang|famili|keluarga/.test(t)) return 'Wali/Kerabat';
            if (/\bkos|kost|asrama|pondok|panti/.test(t)) return 'Kos/Asrama/Panti';
            return 'Lainnya';
        }
        const bhAngka = v => { const n = parseFloat(String(v == null ? '' : v).replace(/\./g, '').replace(',', '.').replace(/[^0-9.]/g, '')); return isNaN(n) ? null : n; };
        function bhJarak(v) { if (bdKosong(v)) return null; const n = parseFloat(String(v).replace(',', '.').replace(/[^0-9.]/g, '')); return isNaN(n) ? null : n; }
        function bhGaji(s) {
            const a = bdKosong(s.Penghasilan_Ayah) ? null : bhAngka(s.Penghasilan_Ayah);
            const b = bdKosong(s.Penghasilan_Ibu) ? null : bhAngka(s.Penghasilan_Ibu);
            if (a === null && b === null) return null;
            return (a || 0) + (b || 0);
        }
        function bhBucket(n, batas, nama) { if (n === null) return 'Belum diisi'; for (let i = 0; i < batas.length; i++) if (n < batas[i]) return nama[i]; return nama[nama.length - 1]; }
        const BH_GAJI_BATAS = [1000000, 2500000, 5000000, 10000000], BH_GAJI_NAMA = ['< Rp1 jt', 'Rp1–2,5 jt', 'Rp2,5–5 jt', 'Rp5–10 jt', '> Rp10 jt'];
        const BH_JARAK_BATAS = [1.0000001, 3.0000001, 5.0000001, 10.0000001], BH_JARAK_NAMA = ['≤ 1 km', '1–3 km', '3–5 km', '5–10 km', '> 10 km'];

        // kelengkapan biodata satu siswa per kelompok (mengikuti aturan tampilan Arsip Data Siswa)
        function bhKelengkapan(s) {
            const hasil = {};
            Object.entries(fieldMap).forEach(([grup, fields]) => {
                if (BH_GRUP_OPSIONAL.includes(grup)) return;
                let isi = 0, total = 0; const tutup = bdTutup(grup, s);
                Object.values(fields).forEach(key => {
                    if (BD_OPSIONAL.includes(key)) return;
                    if (tutup && !bdTetap(key)) return;
                    total++; if (bhIsi(s[key])) isi++;
                });
                hasil[grup] = { isi, total };
            });
            return hasil;
        }

        // ---------- GRAFIK ----------
        function renderCharts(data) {
            if (typeof Chart === 'undefined') return;
            const t = bhTema(), total = data.length;
            const semua = allStudentsData || [];

            // 1. per kelas (L/P menumpuk)
            const kelas = [...new Set(data.map(s => s.Kelas).filter(bhIsi))].sort(bhCmpKelas);
            const hit = (k, jk) => data.filter(s => s.Kelas === k && s.Jenis_Kelamin === jk).length;
            const tanpaKelas = data.filter(s => !bhIsi(s.Kelas)).length;
            const lblKelas = tanpaKelas ? kelas.concat(['Tanpa kelas']) : kelas;
            const dl = lblKelas.map(k => k === 'Tanpa kelas' ? data.filter(s => !bhIsi(s.Kelas) && s.Jenis_Kelamin === 'Laki-laki').length : hit(k, 'Laki-laki'));
            const dp = lblKelas.map(k => k === 'Tanpa kelas' ? data.filter(s => !bhIsi(s.Kelas) && s.Jenis_Kelamin === 'Perempuan').length : hit(k, 'Perempuan'));
            bhGambar('chartKelas', 'wrapKelas', {
                type: 'bar',
                data: { labels: lblKelas, datasets: [
                    { label: 'Laki-laki', data: dl, backgroundColor: t.laki, borderRadius: 0, maxBarThickness: 46, stack: 's' },
                    { label: 'Perempuan', data: dp, backgroundColor: BH_KATEGORI.oranye, borderRadius: { topLeft: 6, topRight: 6 }, maxBarThickness: 46, stack: 's' } ] },
                options: { responsive: true, maintainAspectRatio: false, layout: { padding: { top: 18 } },
                    scales: { x: { stacked: true, grid: { display: false }, border: { display: false }, ticks: { color: t.teks, font: { size: 11 }, autoSkip: false, maxRotation: 40 } },
                              y: Object.assign({ stacked: true, beginAtZero: true, grace: '10%' }, bhAksen(t)) },
                    plugins: { bh: { mode: 'total' }, legend: { position: 'top', align: 'end', labels: { color: t.teks, usePointStyle: true, pointStyle: 'rectRounded', boxWidth: 10, font: { size: 11 } } },
                               tooltip: { mode: 'index', intersect: false, callbacks: { footer: its => 'Total: ' + its.reduce((a, i) => a + i.parsed.y, 0) + ' siswa' } } } }
            }, total > 0 && lblKelas.length > 0);

            // 2. gender
            const l = data.filter(s => s.Jenis_Kelamin === 'Laki-laki').length, p = data.filter(s => s.Jenis_Kelamin === 'Perempuan').length;
            const bg = total - l - p;
            const lg = ['Laki-laki', 'Perempuan'], vg = [l, p], wg = [t.laki, BH_KATEGORI.oranye];
            if (bg) { lg.push('Belum diisi'); vg.push(bg); wg.push(t.kosong); }
            bhDonat('chartGender', 'wrapGender', lg, vg, wg, total, 'siswa');

            // 3. status sekolah (seluruh siswa terdaftar)
            const warnaStatus = { 'Aktif': BH_KATEGORI.hijau, 'Lulus': BH_KATEGORI.biruTerang, 'Keluar': BH_KATEGORI.merah, 'Pindah': BH_KATEGORI.oranye };
            const st = bhHitungKategori(semua, s => bhIsi(s.Status_Sekolah) ? String(s.Status_Sekolah).trim() : 'Belum diisi', ['Aktif', 'Lulus', 'Pindah', 'Keluar', 'Belum diisi']);
            bhDonat('chartStatus', 'wrapStatus', st.kunci, st.nilai, st.kunci.map(k => warnaStatus[k] || t.kosong), semua.length, 'terdaftar');

            // 4. agama
            const ag = bhHitungKategori(data, s => bhIsi(s.Agama) ? String(s.Agama).trim() : 'Belum diisi');
            const agBelum = ag.kunci.indexOf('Belum diisi'); if (agBelum > -1) { ag.kunci.push(ag.kunci.splice(agBelum, 1)[0]); ag.nilai.push(ag.nilai.splice(agBelum, 1)[0]); }
            bhBatang('chartAgama', 'wrapAgama', ag.kunci, ag.nilai, ag.kunci.map((k, i) => k === 'Belum diisi' ? t.kosong : BH_SERI[i % BH_SERI.length]));

            // 5. golongan darah
            const gd = bhHitungKategori(data.filter(s => bhIsi(s.Gol_Darah)), s => String(s.Gol_Darah).trim().toUpperCase(), ['A', 'B', 'AB', 'O']);
            const sumGd = gd.nilai.reduce((a, b) => a + b, 0);
            bhDonat('chartDarah', 'wrapDarah', gd.kunci.map(k => 'Gol. ' + k), gd.nilai, gd.kunci.map((k, i) => ['#ef4444', '#3b82f6', '#a855f7', '#10b981'][['A', 'B', 'AB', 'O'].indexOf(k)] || t.kosong), sumGd, 'terisi');

            // 6. kelengkapan (per kelas & per kelompok)
            const perKelas = {}, perGrup = {}; let sumIsi = 0, sumTot = 0;
            data.forEach(s => {
                const h = bhKelengkapan(s), k = bhIsi(s.Kelas) ? s.Kelas : 'Tanpa kelas';
                perKelas[k] = perKelas[k] || { isi: 0, total: 0 };
                Object.entries(h).forEach(([g, v]) => {
                    perKelas[k].isi += v.isi; perKelas[k].total += v.total;
                    perGrup[g] = perGrup[g] || { isi: 0, total: 0 }; perGrup[g].isi += v.isi; perGrup[g].total += v.total;
                    sumIsi += v.isi; sumTot += v.total;
                });
            });
            const warnaPct = v => v >= 80 ? BH_KATEGORI.hijau : v >= 50 ? BH_KATEGORI.kuning : BH_KATEGORI.merah;
            const kk = Object.keys(perKelas).sort(bhCmpKelas), vk = kk.map(k => Math.round(perKelas[k].isi * 100 / (perKelas[k].total || 1)));
            const wrapLK = document.getElementById('wrapLengkapKelas'); if (wrapLK) wrapLK.style.height = Math.max(300, kk.length * 30 + 50) + 'px';
            bhBatang('chartLengkapKelas', 'wrapLengkapKelas', kk, vk, vk.map(warnaPct), { horiz: true, maks: 100, nama: 'Kelengkapan (%)', format: v => v + '%',
                tip: (v, i) => ` ${v}% terisi (${bhFmt(perKelas[kk[i]].isi)} dari ${bhFmt(perKelas[kk[i]].total)} isian)`, ada: total > 0 && sumTot > 0 });
            const gg = Object.keys(perGrup), vg2 = gg.map(g => Math.round(perGrup[g].isi * 100 / (perGrup[g].total || 1)));
            bhBatang('chartLengkapGrup', 'wrapLengkapGrup', gg.map(bdJudul), vg2, vg2.map(warnaPct), { horiz: true, maks: 100, nama: 'Kelengkapan (%)', format: v => v + '%',
                tip: (v, i) => ` ${v}% terisi (${bhFmt(perGrup[gg[i]].isi)} dari ${bhFmt(perGrup[gg[i]].total)} isian)`, ada: total > 0 && sumTot > 0 });
            const rata = sumTot ? Math.round(sumIsi * 100 / sumTot) : 0;
            const ring = document.getElementById('bhRing'); if (ring) { ring.style.setProperty('--p', rata); ring.style.setProperty('--w', warnaPct(rata)); }
            const rn = document.getElementById('bhRingNilai'); if (rn) rn.innerText = rata + '%';

            // 7. status orang tua (menumpuk mendatar)
            const katOrtu = ['Hidup', 'Cerai/Pisah', 'Tiri/Angkat', 'Meninggal', 'Tidak diketahui', 'Belum diisi'];
            const warnaOrtu = [BH_KATEGORI.hijau, BH_KATEGORI.kuning, BH_KATEGORI.biruTerang, '#64748b', '#94a3b8', t.kosong];
            const cAyah = {}, cIbu = {}; data.forEach(s => { const a = bhStatusOrtu(s.Status_Ayah), b = bhStatusOrtu(s.Status_Ibu); cAyah[a] = (cAyah[a] || 0) + 1; cIbu[b] = (cIbu[b] || 0) + 1; });
            bhGambar('chartOrtu', 'wrapOrtu', {
                type: 'bar',
                data: { labels: ['Ayah', 'Ibu'], datasets: katOrtu.map((k, i) => ({ label: k, data: [cAyah[k] || 0, cIbu[k] || 0], backgroundColor: warnaOrtu[i], maxBarThickness: 44, borderWidth: 1, borderColor: t.putih })) },
                options: { responsive: true, maintainAspectRatio: false, indexAxis: 'y',
                    scales: { x: Object.assign({ stacked: true, beginAtZero: true }, bhAksen(t)), y: { stacked: true, grid: { display: false }, border: { display: false }, ticks: { color: t.teks, font: { size: 12, weight: '700' } } } },
                    plugins: { bh: { mode: 'segmen' }, legend: { position: 'bottom', labels: { color: t.teks, usePointStyle: true, pointStyle: 'rectRounded', boxWidth: 10, padding: 12, font: { size: 11 } } },
                               tooltip: { callbacks: { label: c => ` ${c.dataset.label}: ${bhFmt(c.parsed.x)} siswa (${bhPct(bhPersen(c.parsed.x, total))})` } } } }
            }, total > 0);

            // 8. tinggal bersama
            const urutTinggal = ['Orang tua', 'Ibu saja', 'Ayah saja', 'Kakek/Nenek', 'Wali/Kerabat', 'Kos/Asrama/Panti', 'Lainnya', 'Belum diisi'];
            const tg = bhHitungKategori(data, s => bhTinggal(s.Tinggal_Bersama), urutTinggal);
            bhBatang('chartTinggal', 'wrapTinggal', tg.kunci, tg.nilai, tg.kunci.map(k => k === 'Belum diisi' ? t.kosong : k === 'Orang tua' ? BH_KATEGORI.hijau : BH_KATEGORI.biruTerang), { horiz: true });
            const hTinggal = document.getElementById('wrapTinggal'); if (hTinggal) hTinggal.style.height = Math.max(220, tg.kunci.length * 34 + 40) + 'px';

            // 9. penghasilan orang tua
            const gj = bhHitungKategori(data, s => bhBucket(bhGaji(s), BH_GAJI_BATAS, BH_GAJI_NAMA), BH_GAJI_NAMA.concat(['Belum diisi']));
            bhBatang('chartGaji', 'wrapGaji', gj.kunci, gj.nilai, gj.kunci.map(k => k === 'Belum diisi' ? t.kosong : t.gelap ? '#60a5fa' : '#1e3a8a'));

            // 10. jarak rumah
            const jr = bhHitungKategori(data, s => bhBucket(bhJarak(s.Jarak_Rumah), BH_JARAK_BATAS, BH_JARAK_NAMA), BH_JARAK_NAMA.concat(['Belum diisi']));
            bhBatang('chartJarak', 'wrapJarak', jr.kunci, jr.nilai, jr.kunci.map(k => k === 'Belum diisi' ? t.kosong : BH_KATEGORI.tosca));

            renderIndikatorBK(data);
            renderTemuan(data, { kk, vk, gg, vg2, rata, kelas: lblKelas, dl, dp });
        }

        // ---------- indikator perhatian BK ----------
        function hitungIndikatorBK(data) {
            const tdkAda = /^(tidak|tdk|nihil|-|belum|none|gak|ga )/i;
            const daftar = [
                { id: 'yatim', ikon: 'fa-heart-crack', warna: '#64748b', nama: 'Kehilangan orang tua', ket: 'Ayah/ibu meninggal (yatim, piatu, yatim piatu)',
                  uji: s => bhStatusOrtu(s.Status_Ayah) === 'Meninggal' || bhStatusOrtu(s.Status_Ibu) === 'Meninggal' || /yatim|piatu/i.test(String(s.Status_Anak || '')) },
                { id: 'cerai', ikon: 'fa-people-arrows', warna: '#d97706', nama: 'Orang tua cerai / pisah', ket: 'Status ayah atau ibu: hidup-cerai / hidup-pisah',
                  uji: s => bhStatusOrtu(s.Status_Ayah) === 'Cerai/Pisah' || bhStatusOrtu(s.Status_Ibu) === 'Cerai/Pisah' },
                { id: 'bukanortu', ikon: 'fa-house-circle-exclamation', warna: '#7c3aed', nama: 'Tidak tinggal dengan orang tua', ket: 'Tinggal dengan kerabat, wali, kos, asrama, atau lainnya',
                  uji: s => ['Kakek/Nenek', 'Wali/Kerabat', 'Kos/Asrama/Panti', 'Lainnya'].includes(bhTinggal(s.Tinggal_Bersama)) },
                { id: 'ekonomi', ikon: 'fa-hand-holding-dollar', warna: '#dc3545', nama: 'Penghasilan orang tua rendah', ket: 'Gabungan ayah + ibu di bawah Rp1.000.000',
                  uji: s => { const g = bhGaji(s); return g !== null && g < 1000000; } },
                { id: 'jauh', ikon: 'fa-road', warna: '#0d9488', nama: 'Rumah jauh dari sekolah', ket: 'Jarak lebih dari 10 km',
                  uji: s => { const j = bhJarak(s.Jarak_Rumah); return j !== null && j > 10; } },
                { id: 'sakit', ikon: 'fa-notes-medical', warna: '#db2777', nama: 'Memiliki riwayat penyakit', ket: 'Riwayat penyakit terisi (selain "tidak ada")',
                  uji: s => bhIsi(s.Riwayat_Penyakit) && !tdkAda.test(String(s.Riwayat_Penyakit).trim()) }
            ];
            return daftar.map(d => Object.assign(d, { jumlah: data.filter(d.uji).length }));
        }
        function renderIndikatorBK(data) {
            const el = document.getElementById('berandaIndikator'); if (!el) return;
            const total = data.length;
            if (!total) { el.innerHTML = '<p class="text-muted small text-center py-3 mb-0">Belum ada data siswa.</p>'; return; }
            el.innerHTML = hitungIndikatorBK(data).map(d => {
                const pct = bhPersen(d.jumlah, total);
                return `<div class="bh-ind" style="--c:${d.warna}">
                    <div class="bh-ind-ikon"><i class="fas ${d.ikon}"></i></div>
                    <div class="bh-ind-isi">
                        <div class="bh-ind-angka"><b>${bhFmt(d.jumlah)}</b><span>siswa · ${bhPct(pct)}</span></div>
                        <div class="bh-ind-nama">${d.nama}</div>
                        <div class="bh-ind-ket">${d.ket}</div>
                        <div class="bh-bar"><i style="width:${Math.min(100, pct)}%"></i></div>
                    </div></div>`;
            }).join('');
        }

        // ---------- temuan utama (kalimat otomatis) ----------
        function renderTemuan(data, x) {
            const el = document.getElementById('berandaTemuan'); if (!el) return;
            const total = data.length;
            if (!total) { el.innerHTML = '<li class="info"><i class="fas fa-circle-info"></i><span>Belum ada data siswa pada cakupan ini. Tambahkan siswa atau ubah cakupan ke <b>Semua Siswa</b>.</span></li>'; return; }
            const baris = [], cakup = berandaScope === 'semua' ? 'terdaftar' : 'aktif';
            const l = data.filter(s => s.Jenis_Kelamin === 'Laki-laki').length, p = data.filter(s => s.Jenis_Kelamin === 'Perempuan').length;
            const nKelas = new Set(data.map(s => s.Kelas).filter(bhIsi)).size;
            baris.push(['info', 'fa-users', `Terdapat <b>${bhFmt(total)}</b> siswa ${cakup} di <b>${nKelas}</b> kelas, terdiri dari <b>${bhPct(bhPersen(l, total))}</b> laki-laki dan <b>${bhPct(bhPersen(p, total))}</b> perempuan.`]);

            const jml = {}; data.forEach(s => { if (bhIsi(s.Kelas)) jml[s.Kelas] = (jml[s.Kelas] || 0) + 1; });
            const kls = Object.keys(jml).sort((a, b) => jml[b] - jml[a]);
            if (kls.length > 1) baris.push(['info', 'fa-layer-group', `Kelas terbesar: <b>${bdEsc(kls[0])}</b> (${jml[kls[0]]} siswa). Kelas terkecil: <b>${bdEsc(kls[kls.length - 1])}</b> (${jml[kls[kls.length - 1]]} siswa). Rata-rata ${Math.round(total / kls.length)} siswa per kelas.`]);

            const tingkat = x.rata >= 80 ? 'ok' : x.rata >= 50 ? 'warn' : 'bad';
            baris.push([tingkat, 'fa-clipboard-check', `Rata-rata kelengkapan biodata <b>${x.rata}%</b>. ` + (x.rata >= 80 ? 'Data sudah cukup baik untuk dipakai layanan BK.' : 'Masih perlu dilengkapi agar analisis kebutuhan siswa lebih akurat.')]);
            if (x.kk.length > 1) {
                const idxMin = x.vk.indexOf(Math.min(...x.vk)), idxMax = x.vk.indexOf(Math.max(...x.vk));
                if (x.vk[idxMax] !== x.vk[idxMin]) baris.push(['info', 'fa-ranking-star', `Kelas paling lengkap: <b>${bdEsc(x.kk[idxMax])}</b> (${x.vk[idxMax]}%). Paling perlu dilengkapi: <b>${bdEsc(x.kk[idxMin])}</b> (${x.vk[idxMin]}%).`]);
            }
            if (x.gg.length) { const i = x.vg2.indexOf(Math.min(...x.vg2)); if (x.vg2[i] < 100) baris.push(['warn', 'fa-triangle-exclamation', `Kelompok data paling banyak kosong: <b>${bdJudul(x.gg[i])}</b> (baru ${x.vg2[i]}% terisi).`]); }

            const wajib = data.filter(isDataIncomplete).length;
            baris.push([wajib ? 'bad' : 'ok', wajib ? 'fa-circle-exclamation' : 'fa-circle-check', wajib ? `<b>${wajib}</b> siswa (${bhPct(bhPersen(wajib, total))}) masih memiliki data wajib yang kosong (nama, NISN, kelas, status, jenis kelamin).` : 'Seluruh data wajib siswa (nama, NISN, kelas, status, jenis kelamin) sudah terisi.']);

            const ind = hitungIndikatorBK(data).filter(d => d.jumlah > 0).sort((a, b) => b.jumlah - a.jumlah).slice(0, 3);
            if (ind.length) baris.push(['warn', 'fa-hand-holding-heart', 'Indikator BK terbanyak: ' + ind.map(d => `${d.nama.toLowerCase()} <b>${d.jumlah}</b> siswa`).join('; ') + '.']);
            const pend = (allPendingRequests || []).length;
            if (pend) baris.push(['warn', 'fa-inbox', `Ada <b>${pend}</b> pengajuan perubahan data menunggu validasi Guru BK.`]);

            el.innerHTML = baris.map(b => `<li class="${b[0]}"><i class="fas ${b[1]}"></i><span>${b[2]}</span></li>`).join('');
        }

        function updateDashboardUI(data) {
            const total = data.length, semua = (allStudentsData || []).length;
            const l = data.filter(s => s.Jenis_Kelamin === 'Laki-laki').length;
            const p = data.filter(s => s.Jenis_Kelamin === 'Perempuan').length;
            const classes = new Set(data.map(s => s.Kelas).filter(bhIsi)).size;
            const belum = data.filter(isDataIncomplete).length;
            const set = (id, v) => { const e = document.getElementById(id); if (e) e.innerText = v; };
            set('statTotal', total); set('statL', l); set('statP', p); set('statKelas', classes); set('statBelumLengkap', belum);
            set('subTotal', berandaScope === 'semua' ? 'Seluruh siswa terdaftar' : `dari ${bhFmt(semua)} terdaftar`);
            set('subL', total ? bhPct(bhPersen(l, total)) + ' dari total' : '-');
            set('subP', total ? bhPct(bhPersen(p, total)) + ' dari total' : '-');
            set('subKelas', classes ? `±${Math.round(total / classes)} siswa per kelas` : '-');
            set('subBelum', total ? (belum ? bhPct(bhPersen(belum, total)) + ' dari total · klik untuk lengkapi' : 'Semua data wajib lengkap') : '-');
        }

        function applyFilters() {
            filterKelasValue = document.getElementById('filterKelasInput').value;
            filterGenderValue = document.getElementById('filterGenderInput').value;
            filterStatusValue = document.getElementById('filterStatusInput').value;
            searchKeywordValue = document.getElementById('searchNameInput').value;
            saveFiltersToStorage();
            currentDataPage = 1; renderDataStudentTable();
        }
        function changeDataRows(val) { dataRowsPerPage = parseInt(val); currentDataPage = 1; renderDataStudentTable(); }
        function moveDataPage(dir) { currentDataPage += dir; renderDataStudentTable(); }

        // --- EKSPOR EXCEL ---
        function exportToExcel() {
            const dataToExport = lastFilteredStudents.length ? lastFilteredStudents : allStudentsData;
            if (dataToExport.length === 0) return Swal.fire('Tidak Ada Data', 'Tidak ada data siswa untuk diunduh.', 'info');

            const rows = dataToExport.map(s => {
                const row = {};
                for (const fields of Object.values(fieldMap)) {
                    for (const [label, key] of Object.entries(fields)) {
                        let val = s[key] || '-';
                        if (key.includes('Tanggal')) val = formatTanggal(val);
                        row[label] = val;
                    }
                }
                return row;
            });

            const ws = XLSX.utils.json_to_sheet(rows);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Data Siswa');
            const tanggal = new Date().toISOString().slice(0, 10);
            XLSX.writeFile(wb, `Data_Siswa_${tanggal}.xlsx`);
            Toast.fire({ icon: 'success', title: `${rows.length} data diunduh ke Excel` });
        }

        // --- TAMBAH & HAPUS ---
        function openAddModal() { document.getElementById('addForm').reset(); new bootstrap.Modal(document.getElementById('addModal')).show(); }
        async function submitAddStudent() {
            const nisn = document.getElementById('addNISN').value; const nama = document.getElementById('addNama').value;
            const kelas = document.getElementById('addKelas').value; const jk = document.getElementById('addJK').value;

            if(!nisn || !nama || !kelas) return Swal.fire('Form Tidak Lengkap', 'Mohon lengkapi seluruh field wajib pengisian.', 'warning');

            const res = await postData('add_student', { data: { NISN: nisn, Nama_Lengkap: nama, Kelas: kelas, Jenis_Kelamin: jk }});
            if(res && res.status === 'success') {
                Swal.fire('Registrasi Berhasil', 'Data identitas siswa telah disimpan ke basis data.', 'success');
                document.getElementById('addForm').reset();
                bootstrap.Modal.getInstance(document.getElementById('addModal')).hide(); loadDashboard();
            } else { Swal.fire('Kesalahan Sistem', res.message, 'error'); }
        }

        function viewDetailSiswa(data) {
            currentSiswaData = data;
            setFotoEl(document.getElementById('detailGuruFoto'), data);
            document.getElementById('detailGuruNama').innerText = data.Nama_Lengkap;
            document.getElementById('detailGuruKelas').innerText = data.Kelas;
            document.getElementById('detailGuruContent').innerHTML = generateDetailHTML(data);
            new bootstrap.Modal(document.getElementById('detailModalGuru')).show();
        }

        async function deleteSiswa(nisn) {
            if(await Swal.fire({ title: 'Otorisasi Penghapusan', text:'Data terpilih akan dihapus permanen dari sistem. Anda yakin?', icon:'warning', showCancelButton:true, confirmButtonText: 'Ya, Hapus Data', confirmButtonColor: '#dc3545' }).then(r=>r.isConfirmed)) {
                await postData('delete_student', { nisn }); loadAllStudents(); Toast.fire({ icon: 'success', title: 'Data Dihapus' });
            }
        }

        async function bulkDeleteSiswa() {
            const selectedBoxes = document.querySelectorAll('.student-checkbox:checked');
            if(selectedBoxes.length === 0) return;
            // Dedupe: tiap siswa punya 2 checkbox di DOM (tabel desktop + kartu mobile,
            // value NISN sama), disembunyikan salah satu lewat CSS tapi TIDAK dihapus dari
            // DOM. Kalau tidak di-dedupe di sini, "Pilih Semua" bikin tiap NISN kehitung 2x.
            const nisnList = [...new Set(Array.from(selectedBoxes).map(cb => cb.value))];

            if (nisnList.length > 5) {
                const { value: typedNumber } = await Swal.fire({
                    title: 'Konfirmasi Tambahan Diperlukan',
                    html: `Anda akan menghapus <b>${nisnList.length}</b> data siswa sekaligus. Untuk melanjutkan, ketik angka <b>${nisnList.length}</b> pada kolom di bawah ini:`,
                    input: 'number',
                    inputPlaceholder: `Ketik ${nisnList.length}`,
                    icon: 'warning',
                    showCancelButton: true,
                    confirmButtonText: 'Lanjutkan',
                    confirmButtonColor: '#dc3545',
                    inputValidator: (value) => {
                        if (parseInt(value) !== nisnList.length) return `Angka yang Anda ketik harus tepat ${nisnList.length}`;
                    }
                });
                if (typedNumber === undefined) return;
            }

            const confirm = await Swal.fire({
                title: 'Otorisasi Penghapusan Massal',
                text: `${nisnList.length} data siswa akan dihapus permanen dari sistem. Anda yakin?`,
                icon: 'warning', showCancelButton: true, confirmButtonText: 'Ya, Hapus Semua', confirmButtonColor: '#dc3545'
            }).then(r => r.isConfirmed);
            if(!confirm) return;

            Swal.fire({ title: 'Menghapus Data...', text: `Memproses ${nisnList.length} data siswa...`, didOpen: () => Swal.showLoading() });
            for(const nisn of nisnList) await postData('delete_student', { nisn });
            Swal.close();

            document.getElementById('selectAllStudent').checked = false; toggleSelectAllStudents();
            Toast.fire({ icon: 'success', title: `${nisnList.length} Data Dihapus` });
            loadAllStudents();
        }

        // --- EDIT KELAS MASSAL (memakai centang tabel yang sudah ada, & aksi backend yang sudah ada) ---
        let bulkEditKelasSelectedNisn = [];

        function populatePromoteKelasSelects() {
            const selTujuan = document.getElementById('promoteKelasTujuan');
            if(!selTujuan || !DROPDOWN_OPTIONS["Kelas"]) return;
            selTujuan.innerHTML = '<option value="">- Pilih Kelas Tujuan -</option><option value="__custom__">+ Kelas Baru...</option>';
            DROPDOWN_OPTIONS["Kelas"].forEach(k => selTujuan.insertAdjacentHTML('beforeend', `<option value="${k}">${k}</option>`));
        }

        function openBulkEditKelasModal() {
            // Dedupe: lihat catatan di bulkDeleteSiswa() -- tanpa ini, tiap siswa yang
            // dipilih lewat "Pilih Semua" akan diproses 2x (submit_update_request dobel).
            bulkEditKelasSelectedNisn = [...new Set(Array.from(document.querySelectorAll('.student-checkbox:checked')).map(cb => cb.value))];

            if(bulkEditKelasSelectedNisn.length === 0) return Swal.fire('Belum Ada Siswa Dipilih', 'Centang siswa di tabel (kolom pertama) terlebih dahulu, satu atau beberapa.', 'warning');

            const siswaTerpilih = bulkEditKelasSelectedNisn.map(nisn => allStudentsData.find(s => s.NISN === nisn)).filter(Boolean);
            document.getElementById('promoteJumlahSiswa').innerText = siswaTerpilih.length;

            populatePromoteKelasSelects();
            document.getElementById('promoteKelasTujuan').value = '';
            document.getElementById('promoteKelasTujuanCustom').value = '';
            document.getElementById('promoteKelasTujuanCustom').classList.add('d-none');
            updatePromotePreview();
            new bootstrap.Modal(document.getElementById('promoteModal')).show();
        }

        function updatePromotePreview() {
            const selTujuanEl = document.getElementById('promoteKelasTujuan');
            const kelasTujuan = selTujuanEl.value === '__custom__' ? document.getElementById('promoteKelasTujuanCustom').value.trim() : selTujuanEl.value;
            const siswaTerpilih = bulkEditKelasSelectedNisn.map(nisn => allStudentsData.find(s => s.NISN === nisn)).filter(Boolean);
            document.getElementById('promoteDaftarSiswa').innerHTML = siswaTerpilih.map(s => {
                const panah = kelasTujuan ? ` <i class="fas fa-arrow-right mx-1 text-warning"></i> <b class="text-dark">${kelasTujuan}</b>` : '';
                return `<div class="py-1 border-bottom d-flex justify-content-between align-items-center"><span>${s.Nama_Lengkap} <span class="text-muted">(${s.NISN})</span></span><span><span class="badge bg-light text-dark border">${s.Kelas || '-'}</span>${panah}</span></div>`;
            }).join('');
        }

        function togglePromoteKelasCustom() {
            const isCustom = document.getElementById('promoteKelasTujuan').value === '__custom__';
            document.getElementById('promoteKelasTujuanCustom').classList.toggle('d-none', !isCustom);
        }

        async function submitBulkEditKelas() {
            const selTujuanEl = document.getElementById('promoteKelasTujuan');
            const kelasTujuan = selTujuanEl.value === '__custom__' ? document.getElementById('promoteKelasTujuanCustom').value.trim() : selTujuanEl.value;
            if(!kelasTujuan) return Swal.fire('Belum Lengkap', 'Pilih atau isi Kelas Tujuan terlebih dahulu.', 'warning');

            Swal.fire({ title: 'Memproses...', text: `Memindahkan ${bulkEditKelasSelectedNisn.length} siswa ke kelas ${kelasTujuan}...`, didOpen: () => Swal.showLoading() });

            // 1. Ajukan perubahan kelas untuk tiap siswa terpilih (aksi yang sudah ada: submit_update_request)
            for(const nisn of bulkEditKelasSelectedNisn) {
                const siswa = allStudentsData.find(s => s.NISN === nisn);
                if(!siswa) continue;
                await postData('submit_update_request', { data: { ...siswa, Kelas: kelasTujuan }, nisn_lama: siswa.NISN, role: currentUser ? currentUser.role : '' });
            }

            // 2. Ambil ulang antrean, cari tiket yang baru dibuat, lalu langsung otorisasi (aksi yang sudah ada: get_pending_requests & approve_request)
            const gagal = [];
            const reqRes = await postData('get_pending_requests');
            if(reqRes && reqRes.status === 'success') {
                const pending = reqRes.data || [];
                for(const nisn of bulkEditKelasSelectedNisn) {
                    const match = [...pending].reverse().find(r => r.data_baru && r.data_baru.NISN === nisn && r.data_baru.Kelas === kelasTujuan);
                    if(match) {
                        const res = await postData('approve_request', { id_request: match.id, status: 'DISETUJUI', alasan: 'Edit Kelas' }, true);
                        if (res && res.status === 'error') {
                            const siswa = allStudentsData.find(s => s.NISN === nisn);
                            gagal.push(`${siswa ? siswa.Nama_Lengkap : nisn}: ${res.message || 'Gagal diproses'}`);
                        }
                    }
                }
            }

            Swal.close();
            if (gagal.length > 0) {
                Swal.fire({ icon: 'warning', title: `${gagal.length} Siswa Gagal Dipindahkan`, html: gagal.map(m => `• ${m}`).join('<br>') });
            } else {
                Swal.fire('Berhasil', `${bulkEditKelasSelectedNisn.length} siswa telah dipindahkan ke kelas ${kelasTujuan}.`, 'success');
            }
            bootstrap.Modal.getInstance(document.getElementById('promoteModal')).hide();
            document.getElementById('selectAllStudent').checked = false; toggleSelectAllStudents();
            loadAllStudents(); loadRequests();
        }

        // --- SISWA LOGIC ---
        function renderSiswaProfile(data) {
            currentSiswaData = data;
            document.getElementById('profilNama').innerText = data.Nama_Lengkap;
            document.getElementById('profilKelas').innerText = data.Kelas;
            setFotoEl(document.getElementById('profilFoto'), data);
            document.getElementById('siswaDetailContainer').innerHTML = generateDetailHTML(data);
        }

        // ===== TAMPILAN ARSIP DATA SISWA: kartu ringkasan + tab berwarna =====
        // Grup baru di fieldMap yang belum terdaftar di sini otomatis masuk tab "Lainnya".
        const BD_GRUP = {
            "IDENTITAS PRIBADI": { tab: "identitas", ikon: "fa-id-card", warna: "#2563eb" },
            "FISIK & KESEHATAN": { tab: "kesehatan", ikon: "fa-heartbeat", warna: "#e11d48" },
            "MINAT & BAKAT": { tab: "minat", ikon: "fa-star", warna: "#d97706" },
            "AKADEMIK": { tab: "minat", ikon: "fa-graduation-cap", warna: "#7c3aed" },
            "DATA AYAH": { tab: "keluarga", ikon: "fa-male", warna: "#1d4ed8" },
            "DATA IBU": { tab: "keluarga", ikon: "fa-female", warna: "#db2777" },
            "WALI SISWA": { tab: "keluarga", ikon: "fa-user-shield", warna: "#0d9488", opsional: true }
        };
        const BD_TAB = [["identitas", "Identitas", "fa-id-card"], ["kesehatan", "Kesehatan", "fa-heartbeat"],
                        ["minat", "Minat & Akademik", "fa-star"], ["keluarga", "Keluarga", "fa-users"]];
        // Orang tua berstatus ini: pekerjaan, penghasilan, alamat, HP tidak berlaku (tidak dihitung kurang)
        const BD_STATUS_KEY = { "DATA AYAH": "Status_Ayah", "DATA IBU": "Status_Ibu" };
        const BD_STATUS_TUTUP = ["Meninggal", "Tidak Diketahui"];
        const bdTetap = key => /^Nama_|^Status_/.test(key);
        const bdTutup = (group, data) => !!BD_STATUS_KEY[group] && BD_STATUS_TUTUP.includes(String(data[BD_STATUS_KEY[group]] || '').trim());
        function bdPill(v) {
            const t = v.toLowerCase();
            const k = t.startsWith('hidup') && !/cerai|pisah/.test(t) ? 'hijau' : /cerai|pisah/.test(t) ? 'kuning' : t === 'meninggal' ? 'abu' : /tiri|sambung|angkat/.test(t) ? 'biru' : 'abu';
            return `<span class="bd-pill ${k}">${bdEsc(v)}</span>`;
        }
        // Boleh kosong: tidak dihitung sebagai "belum diisi"
        const BD_OPSIONAL = ["Riwayat_Tinggal_Kelas", "Riwayat_Penyakit", "Riwayat_Pengobatan", "Hal_Tidak_Disukai"];

        function bdEsc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'); }
        function bdKosong(v) { const s = String(v == null ? '' : v).trim(); return s === '' || s === '-'; }
        function bdJudul(g) { return g.toLowerCase().replace(/(^|[\s&])([a-z])/g, (m, a, b) => a + b.toUpperCase()); }
        function bdUmur(t) {
            const d = new Date(t); if (isNaN(d)) return '';
            const n = new Date(); let u = n.getFullYear() - d.getFullYear(); const m = n.getMonth() - d.getMonth();
            if (m < 0 || (m === 0 && n.getDate() < d.getDate())) u--;
            return (u > 0 && u < 100) ? u + ' tahun' : '';
        }
        function bdNilai(key, data) {
            const mentah = data[key];
            if (bdKosong(mentah)) return '';
            if (key.includes('Tanggal')) return formatTanggal(mentah);
            if (key.includes('Penghasilan')) return formatRupiah(mentah);
            return String(mentah);
        }
        function bdItem(label, key, data, tutup) {
            const v = bdNilai(key, data), kosong = v === '';
            let isi;
            if (kosong) isi = '<span class="bd-kosong">' + (tutup && !bdTetap(key) ? 'Tidak berlaku' : 'Belum diisi') + '</span>';
            else if (/^Status_(Ayah|Ibu)$/.test(key)) isi = bdPill(v);
            else if (/No_HP/.test(key)) { const t = v.replace(/[^0-9+]/g, ''); isi = t ? `<a href="tel:${bdEsc(t)}">${bdEsc(v)}</a>` : bdEsc(v); }
            else isi = bdEsc(v);
            const lebar = /Alamat|Riwayat|Hal_/.test(key) || v.length > 42;
            return `<div class="bd-item${lebar ? ' lebar' : ''}"><span class="bd-label">${bdEsc(label)}</span><span class="bd-nilai">${isi}</span></div>`;
        }
        function bdTab(btn) {
            const w = btn.closest('.bd'); if (!w) return;
            const k = btn.dataset.tab;
            w.querySelectorAll('.bd-tab').forEach(b => { const on = b === btn; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
            w.querySelectorAll('.bd-panel').forEach(p => { p.hidden = p.dataset.panel !== k; });
        }

        function generateDetailHTML(data) {
            const grupList = Object.keys(fieldMap).filter(g => g !== 'DATA UTAMA');

            // kelengkapan data (field opsional tidak dihitung)
            const per = {}; let total = 0, terisi = 0;
            for (const [group, fields] of Object.entries(fieldMap)) {
                const opsionalGrup = !!(BD_GRUP[group] && BD_GRUP[group].opsional);
                let t = 0, i = 0;
                const tutup = bdTutup(group, data);
                for (const key of Object.values(fields)) {
                    if (opsionalGrup || BD_OPSIONAL.includes(key) || (tutup && !bdTetap(key))) continue;
                    t++; if (!bdKosong(data[key])) i++;
                }
                per[group] = { t, belum: t - i }; total += t; terisi += i;
            }
            const persen = total ? Math.round(terisi * 100 / total) : 0;
            const tingkat = persen >= 80 ? '' : persen >= 50 ? 'sedang' : 'rendah';

            // kartu ringkasan
            const lahir = [data.Tempat_Lahir, bdKosong(data.Tanggal_Lahir) ? '' : formatTanggal(data.Tanggal_Lahir)].filter(v => !bdKosong(v)).join(', ');
            const umur = bdUmur(data.Tanggal_Lahir);
            const fakta = (ikon, label, nilai, tambah) => `<div class="bd-fakta-item"><span><i class="fas ${ikon}"></i>${label}</span>` +
                (nilai ? `<b>${bdEsc(nilai)}${tambah ? ` <small>· ${bdEsc(tambah)}</small>` : ''}</b>` : '<b class="bd-kosong">Belum diisi</b>') + '</div>';
            const aktif = String(data.Status_Sekolah || '').toLowerCase() === 'aktif';
            let html = '<div class="col-12 bd">' +
                '<section class="bd-ringkas"><div class="bd-ringkas-atas"><div class="bd-chips">' +
                `<span class="bd-chip"><i class="fas fa-hashtag"></i>NISN ${bdEsc(bdKosong(data.NISN) ? '-' : data.NISN)}</span>` +
                `<span class="bd-chip"><i class="fas fa-chalkboard"></i>Kelas ${bdEsc(bdKosong(data.Kelas) ? '-' : data.Kelas)}</span>` +
                (bdKosong(data.Status_Sekolah) ? '' : `<span class="bd-chip ${aktif ? 'ok' : 'warn'}"><i class="fas fa-circle"></i>${bdEsc(data.Status_Sekolah)}</span>`) +
                '</div><div class="bd-lengkap"><div class="bd-lengkap-teks"><b>' + persen + '%</b><span>data terisi</span></div>' +
                `<div class="bd-bar ${tingkat}"><i style="width:${persen}%"></i></div></div></div>` +
                '<div class="bd-fakta">' +
                fakta('fa-birthday-cake', 'Tempat, tanggal lahir', lahir, umur) +
                fakta('fa-venus-mars', 'Jenis kelamin', bdKosong(data.Jenis_Kelamin) ? '' : data.Jenis_Kelamin) +
                fakta('fa-praying-hands', 'Agama', bdKosong(data.Agama) ? '' : data.Agama) +
                fakta('fa-bullseye', 'Cita-cita', bdKosong(data.Cita_Cita) ? '' : data.Cita_Cita) +
                '</div></section>';

            // tab + panel
            const daftarTab = BD_TAB.slice();
            if (grupList.some(g => !BD_GRUP[g])) daftarTab.push(['lainnya', 'Lainnya', 'fa-folder-open']);
            let tabs = '', panels = '', pertama = true;
            for (const [k, nama, ikonTab] of daftarTab) {
                const grups = grupList.filter(g => (BD_GRUP[g] ? BD_GRUP[g].tab : 'lainnya') === k);
                if (!grups.length) continue;
                const belumTab = grups.reduce((s, g) => s + per[g].belum, 0);
                tabs += `<button type="button" role="tab" class="bd-tab${pertama ? ' on' : ''}" data-tab="${k}" aria-selected="${pertama}" onclick="bdTab(this)">` +
                    `<i class="fas ${ikonTab}"></i>${bdEsc(nama)}` +
                    (belumTab ? `<span class="bd-n" title="${belumTab} data belum diisi">${belumTab}</span>` : '') + '</button>';
                const kartu = grups.map(g => {
                    const m = BD_GRUP[g] || { ikon: 'fa-info-circle', warna: '#64748b' }, p = per[g];
                    const tutup = bdTutup(g, data);
                    const lencana = (tutup && !p.belum) ? `<span class="bd-lencana opsional">${bdEsc(data[BD_STATUS_KEY[g]])}</span>`
                        : p.t === 0 ? '<span class="bd-lencana opsional">Opsional</span>'
                        : p.belum ? `<span class="bd-lencana belum">${p.belum} belum diisi</span>`
                        : '<span class="bd-lencana ok"><i class="fas fa-check"></i> Lengkap</span>';
                    const isi = Object.entries(fieldMap[g]).map(([label, key]) => bdItem(label, key, data, tutup)).join('');
                    return `<article class="bd-kartu" style="--c:${m.warna}"><header class="bd-kartu-kepala"><span class="bd-ikon"><i class="fas ${m.ikon}"></i></span>` +
                        `<h6>${bdEsc(bdJudul(g))}</h6>${lencana}</header><div class="bd-isi">${isi}</div></article>`;
                }).join('');
                panels += `<div class="bd-panel ${k}" role="tabpanel" data-panel="${k}"${pertama ? '' : ' hidden'}>${kartu}</div>`;
                pertama = false;
            }
            html += `<nav class="bd-tabs" role="tablist">${tabs}</nav>${panels}</div>`;
            return html;
        }

        // --- EDIT LOGIC ---
        function guruEditSiswa(data) { isGuruEditing=true; currentSiswaData=data; openEditModal(true); }
        function openEditModal(isGuru) {
            const container = document.getElementById('formEditContainer'); container.innerHTML = '';
            document.getElementById('editModalTitle').innerText = isGuru ? "Pembaruan Data Master" : "Formulasi Perubahan Biodata";
            const alertSiswa = document.getElementById('editAlertSiswa');
            if (isGuru) {
                alertSiswa.classList.add('d-none');
            } else {
                alertSiswa.classList.remove('d-none');
            }
            
            container.innerHTML += `<div class="col-12 bg-light p-3 rounded border text-center mb-2"><label class="form-label fw-bold small text-muted">Dokumen Foto Profil</label><input type="file" id="fotoInput" class="form-control form-control-sm" accept="image/*"></div>`;

            for (const [group, fields] of Object.entries(fieldMap)) {
                container.innerHTML += `<div class="col-12"><h6 class="mt-4 mb-2 text-primary small fw-bold text-uppercase">${group}</h6><hr class="mt-0 mb-3 opacity-25"></div>`;
                for (const [label, key] of Object.entries(fields)) {
                    let rawVal = currentSiswaData[key] || '';
                    if (key.includes('Tanggal') && rawVal) { const d = new Date(rawVal); if(!isNaN(d)) rawVal = d.toISOString().split('T')[0]; }
                    const locked = !isGuru && FIELD_TERKUNCI_SISWA.includes(key);
                    const lockedAttr = locked ? 'disabled title="Hanya dapat diubah oleh Guru BK"' : '';
                    let inputHtml = '';
                    if (DROPDOWN_OPTIONS[key]) {
                        let opts = `<option value="">- Pilih -</option>`;
                        DROPDOWN_OPTIONS[key].forEach(opt => opts += `<option value="${opt}" ${rawVal == opt ? 'selected' : ''}>${opt}</option>`);
                        inputHtml = `<select class="form-select form-select-sm" name="${key}" ${lockedAttr}>${opts}</select>`;
                    } else {
                        let type = label.toLowerCase().includes('tanggal') ? 'date' : (key === 'Jarak_Rumah' ? 'number' : 'text');
                        const atrAngka = type === 'number' ? ' step="0.1" min="0" inputmode="decimal" placeholder="mis. 3.5"' : '';
                        inputHtml = `<input type="${type}"${atrAngka} class="form-control form-control-sm" name="${key}" value="${rawVal}" ${lockedAttr}>`;
                    }
                    const lockIcon = locked ? ' <i class="fas fa-lock text-muted" style="font-size:0.7rem;"></i>' : '';
                    container.innerHTML += `<div class="col-md-6 mb-2"><label class="form-label small mb-1 text-muted fw-medium">${label}${lockIcon}</label>${inputHtml}</div>`;
                }
            }
            new bootstrap.Modal(document.getElementById('editModal')).show();
        }

        // ============================================================
        // KOMPRES FOTO DI BROWSER SEBELUM UPLOAD (target maks 50KB)
        // ============================================================
        // Cara kerja: gambar digambar ulang ke <canvas>, lalu diekspor
        // sebagai JPEG dengan kualitas yang diturunkan bertahap. Kalau
        // dengan kualitas terendah masih belum di bawah target, resolusi
        // gambar ikut diperkecil bertahap sampai memenuhi target.
        function compressImage(file, maxKB = 50, maxWidth = 600) {
            return new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onerror = () => reject(new Error('Gagal membaca file foto.'));
                reader.onload = (e) => {
                    const img = new Image();
                    img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
                    img.onload = () => {
                        let width = img.width;
                        let height = img.height;
                        if (width > maxWidth) {
                            height = Math.round(height * (maxWidth / width));
                            width = maxWidth;
                        }

                        const canvas = document.createElement('canvas');
                        const ctx = canvas.getContext('2d');
                        const sizeKB = (dataUrl) => Math.ceil((dataUrl.length * 0.75) / 1024); // ukuran biner (dibulatkan ke atas)

                        const draw = (w, h) => {
                            canvas.width = w;
                            canvas.height = h;
                            ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
                            ctx.drawImage(img, 0, 0, w, h);
                        };

                        draw(width, height);

                        // 1. Turunkan kualitas JPEG bertahap
                        let quality = 0.85;
                        let dataUrl = canvas.toDataURL('image/jpeg', quality);
                        while (sizeKB(dataUrl) > maxKB && quality > 0.3) {
                            quality -= 0.05;
                            dataUrl = canvas.toDataURL('image/jpeg', quality);
                        }

                        // 2. Kalau masih di atas target, perkecil resolusi bertahap
                        let guard = 0; // jaga-jaga supaya tidak infinite loop
                        while (sizeKB(dataUrl) > maxKB && width > 100 && guard < 15) {
                            width = Math.round(width * 0.85);
                            height = Math.round(height * 0.85);
                            draw(width, height);
                            dataUrl = canvas.toDataURL('image/jpeg', 0.6);
                            guard++;
                        }

                        resolve({ dataUrl, finalKB: sizeKB(dataUrl), width, height });
                    };
                    img.src = e.target.result;
                };
                reader.readAsDataURL(file);
            });
        }

        async function submitEdit() {
            let inputs = document.querySelectorAll('#editForm input:not(#fotoInput), #editForm select');
            let newData = { ...currentSiswaData }; let hasChange = false;
            inputs.forEach(inp => { if(inp.value !== currentSiswaData[inp.name]) { newData[inp.name] = inp.value; hasChange = true; }});

            const file = document.getElementById('fotoInput').files[0];
            if(file) {
                if(!file.type.startsWith('image/')) return Swal.fire('Format Salah', 'File yang dipilih bukan gambar.', 'warning');
                try {
                    showLoading(true);
                    const { dataUrl } = await compressImage(file, 50); // target <50KB
                    const up = await postData('upload_foto', { data: dataUrl, filename: newData.NISN+".jpg", nisn: newData.NISN }, true);
                    showLoading(false);
                    if(up && up.status === 'success') { newData.Foto_URL = convertToLH3(up.url); finalizeSubmit(newData); }
                    else { Swal.fire('Gagal Upload', (up && up.message) || 'Terjadi kesalahan saat upload foto.', 'error'); }
                } catch(err) {
                    showLoading(false);
                    Swal.fire('Gagal Memproses Foto', String(err.message || err), 'error');
                }
            } else {
                if(!hasChange) return Swal.fire('Informasi', 'Sistem tidak mendeteksi adanya perubahan data.', 'info');
                finalizeSubmit(newData);
            }
        }

        async function finalizeSubmit(data) {
            const nisnLama = currentSiswaData.NISN;
            // nisn_lama dikirim agar backend bisa menemukan baris data yang benar,
            // termasuk saat field NISN itu sendiri yang sedang diubah.
            // role dikirim agar backend bisa mengabaikan perubahan pada field yang
            // dikunci (NISN, Nama_Lengkap, Kelas, Status_Sekolah, Jenis_Kelamin) kalau
            // pengaju bukan ADMIN (Guru BK) — pertahanan lapis kedua selain UI disabled di atas.
            const res = await postData('submit_update_request', { data, nisn_lama: nisnLama, role: currentUser ? currentUser.role : '' });
            if (res && res.status === 'success') {
                if (isGuruEditing) {
                    // Guru BK: langsung eksekusi perubahan, tidak perlu antre di menu Validasi.
                    // Loading ditahan tampil (showLoading(true)) selama proses auto-approve ini,
                    // supaya tidak ada jeda "kosong" antara loading hilang dan alert muncul —
                    // keduanya sekarang tampil serentak setelah data benar-benar tersimpan.
                    showLoading(true);
                    const approveRes = await autoApproveGuruEdit(nisnLama, data);
                    showLoading(false);
                    if (approveRes && approveRes.status === 'error') {
                        Swal.fire({ icon: 'warning', title: 'Perubahan Belum Tersimpan', text: approveRes.message || 'Gagal menyimpan perubahan. Permintaan tetap tersimpan di antrean Validasi untuk ditinjau ulang.' });
                    } else {
                        Swal.fire({ icon: 'success', title: 'Data Diperbarui', text: 'Perubahan data siswa berhasil disimpan langsung.' });
                    }
                    bootstrap.Modal.getInstance(document.getElementById('editModal')).hide();
                    loadAllStudents(); loadRequests();
                } else {
                    Swal.fire({ icon: 'success', title: 'Pengajuan Disimpan', text: 'Data menunggu tinjauan otoritas (Guru BK).' });
                    bootstrap.Modal.getInstance(document.getElementById('editModal')).hide();
                }
            }
        }

        // Cari tiket yang baru saja dibuat lalu langsung otorisasi otomatis untuk edit oleh Guru BK.
        // Dicocokkan lewat NISN baru ATAU NISN lama, supaya tetap ketemu walau field NISN yang diubah.
        async function autoApproveGuruEdit(nisnLama, submittedData) {
            const reqRes = await postData('get_pending_requests', {}, true);
            if (!(reqRes && reqRes.status === 'success')) return null;
            const pending = reqRes.data || [];
            const match = [...pending].reverse().find(r => r.data_baru && (r.data_baru.NISN === submittedData.NISN || r.data_baru.NISN === nisnLama));
            if (!match) return null;
            return await postData('approve_request', { id_request: match.id, status: 'DISETUJUI', alasan: 'Edit Langsung oleh Guru BK' }, true);
        }

        // --- APPROVAL LOGIC ---
        async function loadRequests() {
            const res = await postData('get_pending_requests');
            if (res && res.status === 'success') {
                allPendingRequests = res.data || [];
                const badge = document.getElementById('badgeReq');
                badge.innerText = allPendingRequests.length; badge.style.display = allPendingRequests.length > 0 ? 'inline-block' : 'none';
                const statMenunggu = document.getElementById('statMenunggu');
                if (statMenunggu) statMenunggu.innerText = allPendingRequests.length;
                reqCurrentPage = 1; renderRequests();
            }
        }

        function renderRequests() {
            const container = document.getElementById('reqListContainer');
            const selectAllContainer = document.getElementById('selectAllContainer');
            const paginationControls = document.getElementById('paginationControls');
            const bulkActions = document.getElementById('bulkActions');

            container.innerHTML = '';
            if (allPendingRequests.length === 0) {
                selectAllContainer.classList.add('d-none'); paginationControls.classList.add('d-none'); bulkActions.classList.add('d-none');
                container.innerHTML = '<div class="col-12"><div class="text-center py-5 text-muted"><i class="fas fa-inbox fa-3x mb-3 opacity-25"></i><p>Antrean kosong. Tidak ada tiket validasi berjalan.</p></div></div>';
                return;
            }

            selectAllContainer.classList.remove('d-none'); paginationControls.classList.remove('d-none');
            const startIndex = (reqCurrentPage - 1) * reqRowsPerPage; const endIndex = startIndex + reqRowsPerPage;
            const pageItems = allPendingRequests.slice(startIndex, endIndex);

            pageItems.forEach(req => {
                const d = req.data_baru;
                const genderIcon = d.Jenis_Kelamin === 'Laki-laki' ? '<i class="fas fa-mars text-primary"></i>' : '<i class="fas fa-venus text-warning"></i>';
                let changes = "<ul class='small mb-0 ps-3 mt-2 text-dark' style='line-height: 1.8;'>";
                for (const [key, value] of Object.entries(req.data_baru)) changes += `<li><span class="text-muted fw-bold">${key.replace(/_/g, ' ')}:</span> ${value}</li>`; changes += "</ul>";

                container.innerHTML += `
                    <div class="col-md-6 mb-2">
                        <div class="card h-100 border-0 shadow-sm" style="border-top: 4px solid var(--color-orange) !important;">
                            <div class="card-body position-relative bg-white rounded">
                                <div class="form-check position-absolute top-0 end-0 m-3">
                                    <input class="form-check-input req-checkbox border-secondary" type="checkbox" value="${req.id}" onchange="updateBulkUI()">
                                </div>
                                <div class="mb-3 pe-4">
                                    <h6 class="fw-bold mb-1 text-dark">${d.Nama_Lengkap}</h6>
                                    <div class="d-flex align-items-center gap-2 text-muted small mb-2">
                                        <span class="badge bg-light text-dark border"><i class="fas fa-hashtag me-1 text-muted"></i>${d.NISN}</span>
                                        <span class="badge bg-light text-dark border"><i class="fas fa-door-open me-1 text-muted"></i>${d.Kelas || '-'}</span>
                                        <span class="badge bg-light text-dark border">${genderIcon} ${d.Jenis_Kelamin || '-'}</span>
                                    </div>
                                </div>
                                <div class="bg-light p-3 rounded mb-3 border border-secondary-subtle small" style="max-height: 120px; overflow-y: auto;">
                                    <div class="fw-bold mb-1 text-primary"><i class="fas fa-exchange-alt me-2"></i>Rincian Usulan Perubahan:</div>
                                    ${changes}
                                </div>
                                <div class="d-flex gap-2">
                                    <button class="btn btn-sm btn-success-custom flex-grow-1 fw-bold" onclick="processReq('${req.id}', 'DISETUJUI')"><i class="fas fa-check me-1"></i> Otorisasi</button>
                                    <button class="btn btn-sm btn-outline-danger bg-white" onclick="processReq('${req.id}', 'DITOLAK')"><i class="fas fa-times me-1"></i> Tolak Usulan</button>
                                </div>
                            </div>
                        </div>
                    </div>`;
            });
            updatePaginationInfo(); document.getElementById('selectAllReq').checked = false; updateBulkUI();
        }

        function updatePaginationInfo() {
            const total = allPendingRequests.length; const start = (reqCurrentPage - 1) * reqRowsPerPage + 1; let end = reqCurrentPage * reqRowsPerPage; if (end > total) end = total;
            document.getElementById('pageInfo').innerText = `${start}-${end} dari ${total}`;
            document.getElementById('btnPrev').disabled = reqCurrentPage === 1; document.getElementById('btnNext').disabled = end >= total;
        }
        function changeRowsPerPage(val) { reqRowsPerPage = parseInt(val); reqCurrentPage = 1; renderRequests(); }
        function changePage(dir) { reqCurrentPage += dir; renderRequests(); }

        function toggleSelectAll() { const isChecked = document.getElementById('selectAllReq').checked; document.querySelectorAll('.req-checkbox').forEach(cb => cb.checked = isChecked); updateBulkUI(); }
        function updateBulkUI() {
            const selected = document.querySelectorAll('.req-checkbox:checked').length; const bulkDiv = document.getElementById('bulkActions');
            document.getElementById('selectedCount').innerText = selected; if(selected > 0) bulkDiv.classList.remove('d-none'); else bulkDiv.classList.add('d-none');
        }

        async function bulkProcess(status) {
            const selected = document.querySelectorAll('.req-checkbox:checked'); if(selected.length === 0) return;
            let alasan = "Divalidasi"; if(status === 'DITOLAK') { const { value } = await Swal.fire({ input: 'text', inputLabel: 'Beri keterangan massal penolakan', showCancelButton: true }); if(!value) return; alasan = value; }
            Swal.fire({ title: 'Eksekusi Sistem...', text: `Menyinkronkan ${selected.length} entitas data...`, didOpen: () => Swal.showLoading() });
            const gagal = [];
            for(let cb of selected) {
                const res = await postData('approve_request', { id_request: cb.value, status: status, alasan: alasan }, true);
                if (res && res.status === 'error') gagal.push(res.message || cb.value);
            }
            Swal.close();
            if (gagal.length > 0) {
                Swal.fire({ icon: 'warning', title: `${gagal.length} Permintaan Gagal Diproses`, html: gagal.map(m => `• ${m}`).join('<br>'), });
            } else {
                Swal.fire('Protokol Selesai', 'Seluruh data terpilih telah diproses.', 'success');
            }
            loadRequests(); loadDashboard();
        }

        async function processReq(id, status) {
            let alasan = "Divalidasi"; if(status === 'DITOLAK') { const { value } = await Swal.fire({ input: 'text', inputLabel: 'Keterangan Penolakan', showCancelButton: true }); if(!value) return; alasan = value; }
            const res = await postData('approve_request', { id_request: id, status, alasan });
            if (res && res.status === 'error') {
                Swal.fire({ icon: 'warning', title: 'Gagal Diproses', text: res.message || 'Permintaan gagal diproses. Permintaan dikembalikan ke antrean.' });
            }
            loadRequests(); loadDashboard();
        }

        // KOP SURAT BIODATA: baris kosong dilewati, baris panjang mengecil.
// Mengembalikan jarak geser isi halaman bila kop lebih tinggi dari biasanya.
// ============================================================
// LOGO KOP: logo kiri & kanan hanya dipakai bila KEDUANYA terisi
// ============================================================
function logoKopCetak(conf) {
    conf = conf || {};
    const kiri = (conf.LOGO_KIRI || '').trim(), kanan = (conf.LOGO_KANAN || '').trim();
    return (kiri && kanan) ? { kiri, kanan } : { kiri: '', kanan: '' };
}

function kopBiodata(doc, conf) {
    let y = 15, awal = true;
    const tulis = (teks, ukuran, jarak) => {
        teks = String(teks || '').trim(); if (!teks) return;
        if (!awal) y += jarak; awal = false;
        doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(ukuran);
        const w = doc.getTextWidth(teks); if (w > 141 && !(window.SUPERAPP_KOP_OTOMATIS && window.SUPERAPP_KOP_OTOMATIS())) doc.setFontSize(Math.max(7, ukuran * 141 / w));
        doc.text(teks, 107.5, y, { align: "center" });
    };
    [conf.HEADER_1, conf.HEADER_2, conf.HEADER_3].forEach(t => tulis(t, 14, 6));
    tulis(conf.NAMA_SEKOLAH || "NAMA SEKOLAH", 16, 7);
    doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(10);
    let alamat = [];
    [conf.ALAMAT, conf.ALAMAT_2].forEach(t => { t = String(t || '').trim(); if (t) alamat = alamat.concat(doc.splitTextToSize(t, 141)); });
    alamat.forEach((t, i) => { y += i ? 4 : 5; doc.text(t, 107.5, y, { align: "center" }); });
    y += 4;
    if (logoKopCetak(conf).kiri) y = Math.max(y, 37);
    doc.setLineWidth(0.5); doc.line(15, y, 200, y); doc.setLineWidth(0.2); doc.line(15, y + 1, 200, y + 1);
    doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(14);
    return Math.max(47, y + 9) - 47;
}

// --- CETAK PDF ---
        async function printPDF() {
            if (!currentSiswaData) return; Swal.fire({ title: 'Kompilasi Dokumen...', text:'Menyusun format standar PDF.', didOpen: () => Swal.showLoading() });
            const { jsPDF } = window.jspdf; const doc = new jsPDF({ orientation: 'p', unit: 'mm', format: [215, 330] }); const conf = appConfig.config || {};
            const getImg = async (url) => { try { const r = await fetch(url); const b = await r.blob(); return new Promise(res => { const fr = new FileReader(); fr.onload=()=>res(fr.result); fr.readAsDataURL(b); }); } catch(e){return null;} };
            
            const lk = logoKopCetak(conf); let logoKiri = lk.kiri ? await getImg(convertToLH3(lk.kiri)) : null; let logoKanan = lk.kanan ? await getImg(convertToLH3(lk.kanan)) : null;
            if(!(logoKiri && logoKanan)) { logoKiri = null; logoKanan = null; }
            if(logoKiri) doc.addImage(logoKiri, 'PNG', 15, 10, 25, 25); if(logoKanan) doc.addImage(logoKanan, 'PNG', 175, 10, 25, 25);

            const geser = kopBiodata(doc, conf);

            doc.setFontSize(14); doc.setFont(SUPERAPP_FONT, "bold");
            const title = `BIODATA ${currentSiswaData.Nama_Lengkap ? currentSiswaData.Nama_Lengkap.toUpperCase() : 'SISWA'}`;
            doc.text(title, 107.5, 47 + geser, { align: "center" });

            const foto = await getImg(convertToLH3(currentSiswaData.Foto_URL));
            if(foto) { doc.addImage(foto, 'JPEG', 165, 50 + geser, 30, 40); doc.rect(165, 50 + geser, 30, 40); } else { doc.rect(165, 50 + geser, 30, 40); doc.setFontSize(8); doc.text("FOTO", 180, 70 + geser, {align:'center'}); }

            const col1X = 15; const col2X = 115; let y1 = 55 + geser; let y2 = 95 + geser;
            const leftGroups = ["DATA UTAMA", "IDENTITAS PRIBADI", "FISIK & KESEHATAN", "MINAT & BAKAT", "AKADEMIK"];
            const rightGroups = ["DATA AYAH", "DATA IBU", "WALI SISWA"];
            doc.setFontSize(10); doc.setFont(SUPERAPP_FONT, "normal");

            for (const [group, fields] of Object.entries(fieldMap)) {
                if (leftGroups.includes(group)) {
                    doc.setFont(SUPERAPP_FONT, "bold"); doc.text(group, col1X, y1); doc.setLineWidth(0.2); doc.line(col1X, y1+1, col1X + 70, y1+1); y1 += 6;
                    doc.setFont(SUPERAPP_FONT, "normal");
                    for (const [label, key] of Object.entries(fields)) {
                        let val = currentSiswaData[key] || '-'; if (key.includes('Tanggal')) val = formatTanggal(val); if (key.includes('Penghasilan')) val = formatRupiah(val);
                        doc.text(label, col1X, y1); doc.text(":", col1X + 40, y1); let lines = doc.splitTextToSize(String(val), 55); doc.text(lines, col1X + 43, y1); y1 += (lines.length * 4.5);
                    } y1 += 4;
                }
            }
            for (const [group, fields] of Object.entries(fieldMap)) {
                if (rightGroups.includes(group)) {
                    doc.setFont(SUPERAPP_FONT, "bold"); doc.text(group, col2X, y2); doc.setLineWidth(0.2); doc.line(col2X, y2+1, col2X + 70, y2+1); y2 += 6;
                    doc.setFont(SUPERAPP_FONT, "normal");
                    for (const [label, key] of Object.entries(fields)) {
                        let val = currentSiswaData[key] || '-'; if (key.includes('Tanggal')) val = formatTanggal(val); if (key.includes('Penghasilan')) val = formatRupiah(val);
                        doc.text(label, col2X, y2); doc.text(":", col2X + 35, y2); let lines = doc.splitTextToSize(String(val), 50); doc.text(lines, col2X + 38, y2); y2 += (lines.length * 4.5);
                    } y2 += 4;
                }
            }

            // --- MULAI DARI SINI ---
            let finalY = Math.max(y1, y2); 
            if(finalY > 270) { doc.addPage(); finalY = 30; } 
            finalY += 10;
            
            const months = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
            const d = new Date(); 
            const dateStr = `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`; 
            const xSig = 145; 
            
            doc.text(`Dicetak : ${tglCetak(dateStr)}`, 107.5, finalY, { align: "center" }); finalY += 5; 
            
            // --- LOGIKA TANDA TANGAN DINAMIS (Guru BK / Siswa) — posisi TENGAH, tanpa Kepsek ---
            let sigTitle = "", sigJabatan = "", sigName = "", sigId = "";

            if (currentUser && currentUser.role === 'SISWA') {
                sigTitle = "Yang Menyatakan,";
                sigJabatan = "Siswa Bersangkutan,";
                sigName = currentUser.nama || currentSiswaData.Nama_Lengkap;
                sigId = `NISN. ${currentUser.nisn || currentSiswaData.NISN}`;
            } else {
                sigTitle = "Mengetahui,";
                sigJabatan = "Guru BK,";
                sigName = (currentUser && currentUser.nama) ? currentUser.nama : (conf.GURU_BK || "Administrator");
                const bkStatus = (currentUser && currentUser.status_id) ? currentUser.status_id : "NIP";
                sigId = `${bkStatus}. ${(currentUser && currentUser.nip) ? currentUser.nip : "-"}`;
            }

            const xSigCenter = 107.5; // tengah halaman A4 (lebar 210mm)

            // Cetak Title & Jabatan (rata tengah)
            doc.text(sigTitle, xSigCenter, finalY, { align: "center" }); finalY += 5; 
            doc.text(sigJabatan, xSigCenter, finalY, { align: "center" }); finalY += 25; // Spasi kosong untuk tanda tangan basah
            
            // Cetak Nama (Bold) & ID (Normal), rata tengah
            doc.setFont(SUPERAPP_FONT, "bold"); 
            doc.text(sigName, xSigCenter, finalY, { align: "center" }); finalY += 5; 
            
            doc.setFont(SUPERAPP_FONT, "normal"); 
            doc.text(sigId, xSigCenter, finalY, { align: "center" });
            
            Swal.close(); 
            window.open(doc.output('bloburl'), '_blank');
        }
		
		// ==========================================
        // LOGIKA CENTANG & CETAK MASSAL (1 FILE PDF)
        // ==========================================
        function toggleSelectAllStudents(fromMobile) {
            const source = fromMobile ? document.getElementById('selectAllStudentMobile') : document.getElementById('selectAllStudent');
            const isChecked = source.checked;
            document.querySelectorAll('.student-checkbox').forEach(cb => cb.checked = isChecked);
            const desktopBox = document.getElementById('selectAllStudent'); if (desktopBox) desktopBox.checked = isChecked;
            const mobileBox = document.getElementById('selectAllStudentMobile'); if (mobileBox) mobileBox.checked = isChecked;
            updateStudentBulkUI();
        }

        function updateStudentBulkUI() {
            // Dedupe: lihat catatan di bulkDeleteSiswa() -- tanpa ini, angka "X siswa
            // dipilih" tampil 2x lipat saat pakai "Pilih Semua".
            const selected = new Set(Array.from(document.querySelectorAll('.student-checkbox:checked')).map(cb => cb.value)).size;
            const btnBulk = document.getElementById('btnBulkPrint');
            const btnEditKelas = document.getElementById('btnBulkEditKelas');
            const btnDelete = document.getElementById('btnBulkDelete');
            const toggleFoto = document.getElementById('fotoToggleContainer');
            
            document.getElementById('countSelectedStudent').innerText = selected;
            document.getElementById('countSelectedKelas').innerText = selected;
            document.getElementById('countSelectedDelete').innerText = selected;
            
            if(selected > 0) {
                btnBulk.classList.remove('d-none');
                btnEditKelas.classList.toggle('d-none', !isAdmin());
                btnDelete.classList.toggle('d-none', !isAdmin());
                toggleFoto.classList.remove('d-none');
            } else {
                btnBulk.classList.add('d-none');
                btnEditKelas.classList.add('d-none');
                btnDelete.classList.add('d-none');
                toggleFoto.classList.add('d-none');
            }
        }

        async function printBulkPDF() {
            // Dedupe: lihat catatan di bulkDeleteSiswa() -- tanpa ini, siswa yang dipilih
            // lewat "Pilih Semua" akan tercetak 2x di PDF.
            const selectedBoxes = [...new Map(Array.from(document.querySelectorAll('.student-checkbox:checked')).map(cb => [cb.value, cb])).values()];
            if (selectedBoxes.length === 0) return;
            
            // Baca apakah centang "Tanpa Foto" aktif
            const skipFoto = document.getElementById('skipFotoCheck').checked;
            
            Swal.fire({ title: 'Menyusun Dokumen...', text: `Menyiapkan data untuk ${selectedBoxes.length} siswa...`, didOpen: () => Swal.showLoading() });
            
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF({ orientation: 'p', unit: 'mm', format: [215, 330] }); 
            const conf = appConfig.config || {};
            const getImg = async (url) => { try { const r = await fetch(url); const b = await r.blob(); return new Promise(res => { const fr = new FileReader(); fr.onload=()=>res(fr.result); fr.readAsDataURL(b); }); } catch(e){return null;} };
            
            // 1. Tarik Kop Surat secara serentak
            const lk = logoKopCetak(conf);
            let [logoKiri, logoKanan] = await Promise.all([
                lk.kiri ? getImg(convertToLH3(lk.kiri)) : null,
                lk.kanan ? getImg(convertToLH3(lk.kanan)) : null
            ]);
            if (!(logoKiri && logoKanan)) { logoKiri = null; logoKanan = null; }

            // 2. Kumpulkan data mentah siswa yang dicentang
            const selectedStudents = [];
            for (let i = 0; i < selectedBoxes.length; i++) {
                const sData = allStudentsData.find(s => s.NISN === selectedBoxes[i].value);
                if (sData) selectedStudents.push(sData);
            }

            // 3. TARIK FOTO SERENTAK (Asynchronous) jika "Tanpa Foto" TIDAK dicentang
            let fotoMap = {};
            if (!skipFoto) {
                Swal.fire({ title: 'Mengunduh Foto...', text: 'Tarik data foto siswa...', didOpen: () => Swal.showLoading() });
                const fotoPromises = selectedStudents.map(s => getImg(convertToLH3(s.Foto_URL)).then(img => ({ nisn: s.NISN, img: img })));
                const fotoResults = await Promise.all(fotoPromises);
                fotoResults.forEach(f => fotoMap[f.nisn] = f.img);
            }

            let isFirstPage = true;

            // 4. PEMBUATAN PDF SANGAT CEPAT (Tanpa jeda download per siswa)
            for (const sData of selectedStudents) {
                if (!isFirstPage) { doc.addPage(); } 
                isFirstPage = false;

                if(logoKiri) doc.addImage(logoKiri, 'PNG', 15, 10, 25, 25); 
                if(logoKanan) doc.addImage(logoKanan, 'PNG', 175, 10, 25, 25);

                const geser = kopBiodata(doc, conf);

                doc.setFontSize(14); doc.setFont(SUPERAPP_FONT, "bold");
                const title = `BIODATA ${sData.Nama_Lengkap ? sData.Nama_Lengkap.toUpperCase() : 'SISWA'}`;
                doc.text(title, 107.5, 47 + geser, { align: "center" });

                // Cek apakah mode tanpa foto aktif
                if (!skipFoto && fotoMap[sData.NISN]) { 
                    doc.addImage(fotoMap[sData.NISN], 'JPEG', 165, 50 + geser, 30, 40); doc.rect(165, 50 + geser, 30, 40); 
                } else { 
                    doc.rect(165, 50 + geser, 30, 40); doc.setFontSize(8); doc.text("FOTO", 180, 70 + geser, {align:'center'}); 
                }

                const col1X = 15; const col2X = 115; let y1 = 55 + geser; let y2 = 95 + geser;
                const leftGroups = ["DATA UTAMA", "IDENTITAS PRIBADI", "FISIK & KESEHATAN", "MINAT & BAKAT", "AKADEMIK"];
                const rightGroups = ["DATA AYAH", "DATA IBU", "WALI SISWA"];
                doc.setFontSize(10); doc.setFont(SUPERAPP_FONT, "normal");

                for (const [group, fields] of Object.entries(fieldMap)) {
                    if (leftGroups.includes(group)) {
                        doc.setFont(SUPERAPP_FONT, "bold"); doc.text(group, col1X, y1); doc.setLineWidth(0.2); doc.line(col1X, y1+1, col1X + 70, y1+1); y1 += 6;
                        doc.setFont(SUPERAPP_FONT, "normal");
                        for (const [label, key] of Object.entries(fields)) {
                            let val = sData[key] || '-'; if (key.includes('Tanggal')) val = formatTanggal(val); if (key.includes('Penghasilan')) val = formatRupiah(val);
                            doc.text(label, col1X, y1); doc.text(":", col1X + 40, y1); let lines = doc.splitTextToSize(String(val), 55); doc.text(lines, col1X + 43, y1); y1 += (lines.length * 4.5);
                        } y1 += 4;
                    }
                }
                for (const [group, fields] of Object.entries(fieldMap)) {
                    if (rightGroups.includes(group)) {
                        doc.setFont(SUPERAPP_FONT, "bold"); doc.text(group, col2X, y2); doc.setLineWidth(0.2); doc.line(col2X, y2+1, col2X + 70, y2+1); y2 += 6;
                        doc.setFont(SUPERAPP_FONT, "normal");
                        for (const [label, key] of Object.entries(fields)) {
                            let val = sData[key] || '-'; if (key.includes('Tanggal')) val = formatTanggal(val); if (key.includes('Penghasilan')) val = formatRupiah(val);
                            doc.text(label, col2X, y2); doc.text(":", col2X + 35, y2); let lines = doc.splitTextToSize(String(val), 50); doc.text(lines, col2X + 38, y2); y2 += (lines.length * 4.5);
                        } y2 += 4;
                    }
                }

                let finalY = Math.max(y1, y2); if(finalY > 270) { doc.addPage(); finalY = 30; } finalY += 10;
                const months = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
                const d = new Date(); const dateStr = `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`; const xSig = 145; 
                
                doc.text(`Dicetak : ${tglCetak(dateStr)}`, 107.5, finalY, { align: "center" }); finalY += 5; 
                
                const bkStatus = (currentUser && currentUser.status_id) ? currentUser.status_id : "NIP";
                let sigTitle = "Mengetahui,", sigJabatan = "Guru BK,", sigName = (currentUser && currentUser.nama) ? currentUser.nama : (conf.GURU_BK || "Administrator"), sigId = `${bkStatus}. ${(currentUser && currentUser.nip) ? currentUser.nip : "-"}`;
                if (currentUser && currentUser.role === 'SISWA') {
                    sigTitle = "Yang Menyatakan,"; sigJabatan = "Siswa Bersangkutan,"; sigName = currentUser.nama || sData.Nama_Lengkap; sigId = `NISN. ${currentUser.nisn || sData.NISN}`;
                }

                // --- Tanda tangan (Guru BK / Siswa) — posisi TENGAH, tanpa Kepsek ---
                const xSigCenter = 107.5; // tengah halaman A4 (lebar 210mm)
                doc.text(sigTitle, xSigCenter, finalY, { align: "center" }); finalY += 5; doc.text(sigJabatan, xSigCenter, finalY, { align: "center" }); finalY += 25; 
                doc.setFont(SUPERAPP_FONT, "bold"); doc.text(sigName, xSigCenter, finalY, { align: "center" }); finalY += 5; 
                doc.setFont(SUPERAPP_FONT, "normal"); doc.text(sigId, xSigCenter, finalY, { align: "center" });
            }

            Swal.close(); 
            document.getElementById('selectAllStudent').checked = false; toggleSelectAllStudents();
            window.open(doc.output('bloburl'), '_blank');
        }

        // ==========================================
        // MENU PENGATURAN: Data Sekolah, Kepala Sekolah/Madrasah, Identitas Guru BK
        // ==========================================
        function loadPengaturanForm() {
            loadKelasList();
            const conf = appConfig.config || {};

            document.getElementById('cfgHeader1').value = conf.HEADER_1 || '';
            document.getElementById('cfgHeader2').value = conf.HEADER_2 || '';
            document.getElementById('cfgNamaSekolah').value = conf.NAMA_SEKOLAH || '';
            document.getElementById('cfgAlamat').value = conf.ALAMAT || '';
            document.getElementById('cfgHeader3').value = conf.HEADER_3 || '';
            document.getElementById('cfgAlamat2').value = conf.ALAMAT_2 || '';
            document.getElementById('cfgKota').value = conf.KOTA || '';
            document.getElementById('cfgZonaWaktu').value = conf.ZONA_WAKTU || 'WIB';
            // logo asli (disimpan terpisah) dipakai agar logo tunggal tidak hilang; fallback ke logo aktif
            setLogoForm('Kiri', conf.LOGO_KIRI_ASLI || conf.LOGO_KIRI || '');
            setLogoForm('Kanan', conf.LOGO_KANAN_ASLI || conf.LOGO_KANAN || '');
            isiPilihanTahun(conf.TAHUN_PELAJARAN);
            document.getElementById('cfgSemester').value = conf.SEMESTER || 'Ganjil';

            document.getElementById('cfgJenisKepala').value = conf.JENIS_KEPALA || 'Kepala Sekolah';
            document.getElementById('cfgKepsekNama').value = conf.KEPSEK_NAMA || '';
            document.getElementById('cfgKepsekStatusId').value = conf.KEPSEK_STATUS_ID || 'NIP';
            document.getElementById('cfgKepsekIdNumber').value = conf.KEPSEK_ID_NUMBER || '';
            isiJabatanKepsek(conf.KEPSEK_JABATAN || conf.JENIS_KEPALA || 'Kepala Sekolah');
            document.getElementById('cfgKepsekPangkat').value = conf.KEPSEK_PANGKAT || '';
            document.getElementById('cfgKepsekGolongan').value = conf.KEPSEK_GOLONGAN || '';
            document.getElementById('cfgKepsekKelamin').value = conf.KEPSEK_KELAMIN || 'Laki-laki';

            if (currentUser) {
                document.getElementById('cfgBkNama').value = currentUser.nama || '';
                document.getElementById('cfgBkStatusId').value = currentUser.status_id || 'NIP';
                document.getElementById('cfgBkNip').value = currentUser.nip || '';
                document.getElementById('cfgBkMapel').value = currentUser.mapel || '';
                document.getElementById('cfgBkKelamin').value = currentUser.kelamin || 'Laki-laki';
            }
        }

        async function refreshAppConfig() {
            const res = await postData('get_config', {}, true);
            if (res && res.status === 'success') {
                appConfig = res;
                updateBerandaOverview();
            }
        }

        function isiPilihanTahun(terpilih) {
            const daftar = [...(appConfig.tahunAjaran || [])];
            if (terpilih && !daftar.includes(terpilih)) daftar.push(terpilih);
            const el = document.getElementById('cfgTahunPelajaran');
            el.replaceChildren(...daftar.sort().map(t => new Option(t, t)));
            if (terpilih) el.value = terpilih;
            tampilkanTahunAjaran();
        }

        function tampilkanTahunAjaran() {
            const aktif = appConfig.config.TAHUN_PELAJARAN;
            const smt = appConfig.config.SEMESTER || 'Ganjil';
            document.getElementById('listTahunAjaran').replaceChildren(...[...(appConfig.tahunAjaran || [])].sort().reverse().map(t => {
                const li = document.createElement('li');
                li.className = 'list-group-item d-flex justify-content-between align-items-center py-2 small';
                const badge = document.createElement('span');
                badge.className = 'badge ' + (t === aktif ? 'bg-success' : 'bg-secondary');
                badge.textContent = t === aktif ? 'Aktif · ' + smt : 'Tidak Aktif';
                li.append(t, badge);
                return li;
            }));
        }

        async function ubahDaftarTahun(action, tahun, pesan) {
            const res = await postData(action, { tahun });
            if (!res) return;
            if (res.status !== 'success') return Swal.fire('Gagal', res.message || 'Terjadi kesalahan', 'error');
            Toast.fire({ icon: 'success', title: pesan });
            await refreshAppConfig();
            isiPilihanTahun(appConfig.config.TAHUN_PELAJARAN);
            document.getElementById('cfgTahunBaru').value = '';
        }

        function tambahTahunAjaran() {
            const t = document.getElementById('cfgTahunBaru').value.trim();
            if (t) ubahDaftarTahun('add_tahun_ajaran', t, 'Tahun ajaran ditambahkan');
        }

        async function hapusTahunAjaran() {
            const t = document.getElementById('cfgTahunPelajaran').value;
            if (!t) return;
            const ok = await Swal.fire({ icon: 'warning', title: 'Hapus ' + t + '?', showCancelButton: true, confirmButtonText: 'Hapus', cancelButtonText: 'Batal' });
            if (ok.isConfirmed) ubahDaftarTahun('delete_tahun_ajaran', t, 'Tahun ajaran dihapus');
        }

        
// ============================================================
// UPLOAD LOGO KIRI / KANAN: kompres < 100 KB, latar transparan
// ============================================================
const LOGO_MAKS_KB = 100;

function setLogoForm(sisi, nilai) {
    document.getElementById('cfgLogo' + sisi).value = nilai || '';
    const prev = document.getElementById('prevLogo' + sisi), info = document.getElementById('infoLogo' + sisi);
    const f = document.getElementById('fileLogo' + sisi); if (f) f.value = '';
    if (nilai) {
        prev.src = convertToLH3(nilai); prev.style.display = '';
        const m = nilai.match(/^data:[^;]+;base64,(.*)$/);
        info.textContent = m ? 'Logo tersimpan (' + Math.ceil(m[1].length * 0.75 / 1024) + ' KB).' : 'Logo dari tautan.';
    } else {
        prev.removeAttribute('src'); prev.style.display = 'none'; info.textContent = 'Belum ada logo.';
    }
}
function hapusLogo(sisi) { setLogoForm(sisi, ''); }

// Hapus latar polos yang tersambung ke tepi gambar (flood fill dari tepi). Hanya jika keempat sudut warnanya mirip.
function hapusLatarLogo(ctx, w, h) {
    const img = ctx.getImageData(0, 0, w, h), d = img.data;
    const px = (x, y) => (y * w + x) * 4;
    const sudut = [px(0, 0), px(w - 1, 0), px(0, h - 1), px(w - 1, h - 1)];
    if (sudut.some(i => d[i + 3] < 10)) return;                  // sudah transparan, tidak perlu
    const ref = [0, 1, 2].map(c => sudut.reduce((a, i) => a + d[i + c], 0) / 4);
    const jauh = (i) => Math.max(Math.abs(d[i] - ref[0]), Math.abs(d[i + 1] - ref[1]), Math.abs(d[i + 2] - ref[2]));
    if (sudut.some(i => jauh(i) > 40)) return;                   // sudut berbeda-beda: latar bukan polos
    const TOL = 48, lihat = new Uint8Array(w * h), antri = [];
    const dorong = (x, y) => { const k = y * w + x; if (!lihat[k] && jauh(k * 4) <= TOL) { lihat[k] = 1; antri.push(k); } };
    for (let x = 0; x < w; x++) { dorong(x, 0); dorong(x, h - 1); }
    for (let y = 0; y < h; y++) { dorong(0, y); dorong(w - 1, y); }
    while (antri.length) {
        const k = antri.pop(), x = k % w, y = (k / w) | 0;
        d[k * 4 + 3] = 0;
        if (x > 0) dorong(x - 1, y); if (x < w - 1) dorong(x + 1, y);
        if (y > 0) dorong(x, y - 1); if (y < h - 1) dorong(x, y + 1);
    }
    // haluskan tepi: piksel yang bersebelahan dengan area transparan dibuat setengah transparan
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const k = y * w + x; if (d[k * 4 + 3] === 0) continue;
        if (d[(k - 1) * 4 + 3] === 0 || d[(k + 1) * 4 + 3] === 0 || d[(k - w) * 4 + 3] === 0 || d[(k + w) * 4 + 3] === 0) {
            if (jauh(k * 4) < 110) d[k * 4 + 3] = 140;
        }
    }
    ctx.putImageData(img, 0, 0);
}

function logoKePNG(file, transparan, maksKB) {
    return new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onerror = () => reject(new Error('Gagal membaca file logo.'));
        fr.onload = (e) => {
            const img = new Image();
            img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
            img.onload = async () => {
                try {
                    let sisiMaks = 400;
                    const kuantisasi = (ctx, w, h) => {      // kurangi jumlah warna agar PNG lebih kecil
                        const im = ctx.getImageData(0, 0, w, h), d = im.data;
                        for (let i = 0; i < d.length; i += 4) { d[i] = d[i] & 0xF0; d[i + 1] = d[i + 1] & 0xF0; d[i + 2] = d[i + 2] & 0xF0; }
                        ctx.putImageData(im, 0, 0);
                    };
                    for (let n = 0; n < 14; n++) {
                        const skala = Math.min(1, sisiMaks / Math.max(img.width, img.height));
                        const w = Math.max(1, Math.round(img.width * skala)), h = Math.max(1, Math.round(img.height * skala));
                        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
                        const ctx = cv.getContext('2d', { willReadFrequently: true });
                        if (!transparan) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }   // latar putih
                        ctx.drawImage(img, 0, 0, w, h);
                        if (transparan) hapusLatarLogo(ctx, w, h);
                        for (const q of [false, true]) {
                            if (q) kuantisasi(ctx, w, h);
                            const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
                            if (blob && blob.size <= maksKB * 1024 - 1024) {        // sisakan margin 1 KB
                                const url = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
                                return resolve({ dataUrl: url, kb: Math.ceil(blob.size / 1024) });
                            }
                        }
                        sisiMaks = Math.round(sisiMaks * 0.8);
                        if (sisiMaks < 48) break;
                    }
                    reject(new Error('Logo tidak dapat dikecilkan hingga di bawah ' + maksKB + ' KB.'));
                } catch (err) { reject(err); }
            };
            img.src = fr.result;
        };
        fr.readAsDataURL(file);
    });
}

async function pilihLogo(sisi, input) {
    const file = input.files && input.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { input.value = ''; return Swal.fire('Format Salah', 'File yang dipilih bukan gambar.', 'warning'); }
    try {
        showLoading(true);
        const transparan = document.getElementById('cfgLogoTransparan').checked;
        const { dataUrl, kb } = await logoKePNG(file, transparan, LOGO_MAKS_KB);
        showLoading(false);
        setLogoForm(sisi, dataUrl);
        document.getElementById('infoLogo' + sisi).textContent = 'Siap disimpan (' + kb + ' KB, PNG' + (transparan ? ', latar transparan' : ', latar putih') + '). Klik "Simpan Identitas Sekolah".';
    } catch (err) {
        showLoading(false); input.value = '';
        Swal.fire('Gagal Memproses Logo', String(err.message || err), 'error');
    }
}

async function submitPengaturanSekolah() {
            const data = {
                HEADER_1: document.getElementById('cfgHeader1').value.trim(),
                HEADER_2: document.getElementById('cfgHeader2').value.trim(),
            HEADER_3: document.getElementById('cfgHeader3').value.trim(),
            ALAMAT_2: document.getElementById('cfgAlamat2').value.trim(),
                NAMA_SEKOLAH: document.getElementById('cfgNamaSekolah').value.trim(),
                ALAMAT: document.getElementById('cfgAlamat').value.replace(/\r\n/g, '\n').trim(),
                KOTA: document.getElementById('cfgKota').value.trim(),
                ZONA_WAKTU: document.getElementById('cfgZonaWaktu').value,
                LOGO_KIRI: document.getElementById('cfgLogoKiri').value.trim(),
                LOGO_KANAN: document.getElementById('cfgLogoKanan').value.trim(),  // server hanya mengaktifkan bila keduanya terisi
                TAHUN_PELAJARAN: document.getElementById('cfgTahunPelajaran').value.trim(),
                SEMESTER: document.getElementById('cfgSemester').value,
            };
            const res = await postData('update_config', { data });
            if (res && res.status === 'success') {
                Toast.fire({ icon: 'success', title: 'Pengaturan sekolah tersimpan' });
                await refreshAppConfig();
                tampilkanTahunAjaran();
            } else if (res) {
                Swal.fire('Gagal Menyimpan', res.message || 'Terjadi kesalahan', 'error');
            }
        }

        function toggleJabatanLain() {
            const lain = document.getElementById('cfgKepsekJabatan').value === 'LAINNYA';
            document.getElementById('cfgKepsekJabatanLain').classList.toggle('d-none', !lain);
        }

        function isiJabatanKepsek(nilai) {
            const sel = document.getElementById('cfgKepsekJabatan');
            const ada = Array.from(sel.options).some(o => o.value === nilai && o.value !== 'LAINNYA');
            sel.value = ada ? nilai : 'LAINNYA';
            document.getElementById('cfgKepsekJabatanLain').value = ada ? '' : nilai;
            toggleJabatanLain();
        }

        function bacaJabatanKepsek() {
            const v = document.getElementById('cfgKepsekJabatan').value;
            return v === 'LAINNYA' ? document.getElementById('cfgKepsekJabatanLain').value.trim() : v;
        }

        async function submitPengaturanKepsek() {
            if (!bacaJabatanKepsek()) {
                Swal.fire('Jabatan kosong', 'Ketik jabatan penanda tangan terlebih dahulu.', 'warning');
                return;
            }
            const data = {
                JENIS_KEPALA: document.getElementById('cfgJenisKepala').value,
                KEPSEK_NAMA: document.getElementById('cfgKepsekNama').value.trim(),
                KEPSEK_STATUS_ID: document.getElementById('cfgKepsekStatusId').value,
                KEPSEK_ID_NUMBER: document.getElementById('cfgKepsekIdNumber').value.trim(),
                KEPSEK_JABATAN: bacaJabatanKepsek(),
                KEPSEK_PANGKAT: document.getElementById('cfgKepsekPangkat').value.trim(),
                KEPSEK_GOLONGAN: document.getElementById('cfgKepsekGolongan').value.trim(),
                KEPSEK_KELAMIN: document.getElementById('cfgKepsekKelamin').value,
            };
            const res = await postData('update_config', { data });
            if (res && res.status === 'success') {
                Toast.fire({ icon: 'success', title: 'Data Kepala Sekolah/Madrasah tersimpan' });
                await refreshAppConfig();
            } else if (res) {
                Swal.fire('Gagal Menyimpan', res.message || 'Terjadi kesalahan', 'error');
            }
        }

        async function submitPengaturanBK() {
            if (!currentUser || !currentUser.username) {
                return Swal.fire('Gagal', 'Sesi tidak valid, silakan login ulang.', 'error');
            }
            const passwordBaru = document.getElementById('cfgBkPasswordBaru').value;
            const passwordKonfirmasi = document.getElementById('cfgBkPasswordKonfirmasi').value;
            if (passwordBaru || passwordKonfirmasi) {
                if (passwordBaru.length < 4) {
                    return Swal.fire('Perhatian', 'Password baru minimal 4 karakter.', 'warning');
                }
                if (passwordBaru !== passwordKonfirmasi) {
                    return Swal.fire('Perhatian', 'Konfirmasi password tidak sama dengan password baru.', 'warning');
                }
            }
            const data = {
                nama_guru: document.getElementById('cfgBkNama').value.trim(),
                status_id: document.getElementById('cfgBkStatusId').value,
                nip: document.getElementById('cfgBkNip').value.trim(),
                mapel: document.getElementById('cfgBkMapel').value.trim(),
                kelamin: document.getElementById('cfgBkKelamin').value,
            };
            if (profilGuruDimuat) data.profil = Object.fromEntries(PROFIL_GURU.map(([k]) => [k, document.getElementById('pg_' + k).value.trim()]));
            if (passwordBaru) data.password = passwordBaru; // username TIDAK PERNAH dikirim/diubah dari form ini
            const res = await postData('update_guru_profile', { username: currentUser.username, data });
            if (res && res.status === 'success') {
                Toast.fire({ icon: 'success', title: passwordBaru ? 'Identitas & password tersimpan' : 'Identitas Guru BK tersimpan' });
                currentUser.nama = data.nama_guru; currentUser.nip = data.nip;
                currentUser.status_id = data.status_id; currentUser.mapel = data.mapel;
                currentUser.kelamin = data.kelamin;
                document.getElementById('guruNameDisplay').innerText = currentUser.nama;
                document.getElementById('guruNipDisplay').innerText = `${data.status_id}: ${data.nip || '-'}`;
                document.getElementById('cfgBkPasswordBaru').value = '';
                document.getElementById('cfgBkPasswordKonfirmasi').value = '';
            } else if (res) {
                Swal.fire('Gagal Menyimpan', res.message || 'Terjadi kesalahan', 'error');
            }
        }

        // --- IMPORT SISWA MASSAL (EXCEL) ---
        function downloadTemplateExcel() {
            const ws = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS]);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Template');
            XLSX.writeFile(wb, 'Template_Import_Siswa_Massal.xlsx');
        }

        function handleImportFileChange(e) {
            const file = e.target.files[0];
            const infoEl = document.getElementById('importPreviewInfo');
            const btnProcess = document.getElementById('btnProcessImport');
            importPreviewRows = [];
            btnProcess.disabled = true;
            if (!file) { infoEl.innerHTML = ''; return; }

            const reader = new FileReader();
            reader.onload = (evt) => {
                try {
                    const data = new Uint8Array(evt.target.result);
                    const wb = XLSX.read(data, { type: 'array' });
                    const sheet = wb.Sheets[wb.SheetNames[0]];
                    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
                    importPreviewRows = rows.filter(r => String(r.NISN || '').trim() !== '');

                    if (!importPreviewRows.length) {
                        infoEl.innerHTML = '<span class="text-danger fw-bold"><i class="fas fa-times-circle me-1"></i>Tidak ada baris valid (kolom NISN wajib diisi).</span>';
                        return;
                    }
                    infoEl.innerHTML = `<span class="text-success fw-bold"><i class="fas fa-check-circle me-1"></i>${importPreviewRows.length} baris siap diimpor.</span> <span class="text-muted">Klik "Proses Import" untuk melanjutkan.</span>`;
                    btnProcess.disabled = false;
                } catch (err) {
                    infoEl.innerHTML = '<span class="text-danger fw-bold">Gagal membaca file. Pastikan format .xlsx sesuai template.</span>';
                }
            };
            reader.readAsArrayBuffer(file);
        }

        async function processImportExcel() {
            if (!importPreviewRows.length) return;
            const confirmResult = await Swal.fire({
                title: 'Konfirmasi Import', icon: 'question',
                text: `Import ${importPreviewRows.length} data siswa dari Excel? Baris dengan NISN yang sudah terdaftar akan otomatis dilewati.`,
                showCancelButton: true, confirmButtonText: 'Ya, Proses Import'
            });
            if (!confirmResult.isConfirmed) return;

            const res = await postData('bulk_add_students', { rows: importPreviewRows });
            if (res && res.status === 'success') {
                let detail = `${res.inserted} siswa berhasil ditambahkan, ${res.skipped} baris dilewati (kosong/NISN duplikat).`;
                Swal.fire({ icon: 'success', title: 'Import Selesai', text: detail });
                importPreviewRows = [];
                document.getElementById('importFileInput').value = '';
                document.getElementById('importPreviewInfo').innerHTML = '';
                document.getElementById('btnProcessImport').disabled = true;
                loadAllStudents();
            } else if (res) {
                Swal.fire('Import Gagal', res.message || 'Terjadi kesalahan pada server', 'error');
            }
        }

        // ==========================================
        // MENU DATA GURU (master list guru/wali kelas + import massal)
        // ==========================================
        async function loadTeachers() {
            const tbody = document.getElementById('tabelGuruBody');
            if (tbody) tbody.innerHTML = '<tr><td colspan="6" class="text-center py-4 text-muted">Memuat data...</td></tr>';
            const res = await postData('get_teachers', {}, true);
            if (res && res.status === 'success') {
                allTeachersData = res.data || [];
                renderTeachersTable();
            } else if (tbody) {
                tbody.innerHTML = '<tr><td colspan="6" class="text-center py-4 text-danger">Gagal memuat data guru.</td></tr>';
            }
        }

        function renderTeachersTable() {
            const tbody = document.getElementById('tabelGuruBody');
            if (!tbody) return;
            if (!allTeachersData.length) {
                tbody.innerHTML = '<tr><td colspan="8" class="text-center py-4 text-muted">Belum ada data guru. Klik "Tambah Guru" atau import Excel.</td></tr>';
                return;
            }
            tbody.innerHTML = allTeachersData.map((g, idx) => {
                const genderBadge = g.kelamin === 'Laki-laki' ? '<span class="badge bg-primary bg-opacity-10 text-primary border border-primary-subtle">L</span>' : '<span class="badge bg-warning bg-opacity-10 text-warning border border-warning-subtle">P</span>';
                const kelasBadge = g.kelas ? `<span class="badge bg-success bg-opacity-10 text-success border border-success-subtle">${g.kelas}</span>` : '<span class="text-muted small">-</span>';
                const jabatanText = g.jabatan ? g.jabatan : '<span class="text-muted small">-</span>';
                const pangkatGolText = (g.pangkat || g.golongan) ? `${g.pangkat || '-'} ${g.golongan ? '/ ' + g.golongan : ''}` : '<span class="text-muted small">-</span>';
                const gStr = JSON.stringify(g).replace(/'/g, "\\'");
                return `
                    <tr>
                        <td class="text-center fw-bold text-muted">${idx + 1}</td>
                        <td class="fw-bold text-dark">${g.nama}</td>
                        <td class="small text-muted">${g.status_id || 'NIP'}. ${g.id_number || '-'}</td>
                        <td class="small">${jabatanText}</td>
                        <td class="small text-muted">${pangkatGolText}</td>
                        <td>${genderBadge}</td>
                        <td>${kelasBadge}</td>
                        <td class="text-center">
                            ${isAdmin() ? `
                            <div class="btn-group btn-group-sm shadow-sm">
                                <button class="btn btn-light text-warning border" title="Edit" onclick='openEditTeacherModal(${gStr})'><i class="fas fa-pen"></i></button>
                                <button class="btn btn-light text-danger border" title="Hapus" onclick="deleteTeacherRow(${g.id})"><i class="fas fa-trash"></i></button>
                            </div>` : '<span class="text-muted small">Lihat saja</span>'}
                        </td>
                    </tr>`;
            }).join('');
        }

        function openAddTeacherModal() {
            document.getElementById('teacherForm').reset();
            document.getElementById('teacherId').value = '';
            document.getElementById('teacherModalTitle').innerHTML = '<i class="fas fa-chalkboard-teacher me-2"></i>Tambah Guru';
            new bootstrap.Modal(document.getElementById('teacherModal')).show();
        }

        function openEditTeacherModal(g) {
            document.getElementById('teacherForm').reset();
            document.getElementById('teacherId').value = g.id;
            document.getElementById('teacherNama').value = g.nama || '';
            document.getElementById('teacherStatusId').value = g.status_id || 'NIP';
            document.getElementById('teacherIdNumber').value = g.id_number || '';
            document.getElementById('teacherJabatan').value = g.jabatan || '';
            document.getElementById('teacherPangkat').value = g.pangkat || '';
            document.getElementById('teacherGolongan').value = g.golongan || '';
            document.getElementById('teacherKelamin').value = g.kelamin || 'Laki-laki';
            document.getElementById('teacherKelas').value = g.kelas || '';
            document.getElementById('teacherModalTitle').innerHTML = '<i class="fas fa-pen me-2"></i>Edit Data Guru';
            new bootstrap.Modal(document.getElementById('teacherModal')).show();
        }

        async function submitTeacherForm() {
            const nama = document.getElementById('teacherNama').value.trim();
            if (!nama) return Swal.fire('Perhatian', 'Nama guru wajib diisi.', 'warning');

            const id = document.getElementById('teacherId').value;
            const data = {
                nama,
                status_id: document.getElementById('teacherStatusId').value,
                id_number: document.getElementById('teacherIdNumber').value.trim(),
                jabatan: document.getElementById('teacherJabatan').value.trim(),
                pangkat: document.getElementById('teacherPangkat').value.trim(),
                golongan: document.getElementById('teacherGolongan').value.trim(),
                kelamin: document.getElementById('teacherKelamin').value,
                kelas: document.getElementById('teacherKelas').value,
            };

            const res = id
                ? await postData('update_teacher', { id: parseInt(id), data })
                : await postData('add_teacher', { data });

            if (res && res.status === 'success') {
                bootstrap.Modal.getInstance(document.getElementById('teacherModal')).hide();
                Toast.fire({ icon: 'success', title: id ? 'Data guru diperbarui' : 'Guru ditambahkan' });
                loadTeachers();
            } else if (res) {
                Swal.fire('Gagal Menyimpan', res.message || 'Terjadi kesalahan', 'error');
            }
        }

        function deleteTeacherRow(id) {
            Swal.fire({
                title: 'Hapus Data Guru?', text: 'Data yang dihapus tidak dapat dikembalikan.', icon: 'warning',
                showCancelButton: true, confirmButtonText: 'Ya, Hapus', confirmButtonColor: '#dc3545'
            }).then(async (result) => {
                if (!result.isConfirmed) return;
                const res = await postData('delete_teacher', { id });
                if (res && res.status === 'success') {
                    Toast.fire({ icon: 'success', title: 'Data guru dihapus' });
                    loadTeachers();
                } else if (res) {
                    Swal.fire('Gagal', res.message || 'Terjadi kesalahan', 'error');
                }
            });
        }

        // ==========================================
        // MENU PENGATURAN > MANAJEMEN KELAS
        // ==========================================
        let allKelasData = [];

        async function loadKelasList() {
            if (!isAdmin()) return;
            const tbody = document.getElementById('tabelKelasBody');
            if (tbody) tbody.innerHTML = '<tr><td colspan="4" class="text-center py-4 text-muted">Memuat data...</td></tr>';
            const res = await postData('get_kelas_list', {}, true);
            if (res && res.status === 'success') {
                allKelasData = res.data || [];
                renderKelasTable();
            } else if (tbody) {
                tbody.innerHTML = '<tr><td colspan="4" class="text-center py-4 text-danger">Gagal memuat data kelas.</td></tr>';
            }
        }

        function renderKelasTable() {
            const tbody = document.getElementById('tabelKelasBody');
            if (!tbody) return;
            if (!allKelasData.length) {
                tbody.innerHTML = '<tr><td colspan="4" class="text-center py-4 text-muted">Belum ada kelas. Klik "Tambah Kelas".</td></tr>';
                return;
            }
            tbody.innerHTML = allKelasData.map(k => {
                const jumlahBadge = k.jumlah_siswa > 0
                    ? `<span class="badge bg-primary bg-opacity-10 text-primary border border-primary-subtle">${k.jumlah_siswa}</span>`
                    : '<span class="text-muted small">0</span>';
                const kStr = JSON.stringify(k).replace(/'/g, "\\'");
                return `
                    <tr>
                        <td class="text-center fw-bold text-muted">${k.urutan ?? '-'}</td>
                        <td class="fw-bold text-dark">${k.nama_kelas}</td>
                        <td class="text-center">${jumlahBadge}</td>
                        <td class="text-center">
                            <div class="btn-group btn-group-sm shadow-sm">
                                <button class="btn btn-light text-warning border" title="Edit" onclick='openEditKelasModal(${kStr})'><i class="fas fa-pen"></i></button>
                                <button class="btn btn-light text-danger border" title="Hapus" onclick="deleteKelasRow(${k.id}, '${(k.nama_kelas || '').replace(/'/g, "\\'")}')"><i class="fas fa-trash"></i></button>
                            </div>
                        </td>
                    </tr>`;
            }).join('');
        }

        function openAddKelasModal() {
            document.getElementById('kelasForm').reset();
            document.getElementById('kelasId').value = '';
            document.getElementById('kelasModalTitle').innerHTML = '<i class="fas fa-door-open me-2"></i>Tambah Kelas';
            new bootstrap.Modal(document.getElementById('kelasModal')).show();
        }

        function openEditKelasModal(k) {
            document.getElementById('kelasForm').reset();
            document.getElementById('kelasId').value = k.id;
            document.getElementById('kelasNama').value = k.nama_kelas || '';
            document.getElementById('kelasUrutan').value = k.urutan ?? '';
            document.getElementById('kelasModalTitle').innerHTML = '<i class="fas fa-pen me-2"></i>Edit Kelas';
            new bootstrap.Modal(document.getElementById('kelasModal')).show();
        }

        async function submitKelasForm() {
            const namaKelas = document.getElementById('kelasNama').value.trim();
            if (!namaKelas) return Swal.fire('Perhatian', 'Nama kelas wajib diisi.', 'warning');

            const id = document.getElementById('kelasId').value;
            const urutanVal = document.getElementById('kelasUrutan').value;
            const data = { nama_kelas: namaKelas };
            if (urutanVal !== '') data.urutan = parseInt(urutanVal);

            const res = id
                ? await postData('update_kelas', { id: parseInt(id), data })
                : await postData('add_kelas', { data });

            if (res && res.status === 'success') {
                bootstrap.Modal.getInstance(document.getElementById('kelasModal')).hide();
                Toast.fire({ icon: 'success', title: id ? 'Kelas diperbarui' : 'Kelas ditambahkan' });
                await loadKelasList();
                await refreshAppConfig();
                applyKelasDropdowns(appConfig.listKelas);
            } else if (res) {
                Swal.fire('Gagal Menyimpan', res.message || 'Terjadi kesalahan', 'error');
            }
        }

        function deleteKelasRow(id, namaKelas) {
            Swal.fire({
                title: 'Hapus Kelas?', text: `Kelas "${namaKelas}" akan dihapus. Kelas yang masih ada siswanya tidak bisa dihapus.`, icon: 'warning',
                showCancelButton: true, confirmButtonText: 'Ya, Hapus', confirmButtonColor: '#dc3545'
            }).then(async (result) => {
                if (!result.isConfirmed) return;
                const res = await postData('delete_kelas', { id });
                if (res && res.status === 'success') {
                    Toast.fire({ icon: 'success', title: 'Kelas dihapus' });
                    await loadKelasList();
                    await refreshAppConfig();
                    applyKelasDropdowns(appConfig.listKelas);
                } else if (res) {
                    Swal.fire('Gagal', res.message || 'Terjadi kesalahan', 'error');
                }
            });
        }

        // --- DATA GURU BK (akun login, beda dari Data Guru/master wali kelas di atas) ---
        let allBkAccounts = [];

        async function loadBkAccounts() {
            const res = await postData('get_bk_accounts', {}, true);
            if (res && res.status === 'success') { allBkAccounts = res.data; renderBkAccountsTable(); }
        }

        function renderBkAccountsTable() {
            const tbody = document.getElementById('tabelBkBody');
            if (!tbody) return;
            if (!allBkAccounts.length) {
                tbody.innerHTML = '<tr><td colspan="7" class="text-center py-4 text-muted">Belum ada akun Guru BK.</td></tr>';
                return;
            }
            tbody.innerHTML = allBkAccounts.map((g, idx) => {
                const roleBadge = g.role === 'ADMIN'
                    ? '<span class="badge bg-primary bg-opacity-10 text-primary border border-primary-subtle">Admin</span>'
                    : '<span class="badge bg-secondary bg-opacity-10 text-secondary border border-secondary-subtle">Guru</span>';
                return `
                    <tr>
                        <td class="text-center fw-bold text-muted">${idx + 1}</td>
                        <td class="fw-bold text-dark">${g.nama_guru || '-'}</td>
                        <td class="small text-muted">${g.username}</td>
                        <td class="small text-muted">${g.status_id || 'NIP'}. ${g.nip || '-'}</td>
                        <td class="small">${g.mapel || '-'}</td>
                        <td>${roleBadge}</td>
                        <td class="text-center admin-only ${isAdmin() ? '' : 'd-none'}">
                            <button class="btn btn-sm btn-light text-primary border" title="Reset Password" onclick="resetBkPasswordRow(${g.id}, '${(g.nama_guru || '').replace(/'/g, "\\'")}')"><i class="fas fa-key"></i></button>
                            <button class="btn btn-sm btn-light text-danger border" title="Hapus" onclick="deleteBkAccountRow(${g.id})"><i class="fas fa-trash"></i></button>
                        </td>
                    </tr>`;
            }).join('');
        }

        function openAddBkModal() {
            document.getElementById('bkForm').reset();
            new bootstrap.Modal(document.getElementById('bkModal')).show();
        }

        async function submitBkForm() {
            const data = {
                nama_guru: document.getElementById('bkNama').value.trim(),
                username: document.getElementById('bkUsername').value.trim(),
                password: document.getElementById('bkPassword').value,
                nip: document.getElementById('bkNip').value.trim(),
                status_id: document.getElementById('bkStatusId').value,
                mapel: document.getElementById('bkMapel').value.trim(),
                kelamin: document.getElementById('bkKelamin').value,
                role: document.getElementById('bkRole').value,
            };
            if (!data.nama_guru || !data.username || !data.password) {
                return Swal.fire('Perhatian', 'Nama, Username, dan Password wajib diisi.', 'warning');
            }
            const res = await postData('add_bk_account', { data });
            if (res && res.status === 'success') {
                bootstrap.Modal.getInstance(document.getElementById('bkModal')).hide();
                Toast.fire({ icon: 'success', title: 'Akun Guru BK ditambahkan' });
                loadBkAccounts();
            } else if (res) {
                Swal.fire('Gagal Menyimpan', res.message || 'Terjadi kesalahan', 'error');
            }
        }

        function deleteBkAccountRow(id) {
            Swal.fire({
                title: 'Hapus Akun Guru BK?', text: 'Akun tidak bisa login lagi setelah dihapus.', icon: 'warning',
                showCancelButton: true, confirmButtonText: 'Ya, Hapus', confirmButtonColor: '#dc3545'
            }).then(async (result) => {
                if (!result.isConfirmed) return;
                const res = await postData('delete_bk_account', { id });
                if (res && res.status === 'success') { Toast.fire({ icon: 'success', title: 'Akun dihapus' }); loadBkAccounts(); }
                else if (res) Swal.fire('Gagal', res.message || 'Terjadi kesalahan', 'error');
            });
        }

        function resetBkPasswordRow(id, nama) {
            Swal.fire({
                title: `Reset Password: ${nama || 'Guru BK'}`,
                html: `<input type="text" id="swalNewPass" class="swal2-input" placeholder="Password baru (min. 4 karakter)">
                       <small class="text-muted d-block mt-1">Username akun ini tidak ikut berubah.</small>`,
                showCancelButton: true, confirmButtonText: 'Reset Password',
                preConfirm: () => {
                    const val = document.getElementById('swalNewPass').value;
                    if (!val || val.length < 4) {
                        Swal.showValidationMessage('Password baru minimal 4 karakter');
                        return false;
                    }
                    return val;
                }
            }).then(async (result) => {
                if (!result.isConfirmed) return;
                const res = await postData('reset_bk_password', { id, new_password: result.value });
                if (res && res.status === 'success') Toast.fire({ icon: 'success', title: 'Password berhasil direset' });
                else if (res) Swal.fire('Gagal', res.message || 'Terjadi kesalahan', 'error');
            });
        }

        // --- IMPORT GURU MASSAL (EXCEL) ---
        function downloadTeacherTemplateExcel() {
            const ws = XLSX.utils.aoa_to_sheet([TEACHER_TEMPLATE_HEADERS]);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Template');
            XLSX.writeFile(wb, 'Template_Import_Guru_Massal.xlsx');
        }

        function handleTeacherImportFileChange(e) {
            const file = e.target.files[0];
            const infoEl = document.getElementById('importTeacherPreviewInfo');
            const btnProcess = document.getElementById('btnProcessTeacherImport');
            importTeacherPreviewRows = [];
            btnProcess.disabled = true;
            if (!file) { infoEl.innerHTML = ''; return; }

            const reader = new FileReader();
            reader.onload = (evt) => {
                try {
                    const data = new Uint8Array(evt.target.result);
                    const wb = XLSX.read(data, { type: 'array' });
                    const sheet = wb.Sheets[wb.SheetNames[0]];
                    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
                    importTeacherPreviewRows = rows.filter(r => String(r.Nama || '').trim() !== '');

                    if (!importTeacherPreviewRows.length) {
                        infoEl.innerHTML = '<span class="text-danger fw-bold"><i class="fas fa-times-circle me-1"></i>Tidak ada baris valid (kolom Nama wajib diisi).</span>';
                        return;
                    }
                    infoEl.innerHTML = `<span class="text-success fw-bold"><i class="fas fa-check-circle me-1"></i>${importTeacherPreviewRows.length} baris siap diimpor.</span> <span class="text-muted">Klik "Proses Import" untuk melanjutkan.</span>`;
                    btnProcess.disabled = false;
                } catch (err) {
                    infoEl.innerHTML = '<span class="text-danger fw-bold">Gagal membaca file. Pastikan format .xlsx sesuai template.</span>';
                }
            };
            reader.readAsArrayBuffer(file);
        }

        async function processTeacherImportExcel() {
            if (!importTeacherPreviewRows.length) return;
            const confirmResult = await Swal.fire({
                title: 'Konfirmasi Import', icon: 'question',
                text: `Import ${importTeacherPreviewRows.length} data guru dari Excel?`,
                showCancelButton: true, confirmButtonText: 'Ya, Proses Import'
            });
            if (!confirmResult.isConfirmed) return;

            const res = await postData('bulk_add_teachers', { rows: importTeacherPreviewRows });
            if (res && res.status === 'success') {
                Swal.fire({ icon: 'success', title: 'Import Selesai', text: `${res.inserted} guru berhasil ditambahkan, ${res.skipped} baris dilewati.` });
                importTeacherPreviewRows = [];
                document.getElementById('importTeacherFileInput').value = '';
                document.getElementById('importTeacherPreviewInfo').innerHTML = '';
                document.getElementById('btnProcessTeacherImport').disabled = true;
                loadTeachers();
            } else if (res) {
                Swal.fire('Import Gagal', res.message || 'Terjadi kesalahan pada server', 'error');
            }
        }

        // --- PROTEKSI FORM BELUM TERSIMPAN ---
        // Menandai form sebagai "kotor" saat guru mengetik di form Tambah/Edit Siswa
        document.addEventListener('input', (e) => {
            if (e.target.closest('#addForm') || e.target.closest('#editForm')) formDirty = true;
        });
        // Reset status begitu modal ditutup (baik disimpan maupun dibatalkan)
        document.getElementById('addModal').addEventListener('hidden.bs.modal', () => { formDirty = false; });
        document.getElementById('editModal').addEventListener('hidden.bs.modal', () => { formDirty = false; });
        // Tampilkan peringatan browser jika user coba menutup/refresh tab saat form belum tersimpan
        window.addEventListener('beforeunload', (e) => {
            if (formDirty) { e.preventDefault(); e.returnValue = ''; }
        });
		
		// HP: sidebar menutup sendiri setelah memilih menu
		document.querySelectorAll('#sidebarMenu .nav-link').forEach(b => b.addEventListener('click', () => document.getElementById('sidebarMenu').classList.remove('show')));
		document.getElementById('closeSidebarBtn').addEventListener('click', function() {
			// ID disesuaikan dengan ID sidebar di HTML Anda yaitu 'sidebarMenu'
			const sidebarElement = document.getElementById('sidebarMenu'); 
			
			if (sidebarElement) {
				// Menutup dengan menghapus class 'show' yang memunculkan sidebar
				sidebarElement.classList.remove('show');
			}
		});
// Profil tambahan Guru BK (dipakai Portal Layanan & Super App)
const PROFIL_GURU = [['tempat_lahir','Tempat Lahir'],['tanggal_lahir','Tanggal Lahir','date'],['agama','Agama'],['alamat_lengkap','Alamat'],['no_wa','No. WA'],['email','Email','email'],['pendidikan_terakhir','Pendidikan Terakhir']];
let profilGuruDimuat = false;
document.getElementById('pills-pengaturan-tab').addEventListener('click', async () => {
    profilGuruDimuat = false;
    if (!document.getElementById('pg_agama')) document.getElementById('cfgBkMapel').closest('.row').insertAdjacentHTML('beforeend',
        PROFIL_GURU.map(([k, l, t]) => `<div class="col-md-6"><label class="form-label small fw-bold text-muted">${l}</label><input type="${t || 'text'}" class="form-control bg-light" id="pg_${k}"></div>`).join(''));
    if (!document.getElementById('pg_foto')) document.getElementById('cfgBkMapel').closest('.row').insertAdjacentHTML('beforeend',
        `<div class="col-12"><label class="form-label small fw-bold text-muted">Foto Profil (otomatis dikecilkan, langsung tersimpan)</label><div class="d-flex align-items-center gap-3"><img id="pg_pratinjau" alt="" class="rounded-circle d-none" style="width:64px;height:64px;object-fit:cover"><input type="file" accept="image/*" class="form-control bg-light" id="pg_foto" onchange="unggahFotoGuru(this)"></div></div>`);
    tampilFotoGuru('');
    PROFIL_GURU.forEach(([k]) => document.getElementById('pg_' + k).value = '');
    const res = await postData('get_profil_guru', { username: currentUser.username });
    if (!res || res.status !== 'success') return;
    PROFIL_GURU.forEach(([k]) => document.getElementById('pg_' + k).value = res.data[k] || '');
    tampilFotoGuru(res.data.url_foto_profil);
    profilGuruDimuat = true;
});

function tampilFotoGuru(url) {
    const img = document.getElementById('pg_pratinjau');
    const m = /drive\.google/.test(url || '') && url.match(/[-\w]{25,}/);
    img.src = m ? 'https://drive.google.com/thumbnail?sz=w200&id=' + m[0] : url || '';
    img.classList.toggle('d-none', !url);
}
// Potong persegi lalu turunkan kualitas/ukuran sampai di bawah 50 KB
async function kompresFoto(file) {
    const gbr = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const sisi = Math.min(gbr.width, gbr.height), c = document.createElement('canvas'), x = c.getContext('2d');
    for (let ukuran = Math.min(600, sisi); ; ukuran = Math.round(ukuran * 0.8)) {
        c.width = c.height = ukuran;
        x.fillStyle = '#fff'; x.fillRect(0, 0, ukuran, ukuran);
        x.drawImage(gbr, (gbr.width - sisi) / 2, (gbr.height - sisi) / 2, sisi, sisi, 0, 0, ukuran, ukuran);
        for (const q of [0.85, 0.7, 0.55]) {
            const hasil = c.toDataURL('image/jpeg', q);
            if ((hasil.length - 23) * 0.75 < 50000) return hasil;
        }
    }
}
async function unggahFotoGuru(input) {
    if (!input.files[0]) return;
    try {
        const foto = await kompresFoto(input.files[0]);
        const res = await postData('upload_foto_guru', { username: currentUser.username, foto });
        if (res && res.status === 'success') { tampilFotoGuru(res.url); Toast.fire({ icon: 'success', title: 'Foto tersimpan' }); }
        else if (res) Swal.fire('Gagal Mengunggah', res.message || 'Terjadi kesalahan', 'error');
    } catch (e) {
        Swal.fire('Foto tidak bisa dibaca', 'Gunakan foto berformat JPG atau PNG.', 'error');
    }
    input.value = '';
}
