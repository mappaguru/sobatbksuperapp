// GANTI DENGAN URL WEB APP ANDA
        const GAS_URL = SUPERAPP_CONFIG.fn("evaluasi-bk-api"); 

        let currentToken = "";
        let currentPernyataan = [];
        let chartInstanceBar = null;
        let chartInstancePie = null;
        let dataLayananLengkap = [];
        let daftarLayananForm = []; // daftar layanan (termasuk Komponen) untuk form evaluasi pengguna
        let globalDataSiswa = [];
        let globalDataGuru = [];
		
		// --- VARIABEL & FUNGSI BARU UNTUK CATATAN LAPORAN ---
        let dataSemuaCatatan = []; 

        async function loadSemuaCatatanLaporan() {
            try {
                let res = await fetch(`${GAS_URL}?action=getCatatanLaporan`);
                dataSemuaCatatan = await res.json();
            } catch (e) { console.error("Gagal memuat catatan", e); }
        }

        function ambilCatatanAktif() {
            let isLayananMode = !document.getElementById('printAreaLayanan').classList.contains('hidden');
            let idLay, tipe, labelRes;
            let txtAnalisis = document.getElementById('inputCatatanAnalisis');
            let txtTindak = document.getElementById('inputCatatanTindakLanjut');

            if (isLayananMode) {
                idLay = document.getElementById('printSelectLayanan').value;
                tipe = document.getElementById('printSelectTipe').value;
                if(!idLay || !tipe) return;
                labelRes = "Responden";

                let dataFilter = allAdminTableData.filter(r => String(r.ID_Layanan) === String(idLay) && r.Tipe_Evaluasi === tipe);
                let totalSkorAll = dataFilter.reduce((a,b) => a + (parseInt(b.Total_Skor)/10), 0);
                let avgSkor = dataFilter.length === 0 ? 0 : (totalSkorAll / dataFilter.length).toFixed(2);
                
                document.getElementById('infoResponden').innerText = dataFilter.length + " Orang";
                document.getElementById('infoSkor').innerText = avgSkor;
                document.getElementById('infoPredikat').innerText = getKetSkor(avgSkor);

                let catatan = dataSemuaCatatan.find(c => String(c.ID_Layanan) === String(idLay) && c.Tipe_Evaluasi === tipe);
                txtAnalisis.value = catatan ? (catatan.Teks_Analisis || "") : "";
                txtTindak.value = catatan ? (catatan.Teks_Tindak_Lanjut || "") : "";
            } else {
                // KONDISI RESPONDEN MODE
                let namaUser = document.getElementById('printSelectUser').value;
                if(!namaUser) return;
                idLay = namaUser;
                tipe = "Individu"; // Penanda khusus di database sheet Catatan_Laporan
                labelRes = "Total Isian";

                let dataFilter = allAdminTableData.filter(r => r.Nama_Evaluator === namaUser);
                let totalSkorAll = dataFilter.reduce((a,b) => a + (parseInt(b.Total_Skor)/10), 0);
                let avgSkor = dataFilter.length === 0 ? 0 : (totalSkorAll / dataFilter.length).toFixed(2);
                
                document.getElementById('infoResponden').innerText = dataFilter.length + " Sesi Layanan";
                document.getElementById('infoSkor').innerText = avgSkor;
                document.getElementById('infoPredikat').innerText = getKetSkor(avgSkor);

                let catatan = dataSemuaCatatan.find(c => String(c.ID_Layanan) === String(idLay) && c.Tipe_Evaluasi === tipe);
                txtAnalisis.value = catatan ? (catatan.Teks_Analisis || "") : "";
                txtTindak.value = catatan ? (catatan.Teks_Tindak_Lanjut || "") : "";
            }
            
            document.getElementById('labelResponden').innerText = labelRes;
            document.getElementById('areaCatatanTambahan').classList.remove('hidden');
        }

        // Data Master & Pagination
        let allAdminTableData = []; 
        let adminTableData = [];    
        let currentPage = 1;
        const rowsPerPage = 10;

        // Data Spesifik Cetak PDF
        let globalSekolah = null; // Menyimpan data kop
        let currentAdminName = "Guru BK";
        let currentAdminNIP = "-";
        let currentAdminKelamin = "-";
        let viewingGuruBK = "";   // Guru BK yang datanya sedang ditampilkan di Jam Efektif & Alokasi Layanan
        let daftarGuruBKAktif = []; // daftar Nama Guru BK (tanpa superadmin), untuk dropdown
        let daftarAdminBKAktif = []; // daftar data lengkap Admin/Guru BK (tanpa superadmin), untuk identitas cetak PDF
		let logoBase64 = null;     // Untuk Logo Kanan
        let logoKiriBase64 = null; // Untuk Logo Kiri

        Chart.defaults.color = '#94a3b8';
        Chart.defaults.borderColor = 'rgba(255, 255, 255, 0.1)';

        const showLoader = (msg = "Memproses...") => { document.getElementById('loader-text').innerText = msg; document.getElementById('loader').style.display = 'flex'; };
        const hideLoader = () => document.getElementById('loader').style.display = 'none';
        const switchSection = (id) => {
            document.querySelectorAll('.page-section').forEach(s => s.classList.remove('active'));
            setTimeout(() => { document.getElementById(id).classList.add('active'); document.getElementById('globalHeader').style.display = (id === 'section-dashboard') ? 'none' : 'block'; }, 50);
        };

        // KONVERSI GAMBAR KE BASE64 UNTUK JSPDF
        async function getBase64FromUrl(url) {
            // Tautan Google Drive diubah ke tautan gambar langsung, lalu digambar ulang menjadi PNG
            const m = String(url).match(/(?:drive\.google\.com|googleusercontent\.com)\/(?:file\/d\/|d\/|(?:open|uc|thumbnail)\?(?:[^#]*&)?id=)([\w-]+)/);
            if (m) url = 'https://lh3.googleusercontent.com/d/' + m[1] + '=w400';
            return new Promise((resolve) => {
                const img = new Image();
                img.crossOrigin = 'anonymous';
                img.onload = () => {
                    const c = document.createElement('canvas');
                    c.width = img.naturalWidth; c.height = img.naturalHeight;
                    c.getContext('2d').drawImage(img, 0, 0);
                    try { resolve(c.toDataURL('image/png')); } catch (e) { resolve(null); }
                };
                img.onerror = () => resolve(null);
                img.src = url;
            });
        }

        window.onload = async () => {
            // SCRIPT JAM, HARI & TAHUN DINAMIS BY AI
            setInterval(() => {
                const opsiHari = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
                const kini = new Date();
                document.getElementById('txtHari').innerText = kini.toLocaleDateString('id-ID', opsiHari);
                document.getElementById('txtJam').innerText = kini.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            }, 1000);
            document.getElementById('tahunBerjalan').innerText = new Date().getFullYear();
            
            try {
                let res = await fetch(`${GAS_URL}?action=getUsers&role=Sekolah`);
                let data = await res.json();
                if(data && data.length > 0) {
                    globalSekolah = data[0];
                    // Tarik Logo Kanan
                    if(globalSekolah["Logo Kanan"] && /^(http|data:image)/.test(globalSekolah["Logo Kanan"])) {
                        document.getElementById('logoSekolah').src = globalSekolah["Logo Kanan"];
                        logoBase64 = await getBase64FromUrl(globalSekolah["Logo Kanan"]);
                    } else {
                        document.getElementById('logoSekolah').style.display = "none";
                    }
                    // Tarik Logo Kiri (Khusus untuk PDF)
                    if(globalSekolah["Logo Kiri"] && /^(http|data:image)/.test(globalSekolah["Logo Kiri"])) {
                        logoKiriBase64 = await getBase64FromUrl(globalSekolah["Logo Kiri"]);
                    }
                }
            } catch (e) {
                console.log("Menggunakan Logo Default.");
            }
        };

        // Toggle lihat/sembunyikan password di form login admin
        function toggleAdminPassVisibility() {
            const input = document.getElementById('adminPass');
            const iconOpen = document.getElementById('iconAdminPassOpen');
            const iconClosed = document.getElementById('iconAdminPassClosed');
            const tampilkan = input.type === 'password';
            input.type = tampilkan ? 'text' : 'password';
            iconOpen.classList.toggle('hidden', tampilkan);
            iconClosed.classList.toggle('hidden', !tampilkan);
        }

        // LOGIN & FETCH DASHBOARD
        async function prosesLoginAdmin() {
            let user = document.getElementById('adminUser').value.trim();
            let pass = document.getElementById('adminPass').value.trim();
            if(!user || !pass) return Swal.fire({background: '#1e293b', color: '#fff', icon: 'warning', title: 'Perhatian', text: 'Username & Password wajib diisi!'});

            showLoader("Tunggu Yah...");
            try {
                // Password dicek di SERVER (hash); daftar admin tidak lagi memuat password.
                let resAdmin = await fetch(GAS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: JSON.stringify({ action: 'loginAdmin', username: user, password: pass }) });
                let dataAdmin = await resAdmin.json();
                let match = dataAdmin.status === 'success' ? dataAdmin.user : null;
                
                if (match) {
                    currentAdminName = match["Nama Guru BK"] || "Guru BK";
                    currentAdminNIP = match["NIP"] || "-";
                    currentAdminKelamin = match["Jenis Kelamin"] || "-";
                    
                    // CEK SUPERADMIN: Jika username-nya superadmin, beri hak akses penuh
                    let usr = String(match.Username).toLowerCase().trim();
                    isSuperAdmin = (usr === 'superadmin');
                    viewingGuruBK = isSuperAdmin ? "" : currentAdminName; // guru biasa selalu lihat datanya sendiri

                    Swal.fire({ background: '#1e293b', color: '#fff', title: 'Akses Diterima', text: `Selamat datang, ${currentAdminName} ${isSuperAdmin ? '(Superadmin)' : ''}`, icon: 'success', timer: 1500, showConfirmButton: false });
                    await fetchLayananForDashboard();
                    await loadSemuaCatatanLaporan();
                    await loadDataDashboard();        
                    switchSection('section-dashboard');
                } else { Swal.fire({background: '#1e293b', color: '#fff', title: 'Ditolak', text: 'Username atau Password salah!', icon: 'error'}); }
            } catch (error) { Swal.fire({background: '#1e293b', color: '#fff', title: 'Error', text: 'Gagal terhubung ke Database Admin.', icon: 'error'}); }
            hideLoader();
        }

        async function fetchLayananForDashboard() {
            try {
                let res = await fetch(`${GAS_URL}?action=getLayanan`);
                dataLayananLengkap = await res.json();
            } catch (e) { console.error(e); }
        }

        async function loadDataDashboard() {
            try {
                let res = await fetch(`${GAS_URL}?action=getUsers&role=Hasil_Isian`);
                let isianMentah = await res.json();
                let isian = [];

                // --- SISTEM FILTER ISOLASI DATA (SUPERADMIN VS GURU BK) ---
                if (isSuperAdmin) {
                    isian = isianMentah; // Superadmin melihat semua data sekolah
                } else {
                    // Guru BK biasa HANYA melihat data yang targetnya adalah nama dia sendiri
                    isian = isianMentah.filter(x => x.Target_Guru_BK === currentAdminName); 
                }

                let total = isian.length;
                let proses = isian.filter(x => x.Tipe_Evaluasi === "Proses").length;
                let hasil = isian.filter(x => x.Tipe_Evaluasi === "Hasil").length;
                let sumGabungan = 0, sumProses = 0, sumHasil = 0;
                
                isian.forEach(x => {
                    let avgRow = parseInt(x.Total_Skor) / 10; // Asumsi skala konversi max 50 jadi 5.0
                    sumGabungan += avgRow;
                    if (x.Tipe_Evaluasi === "Proses") sumProses += avgRow;
                    if (x.Tipe_Evaluasi === "Hasil") sumHasil += avgRow;
                });

                document.getElementById('statTotal').innerText = total;
                document.getElementById('statAvgProses').innerText = proses === 0 ? "0.0" : (sumProses / proses).toFixed(2);
                document.getElementById('statAvgHasil').innerText = hasil === 0 ? "0.0" : (sumHasil / hasil).toFixed(2);
                document.getElementById('statAvgGabungan').innerText = total === 0 ? "0.0" : (sumGabungan / total).toFixed(2);

                let labelsLayanan = [], dataSkorAvg = [], groupLayanan = {};
                isian.forEach(row => {
                    if(!groupLayanan[row.ID_Layanan]) groupLayanan[row.ID_Layanan] = { totalSkor: 0, count: 0 };
                    groupLayanan[row.ID_Layanan].totalSkor += parseInt(row.Total_Skor);
                    groupLayanan[row.ID_Layanan].count += 1;
                });

                for (const [id, data] of Object.entries(groupLayanan)) {
                    let namaLay = dataLayananLengkap.find(l => String(l.ID_Layanan) === String(id));
                    labelsLayanan.push(namaLay ? namaLay.Nama_Layanan : id);
                    dataSkorAvg.push((data.totalSkor / data.count / 10).toFixed(2));
                }

                let groupRole = {};
                isian.forEach(row => { groupRole[row.Role] = (groupRole[row.Role] || 0) + 1; });
                renderCharts(labelsLayanan, dataSkorAvg, Object.keys(groupRole), Object.values(groupRole));

                let filterLay = document.getElementById('filterLayanan');
                filterLay.innerHTML = '<option value="">Semua Layanan</option>';
                dataLayananLengkap.forEach(l => { filterLay.innerHTML += `<option value="${l.ID_Layanan}">${l.Nama_Layanan}</option>`; });

                allAdminTableData = isian.reverse(); 
                filterTable();
            } catch (error) { console.error("Gagal load data", error); }
        }

        function filterTable() {
            let valLay = document.getElementById('filterLayanan').value;
            let valRole = document.getElementById('filterRole').value;
            let valStart = document.getElementById('filterTglAwal').value;
            let valEnd = document.getElementById('filterTglAkhir').value;

            adminTableData = allAdminTableData.filter(row => {
                let matchLay = valLay === "" || String(row.ID_Layanan) === String(valLay);
                let matchRole = valRole === "" || row.Role === valRole;
                let matchDate = true;
                if(valStart || valEnd) {
                    let rowDate = new Date(row.Timestamp); rowDate.setHours(0,0,0,0);
                    if(valStart) { let sDate = new Date(valStart); sDate.setHours(0,0,0,0); if(rowDate < sDate) matchDate = false; }
                    if(valEnd) { let eDate = new Date(valEnd); eDate.setHours(0,0,0,0); if(rowDate > eDate) matchDate = false; }
                }
                return matchLay && matchRole && matchDate;
            });
            idTerpilih.clear(); currentPage = 1; renderTable();
        }

        function renderTable() {
            let start = (currentPage - 1) * rowsPerPage;
            let end = start + rowsPerPage;
            let paginatedItems = adminTableData.slice(start, end);
            let tbody = document.getElementById('tableBody');
            tbody.innerHTML = "";

            if(paginatedItems.length === 0) tbody.innerHTML = `<tr><td colspan="9" class="p-6 text-center text-slate-500 italic">Tidak ada data.</td></tr>`;

            paginatedItems.forEach((row, index) => {
                let no = start + index + 1; // Fitur Penomoran
                let tgl = new Date(row.Timestamp).toLocaleDateString('id-ID', {day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit'});
                let namaLay = dataLayananLengkap.find(l => String(l.ID_Layanan) === String(row.ID_Layanan));
                let layText = namaLay ? namaLay.Nama_Layanan : row.ID_Layanan;

                // --- LOGIKA PENYESUAIAN NAMA TAMPIL ---
                let parts = row.Nama_Evaluator.split('|');
                let namaTampil = parts[0].trim(); // Default ambil nama awal
                
                if (row.Role === 'Siswa' && parts.length > 2) {
                    // Munculkan: Nama Siswa (Kelas X)
                    namaTampil = `${parts[0].trim()} (${parts[2].trim()})`;
                } else if (row.Role === 'Orang Tua' && parts.length > 1) {
                    // Munculkan: Nama Ortu (Ortu dari: Nama Anak)
                    let namaAnak = parts[1].replace('Anak:', '').trim();
                    namaTampil = `${parts[0].replace('(Orang Tua)', '').trim()} (Ortu: ${namaAnak})`;
                }

                tbody.innerHTML += `
                    <tr class="border-b border-slate-200/70 hover:bg-slate-100 transition-colors">
                        <td class="p-3"><input type="checkbox" ${idTerpilih.has(row.ID) ? 'checked' : ''} onchange="pilihIsian(${row.ID}, this.checked)"></td>
                        <td class="p-3 text-slate-500 font-mono">${no}</td>
                        <td class="p-3 text-xs text-slate-600">${tgl}</td>
                        <td class="p-3 font-semibold text-amber-100">${amankan(namaTampil)}</td>
                        <td class="p-3 text-xs">${amankan(row.Role)}</td>
                        <td class="p-3 text-xs">${amankan(layText)}</td>
                        <td class="p-3">
                            <span class="px-2 py-1 rounded text-xs font-bold ${row.Tipe_Evaluasi === 'Proses' ? 'bg-blue-900/50 text-blue-300 border border-blue-700' : 'bg-emerald-900/50 text-emerald-300 border border-emerald-700'}">${amankan(row.Tipe_Evaluasi)}</span>
                        </td>
                        <td class="p-3 font-extrabold text-amber-600 text-center">${row.Total_Skor}</td>
                        <td class="p-3 text-center">
                            <button onclick="cetakRaporIndividu('${row.Timestamp}')" class="bg-amber-500 hover:bg-amber-600 text-slate-900 px-3 py-1.5 rounded-lg shadow-lg text-xs font-bold transition-all">🖨️ Cetak</button>
                            <button onclick="hapusSatu(${row.ID})" class="bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold" title="Hapus isian">🗑️</button>
                        </td>
                    </tr>
                `;
            });
            let totalPages = Math.ceil(adminTableData.length / rowsPerPage) || 1;
            document.getElementById('pageInfo').innerText = `Halaman ${currentPage} dari ${totalPages} (Menampilkan ${adminTableData.length} data)`;
            perbaruiPilihan();
        }

        // Teks dari responden ditampilkan sebagai teks biasa, bukan kode HTML
        function amankan(teks) {
            return String(teks ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        }

        // --- HAPUS ISIAN (SATU / BANYAK) ---
        const idTerpilih = new Set();

        function barisHalaman() {
            const start = (currentPage - 1) * rowsPerPage;
            return adminTableData.slice(start, start + rowsPerPage);
        }
        function perbaruiPilihan() {
            const btn = document.getElementById('btnHapusTerpilih');
            btn.classList.toggle('hidden', idTerpilih.size === 0);
            btn.innerText = `🗑️ Hapus Terpilih (${idTerpilih.size})`;
            const baris = barisHalaman();
            document.getElementById('pilihSemua').checked = baris.length > 0 && baris.every(r => idTerpilih.has(r.ID));
        }
        function pilihIsian(id, dipilih) {
            if (dipilih) idTerpilih.add(id); else idTerpilih.delete(id);
            perbaruiPilihan();
        }
        function pilihSemuaHalaman(dipilih) {
            barisHalaman().forEach(r => dipilih ? idTerpilih.add(r.ID) : idTerpilih.delete(r.ID));
            renderTable();
        }
        function hapusSatu(id) { konfirmasiHapus([id]); }
        function hapusTerpilih() { konfirmasiHapus([...idTerpilih]); }

        async function konfirmasiHapus(ids) {
            if (!ids.length) return;
            const { isConfirmed } = await Swal.fire({
                background: '#1e293b', color: '#fff', icon: 'warning',
                title: `Hapus ${ids.length} isian?`,
                text: 'Data dan catatan rapornya dihapus permanen, tidak bisa dipulihkan.',
                showCancelButton: true, confirmButtonText: 'Ya, Hapus', cancelButtonText: 'Batal', confirmButtonColor: '#dc2626'
            });
            if (!isConfirmed) return;

            showLoader("Menghapus...");
            try {
                const res = await fetch(GAS_URL, { method: 'POST', body: JSON.stringify({ action: 'hapusIsian', ids }) });
                const hasil = await res.json();
                if (hasil.status !== 'success' || !hasil.deleted) throw new Error(hasil.message || 'Gagal menghapus.');

                const filterLay = document.getElementById('filterLayanan').value;
                const halaman = currentPage;
                await loadSemuaCatatanLaporan();
                await loadDataDashboard();
                document.getElementById('filterLayanan').value = filterLay;
                filterTable();
                currentPage = Math.min(halaman, Math.ceil(adminTableData.length / rowsPerPage) || 1);
                renderTable();
                hideLoader();
                Swal.fire({ background: '#1e293b', color: '#fff', icon: 'success', title: `${hasil.deleted} isian dihapus`, timer: 1500, showConfirmButton: false });
            } catch (e) {
                hideLoader();
                Swal.fire({ background: '#1e293b', color: '#fff', icon: 'error', title: 'Gagal', text: e.message });
            }
        }

        function prevPage() { if (currentPage > 1) { currentPage--; renderTable(); } }
        function nextPage() { let totalPages = Math.ceil(adminTableData.length / rowsPerPage); if (currentPage < totalPages) { currentPage++; renderTable(); } }

        function renderCharts(barLabels, barData, pieLabels, pieData) {
            if(chartInstanceBar) chartInstanceBar.destroy();
            if(chartInstancePie) chartInstancePie.destroy();
            const ctxBar = document.getElementById('barChart').getContext('2d');
            let gradBar = ctxBar.createLinearGradient(0, 0, 0, 300);
            gradBar.addColorStop(0, 'rgba(251, 191, 36, 0.9)'); gradBar.addColorStop(1, 'rgba(217, 119, 6, 0.2)');  

            chartInstanceBar = new Chart(ctxBar, {
                type: 'bar',
                data: { labels: barLabels.length>0?barLabels:['Belum Ada Data'], datasets: [{ label: 'Rata-rata Skor', data: barData.length>0?barData:[0], backgroundColor: gradBar, borderColor: '#fbbf24', borderWidth: 1, borderRadius: 8 }] },
                options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { min: 0, max: 5, grid: { color: 'rgba(255,255,255,0.05)' } }, x: { grid: { display: false } } } }
            });

            const ctxPie = document.getElementById('pieChart').getContext('2d');
            chartInstancePie = new Chart(ctxPie, {
                type: 'doughnut',
                data: { labels: pieLabels.length>0?pieLabels:['Belum Ada Data'], datasets: [{ data: pieData.length>0?pieData:[1], backgroundColor: ['#fbbf24', '#3b82f6', '#10b981', '#a855f7', '#f43f5e'], borderWidth: 3, borderColor: '#1e293b', hoverOffset: 6 }] },
                options: { responsive: true, maintainAspectRatio: false, cutout: '70%', plugins: { legend: { position: 'bottom', labels: { color: '#cbd5e1', padding: 20 } } } }
            });
        }

        // ==========================================
        // FITUR CETAK LAPORAN PDF + AI ANALYSIS (BARU)
        // ==========================================
        function openPrintSettings(tipeLap) {
            document.getElementById('printAreaLayanan').classList.add('hidden');
            document.getElementById('printAreaUser').classList.add('hidden');
            
            if(tipeLap === 'layanan') {
                document.getElementById('printModalTitle').innerText = "Cetak Berdasarkan Layanan";
                let selLay = document.getElementById('printSelectLayanan');
                selLay.innerHTML = "";
                dataLayananLengkap.forEach(l => { selLay.innerHTML += `<option value="${l.ID_Layanan}">${l.Nama_Layanan}</option>`; });
                document.getElementById('printAreaLayanan').classList.remove('hidden');
                document.getElementById('btnEksekusiCetak').setAttribute('onclick', "generatePDF('layanan')");
            } 
            else if(tipeLap === 'user') {
                document.getElementById('printModalTitle').innerText = "Cetak Laporan Per Evaluator";
                let selUser = document.getElementById('printSelectUser');
                selUser.innerHTML = "";
                // Ekstrak nama unik dari allAdminTableData
                let uniqueUsers = [...new Set(allAdminTableData.map(item => item.Nama_Evaluator))];
                uniqueUsers.forEach(u => { selUser.innerHTML += `<option value="${amankan(u)}">${amankan(u.split('|')[0])}</option>`; });
                document.getElementById('printAreaUser').classList.remove('hidden');
                document.getElementById('btnEksekusiCetak').setAttribute('onclick', "generatePDF('user')");
            }
			// Beri sedikit jeda agar dropdown terisi dulu, lalu panggil datanya
                setTimeout(() => ambilCatatanAktif(), 100);
            document.getElementById('printSetupModal').classList.remove('hidden');
        }

        function getKetSkor(skor) {
            if(skor >= 4.2) return "Sangat Baik";
            if(skor >= 3.4) return "Baik";
            return "Perlu Peningkatan";
        }

        async function generatePDF(jenis) {
            document.getElementById('printSetupModal').classList.add('hidden');
            showLoader("Menyusun Laporan & Analisis AI...");
            
            setTimeout(() => {
                try {
                    const { jsPDF } = window.jspdf;
                    const doc = new jsPDF('p', 'mm', 'a4');
                    let y = 15;

                    // Pastikan semua teks berwarna hitam
                    doc.setTextColor(0, 0, 0);

                    // --- 1. MEMBANGUN KOP SURAT ---
                    doc.setFont(SUPERAPP_FONT, "bold");
                    if (globalSekolah) {
                        doc.setFontSize(12);
                        if(globalSekolah.Pemerintah) { doc.text(globalSekolah.Pemerintah.toUpperCase(), 105, y, {align: 'center'}); y+=5; }
                        if(globalSekolah.Instansi) { doc.text(globalSekolah.Instansi.toUpperCase(), 105, y, {align: 'center'}); y+=5; }
                        if((window.SUPERAPP_IDENTITAS || {}).header3) { doc.text((window.SUPERAPP_IDENTITAS || {}).header3.toUpperCase(), 105, y, {align: 'center'}); y+=5; }
                        doc.setFontSize(14);
                        if(globalSekolah["Nama Sekolah"]) { doc.text(globalSekolah["Nama Sekolah"].toUpperCase(), 105, y, {align: 'center'}); y+=6; }
                        
                        // TAMBAHAN: Teks "BIMBINGAN DAN KONSELING" di bawah Nama Sekolah
                        doc.setFontSize(12);
                        doc.text((window.SUPERAPP_IDENTITAS?.judul_bk || 'BIMBINGAN DAN KONSELING').toUpperCase(), 105, y, {align: 'center'}); 
                        y+=5; // Menggeser baris alamat ke bawah agar rapi
                        
                        doc.setFontSize(10);
                        doc.setFont(SUPERAPP_FONT, "normal");
                        [globalSekolah.Alamat, (window.SUPERAPP_IDENTITAS || {}).alamat2].join('\n').split(/\r?\n/).filter(function (t) { return t.trim(); }).forEach(function (t) { doc.text(t, 105, y, {align: 'center'}); y+=4; });
                        
                        // Logo Kiri dan Kanan
                        if(logoKiriBase64) { try { doc.addImage(logoKiriBase64, 'PNG', 15, 10, 24, 24); } catch(e){} }
                        if(logoBase64) { try { doc.addImage(logoBase64, 'PNG', 170, 10, 24, 24); } catch(e){} }
                    } else {
                        doc.setFontSize(14); doc.text("LAPORAN EVALUASI BIMBINGAN DAN KONSELING", 105, y, {align: 'center'}); y+=6;
                    }

                    // Garis Kop Hitam
                    y+=3;
                    doc.setDrawColor(0, 0, 0);
                    doc.setLineWidth(0.8); doc.line(15, y, 195, y);
                    y+=1.5; doc.setLineWidth(0.3); doc.line(15, y, 195, y);
                    y+=10;

                    // --- 2. FILTER DATA, SUSUN ANALISIS & RENCANA ---
                    let dataFilter = [];
                    let judul = "";
                    let teksAnalisis = "";
                    let teksTindakLanjut = "";
                    let rumusTeks = "";

                    if (jenis === 'layanan') {
                        let idLay = document.getElementById('printSelectLayanan').value;
                        let tipeLay = document.getElementById('printSelectTipe').value;
                        let namaLay = dataLayananLengkap.find(l => String(l.ID_Layanan) === String(idLay))?.Nama_Layanan || "Layanan";
                        
                        judul = `LAPORAN EVALUASI ${tipeLay.toUpperCase()}`;
                        doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
                        doc.text(judul, 105, y, {align: 'center'}); y+=6;
                        doc.text(`${namaLay.toUpperCase()}`, 105, y, {align: 'center'}); y+=8;
                        
                        dataFilter = allAdminTableData.filter(r => String(r.ID_Layanan) === String(idLay) && r.Tipe_Evaluasi === tipeLay);
                        let totalSkorAll = dataFilter.reduce((a,b)=>a+(parseInt(b.Total_Skor)/10), 0);
                        let avgSkor = dataFilter.length === 0 ? 0 : (totalSkorAll / dataFilter.length).toFixed(2);
                        let kategori = getKetSkor(avgSkor);

                        teksAnalisis = document.getElementById('inputCatatanAnalisis').value.trim() || "-";
                        teksTindakLanjut = document.getElementById('inputCatatanTindakLanjut').value.trim() || "-";

                        try {
                            fetch(GAS_URL, { method: 'POST', body: JSON.stringify({ action: "simpanCatatan", idLayanan: idLay, tipeEvaluasi: tipeLay, teksAnalisis: teksAnalisis, teksTindakLanjut: teksTindakLanjut }) });
                            let idx = dataSemuaCatatan.findIndex(c => String(c.ID_Layanan) === String(idLay) && c.Tipe_Evaluasi === tipeLay);
                            if(idx !== -1) { dataSemuaCatatan[idx].Teks_Analisis = teksAnalisis; dataSemuaCatatan[idx].Teks_Tindak_Lanjut = teksTindakLanjut; } 
                            else { dataSemuaCatatan.push({ID_Layanan: idLay, Tipe_Evaluasi: tipeLay, Teks_Analisis: teksAnalisis, Teks_Tindak_Lanjut: teksTindakLanjut}); }
                        } catch (err) {}

                        let judulAnalisis = tipeLay === "Proses" ? "A. Hasil Analisis Pelaksanaan (Proses)" : "A. Hasil Analisis Dampak (Hasil)";
                        let paragraf = `Berdasarkan data dari ${dataFilter.length} responden, pelaksanaan layanan ${namaLay} memperoleh rata-rata skor ${avgSkor} (${kategori}).\n\nCatatan Analisis Guru BK:\n${teksAnalisis}`;
                        
                        doc.autoTable({
                            startY: y, head: [[judulAnalisis]], body: [[ { content: paragraf, styles: { halign: 'left' } } ]],
                            theme: 'grid', styles: { font: SUPERAPP_FONT, fontSize: 11, textColor: [0,0,0], lineColor: [0,0,0], lineWidth: 0.2 },
                            headStyles: { fillColor: [230, 230, 230], textColor: [0,0,0], fontStyle: 'bold' }, margin: { left: 15, right: 15 }
                        });
                        y = doc.lastAutoTable.finalY + 8;
                    }
                    else if (jenis === 'user') {
                        let namaUser = document.getElementById('printSelectUser').value;
                        let idArr = namaUser.split('|').map(s => s.trim());
                        
                        judul = "LAPORAN EVALUASI PER RESPONDEN";
                        doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
                        doc.text(judul, 105, y, {align: 'center'}); y+=8;

                        dataFilter = allAdminTableData.filter(r => r.Nama_Evaluator === namaUser);
                        let role = dataFilter.length > 0 ? dataFilter[0].Role : "Umum";

                        // --- A. IDENTITAS RESPONDEN ---
                        let infoBody = [];
                        infoBody.push([{ content: "A. Data Identitas Responden", colSpan: 2, styles: { halign: 'left', fontStyle: 'bold', fillColor: [230,230,230] } }]);
                        
                        if(role === 'Siswa') {
                            infoBody.push(["Nama Siswa", idArr[0] || "-"]); infoBody.push(["Jenis Kelamin", idArr[1] || "-"]); infoBody.push(["Kelas", idArr[2]?.replace('Kelas ', '') || "-"]);
                        } else if(role === 'Guru') {
                            infoBody.push(["Nama Guru", idArr[0] || "-"]); infoBody.push(["NIP", idArr[1]?.replace('NIP: ', '') || "-"]); infoBody.push(["Mata Pelajaran", idArr[2]?.replace('Mapel: ', '') || "-"]);
                        } else if(role === 'Orang Tua') {
                            infoBody.push(["Nama Orang Tua", idArr[0]?.replace('(Orang Tua)', '').trim() || "-"]); infoBody.push(["Wali Dari Siswa", idArr[1]?.replace('Anak: ', '') || "-"]);
                        } else if(role === 'Kepala Sekolah') {
                            infoBody.push(["Nama Kepala Sekolah", idArr[0] || "-"]); infoBody.push(["NIP", idArr[1]?.replace('NIP: ', '') || "-"]);
                        } else if(role === 'Pengawas') {
                            infoBody.push(["Nama Pengawas", idArr[0] || "-"]); infoBody.push(["NIP", idArr[1]?.replace('NIP: ', '') || "-"]); infoBody.push(["Asal Instansi", idArr[2]?.replace('Instansi: ', '') || "-"]);
                        } else {
                            infoBody.push(["Nama Lengkap", idArr[0] || "-"]); infoBody.push(["Keterangan Tambahan", idArr.slice(1).join(' | ') || "-"]);
                        }

                        doc.autoTable({
                            startY: y, body: infoBody, theme: 'grid',
                            styles: { font: SUPERAPP_FONT, fontSize: 11, textColor: [0,0,0], lineColor: [0,0,0], lineWidth: 0.2 },
                            columnStyles: { 0: { cellWidth: 50, fontStyle: 'bold' } }, margin: { left: 15, right: 15 }
                        });
                        y = doc.lastAutoTable.finalY + 8;

                        // --- AMBIL INPUTAN KUSTOM DARI MODAL ---
                        teksAnalisis = document.getElementById('inputCatatanAnalisis').value.trim() || "-";
                        teksTindakLanjut = document.getElementById('inputCatatanTindakLanjut').value.trim() || "-";

                        try {
                            fetch(GAS_URL, { method: 'POST', body: JSON.stringify({ action: "simpanCatatan", idLayanan: namaUser, tipeEvaluasi: "Individu", teksAnalisis: teksAnalisis, teksTindakLanjut: teksTindakLanjut }) });
                            let idx = dataSemuaCatatan.findIndex(c => String(c.ID_Layanan) === String(namaUser) && c.Tipe_Evaluasi === "Individu");
                            if(idx !== -1) { dataSemuaCatatan[idx].Teks_Analisis = teksAnalisis; dataSemuaCatatan[idx].Teks_Tindak_Lanjut = teksTindakLanjut; } 
                            else { dataSemuaCatatan.push({ID_Layanan: namaUser, Tipe_Evaluasi: "Individu", Teks_Analisis: teksAnalisis, Teks_Tindak_Lanjut: teksTindakLanjut}); }
                        } catch (err) {}

                        // --- B. ANALISIS GURU BK ---
                        let totalSkorAll = dataFilter.reduce((a,b)=>a+(parseInt(b.Total_Skor)/10), 0);
                        let avgSkor = dataFilter.length === 0 ? 0 : (totalSkorAll / dataFilter.length).toFixed(2);
                        let kategori = getKetSkor(avgSkor);

                        let paragraf = `Dokumen ini merupakan hasil rangkuman evaluasi yang diisi oleh individu terkait dari total ${dataFilter.length} sesi layanan yang telah dievaluasi. Diperoleh rata-rata skor keseluruhan ${avgSkor} (${kategori}).\n\nCatatan Analisis Guru BK:\n${teksAnalisis}`;

                        doc.autoTable({
                            startY: y, head: [["B. Hasil Analisis Isian Responden"]], body: [[ { content: paragraf, styles: { halign: 'left' } } ]],
                            theme: 'grid', styles: { font: SUPERAPP_FONT, fontSize: 11, textColor: [0,0,0], lineColor: [0,0,0], lineWidth: 0.2 },
                            headStyles: { fillColor: [230, 230, 230], textColor: [0,0,0], fontStyle: 'bold' }, margin: { left: 15, right: 15 }
                        });
                        y = doc.lastAutoTable.finalY + 8;
                    }
                    else if (jenis === 'global') {
                        judul = "REKAPITULASI HASIL EVALUASI PROSES DAN EVALUASI HASIL BK";
                        doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
                        doc.text(judul, 105, y, {align: 'center'}); y+=8;
                        
                        dataFilter = allAdminTableData;
                        let dProses = dataFilter.filter(x => x.Tipe_Evaluasi === "Proses");
                        let dHasil = dataFilter.filter(x => x.Tipe_Evaluasi === "Hasil");
                        let avgProses = dProses.length === 0 ? 0 : (dProses.reduce((a,b)=>a+(parseInt(b.Total_Skor)/10),0) / dProses.length).toFixed(2);
                        let avgHasil = dHasil.length === 0 ? 0 : (dHasil.reduce((a,b)=>a+(parseInt(b.Total_Skor)/10),0) / dHasil.length).toFixed(2);
                        
                        let namaSek = globalSekolah ? globalSekolah["Nama Sekolah"] : "sekolah ini";
                        let paragraf = `Laporan ini merangkum seluruh kegiatan Bimbingan dan Konseling di ${namaSek}. Secara akumulatif, aspek Evaluasi Proses dari seluruh layanan mendapatkan skor rata-rata ${avgProses} (${getKetSkor(avgProses)}), menunjukkan bahwa tahapan persiapan hingga pelaksanaan layanan BK telah berjalan dengan kapabilitas manajerial yang terukur. Sementara itu, aspek Evaluasi Hasil mencatatkan skor rata-rata ${avgHasil} (${getKetSkor(avgHasil)}), yang membuktikan bahwa program BK secara keseluruhan memberikan dampak yang konstruktif bagi perkembangan siswa. Guru BK diharapkan menyusun program semester berikutnya berdasarkan landasan data evaluasi ini.`;
                        
                        doc.autoTable({
                            startY: y, head: [["A. Analisis Komprehensif Bimbingan dan Konseling"]], body: [[ { content: paragraf, styles: { halign: 'left' } } ]],
                            theme: 'grid', styles: { font: SUPERAPP_FONT, fontSize: 11, textColor: [0,0,0], lineColor: [0,0,0], lineWidth: 0.2 },
                            headStyles: { fillColor: [230, 230, 230], textColor: [0,0,0], fontStyle: 'bold' }, margin: { left: 15, right: 15 }
                        });
                        y = doc.lastAutoTable.finalY + 8;

                        rumusTeks = "Pendekatan Penilaian: Instrumen menggunakan Skala Likert (1 - 5).\nRumus Penghitungan: Nilai Rata-rata Global = Total Rata-rata Semua Layanan ÷ Total Responden Evaluasi.\nKriteria Predikat: (4.20 - 5.00 = Sangat Baik | 3.40 - 4.19 = Baik | < 3.40 = Perlu Peningkatan)";
                    }

                    if(dataFilter.length === 0) {
                        hideLoader();
                        return Swal.fire({background: '#1e293b', color: '#fff', icon:'warning', title:'Data Kosong', text:'Tidak ada data yang cocok untuk dicetak.'});
                    }

                    // --- 3. KOTAK DINAMIS (BAGIAN SELANJUTNYA: TINDAK LANJUT / RUMUS) ---
                    // Dinamis urutan huruf: Jika Laporan Responden jadi huruf C, lainnya tetap B
                    let hurufB = (jenis === 'user') ? "C" : "B";
                    let judulB = (jenis === 'layanan' || jenis === 'user') ? `${hurufB}. Rencana Tindak Lanjut` : `${hurufB}. Rumus dan Kriteria Skoring`;
                    let kontenB = (jenis === 'layanan' || jenis === 'user') ? teksTindakLanjut : rumusTeks;

                    doc.autoTable({
                        startY: y, head: [[judulB]], body: [[ { content: kontenB, styles: { halign: 'left' } } ]],
                        theme: 'grid', styles: { font: SUPERAPP_FONT, fontSize: 10, textColor: [0,0,0], lineColor: [0,0,0], lineWidth: 0.2 },
                        headStyles: { fillColor: [230, 230, 230], textColor: [0,0,0], fontStyle: 'bold' }, margin: { left: 15, right: 15 }
                    });
                    y = doc.lastAutoTable.finalY + 8;

                    // --- 4. MEMBANGUN TABEL RINCIAN (BAGIAN TERAKHIR) ---
                    let tableHead = [];
                    let tableBody = [];

                    if(jenis === 'layanan') {
                        tableHead = [['No', 'Waktu Pengisian', 'Nama Responden', 'Peran', 'Total Skor']];
                        tableBody = dataFilter.map((r, i) => [ i+1, new Date(r.Timestamp).toLocaleDateString('id-ID'), r.Nama_Evaluator.split('|')[0], r.Role, r.Total_Skor ]);
                    } 
                    else if(jenis === 'user') {
                        tableHead = [['No', 'Waktu Pengisian', 'Layanan BK', 'Nama Guru BK', 'Tipe Evaluasi', 'Total Skor']];
                        tableBody = dataFilter.map((r, i) => {
                            let namaLay = dataLayananLengkap.find(l => String(l.ID_Layanan) === String(r.ID_Layanan))?.Nama_Layanan || r.ID_Layanan;
                            let namaGuruTarget = r.Target_Guru_BK || "-";
                            return [ i+1, new Date(r.Timestamp).toLocaleDateString('id-ID'), namaLay, namaGuruTarget, r.Tipe_Evaluasi, r.Total_Skor ];
                        });
                    }
                    else if(jenis === 'global') {
                        tableHead = [['No', 'Waktu Pengisian', 'Nama Responden', 'Layanan BK', 'Tipe', 'Skor']];
                        tableBody = dataFilter.map((r, i) => {
                            let namaLay = dataLayananLengkap.find(l => String(l.ID_Layanan) === String(r.ID_Layanan))?.Nama_Layanan || r.ID_Layanan;
                            let namaFullDenganPeran = `${r.Nama_Evaluator.split('|')[0].trim()} (${r.Role})`;
                            return [ i+1, new Date(r.Timestamp).toLocaleDateString('id-ID'), namaFullDenganPeran, namaLay, r.Tipe_Evaluasi, r.Total_Skor ];
                        });
                    }

                    // Dinamis urutan huruf tabel: Jika Laporan Responden jadi huruf D, lainnya tetap C
                    let hurufC = (jenis === 'user') ? "D" : "C";
                    let headerC = [{ content: `${hurufC}. Tabel Rincian Data Evaluasi`, colSpan: tableHead[0].length, styles: { halign: 'left', fillColor: [230, 230, 230], fontStyle: 'bold' } }];
                    
                    doc.autoTable({
                        startY: y, head: [headerC], theme: 'grid',
                        styles: { font: SUPERAPP_FONT, fontSize: 10, textColor: [0,0,0], lineColor: [0,0,0], lineWidth: 0.2 }, margin: { left: 15, right: 15 }
                    });

                    doc.autoTable({
                        startY: doc.lastAutoTable.finalY, head: [tableHead[0]], body: tableBody, theme: 'grid',
                        styles: { font: SUPERAPP_FONT, fontSize: 10, textColor: [0,0,0], lineColor: [0,0,0], lineWidth: 0.2, halign: 'center' },
                        headStyles: { fillColor: [230, 230, 230], textColor: [0,0,0], fontStyle: 'bold', halign: 'center' },
                        columnStyles: { 2: { halign: 'left' } }, margin: { left: 15, right: 15 }
                    });

                    // --- 5. TANDA TANGAN & RUMUS SKORING ---
                    let finalY = doc.lastAutoTable.finalY + 10;
                    
                    let teksCatatan = "";
                    if (jenis === 'layanan') {
                        teksCatatan = "Catatan Penilaian:\n- Pendekatan Penilaian: Instrumen menggunakan Skala Likert (1 - 5).\n- Rumus Penghitungan: Nilai Rata-rata Layanan = Jumlah Rata-rata Responden / Total Responden.\n- Kriteria Predikat: (4.20 - 5.00 = Sangat Baik | 3.40 - 4.19 = Baik | < 3.40 = Perlu Peningkatan)";
                    } else if (jenis === 'user') {
                        teksCatatan = "Catatan Penilaian:\n- Pendekatan Penilaian: Instrumen menggunakan Skala Likert (1 - 5).\n- Rumus Penghitungan: Nilai Rata-rata Individu = Total Skor Isian / Jumlah Butir Pernyataan.\n- Kriteria Predikat: (4.20 - 5.00 = Sangat Baik | 3.40 - 4.19 = Baik | < 3.40 = Perlu Peningkatan)";
                    }

                    // Logika Spasi Halaman Dinamis: Butuh sekitar 45mm untuk rumus + tanda tangan
                    let spaceNeeded = (jenis !== 'global') ? 45 : 35;
                    if (finalY > (297 - spaceNeeded)) { doc.addPage(); finalY = 20; } 

                    if (jenis !== 'global') {
                        doc.setFont(SUPERAPP_FONT, "italic"); doc.setFontSize(9); doc.setTextColor(80, 80, 80);
                        doc.text(teksCatatan, 15, finalY);
                        finalY += 18; // Geser garis Y ke bawah rumus untuk tempat tanda tangan
                        doc.setTextColor(0, 0, 0);
                    } else {
                        finalY += 10; // Jarak normal jika cetak global
                    }

                    let kota = (globalSekolah && globalSekolah["Asal Kota"]) ? globalSekolah["Asal Kota"] : "Kota Anda";
                    let tgl = new Date().toLocaleDateString('id-ID', {day:'numeric', month:'long', year:'numeric'});

                    doc.setFontSize(11);
                    doc.setFont(SUPERAPP_FONT, "normal");
                    doc.text("Mengetahui,", 30, finalY);
                    doc.text(SUPERAPP_JABATAN() + ",", 30, finalY + 5);
                    
                    let kepsekName = (globalSekolah && globalSekolah["Nama Kepsek"]) ? globalSekolah["Nama Kepsek"] : "Nama Kepala Sekolah";
                    let kepsekNIP = (globalSekolah && globalSekolah["NIP"]) ? globalSekolah["NIP"] : "-";
                    doc.setFont(SUPERAPP_FONT, "bold"); doc.text(kepsekName, 30, finalY + 25);
                    doc.setFont(SUPERAPP_FONT, "normal"); doc.text(SUPERAPP_KEPSEK(kepsekNIP), 30, finalY + 30);

                    doc.text(kota + ", " + tgl, 120, finalY);
                    doc.text("Guru Bimbingan dan Konseling,", 120, finalY + 5);
                    doc.setFont(SUPERAPP_FONT, "bold"); doc.text(currentAdminName, 120, finalY + 25);
                    doc.setFont(SUPERAPP_FONT, "normal"); doc.text(SUPERAPP_SAYA(currentAdminNIP), 120, finalY + 30);

                    // --- 6. TAMPILKAN DI TAB BARU (LANGSUNG BISA PRINT / UNDUH) ---
                    const pdfBlob = doc.output('blob');
                    const blobUrl = URL.createObjectURL(pdfBlob);
                    
                    // Membuka PDF di tab baru
                    window.open(blobUrl, '_blank');
                    
                    hideLoader();
                    // Kode untuk membuka modal lama dihapus agar tidak mengganggu

                } catch (e) {
                    hideLoader();
                    console.error(e);
                    Swal.fire({background: '#1e293b', color: '#fff', icon:'error', title:'Gagal Mencetak', text:'Terjadi kesalahan saat membuat dokumen PDF.'});
                }
            }, 1000);
        }

        // ==========================================
        // TOKEN, LAYANAN, & PENGIRIMAN EVALUASI
        // ==========================================
        // Menampilkan keterangan Komponen (Layanan Dasar/Responsif/Peminatan & Perencanaan Individual/Dukungan Sistem)
        // dari layanan BK yang sedang dipilih pada form evaluasi.
        function tampilkanKomponenLayanan() {
            const id = document.getElementById('layananSelect').value;
            const ket = document.getElementById('ketKomponenLayanan');
            const layanan = daftarLayananForm.find(l => String(l.ID_Layanan) === String(id));
            if (layanan && layanan.Komponen) {
                ket.innerText = `Komponen: ${layanan.Komponen}`;
                ket.classList.remove('hidden');
            } else {
                ket.classList.add('hidden');
            }
        }

        async function prosesMasukEvaluasi() {
            let code = document.getElementById('inputAuthCode').value.trim().toUpperCase();
            if(!code) return Swal.fire({background: '#1e293b', color: '#fff', icon: 'error', title: 'Oops', text: 'Kode wajib diisi!'});

            showLoader("Memeriksa Token...");
            try {
                let res = await fetch(`${GAS_URL}?action=checkToken&token=${code}`);
                let result = await res.json();
                if (result.valid) {
                    currentToken = code;
                    sessionStorage.setItem("token_evaluasi-bk-api", code);
                    await fetchDaftarLayananForm(); 
                    hideLoader();
                    switchSection('section-evaluasi');
                } else {
                    hideLoader();
                    Swal.fire({background: '#1e293b', color: '#fff', title: 'Ditolak', text: result.message || 'Token salah.', icon: 'error'});
                }
            } catch (error) {
                hideLoader();
                Swal.fire({background: '#1e293b', color: '#fff', title: 'Error', text: 'Gagal terhubung ke server.', icon: 'error'});
            }
        }

        async function fetchDaftarLayananForm() {
            let select = document.getElementById('layananSelect');
            let selectGuru = document.getElementById('targetGuruSelect');
            try {
                let res = await fetch(`${GAS_URL}?action=getLayanan`);
                let data = await res.json();
                daftarLayananForm = data; // simpan lengkap (termasuk Komponen) untuk keterangan komponen layanan
                select.innerHTML = '<option value="">-- Pilih Layanan --</option>';
                data.forEach(l => { select.innerHTML += `<option value="${l.ID_Layanan}">${l.Nama_Layanan}</option>`; });
                tampilkanKomponenLayanan();

                // Tarik daftar Guru BK dari sheet Admin
                let resGuru = await fetch(`${GAS_URL}?action=getUsers&role=Admin`);
                let dataGuru = await resGuru.json();
                selectGuru.innerHTML = '<option value="">-- Pilih Guru BK --</option>';
                dataGuru.forEach(g => { 
                    let usr = String(g.Username).toLowerCase().trim();
                    // Sembunyikan akun superadmin agar tidak bisa dipilih oleh responden
                    if(usr !== 'superadmin') {
                        selectGuru.innerHTML += `<option value="${g["Nama Guru BK"]}">${g["Nama Guru BK"]}</option>`; 
                    }
                });
            } catch (error) { console.error(error); }
        }

        async function aturFormIdentitas() {
            let role = document.getElementById('roleSelect').value;
            let area = document.getElementById('areaIdentitasDinamis');
            if(!role) { area.classList.add('hidden'); area.innerHTML = ""; return; }
            
            area.classList.remove('hidden');
            area.innerHTML = `<div class="flex items-center gap-3 text-amber-600 font-bold animate-pulse text-sm"><div class="spinner !w-5 !h-5 !border-2"></div> Menyiapkan form khusus ${role}...</div>`;

            try {
                if ((role === 'Siswa' || role === 'Orang Tua') && globalDataSiswa.length === 0) {
                    let resS = await fetch(`${GAS_URL}?action=getUsers&role=Siswa`);
                    globalDataSiswa = await resS.json();
                }
                if (role === 'Guru' && globalDataGuru.length === 0) {
                    let resG = await fetch(`${GAS_URL}?action=getUsers&role=Guru`);
                    globalDataGuru = await resG.json();
                }
            } catch (err) { Swal.fire({background: '#1e293b', color: '#fff', icon:'error', title:'Error', text:'Gagal memuat data master.'}); }

            if (role === 'Siswa') {
                let options = globalDataSiswa.map(s => `<option value="${s["Nama Siswa"]}"></option>`).join('');
                area.innerHTML = `
                    <div class="grid md:grid-cols-2 gap-5">
                        <div class="md:col-span-2">
                            <label class="block text-xs font-bold text-slate-600 mb-2 uppercase">Nama Anda</label>
                            <input type="text" id="inputNamaSiswa" list="dataSiswa" oninput="updateDetailSiswa()" class="w-full px-4 py-3 rounded-xl dark-input" placeholder="Ketik nama untuk mencari...">
                            <datalist id="dataSiswa">${options}</datalist>
                        </div>
                        <div><label class="block text-xs font-bold text-slate-600 mb-2 uppercase">Jenis Kelamin</label><input type="text" id="detailKelamin" class="w-full px-4 py-3 rounded-xl bg-slate-100 text-slate-700 font-bold border border-slate-200 outline-none" readonly placeholder="Otomatis"></div>
                        <div><label class="block text-xs font-bold text-slate-600 mb-2 uppercase">Kelas</label><input type="text" id="detailKelas" class="w-full px-4 py-3 rounded-xl bg-slate-100 text-slate-700 font-bold border border-slate-200 outline-none" readonly placeholder="Otomatis"></div>
                    </div>`;
            } else if (role === 'Guru') {
                let options = globalDataGuru.map(g => `<option value="${g["Nama Guru"]}"></option>`).join('');
                area.innerHTML = `
                    <div class="grid md:grid-cols-2 gap-5">
                        <div class="md:col-span-2">
                            <label class="block text-xs font-bold text-slate-600 mb-2 uppercase">Nama Guru</label>
                            <input type="text" id="inputNamaGuru" list="dataGuru" oninput="updateDetailGuru()" class="w-full px-4 py-3 rounded-xl dark-input" placeholder="Ketik nama untuk mencari...">
                            <datalist id="dataGuru">${options}</datalist>
                        </div>
                        <div><label class="block text-xs font-bold text-slate-600 mb-2 uppercase">NIP</label><input type="text" id="detailNIP" class="w-full px-4 py-3 rounded-xl bg-slate-100 text-slate-700 font-bold border border-slate-200 outline-none" readonly placeholder="Otomatis"></div>
                        <div><label class="block text-xs font-bold text-slate-600 mb-2 uppercase">Mata Pelajaran</label><input type="text" id="detailMapel" class="w-full px-4 py-3 rounded-xl bg-slate-100 text-slate-700 font-bold border border-slate-200 outline-none" readonly placeholder="Otomatis"></div>
                    </div>`;
            } else if (role === 'Kepala Sekolah') {
                area.innerHTML = `<div class="grid md:grid-cols-2 gap-5"><div class="md:col-span-2"><label class="block text-xs font-bold text-slate-600 mb-2 uppercase">Nama Lengkap</label><input type="text" id="inputNamaKepsek" class="w-full px-4 py-3 rounded-xl dark-input" placeholder="Ketik nama lengkap..."></div><div class="md:col-span-2"><label class="block text-xs font-bold text-slate-600 mb-2 uppercase">NIP</label><input type="text" id="inputNIPKepsek" class="w-full px-4 py-3 rounded-xl dark-input" placeholder="Ketik NIP..."></div></div>`;
            } else if (role === 'Pengawas') {
                area.innerHTML = `<div class="grid md:grid-cols-2 gap-5"><div class="md:col-span-2"><label class="block text-xs font-bold text-slate-600 mb-2 uppercase">Nama Lengkap</label><input type="text" id="inputNamaPengawas" class="w-full px-4 py-3 rounded-xl dark-input" placeholder="Ketik nama pengawas..."></div><div><label class="block text-xs font-bold text-slate-600 mb-2 uppercase">NIP</label><input type="text" id="inputNIPPengawas" class="w-full px-4 py-3 rounded-xl dark-input" placeholder="Ketik NIP..."></div><div><label class="block text-xs font-bold text-slate-600 mb-2 uppercase">Instansi</label><input type="text" id="inputInstansi" class="w-full px-4 py-3 rounded-xl dark-input" placeholder="Asal Instansi..."></div></div>`;
            } else if (role === 'Orang Tua') {
                // Tampilan: Nama Siswa (Kelas)
                let options = globalDataSiswa.map(s => `<option value="${s["Nama Siswa"]} (${s["Kelas"]})"></option>`).join('');
                area.innerHTML = `
                    <div class="grid md:grid-cols-2 gap-5">
                        <div class="md:col-span-2">
                            <label class="block text-xs font-bold text-slate-600 mb-2 uppercase">Nama Anda (Orang Tua)</label>
                            <input type="text" id="inputNamaOrtu" class="w-full px-4 py-3 rounded-xl dark-input" placeholder="Ketik nama Anda...">
                        </div>
                        <div class="md:col-span-2">
                            <label class="block text-xs font-bold text-slate-600 mb-2 uppercase">Nama Anak Anda</label>
                            <input type="text" id="inputNamaAnak" list="dataAnak" class="w-full px-4 py-3 rounded-xl dark-input" placeholder="Ketik nama anak untuk mencari...">
                            <datalist id="dataAnak">${options}</datalist>
                        </div>
                    </div>`;
            }
        }

        function updateDetailSiswa() { 
            let val = document.getElementById('inputNamaSiswa').value; 
            let student = globalDataSiswa.find(s => s["Nama Siswa"] === val);
            if(student) { 
                document.getElementById('detailKelamin').value = student["Kelamin"]; 
                document.getElementById('detailKelas').value = student["Kelas"]; 
            } else { 
                document.getElementById('detailKelamin').value = ""; 
                document.getElementById('detailKelas').value = ""; 
            } 
        }

        function updateDetailGuru() { 
            let val = document.getElementById('inputNamaGuru').value; 
            let guru = globalDataGuru.find(g => g["Nama Guru"] === val);
            if(guru) { 
                document.getElementById('detailNIP').value = guru["NIP"] || "-"; 
                document.getElementById('detailMapel').value = guru["Mapel"] || "-"; 
            } else { 
                document.getElementById('detailNIP').value = ""; 
                document.getElementById('detailMapel').value = ""; 
            } 
        }
		
        async function fetchPernyataan() {
            let idLayanan = document.getElementById('layananSelect').value;
            let tipe = document.getElementById('tipeSelect').value;
            if(!idLayanan || !tipe) return Swal.fire({background: '#1e293b', color: '#fff', icon:'warning', title:'Oops', text:'Layanan dan Tipe wajib dipilih!'});

            showLoader("Menyiapkan Instrumen...");
            try {
                let res = await fetch(`${GAS_URL}?action=getPernyataan&idLayanan=${idLayanan}&tipe=${tipe}`);
                currentPernyataan = await res.json();
                let container = document.getElementById('containerPertanyaan');
                container.innerHTML = "";
                
                if (currentPernyataan.length === 0) {
                    hideLoader(); document.getElementById('wrapperKuesioner').classList.add('hidden');
                    return Swal.fire({background: '#1e293b', color: '#fff', icon:'info', title:'Info', text:'Belum ada instrumen untuk kategori ini.'});
                }

                currentPernyataan.forEach((item, index) => {
                    let no = index + 1;
                    container.innerHTML += `<div class="bg-slate-100 p-5 rounded-xl border border-slate-200/70"><p class="text-slate-800 font-semibold mb-4 text-sm md:text-base">${no}. ${item.Pernyataan}</p><div class="rating-wrapper">${[1, 2, 3, 4, 5].map(v => `<label class="rating-option"><input type="radio" name="skor_${no}" value="${v}"><span>${v}</span></label>`).join('')}</div></div>`;
                });
                hideLoader(); document.getElementById('wrapperKuesioner').classList.remove('hidden');
            } catch (error) { hideLoader(); Swal.fire({background: '#1e293b', color: '#fff', icon:'error', title:'Error', text:'Gagal memuat kuesioner.'}); }
        }

        async function submitDataEvaluasi() {
            let role = document.getElementById('roleSelect').value;
            let finalNama = "";
            if (!role) return Swal.fire({background: '#1e293b', color: '#fff', icon:'warning', title:'Perhatian', text:'Peran belum dipilih!'});
            
            if (role === "Siswa") { 
                let val = document.getElementById('inputNamaSiswa')?.value; 
                let student = globalDataSiswa.find(s => s["Nama Siswa"] === val);
                if(!student) return Swal.fire({background: '#1e293b', color: '#fff', icon:'warning', title:'Perhatian', text:'Nama Siswa tidak ditemukan di database!'}); 
                finalNama = `${student["Nama Siswa"]} | ${student["Kelamin"]} | Kelas ${student["Kelas"]}`; 
            } 
            else if (role === "Guru") { 
                let val = document.getElementById('inputNamaGuru')?.value; 
                let guru = globalDataGuru.find(g => g["Nama Guru"] === val);
                if(!guru) return Swal.fire({background: '#1e293b', color: '#fff', icon:'warning', title:'Perhatian', text:'Nama Guru tidak ditemukan di database!'}); 
                finalNama = `${guru["Nama Guru"]} | NIP: ${guru["NIP"]} | Mapel: ${guru["Mapel"]}`; 
            } 
            else if (role === "Kepala Sekolah") { 
                let nama = document.getElementById('inputNamaKepsek')?.value.trim(); 
                let nip = document.getElementById('inputNIPKepsek')?.value.trim(); 
                if(!nama || !nip) return Swal.fire({background: '#1e293b', color: '#fff', icon:'warning', title:'Perhatian', text:'Nama dan NIP wajib diisi!'}); 
                finalNama = `${nama} | NIP: ${nip}`; 
            } 
            else if (role === "Pengawas") { 
                let nama = document.getElementById('inputNamaPengawas')?.value.trim(); 
                let nip = document.getElementById('inputNIPPengawas')?.value.trim(); 
                let inst = document.getElementById('inputInstansi')?.value.trim(); 
                if(!nama || !nip || !inst) return Swal.fire({background: '#1e293b', color: '#fff', icon:'warning', title:'Perhatian', text:'Semua data pengawas wajib diisi!'}); 
                finalNama = `${nama} | NIP: ${nip} | Instansi: ${inst}`; 
            } 
            else if (role === "Orang Tua") { 
                let namaOrtu = document.getElementById('inputNamaOrtu')?.value.trim(); 
                let valAnak = document.getElementById('inputNamaAnak')?.value.trim(); 
                
                // Mengambil hanya nama siswa sebelum tanda kurung "(Kelas ...)"
                let namaAnakInput = valAnak.split('(')[0].trim();
                
                // Mencari siswa berdasarkan nama yang bersih
                let student = globalDataSiswa.find(s => s["Nama Siswa"].trim() === namaAnakInput);
                
                if(!namaOrtu || !student) return Swal.fire({
                    background: '#1e293b', color: '#fff', icon:'warning', title:'Perhatian', 
                    text:'Nama Anda wajib diisi dan pilih nama anak dari daftar yang muncul!'
                }); 
                
                finalNama = `${namaOrtu} (Orang Tua) | Anak: ${student["Nama Siswa"]} (${student["Kelas"]})`; 
            }
			
            let idLay = document.getElementById('layananSelect').value;
            let tipe = document.getElementById('tipeSelect').value;
            let targetGuru = document.getElementById('targetGuruSelect').value; // Ambil nilai Guru BK
            let saran = document.getElementById('inputSaran').value.trim();

            if(!idLay || !tipe) return Swal.fire({background: '#1e293b', color: '#fff', icon:'warning', title:'Perhatian', text:'Fokus Penilaian wajib dipilih!'});

            let skor = [], total = 0;
            for(let i = 1; i <= currentPernyataan.length; i++) {
                let r = document.querySelector(`input[name="skor_${i}"]:checked`);
                if(!r) return Swal.fire({background: '#1e293b', color: '#fff', icon:'warning', title:'Perhatian', text:`Soal nomor ${i} belum dijawab!`});
                let val = parseInt(r.value); skor.push(val); total += val;
            }

            let payload = { token: currentToken, role: role, namaEvaluator: finalNama, tipeEvaluasi: tipe, idLayanan: idLay, skor: skor, totalSkor: total, saran: saran, targetGuru: targetGuru };

            let confirm = await Swal.fire({ background: '#1e293b', color: '#f8fafc', title: 'Konfirmasi Pengiriman', text: 'Apakah Anda yakin data evaluasi yang diisi sudah benar dan sesuai?', icon: 'question', showCancelButton: true, confirmButtonColor: '#fbbf24', cancelButtonColor: '#475569', confirmButtonText: 'Ya, Kirim Data', cancelButtonText: 'Periksa Lagi' });
            if(!confirm.isConfirmed) return;

            showLoader("Menyimpan Evaluasi...");
            try {
                let res = await fetch(GAS_URL, { method: 'POST', body: JSON.stringify(payload) });
                let result = await res.json();
                hideLoader();
                
                if(result.status === "success") {
                    let summaryHtml = `<div class="text-left text-sm mt-4 bg-slate-100 p-5 rounded-xl border border-slate-200 shadow-inner"><p class="mb-2"><span class="text-slate-600">Total Skor Diperoleh:</span> <strong class="text-amber-600 text-2xl block mt-1">${total} Poin</strong></p><p class="mb-2"><span class="text-slate-600 block mb-1">Rincian Jawaban per Nomor:</span> <span class="text-emerald-600 font-mono tracking-widest text-lg bg-emerald-900/30 px-3 py-1 rounded">[${skor.join(', ')}]</span></p><p class="mt-4 text-xs text-slate-500 italic text-center">Data Anda telah terenkripsi dan tersimpan dengan aman di server.</p></div>`;
                    Swal.fire({ background: '#1e293b', color: '#fff', title: 'Evaluasi Terkirim! 🎉', html: summaryHtml, icon: 'success', confirmButtonText: 'Selesai & Keluar', confirmButtonColor: '#fbbf24', allowOutsideClick: false }).then(() => window.location.reload());
                } else { Swal.fire({background: '#1e293b', color: '#fff', icon:'error', title:'Gagal', text:result.message}); }
            } catch (error) { hideLoader(); Swal.fire({background: '#1e293b', color: '#fff', icon:'error', title:'Error', text:'Koneksi gagal. Pastikan internet Anda stabil.'}); }
        }
		// ==========================================
        // FITUR CETAK RAPOR 1 LEMBAR (DI DALAM TABEL)
        // ==========================================
        async function cetakRaporIndividu(timestamp) {
            let rowData = allAdminTableData.find(r => String(r.Timestamp) === String(timestamp));
            if(!rowData) return Swal.fire('Error', 'Data tidak ditemukan', 'error');

            // 1. Cek riwayat catatan di database berdasarkan Timestamp sesi ini
            let catatan = dataSemuaCatatan.find(c => String(c.ID_Layanan) === String(timestamp) && c.Tipe_Evaluasi === "Rapor");
            let defAnalisis = catatan ? (catatan.Teks_Analisis || "") : "";
            let defTindak = catatan ? (catatan.Teks_Tindak_Lanjut || "") : "";

            // Pertanyaan diambil lebih dulu agar rata-rata di popup sama dengan di PDF
            let questions = [];
            showLoader("Menyiapkan ringkasan...");
            try {
                let resQ = await fetch(`${GAS_URL}?action=getPernyataan&idLayanan=${rowData.ID_Layanan}&tipe=${rowData.Tipe_Evaluasi}`);
                questions = await resQ.json();
            } catch (e) { hideLoader(); return Swal.fire('Error', 'Gagal memuat pertanyaan', 'error'); }
            hideLoader();
            const skorSesi = parseInt(rowData.Total_Skor);
            const rataSesi = (skorSesi / (questions.length || 10)).toFixed(2);
            const predikatSesi = getKetSkor(rataSesi);

            // 2. Munculkan Popup Input Interaktif dengan SweetAlert
            const { value: formValues, isConfirmed } = await Swal.fire({
                background: '#1e293b',
                color: '#fff',
                title: '<span class="text-amber-600 text-lg">Catatan Rapor Sesi</span>',
                html: `
                    <div class="text-left mb-4">
                        <p class="text-xs font-bold uppercase mb-2" style="color:#fbbf24">📊 Ringkasan Data Otomatis</p>
                        <div class="bg-slate-100 text-slate-800 p-3 rounded-xl flex justify-between text-sm">
                            <div><span class="text-xs block">Total Skor</span><b>${skorSesi}</b></div>
                            <div><span class="text-xs block">Rata-rata</span><b>${rataSesi}</b></div>
                            <div class="text-right"><span class="text-xs block">Predikat</span><b>${predikatSesi}</b></div>
                        </div>
                        <p class="text-xs mt-2" style="color:#cbd5e1">Berdasarkan isian kuesioner pada sesi ini, diperoleh total skor ${skorSesi} dengan rata-rata ${rataSesi} (${predikatSesi}).</p>
                    </div>
                    <div class="text-left mb-4">
                        <label class="text-xs font-bold text-slate-600 uppercase">📝 Analisis Spesifik Guru BK</label>
                        <textarea id="swalAnalisis" rows="3" class="w-full px-3 py-2 mt-2 rounded-lg bg-white border border-slate-200 text-slate-800 text-sm" placeholder="Ketik analisis khusus untuk sesi individu ini...">${defAnalisis}</textarea>
                    </div>
                    <div class="text-left">
                        <label class="text-xs font-bold text-slate-600 uppercase">🚀 Rencana Tindak Lanjut</label>
                        <textarea id="swalTindak" rows="3" class="w-full px-3 py-2 mt-2 rounded-lg bg-white border border-slate-200 text-slate-800 text-sm" placeholder="Ketik rencana tindak lanjut...">${defTindak}</textarea>
                    </div>
                `,
                showCancelButton: true,
                confirmButtonText: 'Simpan & Cetak PDF',
                cancelButtonText: 'Batal',
                confirmButtonColor: '#fbbf24',
                cancelButtonColor: '#ef4444',
                preConfirm: () => {
                    return {
                        analisis: document.getElementById('swalAnalisis').value.trim() || "-",
                        tindak: document.getElementById('swalTindak').value.trim() || "-"
                    }
                }
            });

            if (!isConfirmed) return; // Batal jika tombol cancel ditekan

            showLoader("Menarik Pertanyaan & Menyusun Rapor...");
            try {
                let teksAnalisis = formValues.analisis;
                let teksTindakLanjut = formValues.tindak;

                // --- SIMPAN TEKS KE BACKEND ---
                fetch(GAS_URL, {
                    method: 'POST',
                    body: JSON.stringify({ action: "simpanCatatan", idLayanan: timestamp, tipeEvaluasi: "Rapor", teksAnalisis: teksAnalisis, teksTindakLanjut: teksTindakLanjut })
                }).catch(e => console.error(e));

                // Update array lokal agar tidak perlu refresh
                let idx = dataSemuaCatatan.findIndex(c => String(c.ID_Layanan) === String(timestamp) && c.Tipe_Evaluasi === "Rapor");
                if(idx !== -1) { dataSemuaCatatan[idx].Teks_Analisis = teksAnalisis; dataSemuaCatatan[idx].Teks_Tindak_Lanjut = teksTindakLanjut; } 
                else { dataSemuaCatatan.push({ID_Layanan: timestamp, Tipe_Evaluasi: "Rapor", Teks_Analisis: teksAnalisis, Teks_Tindak_Lanjut: teksTindakLanjut}); }


                // 4. Persiapan jsPDF
                const { jsPDF } = window.jspdf;
                const doc = new jsPDF('p', 'mm', 'a4');
                let y = 15;
                doc.setTextColor(0, 0, 0);

                // --- KOP SURAT ---
                doc.setFont(SUPERAPP_FONT, "bold");
                if (globalSekolah) {
                    doc.setFontSize(12);
                    if(globalSekolah.Pemerintah) { doc.text(globalSekolah.Pemerintah.toUpperCase(), 105, y, {align: 'center'}); y+=5; }
                    if(globalSekolah.Instansi) { doc.text(globalSekolah.Instansi.toUpperCase(), 105, y, {align: 'center'}); y+=5; }
                    if((window.SUPERAPP_IDENTITAS || {}).header3) { doc.text((window.SUPERAPP_IDENTITAS || {}).header3.toUpperCase(), 105, y, {align: 'center'}); y+=5; }
                    doc.setFontSize(14);
                    if(globalSekolah["Nama Sekolah"]) { doc.text(globalSekolah["Nama Sekolah"].toUpperCase(), 105, y, {align: 'center'}); y+=6; }
                    
                    doc.setFontSize(12);
                    doc.text((window.SUPERAPP_IDENTITAS?.judul_bk || 'BIMBINGAN DAN KONSELING').toUpperCase(), 105, y, {align: 'center'}); y+=5;
                    
                    doc.setFontSize(10); doc.setFont(SUPERAPP_FONT, "normal");
                    [globalSekolah.Alamat, (window.SUPERAPP_IDENTITAS || {}).alamat2].join('\n').split(/\r?\n/).filter(function (t) { return t.trim(); }).forEach(function (t) { doc.text(t, 105, y, {align: 'center'}); y+=4; });
                    if(logoKiriBase64) { try { doc.addImage(logoKiriBase64, 'PNG', 15, 10, 24, 24); } catch(e){} }
                    if(logoBase64) { try { doc.addImage(logoBase64, 'PNG', 170, 10, 24, 24); } catch(e){} }
                }
                y+=3; doc.setDrawColor(0, 0, 0); doc.setLineWidth(0.8); doc.line(15, y, 195, y);
                y+=1.5; doc.setLineWidth(0.3); doc.line(15, y, 195, y); y+=8;

                doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
                doc.text("LAPORAN ANGKET EVALUASI LAYANAN BK (RESPONDEN)", 105, y, {align: 'center'}); y+=6;

                // --- A. IDENTITAS & DETAIL SESI ---
                let tglIsi = new Date(rowData.Timestamp).toLocaleDateString('id-ID', {day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit'});
                let namaLay = dataLayananLengkap.find(l => String(l.ID_Layanan) === String(rowData.ID_Layanan))?.Nama_Layanan || rowData.ID_Layanan;
                let targetGuru = rowData.Target_Guru_BK || "-";
                
                let role = rowData.Role;
                let idArr = rowData.Nama_Evaluator.split('|').map(s => s.trim());
                let bodyIdentitas = [];
                
                bodyIdentitas.push([{ content: "A. Identitas Responden & Detail Sesi", colSpan: 4, styles: { halign: 'left', fontStyle: 'bold', fillColor: [230, 230, 230] } }]);

                // Logika Pemisah Baris dan Kolom Berdasarkan Peran
                if(role === 'Siswa') {
                    bodyIdentitas.push(["Nama Siswa", idArr[0] || "-", "Waktu Pengisian", tglIsi]);
                    bodyIdentitas.push(["Kelas / Kelamin", `${idArr[2]?.replace('Kelas ', '') || "-"} / ${idArr[1] || "-"}`, "Layanan BK", `${namaLay} (${rowData.Tipe_Evaluasi})`]);
                    bodyIdentitas.push(["Peran Responden", "Siswa", "Nama Guru BK", targetGuru]);
                } else if(role === 'Guru') {
                    bodyIdentitas.push(["Nama Guru", idArr[0] || "-", "Waktu Pengisian", tglIsi]);
                    bodyIdentitas.push(["NIP", idArr[1]?.replace('NIP: ', '') || "-", "Layanan BK", `${namaLay} (${rowData.Tipe_Evaluasi})`]);
                    bodyIdentitas.push(["Mata Pelajaran", idArr[2]?.replace('Mapel: ', '') || "-", "Nama Guru BK", targetGuru]);
                } else if(role === 'Orang Tua') {
                    bodyIdentitas.push(["Nama Orang Tua", idArr[0]?.replace('(Orang Tua)', '').trim() || "-", "Waktu Pengisian", tglIsi]);
                    bodyIdentitas.push(["Wali Dari Anak", idArr[1]?.replace('Anak: ', '') || "-", "Layanan BK", `${namaLay} (${rowData.Tipe_Evaluasi})`]);
                    bodyIdentitas.push(["Peran Responden", "Orang Tua / Wali", "Nama Guru BK", targetGuru]);
                } else if(role === 'Kepala Sekolah') {
                    bodyIdentitas.push(["Nama Kepsek", idArr[0] || "-", "Waktu Pengisian", tglIsi]);
                    bodyIdentitas.push(["NIP", idArr[1]?.replace('NIP: ', '') || "-", "Layanan BK", `${namaLay} (${rowData.Tipe_Evaluasi})`]);
                    bodyIdentitas.push(["Peran Responden", "Kepala Sekolah", "Nama Guru BK", targetGuru]);
                } else if(role === 'Pengawas') {
                    bodyIdentitas.push(["Nama Pengawas", idArr[0] || "-", "Waktu Pengisian", tglIsi]);
                    bodyIdentitas.push(["NIP", idArr[1]?.replace('NIP: ', '') || "-", "Layanan BK", `${namaLay} (${rowData.Tipe_Evaluasi})`]);
                    bodyIdentitas.push(["Asal Instansi", idArr[2]?.replace('Instansi: ', '') || "-", "Nama Guru BK", targetGuru]);
                } else {
                    bodyIdentitas.push(["Nama Responden", idArr[0] || "-", "Waktu Pengisian", tglIsi]);
                    bodyIdentitas.push(["Keterangan", idArr.slice(1).join(' | ') || "-", "Layanan BK", `${namaLay} (${rowData.Tipe_Evaluasi})`]);
                    bodyIdentitas.push(["Peran", role, "Nama Guru BK", targetGuru]);
                }

                doc.autoTable({
                    startY: y,
                    body: bodyIdentitas,
                    theme: 'grid',
                    styles: { font: SUPERAPP_FONT, fontSize: 10, textColor: [0,0,0], lineColor: [0,0,0], lineWidth: 0.2 },
                    // Set CellWidth agar 4 kolom terbagi proporsional dan tidak berantakan
                    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 35 }, 2: { fontStyle: 'bold', cellWidth: 35 } },
                    margin: { left: 15, right: 15 }
                });
                y = doc.lastAutoTable.finalY + 5;

                // --- B. ANALISIS GURU BK ---
                let totalSkorAll = parseInt(rowData.Total_Skor);
                let avgSkor = (totalSkorAll / (questions.length || 10)).toFixed(2);
                let kategori = getKetSkor(avgSkor);

                let paragrafB = `Berdasarkan isian kuesioner pada sesi ini, diperoleh total skor ${totalSkorAll} dengan rata-rata ${avgSkor} (${kategori}).\n\nCatatan Analisis:\n${teksAnalisis}`;

                doc.autoTable({
                    startY: y,
                    head: [["B. Hasil Analisis Guru BK"]],
                    body: [[ { content: paragrafB, styles: { halign: 'left' } } ]],
                    theme: 'grid',
                    styles: { font: SUPERAPP_FONT, fontSize: 10, textColor: [0,0,0], lineColor: [0,0,0], lineWidth: 0.2 },
                    headStyles: { fillColor: [230, 230, 230], fontStyle: 'bold' },
                    margin: { left: 15, right: 15 }
                });
                y = doc.lastAutoTable.finalY + 5;

                // --- C. RENCANA TINDAK LANJUT ---
                doc.autoTable({
                    startY: y,
                    head: [["C. Rencana Tindak Lanjut"]],
                    body: [[ { content: teksTindakLanjut, styles: { halign: 'left' } } ]],
                    theme: 'grid',
                    styles: { font: SUPERAPP_FONT, fontSize: 10, textColor: [0,0,0], lineColor: [0,0,0], lineWidth: 0.2 },
                    headStyles: { fillColor: [230, 230, 230], fontStyle: 'bold' },
                    margin: { left: 15, right: 15 }
                });
                y = doc.lastAutoTable.finalY + 5;

                // --- D. TABEL RINCIAN PERTANYAAN ---
                let tableQA = [];
                if(questions.length === 0) { tableQA = [["-", "Teks pertanyaan tidak ditemukan di database", "-"]]; } 
                else { questions.forEach((q, i) => { tableQA.push([i+1, q.Pernyataan, (rowData["S" + (i+1)] || "-")]); }); }
                tableQA.push([{ content: "Total Skor Yang Diperoleh", colSpan: 2, styles: { halign: 'right', fontStyle: 'bold' } }, { content: totalSkorAll, styles: { fontStyle: 'bold' } }]);

                // Trik Pagination: Pisahkan baris Judul D menjadi tabel mandiri agar tidak terulang (dobel) saat pindah halaman.
                let headerD = [{ content: "D. Tabel Rincian Isian Kuesioner", colSpan: 3, styles: { halign: 'left', fillColor: [230, 230, 230], fontStyle: 'bold' } }];

                // Tabel Atap (Hanya Judul)
                doc.autoTable({
                    startY: y,
                    head: [headerD],
                    theme: 'grid',
                    styles: { font: SUPERAPP_FONT, fontSize: 10, textColor: [0,0,0], lineColor: [0,0,0], lineWidth: 0.2 },
                    margin: { left: 15, right: 15 }
                });

                // Tabel Utama (Header Kolom + Body)
                doc.autoTable({
                    startY: doc.lastAutoTable.finalY, // Menempel tepat di bawah tabel judul
                    head: [["No", "Butir Pertanyaan Kuesioner", "Skor"]],
                    body: tableQA,
                    theme: 'grid',
                    styles: { font: SUPERAPP_FONT, fontSize: 10, textColor: [0,0,0], lineColor: [0,0,0], lineWidth: 0.2 },
                    headStyles: { fillColor: [230, 230, 230], fontStyle: 'bold', halign: 'center' },
                    columnStyles: { 0: { halign: 'center', cellWidth: 10 }, 1: { halign: 'left' }, 2: { halign: 'center', cellWidth: 20 } },
                    margin: { left: 15, right: 15 }
                });
                y = doc.lastAutoTable.finalY + 12;

                // --- CATATAN RUMUS & TANDA TANGAN ---
                y = doc.lastAutoTable.finalY + 8;
                
                // Urutan catatan dengan tambahan Pendekatan Penilaian Skala Likert
                let teksRapor = `Catatan Penilaian:\n- Pendekatan Penilaian: Instrumen menggunakan Skala Likert (1 - 5).\n- Nilai Rata-rata: ${avgSkor} (${kategori}).\n- Kriteria Skoring: 4.20-5.00 (Sangat Baik) | 3.40-4.19 (Baik) | <3.40 (Perlu Peningkatan).`;
                
                // Pembungkus teks otomatis (word wrap) agar rapi
                doc.setFont(SUPERAPP_FONT, "italic"); doc.setFontSize(9); doc.setTextColor(80, 80, 80);
                let splitTeksRapor = doc.splitTextToSize(teksRapor, 180);
                
                // Logika Spasi Halaman Dinamis agar tidak bertabrakan dengan tanda tangan
                let textHeight = splitTeksRapor.length * 4; 
                if (y > (297 - textHeight - 35)) { doc.addPage(); y = 20; } 
                
                doc.text(splitTeksRapor, 15, y);
                y += textHeight + 10; // Memberi jarak ruang kosong sebelum nama kota dan tanda tangan
                doc.setTextColor(0, 0, 0);

                let kota = (globalSekolah && globalSekolah["Asal Kota"]) ? globalSekolah["Asal Kota"] : "Kota Anda";
                let tgl = new Date().toLocaleDateString('id-ID', {day:'numeric', month:'long', year:'numeric'});

                doc.setFontSize(10); doc.setFont(SUPERAPP_FONT, "normal");
                doc.text("Mengetahui,", 30, y); doc.text(SUPERAPP_JABATAN() + ",", 30, y + 5);
                
                let kepsekName = (globalSekolah && globalSekolah["Nama Kepsek"]) ? globalSekolah["Nama Kepsek"] : "Nama Kepala Sekolah";
                let kepsekNIP = (globalSekolah && globalSekolah["NIP"]) ? globalSekolah["NIP"] : "-";
                doc.setFont(SUPERAPP_FONT, "bold"); doc.text(kepsekName, 30, y + 22);
                doc.setFont(SUPERAPP_FONT, "normal"); doc.text(SUPERAPP_KEPSEK(kepsekNIP), 30, y + 27);

                doc.text(kota + ", " + tgl, 120, y); doc.text("Guru Bimbingan dan Konseling,", 120, y + 5);
                doc.setFont(SUPERAPP_FONT, "bold"); doc.text(currentAdminName, 120, y + 22);
                doc.setFont(SUPERAPP_FONT, "normal"); doc.text(SUPERAPP_SAYA(currentAdminNIP), 120, y + 27);

                const pdfBlob = doc.output('blob');
                const blobUrl = URL.createObjectURL(pdfBlob);
                window.open(blobUrl, '_blank');
                
                hideLoader();
            } catch(e) {
                hideLoader(); console.error(e);
                Swal.fire({background: '#1e293b', color: '#fff', icon:'error', title:'Gagal', text:'Terjadi kesalahan saat menyusun rapor.'});
            }
        }

        // =========================================================================
        // MODUL BARU (FRONTEND): MINGGU EFEKTIF, JAM EFEKTIF & DISTRIBUSI LAYANAN
        // =========================================================================

        let dataKalenderAkademikTampil = [];  // Baris Kalender_Akademik untuk tahun pelajaran yang aktif (masing-masing punya ID_Kegiatan unik dari server)
        let dataKelasJP = [];
        let dataHasilMingguEfektif = null;
        let dataHasilJamEfektif = null;
        let dataAlokasiLayanan = null;

        // Deskripsi teoretis tiap jenis layanan BK, dikunci berdasarkan Nama_Layanan (dinormalisasi
        // huruf kecil & tanpa spasi berlebih) agar tetap cocok walau ID_Layanan berbeda-beda —
        // termasuk saat nama layanan yang sama dipakai ulang di komponen lain (mis. L01 "Konseling
        // Individu" di Layanan Responsif dan L16 "Konseling Individu" di Peminatan & Perencanaan
        // Individual tetap kebaca sebagai layanan yang sama). Mengacu pada kerangka Panduan
        // Operasional Penyelenggaraan Bimbingan dan Konseling (POP BK) & 4 komponen layanan BK
        // di sekolah. Dipakai sebagai lampiran keterangan pada PDF Laporan Distribusi Alokasi Waktu.
        function normalisasiNamaLayanan(nama) {
            return String(nama || "").trim().toLowerCase().replace(/\s+/g, " ");
        }

        const deskripsiLayananBK = {
            "konseling individu": "Layanan bantuan tatap muka secara pribadi antara guru BK/konselor dengan satu peserta didik untuk membantu mengentaskan masalah pribadi yang dialaminya secara mendalam dan bersifat rahasia.",
            "konseling kelompok": "Layanan bantuan dalam suasana kelompok kecil (5-10 peserta didik) yang membahas masalah pribadi masing-masing anggota melalui dinamika interaksi kelompok yang intensif.",
            "bimbingan kelompok": "Layanan pemberian informasi atau pembahasan topik bersama dalam kelompok untuk membantu peserta didik memperoleh bahan, pemahaman, dan pertimbangan dalam mengambil keputusan.",
            "bimbingan klasikal": "Layanan bimbingan terjadwal di dalam kelas untuk seluruh peserta didik guna mengembangkan perilaku efektif melalui penyampaian materi sesuai tugas perkembangan peserta didik.",
            "konsultasi": "Layanan kerja sama antara guru BK/konselor dengan pihak lain (guru mapel, wali kelas, atau orang tua) untuk membangun kesepahaman dan kesepakatan dalam menangani kondisi/masalah peserta didik.",
            "konferensi kasus": "Kegiatan membahas permasalahan peserta didik yang dihadiri pihak-pihak terkait secara terbatas untuk mencari alternatif penyelesaian dengan tetap menjaga asas kerahasiaan.",
            "alih tangan kasus": "Pengalihan penanganan masalah peserta didik kepada pihak lain yang lebih berwenang dan berkompeten (referral) karena masalah berada di luar kewenangan guru BK/konselor.",
            "mediasi": "Layanan menjembatani atau menengahi dua pihak atau lebih yang mengalami perselisihan agar tercapai kondisi saling memahami dan hubungan yang lebih kondusif.",
            "advokasi": "Layanan membela hak peserta didik yang mengalami perlakuan tidak tepat atau diabaikan hak-haknya, agar tumbuh kembang dan hak belajarnya kembali terpenuhi.",
            "kunjungan rumah": "Kegiatan guru BK/konselor mengunjungi rumah peserta didik untuk memperoleh data tambahan serta membangun kerja sama dengan orang tua/wali dalam penyelesaian masalah.",
            "kolaborasi": "Kerja sama guru BK/konselor dengan pihak internal maupun eksternal sekolah (guru, kepala sekolah, orang tua, ahli lain) untuk mendukung efektivitas penyelenggaraan layanan BK.",
            "kelas besar/lintas kelas": "Layanan bimbingan yang diberikan lintas kelas/rombel secara bersamaan untuk topik yang sama, sebagai variasi dari layanan klasikal biasa.",
            "program bimbingan dan konseling": "Kegiatan manajerial berupa penyusunan, pelaksanaan, dan evaluasi program tahunan/semesteran layanan BK sebagai bagian dari dukungan sistem.",
            "kegiatan bk secara umum": "Kegiatan administratif dan operasional yang mendukung kelancaran penyelenggaraan program BK secara keseluruhan di sekolah.",
            "administrasi bk dan pribadi guru bk": "Kegiatan administrasi BK serta pengembangan kompetensi dan profesionalitas pribadi guru BK/konselor, seperti pelatihan, MGBK, dan kegiatan pengembangan diri lainnya."
        };

        function switchModulTab(tabId) {
            document.querySelectorAll('.modul-tab-content').forEach(el => el.classList.add('hidden'));
            document.getElementById(tabId).classList.remove('hidden');
            document.querySelectorAll('.modul-tab-btn').forEach(btn => btn.classList.remove('active'));
            let btnAktif = document.querySelector(`.modul-tab-btn[data-modultab="${tabId}"]`);
            if(btnAktif) btnAktif.classList.add('active');
        }

        async function muatSemuaDataModulEfektif() {
            const tahunAjaran = document.getElementById('inputTahunAjaran').value.trim();
            if(!tahunAjaran || !/^\d{4}\/\d{4}$/.test(tahunAjaran)) {
                return Swal.fire({background:'#ffffff', color:'#0f172a', icon:'warning', title:'Format Salah', text:'Isi Tahun Pelajaran dengan format contoh: 2026/2027'});
            }
            showLoader("Memuat data modul efektif...");
            try {
                if(isSuperAdmin) await populateGuruBKDropdown();
                await loadKalenderAkademikUI(tahunAjaran);
                await loadKelasJPUI();
                await loadMingguEfektifUI(tahunAjaran);
                await loadJamEfektifUI(tahunAjaran);
                await loadAlokasiLayananUI();
                switchModulTab('tab-kalender');
            } catch(e) {
                console.error(e);
                Swal.fire({background:'#ffffff', color:'#0f172a', icon:'error', title:'Gagal', text:'Gagal memuat data modul efektif.'});
            }
            hideLoader();
        }

        // Menampilkan dropdown "Lihat Data Guru BK" khusus Superadmin, dan menyembunyikannya untuk Guru BK biasa.
        async function populateGuruBKDropdown() {
            const wrapper = document.getElementById('wrapperPilihGuruBK');
            const select = document.getElementById('selectGuruBKView');
            wrapper.classList.remove('hidden');
            try {
                let res = await fetch(`${GAS_URL}?action=getUsers&role=Admin`);
                let dataGuru = await res.json();
                daftarAdminBKAktif = dataGuru.filter(g => String(g.Username).toLowerCase().trim() !== 'superadmin');
                daftarGuruBKAktif = daftarAdminBKAktif.map(g => g["Nama Guru BK"]);

                select.innerHTML = daftarGuruBKAktif.map(nama => `<option value="${nama}">${nama}</option>`).join("");
                if(!viewingGuruBK && daftarGuruBKAktif.length > 0) viewingGuruBK = daftarGuruBKAktif[0];
                select.value = viewingGuruBK;
            } catch(e) { console.error(e); }
        }

        // Dipanggil saat Superadmin ganti pilihan Guru BK yang datanya ingin dilihat
        async function ubahGuruBKView() {
            viewingGuruBK = document.getElementById('selectGuruBKView').value;
            const tahunAjaran = document.getElementById('inputTahunAjaran').value.trim();
            if(!tahunAjaran) return;
            showLoader("Memuat data Guru BK terpilih...");
            try {
                await loadJamEfektifUI(tahunAjaran);
                await loadAlokasiLayananUI();
            } catch(e) { console.error(e); }
            hideLoader();
        }

        // ---------- TAB 1: KALENDER AKADEMIK ----------

        async function loadKalenderAkademikUI(tahunAjaran) {
            let res = await fetch(`${GAS_URL}?action=getKalenderAkademik&tahunAjaran=${encodeURIComponent(tahunAjaran)}`);
            dataKalenderAkademikTampil = await res.json(); // setiap baris sudah membawa ID_Kegiatan unik dari server
            document.getElementById('labelTahunKalender').innerText = tahunAjaran;
            renderTabelKalender();
        }

        function renderTabelKalender() {
            let tbody = document.getElementById('tbodyKalender');
            tbody.innerHTML = "";
            if(dataKalenderAkademikTampil.length === 0) {
                tbody.innerHTML = `<tr><td colspan="5" class="p-6 text-center text-slate-500 italic">Belum ada data kegiatan/libur untuk tahun pelajaran ini.</td></tr>`;
                return;
            }
            dataKalenderAkademikTampil.slice().sort((a,b) => new Date(a.Tanggal_Mulai) - new Date(b.Tanggal_Mulai)).forEach(row => {
                let tglMulai = row.Tanggal_Mulai ? new Date(row.Tanggal_Mulai).toLocaleDateString('id-ID', {day:'numeric', month:'short', year:'numeric'}) : "-";
                let tglSelesai = row.Tanggal_Selesai ? new Date(row.Tanggal_Selesai).toLocaleDateString('id-ID', {day:'numeric', month:'short', year:'numeric'}) : "-";
                tbody.innerHTML += `
                    <tr class="border-b border-slate-200/70 hover:bg-slate-100 transition-colors">
                        <td class="p-3"><span class="px-2 py-1 rounded text-xs font-bold ${row.Semester === 'Ganjil' ? 'bg-blue-900/50 text-blue-300 border border-blue-700' : 'bg-emerald-900/50 text-emerald-300 border border-emerald-700'}">${row.Semester}</span></td>
                        <td class="p-3 text-xs">${tglMulai}</td>
                        <td class="p-3 text-xs">${tglSelesai}</td>
                        <td class="p-3 font-semibold">${row.Jenis_Kegiatan}</td>
                        <td class="p-3 text-center whitespace-nowrap">
                            <button onclick="editKalender('${row.ID_Kegiatan}')" class="outline-btn px-3 py-1.5 rounded-lg text-xs font-bold mr-2">✏️ Ubah</button>
                            <button onclick="hapusKalender('${row.ID_Kegiatan}')" class="outline-btn hover:border-red-500 hover:text-red-600 px-3 py-1.5 rounded-lg text-xs font-bold">🗑️ Hapus</button>
                        </td>
                    </tr>`;
            });
        }

        function toDateInputValue(val) {
            let d = new Date(val);
            if(isNaN(d)) return "";
            let pad = n => n < 10 ? "0" + n : "" + n;
            return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        }

        function editKalender(idKegiatan) {
            let row = dataKalenderAkademikTampil.find(r => String(r.ID_Kegiatan) === String(idKegiatan));
            if(!row) return;
            document.getElementById('kalenderIdKegiatan').value = idKegiatan;
            document.getElementById('kalenderTglMulai').value = toDateInputValue(row.Tanggal_Mulai);
            document.getElementById('kalenderTglSelesai').value = toDateInputValue(row.Tanggal_Selesai);
            document.getElementById('kalenderJenisKegiatan').value = row.Jenis_Kegiatan;
            document.getElementById('formKalenderTitle').innerText = "Ubah Kegiatan / Libur";
            document.getElementById('btnBatalEditKalender').classList.remove('hidden');
            window.scrollTo({ top: document.getElementById('tab-kalender').offsetTop - 100, behavior: 'smooth' });
        }

        function batalEditKalender() {
            document.getElementById('kalenderIdKegiatan').value = "";
            document.getElementById('kalenderTglMulai').value = "";
            document.getElementById('kalenderTglSelesai').value = "";
            document.getElementById('kalenderJenisKegiatan').value = "";
            document.getElementById('formKalenderTitle').innerText = "Tambah Kegiatan / Libur";
            document.getElementById('btnBatalEditKalender').classList.add('hidden');
        }

        async function simpanKalenderAkademikUI() {
            const tahunAjaran = document.getElementById('inputTahunAjaran').value.trim();
            const idKegiatan = document.getElementById('kalenderIdKegiatan').value;
            const tglMulai = document.getElementById('kalenderTglMulai').value;
            const tglSelesai = document.getElementById('kalenderTglSelesai').value;
            const jenisKegiatan = document.getElementById('kalenderJenisKegiatan').value.trim();

            if(!tahunAjaran || !tglMulai || !tglSelesai || !jenisKegiatan) {
                return Swal.fire({background:'#ffffff', color:'#0f172a', icon:'warning', title:'Lengkapi Data', text:'Tahun pelajaran, tanggal mulai, tanggal selesai, dan jenis kegiatan wajib diisi.'});
            }
            if(new Date(tglSelesai) < new Date(tglMulai)) {
                return Swal.fire({background:'#ffffff', color:'#0f172a', icon:'warning', title:'Tanggal Tidak Valid', text:'Tanggal selesai tidak boleh sebelum tanggal mulai.'});
            }

            showLoader("Menyimpan kalender akademik...");
            try {
                let payload = { action: "simpanKalenderAkademik", aksi: idKegiatan ? "ubah" : "tambah", tahunAjaran, tanggalMulai: tglMulai, tanggalSelesai: tglSelesai, jenisKegiatan };
                if(idKegiatan) payload.idKegiatan = idKegiatan;
                await fetch(GAS_URL, { method: 'POST', body: JSON.stringify(payload) });
                batalEditKalender();
                await loadKalenderAkademikUI(tahunAjaran);
                await loadMingguEfektifUI(tahunAjaran);
                await loadJamEfektifUI(tahunAjaran);
                Swal.fire({background:'#ffffff', color:'#0f172a', icon:'success', title:'Tersimpan', timer:1200, showConfirmButton:false});
            } catch(e) {
                console.error(e);
                Swal.fire({background:'#ffffff', color:'#0f172a', icon:'error', title:'Gagal', text:'Terjadi kesalahan saat menyimpan kalender akademik.'});
            }
            hideLoader();
        }

        async function hapusKalender(idKegiatan) {
            const konfirmasi = await Swal.fire({background:'#ffffff', color:'#0f172a', icon:'warning', title:'Hapus Data?', text:'Data kegiatan/libur ini akan dihapus permanen.', showCancelButton:true, confirmButtonText:'Ya, Hapus', cancelButtonText:'Batal', confirmButtonColor:'#dc2626'});
            if(!konfirmasi.isConfirmed) return;

            const tahunAjaran = document.getElementById('inputTahunAjaran').value.trim();
            showLoader("Menghapus data...");
            try {
                await fetch(GAS_URL, { method: 'POST', body: JSON.stringify({ action: "simpanKalenderAkademik", aksi: "hapus", idKegiatan }) });
                await loadKalenderAkademikUI(tahunAjaran);
                await loadMingguEfektifUI(tahunAjaran);
                await loadJamEfektifUI(tahunAjaran);
                Swal.fire({background:'#ffffff', color:'#0f172a', icon:'success', title:'Terhapus', timer:1200, showConfirmButton:false});
            } catch(e) {
                console.error(e);
                Swal.fire({background:'#ffffff', color:'#0f172a', icon:'error', title:'Gagal', text:'Terjadi kesalahan saat menghapus data.'});
            }
            hideLoader();
        }

        // ---------- TAB 2: KELAS & JP BK ----------

        async function loadKelasJPUI() {
            let res = await fetch(`${GAS_URL}?action=getKelasJP`);
            dataKelasJP = await res.json();
            if(isSuperAdmin && daftarGuruBKAktif.length === 0) await populateGuruBKDropdown();
            renderTabelKelasJP();
        }

        function renderTabelKelasJP() {
            let tbody = document.getElementById('tbodyKelasJP');
            let ket = document.getElementById('ketAsuhanGuruBK');
            tbody.innerHTML = "";

            ket.innerText = isSuperAdmin
                ? "Sebagai Superadmin, Anda bisa menetapkan/mengubah Guru BK pengampu tiap kelas secara bebas."
                : "Anda hanya bisa mengedit JP untuk kelas yang sudah menjadi asuhan Anda sendiri. Klaim kelas yang belum diasuh siapa pun untuk mulai mengisi JP-nya.";

            if(dataKelasJP.length === 0) {
                tbody.innerHTML = `<tr><td colspan="4" class="p-6 text-center text-slate-500 italic">Belum ada data kelas. Pastikan sheet Siswa sudah terisi.</td></tr>`;
                return;
            }

            dataKelasJP.forEach(row => {
                const pengampu = row.Guru_BK_Pengampu || "";
                const milikSaya = !isSuperAdmin && pengampu === currentAdminName;
                const belumDiasuh = pengampu === "";
                const bolehEdit = isSuperAdmin || milikSaya;

                let selPengampu, kolomAksi;

                if(isSuperAdmin) {
                    const opsi = [`<option value="">-- Belum Ditentukan --</option>`]
                        .concat(daftarGuruBKAktif.map(nama => `<option value="${nama}" ${nama === pengampu ? 'selected' : ''}>${nama}</option>`))
                        .join("");
                    selPengampu = `<select onchange="superadminUbahPengampu('${row.Kelas}', this.value)" class="dark-input px-3 py-2 rounded-lg text-xs font-semibold w-full">${opsi}</select>`;
                    kolomAksi = `<span class="text-slate-500 text-xs italic">-</span>`;
                } else if(milikSaya) {
                    selPengampu = `<span class="px-2 py-1 rounded text-xs font-bold bg-emerald-900/50 text-emerald-300 border border-emerald-700">Kelas Anda</span>`;
                    kolomAksi = `<button onclick="lepasKelasAsuhan('${row.Kelas}')" class="outline-btn hover:border-red-500 hover:text-red-600 px-3 py-1.5 rounded-lg text-xs font-bold">🔓 Lepas Kelas</button>`;
                } else if(belumDiasuh) {
                    selPengampu = `<span class="px-2 py-1 rounded text-xs font-bold bg-slate-200 text-slate-600 border border-slate-300">Belum Diasuh</span>`;
                    kolomAksi = `<button onclick="klaimKelasAsuhan('${row.Kelas}')" class="luxury-btn px-3 py-1.5 rounded-lg text-xs font-bold">✅ Jadikan Kelas Saya</button>`;
                } else {
                    selPengampu = `<span class="px-2 py-1 rounded text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200">Diasuh: ${pengampu}</span>`;
                    kolomAksi = `<span class="text-slate-600 text-xs italic">Terkunci</span>`;
                }

                tbody.innerHTML += `
                    <tr class="border-b border-slate-200/70 hover:bg-slate-100 transition-colors ${bolehEdit ? '' : 'opacity-60'}">
                        <td class="p-3 font-semibold">${row.Kelas}</td>
                        <td class="p-3"><input type="number" min="0" step="0.5" value="${row.JP_BK_Minggu}" data-kelas="${row.Kelas}" ${bolehEdit ? '' : 'disabled'} class="kelasJPInput dark-input px-3 py-2 rounded-lg w-28 font-bold text-center ${bolehEdit ? '' : 'cursor-not-allowed'}"></td>
                        <td class="p-3">${selPengampu}</td>
                        <td class="p-3 text-center">${kolomAksi}</td>
                    </tr>`;
            });
        }

        async function simpanKelasJPUI() {
            const inputs = document.querySelectorAll('.kelasJPInput:not(:disabled)');
            const items = Array.from(inputs).map(inp => ({ kelas: inp.dataset.kelas, jpMinggu: Number(inp.value) || 0 }));
            if(items.length === 0) {
                return Swal.fire({background:'#ffffff', color:'#0f172a', icon:'info', title:'Belum Ada Kelas Asuhan', text:'Klaim minimal satu kelas terlebih dahulu sebelum mengisi JP.'});
            }

            showLoader("Menyimpan JP BK per kelas...");
            try {
                await fetch(GAS_URL, { method: 'POST', body: JSON.stringify({ action: "simpanKelasJP", items, requesterName: currentAdminName, isSuperAdmin }) });
                const tahunAjaran = document.getElementById('inputTahunAjaran').value.trim();
                if(tahunAjaran) await loadJamEfektifUI(tahunAjaran);
                Swal.fire({background:'#ffffff', color:'#0f172a', icon:'success', title:'Tersimpan', text:'JP BK per kelas berhasil disimpan.', timer:1500, showConfirmButton:false});
            } catch(e) {
                console.error(e);
                Swal.fire({background:'#ffffff', color:'#0f172a', icon:'error', title:'Gagal', text:'Terjadi kesalahan saat menyimpan JP BK.'});
            }
            hideLoader();
        }

        // Guru BK biasa mengklaim kelas yang belum diasuh siapa pun
        async function klaimKelasAsuhan(kelas) {
            showLoader("Mengklaim kelas...");
            try {
                let res = await fetch(GAS_URL, { method: 'POST', body: JSON.stringify({ action: "klaimKelasAsuhan", kelas, namaGuru: currentAdminName, requesterName: currentAdminName, isSuperAdmin }) });
                let hasil = await res.json();
                await loadKelasJPUI();
                const tahunAjaran = document.getElementById('inputTahunAjaran').value.trim();
                if(tahunAjaran) { await loadJamEfektifUI(tahunAjaran); await loadAlokasiLayananUI(); }
                Swal.fire({background:'#ffffff', color:'#0f172a', icon: hasil.status === 'success' ? 'success' : 'error', title: hasil.status === 'success' ? 'Berhasil' : 'Gagal', text: hasil.message, timer: hasil.status === 'success' ? 1500 : undefined, showConfirmButton: hasil.status !== 'success'});
            } catch(e) {
                console.error(e);
                Swal.fire({background:'#ffffff', color:'#0f172a', icon:'error', title:'Gagal', text:'Terjadi kesalahan saat mengklaim kelas.'});
            }
            hideLoader();
        }

        // Guru BK biasa melepas kelas asuhannya sendiri
        async function lepasKelasAsuhan(kelas) {
            let konfirmasi = await Swal.fire({background:'#ffffff', color:'#0f172a', icon:'warning', title:'Lepas Kelas Ini?', text:`Kelas ${kelas} akan menjadi belum diasuh dan bisa diklaim guru BK lain.`, showCancelButton:true, confirmButtonText:'Ya, Lepas', cancelButtonText:'Batal'});
            if(!konfirmasi.isConfirmed) return;

            showLoader("Melepas kelas...");
            try {
                let res = await fetch(GAS_URL, { method: 'POST', body: JSON.stringify({ action: "klaimKelasAsuhan", kelas, namaGuru: "", requesterName: currentAdminName, isSuperAdmin }) });
                let hasil = await res.json();
                await loadKelasJPUI();
                const tahunAjaran = document.getElementById('inputTahunAjaran').value.trim();
                if(tahunAjaran) { await loadJamEfektifUI(tahunAjaran); await loadAlokasiLayananUI(); }
                Swal.fire({background:'#ffffff', color:'#0f172a', icon: hasil.status === 'success' ? 'success' : 'error', title: hasil.status === 'success' ? 'Berhasil' : 'Gagal', text: hasil.message, timer: hasil.status === 'success' ? 1500 : undefined, showConfirmButton: hasil.status !== 'success'});
            } catch(e) {
                console.error(e);
                Swal.fire({background:'#ffffff', color:'#0f172a', icon:'error', title:'Gagal', text:'Terjadi kesalahan saat melepas kelas.'});
            }
            hideLoader();
        }

        // Superadmin menetapkan/mengubah/menghapus pengampu kelas manapun secara bebas
        async function superadminUbahPengampu(kelas, namaGuruBaru) {
            showLoader("Memperbarui pengampu kelas...");
            try {
                await fetch(GAS_URL, { method: 'POST', body: JSON.stringify({ action: "klaimKelasAsuhan", kelas, namaGuru: namaGuruBaru, requesterName: currentAdminName, isSuperAdmin }) });
                await loadKelasJPUI();
                const tahunAjaran = document.getElementById('inputTahunAjaran').value.trim();
                if(tahunAjaran) { await loadJamEfektifUI(tahunAjaran); await loadAlokasiLayananUI(); }
                Swal.fire({background:'#ffffff', color:'#0f172a', icon:'success', title:'Tersimpan', timer:1200, showConfirmButton:false});
            } catch(e) {
                console.error(e);
                Swal.fire({background:'#ffffff', color:'#0f172a', icon:'error', title:'Gagal', text:'Terjadi kesalahan saat mengubah pengampu kelas.'});
            }
            hideLoader();
        }

        // ---------- TAB 3: LAPORAN MINGGU EFEKTIF ----------

        async function loadMingguEfektifUI(tahunAjaran) {
            let res = await fetch(`${GAS_URL}?action=hitungMingguEfektif&tahunAjaran=${encodeURIComponent(tahunAjaran)}`);
            dataHasilMingguEfektif = await res.json();
            document.getElementById('labelTahunMinggu').innerText = tahunAjaran;

            const mode = dataHasilMingguEfektif.mode || "Otomatis";
            document.getElementById('selectModeMingguEfektif').value = mode;
            document.getElementById('btnSimpanMingguManual').classList.toggle('hidden', mode !== "Manual");
            document.getElementById('ketModeMingguEfektif').classList.toggle('hidden', mode !== "Manual");

            renderTabelMingguEfektif(mode);
        }

        function renderTabelMingguEfektif(mode) {
            let tbody = document.getElementById('tbodyMingguEfektif');
            tbody.innerHTML = "";
            dataHasilMingguEfektif.rincian.forEach((r, idx) => {
                const badgeSemester = `<span class="px-2 py-1 rounded text-xs font-bold ${r.semester === 'Ganjil' ? 'bg-blue-900/50 text-blue-300 border border-blue-700' : 'bg-emerald-900/50 text-emerald-300 border border-emerald-700'}">${r.semester}</span>`;

                if (mode === "Manual") {
                    tbody.innerHTML += `
                        <tr class="border-b border-slate-200/70 hover:bg-slate-100 transition-colors" data-baris-manual="${idx}">
                            <td class="p-3">${r.bulan} ${r.tahun}</td>
                            <td class="p-3">${badgeSemester}</td>
                            <td class="p-3 text-center"><input type="number" min="0" value="${r.mingguTotal}" oninput="hitungUlangBarisManual(${idx})" id="manualTotal-${idx}" class="dark-input w-20 text-center px-2 py-1.5 rounded-lg font-semibold"></td>
                            <td class="p-3 text-center"><input type="number" min="0" value="${r.mingguTidakEfektif}" oninput="hitungUlangBarisManual(${idx})" id="manualTidakEfektif-${idx}" class="dark-input w-20 text-center px-2 py-1.5 rounded-lg font-semibold"></td>
                            <td class="p-3 text-center font-bold text-slate-800" id="manualHasil-${idx}">${r.mingguEfektif}</td>
                        </tr>`;
                } else {
                    tbody.innerHTML += `
                        <tr class="border-b border-slate-200/70 hover:bg-slate-100 transition-colors">
                            <td class="p-3">${r.bulan} ${r.tahun}</td>
                            <td class="p-3">${badgeSemester}</td>
                            <td class="p-3 text-center">${r.mingguTotal}</td>
                            <td class="p-3 text-center text-red-600">${r.mingguTidakEfektif}</td>
                            <td class="p-3 text-center font-bold text-slate-800">${r.mingguEfektif}</td>
                        </tr>`;
                }
            });

            renderFooterMingguEfektif();
        }

        function renderFooterMingguEfektif() {
            document.getElementById('tfootMingguEfektif').innerHTML = `
                <tr class="border-t-2 border-slate-300">
                    <td class="p-3" colspan="4">Total Minggu Efektif Semester Ganjil</td>
                    <td class="p-3 text-center">${dataHasilMingguEfektif.totalMingguEfektifGanjil}</td>
                </tr>
                <tr>
                    <td class="p-3" colspan="4">Total Minggu Efektif Semester Genap</td>
                    <td class="p-3 text-center">${dataHasilMingguEfektif.totalMingguEfektifGenap}</td>
                </tr>
                <tr class="text-emerald-600 text-base">
                    <td class="p-3" colspan="4">Total Minggu Efektif Satu Tahun Pelajaran</td>
                    <td class="p-3 text-center">${dataHasilMingguEfektif.totalMingguEfektifTahun}</td>
                </tr>`;
        }

        // Hitung ulang baris & total secara live saat user mengetik di mode manual (belum disimpan ke server)
        function hitungUlangBarisManual(idx) {
            const total = Number(document.getElementById(`manualTotal-${idx}`).value) || 0;
            const tidakEfektif = Number(document.getElementById(`manualTidakEfektif-${idx}`).value) || 0;
            const efektif = total - tidakEfektif;

            dataHasilMingguEfektif.rincian[idx].mingguTotal = total;
            dataHasilMingguEfektif.rincian[idx].mingguTidakEfektif = tidakEfektif;
            dataHasilMingguEfektif.rincian[idx].mingguEfektif = efektif;
            document.getElementById(`manualHasil-${idx}`).innerText = efektif;

            dataHasilMingguEfektif.totalMingguEfektifGanjil = dataHasilMingguEfektif.rincian.filter(r => r.semester === "Ganjil").reduce((s, r) => s + r.mingguEfektif, 0);
            dataHasilMingguEfektif.totalMingguEfektifGenap = dataHasilMingguEfektif.rincian.filter(r => r.semester === "Genap").reduce((s, r) => s + r.mingguEfektif, 0);
            dataHasilMingguEfektif.totalMingguEfektifTahun = dataHasilMingguEfektif.totalMingguEfektifGanjil + dataHasilMingguEfektif.totalMingguEfektifGenap;
            renderFooterMingguEfektif();
        }

        // User mengganti pilihan Mode (Otomatis <-> Manual)
        async function ubahModeMingguEfektifUI() {
            const tahunAjaran = document.getElementById('inputTahunAjaran').value.trim();
            const modeBaru = document.getElementById('selectModeMingguEfektif').value;
            if (!tahunAjaran) return;

            if (modeBaru === "Manual") {
                const konfirmasi = await Swal.fire({background:'#ffffff', color:'#0f172a', icon:'question', title:'Pindah ke Mode Manual?', text:'Kolom Minggu Total & Tidak Efektif akan bisa diisi sendiri. Angka yang tampil sekarang adalah hasil hitung otomatis terakhir — silakan sesuaikan lalu klik Simpan Manual.', showCancelButton:true, confirmButtonText:'Ya, Lanjutkan', cancelButtonText:'Batal'});
                if (!konfirmasi.isConfirmed) { document.getElementById('selectModeMingguEfektif').value = "Otomatis"; return; }
            }

            showLoader("Mengubah mode Minggu Efektif...");
            try {
                await fetch(GAS_URL, { method: 'POST', body: JSON.stringify({ action: "setModeMingguEfektif", tahunAjaran, mode: modeBaru }) });
                await loadMingguEfektifUI(tahunAjaran);
                await loadJamEfektifUI(tahunAjaran);
                Swal.fire({background:'#ffffff', color:'#0f172a', icon:'success', title:'Mode diubah', timer:1200, showConfirmButton:false});
            } catch(e) {
                console.error(e);
                Swal.fire({background:'#ffffff', color:'#0f172a', icon:'error', title:'Gagal', text:'Terjadi kesalahan saat mengubah mode.'});
            }
            hideLoader();
        }

        // Simpan seluruh baris manual (dipanggil dari tombol "Simpan Manual")
        async function simpanMingguEfektifManualUI() {
            const tahunAjaran = document.getElementById('inputTahunAjaran').value.trim();
            if (!tahunAjaran || !dataHasilMingguEfektif) return;

            const rincian = dataHasilMingguEfektif.rincian.map(r => ({
                bulan: r.bulan, tahun: r.tahun, semester: r.semester,
                mingguTotal: r.mingguTotal, mingguTidakEfektif: r.mingguTidakEfektif
            }));

            showLoader("Menyimpan data Minggu Efektif manual...");
            try {
                await fetch(GAS_URL, { method: 'POST', body: JSON.stringify({ action: "simpanMingguEfektifManual", tahunAjaran, rincian }) });
                await loadMingguEfektifUI(tahunAjaran);
                await loadJamEfektifUI(tahunAjaran);
                Swal.fire({background:'#ffffff', color:'#0f172a', icon:'success', title:'Tersimpan', text:'Data Minggu Efektif manual berhasil disimpan.', timer:1500, showConfirmButton:false});
            } catch(e) {
                console.error(e);
                Swal.fire({background:'#ffffff', color:'#0f172a', icon:'error', title:'Gagal', text:'Terjadi kesalahan saat menyimpan data manual.'});
            }
            hideLoader();
        }

        // ---------- TAB 4: LAPORAN JAM EFEKTIF ----------

        async function loadJamEfektifUI(tahunAjaran) {
            const namaGuru = isSuperAdmin ? viewingGuruBK : currentAdminName;
            let res = await fetch(`${GAS_URL}?action=hitungJamEfektif&tahunAjaran=${encodeURIComponent(tahunAjaran)}&namaGuru=${encodeURIComponent(namaGuru)}`);
            dataHasilJamEfektif = await res.json();
            document.getElementById('labelTahunJam').innerText = tahunAjaran;
            document.getElementById('labelGuruJam').innerText = namaGuru ? `— ${namaGuru}` : "";

            let tbody = document.getElementById('tbodyJamEfektif');
            tbody.innerHTML = "";
            if(dataHasilJamEfektif.rincianKelas.length === 0) {
                tbody.innerHTML = `<tr><td colspan="5" class="p-6 text-center text-slate-500 italic">Belum ada kelas asuhan untuk Guru BK ini.</td></tr>`;
            }
            dataHasilJamEfektif.rincianKelas.forEach(r => {
                tbody.innerHTML += `
                    <tr class="border-b border-slate-200/70 hover:bg-slate-100 transition-colors">
                        <td class="p-3 font-semibold">${r.kelas}</td>
                        <td class="p-3 text-center">${r.jpMinggu}</td>
                        <td class="p-3 text-center">${r.jamEfektifGanjil}</td>
                        <td class="p-3 text-center">${r.jamEfektifGenap}</td>
                        <td class="p-3 text-center font-bold text-slate-800">${r.jamEfektifTahun}</td>
                    </tr>`;
            });

            document.getElementById('tfootJamEfektif').innerHTML = `
                <tr class="border-t-2 border-slate-300 text-emerald-600 text-base">
                    <td class="p-3" colspan="2">Total JP Efektif</td>
                    <td class="p-3 text-center">${dataHasilJamEfektif.totalJamEfektifGanjil}</td>
                    <td class="p-3 text-center">${dataHasilJamEfektif.totalJamEfektifGenap}</td>
                    <td class="p-3 text-center">${dataHasilJamEfektif.totalJamEfektifGanjil + dataHasilJamEfektif.totalJamEfektifGenap}</td>
                </tr>`;
        }

        // ---------- TAB 5: DISTRIBUSI ALOKASI LAYANAN ----------

        // Wrapper loader khusus saat dropdown semester diganti (tanpa mengubah alur pemanggilan loadAlokasiLayananUI() di tempat lain)
        async function onGantiSemesterAlokasi() {
            showLoader("Memuat data semester...");
            try {
                await loadAlokasiLayananUI();
            } finally {
                hideLoader();
            }
        }

        async function loadAlokasiLayananUI() {
            const tahunAjaran = document.getElementById('inputTahunAjaran').value.trim();
            const semester = document.getElementById('selectSemesterAlokasi').value;
            if(!tahunAjaran) return;
            const namaGuru = isSuperAdmin ? viewingGuruBK : currentAdminName;

            let res = await fetch(`${GAS_URL}?action=getAlokasiLayanan&tahunAjaran=${encodeURIComponent(tahunAjaran)}&semester=${encodeURIComponent(semester)}&namaGuru=${encodeURIComponent(namaGuru)}`);
            dataAlokasiLayanan = await res.json();
            document.getElementById('inputJamWajibMinggu').value = dataAlokasiLayanan.jamWajibMinggu;
            document.getElementById('infoTotalJamKlasikal').innerText = dataAlokasiLayanan.totalJamKlasikalMinggu;
            document.getElementById('labelGuruAlokasi').innerText = namaGuru ? `— ${namaGuru}` : "";

            let container = document.getElementById('containerAlokasiKomponen');
            container.innerHTML = "";
            dataAlokasiLayanan.data.forEach((komp, ki) => {
                let rincianHtml = komp.rincianLayanan.map(r => `
                    <div class="flex items-center justify-between gap-3 bg-slate-100 px-3 py-2 rounded-lg">
                        <span class="text-xs text-slate-700">${r.namaLayanan}</span>
                        <input type="number" min="0" step="0.5" placeholder="opsional" value="${r.jamAlokasi !== '' ? r.jamAlokasi : ''}" data-komponen-idx="${ki}" data-layanan-id="${r.idLayanan}" class="rincianJamInput dark-input px-3 py-1.5 rounded-lg w-28 text-center text-xs">
                    </div>`).join("");

                const isDasar = komp.komponen === "Layanan Dasar";
                const infoKlasikalHtml = isDasar ? `
                        <div id="infoKlasikalDasar" class="text-xs px-3 py-2 rounded-lg bg-white border border-slate-200 mb-3">
                            Klasikal (realisasi jadwal): <b>${komp.jamKlasikalMinggu.toFixed(1)}</b> jam &nbsp;+&nbsp;
                            Non-klasikal (bimbingan kelompok, informasi, dll): <b id="jamNonKlasikalDasar">${komp.jamNonKlasikal.toFixed(1)}</b> jam
                        </div>` : "";

                container.innerHTML += `
                    <div class="bg-slate-100 p-5 rounded-xl border border-slate-200">
                        <div class="flex flex-col md:flex-row justify-between md:items-center gap-3 mb-3">
                            <h4 class="font-bold text-slate-800">${komp.komponen}</h4>
                            <div class="flex items-center gap-3">
                                <div class="flex items-center gap-2">
                                    <input type="number" min="0" max="100" step="1" value="${komp.persentase}" data-komponen="${komp.komponen}" data-is-dasar="${isDasar}" class="persentaseKomponenInput dark-input px-3 py-2 rounded-lg w-20 text-center font-bold" oninput="hitungUlangSemuaAlokasi()">
                                    <span class="text-slate-600 text-sm">%</span>
                                </div>
                                <div class="text-sm text-emerald-600 font-bold">= <span id="jamKomponen${ki}">${komp.jamKomponen.toFixed(1)}</span> jam</div>
                            </div>
                        </div>
                        ${infoKlasikalHtml}
                        <div class="grid md:grid-cols-2 gap-2">${rincianHtml || '<p class="text-xs text-slate-500 italic">Belum ada layanan pada komponen ini.</p>'}</div>
                    </div>`;
            });

            renderTabelKlasikalPerKelas();
            hitungUlangSemuaAlokasi();
        }

        // Dipanggil tiap kali Jam Wajib/Minggu atau persentase komponen berubah.
        // jamKomponen = jamWajibMinggu x (persentase / 100) untuk SETIAP komponen —
        // jadi total 4 komponen bisa genap sesuai Jam Wajib/Minggu meski jam klasikal kecil.
        function hitungUlangSemuaAlokasi() {
            if (!dataAlokasiLayanan) return;
            const inputJamWajib = document.getElementById('inputJamWajibMinggu');
            const jamWajibMinggu = Number(inputJamWajib.value) || 0;
            const persenInputs = document.querySelectorAll('.persentaseKomponenInput');

            const warnJamWajib = document.getElementById('warnJamWajibKosong');
            if (warnJamWajib) {
                const kosong = jamWajibMinggu <= 0;
                warnJamWajib.classList.toggle('hidden', !kosong);
                inputJamWajib.classList.toggle('border-red-400', kosong);
            }

            let totalPersen = 0, totalJam = 0;
            persenInputs.forEach((inp, ki) => {
                const persen = Number(inp.value) || 0;
                const jam = jamWajibMinggu * (persen / 100);
                totalPersen += persen;
                totalJam += jam;
                const elJam = document.getElementById(`jamKomponen${ki}`);
                if (elJam) elJam.innerText = jam.toFixed(1);

                if (inp.dataset.isDasar === "true") {
                    const jamNonKlasikal = jam - dataAlokasiLayanan.totalJamKlasikalMinggu;
                    const elNonKlasikal = document.getElementById('jamNonKlasikalDasar');
                    if (elNonKlasikal) {
                        elNonKlasikal.innerText = jamNonKlasikal.toFixed(1);
                        elNonKlasikal.parentElement.classList.toggle('text-red-600', jamNonKlasikal < 0);
                        elNonKlasikal.parentElement.classList.toggle('border-red-300', jamNonKlasikal < 0);
                    }
                }
            });

            const infoCek = document.getElementById('infoTotalCekAlokasi');
            if (infoCek) {
                const cocok = Math.abs(totalJam - jamWajibMinggu) < 0.05 && totalPersen === 100;
                infoCek.innerHTML = cocok
                    ? `<span class="text-emerald-600 font-semibold">✓ Total 4 komponen = ${totalJam.toFixed(1)} jam, sesuai Jam Wajib/Minggu (${jamWajibMinggu} jam).</span>`
                    : `<span class="text-amber-600 font-semibold">Total 4 komponen = ${totalJam.toFixed(1)} jam (persentase ${totalPersen}%) — idealnya 100% agar pas ${jamWajibMinggu} jam.</span>`;
            }

            // Badge status total persentase, ditampilkan di atas (dekat judul) agar langsung terlihat.
            const badge = document.getElementById('badgeTotalPersenAlokasi');
            if (badge) {
                badge.classList.remove('bg-emerald-100', 'text-emerald-700', 'bg-amber-100', 'text-amber-700', 'bg-red-100', 'text-red-700');
                if (totalPersen === 100) {
                    badge.classList.add('bg-emerald-100', 'text-emerald-700');
                    badge.innerText = `✓ Total ${totalPersen}%`;
                } else if (totalPersen < 100) {
                    badge.classList.add('bg-amber-100', 'text-amber-700');
                    badge.innerText = `Total ${totalPersen}% — kurang ${100 - totalPersen}%`;
                } else {
                    badge.classList.add('bg-red-100', 'text-red-700');
                    badge.innerText = `Total ${totalPersen}% — lebih ${totalPersen - 100}%`;
                }
            }
        }

        // Tabel realisasi jam tatap muka klasikal per kelas (informasi pendukung Layanan Dasar saja).
        function renderTabelKlasikalPerKelas() {
            if (!dataAlokasiLayanan || !dataAlokasiLayanan.rincianKelasKlasikal) return;
            const tbody = document.getElementById('tbodyAlokasiPerKelas');
            const tfoot = document.getElementById('tfootAlokasiPerKelas');
            if (!tbody || !tfoot) return;

            tbody.innerHTML = "";
            let totalJp = 0;
            dataAlokasiLayanan.rincianKelasKlasikal.forEach(rk => {
                totalJp += rk.jpMinggu;
                tbody.innerHTML += `<tr class="border-b border-slate-200/70 hover:bg-slate-100 transition-colors">
                    <td class="p-3 font-semibold">${rk.kelas}</td>
                    <td class="p-3 text-center">${rk.jpMinggu} JP</td>
                </tr>`;
            });
            tfoot.innerHTML = `<tr class="border-t-2 border-slate-300">
                <td class="p-3">Total</td>
                <td class="p-3 text-center">${totalJp} JP</td>
            </tr>`;

            const badge = document.getElementById('badgeTotalKlasikalPerKelas');
            if (badge) badge.innerText = `Total Klasikal: ${totalJp} JP/minggu`;
        }

        async function simpanAlokasiLayananUI() {
            const tahunAjaran = document.getElementById('inputTahunAjaran').value.trim();
            const semester = document.getElementById('selectSemesterAlokasi').value;
            const jamWajibMinggu = Number(document.getElementById('inputJamWajibMinggu').value) || 0;
            const persenInputs = document.querySelectorAll('.persentaseKomponenInput');

            const items = Array.from(persenInputs).map((inp, ki) => {
                const komponen = inp.dataset.komponen;
                const persentase = Number(inp.value) || 0;
                const rincianInputs = document.querySelectorAll(`.rincianJamInput[data-komponen-idx="${ki}"]`);
                const rincianLayanan = Array.from(rincianInputs).map(r => ({ idLayanan: r.dataset.layananId, jamAlokasi: r.value === "" ? "" : Number(r.value) }));
                return { komponen, persentase, rincianLayanan };
            });

            let totalPersen = items.reduce((s, it) => s + it.persentase, 0);
            if(totalPersen !== 100) {
                let lanjut = await Swal.fire({background:'#ffffff', color:'#0f172a', icon:'warning', title:`Total Persentase ${totalPersen}%`, text:'Idealnya total 4 komponen adalah 100%. Tetap simpan?', showCancelButton:true, confirmButtonText:'Tetap Simpan', cancelButtonText:'Batal'});
                if(!lanjut.isConfirmed) return;
            }

            const namaGuru = isSuperAdmin ? viewingGuruBK : currentAdminName;
            showLoader("Menyimpan distribusi alokasi...");
            try {
                await fetch(GAS_URL, { method: 'POST', body: JSON.stringify({ action: "simpanAlokasiLayanan", tahunAjaran, semester, namaGuru, jamWajibMinggu, items }) });
                await loadAlokasiLayananUI();
                Swal.fire({background:'#ffffff', color:'#0f172a', icon:'success', title:'Tersimpan', timer:1500, showConfirmButton:false});
            } catch(e) {
                console.error(e);
                Swal.fire({background:'#ffffff', color:'#0f172a', icon:'error', title:'Gagal', text:'Terjadi kesalahan saat menyimpan distribusi alokasi.'});
            }
            hideLoader();
        }

        // ---------- CETAK PDF: KOP SURAT & TANDA TANGAN BERSAMA ----------

        function buatKopSuratPDF(doc) {
            let y = 15;
            doc.setTextColor(0, 0, 0);
            doc.setFont(SUPERAPP_FONT, "bold");
            if (globalSekolah) {
                doc.setFontSize(12);
                if(globalSekolah.Pemerintah) { doc.text(globalSekolah.Pemerintah.toUpperCase(), 105, y, {align: 'center'}); y+=5; }
                if(globalSekolah.Instansi) { doc.text(globalSekolah.Instansi.toUpperCase(), 105, y, {align: 'center'}); y+=5; }
                if((window.SUPERAPP_IDENTITAS || {}).header3) { doc.text((window.SUPERAPP_IDENTITAS || {}).header3.toUpperCase(), 105, y, {align: 'center'}); y+=5; }
                doc.setFontSize(14);
                if(globalSekolah["Nama Sekolah"]) { doc.text(globalSekolah["Nama Sekolah"].toUpperCase(), 105, y, {align: 'center'}); y+=6; }
                doc.setFontSize(12);
                doc.text((window.SUPERAPP_IDENTITAS?.judul_bk || 'BIMBINGAN DAN KONSELING').toUpperCase(), 105, y, {align: 'center'}); y+=5;
                doc.setFontSize(10); doc.setFont(SUPERAPP_FONT, "normal");
                [globalSekolah.Alamat, (window.SUPERAPP_IDENTITAS || {}).alamat2].join('\n').split(/\r?\n/).filter(function (t) { return t.trim(); }).forEach(function (t) { doc.text(t, 105, y, {align: 'center'}); y+=4; });
                if(logoKiriBase64) { try { doc.addImage(logoKiriBase64, 'PNG', 15, 10, 24, 24); } catch(e){} }
                if(logoBase64) { try { doc.addImage(logoBase64, 'PNG', 170, 10, 24, 24); } catch(e){} }
            } else {
                doc.setFontSize(14); doc.text("RUANG EVALUASI BK", 105, y, {align: 'center'}); y+=6;
            }
            y+=3;
            doc.setDrawColor(0, 0, 0);
            doc.setLineWidth(0.8); doc.line(15, y, 195, y);
            y+=1.5; doc.setLineWidth(0.3); doc.line(15, y, 195, y);
            y+=10;
            return y;
        }

        function tandaTanganPDF(doc, y) {
            let kota = (globalSekolah && globalSekolah["Asal Kota"]) ? globalSekolah["Asal Kota"] : "Kota Anda";
            let tgl = new Date().toLocaleDateString('id-ID', {day:'numeric', month:'long', year:'numeric'});
            if(y > 260) { doc.addPage(); y = 20; }

            doc.setFontSize(10); doc.setFont(SUPERAPP_FONT, "normal"); doc.setTextColor(0,0,0);
            doc.text("Mengetahui,", 30, y); doc.text(SUPERAPP_JABATAN() + ",", 30, y + 5);
            let kepsekName = (globalSekolah && globalSekolah["Nama Kepsek"]) ? globalSekolah["Nama Kepsek"] : "Nama Kepala Sekolah";
            let kepsekNIP = (globalSekolah && globalSekolah["NIP"]) ? globalSekolah["NIP"] : "-";
            doc.setFont(SUPERAPP_FONT, "bold"); doc.text(kepsekName, 30, y + 22);
            doc.setFont(SUPERAPP_FONT, "normal"); doc.text(SUPERAPP_KEPSEK(kepsekNIP), 30, y + 27);

            doc.text(kota + ", " + tgl, 120, y); doc.text("Guru Bimbingan dan Konseling,", 120, y + 5);
            doc.setFont(SUPERAPP_FONT, "bold"); doc.text(currentAdminName, 120, y + 22);
            doc.setFont(SUPERAPP_FONT, "normal"); doc.text(SUPERAPP_SAYA(currentAdminNIP), 120, y + 27);

            return y + 35;
        }

        // Identitas Guru BK yang datanya sedang dicetak: dirinya sendiri (guru biasa),
        // atau Guru BK yang sedang dipilih Superadmin lewat dropdown "Lihat Data Guru BK".
        function getIdentitasGuruAktif() {
            let nama, nip, kelamin;
            if(isSuperAdmin) {
                nama = viewingGuruBK || "-";
                let rec = daftarAdminBKAktif.find(g => g["Nama Guru BK"] === viewingGuruBK);
                nip = rec ? (rec.NIP || "-") : "-";
                kelamin = rec ? (rec["Jenis Kelamin"] || "-") : "-";
            } else {
                nama = currentAdminName;
                nip = currentAdminNIP;
                kelamin = currentAdminKelamin;
            }
            let totalKelasAsuh = (dataKelasJP || []).filter(k => String(k.Guru_BK_Pengampu || "") === String(nama)).length;
            return { nama, nip, kelamin, totalKelasAsuh };
        }

        // Kotak identitas Guru BK yang ditampilkan di setiap laporan PDF Modul Efektif BK
        function tambahIdentitasGuruPDF(doc, y) {
            const id = getIdentitasGuruAktif();
            doc.setDrawColor(150, 150, 150); doc.setLineWidth(0.2);
            doc.rect(15, y, 180, 16);
            doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(9); doc.setTextColor(0, 0, 0);
            doc.text("Nama Guru BK", 18, y + 5.5); doc.setFont(SUPERAPP_FONT, "normal"); doc.text(`: ${id.nama}`, 50, y + 5.5);
            doc.setFont(SUPERAPP_FONT, "bold"); doc.text(SUPERAPP_STATUS_SAYA(id.nip), 18, y + 11.5); doc.setFont(SUPERAPP_FONT, "normal"); doc.text(`: ${id.nip}`, 50, y + 11.5);
            doc.setFont(SUPERAPP_FONT, "bold"); doc.text("Jenis Kelamin", 110, y + 5.5); doc.setFont(SUPERAPP_FONT, "normal"); doc.text(`: ${id.kelamin}`, 145, y + 5.5);
            doc.setFont(SUPERAPP_FONT, "bold"); doc.text("Total Kelas Asuh", 110, y + 11.5); doc.setFont(SUPERAPP_FONT, "normal"); doc.text(`: ${id.totalKelasAsuh} kelas`, 145, y + 11.5);
            return y + 22;
        }

        // ---------- CETAK PDF: LAPORAN MINGGU EFEKTIF ----------

        // ---------- CETAK PDF: KALENDER AKADEMIK ----------

        function cetakPDFKalenderAkademik() {
            if(!dataKalenderAkademikTampil || dataKalenderAkademikTampil.length === 0) {
                return Swal.fire({background:'#ffffff', color:'#0f172a', icon:'warning', title:'Belum Ada Data', text:'Belum ada data kegiatan/libur untuk tahun pelajaran ini.'});
            }
            showLoader("Menyusun PDF Kalender Akademik...");
            setTimeout(() => {
                try {
                    const { jsPDF } = window.jspdf;
                    const doc = new jsPDF('p', 'mm', 'a4');
                    let y = buatKopSuratPDF(doc);

                    const tahunAjaran = document.getElementById('inputTahunAjaran').value.trim();
                    doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
                    doc.text("KALENDER AKADEMIK", 105, y, {align: 'center'}); y+=8;
                    doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
                    doc.text(`TAHUN PELAJARAN ${tahunAjaran}`, 105, y, {align: 'center'}); y+=8;
                    y = tambahIdentitasGuruPDF(doc, y);

                    let dataSorted = dataKalenderAkademikTampil.slice().sort((a,b) => new Date(a.Tanggal_Mulai) - new Date(b.Tanggal_Mulai));
                    let dataGanjil = dataSorted.filter(r => r.Semester === "Ganjil");
                    let dataGenap = dataSorted.filter(r => r.Semester === "Genap");

                    function buatTabelSemester(judul, rows) {
                        doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(10); doc.setTextColor(0,0,0);
                        doc.text(judul, 15, y); y += 4;

                        let body = rows.map(row => {
                            let tglMulai = row.Tanggal_Mulai ? new Date(row.Tanggal_Mulai).toLocaleDateString('id-ID', {day:'numeric', month:'short', year:'numeric'}) : "-";
                            let tglSelesai = row.Tanggal_Selesai ? new Date(row.Tanggal_Selesai).toLocaleDateString('id-ID', {day:'numeric', month:'short', year:'numeric'}) : "-";
                            return [tglMulai, tglSelesai, row.Jenis_Kegiatan];
                        });
                        if(body.length === 0) {
                            body = [[{content:"Tidak ada data kegiatan/libur.", colSpan:3, styles:{halign:'center', fontStyle:'italic', textColor:[120,120,120]}}]];
                        }

                        doc.autoTable({
                            startY: y,
                            head: [["Tanggal Mulai", "Tanggal Selesai", "Jenis Kegiatan / Libur"]],
                            body: body,
                            theme: 'grid',
                            styles: { font: SUPERAPP_FONT, fontSize: 9, textColor:[0,0,0], lineColor:[0,0,0], lineWidth:0.2 },
                            headStyles: { fillColor:[230,230,230], fontStyle:'bold', halign:'center' },
                            columnStyles: { 0:{halign:'center'}, 1:{halign:'center'} },
                            margin: { left:15, right:15 }
                        });
                        y = doc.lastAutoTable.finalY + 8;
                    }

                    buatTabelSemester("Semester Ganjil", dataGanjil);
                    if(y > 240) { doc.addPage(); y = 20; }
                    buatTabelSemester("Semester Genap", dataGenap);

                    y += 5;
                    y = tandaTanganPDF(doc, y);

                    const pdfBlob = doc.output('blob');
                    window.open(URL.createObjectURL(pdfBlob), '_blank');
                    hideLoader();
                } catch(e) {
                    hideLoader(); console.error(e);
                    Swal.fire({background:'#ffffff', color:'#0f172a', icon:'error', title:'Gagal', text:'Terjadi kesalahan saat menyusun PDF.'});
                }
            }, 100);
        }

        function cetakPDFMingguEfektif() {
            if(!dataHasilMingguEfektif) return Swal.fire({background:'#ffffff', color:'#0f172a', icon:'warning', title:'Data Belum Dimuat', text:'Muat data tahun pelajaran terlebih dahulu.'});
            showLoader("Menyusun PDF Laporan Minggu Efektif...");
            setTimeout(() => {
                try {
                    const { jsPDF } = window.jspdf;
                    const doc = new jsPDF('p', 'mm', 'a4');
                    let y = buatKopSuratPDF(doc);

                    doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
                    doc.text("LAPORAN MINGGU EFEKTIF BIMBINGAN DAN KONSELING", 105, y, {align: 'center'}); y+=8;
                    doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
                    doc.text(`TAHUN PELAJARAN ${dataHasilMingguEfektif.tahunAjaran}`, 105, y, {align: 'center'}); y+=8;
                    y = tambahIdentitasGuruPDF(doc, y);

                    let body = dataHasilMingguEfektif.rincian.map(r => [`${r.bulan} ${r.tahun}`, r.semester, `${r.mingguTotal} Minggu`, `${r.mingguTidakEfektif} Minggu`, `${r.mingguEfektif} Minggu`]);
                    body.push([{content:"Total Minggu Efektif Semester Ganjil", colSpan:4, styles:{halign:'right', fontStyle:'bold'}}, {content: `${dataHasilMingguEfektif.totalMingguEfektifGanjil} Minggu`, styles:{fontStyle:'bold'}}]);
                    body.push([{content:"Total Minggu Efektif Semester Genap", colSpan:4, styles:{halign:'right', fontStyle:'bold'}}, {content: `${dataHasilMingguEfektif.totalMingguEfektifGenap} Minggu`, styles:{fontStyle:'bold'}}]);
                    body.push([{content:"Total Minggu Efektif Satu Tahun Pelajaran", colSpan:4, styles:{halign:'right', fontStyle:'bold', fillColor:[230,230,230]}}, {content: `${dataHasilMingguEfektif.totalMingguEfektifTahun} Minggu`, styles:{fontStyle:'bold', fillColor:[230,230,230]}}]);

                    doc.autoTable({
                        startY: y,
                        head: [["Bulan", "Semester", "Minggu Total", "Tidak Efektif", "Minggu Efektif"]],
                        body: body,
                        theme: 'grid',
                        styles: { font: SUPERAPP_FONT, fontSize: 9, textColor:[0,0,0], lineColor:[0,0,0], lineWidth:0.2 },
                        headStyles: { fillColor:[230,230,230], fontStyle:'bold', halign:'center' },
                        columnStyles: { 0:{halign:'center'}, 1:{halign:'center'}, 2:{halign:'center'}, 3:{halign:'center'}, 4:{halign:'center'} },
                        margin: { left:15, right:15 }
                    });
                    y = doc.lastAutoTable.finalY + 15;
                    y = tandaTanganPDF(doc, y);

                    const pdfBlob = doc.output('blob');
                    window.open(URL.createObjectURL(pdfBlob), '_blank');
                    hideLoader();
                } catch(e) {
                    hideLoader(); console.error(e);
                    Swal.fire({background:'#ffffff', color:'#0f172a', icon:'error', title:'Gagal', text:'Terjadi kesalahan saat menyusun PDF.'});
                }
            }, 100);
        }

        // ---------- CETAK PDF: LAPORAN JAM EFEKTIF ----------

        function cetakPDFJamEfektif() {
            if(!dataHasilJamEfektif) return Swal.fire({background:'#ffffff', color:'#0f172a', icon:'warning', title:'Data Belum Dimuat', text:'Muat data tahun pelajaran terlebih dahulu.'});
            showLoader("Menyusun PDF Laporan JP Efektif...");
            setTimeout(() => {
                try {
                    const { jsPDF } = window.jspdf;
                    const doc = new jsPDF('p', 'mm', 'a4');
                    let y = buatKopSuratPDF(doc);

                    doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
                    doc.text("LAPORAN JP EFEKTIF BIMBINGAN DAN KONSELING", 105, y, {align: 'center'}); y+=8;
                    doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
                    doc.text(`TAHUN PELAJARAN ${dataHasilJamEfektif.tahunAjaran}`, 105, y, {align: 'center'}); y+=8;
                    y = tambahIdentitasGuruPDF(doc, y);

                    let body = dataHasilJamEfektif.rincianKelas.map(r => [r.kelas, `${r.jpMinggu} JP`, `${r.jamEfektifGanjil} JP`, `${r.jamEfektifGenap} JP`, `${r.jamEfektifTahun} JP`]);
                    let totalTahun = dataHasilJamEfektif.totalJamEfektifGanjil + dataHasilJamEfektif.totalJamEfektifGenap;
                    body.push([{content:"Total JP Efektif", colSpan:2, styles:{halign:'right', fontStyle:'bold', fillColor:[230,230,230]}}, {content: `${dataHasilJamEfektif.totalJamEfektifGanjil} JP`, styles:{fontStyle:'bold', fillColor:[230,230,230]}}, {content: `${dataHasilJamEfektif.totalJamEfektifGenap} JP`, styles:{fontStyle:'bold', fillColor:[230,230,230]}}, {content: `${totalTahun} JP`, styles:{fontStyle:'bold', fillColor:[230,230,230]}}]);

                    doc.autoTable({
                        startY: y,
                        head: [["Kelas", "JP/Minggu", "JP Efektif Ganjil", "JP Efektif Genap", "Total Setahun"]],
                        body: body,
                        theme: 'grid',
                        styles: { font: SUPERAPP_FONT, fontSize: 9, textColor:[0,0,0], lineColor:[0,0,0], lineWidth:0.2 },
                        headStyles: { fillColor:[230,230,230], fontStyle:'bold', halign:'center' },
                        columnStyles: { 0:{halign:'center'}, 1:{halign:'center'}, 2:{halign:'center'}, 3:{halign:'center'}, 4:{halign:'center'} },
                        margin: { left:15, right:15 }
                    });
                    y = doc.lastAutoTable.finalY + 6;
                    doc.setFont(SUPERAPP_FONT, "italic"); doc.setFontSize(8); doc.setTextColor(80,80,80);
                    doc.text(`Rumus: JP Efektif = Minggu Efektif Semester x JP BK/Minggu. Total Minggu Efektif Ganjil: ${dataHasilJamEfektif.totalMingguEfektifGanjil} minggu, Genap: ${dataHasilJamEfektif.totalMingguEfektifGenap} minggu.`, 15, y);
                    y += 12; doc.setTextColor(0,0,0);
                    y = tandaTanganPDF(doc, y);

                    const pdfBlob = doc.output('blob');
                    window.open(URL.createObjectURL(pdfBlob), '_blank');
                    hideLoader();
                } catch(e) {
                    hideLoader(); console.error(e);
                    Swal.fire({background:'#ffffff', color:'#0f172a', icon:'error', title:'Gagal', text:'Terjadi kesalahan saat menyusun PDF.'});
                }
            }, 100);
        }

        // ---------- CETAK PDF: DISTRIBUSI ALOKASI LAYANAN ----------

        function cetakPDFAlokasi() {
            if(!dataAlokasiLayanan) return Swal.fire({background:'#ffffff', color:'#0f172a', icon:'warning', title:'Data Belum Dimuat', text:'Muat data tahun pelajaran terlebih dahulu.'});
            showLoader("Menyusun PDF Distribusi Alokasi...");
            setTimeout(() => {
                try {
                    const { jsPDF } = window.jspdf;
                    const doc = new jsPDF('p', 'mm', 'a4');
                    let y = buatKopSuratPDF(doc);

                    const tahunAjaran = document.getElementById('inputTahunAjaran').value.trim();
                    const semester = document.getElementById('selectSemesterAlokasi').value;

                    doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
                    doc.text("LAPORAN DISTRIBUSI ALOKASI WAKTU 4 KOMPONEN LAYANAN BK", 105, y, {align: 'center'}); y+=6;
                    doc.text(`TAHUN PELAJARAN ${tahunAjaran} — Semester ${semester}`, 105, y, {align: 'center'}); y+=5;
                    y = tambahIdentitasGuruPDF(doc, y);
                    doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(10);
                    const jamWajibMinggu = Number(document.getElementById('inputJamWajibMinggu').value) || dataAlokasiLayanan.jamWajibMinggu;
                    doc.text(`Jam Wajib per Minggu (SOP): ${jamWajibMinggu} jam`, 105, y, {align: 'center'}); y+=8;

                    let body = [];
                    let persenInputs = document.querySelectorAll('.persentaseKomponenInput');
                    let totalJamCekPdf = 0, totalPersenCekPdf = 0;
                    dataAlokasiLayanan.data.forEach((komp, ki) => {
                        let persen = persenInputs[ki] ? (Number(persenInputs[ki].value) || 0) : komp.persentase;
                        let jamKomponen = jamWajibMinggu * (persen / 100);
                        totalJamCekPdf += jamKomponen; totalPersenCekPdf += persen;
                        let labelKomponen = komp.komponen;
                        if (komp.komponen === "Layanan Dasar") {
                            let jamNonKlasikal = jamKomponen - dataAlokasiLayanan.totalJamKlasikalMinggu;
                            labelKomponen = `Layanan Dasar (Klasikal ${dataAlokasiLayanan.totalJamKlasikalMinggu.toFixed(1)} jam + Non-Klasikal ${jamNonKlasikal.toFixed(1)} jam)`;
                        }
                        body.push([{content: labelKomponen, colSpan:2, styles:{fontStyle:'bold', fillColor:[230,230,230], fontSize:8}}, {content: persen + "%", styles:{fontStyle:'bold', fillColor:[230,230,230], halign:'center'}}, {content: jamKomponen.toFixed(1) + " jam", styles:{fontStyle:'bold', fillColor:[230,230,230], halign:'center'}}]);

                        let rincianInputs = document.querySelectorAll(`.rincianJamInput[data-komponen-idx="${ki}"]`);
                        if(komp.rincianLayanan.length === 0) {
                            body.push(["", {content: "Tidak ada layanan pada komponen ini", styles:{fontStyle:'italic', textColor:[150,150,150]}}, {content: persen + "%", styles:{halign:'center', textColor:[150,150,150]}}, ""]);
                        } else {
                            komp.rincianLayanan.forEach((r, ri) => {
                                let jamInput = rincianInputs[ri] ? rincianInputs[ri].value : r.jamAlokasi;
                                let sudahDiisi = !(jamInput === "" || jamInput === undefined || jamInput === null);
                                let selJam = sudahDiisi
                                    ? { content: jamInput + " jam", styles: { halign: 'center' } }
                                    : { content: "Kondisional", styles: { halign: 'center', fontStyle: 'italic', textColor: [150,150,150] } };
                                let persenItem = sudahDiisi
                                    ? (jamKomponen > 0 ? ((Number(jamInput) / jamKomponen) * 100) : 0)
                                    : 100;
                                let selPersen = { content: persenItem.toFixed(1).replace(/\.0$/, '') + "%", styles: { halign: 'center', textColor: sudahDiisi ? [0,0,0] : [150,150,150], fontStyle: sudahDiisi ? 'normal' : 'italic' } };
                                body.push([{content: (ri + 1) + ".", styles:{halign:'center'}}, r.namaLayanan, selPersen, selJam]);
                            });
                        }
                    });

                    doc.autoTable({
                        startY: y,
                        head: [["Komponen", "Rincian Layanan", "Persentase", "Jam Alokasi"]],
                        body: body,
                        theme: 'grid',
                        styles: { font: SUPERAPP_FONT, fontSize: 9, textColor:[0,0,0], lineColor:[0,0,0], lineWidth:0.2 },
                        headStyles: { fillColor:[230,230,230], fontStyle:'bold', halign:'center' },
                        columnStyles: { 0:{cellWidth:22, halign:'center'}, 2:{halign:'center', cellWidth:25}, 3:{halign:'center', cellWidth:30} },
                        margin: { left:15, right:15 }
                    });
                    y = doc.lastAutoTable.finalY + 6;
                    if (y > 265) { doc.addPage(); y = 20; }
                    doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(9);
                    doc.setTextColor(totalPersenCekPdf === 100 ? 5 : 180, totalPersenCekPdf === 100 ? 150 : 80, totalPersenCekPdf === 100 ? 60 : 0);
                    let teksTotalCek = doc.splitTextToSize(`Total 4 Komponen: ${totalJamCekPdf.toFixed(1)} jam (${totalPersenCekPdf}%) dari Jam Wajib ${jamWajibMinggu} jam/minggu`, 180);
                    doc.text(teksTotalCek, 15, y);
                    y += (teksTotalCek.length * 4.5) + 2;
                    doc.setTextColor(0,0,0);
                    if (y > 270) { doc.addPage(); y = 20; }
                    doc.setFont(SUPERAPP_FONT, "italic"); doc.setFontSize(8); doc.setTextColor(80,80,80);
                    doc.text("Catatan: Rincian jam per layanan bersifat opsional (dokumentasi), tidak divalidasi terhadap jam komponen.", 15, y);
                    y += 8; doc.setTextColor(0,0,0);

                    // ---- Tabel realisasi jam tatap muka klasikal per kelas (bagian dari Layanan Dasar) ----
                    if (dataAlokasiLayanan.rincianKelasKlasikal && dataAlokasiLayanan.rincianKelasKlasikal.length > 0) {
                        if (y > 240) { doc.addPage(); y = 20; }
                        doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(10); doc.setTextColor(0,0,0);
                        doc.text("Realisasi Jam Tatap Muka Klasikal per Kelas", 15, y); y += 5;
                        doc.setFont(SUPERAPP_FONT, "italic"); doc.setFontSize(8); doc.setTextColor(80,80,80);
                        let teksKetKlasikal = doc.splitTextToSize("Bagian dari Layanan Dasar. 3 komponen lainnya (Responsif, Peminatan & Perencanaan Individual, Dukungan Sistem) adalah jam kerja guru BK secara keseluruhan, tidak terikat per kelas.", 180);
                        doc.text(teksKetKlasikal, 15, y);
                        y += (teksKetKlasikal.length * 3.8) + 4; doc.setTextColor(0,0,0);

                        let totalJpPdf = 0;
                        let bodyKelasKlasikal = dataAlokasiLayanan.rincianKelasKlasikal.map(rk => {
                            totalJpPdf += rk.jpMinggu;
                            return [{content: rk.kelas, styles:{fontStyle:'bold'}}, {content: rk.jpMinggu + " JP", styles:{halign:'center'}}];
                        });
                        bodyKelasKlasikal.push([
                            {content: "Total", styles:{fontStyle:'bold', fillColor:[230,230,230]}},
                            {content: totalJpPdf + " JP", styles:{halign:'center', fontStyle:'bold', fillColor:[230,230,230]}}
                        ]);

                        doc.autoTable({
                            startY: y,
                            head: [["Kelas", "JP Klasikal / Minggu"]],
                            body: bodyKelasKlasikal,
                            theme: 'grid',
                            styles: { font: SUPERAPP_FONT, fontSize: 9, textColor:[0,0,0], lineColor:[0,0,0], lineWidth:0.2 },
                            headStyles: { fillColor:[230,230,230], fontStyle:'bold', halign:'center' },
                            columnStyles: { 0:{halign:'center'}, 1:{halign:'center'} },
                            margin: { left:15, right:15 }
                        });
                        y = doc.lastAutoTable.finalY + 8;
                    }

                    // Kumpulkan layanan unik BERDASARKAN NAMA (dinormalisasi) yang muncul di laporan ini,
                    // supaya nama yang sama walau dipakai di komponen/ID berbeda cukup tampil 1x.
                    let layananUnik = [];
                    dataAlokasiLayanan.data.forEach(komp => {
                        komp.rincianLayanan.forEach(r => {
                            const key = normalisasiNamaLayanan(r.namaLayanan);
                            if (!layananUnik.some(x => x.key === key)) {
                                layananUnik.push({ key: key, namaLayanan: r.namaLayanan });
                            }
                        });
                    });

                    if (layananUnik.length > 0) {
                        if (y > 250) { doc.addPage(); y = 20; }
                        doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(10); doc.setTextColor(0,0,0);
                        doc.text("Keterangan Teoretis Rincian Layanan", 15, y); y += 5;

                        let bodyKeterangan = layananUnik.map((lay, i) => [
                            {content: (i + 1) + ".", styles:{halign:'center'}},
                            lay.namaLayanan,
                            deskripsiLayananBK[lay.key] || "-"
                        ]);

                        doc.autoTable({
                            startY: y,
                            head: [["No", "Layanan", "Keterangan"]],
                            body: bodyKeterangan,
                            theme: 'grid',
                            styles: { font: SUPERAPP_FONT, fontSize: 8, textColor:[0,0,0], lineColor:[0,0,0], lineWidth:0.2, cellPadding:2 },
                            headStyles: { fillColor:[230,230,230], fontStyle:'bold', halign:'center' },
                            columnStyles: { 0:{cellWidth:10, halign:'center'}, 1:{cellWidth:40, fontStyle:'bold'} },
                            margin: { left:15, right:15 }
                        });
                        y = doc.lastAutoTable.finalY + 10;
                    }

                    y = tandaTanganPDF(doc, y);

                    const pdfBlob = doc.output('blob');
                    window.open(URL.createObjectURL(pdfBlob), '_blank');
                    hideLoader();
                } catch(e) {
                    hideLoader(); console.error(e);
                    Swal.fire({background:'#ffffff', color:'#0f172a', icon:'error', title:'Gagal', text:'Terjadi kesalahan saat menyusun PDF.'});
                }
            }, 100);
        }

        // =====================================================================
        // MENU: KELOLA TOKEN (bebas dibuat/diubah/dihapus oleh semua Guru BK)
        // =====================================================================
        async function muatDaftarToken() {
            const tbody = document.getElementById('tbodyDaftarToken');
            tbody.innerHTML = `<tr><td colspan="4" class="p-4 text-center text-slate-500">Memuat...</td></tr>`;
            try {
                let res = await fetch(`${GAS_URL}?action=getTokenList`);
                let data = await res.json();
                if (!Array.isArray(data) || data.length === 0) {
                    tbody.innerHTML = `<tr><td colspan="4" class="p-4 text-center text-slate-500">Belum ada token. Buat token baru di atas.</td></tr>`;
                    return;
                }
                tbody.innerHTML = data.map(row => {
                    const aktif = String(row.Status).trim().toUpperCase() === 'AKTIF';
                    return `
                    <tr class="border-b border-slate-100">
                        <td class="p-3 font-extrabold text-amber-600 tracking-wider">${row.Token}</td>
                        <td class="p-3">${row.Keterangan || '-'}</td>
                        <td class="p-3 text-center">
                            <button onclick="toggleStatusToken('${row.Token}', '${aktif ? 'Nonaktif' : 'Aktif'}')" class="px-3 py-1 rounded-lg text-xs font-bold ${aktif ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}">${aktif ? '✅ Aktif' : '⛔ Nonaktif'}</button>
                        </td>
                        <td class="p-3 text-center">
                            <button onclick="hapusTokenKode('${row.Token}')" class="outline-btn hover:border-red-500 hover:text-red-600 px-3 py-1.5 rounded-lg text-xs font-bold">🗑️ Hapus</button>
                        </td>
                    </tr>`;
                }).join('');
            } catch (e) {
                tbody.innerHTML = `<tr><td colspan="4" class="p-4 text-center text-red-500">Gagal memuat daftar token.</td></tr>`;
            }
        }

        async function tambahTokenBaru() {
            const kode = document.getElementById('tokenBaruKode').value.trim();
            const keterangan = document.getElementById('tokenBaruKeterangan').value.trim();

            showLoader("Membuat token...");
            try {
                let res = await fetch(GAS_URL, { method: 'POST', body: JSON.stringify({ action: "simpanToken", aksi: "tambah", token: kode, keterangan }) });
                let result = await res.json();
                hideLoader();
                if (result.status === 'success') {
                    Swal.fire({ icon: 'success', title: 'Token dibuat', text: `Kode token: ${result.token}`, timer: 2000, showConfirmButton: false });
                    document.getElementById('tokenBaruKode').value = '';
                    document.getElementById('tokenBaruKeterangan').value = '';
                    muatDaftarToken();
                } else {
                    Swal.fire({ icon: 'error', title: 'Gagal', text: result.message || 'Terjadi kesalahan.' });
                }
            } catch (e) {
                hideLoader();
                Swal.fire({ icon: 'error', title: 'Gagal', text: 'Tidak bisa terhubung ke server.' });
            }
        }

        async function toggleStatusToken(token, statusBaru) {
            showLoader("Memperbarui status...");
            try {
                let res = await fetch(GAS_URL, { method: 'POST', body: JSON.stringify({ action: "simpanToken", aksi: "ubah", tokenLama: token, status: statusBaru }) });
                let result = await res.json();
                hideLoader();
                if (result.status === 'success') muatDaftarToken();
                else Swal.fire({ icon: 'error', title: 'Gagal', text: result.message || 'Terjadi kesalahan.' });
            } catch (e) {
                hideLoader();
                Swal.fire({ icon: 'error', title: 'Gagal', text: 'Tidak bisa terhubung ke server.' });
            }
        }

        async function hapusTokenKode(token) {
            const konfirmasi = await Swal.fire({
                icon: 'warning', title: `Hapus token ${token}?`,
                text: 'Responden yang belum memakai token ini tidak akan bisa masuk lagi.',
                showCancelButton: true, confirmButtonText: 'Ya, hapus', cancelButtonText: 'Batal', confirmButtonColor: '#dc2626'
            });
            if (!konfirmasi.isConfirmed) return;

            showLoader("Menghapus token...");
            try {
                let res = await fetch(GAS_URL, { method: 'POST', body: JSON.stringify({ action: "simpanToken", aksi: "hapus", tokenLama: token }) });
                let result = await res.json();
                hideLoader();
                if (result.status === 'success') muatDaftarToken();
                else Swal.fire({ icon: 'error', title: 'Gagal', text: result.message || 'Terjadi kesalahan.' });
            } catch (e) {
                hideLoader();
                Swal.fire({ icon: 'error', title: 'Gagal', text: 'Tidak bisa terhubung ke server.' });
            }
        }