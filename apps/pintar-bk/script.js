const API_URL = SUPERAPP_CONFIG.fn("rplbk-api");
    let currentUser = null, schoolData = null, historyCache = []; 
    let dashboardCharts = {};
	  let currentPage = 1;
    const itemsPerPage = 8;
    let filteredHistory = [];

    function toggleTheme() { document.documentElement.classList.toggle('dark'); }
    function togglePassword() { const i=document.getElementById('password'); i.type = i.type==="password"?"text":"password"; }
    async function callApi(action, p={}) { try { const r=await fetch(API_URL,{method:'POST',body:JSON.stringify({action,...p}),headers:{'Content-Type':'text/plain'}}); return await r.json(); } catch(e){ return {status:'error',message:'Koneksi Gagal'}; } }
    function showCustomAlert(title, msg, iconType = 'info') { 
    Swal.fire({
        title: title, text: msg, icon: iconType,
        confirmButtonColor: '#4f46e5', confirmButtonText: 'Mengerti',
        customClass: { popup: 'rounded-3xl shadow-2xl' }
		}); 
	}
	function closeAlert(){} // Dikosongkan karena SweetAlert menutup otomatis
    function closeReuseModal(){ document.getElementById('reuseModal').classList.add('hidden'); }
    function showToast(msg) { document.getElementById('toastMsg').innerText=msg; document.getElementById('toast').classList.remove('hidden','translate-x-full'); setTimeout(()=>document.getElementById('toast').classList.add('translate-x-full'),3000); }
    function cleanTopic(t) { return t ? t.split(' (INSTRUKSI')[0] : ''; }

    function switchView(id) {
        document.querySelectorAll('main').forEach(el=>{el.classList.add('hidden');el.classList.remove('fade-in')});
        document.getElementById(id).classList.remove('hidden'); setTimeout(()=>document.getElementById(id).classList.add('fade-in'),10);
        window.scrollTo({top:0,behavior:'smooth'});
        if(id === 'view-result' || id === 'view-rekap-result') document.getElementById('nav-print').classList.remove('hidden');
        else document.getElementById('nav-print').classList.add('hidden');
        if(id === 'view-guru' && currentUser) { document.getElementById('profileName').innerText = currentUser.nama; document.getElementById('profileNip').innerText = currentUser.nip; }
        if(id === 'view-rekap-filter') populateRekapGuruList();
    }

    function populateRekapGuruList() {
        const list = document.getElementById('rekapGuruList');
        if(!list) return;
        const namaGuru = [...new Set(historyCache.map(item => item.guru).filter(Boolean))].sort();
        list.innerHTML = namaGuru.map(nama => `<option value="${nama}"></option>`).join('');
    }

    async function handleLogin(e) {
        e.preventDefault();
        const u=document.getElementById('username').value, p=document.getElementById('password').value;
        const btn = document.getElementById('btnLogin'); btn.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> Memverifikasi...'; btn.disabled = true;
        const res = await callApi('login', { username: u, password: p });
        if(res.status === 'success') {
            currentUser = res; document.getElementById('userDisplayName').innerText = res.nama;
            const h = new Date().getHours();
            let g = "Selamat Pagi,";
            if(h>=11) g="Selamat Siang,"; if(h>=15) g="Selamat Sore,"; if(h>=19) g="Selamat Malam,";
            document.getElementById('greetMsg').innerText = g;

            document.getElementById('page-login').classList.add('hidden'); document.getElementById('page-app').classList.remove('hidden');
            switchView('view-dashboard');
            
            const skul = await callApi('getInitialData'); if(skul.status === 'success') schoolData = skul.sekolah;
            showToast(`Welcome back, ${res.nama.split(' ')[0]}`);
            loadDashboardStats();
        } else { showCustomAlert('Login Gagal', 'Username atau Password salah.'); }
        btn.innerHTML = 'Masuk Dashboard <i class="fas fa-arrow-right ml-2"></i>'; btn.disabled = false;
    }
    function logout() { 
		Swal.fire({
			title: 'Keluar Aplikasi?',
			text: "Sesi Anda saat ini akan diakhiri.",
			icon: 'warning',
			showCancelButton: true,
			confirmButtonColor: '#ef4444',
			cancelButtonColor: '#94a3b8',
			confirmButtonText: 'Ya, Keluar!',
			cancelButtonText: 'Batal',
			customClass: { popup: 'rounded-[2rem] shadow-2xl' }
		}).then((result) => {
			if (result.isConfirmed) { hapusSemuaCache(); location.reload(); }
		});
	}

    async function loadDashboardStats() {
        const res = await callApi('getHistory');
        if(res.status === 'success') {
            historyCache = res.data;
            updateDashboardCharts(res.data);
        }
    }

    function updateDashboardCharts(data) {
        let bidangCount = { 'Pribadi': 0, 'Sosial': 0, 'Belajar': 0, 'Karir': 0 };
        const monthNames = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agust", "Sep", "Okt", "Nov", "Des"];
        let monthlyCount = new Array(12).fill(0);

        data.forEach(item => {
            let d = (typeof item.json === 'string') ? JSON.parse(item.json) : item.json;
            let b = d.bidang || 'Pribadi';
            if(bidangCount[b] !== undefined) bidangCount[b]++;
            let date = new Date(item.tanggal);
            let month = date.getMonth();
            monthlyCount[month]++;
        });

        if(dashboardCharts.bidang) dashboardCharts.bidang.destroy();
        dashboardCharts.bidang = new Chart(document.getElementById('chartBidang'), {
            type: 'doughnut',
            data: {
                labels: Object.keys(bidangCount),
                datasets: [{ data: Object.values(bidangCount), backgroundColor: ['#6366f1', '#ec4899', '#f59e0b', '#10b981'], borderWidth: 0, hoverOffset: 4 }]
            },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, padding: 20 } } }, cutout: '75%' }
        });

        if(dashboardCharts.activity) dashboardCharts.activity.destroy();
        dashboardCharts.activity = new Chart(document.getElementById('chartActivity'), {
            type: 'bar',
            data: {
                labels: monthNames,
                datasets: [{ label: 'Total Layanan', data: monthlyCount, backgroundColor: '#818cf8', borderRadius: 8, hoverBackgroundColor: '#6366f1' }]
            },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, grid: { borderDash: [5, 5] } }, x: { grid: { display: false } } } }
        });
		
		// --- TAMBAHAN UNTUK FEED AKTIVITAS ---
        const feedContainer = document.getElementById('liveFeedContainer');
        feedContainer.innerHTML = '';
        data.slice(0, 5).forEach(item => { // Ambil 5 data terbaru
            const dateStr = new Date(item.tanggal).toLocaleDateString('id-ID', {day:'numeric', month:'short'});
            feedContainer.innerHTML += `
                <div class="flex items-start gap-4 p-3 rounded-xl hover:bg-slate-50 dark:hover:bg-white/5 transition border border-transparent hover:border-slate-100 dark:hover:border-slate-700">
                    <div class="w-10 h-10 rounded-full bg-gradient-to-tr from-indigo-100 to-purple-100 flex items-center justify-center text-indigo-600 font-bold text-sm shrink-0">${item.guru.charAt(0)}</div>
                    <div class="flex-1 min-w-0"><p class="text-sm font-bold text-slate-800 dark:text-white truncate">${cleanTopic(item.topik)}</p><p class="text-xs text-slate-500 truncate">${item.guru} • Kelas ${item.kelas}</p></div>
                    <div class="text-[10px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-md shrink-0">${dateStr}</div>
                </div>`;
        });

        // --- TAMBAHAN UNTUK LEADERBOARD GURU ---
        const boardContainer = document.getElementById('leaderboardContainer');
        boardContainer.innerHTML = '';
        let guruCounts = {};
        data.forEach(i => { guruCounts[i.guru] = (guruCounts[i.guru] || 0) + 1; });
        // Sortir dari terbanyak
        const sortedGuru = Object.entries(guruCounts).sort((a, b) => b[1] - a[1]);
        sortedGuru.slice(0, 5).forEach((g, index) => {
            const medalColor = index === 0 ? 'text-amber-500' : index === 1 ? 'text-slate-400' : index === 2 ? 'text-amber-700' : 'text-indigo-300';
            boardContainer.innerHTML += `
                <div class="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700">
                    <div class="flex items-center gap-3"><div class="font-black text-lg ${medalColor} w-6 text-center">#${index+1}</div><div class="text-sm font-bold text-slate-700 dark:text-slate-200">${g[0]}</div></div>
                    <div class="text-xs font-bold bg-indigo-100 text-indigo-600 px-3 py-1 rounded-full">${g[1]} Dokumen</div>
                </div>`;
        });
    }

    async function getTopicIdeas() {
        const kelas = document.querySelector('input[name="kelas"]').value;
        const semester = document.querySelector('select[name="semester"]').value;
        if(!kelas) { showCustomAlert('Info', 'Isi Kelas sasaran terlebih dahulu.'); return; }
        document.getElementById('topicModal').classList.remove('hidden');
        const list = document.getElementById('topicList'); list.innerHTML = '<div class="text-center py-8"><i class="fas fa-circle-notch fa-spin text-3xl text-indigo-300 mb-4 block"></i> <span class="text-slate-500">AI Sedang berpikir...</span></div>';
        const res = await callApi('getTopicRecommendations', { data: { kelas, semester } });
        if(res.status === 'success' && res.data) {
            list.innerHTML = '';
            res.data.forEach(topik => {
                const btn = document.createElement('button');
                btn.className = 'w-full text-left p-4 rounded-xl bg-indigo-50/50 hover:bg-indigo-100 text-indigo-700 font-medium transition border border-indigo-100';
                btn.innerText = topik;
                btn.onclick = () => { document.getElementById('inputTopik').value = topik; document.getElementById('topicModal').classList.add('hidden'); };
                list.appendChild(btn);
            });
        } else { list.innerHTML = '<p class="text-center text-red-500">Gagal memuat rekomendasi.</p>'; }
    }

    function exportToWord() {
       if (document.getElementById('view-result').classList.contains('hidden')) { showCustomAlert('Info', 'Silakan buka dokumen RPL terlebih dahulu.'); return; }
       const header = "<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'><head><meta charset='utf-8'><title>Export</title></head><body>";
       const footer = "</body></html>";
       const sourceHTML = header+document.getElementById("printArea").innerHTML+footer;
       const source = 'data:application/vnd.ms-word;charset=utf-8,' + encodeURIComponent(sourceHTML);
       const fileDownload = document.createElement("a");
       document.body.appendChild(fileDownload);
       fileDownload.href = source;
       fileDownload.download = `RPLBK_${document.getElementById('rplTopik').innerText}.doc`;
       fileDownload.click();
       document.body.removeChild(fileDownload);
       showToast('Dokumen Word diunduh');
    }

    async function generateRPL(e) {
        e.preventDefault();
        const lastGen = localStorage.getItem('rpl_last_gen');
        if (lastGen) {
            const diff = Date.now() - parseInt(lastGen);
            const cooldown = 5 * 60 * 1000;
            if (diff < cooldown) { const remaining = Math.ceil((cooldown - diff) / 60000); showCustomAlert('Cooldown Aktif', `Mohon tunggu ${remaining} menit lagi sebelum membuat RPLBK baru.`); return; }
        }
        const fd = new FormData(e.target);
        const dim = []; document.querySelectorAll('input[name="dimensi"]:checked').forEach(c => dim.push(c.value));
        const kar = []; document.querySelectorAll('input[name="karakteristik"]:checked').forEach(c => kar.push(c.value));
        const topikRaw = fd.get('topik');
        const topikPrompt = `${topikRaw} (INSTRUKSI KHUSUS: Materi Deskriptif yang profesional dan informatif harus sesuai dengan topik dan kegiatan ARKA nya serta sesuai dengan sasaran siswanya dengan bahasa yang formal sesuai siswa dan saat dibaca oleh pengawas dan kepala sekolah juga seperti tulisan sendiri. ARKA: AKTIFITAS, REFLEKSI, KONSEP, APLIKASI. Sertakan konten LKPD json object)`;
        const reqData = { 
			tahun: fd.get('tahun'), semester: fd.get('semester'), 
			jenis: fd.get('jenis'), bidang: fd.get('bidang'), komponen: fd.get('komponen'),
			kelas: fd.get('kelas'), tempat: fd.get('tempat'), rasional: fd.get('rasional'), 
			durasi: fd.get('durasi'), tanggal: fd.get('tanggal'), jam: fd.get('jam'),
			topik: topikPrompt, dimensi: dim, karakteristik: kar, guruNama: currentUser.nama 
		};
        document.getElementById('loadingOverlay').classList.remove('hidden');
        const displayData = {...reqData, topik: topikRaw}; 
        const res = await callApi('generateRPLBK', { data: reqData });
        document.getElementById('loadingOverlay').classList.add('hidden');
        if(res.status === 'success') { localStorage.setItem('rpl_last_gen', Date.now()); renderRPL(displayData, res.data); switchView('view-result'); showToast('RPL Generated!'); } 
        else { showCustomAlert('AI Error', res.message); }
    }

    // KOP seragam dengan aplikasi lain: Pemerintah, Instansi, Header 3, Nama Sekolah, Judul BK, Alamat + Alamat 2.
    // Baris kosong dilewati; alamat yang panjang turun ke baris berikutnya (whitespace-pre-line).
    function isiKop(suf) {
        const I = window.SUPERAPP_IDENTITAS || {};
        const d = schoolData || {};
        const set = (id, v) => { const el = document.getElementById(id + suf); if (el) el.innerText = v; };
        set('kopPemerintah', d.pemerintah || I.header1 || '');
        set('kopInstansi', d.instansi || I.header2 || '');
        const h3 = document.getElementById('kopHeader3' + suf);
        if (h3) { h3.innerText = I.header3 || ''; h3.classList.toggle('hidden', !I.header3); }
        set('kopSekolah', d.nama || I.nama || '');
        set('kopJudulBk', I.judul_bk || 'BIMBINGAN DAN KONSELING');
        set('kopAlamat', [d.alamat || I.alamat, I.alamat2].filter(a => a && String(a).trim()).map(a => String(a).trim()).join('\n'));
        [['logoKiri', d.logo_kiri || I.logo_kiri], ['logoKanan', d.logo_kanan || I.logo_kanan]].forEach(([id, src]) => {
            const el = document.getElementById(id + suf); if (!el) return;
            if (src && String(src).trim()) { el.src = src; el.classList.remove('invisible'); }
            else { el.removeAttribute('src'); el.classList.add('invisible'); }
        });
    }

    function renderRPL(req, data) {
        if (schoolData) {
            isiKop('');


            document.getElementById('ttdKepsek').innerText = schoolData.kepsek;
            document.getElementById('ttdNipKepsek').innerText = SUPERAPP_KEPSEK(schoolData.nip_kepsek);
        }
        document.getElementById('rplTopik').innerText = cleanTopic(req.topik); document.getElementById('rplKelas').innerText = req.kelas;
		document.getElementById('rplFase').innerText = data.fase || 'Fase -';
        document.getElementById('rplDurasi').innerText = req.durasi; document.getElementById('rplJenis').innerText = req.jenis;
        document.getElementById('rplKomponen').innerText = req.komponen; document.getElementById('rplBidang').innerText = req.bidang;
        
        const tglStr = req.tanggal ? new Date(req.tanggal).toLocaleDateString('id-ID', {weekday:'long', day:'numeric', month:'long', year:'numeric'}) : '-';
        document.getElementById('rplTanggal').innerText = tglStr; document.getElementById('rplJam').innerText = req.jam || '-';
        document.getElementById('rplDimensi').innerText = (req.dimensi && req.dimensi.length) ? req.dimensi.join(', ') : '-';
        document.getElementById('rplSemesterDisplay').innerText = req.semester ? req.semester.toUpperCase() : ''; 
        document.getElementById('rplTahunDisplay').innerText = req.tahun || '';
		
		document.getElementById('rplTempat').innerText = req.tempat || '-';
		document.getElementById('rplRasional').innerText = req.rasional || 'Berdasarkan pengamatan awal peserta didik...';
		document.getElementById('rplDiferensiasi').innerText = data.diferensiasi_layanan || '-';

		const capaian = data.capaian_dan_aspek || {};
		const internalisasi = capaian.internalisasi || {};
		document.getElementById('rplCapaian').innerHTML = `
			<p class="mb-1"><strong>1. Aspek Perkembangan:</strong> ${capaian.aspek_perkembangan || '-'}</p>
			<p class="mb-1"><strong>2. Capaian Layanan:</strong> ${capaian.capaian_layanan || '-'}</p>
			<p class="mb-1"><strong>3. Internalisasi Tujuan:</strong></p>
			<ul class="list-disc ml-5 mt-1">
				<li><strong>Pengenalan:</strong> ${internalisasi.pengenalan || '-'}</li>
				<li><strong>Akomodasi:</strong> ${internalisasi.akomodasi || '-'}</li>
				<li><strong>Tindakan:</strong> ${internalisasi.tindakan || '-'}</li>
			</ul>
		`;
		document.getElementById('rplMetode').innerText = data.metode; document.getElementById('rplMedia').innerText = data.media_alat;
        
        const arka = data.langkah_arka || {};
        // Helper: render 1 tahap ARKA (objek {prinsip, pengalaman_belajar, langkah:[]} ATAU string lama utk backward-compat)
        function renderArkaTahap(tahap, fallbackLabel) {
            if (!tahap) return `<p class="italic text-gray-500">${fallbackLabel} belum tersedia.</p>`;
            if (typeof tahap === 'string') return `<p>${tahap}</p>`; // fallback data lama
            const langkahArr = Array.isArray(tahap.langkah) ? tahap.langkah : [];
            const listHtml = langkahArr.length
                ? `<ol class="list-decimal ml-5 space-y-1.5 mt-2">${langkahArr.map(l => `<li>${String(l).replace(/^\d+[\.\)]\s*/, '')}</li>`).join('')}</ol>`
                : '<p class="italic text-gray-500">Belum ada langkah.</p>';
            return `<div class="mb-1 text-[9.5pt] italic text-gray-700"><strong>Prinsip:</strong> ${tahap.prinsip || '-'} &nbsp;|&nbsp; <strong>Pengalaman Belajar:</strong> ${tahap.pengalaman_belajar || '-'}</div>${listHtml}`;
        }
        document.getElementById('rplArkaA').innerHTML = renderArkaTahap(arka.aktifitas || arka.amati, 'Aktifitas');
        document.getElementById('rplArkaR').innerHTML = `<strong>Refleksi:</strong>${renderArkaTahap(arka.refleksi || arka.rasa, 'Refleksi')}`;
        document.getElementById('rplArkaK').innerHTML = `<strong>Konsep:</strong>${renderArkaTahap(arka.konsep || arka.konseptual || arka.karsa, 'Konsep')}`;
        document.getElementById('rplArkaAct').innerHTML = renderArkaTahap(arka.aplikasi || arka.aktualisasi, 'Aplikasi');

        // 7 Jurus BK Hebat — blok lengkap (nama, definisi, implementasi, manfaat)
        const arrJurus = data.tujuh_jurus_bk && data.tujuh_jurus_bk.length ? data.tujuh_jurus_bk : [{ nama: 'Penguatan Karakter', definisi: 'Penguatan karakter dan kompetensi siswa.', implementasi: '-', manfaat: '-' }];
        document.getElementById('rpl7Jurus').innerHTML = arrJurus.map((j, i) => {
            if (typeof j === 'string') return `<div class="p-3 border-b border-black last:border-b-0"><span class="italic">${j}</span></div>`; // fallback data lama
            return `<div class="p-3 ${i < arrJurus.length - 1 ? 'border-b border-black' : ''}">
                <p class="font-bold mb-1">${i + 1}. ${j.nama || '-'}</p>
                <p class="text-justify"><strong>Definisi:</strong> ${j.definisi || '-'}</p>
                <p class="text-justify mt-1"><strong>Implementasi:</strong> ${j.implementasi || '-'}</p>
                <p class="text-justify mt-1"><strong>Manfaat:</strong> ${j.manfaat || '-'}</p>
            </div>`;
        }).join('');
        
        const materiContainer = document.getElementById('rplMateriContainer');
        if (data.materi_layanan) {
            let html = '';
            data.materi_layanan.forEach((m, i) => {
                html += `<div class="border border-black mb-4 text-[11pt] allow-break" style="page-break-inside: auto;"><div class="bg-gray-200 p-2 font-bold border-b border-black uppercase text-center">${i+1}. ${m.judul}</div><div class="p-6 text-justify leading-relaxed">${m.isi}</div></div>`;
            });
            materiContainer.innerHTML = html;
        } else { materiContainer.innerHTML = '<p class="p-4">Materi tidak tersedia.</p>'; }

        document.getElementById('rplEvalProses').innerHTML = data.evaluasi?.proses?.map(e=>`<li>${e}</li>`).join('')||'';
        document.getElementById('rplEvalHasil').innerHTML = data.evaluasi?.hasil?.map(e=>`<li>${e}</li>`).join('')||'';
        const tindakLanjutData = data.tindak_lanjut || ["Menunggu hasil evaluasi lebih lanjut..."];
        document.getElementById('rplTindakLanjut').innerHTML = tindakLanjutData.map(t => `<li>${t}</li>`).join('');
		document.getElementById('ttdGuru').innerText = req.guruNama; document.getElementById('ttdNipGuru').innerText = SUPERAPP_SAYA(currentUser?.nip);

		const today = new Date(); 
		const tglTandaTangan = req.tanggal ? new Date(req.tanggal).toLocaleDateString('id-ID', {day:'numeric', month:'long', year:'numeric'}) : today.toLocaleDateString('id-ID', {day:'numeric', month:'long', year:'numeric'});
		isiTanggalTtd(document.getElementById('ttdTanggal'), tglTandaTangan);

		const qrData = `VALID:${req.topik}|${req.guruNama}|${today.getTime()}`;
        document.getElementById('qrValidation').src = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(qrData)}`;

        document.getElementById('lkpdTopik').innerText = cleanTopic(req.topik);
        if(data.lkpd) {
            document.getElementById('lkpdPetunjuk').innerText = data.lkpd.petunjuk || "Isi dengan jujur.";
            document.getElementById('lkpdSoalContainer').innerHTML = (data.lkpd.soal||[]).map((s,i) => `<div class="avoid-break"><p class="font-bold mb-2">${i+1}. ${s}</p><div class="dotted-line"></div><div class="dotted-line"></div><div class="dotted-line"></div></div>`).join('');
        }
		
        const tglCetakStr = req.tanggal ? new Date(req.tanggal).toLocaleDateString('id-ID', {day:'numeric', month:'long', year:'numeric'}) : '-';
        document.getElementById('epTopik').innerText = cleanTopic(req.topik);
        document.getElementById('epKelas').innerText = req.kelas;
        document.getElementById('epSemester').innerText = req.semester || '';
        document.getElementById('epTanggal').innerText = tglCetakStr;
        document.getElementById('epObserver').innerText = req.guruNama;
        document.getElementById('epTtdTanggal').innerText = "..........................................";
        document.getElementById('epTtdGuru').innerText = req.guruNama;
        document.getElementById('epTtdNip').innerText = SUPERAPP_SAYA(currentUser?.nip);
        
        const arrProses = data.angket_proses || []; 
        document.getElementById('epTableBody').innerHTML = arrProses.map((item, index) => `<tr><td class="border border-black p-2 text-center">${index + 1}</td><td class="border border-black p-2">${item}</td><td class="border border-black p-2"></td><td class="border border-black p-2"></td><td class="border border-black p-2"></td><td class="border border-black p-2"></td></tr>`).join('');

        document.getElementById('ehTopik').innerText = cleanTopic(req.topik);
        document.getElementById('ehKelas').innerText = req.kelas;
        document.getElementById('ehTtdTanggal').innerText = "..........................................";

        const arrHasil = data.angket_hasil || []; 
        document.getElementById('ehTableBody').innerHTML = arrHasil.map((item, index) => `<tr><td class="border border-black p-2 text-center">${index + 1}</td><td class="border border-black p-2">${item}</td><td class="border border-black p-2"></td><td class="border border-black p-2"></td><td class="border border-black p-2"></td><td class="border border-black p-2"></td></tr>`).join('');
		
        document.getElementById('ansTopik').innerText = cleanTopic(req.topik);
        document.getElementById('ansKelas').innerText = req.kelas;
        document.getElementById('ansSemester').innerText = req.semester || '';
        document.getElementById('ansTanggal').innerText = tglCetakStr;
        document.getElementById('ansTtdTanggal').innerText = "..........................................";
        
        document.getElementById('ansGuru').innerText = req.guruNama;
        document.getElementById('ansNipGuru').innerText = SUPERAPP_SAYA(currentUser?.nip);
        if(schoolData) {
            document.getElementById('ansKepsek').innerText = schoolData.kepsek;
            document.getElementById('ansNipKepsek').innerText = SUPERAPP_KEPSEK(schoolData.nip_kepsek);
        }
    }

    function generateRekap(e) {
        e.preventDefault();
        const start = new Date(document.getElementById('rekapStart').value);
        const end = new Date(document.getElementById('rekapEnd').value);
        const guruFilter = document.getElementById('rekapGuru').value.toLowerCase();
        const keyword = document.getElementById('rekapKeyword').value.toLowerCase();
        
        const filtered = historyCache.filter(item => {
            const date = new Date(item.tanggal);
            const inDate = (!isNaN(start) ? date >= start : true) && (!isNaN(end) ? date <= end : true);
            const inGuru = guruFilter ? item.guru.toLowerCase().includes(guruFilter) : true;
            const inKey = keyword ? item.topik.toLowerCase().includes(keyword) : true;
            return inDate && inGuru && inKey;
        });

        if (schoolData) {
            isiKop('Rekap');


            document.getElementById('ttdKepsekRekap').innerText = schoolData.kepsek;
            document.getElementById('ttdNipKepsekRekap').innerText = SUPERAPP_KEPSEK(schoolData.nip_kepsek);
        }
        document.getElementById('rekapPeriode').innerText = (isNaN(start) ? 'Awal' : start.toLocaleDateString('id-ID')) + ' s.d ' + (isNaN(end) ? 'Sekarang' : end.toLocaleDateString('id-ID'));
        document.getElementById('rekapTotal').innerText = filtered.length + ' Layanan';
        
        const tbody = document.getElementById('rekapTableBody'); tbody.innerHTML = '';
        if (filtered.length === 0) { tbody.innerHTML = '<tr><td colspan="6" class="p-4 text-center border border-black">Tidak ada data.</td></tr>'; } 
        else {
            filtered.forEach((item, index) => {
                const dataRPL = typeof item.json === 'string' ? JSON.parse(item.json) : item.json;
                tbody.innerHTML += `<tr><td class="border border-black p-2 text-center">${index + 1}</td><td class="border border-black p-2 text-center">${new Date(item.tanggal).toLocaleDateString('id-ID')}</td><td class="border border-black p-2">${cleanTopic(item.topik)}</td><td class="border border-black p-2 text-center">${item.kelas}</td><td class="border border-black p-2 text-center">${dataRPL.durasi||'-'}</td><td class="border border-black p-2">${item.guru}</td></tr>`;
            });
        }
        document.getElementById('ttdGuruRekap').innerText = currentUser.nama; document.getElementById('ttdNipGuruRekap').innerText = SUPERAPP_SAYA(currentUser.nip);
        isiTanggalTtd(document.getElementById('ttdTanggalRekap'), new Date().toLocaleDateString('id-ID', {day:'numeric', month:'long', year:'numeric'}));

        switchView('view-rekap-result'); showToast('Laporan Rekap Siap Dicetak');
    }

    async function loadHistory() {
        switchView('view-history'); 
        document.getElementById('historyTableBody').innerHTML=''; 
        document.getElementById('historyLoading').classList.remove('hidden');
        document.getElementById('searchHistory').value = ''; // Reset search
        
        const res = await callApi('getHistory'); 
        document.getElementById('historyLoading').classList.add('hidden');
        
        if(res.status==='success') {
            historyCache = res.data; 
            filteredHistory = [...historyCache];
            currentPage = 1;
            renderHistoryTable();
        }
    }

    function renderHistoryTable() {
	  const tbody = document.getElementById('historyTableBody');
	  tbody.innerHTML = '';

	  if (!filteredHistory.length) {
		tbody.innerHTML = `
		  <div style="padding:4rem 1rem;text-align:center;color:#94a3b8;border:2px dashed #e2e8f0;border-radius:1rem;margin:1rem;">
			<i class="fas fa-folder-open" style="font-size:2rem;display:block;margin-bottom:0.5rem;opacity:0.5;"></i>
			Tidak ada data ditemukan.
		  </div>`;
		document.getElementById('paginationInfo').innerText = "0 data";
		return;
	  }

	  const totalPages = Math.ceil(filteredHistory.length / itemsPerPage);
	  if (currentPage > totalPages) currentPage = totalPages;
	  if (currentPage < 1) currentPage = 1;
	  const startIdx = (currentPage - 1) * itemsPerPage;
	  const endIdx   = startIdx + itemsPerPage;
	  const pageData = filteredHistory.slice(startIdx, endIdx);

	  const bidangConfig = {
		'Pribadi': { icon:'fa-heart',        bg:'#ede9fe', color:'#7c3aed' },
		'Sosial':  { icon:'fa-people-group', bg:'#fce7f3', color:'#db2777' },
		'Belajar': { icon:'fa-book-open',    bg:'#fef3c7', color:'#d97706' },
		'Karir':   { icon:'fa-briefcase',    bg:'#d1fae5', color:'#059669' },
	  };
	  const defCfg = { icon:'fa-file-lines', bg:'#e0e7ff', color:'#6366f1' };

	  // ── LAPTOP: tabel lengkap dengan header ──
	  let html = `
	  <div class="doclist-wrap">

		<!-- HEADER ROW — hanya tampil di laptop -->
      <div class="doclist-row" style="background:#f8fafc;border-bottom:2px solid #e2e8f0;display:none;" id="docHeaderRow">
        <div style="width:3.8rem;flex-shrink:0;"></div>
        <div style="flex:1;min-width:0;">
          <span class="doc-header-text">Topik Layanan</span>
        </div>
        <div class="doc-cols-desktop" style="display:flex;align-items:center;gap:0;flex-shrink:0;">
          <div style="width:70px;text-align:center;">
            <span class="doc-header-text">Kelas</span>
          </div>
          <div style="width:150px;padding-left:8px;">
            <span class="doc-header-text">Guru BK</span>
          </div>
          <div style="width:110px;padding-left:8px;">
            <span class="doc-header-text">Tanggal</span>
          </div>
          <div style="width:70px;text-align:center;">
            <span class="doc-header-text">Bidang</span>
          </div>
        </div>
        <div style="width:120px;flex-shrink:0;"></div>
      </div>`;

	  pageData.forEach((item, index) => {
		const originalIndex = historyCache.findIndex(x => x.id === item.id);
		const dataRPL = typeof item.json === 'string' ? JSON.parse(item.json) : item.json;
		const bidang  = dataRPL.bidang || 'Pribadi';
		const cfg     = bidangConfig[bidang] || defCfg;
		const date    = new Date(item.tanggal).toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'});
		const topic   = cleanTopic(item.topik);
		const num     = startIdx + index + 1;

		html += `
		<div class="doclist-row" style="flex-wrap:wrap;">

		  <!-- Nomor + Icon -->
		  <div style="width:3.8rem;flex-shrink:0;display:flex;align-items:center;gap:6px;">
			<span style="font-size:11px;font-weight:700;color:#cbd5e1;width:16px;text-align:right;">${num}</span>
			<div class="doc-icon" style="background:${cfg.bg};color:${cfg.color};">
			  <i class="fas ${cfg.icon}"></i>
			</div>
		  </div>

		  <!-- TOPIK — selalu ada di semua layar -->
		  <div style="flex:1;min-width:120px;">
			<span class="doc-title-text" title="${topic}">${topic}</span>
			<!-- Sub-info di HP saja -->
			<div class="doc-sub-mobile">
			  <span class="doc-meta-text"><i class="fas fa-users" style="margin-right:3px;opacity:.6;"></i>${item.kelas}</span>
			  <span style="color:#cbd5e1;margin:0 4px;">•</span>
			  <span class="doc-meta-text"><i class="fas fa-user-tie" style="margin-right:3px;opacity:.6;"></i>${item.guru}</span>
			  <span style="color:#cbd5e1;margin:0 4px;">•</span>
			  <span class="doc-meta-text">${date}</span>
			  <span style="margin-left:6px;font-size:10px;font-weight:700;padding:1px 7px;border-radius:999px;background:${cfg.bg};color:${cfg.color};">${bidang}</span>
			</div>
		  </div>

		  <!-- META KOLOM — laptop saja -->
		  <div class="doc-cols-desktop" style="display:flex;align-items:center;gap:0;flex-shrink:0;">
			<div style="width:70px;text-align:center;">
			  <span class="doc-meta-text">${item.kelas}</span>
			</div>
			<div style="width:150px;padding-left:8px;overflow:hidden;">
			  <span class="doc-meta-text">${item.guru}</span>
			</div>
			<div style="width:110px;padding-left:8px;">
			  <span class="doc-meta-text">${date}</span>
			</div>
			<div style="width:70px;text-align:center;">
			  <span style="font-size:10px;font-weight:700;padding:2px 8px;border-radius:999px;background:${cfg.bg};color:${cfg.color};">${bidang}</span>
			</div>
		  </div>

		  <!-- TOMBOL — selalu tampil -->
		  <div class="doc-btn-wrap" style="flex-shrink:0;display:flex;gap:6px;align-items:center;">
			<button class="btn-open" onclick="openReuseModal(${originalIndex})">
			  <i class="fas fa-folder-open" style="margin-right:4px;"></i>Buka
			</button>
			<button class="btn-del" onclick="confirmDelete('${item.id}','${item.guru}')">
			  <i class="fas fa-trash-alt"></i>
			</button>
		  </div>

		</div>`;
	  });

	  html += '</div>';
	  tbody.innerHTML = html;

	  // Tampilkan header & sembunyikan sub-mobile berdasarkan lebar layar
	  applyDoclistLayout();

	  document.getElementById('paginationInfo').innerText =
		`Menampilkan ${startIdx+1}–${Math.min(endIdx, filteredHistory.length)} dari ${filteredHistory.length} data`;
	}

	function applyDoclistLayout() {
	  const isDesktop = window.innerWidth >= 768;
	  const header = document.getElementById('docHeaderRow');
	  if (header) header.style.display = isDesktop ? 'flex' : 'none';

	  document.querySelectorAll('.doc-cols-desktop').forEach(el => {
		el.style.display = isDesktop ? 'flex' : 'none';
	  });
	  document.querySelectorAll('.doc-sub-mobile').forEach(el => {
		el.style.display = isDesktop ? 'none' : 'flex';
		el.style.flexWrap = 'wrap';
		el.style.alignItems = 'center';
		el.style.marginTop = '3px';
	  });
	  document.querySelectorAll('.doc-btn-wrap').forEach(el => {
		if (!isDesktop) {
		  el.style.width = '100%';
		  el.style.marginTop = '8px';
		  el.style.paddingLeft = '3.8rem';
		} else {
		  el.style.width = '120px';
		  el.style.justifyContent = 'flex-end';
		  el.style.marginTop = '0';
		  el.style.paddingLeft = '0';
		}
	  });
	}

	// Jalankan ulang saat resize
	window.addEventListener('resize', applyDoclistLayout);

    function filterHistory(keyword) {
        keyword = keyword.toLowerCase();
        filteredHistory = historyCache.filter(item => 
            item.topik.toLowerCase().includes(keyword) || 
            item.kelas.toLowerCase().includes(keyword) || 
            item.guru.toLowerCase().includes(keyword)
        );
        currentPage = 1;
        renderHistoryTable();
    }

    function changePage(delta) {
        const totalPages = Math.ceil(filteredHistory.length / itemsPerPage);
        if(currentPage + delta > 0 && currentPage + delta <= totalPages) {
            currentPage += delta;
            renderHistoryTable();
        }
    }

    function confirmDelete(id_rpl, namaPembuat) {
        if(namaPembuat !== currentUser.nama) {
            Swal.fire({ title: 'Akses Ditolak!', text: 'Anda hanya diizinkan menghapus dokumen hasil karya Anda sendiri.', icon: 'error', confirmButtonColor: '#ef4444', customClass: { popup: 'rounded-3xl' } });
            return;
        }
        
        Swal.fire({
            title: 'Hapus Dokumen?', text: 'Data RPLBK ini akan dihapus secara permanen dari server.', icon: 'warning',
            showCancelButton: true, confirmButtonColor: '#ef4444', cancelButtonColor: '#94a3b8',
            confirmButtonText: '<i class="fas fa-trash mr-1"></i> Ya, Hapus!', cancelButtonText: 'Batal', customClass: { popup: 'rounded-[2rem]' }
        }).then(async (result) => {
            if (result.isConfirmed) {
                Swal.fire({ title: 'Menghapus Data...', text: 'Mohon tunggu sebentar', allowOutsideClick: false, didOpen: () => { Swal.showLoading() } });
                const res = await callApi('deleteRPLBK', { id: id_rpl });
                if(res.status === 'success') {
                    Swal.fire({ title: 'Terhapus!', text: 'Dokumen berhasil dihapus dari database.', icon: 'success', customClass: { popup: 'rounded-3xl' } });
                    loadHistory(); // Reload table
                    loadDashboardStats(); // Update dashboard leaderboards
                } else {
                    Swal.fire({ title: 'Gagal', text: res.message, icon: 'error' });
                }
            }
        });
    }

    function openReuseModal(index) {
        const item = historyCache[index];
        const dataRPL = typeof item.json === 'string' ? JSON.parse(item.json) : item.json;
        document.getElementById('reuseIndex').value = index;
        
        const thRPL = dataRPL.tahun || item.tahun || (window.SUPERAPP_IDENTITAS || {}).tahun || "";
        const elTh = document.getElementById('reuseTahun');
        if (thRPL && ![...elTh.options].some(o => o.value === thRPL)) elTh.add(new Option(thRPL, thRPL));
        elTh.value = thRPL;
        document.getElementById('reuseSemester').value = dataRPL.semester || item.semester || "Ganjil";
        document.getElementById('reuseKelas').value = item.kelas || "";
        document.getElementById('reuseDurasi').value = dataRPL.durasi || item.durasi || "1 x 40 Menit";
		document.getElementById('reuseTempat').value = dataRPL.tempat || item.tempat || "Ruang Kelas";
		document.getElementById('reuseRasional').value = dataRPL.rasional || item.rasional || "";
        
        document.getElementById('reuseJenis').value = dataRPL.jenis || "Layanan Klasikal";
        document.getElementById('reuseBidang').value = dataRPL.bidang || "Pribadi";
        document.getElementById('reuseKomponen').value = dataRPL.komponen || "Layanan Dasar";
        
        document.getElementById('reuseTanggal').value = dataRPL.tanggal || "";
        document.getElementById('reuseJam').value = dataRPL.jam || "";
        
        const savedDimensi = dataRPL.dimensi || (item.dimensi ? item.dimensi.split(', ') : []);
        document.querySelectorAll('input[name="reuseDimensi"]').forEach(cb => { cb.checked = savedDimensi.includes(cb.value); });

        document.getElementById('reuseModal').classList.remove('hidden');
    }

    function submitReuse(e) {
        e.preventDefault();
        const index = document.getElementById('reuseIndex').value;
        const item = historyCache[index];
        const dataRPL = typeof item.json === 'string' ? JSON.parse(item.json) : item.json;
        const newDimensi = []; document.querySelectorAll('input[name="reuseDimensi"]:checked').forEach(cb => newDimensi.push(cb.value));
        const reqData = {
            topik: item.topik, 
            kelas: document.getElementById('reuseKelas').value,
			tempat: document.getElementById('reuseTempat').value,
			rasional: document.getElementById('reuseRasional').value,
            semester: document.getElementById('reuseSemester').value,
            tahun: document.getElementById('reuseTahun').value, 
            durasi: document.getElementById('reuseDurasi').value,
            jenis: document.getElementById('reuseJenis').value, 
            bidang: document.getElementById('reuseBidang').value,
            komponen: document.getElementById('reuseKomponen').value, 
            tanggal: document.getElementById('reuseTanggal').value,
            jam: document.getElementById('reuseJam').value, 
            dimensi: newDimensi.length > 0 ? newDimensi : ["-"], 
            guruNama: currentUser.nama
        };
        renderRPL(reqData, dataRPL); closeReuseModal(); switchView('view-result'); showToast('Data diperbarui & Siap Cetak');
    }
	
	// --- ENGINE JAM REAL-TIME & TAHUN BERJALAN OTOMATIS ---
    function jalankanMesinWaktu() {
        // Set tahun berjalan di footer otomatis
        const footerYear = document.getElementById('currentYear');
        if(footerYear) footerYear.innerText = new Date().getFullYear();
        
        // Update Tanggal & Jam setiap 1 detik
        setInterval(() => {
            const sekarang = new Date();
            const opsiTanggal = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
            const teksTanggal = sekarang.toLocaleDateString('id-ID', opsiTanggal);
            const teksJam = sekarang.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            
            const wadahWaktu = document.getElementById('clockDateTime');
            if (wadahWaktu) wadahWaktu.innerText = `${teksTanggal} | ${teksJam} WITA`;
        }, 1000);
    }
    
    // Pemicu otomatis saat sistem aplikasi siap
    window.addEventListener('DOMContentLoaded', jalankanMesinWaktu);

// ===== Tambahan: cache di perangkat (per guru) + Refresh + hapus banyak =====
let paksaMuat = false, modePilih = false;
const dipilih = new Set();
const kunciCache = () => 'pbk_klasik_' + (currentUser ? currentUser.nama : '');
function bacaCache() { try { const c = JSON.parse(localStorage.getItem(kunciCache())); return c && Array.isArray(c.data) ? c : null; } catch (e) { return null; } }
function simpanCache(data, waktu) { try { localStorage.setItem(kunciCache(), JSON.stringify({ data, waktu })); } catch (e) {} }
function buangCache() { try { localStorage.removeItem(kunciCache()); } catch (e) {} }
function hapusSemuaCache() { try { Object.keys(localStorage).filter(k => k.startsWith('pbk_')).forEach(k => localStorage.removeItem(k)); } catch (e) {} }

const asliCallApi = callApi;
callApi = async function (action, p = {}) {
    if (action === 'getHistory' && !paksaMuat) { const c = bacaCache(); if (c) return { status: 'success', data: c.data }; }
    const res = await asliCallApi(action, p);
    if (res && res.status === 'success') {
        const c = bacaCache();
        if (action === 'getHistory') simpanCache(res.data, Date.now());
        else if (action === 'generateRPLBK') buangCache(); // dokumen baru: ambil ulang saat daftar dibuka
        else if (c && action === 'deleteRPLBK') simpanCache(c.data.filter(x => x.id !== p.id), c.waktu);
        else if (c && action === 'deleteBanyakRPLBK') simpanCache(c.data.filter(x => !res.ids.includes(x.id)), c.waktu);
    }
    return res;
};

function pasangBarAksi() {
    if (document.getElementById('barAksi')) return;
    const kartu = document.getElementById('historyTableBody').closest('.glass-card');
    const tombol = 'class="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-600 dark:text-slate-300"';
    kartu.insertAdjacentHTML('beforebegin', `<div id="barAksi" class="flex flex-wrap items-center gap-2 mb-3 no-print">
        <button type="button" id="btnSegar" ${tombol}>⟳ Refresh</button><small id="waktuData" class="text-slate-400"></small><span style="flex:1"></span>
        <button type="button" id="btnMode" ${tombol}>☑ Pilih</button><button type="button" id="btnSemua" ${tombol}>Pilih semua di halaman ini</button>
        <button type="button" id="btnHapusPilih" class="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-bold"></button></div>`);
    document.getElementById('btnSegar').onclick = async () => { paksaMuat = true; dipilih.clear(); try { await loadHistory(); } finally { paksaMuat = false; } };
    document.getElementById('btnMode').onclick = () => { modePilih = !modePilih; dipilih.clear(); renderHistoryTable(); };
    document.getElementById('btnSemua').onclick = () => document.querySelectorAll('#historyTableBody .cek-rpl:not(:disabled)').forEach(c => { if (!c.checked) c.click(); });
    document.getElementById('btnHapusPilih').onclick = hapusTerpilih;
}

function perbaruiBar() {
    const c = bacaCache(), hapus = document.getElementById('btnHapusPilih');
    document.getElementById('waktuData').innerText = c ? 'Diperbarui ' + new Date(c.waktu).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
    document.getElementById('btnMode').innerText = modePilih ? 'Batal' : '☑ Pilih';
    document.getElementById('btnSemua').style.display = hapus.style.display = modePilih ? '' : 'none';
    hapus.innerText = `Hapus (${dipilih.size})`; hapus.disabled = !dipilih.size; hapus.style.opacity = dipilih.size ? 1 : .5;
}

const asliRender = renderHistoryTable;
renderHistoryTable = function () {
    pasangBarAksi();
    asliRender();
    if (modePilih) {
        const mulai = (currentPage - 1) * itemsPerPage;
        document.querySelectorAll('#historyTableBody .doclist-row:not(#docHeaderRow)').forEach((baris, i) => {
            const item = filteredHistory[mulai + i];
            const c = document.createElement('input');
            c.type = 'checkbox'; c.className = 'cek-rpl';
            c.style.cssText = 'width:20px;height:20px;margin-right:8px;align-self:center;flex-shrink:0';
            c.disabled = item.guru !== currentUser.nama; // hanya dokumen sendiri
            c.title = c.disabled ? 'Dokumen guru lain' : 'Pilih dokumen';
            c.checked = dipilih.has(item.id);
            c.onchange = () => { c.checked ? dipilih.add(item.id) : dipilih.delete(item.id); perbaruiBar(); };
            baris.prepend(c);
        });
    }
    perbaruiBar();
};

async function hapusTerpilih() {
    const terpilih = historyCache.filter(x => dipilih.has(x.id));
    if (!terpilih.length) return;
    const aman = t => String(t).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
    const k = await Swal.fire({ title: `Hapus ${terpilih.length} dokumen?`, icon: 'warning', showCancelButton: true, confirmButtonColor: '#ef4444', confirmButtonText: 'Ya, Hapus!', cancelButtonText: 'Batal', focusCancel: true,
        html: `<div style="max-height:180px;overflow:auto;text-align:left"><ol>${terpilih.map(x => `<li>${aman(cleanTopic(x.topik))}</li>`).join('')}</ol></div><p>Dokumen yang dihapus tidak bisa dikembalikan.</p>` });
    if (!k.isConfirmed) return;
    Swal.fire({ title: 'Menghapus Data...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    const res = await callApi('deleteBanyakRPLBK', { ids: terpilih.map(x => x.id) });
    if (res.status !== 'success') return Swal.fire({ title: 'Gagal', text: res.message, icon: 'error' });
    modePilih = false; dipilih.clear();
    await loadHistory(); loadDashboardStats();
    Swal.fire({ title: 'Terhapus!', text: res.ids.length + ' dokumen berhasil dihapus.', icon: 'success' });
}