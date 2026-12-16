const API_URL = SUPERAPP_CONFIG.fn("aum-api");
        const API_KEY = "SobatBK16_Secret";

        const KAMUS_AUM = {
            "PRB-01":"Jasmani dan Kesehatan","PRB-02":"Kondisi Psikologis","PRB-03":"Agama dan Spiritual",
            "SOS-01":"Pergaulan Sosial","SOS-02":"Hubungan Keluarga","SOS-03":"Etika Digital",
            "BLJ-01":"Prestasi dan Akademik","BLJ-02":"Kebiasaan dan Motivasi Belajar","BLJ-03":"Literasi dan Cara Belajar",
            "KAR-01":"Eksplorasi Karir","KAR-02":"Perencanaan Masa depan","KAR-03":"Kemandirian dan Keputusan"
        };

        let dbTokens=[],dbSiswa=[],dbSoal=[],dbProgram=[],dbHasil=[],dbSekolah={},dbTahun=[],dbTingkat=[];
        let sessionToken=null,sessionSiswa=null,curSoal=[],curIdx=0,ansMap={};
        let chartInstance=null;
        let chartPartisipasiInstance=null;

        window.onload = () => { initApp(); };

        // ============================================================
        // UTIL: Cetak Alamat Sekolah (dukung 1 ATAU 2 baris)
        // Data induk Alamat sekolah (dbSekolah.Alamat) boleh diisi 1 baris
        // biasa, atau 2 baris dipisah Enter (\n) langsung dari form
        // Pengaturan > Data Sekolah -- fungsi ini otomatis menyesuaikan,
        // tidak perlu ubah data ke format khusus apa pun.
        //
        // @returns {number} extraY -- tinggi tambahan (mm) kalau alamat
        //   ternyata 2 baris (0 kalau cuma 1 baris). WAJIB ditambahkan ke
        //   semua koordinat Y setelah alamat (garis kop, judul, tabel)
        //   supaya tidak tumpang tindih saat alamat 2 baris.
        // ============================================================
        function cetakAlamatSekolah(doc, alamat, x, y, opsi = {}) {
            const { align = 'center', tinggiBaris = 4.5, geser = 0 } = opsi;
            const baris = [alamat || '', (window.SUPERAPP_IDENTITAS || {}).alamat2 || ''].join('\n').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
            if (baris.length === 0) baris.push('');
            baris.forEach((teks, i) => doc.text(teks, x, y + (i * tinggiBaris), { align }));
            return (baris.length - 1) * tinggiBaris + geser;
        }

        function loadShow(msg="Menyinkronkan Server...") {
            document.getElementById('loading-text').innerText = msg;
            document.getElementById('loading-overlay').style.display = 'flex';
        }
        function loadHide() { document.getElementById('loading-overlay').style.display = 'none'; }

        function togglePass(id, icon) {
            let el = document.getElementById(id);
            if(el.type==="password"){ el.type="text"; icon.classList.replace('fa-eye','fa-eye-slash'); icon.style.color="var(--gold-400)"; }
            else { el.type="password"; icon.classList.replace('fa-eye-slash','fa-eye'); icon.style.color=""; }
        }

        function switchView(id) {
            document.querySelectorAll('.view-section').forEach(el=>el.classList.remove('active'));
            document.getElementById(id).classList.add('active');
            document.getElementById('btnLogout').style.display = id==='view-login'?'none':'block';
        }

        function gantiTabLogin(target) {
            ['Siswa','Guru'].forEach(t=>{
                document.getElementById('tabBtn'+t).classList.remove('active');
                document.getElementById('tab-'+t.toLowerCase()).classList.remove('active');
            });
            document.getElementById('tabBtn'+(target==='siswa'?'Siswa':'Guru')).classList.add('active');
            document.getElementById('tab-'+target).classList.add('active');
        }

        async function fetchAPI(action, payload=null) {
            let url=`${API_URL}?api_key=${API_KEY}&action=${action}`;
            let opts={method: payload?'POST':'GET'};
            if(payload){opts.headers={'Content-Type':'text/plain;charset=utf-8'};opts.body=JSON.stringify(payload);}
            const res=await fetch(url,opts);
            if(!res.ok) throw new Error("Jaringan bermasalah.");
            const result=await res.json();
            if(result.status!==200) throw new Error(result.message);
            return result;
        }

        async function initApp() {
            try {
                loadShow("Memuat Sistem Pusat...");
                sessionStorage.removeItem("token_aum-api");
                const res=await fetchAPI("read&sheet=Token Kelas");
                dbTokens=res.data||[];
                let sel=document.getElementById('loginKelasSiswa');
                sel.innerHTML='<option value="">— Pilih Kelas —</option>';
                [...new Set(dbTokens.filter(t=>t.Status==="Aktif").map(t=>t.Nama_Kelas))].forEach(k=>sel.innerHTML+=`<option value="${k}">Kelas ${k}</option>`);
                loadHide();
            } catch(e){ loadHide(); Swal.fire('Error','Gagal memuat konfigurasi awal.','error'); }
        }

        function resetSiswaForm() {
            document.getElementById('loginTokenSiswa').value="";
            document.getElementById('containerNamaSiswa').style.display='none';
            document.getElementById('btnMasukUjian').disabled=true;
        }

        async function verifikasiTokenReal() {
            const kls=document.getElementById('loginKelasSiswa').value;
            const tkn=document.getElementById('loginTokenSiswa').value.trim().toUpperCase();
            if(!kls||!tkn) return Swal.fire('Perhatian','Isi kelas dan token.','warning');
            sessionStorage.setItem("token_aum-api",tkn);
            dbTokens=(await fetchAPI("read&sheet=Token Kelas")).data||[];
            sessionToken=dbTokens.find(t=>t.Nama_Kelas===kls&&t.Token===tkn&&t.Status==="Aktif");
            if(!sessionToken) return Swal.fire('Ditolak','Token kelas salah atau kadaluarsa.','error');
            try {
                loadShow("Menarik Data Siswa...");
                const [rSis,rHas]=await Promise.all([fetchAPI("read&sheet=Siswa"),fetchAPI("read&sheet=Hasil Skoring")]);
                dbSiswa=rSis.data||[]; dbHasil=rHas.data||[];
                const filter=dbSiswa.filter(s=>s.Kelas===kls&&s.ID_Tingkat===sessionToken.ID_Tingkat);
                let sel=document.getElementById('loginNamaSiswa');
                sel.innerHTML='<option value="">— Pilih Nama —</option>';
                filter.forEach(s=>{
                    let sdh=dbHasil.some(h=>h.ID_Siswa===s.ID_Siswa&&h.ID_Tahun===sessionToken.ID_Tahun);
                    sel.innerHTML+=`<option value="${s.ID_Siswa}" ${sdh?'disabled':''}>${s.Nama_Siswa} ${sdh?'(Selesai)':''}</option>`;
                });
                document.getElementById('containerNamaSiswa').style.display='block';
                document.getElementById('btnMasukUjian').disabled=false;
                loadHide();
            } catch(e){ loadHide(); Swal.fire('Error','Gagal menarik data siswa.','error'); }
        }

        function prosesLoginSiswa() {
            const idS=document.getElementById('loginNamaSiswa').value; if(!idS) return;
            sessionSiswa=dbSiswa.find(s=>s.ID_Siswa===idS);
            document.getElementById('dashNamaSiswa').innerText=sessionSiswa.Nama_Siswa;
            document.getElementById('dashMetaSiswa').innerText=`Kelas: ${sessionSiswa.Kelas}`;
			// Menggunakan ikon avatar pelajar universal (netral)
			document.getElementById('siswaAvatar').src = "https://cdn-icons-png.flaticon.com/512/3177/3177440.png";
            document.getElementById('cbtButtonArea').innerHTML = `
                <button class="btn-primary-gold" style="max-width:280px;margin:0 auto;" onclick="mulaiUjianCBT()">
                    <i class="fas fa-play-circle"></i> Buka Lembar Soal
                </button>
                <button class="btn-secondary-glass" onclick="bukaModalPanduan()">
                    <i class="fas fa-book-open"></i> Tentang Tes & Cara Mengisi
                </button>
            `;
            switchView('view-dashboard-siswa');
        }

        async function mulaiUjianCBT() {
            try {
                loadShow("Menyiapkan Instrumen...");
                const rSoal = await fetchAPI("read&sheet=Bank Soal");
                let soalAsli = (rSoal.data || []).filter(s => s.ID_Tingkat === sessionSiswa.ID_Tingkat);
                
                if(soalAsli.length === 0) throw new Error("Bank soal kosong.");

                // 1. SISIPKAN KTP ASLI (Nomor Urut Database) SEBELUM DIACAK
                soalAsli = soalAsli.map((s, idx) => ({ ...s, Original_Index: idx + 1 }));

                // 2. ACAK SOAL (Logika Fisher-Yates Shuffle agar soal melompat-lompat di layar)
                for (let i = soalAsli.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1));
                    [soalAsli[i], soalAsli[j]] = [soalAsli[j], soalAsli[i]];
                }

                // 3. Masukkan soal yang sudah diacak ke variabel utama
                curSoal = soalAsli;
                curIdx = 0; 
                ansMap = {};

                const keyStorage = `SOBATBK_DRAFT_${sessionSiswa.ID_Siswa}`;
                const savedData = localStorage.getItem(keyStorage);
                if(savedData) ansMap = JSON.parse(savedData);

                document.getElementById('cbtHeaderNama').innerText = sessionSiswa.Nama_Siswa;
                document.getElementById('cbtHeaderMeta').innerText = `Kelas: ${sessionSiswa.Kelas}`;
                
                renderPalette(); 
                renderSoal(); 
                loadHide(); 
                switchView('view-cbt');

                if(savedData) Swal.fire({toast:true, position:'top-end', icon:'info', title:'Draft jawaban Anda dipulihkan', showConfirmButton:false, timer:3000});
            } catch(e) { 
                loadHide(); 
                Swal.fire('Error', e.message, 'error'); 
            }
        }

        function renderPalette() {
            let p=document.getElementById('paletteContainer'); p.innerHTML="";
            curSoal.forEach((_,i)=>{ p.innerHTML+=`<div class="palette-btn" id="pal-${i}" onclick="lompatSoal(${i})">${i+1}</div>`; });
        }

        function updateProgressBar() {
            const pct = curSoal.length > 0 ? Math.round((Object.keys(ansMap).length / curSoal.length) * 100) : 0;
            document.getElementById('cbtProgressFill').style.width = pct + '%';
        }

        function renderSoal() {
            let s=curSoal[curIdx];
            document.getElementById('cbtNoLabel').innerText=curIdx+1;
            document.getElementById('cbtProgressLabel').innerText=`Progres: ${Object.keys(ansMap).length} / ${curSoal.length}`;
            document.getElementById('cbtQuestionText').innerText=s.Teks_Soal;
            document.getElementById('opsiYa').checked=false;
            document.getElementById('opsiTidak').checked=false;
            if(ansMap[s.ID_Soal]){
                if(ansMap[s.ID_Soal]==="Ya") document.getElementById('opsiYa').checked=true;
                else if(ansMap[s.ID_Soal]==="Tidak") document.getElementById('opsiTidak').checked=true;
            }
            document.querySelectorAll('.palette-btn').forEach((e,i)=>{
                e.classList.remove('active');
                if(ansMap[curSoal[i].ID_Soal]) e.classList.add('answered');
                else e.classList.remove('answered');
            });
            document.getElementById(`pal-${curIdx}`).classList.add('active');
            document.getElementById('btnPrev').style.visibility=curIdx===0?'hidden':'visible';
            const isLast=curIdx===(curSoal.length-1);
            document.getElementById('btnNext').style.display=isLast?'none':'flex';
            document.getElementById('btnSubmitUjian').style.display=isLast?'flex':'none';
            updateProgressBar();
        }

        function simpanJawaban() {
            const soalAktif=curSoal[curIdx];
            const pilihan=document.querySelector('input[name="jawaban"]:checked').value;
            ansMap[soalAktif.ID_Soal]=pilihan;
            const keyStorage=`SOBATBK_DRAFT_${sessionSiswa.ID_Siswa}`;
            localStorage.setItem(keyStorage,JSON.stringify(ansMap));
            document.getElementById(`pal-${curIdx}`).classList.add('answered');
            document.getElementById('cbtProgressLabel').innerText=`Progres: ${Object.keys(ansMap).length} / ${curSoal.length}`;
            updateProgressBar();
        }

        function navigasiSoal(step){ curIdx+=step; renderSoal(); }
        function lompatSoal(idx){ curIdx=idx; renderSoal(); }

        async function kunciDanKirim() {
			if(Object.keys(ansMap).length < curSoal.length){
				return Swal.fire('Belum Selesai', 'Anda wajib menjawab seluruh soal sebelum mengirim. Cek palet nomor yang masih kosong.', 'warning');
			}
			
			Swal.fire({
				title: 'Kunci Jawaban?',
				icon: 'question',
				text: 'Jawaban akan disimpan permanen.',
				showCancelButton: true,
				confirmButtonText: 'Kirim Permanen'
			}).then(async(res) => {
				if(res.isConfirmed){
					try {
						loadShow("Mengirim Data...");
						
						let ttl = {}, yes = {}, butirYa = {};
						
						// --- KUNCI KONSEP 1: Gunakan Original_Index (KTP Asli), bukan posisi index layar ---
						curSoal.forEach((s) => {
							let nomorUrutSoal = s.Original_Index; // Mengambil nomor urut asli dari database
							ttl[s.ID_Bidang_Tes] = (ttl[s.ID_Bidang_Tes] || 0) + 1;
							
							if(ansMap[s.ID_Soal] === "Ya") {
								yes[s.ID_Bidang_Tes] = (yes[s.ID_Bidang_Tes] || 0) + 1;
								if(!butirYa[s.ID_Bidang_Tes]) butirYa[s.ID_Bidang_Tes] = [];
								butirYa[s.ID_Bidang_Tes].push(nomorUrutSoal);
							}
						});
						
						// Merangking prioritas masalah
						let rank = Object.keys(ttl).map(k => ({
							kode: k, 
							bidang: KAMUS_AUM[k] || k, 
							pct: Math.round(((yes[k] || 0) / ttl[k]) * 100), 
							skor: yes[k] || 0,
							item_ya: butirYa[k] || [] 
						})).sort((a,b) => b.pct - a.pct);
						
						let t3 = rank.slice(0,3);
						let b3 = rank.slice(-3).reverse();
						
						const payload = {
							sheet: "Hasil Skoring",
							log_jawaban: {
								ID_Tahun: sessionToken.ID_Tahun,
								ID_Tingkat: sessionSiswa.ID_Tingkat,
								ID_Siswa: sessionSiswa.ID_Siswa,
								Data_Jawaban: JSON.stringify(ansMap)
							},
							hasil_skoring: {
								ID_Siswa: sessionSiswa.ID_Siswa,
								ID_Tahun: sessionToken.ID_Tahun,
								ID_Tingkat: sessionSiswa.ID_Tingkat,
								Skor_Akhir: JSON.stringify({ seluruh: rank, top3: t3, bot3: b3 }), 
								Rekomendasi: "Tersimpan Terpusat"
							}
						};
						
						await fetchAPI("submit_ujian", payload);
						localStorage.removeItem(`SOBATBK_DRAFT_${sessionSiswa.ID_Siswa}`);
						loadHide();
						
						Swal.fire({icon:'success', title:'Selesai', text:'Data sukses tersimpan di server.', allowOutsideClick:false});
						
                        // Mengunci tombol agar tidak bisa ujian lagi, tapi tetap di Dashboard Siswa
                        document.getElementById('cbtButtonArea').innerHTML = `<div style="background:rgba(16,185,129,0.1);border:1px solid var(--green-500);border-radius:12px;padding:16px 24px;color:#047857;font-weight:700;display:flex;align-items:center;justify-content:center;gap:10px;"><i class="fas fa-lock"></i> Tes Selesai. Terima kasih atas partisipasi Anda.</div>`;
						switchView('view-dashboard-siswa');
						
					} catch(e) { 
						loadHide(); 
						Swal.fire('Gagal Menyimpan', e.message, 'error'); 
					}
				}
			});
		}

        async function prosesLoginGuru() {
            let u=document.getElementById('loginUserGuru').value.trim();
            let p=document.getElementById('loginPassGuru').value.trim();
            if(!u||!p) return Swal.fire('Info','Kredensial kosong.','warning');
            try {
                loadShow("Otorisasi Akses Admin...");
                // Password dicek di SERVER (hash) SEBELUM data apa pun diunduh.
                const rLogin=await fetchAPI("login_guru",{username:u,password:p});
                const [rGuru,rHas,rSek,rSis,rTok,rThn,rTkt,rProg]=await Promise.all([fetchAPI("read&sheet=Guru"),fetchAPI("read&sheet=Hasil Skoring"),fetchAPI("read&sheet=Sekolah"),fetchAPI("read&sheet=Siswa"),fetchAPI("read&sheet=Token Kelas"),fetchAPI("read&sheet=Tahun Ajaran"),fetchAPI("read&sheet=Tingkat Kelas"),fetchAPI("read&sheet=Program Layanan")]);
                let arrGuru=Array.isArray(rGuru.data)?rGuru.data:[];
                dbSekolah=Array.isArray(rSek.data)?rSek.data[0]:{};
                dbHasil=Array.isArray(rHas.data)?rHas.data:[];
                dbSiswa=Array.isArray(rSis.data)?rSis.data:[];
                dbTokens=Array.isArray(rTok.data)?rTok.data:[];
				dbTahun=Array.isArray(rThn.data)?rThn.data:[];
				dbTingkat=Array.isArray(rTkt.data)?rTkt.data:[];
				dbProgram=Array.isArray(rProg.data)?rProg.data:[];
                let matchAdmin=rLogin.data;
                if(!matchAdmin) throw new Error("Username atau Kata Sandi Salah.");
                document.getElementById('guruProfileName').innerText=matchAdmin.Nama_Guru||"Admin BK";
                document.getElementById('guruProfileNIP').innerHTML=`<i class="fas fa-id-badge"></i> NIP. ${matchAdmin.NIP||'-'}`;
                // Silakan ganti link di bawah agar sama dengan link foto di TITIK 1 tadi
				document.getElementById('guruAvatarImg').src = "https://cdn-icons-png.flaticon.com/512/3135/3135810.png";
                populateDashboardFilters();
                terapkanFilterDashboard();
                renderTblToken(); renderTblHasil(); renderTabelCetakKelas(); renderTabelCetakTingkatan();
				initDropdownProgram();
                loadHide(); switchView('view-dashboard-guru');
            } catch(e){ loadHide(); Swal.fire('Ditolak',e.message,'error'); }
        }

        // Urutan dasar hukum: kolom Nomor, lalu ID (dipakai menu isian dan cetakan)
        function urutDasarHukum(list) {
            return [...list].sort((a,b) => (Number(a.Nomor)||0) - (Number(b.Nomor)||0) || String(a.ID_DH).localeCompare(String(b.ID_DH), 'id', {numeric:true}));
        }

        function switchGuruMenu(id,el) {
            document.querySelectorAll('.guru-panel').forEach(e=>e.classList.remove('active'));
            document.querySelectorAll('.sidebar-link').forEach(e=>e.classList.remove('active'));
            document.getElementById(id).classList.add('active'); el.classList.add('active');
        }

        // ================================================================
        // FILTER DASHBOARD — TINGKATAN, KELAS, JENJANG
        // ================================================================
        function populateDashboardFilters() {
            const selTingkat = document.getElementById('dashFilterTingkat');
            const selKelas   = document.getElementById('dashFilterKelas');
            const selJenjang = document.getElementById('dashFilterJenjang');
            if (!selTingkat || !selKelas || !selJenjang) return;

            selTingkat.innerHTML = '<option value="">— Semua Tingkatan —</option>' +
                dbTingkat.map(t => `<option value="${t.ID_Tingkat}">${t.Nama_Tingkat}</option>`).join('');

            const kelasSet = [...new Set(dbSiswa.map(s => s.Kelas).filter(Boolean))].sort();
            selKelas.innerHTML = '<option value="">— Semua Kelas —</option>' +
                kelasSet.map(k => `<option value="${k}">${k}</option>`).join('');

            const jenjangSet = [...new Set(dbTokens.map(t => t.ID_Jenjang).filter(Boolean))].sort();
            selJenjang.innerHTML = '<option value="">— Semua Jenjang —</option>' +
                jenjangSet.map(j => `<option value="${j}">${j}</option>`).join('');
        }

        function resetFilterDashboard() {
            document.getElementById('dashFilterTingkat').value = '';
            document.getElementById('dashFilterKelas').value   = '';
            document.getElementById('dashFilterJenjang').value = '';
            terapkanFilterDashboard();
        }

        function terapkanFilterDashboard() {
            const fT = document.getElementById('dashFilterTingkat')?.value || '';
            const fK = document.getElementById('dashFilterKelas')?.value || '';
            const fJ = document.getElementById('dashFilterJenjang')?.value || '';

            const cariToken = (kelas, tingkat) => dbTokens.find(t => t.Nama_Kelas === kelas && t.ID_Tingkat === tingkat);

            const hasilFiltered = dbHasil.filter(h => {
                const s = dbSiswa.find(x => x.ID_Siswa === h.ID_Siswa) || {};
                if (fT && h.ID_Tingkat !== fT) return false;
                if (fK && s.Kelas !== fK) return false;
                if (fJ) {
                    const tok = cariToken(s.Kelas, h.ID_Tingkat);
                    if (!tok || tok.ID_Jenjang !== fJ) return false;
                }
                return true;
            });

            const siswaFiltered = dbSiswa.filter(s => {
                if (fT && s.ID_Tingkat !== fT) return false;
                if (fK && s.Kelas !== fK) return false;
                if (fJ) {
                    const tok = cariToken(s.Kelas, s.ID_Tingkat);
                    if (!tok || tok.ID_Jenjang !== fJ) return false;
                }
                return true;
            });

            const tokenFiltered = dbTokens.filter(t => {
                if (fT && t.ID_Tingkat !== fT) return false;
                if (fK && t.Nama_Kelas !== fK) return false;
                if (fJ && t.ID_Jenjang !== fJ) return false;
                return true;
            });

            document.getElementById('statResponden').innerText = hasilFiltered.length;
            document.getElementById('statToken').innerText = tokenFiltered.filter(x => x.Status === "Aktif").length;
            document.getElementById('statSiswa').innerText = siswaFiltered.length;
            document.getElementById('statPartisipasi').innerText = (siswaFiltered.length ? Math.round(hasilFiltered.length / siswaFiltered.length * 100) : 0) + '%';

            renderChart(hasilFiltered);
            renderChartPartisipasiKelas(hasilFiltered, siswaFiltered);
            renderTopik12(hasilFiltered);
            renderKategoriStrategi(hasilFiltered);
        }

        // ================================================================
        // CHART DOUGHNUT — TREN DOMINASI MASALAH (VERSI MEWAH: GRADIENT + CENTER LABEL)
        // ================================================================
        function hitungDistribusiBidang(data) {
            let dist = {"Pribadi":0,"Sosial":0,"Belajar":0,"Karier":0};
            data.forEach(h=>{
                try{let d=JSON.parse(h.Skor_Akhir).top3[0];if(d){
                    if(d.bidang.includes("Kesehatan")||d.bidang.includes("Spiritual")) dist.Pribadi++;
                    else if(d.bidang.includes("Teman")||d.bidang.includes("Keluarga")||d.bidang.includes("Digital")) dist.Sosial++;
                    else if(d.bidang.includes("Belajar")||d.bidang.includes("Hambatan")||d.bidang.includes("Motivasi")) dist.Belajar++;
                    else dist.Karier++;
                }}catch(e){}
            });
            return dist;
        }

        function renderChart(data) {
            data = data || dbHasil;
            const dist  = hitungDistribusiBidang(data);
            const total = Object.values(dist).reduce((a,b)=>a+b,0);
            const canvas = document.getElementById('chartTrend');
            const ctx = canvas.getContext('2d');

            const paletGradient = [
                ['#3B82F6','#1D4ED8'],
                ['#34D399','#047857'],
                ['#FBBF24','#B45309'],
                ['#D8B45A','#9C7A24']
            ];
            const gradients = paletGradient.map(([a,b])=>{
                const g = ctx.createLinearGradient(0,0,0,canvas.height||280);
                g.addColorStop(0,a); g.addColorStop(1,b);
                return g;
            });

            if(chartInstance) chartInstance.destroy();
            chartInstance = new Chart(ctx,{
                type:'doughnut',
                data:{
                    labels:Object.keys(dist),
                    datasets:[{
                        data:Object.values(dist),
                        backgroundColor:gradients,
                        borderColor:'#FFFFFF',
                        borderWidth:4,
                        borderRadius:10,
                        hoverOffset:12,
                        spacing:3
                    }]
                },
                options:{
                    responsive:true, maintainAspectRatio:false,
                    cutout:'70%',
                    animation:{ animateRotate:true, animateScale:true, duration:900, easing:'easeOutCubic' },
                    plugins:{
                        legend:{ display:false },
                        tooltip:{
                            backgroundColor:'#1C170F', titleColor:'#F8F4EA', bodyColor:'#F8F4EA',
                            padding:10, cornerRadius:8,
                            callbacks:{
                                label: (c)=>{
                                    const val = c.parsed;
                                    const pct = total ? Math.round(val/total*100) : 0;
                                    return ` ${c.label}: ${val} siswa (${pct}%)`;
                                }
                            }
                        }
                    }
                }
            });

            const centerVal = document.getElementById('chartCenterValue');
            if (centerVal) centerVal.innerText = total;

            const legendWrap = document.getElementById('chartLegendLux');
            if (legendWrap) {
                const warnaDot = ['#2563EB','#059669','#B45309','#9C7A24'];
                legendWrap.innerHTML = Object.keys(dist).map((label,i)=>{
                    const val = dist[label];
                    const pct = total ? Math.round(val/total*100) : 0;
                    return `<div class="legend-lux-item">
                        <span class="legend-lux-dot" style="background:${warnaDot[i]}"></span>
                        <span class="legend-lux-label">${label}</span>
                        <span class="legend-lux-value">${val}</span>
                        <span class="legend-lux-pct">${pct}%</span>
                    </div>`;
                }).join('');
            }
        }

        // ================================================================
        // CHART BAR — PARTISIPASI PENGISIAN AUM PER KELAS
        // ================================================================
        function renderChartPartisipasiKelas(hasilData, siswaData) {
            hasilData = hasilData || dbHasil;
            siswaData = siswaData || dbSiswa;

            const kelasSet = [...new Set(siswaData.map(s=>s.Kelas).filter(Boolean))].sort();
            const dataPct = kelasSet.map(k=>{
                const terdaftar = siswaData.filter(s=>s.Kelas===k).length;
                const mengisi = hasilData.filter(h=>{
                    const s = dbSiswa.find(x=>x.ID_Siswa===h.ID_Siswa) || {};
                    return s.Kelas === k;
                }).length;
                return terdaftar ? Math.round(mengisi/terdaftar*100) : 0;
            });

            const canvas = document.getElementById('chartPartisipasiKelas');
            const ctx = canvas.getContext('2d');
            const grad = ctx.createLinearGradient(0,0,canvas.width||300,0);
            grad.addColorStop(0,'#B8923A'); grad.addColorStop(1,'#2563EB');

            if (chartPartisipasiInstance) chartPartisipasiInstance.destroy();

            if (!kelasSet.length) {
                chartPartisipasiInstance = null;
                return;
            }

            chartPartisipasiInstance = new Chart(ctx,{
                type:'bar',
                data:{
                    labels: kelasSet,
                    datasets:[{
                        label:'Partisipasi (%)',
                        data: dataPct,
                        backgroundColor: grad,
                        borderRadius: 8,
                        maxBarThickness: 26
                    }]
                },
                options:{
                    indexAxis:'y',
                    responsive:true, maintainAspectRatio:false,
                    animation:{ duration:800, easing:'easeOutCubic' },
                    scales:{
                        x:{ min:0, max:100, ticks:{ callback:v=>v+'%', color:'#7D6F57', font:{size:11} }, grid:{ color:'rgba(224,216,192,0.5)' } },
                        y:{ ticks:{ color:'#362F22', font:{size:12, weight:'600'} }, grid:{ display:false } }
                    },
                    plugins:{
                        legend:{ display:false },
                        tooltip:{
                            backgroundColor:'#1C170F', titleColor:'#F8F4EA', bodyColor:'#F8F4EA',
                            padding:10, cornerRadius:8,
                            callbacks:{ label: (c)=>` Partisipasi: ${c.parsed.x}%` }
                        }
                    }
                }
            });
        }

        // ================================================================
        // ANALISIS 12 TOPIK MASALAH — AGREGASI SELURUH SUB-BIDANG AUM
        // ================================================================
        const KATEGORI_WARNA = {
            PRB: { label:'Pribadi', dot:'#2563EB', text:'#1D4ED8', bg:'rgba(37,99,235,0.10)' },
            SOS: { label:'Sosial',  dot:'#059669', text:'#047857', bg:'rgba(5,150,105,0.10)' },
            BLJ: { label:'Belajar', dot:'#B45309', text:'#B45309', bg:'rgba(180,83,9,0.10)' },
            KAR: { label:'Karier',  dot:'#9C7A24', text:'#9C7A24', bg:'rgba(156,122,36,0.12)' }
        };

        function hitungAgregat12Topik(data) {
            const agg = {};
            data.forEach(h=>{
                try {
                    const bdl = JSON.parse(h.Skor_Akhir);
                    (bdl.seluruh || []).forEach(x=>{
                        if(!agg[x.kode]) agg[x.kode] = { kode:x.kode, bidang: x.bidang || KAMUS_AUM[x.kode] || x.kode, totalPct:0, count:0 };
                        agg[x.kode].totalPct += (parseInt(x.pct) || 0);
                        agg[x.kode].count += 1;
                    });
                } catch(e) {}
            });
            // Tetap tampilkan seluruh 12 topik walau belum ada data (nilai 0)
            Object.keys(KAMUS_AUM).forEach(k=>{
                if(!agg[k]) agg[k] = { kode:k, bidang: KAMUS_AUM[k], totalPct:0, count:0 };
            });
            return Object.values(agg)
                .map(a=>({ kode:a.kode, bidang:a.bidang, pctRata: a.count ? Math.round(a.totalPct/a.count) : 0 }))
                .sort((a,b)=>b.pctRata-a.pctRata);
        }

        function renderTopik12(data) {
            const listWrap  = document.getElementById('topik12List');
            const badgeWrap = document.getElementById('topikTertinggiBadge');
            if (!listWrap || !badgeWrap) return;

            const ranked = hitungAgregat12Topik(data || dbHasil);

            // Badge topik tertinggi
            const teratas = ranked[0];
            if (teratas) {
                badgeWrap.innerHTML = `<i class="fas fa-fire"></i> <span>Topik Tertinggi: <strong>${teratas.bidang}</strong> (${teratas.pctRata}%)</span>`;
            } else {
                badgeWrap.innerHTML = `<i class="fas fa-fire"></i> <span>Belum ada data</span>`;
            }

            // List 12 topik, diurut dari yang paling dominan
            listWrap.innerHTML = ranked.map((r, i)=>{
                const prefix = (r.kode || '').split('-')[0];
                const kat = KATEGORI_WARNA[prefix] || { label:'Lainnya', dot:'#7D6F57', text:'#7D6F57', bg:'rgba(125,111,87,0.10)' };
                const rankClass = i === 0 ? 'rank-1' : '';
                return `
                <div class="topik12-item">
                    <div class="topik12-rank ${rankClass}">${i+1}</div>
                    <div class="topik12-info">
                        <div class="topik12-name-row">
                            <span class="topik12-name" title="${r.bidang}">${r.bidang}</span>
                            <span class="topik12-cat-tag" style="background:${kat.bg};color:${kat.text};">${kat.label}</span>
                            <span class="topik12-pct">${r.pctRata}%</span>
                        </div>
                        <div class="topik12-bar-track">
                            <div class="topik12-bar-fill" style="width:${r.pctRata}%;background:${kat.dot};"></div>
                        </div>
                    </div>
                </div>`;
            }).join('');
        }

        // ================================================================
        // PROPORSI KATEGORI & STRATEGI LAYANAN BK — AGREGASI SELURUH DATA
        // (mengacu ke sheet "Program Layanan", dipetakan lewat ID_Bidang_Tes + ID_Tingkat)
        // ================================================================
        const LAYANAN_WARNA = {
            'Layanan Dasar': { dot:'#2563EB', text:'#1D4ED8', bg:'rgba(37,99,235,0.10)' },
            'Layanan Responsif': { dot:'#DC2626', text:'#B91C1C', bg:'rgba(220,38,38,0.10)' },
            'Layanan Peminatan & Perencanaan Individual': { dot:'#059669', text:'#047857', bg:'rgba(5,150,105,0.10)' },
            'Dukungan Sistem': { dot:'#9C7A24', text:'#9C7A24', bg:'rgba(156,122,36,0.12)' }
        };
        const STRATEGI_PALET = [
            { dot:'#2563EB' }, { dot:'#059669' }, { dot:'#B45309' },
            { dot:'#9C7A24' }, { dot:'#DC2626' }, { dot:'#7C3AED' },
            { dot:'#0891B2' }, { dot:'#DB2777' }
        ];
        const WARNA_NETRAL = { dot:'#7D6F57', text:'#7D6F57', bg:'rgba(125,111,87,0.10)' };

        function hitungKategoriStrategi(data) {
            let mapKategori = {}, mapStrategi = {}, totalSkor = 0;
            (data || []).forEach(h => {
                try {
                    const bdl = JSON.parse(h.Skor_Akhir);
                    (bdl.seluruh || []).forEach(x => {
                        totalSkor += (x.skor || 0);
                        const refProgs = dbProgram.filter(p => p.ID_Bidang_Tes === x.kode && p.ID_Tingkat === h.ID_Tingkat);
                        if (refProgs.length === 0) {
                            mapKategori["Belum Terpetakan"] = (mapKategori["Belum Terpetakan"] || 0) + x.skor;
                            mapStrategi["Belum Terpetakan"] = (mapStrategi["Belum Terpetakan"] || 0) + x.skor;
                        } else {
                            const bagi = x.skor / refProgs.length;
                            refProgs.forEach(p => {
                                const kat   = p.Kategori || "Belum Terpetakan";
                                const strat = p.Strategi_Layanan || "Belum Terpetakan";
                                mapKategori[kat] = (mapKategori[kat] || 0) + bagi;
                                mapStrategi[strat] = (mapStrategi[strat] || 0) + bagi;
                            });
                        }
                    });
                } catch (e) {}
            });
            const buatArray = (map) => Object.keys(map)
                .map(k => ({ nama: k, pct: totalSkor > 0 ? Math.round((map[k] / totalSkor) * 100) : 0 }))
                .filter(r => r.pct > 0)
                .sort((a, b) => b.pct - a.pct);
            return { dataKategori: buatArray(mapKategori), dataStrategi: buatArray(mapStrategi) };
        }

        function renderBarisLayanan(r, i, warna) {
            return `
            <div class="topik12-item">
                <div class="topik12-rank ${i === 0 ? 'rank-1' : ''}">${i + 1}</div>
                <div class="topik12-info">
                    <div class="topik12-name-row">
                        <span class="topik12-name" title="${r.nama}">${r.nama}</span>
                        <span class="topik12-pct">${r.pct}%</span>
                    </div>
                    <div class="topik12-bar-track">
                        <div class="topik12-bar-fill" style="width:${r.pct}%;background:${warna.dot};"></div>
                    </div>
                </div>
            </div>`;
        }

        function renderKategoriStrategi(data) {
            const wrapKat = document.getElementById('listKategoriLayanan');
            const wrapStrat = document.getElementById('listStrategiLayanan');
            if (!wrapKat || !wrapStrat) return;

            if (!dbProgram || dbProgram.length === 0) {
                const pesan = '<div class="empty-state-mini">Data sheet "Program Layanan" belum tersedia/kosong.</div>';
                wrapKat.innerHTML = pesan; wrapStrat.innerHTML = pesan;
                return;
            }

            const { dataKategori, dataStrategi } = hitungKategoriStrategi(data);

            wrapKat.innerHTML = dataKategori.length
                ? dataKategori.map((r, i) => renderBarisLayanan(r, i, LAYANAN_WARNA[r.nama] || WARNA_NETRAL)).join('')
                : '<div class="empty-state-mini">Belum ada data untuk filter ini.</div>';

            wrapStrat.innerHTML = dataStrategi.length
                ? dataStrategi.map((r, i) => renderBarisLayanan(r, i, STRATEGI_PALET[i % STRATEGI_PALET.length])).join('')
                : '<div class="empty-state-mini">Belum ada data untuk filter ini.</div>';
        }

        const modTkn=new bootstrap.Modal(document.getElementById('modalToken'));

        function renderTblToken() {
			let b=document.querySelector('#tblToken tbody'); b.innerHTML="";
			dbTokens.forEach((t,i)=>{
				const namaTkt = (dbTingkat.find(x=>x.ID_Tingkat===t.ID_Tingkat)||{}).Nama_Tingkat||t.ID_Tingkat;
				const namaThn = (dbTahun.find(x=>x.ID_Tahun===t.ID_Tahun)||{}).Nama_Tahun||t.ID_Tahun;
				const namaJnj = t.ID_Jenjang||'-';
				b.innerHTML+=`<tr>
					<td>${i+1}</td>
					<td><span class="badge-token">${t.Token}</span></td>
					<td style="font-weight:700;color:var(--ink-000);">${t.Nama_Kelas}</td>
					<td>${namaTkt}</td>
					<td>${namaJnj}</td>
					<td>${namaThn}</td>
					<td><span class="${t.Status==='Aktif'?'badge-aktif':'badge-selesai'}">${t.Status}</span></td>
					<td>
						<div style="display:flex;gap:6px;justify-content:flex-end;">
							<button class="btn-edit-sm" onclick="bukaModalLihat('${t.Token}')"><i class="fas fa-eye me-1"></i>Lihat</button>
							<button class="btn-edit-sm" onclick="bukaModalToken('Edit','${t.Token}')"><i class="fas fa-edit me-1"></i>Edit</button>
						</div>
					</td>
				</tr>`;
			});
		}

        function generateToken(len=6) {
			const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
			let result='';
			for(let i=0;i<len;i++) result+=chars[Math.floor(Math.random()*chars.length)];
			return result;
		}

		function bukaModalToken(mode,tkn="") {
			document.getElementById('frmMode').value=mode;
			document.getElementById('modalTitle').innerText=`${mode} Token`;
			if(mode==='Edit'){
				let d=dbTokens.find(x=>x.Token===tkn);
				if(!d) return Swal.fire('Error','Data token tidak ditemukan.','error');
				document.getElementById('frmToken').value=d.Token;
				document.getElementById('frmTokenAsli').value=d.Token; // simpan token ASLI, dipakai buat cari baris walau token diacak ulang
				document.getElementById('frmToken').readOnly=true;
				document.getElementById('frmKelas').value=d.Nama_Kelas;
				document.getElementById('frmTingkat').value=d.ID_Tingkat;
				document.getElementById('frmStatus').value=d.Status;
			} else {
				document.getElementById('frmToken').value=generateToken();
				document.getElementById('frmTokenAsli').value="";
				document.getElementById('frmToken').readOnly=true;
				document.getElementById('frmKelas').value="";
				document.getElementById('frmTingkat').value="";
				document.getElementById('frmStatus').value="Aktif";
			}
			modTkn.show();
		}

		// Tombol "Acak Ulang" di modal Token -- generate kode baru, retry
		// otomatis kalau kebetulan tabrakan dengan token kelas lain yang
		// sudah ada. Token ASLI (frmTokenAsli) tidak berubah, tetap dipakai
		// sebagai kunci pencarian baris saat disimpan (lihat simpanToken()).
		function acakUlangTokenForm(percobaan=1) {
			const MAKS_PERCOBAAN=5;
			const tokenBaru=generateToken();
			if(dbTokens.some(t=>t.Token===tokenBaru) && percobaan<MAKS_PERCOBAAN){
				return acakUlangTokenForm(percobaan+1);
			}
			document.getElementById('frmToken').value=tokenBaru;
		}

        async function simpanToken() {
            const idTingkatForm = document.getElementById('frmTingkat').value.trim();
            // ID_Jenjang diambil otomatis dari data Tingkat Kelas (dbTingkat) yang
            // sudah dimuat saat login, BUKAN di-hardcode -- supaya selalu ikut jenjang
            // yang benar sesuai ID_Tingkat yang diisi, tanpa perlu field tambahan.
            const jenjangDitemukan = (dbTingkat.find(t => t.ID_Tingkat === idTingkatForm) || {}).ID_Jenjang;
            // ID_Tahun diambil dari tahun ajaran yang sedang Status='Aktif' di dbTahun.
            const tahunAktif = (dbTahun.find(t => t.Status === 'Aktif') || {}).ID_Tahun;
            const py={Token:document.getElementById('frmToken').value.trim().toUpperCase(),Nama_Kelas:document.getElementById('frmKelas').value.trim(),ID_Tingkat:idTingkatForm,ID_Jenjang:jenjangDitemukan||"",ID_Tahun:tahunAktif||"",Status:document.getElementById('frmStatus').value};
            if(!py.Token||!py.Nama_Kelas) return Swal.fire('Error','Lengkapi data.','error');
            if(!py.ID_Jenjang) return Swal.fire('Error',`ID Tingkat "${idTingkatForm}" tidak ditemukan di data Tingkat Kelas, atau belum ada Jenjang-nya. Cek menu Tingkat Kelas.`,'error');
            if(!py.ID_Tahun) return Swal.fire('Error','Tidak ada Tahun Ajaran berstatus Aktif. Set salah satu Tahun Ajaran menjadi Aktif dulu di aplikasi Ruang Data Sekolah.','error');
            const mode=document.getElementById('frmMode').value;
            // Saat Edit, cari baris pakai token ASLI (frmTokenAsli) -- bukan
            // py.Token -- supaya tetap ketemu barisnya walau tombol "Acak
            // Ulang" sudah mengganti kode token di form.
            const idPencarian = mode==='Tambah' ? py.Token : document.getElementById('frmTokenAsli').value;
            try{
                loadShow("Menyimpan..."); modTkn.hide();
                await fetchAPI(mode==='Tambah'?'create':'update',{sheet:"Token Kelas",id_column:"Token",id_value:idPencarian,data:py});
                const r=await fetchAPI("read&sheet=Token Kelas"); dbTokens=r.data||[];
                renderTblToken(); loadHide(); Swal.fire('Berhasil','Tersimpan.','success');
            } catch(e){ loadHide(); Swal.fire('Error',e.message,'error'); }
        }

        function renderTblHasil() {
			const thead = document.querySelector('#tblHasil thead tr');
			thead.innerHTML=`<th>No.</th><th>Tanggal</th><th>Nama Siswa</th><th>Kelas</th><th>Masalah Tertinggi</th><th style="text-align:right;">Cetak</th>`;

			// Isi dropdown kelas
			const selKelas = document.getElementById('filterKelasHasil');
			const kelasSet = [...new Set(dbHasil.map(h=>(dbSiswa.find(s=>s.ID_Siswa===h.ID_Siswa)||{}).Kelas).filter(Boolean))].sort();
			selKelas.innerHTML='<option value="">— Semua Kelas —</option>';
			kelasSet.forEach(k => selKelas.innerHTML+=`<option value="${k}">${k}</option>`);

			buatPaginasi(dbHasil, renderTblHasilPage, 'infoHasil', 'btnHasil');
		}

        async function cetakPDF(id) {
			try {
				loadShow("Persiapan Cetak PDF...");
				const h = dbHasil.find(x => x.ID_Hasil === id);
				const s = dbSiswa.find(x => x.ID_Siswa === h.ID_Siswa) || { Nama_Siswa: "-", Kelas: "-" };
				
				let bdl = {}; 
				try { bdl = JSON.parse(h.Skor_Akhir); } 
				catch(e) { throw new Error('Format data skoring rusak.'); }
				
				let totalPct = bdl.seluruh.reduce((acc, curr) => acc + parseInt(curr.pct), 0);
				let rataRata = Math.round(totalPct / bdl.seluruh.length);
				
				let statusData = { label: "STABIL", color: [22, 163, 74] };
				if (rataRata >= 71) statusData = { label: "KRISIS", color: [220, 38, 38] };
				else if (rataRata >= 41) statusData = { label: "WASPADA", color: [202, 138, 4] };
				
				const getBidangLayanan = (namaSub) => {
					const teks = String(namaSub).toLowerCase();
					if (teks.includes("kesehatan") || teks.includes("spiritual") || teks.includes("fisik") || teks.includes("mental") || teks.includes("moral")) return "Pribadi";
					if (teks.includes("teman") || teks.includes("keluarga") || teks.includes("sosial") || teks.includes("digital") || teks.includes("asuh")) return "Sosial";
					if (teks.includes("belajar") || teks.includes("waktu") || teks.includes("akademik") || teks.includes("literasi") || teks.includes("motivasi")) return "Belajar";
					return "Karier";
				};
				
				const [resThn, resTingkat, resProg] = await Promise.all([
					fetchAPI("read&sheet=Tahun Ajaran"), 
					fetchAPI("read&sheet=Tingkat Kelas"), 
					fetchAPI("read&sheet=Program Layanan")
				]);
				
				const namaTahunAjaran = ((resThn.data || []).find(t => t.ID_Tahun === h.ID_Tahun) || {}).Nama_Tahun || h.ID_Tahun;
				const namaTingkat = ((resTingkat.data || []).find(t => t.ID_Tingkat === h.ID_Tingkat) || {}).Nama_Tingkat || h.ID_Tingkat;
				const dbProg = resProg.data || [];
				
				const formatTglIsi = new Date(h.Timestamp).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
				const formatTglTtd = tglCetak();
				
				// --- HELPER: RAKIT MULTI PROGRAM LAYANAN ---
				const rakitProgramLayanan = (kodeBidang, tingkat) => {
					let programs = dbProg.filter(p => p.ID_Bidang_Tes === kodeBidang && p.ID_Tingkat === tingkat);
					if (programs.length === 0) return { kat: "-", strat: "-", topik: "-", tjn: "-", met: "-", ev: "-" };
					if (programs.length === 1) {
						let p = programs[0];
						return {
							kat:   p.Kategori          || "-",
							strat: p.Strategi_Layanan  || "-",
							topik: p.Topik_Materi      || "-",
							tjn:   p.Tujuan_Layanan    || "-",
							met:   `${p.Metode || "-"} (${p.Media || "-"})`,
							ev:    p.Evaluasi          || "-"
						};
					}
					let res = { kat: "", strat: "", topik: "", tjn: "", met: "", ev: "" };
					programs.forEach((p, idx) => {
						const no = `${idx + 1}. `, br = idx < programs.length - 1 ? "\n" : "";
						res.kat   += `${no}${p.Kategori         || "-"}${br}`;
						res.strat += `${no}${p.Strategi_Layanan || "-"}${br}`;
						res.topik += `${no}${p.Topik_Materi     || "-"}${br}`;
						res.tjn   += `${no}${p.Tujuan_Layanan   || "-"}${br}`;
						res.met   += `${no}${p.Metode || "-"} (${p.Media || "-"})${br}`;
						res.ev    += `${no}${p.Evaluasi         || "-"}${br}`;
					});
					return res;
				};

				// --- SETUP DATA E & F (PROPORSI) ---
				let rekap4 = {"Pribadi":{pct:0,count:0,desc:"Pengembangan potensi diri, penyelesaian masalah psikologis."}, "Sosial":{pct:0,count:0,desc:"Kemampuan beradaptasi dan berinteraksi sehat."}, "Belajar":{pct:0,count:0,desc:"Pembentukan kebiasaan belajar efektif, motivasi."}, "Karier":{pct:0,count:0,desc:"Pemetaan bakat, minat, serta perencanaan masa depan."}};
				let mapKategori = {}, mapStrategi = {}, totalSkorYa = 0;
				
				bdl.seluruh.forEach(x => {
					let b2 = getBidangLayanan(x.bidang);
					rekap4[b2].pct += parseInt(x.pct); rekap4[b2].count += 1; totalSkorYa += x.skor;
					let refProgs = dbProg.filter(p => p.ID_Bidang_Tes === x.kode && p.ID_Tingkat === h.ID_Tingkat);
					if (refProgs.length === 0) {
						mapKategori["Belum Terpetakan"] = (mapKategori["Belum Terpetakan"] || 0) + x.skor;
						mapStrategi["Belum Terpetakan"] = (mapStrategi["Belum Terpetakan"] || 0) + x.skor;
					} else {
						let bagi = x.skor / refProgs.length;
						refProgs.forEach(refProg => {
							let kat = refProg.Kategori || "Belum Terpetakan"; let strat = refProg.Strategi_Layanan || "Belum Terpetakan";
							mapKategori[kat] = (mapKategori[kat] || 0) + bagi;
							mapStrategi[strat] = (mapStrategi[strat] || 0) + bagi;
						});
					}
				});
				
				let dataTabelA = Object.keys(rekap4).map(k => { let avg = rekap4[k].count > 0 ? Math.round(rekap4[k].pct / rekap4[k].count) : 0; let ket = avg >= 60 ? "Tinggi (Prioritas)" : (avg >= 30 ? "Sedang (Perhatian)" : "Rendah (Stabil)"); return [k, rekap4[k].desc, `${avg}%`, ket]; });
				let dataKategori = Object.keys(mapKategori).map(k => ({nama:k, skor:Math.round(mapKategori[k]), pct:totalSkorYa > 0 ? Math.round((mapKategori[k]/totalSkorYa)*100) : 0})).sort((a,b)=>b.pct-a.pct);
				let dataStrategi = Object.keys(mapStrategi).map(k => ({nama:k, skor:Math.round(mapStrategi[k]), pct:totalSkorYa > 0 ? Math.round((mapStrategi[k]/totalSkorYa)*100) : 0})).sort((a,b)=>b.pct-a.pct);
				let topKat = dataKategori.length > 0 ? dataKategori[0] : {nama:"-", pct:0};
				let topStrat = dataStrategi.length > 0 ? dataStrategi[0] : {nama:"-", pct:0};

				// --- INISIALISASI PDF (AWAL: PORTRAIT) ---
				const { jsPDF } = window.jspdf; 
				const doc = new jsPDF('p', 'mm', 'a4');
				const mLeft = 20, mRight = 20, mTop = 20, mBottom = 20;
				let currentWidth = doc.internal.pageSize.getWidth();
				let mCenter = currentWidth / 2;
				
				// GAYA TABEL GLOBAL: Dibuat super rapat (compact) untuk semua bagian
				const corpStyles = { font: SUPERAPP_FONT, fontSize: 8.5, halign: 'center', valign: 'middle', lineColor: [0, 0, 0], lineWidth: 0.2, textColor: [0, 0, 0], cellPadding: 1.5 };
				const corpHeadStyles = { fillColor: [230, 230, 230], textColor: [0, 0, 0], fontStyle: 'bold', halign: 'center', valign: 'middle', lineColor: [0, 0, 0], lineWidth: 0.2, cellPadding: 1.5 };

				// --- HELPER UNTUK MEMUAT LOGO SECARA AMAN ---
				const muatLogoAman = async (url) => {
					if (!url || typeof url !== 'string' || !url.trim()) return null;
					try {
						return await urlToBase64(url);
					} catch (err) {
						console.warn("Gagal memuat logo:", err);
						return null;
					}
				};

				// --- BAGIAN HEADER & IDENTITAS ---
				const [logoKiriB64, logoKananB64] = await Promise.all([
					muatLogoAman(dbSekolah.Logo_Kiri),
					muatLogoAman(dbSekolah.Logo_Kanan)
				]);

				// Cetak logo secara aman: 1 logo saja (kiri/kanan) tetap tercetak rapi,
				// begitu juga jika dua-duanya ada. Teks kop tetap di tengah tanpa terpengaruh.
				cetakLogoAman(doc, logoKiriB64,  mLeft, mTop - 4, 22, 22);
				cetakLogoAman(doc, logoKananB64, currentWidth - mRight - 22, mTop - 4, 22, 22);

				doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(14);
				doc.text(`${dbSekolah.Pemerintah || ''}`, mCenter, mTop, { align: "center" });
				doc.text(`${dbSekolah.Instansi || 'DINAS PENDIDIKAN DAN KEBUDAYAAN'}`, mCenter, mTop + 6, { align: "center" });
				const h3 = (window.SUPERAPP_IDENTITAS || {}).header3 ? 6 : 0; if (h3) doc.text((window.SUPERAPP_IDENTITAS || {}).header3, mCenter, mTop + 12, { align: 'center' });
				doc.setFontSize(16); doc.text(`${dbSekolah.Nama_Sekolah || 'SEKOLAH KITA'}`, mCenter, mTop + 13 + h3, { align: "center" });
				doc.setFontSize(14); doc.text((window.SUPERAPP_IDENTITAS?.judul_bk || 'BIMBINGAN DAN KONSELING').toUpperCase(), mCenter, mTop + 19 + h3, { align: "center" });
				doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(10);
				const extraY1 = cetakAlamatSekolah(doc, dbSekolah.Alamat || 'Alamat Sekolah', mCenter, mTop + 24 + h3, { geser: h3 });
				doc.setLineWidth(0.8); doc.line(mLeft, mTop + 28 + extraY1, currentWidth - mRight, mTop + 28 + extraY1);
				doc.setLineWidth(0.3); doc.line(mLeft, mTop + 29.5 + extraY1, currentWidth - mRight, mTop + 29.5 + extraY1);
				
				doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(12);
				doc.text("LAPORAN ANALISIS PROFIL KEBUTUHAN SISWA (AUM - ONLINE)", mCenter, mTop + 35 + extraY1, { align: "center" });
				
				doc.autoTable({ startY: mTop + 40 + extraY1, margin: { left: mLeft, right: mRight }, body: [['Nama Lengkap', ':', s.Nama_Siswa, 'Tgl. Asesmen', ':', formatTglIsi], ['Tingkat / Kelas', ':', `${namaTingkat} / ${s.Kelas}`, 'Tahun Ajaran', ':', namaTahunAjaran]], theme: 'plain', styles: { font: SUPERAPP_FONT, fontSize: 10, cellPadding: 1, textColor: [0, 0, 0] }, columnStyles: { 0: { fontStyle: 'bold', cellWidth: 30 }, 1: { cellWidth: 3 }, 2: { cellWidth: 60 }, 3: { fontStyle: 'bold', cellWidth: 25 }, 4: { cellWidth: 3 }, 5: { cellWidth: 40 } } });
				
				// =========================================================
				// KOTAK STATUS RISIKO GLOBAL (Biasa, Informatif, & Rapi)
				// =========================================================
				let yStatus = doc.lastAutoTable.finalY + 6;

				let kalimatInfo = rataRata >= 71 
					? "Rekomendasi Intervensi: Membutuhkan tindakan responsif segera melalui konseling individual intensif dan modifikasi perilaku untuk memulihkan fungsi adaptif siswa di sekolah." 
					: (rataRata >= 41 
						? "Rekomendasi Intervensi: Memerlukan bimbingan berkelanjutan dan pemantauan proaktif guna mencegah hambatan kedisiplinan, penurunan motivasi belajar, serta isu dinamika sosial." 
						: "Rekomendasi Intervensi: Kondisi adaptif dan stabil. Layanan difokuskan pada bimbingan preventif untuk mengoptimalkan prestasi, kemandirian, dan resiliensi siswa.");

				// Mencegah teks bablas: Memotong teks panjang menjadi beberapa baris sesuai lebar margin
				doc.setFontSize(9.5);
				let splitInfo = doc.splitTextToSize(kalimatInfo, currentWidth - mLeft - mRight - 10);

				// Menghitung tinggi kotak secara dinamis menyesuaikan jumlah baris teks
				let boxHeight = 10 + (splitInfo.length * 4.5);

				// Membuat kotak latar
				doc.setFillColor(248, 250, 252); 
				doc.setDrawColor(0, 0, 0); doc.setLineWidth(0.2);
				doc.rect(mLeft, yStatus, currentWidth - mLeft - mRight, boxHeight, 'FD'); 

				// Baris 1: Judul Status & Persentase
				doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11); 
				doc.text("Status Risiko Global :", mLeft + 5, yStatus + 6.5);

				doc.setTextColor(statusData.color[0], statusData.color[1], statusData.color[2]); 
				doc.text(statusData.label, mLeft + 43, yStatus + 6.5);

				doc.setTextColor(0, 0, 0); doc.setFontSize(10); doc.setFont(SUPERAPP_FONT, "italic"); 
				doc.text(`(Rata-rata Kebutuhan: ${rataRata}%)`, mLeft + 70, yStatus + 6.5);

				// Baris 2: Kalimat Penjelasan yang sudah terbungkus rapi
				doc.setFontSize(9.5); doc.setFont(SUPERAPP_FONT, "normal");
				doc.text(splitInfo, mLeft + 5, yStatus + 12.5);

				// Jarak dinamis untuk Tabel A di bawahnya
				let nY = yStatus + boxHeight + 6;

				// --- BAGIAN A & B (PORTRAIT) ---
				doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11); doc.text("A. Rekapitulasi 4 Bidang Layanan Dasar", mLeft, nY);
				doc.autoTable({ startY: nY + 2, margin: { left: mLeft, right: mRight, bottom: mBottom }, head: [['Bidang Layanan', 'Deskripsi / Fokus Pembinaan', 'Rata-rata', 'Keterangan']], body: dataTabelA, theme: 'grid', headStyles: corpHeadStyles, styles: corpStyles, columnStyles: { 1: { halign: 'left' } } });
				
				nY = doc.lastAutoTable.finalY + 8; if (nY > (297 - mBottom - 30)) { doc.addPage(); nY = mTop; }
				doc.setFont(SUPERAPP_FONT, "bold"); doc.text("B. Rincian Pemetaan Seluruh Area Masalah", mLeft, nY);
				doc.autoTable({ startY: nY + 2, margin: { left: mLeft, right: mRight, bottom: mBottom }, head: [['Bidang', 'Area Kebutuhan / Masalah', 'Persentase', 'Intensitas']], body: bdl.seluruh.map(x => [getBidangLayanan(x.bidang), x.bidang, `${x.pct}%`, `${x.skor} Indikator`]), theme: 'grid', headStyles: corpHeadStyles, styles: corpStyles, columnStyles: { 1: { halign: 'left' } } });

				// =========================================================
				// HALAMAN LANDSCAPE (KHUSUS BAGIAN C)
				// =========================================================
				doc.addPage("a4", "landscape");
				currentWidth = doc.internal.pageSize.getWidth();
				nY = mTop;

				doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
				doc.text("C. Rekomendasi Program Intervensi Prioritas (3 Masalah Tertinggi)", mLeft, nY);
				nY += 5;

				const usableWLandscape = currentWidth - mLeft - mRight;

				// Gaya header grup — abu-abu + tengah (sama seperti cetakPDFKelas)
				const styleGrupHeadC = {
					font: SUPERAPP_FONT, fontSize: 9, fontStyle: 'bold',
					halign: 'center', valign: 'middle',
					fillColor: [230, 230, 230],
					textColor: [0, 0, 0],
					lineColor: [0, 0, 0], lineWidth: 0.2,
					cellPadding: { top: 2.5, bottom: 2.5, left: 3, right: 3 }
				};

				// Gaya sub-header
				const styleSubHeadC = {
					font: SUPERAPP_FONT, fontSize: 8, fontStyle: 'bold',
					halign: 'center', valign: 'middle',
					fillColor: [230, 230, 230],
					textColor: [0, 0, 0],
					lineColor: [0, 0, 0], lineWidth: 0.2,
					cellPadding: 1.5
				};

				// Gaya isi
				const styleIsiC = {
					font: SUPERAPP_FONT, fontSize: 8,
					halign: 'left', valign: 'top',
					textColor: [0, 0, 0],
					lineColor: [0, 0, 0], lineWidth: 0.2,
					cellPadding: { top: 2, bottom: 2, left: 3, right: 3 }
				};

				const colWC = {
					kat:   33,
					strat: 38,
					topik: 38,
					tjn:   52,
					met:   48,
					ev:    48,
				};

				bdl.top3.forEach((x, idx) => {
					const p = rakitProgramLayanan(x.kode, h.ID_Tingkat);
					const labelBidang = `${idx + 1}.   ${getBidangLayanan(x.bidang).toUpperCase()}  —  ${x.bidang}  (${x.pct}%)`;

					const estimasiTinggi = 30;
					if (nY + estimasiTinggi > (doc.internal.pageSize.getHeight() - mBottom)) {
						doc.addPage("a4", "landscape");
						currentWidth = doc.internal.pageSize.getWidth();
						nY = mTop;
					}

					doc.autoTable({
						startY: nY,
						margin: { left: mLeft, right: mRight, bottom: mBottom },
						head: [
							[{
								content: labelBidang,
								colSpan: 6,
								styles: styleGrupHeadC
							}],
							[
								{ content: 'Kategori',          styles: styleSubHeadC },
								{ content: 'Strategi Layanan',  styles: styleSubHeadC },
								{ content: 'Topik Materi',      styles: styleSubHeadC },
								{ content: 'Tujuan Intervensi', styles: styleSubHeadC },
								{ content: 'Metode & Media',    styles: styleSubHeadC },
								{ content: 'Evaluasi',          styles: styleSubHeadC },
							]
						],
						body: [[
							{ content: p.kat,   styles: styleIsiC },
							{ content: p.strat, styles: styleIsiC },
							{ content: p.topik, styles: styleIsiC },
							{ content: p.tjn,   styles: styleIsiC },
							{ content: p.met,   styles: styleIsiC },
							{ content: p.ev,    styles: styleIsiC },
						]],
						theme: 'plain',
						columnStyles: {
							0: { cellWidth: colWC.kat   },
							1: { cellWidth: colWC.strat },
							2: { cellWidth: colWC.topik },
							3: { cellWidth: colWC.tjn   },
							4: { cellWidth: colWC.met   },
							5: { cellWidth: 'auto'      },
						},
						showHead: 'firstPage',
					});

					nY = doc.lastAutoTable.finalY + 3;
				});

				// =========================================================
				// HALAMAN LANDSCAPE (KHUSUS BAGIAN D) - SELALU HALAMAN BARU
				// =========================================================
				doc.addPage("a4", "landscape");
				currentWidth = doc.internal.pageSize.getWidth();
				nY = mTop;

				doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11);
				doc.text("D. Rekomendasi Program Preventif & Pemeliharaan", mLeft, nY);
				nY += 5;

				// Gaya identik dengan C — deklarasi ulang agar tidak konflik scope
				const styleGrupHeadD = {
					font: SUPERAPP_FONT, fontSize: 9, fontStyle: 'bold',
					halign: 'center', valign: 'middle',
					fillColor: [230, 230, 230],
					textColor: [0, 0, 0],
					lineColor: [0, 0, 0], lineWidth: 0.2,
					cellPadding: { top: 2.5, bottom: 2.5, left: 3, right: 3 }
				};

				const styleSubHeadD = {
					font: SUPERAPP_FONT, fontSize: 8, fontStyle: 'bold',
					halign: 'center', valign: 'middle',
					fillColor: [230, 230, 230],
					textColor: [0, 0, 0],
					lineColor: [0, 0, 0], lineWidth: 0.2,
					cellPadding: 1.5
				};

				const styleIsiD = {
					font: SUPERAPP_FONT, fontSize: 8,
					halign: 'left', valign: 'top',
					textColor: [0, 0, 0],
					lineColor: [0, 0, 0], lineWidth: 0.2,
					cellPadding: { top: 2, bottom: 2, left: 3, right: 3 }
				};

				const colWD = {
					kat:   33,
					strat: 38,
					topik: 38,
					tjn:   52,
					met:   48,
					ev:    48,
				};

				bdl.bot3.forEach((x, idx) => {
					const p = rakitProgramLayanan(x.kode, h.ID_Tingkat);
					const labelBidang = `${idx + 1}.   ${getBidangLayanan(x.bidang).toUpperCase()}  —  ${x.bidang}  (${x.pct}%)`;

					const estimasiTinggi = 30;
					if (nY + estimasiTinggi > (doc.internal.pageSize.getHeight() - mBottom)) {
						doc.addPage("a4", "landscape");
						currentWidth = doc.internal.pageSize.getWidth();
						nY = mTop;
					}

					doc.autoTable({
						startY: nY,
						margin: { left: mLeft, right: mRight, bottom: mBottom },
						head: [
							[{
								content: labelBidang,
								colSpan: 6,
								styles: styleGrupHeadD
							}],
							[
								{ content: 'Kategori',         styles: styleSubHeadD },
								{ content: 'Strategi Layanan', styles: styleSubHeadD },
								{ content: 'Topik Materi',     styles: styleSubHeadD },
								{ content: 'Tujuan Pembinaan', styles: styleSubHeadD },
								{ content: 'Metode & Media',   styles: styleSubHeadD },
								{ content: 'Evaluasi',         styles: styleSubHeadD },
							]
						],
						body: [[
							{ content: p.kat,   styles: styleIsiD },
							{ content: p.strat, styles: styleIsiD },
							{ content: p.topik, styles: styleIsiD },
							{ content: p.tjn,   styles: styleIsiD },
							{ content: p.met,   styles: styleIsiD },
							{ content: p.ev,    styles: styleIsiD },
						]],
						theme: 'plain',
						columnStyles: {
							0: { cellWidth: colWD.kat   },
							1: { cellWidth: colWD.strat },
							2: { cellWidth: colWD.topik },
							3: { cellWidth: colWD.tjn   },
							4: { cellWidth: colWD.met   },
							5: { cellWidth: 'auto'      },
						},
						showHead: 'firstPage',
					});

					nY = doc.lastAutoTable.finalY + 3;
				});
				
				// =========================================================
				// KEMBALI KE HALAMAN PORTRAIT UNTUK BAGIAN E, F, G & TTD
				// =========================================================
				doc.addPage("a4", "portrait");
				currentWidth = doc.internal.pageSize.getWidth();
				nY = mTop;

				doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11); doc.text("E. Analisis Proporsi Komponen Kategori Layanan", mLeft, nY);
				doc.autoTable({ startY: nY + 2, margin: { left: mLeft, right: mRight, bottom: mBottom }, head: [['Komponen Kategori Layanan BK', 'Jumlah Indikator', 'Persentase Beban']], body: dataKategori.map(x => [x.nama, `${x.skor} Indikator`, `${x.pct}%`]), theme: 'grid', headStyles: corpHeadStyles, styles: corpStyles });
				
				nY = doc.lastAutoTable.finalY + 4; doc.setFont(SUPERAPP_FONT, "italic"); doc.setFontSize(10);
				let teksKat = `Kesimpulan Analisis: Beban penanganan tertinggi menunjukkan siswa sangat membutuhkan layanan ${topKat.nama} sebesar ${topKat.pct}%.`;
				let splitKat = doc.splitTextToSize(teksKat, currentWidth - mLeft - mRight);
				doc.text(splitKat, mLeft, nY); 
				nY += (splitKat.length * 4) + 6;
				
				if (nY > (297 - mBottom - 40)) { doc.addPage("a4", "portrait"); nY = mTop; }
				
				doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11); doc.text("F. Analisis Proporsi Strategi Layanan (Intervensi)", mLeft, nY);
				doc.autoTable({ startY: nY + 2, margin: { left: mLeft, right: mRight, bottom: mBottom }, head: [['Rekomendasi Strategi Layanan', 'Jumlah Indikator', 'Skala Kesesuaian']], body: dataStrategi.map(x => [x.nama, `${x.skor} Indikator`, `${x.pct}%`]), theme: 'grid', headStyles: corpHeadStyles, styles: corpStyles });
				
				nY = doc.lastAutoTable.finalY + 4; doc.setFont(SUPERAPP_FONT, "italic"); doc.setFontSize(10);
				let teksStrat = `Kesimpulan Analisis: Pendekatan intervensi yang paling relevan untuk segera diimplementasikan adalah strategi ${topStrat.nama} dengan skala kesesuaian mencapai ${topStrat.pct}%.`;
				let splitStrat = doc.splitTextToSize(teksStrat, currentWidth - mLeft - mRight);
				doc.text(splitStrat, mLeft, nY);
				
				// PENTING: Perbaikan jarak agar G tidak menimpa teks kesimpulan F
				nY += (splitStrat.length * 4) + 8; 
				if (nY > (297 - mBottom - 40)) { doc.addPage("a4", "portrait"); nY = mTop; }
				
				doc.setFont(SUPERAPP_FONT, "bold"); doc.setFontSize(11); 
				doc.text("G. Rincian Butir Masalah yang Dialami ", mLeft, nY);
				
				const urutanBidang = { "PRB": 1, "SOS": 2, "BLJ": 3, "KAR": 4 };
				let dataTabelG = [...bdl.seluruh]
					.filter(x => x.item_ya && x.item_ya.length > 0)
					.sort((a, b) => {
						let prefixA = a.kode.split("-")[0]; 
						let prefixB = b.kode.split("-")[0];
						if (urutanBidang[prefixA] !== urutanBidang[prefixB]) {
							return urutanBidang[prefixA] - urutanBidang[prefixB];
						}
						return a.kode.localeCompare(b.kode); 
					})
					.map(x => [
						getBidangLayanan(x.bidang), 
						x.bidang, 
						x.item_ya.sort((n1, n2) => n1 - n2).join(", ")
					]);
					
				if(dataTabelG.length === 0) dataTabelG = [["-", "Tidak terdeteksi masalah", "-"]];

				doc.autoTable({ 
					startY: nY + 2, 
					margin: { left: mLeft, right: mRight, bottom: mBottom }, 
					head: [['Bidang Layanan', 'Fokus Masalah', 'Nomor Butir Instrumen']], 
					body: dataTabelG, 
					theme: 'grid', 
					headStyles: corpHeadStyles, 
					styles: corpStyles, 
					columnStyles: { 
						0: { cellWidth: 35 }, 
						1: { cellWidth: 55 }, 
						2: { halign: 'left', fontStyle: 'bold' } 
					} 
				});

				// =========================================================
				// TANDA TANGAN GURU BK
				// =========================================================
				nY = doc.lastAutoTable.finalY + 10;
				if (nY > (297 - mBottom - 30)) { doc.addPage("a4", "portrait"); nY = mTop; }
				
				doc.setFont(SUPERAPP_FONT, "normal"); doc.setFontSize(10);
				const signX = currentWidth - mRight - 60;
				doc.text(`${SUPERAPP_KOTA()}, ${formatTglTtd}`, signX, nY); 
				doc.text("Guru Bimbingan dan Konseling,", signX, nY + 5);
				doc.setFont(SUPERAPP_FONT, "bold"); doc.text(document.getElementById('guruProfileName').innerText, signX, nY + 25);
				doc.setFont(SUPERAPP_FONT, "normal"); doc.text(SUPERAPP_SAYA(document.getElementById('guruProfileNIP').innerText.replace(/NI[PY][:.]\s*/i,'')), signX, nY + 30);
				
				window.open(doc.output('bloburl'), '_blank');
				loadHide();
			} catch (err) { 
				loadHide(); 
				Swal.fire('Gagal Mencetak', err.message, 'error'); 
			}
		}
		
		// ================================================================
		// CETAK PER TINGKATAN — Render Tabel
		// ================================================================
		function renderTabelCetakTingkatan() {
			const selTahun = document.getElementById('filterTahunTingkatan');
			const selTingkat = document.getElementById('filterNamaTingkatan');

			// Isi dropdown tahun
			const tahunSet = [...new Set(dbHasil.map(h => h.ID_Tahun).filter(Boolean))];
			selTahun.innerHTML = '<option value="">— Semua Tahun —</option>';
			tahunSet.forEach(id => {
				const nama = (dbTahun.find(t => t.ID_Tahun === id) || {}).Nama_Tahun || id;
				selTahun.innerHTML += `<option value="${id}">${nama}</option>`;
			});

			// Isi dropdown tingkatan
			const tingkatSet = [...new Set(dbHasil.map(h => h.ID_Tingkat).filter(Boolean))];
			selTingkat.innerHTML = '<option value="">— Semua Tingkatan —</option>';
			tingkatSet.forEach(id => {
				const nama = (dbTingkat.find(t => t.ID_Tingkat === id) || {}).Nama_Tingkat || id;
				selTingkat.innerHTML += `<option value="${id}">${nama}</option>`;
			});

			// Bangun data: group by ID_Tingkat + ID_Tahun
			const grouped = {};
			dbHasil.forEach(h => {
				const siswa = dbSiswa.find(s => s.ID_Siswa === h.ID_Siswa) || {};
				const key = `${h.ID_Tingkat}||${h.ID_Tahun}`;
				if (!grouped[key]) {
					grouped[key] = {
						idTingkat: h.ID_Tingkat,
						idTahun:   h.ID_Tahun,
						kelasList: new Set(),
						hasilList: []
					};
				}
				if (siswa.Kelas) grouped[key].kelasList.add(siswa.Kelas);
				grouped[key].hasilList.push(h);
			});

			const dataTingkatan = Object.keys(grouped).sort().map(key => {
				const g = grouped[key];
				g.terdaftar = dbSiswa.filter(s => s.ID_Tingkat === g.idTingkat).length;
				g.jumlahKelas = g.kelasList.size;
				return g;
			});

			buatPaginasi(dataTingkatan, renderTblTingkatanPage, 'infoTingkatan', 'btnTingkatan');
		}

		function renderTblTingkatanPage(slice, start) {
			const tbody = document.querySelector('#tblCetakTingkatan tbody');
			tbody.innerHTML = '';
			slice.forEach((g, i) => {
				const namaTingkatTbl = (dbTingkat.find(t => t.ID_Tingkat === g.idTingkat) || {}).Nama_Tingkat || g.idTingkat;
				const namaTahunTbl   = (dbTahun.find(t => t.ID_Tahun === g.idTahun) || {}).Nama_Tahun || g.idTahun;
				tbody.innerHTML += `<tr
					data-tingkat="${g.idTingkat}"
					data-tahun="${g.idTahun}">
					<td style="font-weight:700;color:var(--ink-400);">${start + i + 1}</td>
					<td style="font-weight:700;color:var(--ink-000);">${namaTingkatTbl}</td>
					<td>${namaTahunTbl}</td>
					<td><span class="badge-aktif">${g.jumlahKelas} Kelas</span></td>
					<td><span class="badge-aktif">${g.hasilList.length} Siswa</span></td>
					<td>${g.terdaftar} Siswa</td>
					<td style="text-align:right;">
						<button class="btn-print-sm" onclick="cetakPDFTingkatan('${g.idTingkat}','${g.idTahun}')">
							<i class="fas fa-print"></i> Cetak PDF
						</button>
					</td>
				</tr>`;
			});
		}

		function filterTabelCetakTingkatan() {
			const tahun   = document.getElementById('filterTahunTingkatan').value;
			const tingkat = document.getElementById('filterNamaTingkatan').value;
			document.querySelectorAll('#tblCetakTingkatan tbody tr').forEach(tr => {
				const cocokTahun   = !tahun   || tr.dataset.tahun   === tahun;
				const cocokTingkat = !tingkat || tr.dataset.tingkat === tingkat;
				tr.style.display = cocokTahun && cocokTingkat ? '' : 'none';
			});
		}

		// ================================================================
		// CETAK PER TINGKATAN — Fungsi PDF
		// ================================================================
		async function cetakPDFTingkatan(idTingkat, idTahun) {
			try {
				loadShow("Menyiapkan Data Tingkatan...");

				const [resThn, resTingkatRef, resProg] = await Promise.all([
					fetchAPI("read&sheet=Tahun Ajaran"),
					fetchAPI("read&sheet=Tingkat Kelas"),
					fetchAPI("read&sheet=Program Layanan")
				]);
				const dbProg      = resProg.data || [];
				const namaTahun   = ((resThn.data || []).find(t => t.ID_Tahun   === idTahun)   || {}).Nama_Tahun   || idTahun;
				const namaTingkat = ((resTingkatRef.data || []).find(t => t.ID_Tingkat === idTingkat) || {}).Nama_Tingkat || idTingkat;

				// Kumpulkan semua hasil untuk tingkatan ini
				const hasilTingkat = dbHasil.filter(h => h.ID_Tingkat === idTingkat && h.ID_Tahun === idTahun);
				if (!hasilTingkat.length) {
					loadHide();
					return Swal.fire('Info', 'Belum ada data untuk tingkatan ini.', 'info');
				}

				const siswaTingkat = dbSiswa.filter(s => s.ID_Tingkat === idTingkat);
				const kelasList    = [...new Set(siswaTingkat.map(s => s.Kelas).filter(Boolean))].sort();

				// ── Helper ──────────────────────────────────────────────
				const getBidang = (nama) => {
					const t = String(nama).toLowerCase();
					if (t.includes("kesehatan")||t.includes("spiritual")||t.includes("fisik")||t.includes("mental")||t.includes("moral")||t.includes("jasmani")||t.includes("psikologis")||t.includes("agama")) return "Pribadi";
					if (t.includes("teman")||t.includes("keluarga")||t.includes("sosial")||t.includes("digital")||t.includes("asuh")||t.includes("pergaulan")||t.includes("hubungan")||t.includes("etika")) return "Sosial";
					if (t.includes("belajar")||t.includes("waktu")||t.includes("akademik")||t.includes("literasi")||t.includes("motivasi")||t.includes("prestasi")||t.includes("kebiasaan")) return "Belajar";
					return "Karier";
				};

				const rakitProgT = (kodeBidang) => {
					const programs = dbProg.filter(p => p.ID_Bidang_Tes === kodeBidang && p.ID_Tingkat === idTingkat);
					if (!programs.length) return { kat:"-", strat:"-", topik:"-", tjn:"-", met:"-", ev:"-" };
					if (programs.length === 1) {
						const p = programs[0];
						return { kat: p.Kategori||"-", strat: p.Strategi_Layanan||"-", topik: p.Topik_Materi||"-", tjn: p.Tujuan_Layanan||"-", met: `${p.Metode||"-"} (${p.Media||"-"})`, ev: p.Evaluasi||"-" };
					}
					let r = { kat:"", strat:"", topik:"", tjn:"", met:"", ev:"" };
					programs.forEach((p, i) => {
						const no = `${i+1}. `, br = i < programs.length-1 ? "\n" : "";
						r.kat   += `${no}${p.Kategori||"-"}${br}`;
						r.strat += `${no}${p.Strategi_Layanan||"-"}${br}`;
						r.topik += `${no}${p.Topik_Materi||"-"}${br}`;
						r.tjn   += `${no}${p.Tujuan_Layanan||"-"}${br}`;
						r.met   += `${no}${p.Metode||"-"} (${p.Media||"-"})${br}`;
						r.ev    += `${no}${p.Evaluasi||"-"}${br}`;
					});
					return r;
				};

				// ── Agregasi Skor Tingkatan ──────────────────────────────
				const ttlPerBidang = {}, yesPerBidang = {}, skorPerBidang = {};
				hasilTingkat.forEach(h => {
					let bdl = {}; try { bdl = JSON.parse(h.Skor_Akhir); } catch(e) { return; }
					(bdl.seluruh || []).forEach(x => {
						ttlPerBidang[x.kode]  = (ttlPerBidang[x.kode]  || 0) + 1;
						yesPerBidang[x.kode]  = (yesPerBidang[x.kode]  || 0) + x.pct;
						skorPerBidang[x.kode] = (skorPerBidang[x.kode] || 0) + x.skor;
					});
				});

				const urutan = Object.keys(KAMUS_AUM);
				const rincianTingkat = urutan
					.filter(k => ttlPerBidang[k])
					.map(k => ({
						kode:  k,
						bidang: KAMUS_AUM[k] || k,
						pct:   Math.round(yesPerBidang[k] / ttlPerBidang[k]),
						skor:  skorPerBidang[k]
					}))
					.sort((a, b) => b.pct - a.pct);

				// Rekap 4 bidang
				const rekap4 = { "Pribadi":{total:0,count:0}, "Sosial":{total:0,count:0}, "Belajar":{total:0,count:0}, "Karier":{total:0,count:0} };
				rincianTingkat.forEach(x => { const b = getBidang(x.bidang); rekap4[b].total += x.pct; rekap4[b].count += 1; });

				// Peta risiko
				let stabil=0, waspada=0, krisis=0, siswaKrisis=[];
				hasilTingkat.forEach(h => {
					let bdl={}; try{bdl=JSON.parse(h.Skor_Akhir);}catch(e){}
					const allPct=(bdl.seluruh||[]).map(x=>x.pct);
					const rata=allPct.length?Math.round(allPct.reduce((a,b)=>a+b,0)/allPct.length):0;
					const siswa=dbSiswa.find(s=>s.ID_Siswa===h.ID_Siswa)||{Nama_Siswa:h.ID_Siswa,Kelas:'-'};
					if(rata>=71){krisis++; siswaKrisis.push({nama:siswa.Nama_Siswa,kelas:siswa.Kelas,rata});}
					else if(rata>=41) waspada++;
					else stabil++;
				});

				// Proporsi E & F
				let totalSkorYa=0, mapKat={}, mapStrat={};
				rincianTingkat.forEach(x => {
					totalSkorYa += x.skor;
					const refs = dbProg.filter(p=>p.ID_Bidang_Tes===x.kode&&p.ID_Tingkat===idTingkat);
					if (refs.length === 0) {
						mapKat["Belum Terpetakan"] = (mapKat["Belum Terpetakan"] || 0) + x.skor;
						mapStrat["Belum Terpetakan"] = (mapStrat["Belum Terpetakan"] || 0) + x.skor;
					} else {
						const bagi = x.skor / refs.length;
						refs.forEach(ref => {
							const kat   = ref.Kategori         || "Belum Terpetakan";
							const strat = ref.Strategi_Layanan || "Belum Terpetakan";
							mapKat[kat]   = (mapKat[kat]   || 0) + bagi;
							mapStrat[strat] = (mapStrat[strat] || 0) + bagi;
						});
					}
				});
				const dataKat   = Object.keys(mapKat).map(k=>({nama:k,skor:Math.round(mapKat[k]),pct:totalSkorYa>0?Math.round((mapKat[k]/totalSkorYa)*100):0})).sort((a,b)=>b.pct-a.pct);
				const dataStrat = Object.keys(mapStrat).map(k=>({nama:k,skor:Math.round(mapStrat[k]),pct:totalSkorYa>0?Math.round((mapStrat[k]/totalSkorYa)*100):0})).sort((a,b)=>b.pct-a.pct);
				const topKat   = dataKat[0]   || {nama:"-",pct:0};
				const topStrat = dataStrat[0] || {nama:"-",pct:0};

				const descMap = { "Pribadi":"Pengembangan potensi diri, penyelesaian masalah psikologis.", "Sosial":"Kemampuan beradaptasi dan berinteraksi sehat.", "Belajar":"Pembentukan kebiasaan belajar efektif, motivasi.", "Karier":"Pemetaan bakat, minat, serta perencanaan masa depan." };
				const formatTglTtd = tglCetak();

				// ── Setup Gaya PDF ───────────────────────────────────────
				const { jsPDF } = window.jspdf;
				const doc = new jsPDF('p','mm','a4');
				const mL=20, mR=20, mT=20, mB=20;
				let cW=doc.internal.pageSize.getWidth(), cX=cW/2;

				const cSty  = { font: SUPERAPP_FONT, fontSize:8.5, halign:'center', valign:'middle', lineColor:[0,0,0], lineWidth:0.2, textColor:[0,0,0], cellPadding:1.5 };
				const cHead = { fillColor:[230,230,230], textColor:[0,0,0], fontStyle:'bold', halign:'center', valign:'middle', lineColor:[0,0,0], lineWidth:0.2, cellPadding:1.5 };

				const sGrp  = { font: SUPERAPP_FONT, fontSize:9, fontStyle:'bold', halign:'center', valign:'middle', fillColor:[230,230,230], textColor:[0,0,0], lineColor:[0,0,0], lineWidth:0.2, cellPadding:{top:2.5,bottom:2.5,left:3,right:3} };
				const sSub  = { font: SUPERAPP_FONT, fontSize:8, fontStyle:'bold', halign:'center', valign:'middle', fillColor:[230,230,230], textColor:[0,0,0], lineColor:[0,0,0], lineWidth:0.2, cellPadding:1.5 };
				const sIsi  = { font: SUPERAPP_FONT, fontSize:8, halign:'left', valign:'top', textColor:[0,0,0], lineColor:[0,0,0], lineWidth:0.2, cellPadding:{top:2,bottom:2,left:3,right:3} };
				const colW  = { kat:33, strat:38, topik:38, tjn:52, met:48 };

				// ── KOP SURAT ────────────────────────────────────────────
				const [logoKiriB64, logoKananB64] = await Promise.all([
					urlToBase64(dbSekolah.Logo_Kiri  || ''),
					urlToBase64(dbSekolah.Logo_Kanan || '')
				]);
				cetakLogoAman(doc, logoKiriB64,  mL,       mT-4, 22, 22);
				cetakLogoAman(doc, logoKananB64, cW-mR-22, mT-4, 22, 22);

				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(14);
				doc.text(dbSekolah.Pemerintah   || '',               cX, mT,     {align:"center"});
				doc.text(dbSekolah.Instansi     || 'DINAS PENDIDIKAN DAN KEBUDAYAAN', cX, mT+6,   {align:"center"});
				const h3 = (window.SUPERAPP_IDENTITAS || {}).header3 ? 6 : 0; if (h3) doc.text((window.SUPERAPP_IDENTITAS || {}).header3, cX, mT + 12, { align: 'center' });
				doc.setFontSize(16);
				doc.text(dbSekolah.Nama_Sekolah || 'SEKOLAH KITA',                    cX, mT+13 + h3,  {align:"center"});
				doc.setFontSize(14);
				doc.text((window.SUPERAPP_IDENTITAS?.judul_bk || 'BIMBINGAN DAN KONSELING').toUpperCase(),                                   cX, mT+19 + h3,  {align:"center"});
				doc.setFont(SUPERAPP_FONT,"normal"); doc.setFontSize(10);
				const extraY2 = cetakAlamatSekolah(doc, dbSekolah.Alamat || '', cX, mT+24 + h3, { geser: h3 });
				doc.setLineWidth(0.8); doc.line(mL, mT+28+extraY2, cW-mR, mT+28+extraY2);
				doc.setLineWidth(0.3); doc.line(mL, mT+29.5+extraY2, cW-mR, mT+29.5+extraY2);

				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(12);
				doc.text("LAPORAN ANALISIS KEBUTUHAN SISWA PER TINGKATAN (AUM - ONLINE)", cX, mT+35+extraY2, {align:"center"});

				doc.autoTable({
					startY: mT+38+extraY2, margin:{left:mL,right:mR},
					body:[
						['Tingkatan',':', namaTingkat, 'Tahun Ajaran', ':', namaTahun],
						['Total Kelas',':', `${kelasList.length} Kelas`, 'Peserta Mengisi', ':', `${hasilTingkat.length} dari ${siswaTingkat.length} Siswa`]
					],
					theme:'plain',
					styles:{font: SUPERAPP_FONT,fontSize:10,cellPadding:1,textColor:[0,0,0]},
					columnStyles:{0:{fontStyle:'bold',cellWidth:28},1:{cellWidth:3},2:{cellWidth:55},3:{fontStyle:'bold',cellWidth:35},4:{cellWidth:3},5:{cellWidth:35}}
				});

				let nY = doc.lastAutoTable.finalY + 6;

				// ── BAGIAN A — Partisipasi Per Kelas ─────────────────────
				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(11);
				doc.text("A. Rekapitulasi Partisipasi Per Kelas", mL, nY);
				const dataA = kelasList.map(k => {
					const terdaftar = dbSiswa.filter(s=>s.Kelas===k&&s.ID_Tingkat===idTingkat).length;
					const mengisi   = hasilTingkat.filter(h=>{const s=dbSiswa.find(x=>x.ID_Siswa===h.ID_Siswa)||{}; return s.Kelas===k;}).length;
					const pct       = terdaftar>0 ? Math.round((mengisi/terdaftar)*100) : 0;
					return [k, `${terdaftar} Siswa`, `${mengisi} Siswa`, `${pct}%`];
				});
				doc.autoTable({
					startY:nY+2, margin:{left:mL,right:mR,bottom:mB},
					head:[['Kelas','Terdaftar','Mengisi','Partisipasi']],
					body:dataA, theme:'grid', headStyles:cHead, styles:cSty
				});

				// ── BAGIAN B — Peta Risiko ────────────────────────────────
				nY = doc.lastAutoTable.finalY + 6;
				if(nY>(297-mB-30)){doc.addPage();nY=mT;cW=doc.internal.pageSize.getWidth();}
				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(11);
				doc.text("B. Peta Risiko Tingkatan", mL, nY);
				doc.autoTable({
					startY:nY+2, margin:{left:mL,right:mR,bottom:mB},
					head:[['Kategori','Jumlah Siswa','Persentase','Rentang','Keterangan']],
					body:[
						['STABIL',  `${stabil} Siswa`,  `${Math.round((stabil /hasilTingkat.length)*100)}%`,'0% - 40%', 'Kondisi adaptif, bimbingan preventif.'],
						['WASPADA', `${waspada} Siswa`, `${Math.round((waspada/hasilTingkat.length)*100)}%`,'41% - 70%','Ada indikasi hambatan, perlu pemantauan.'],
						['KRISIS',  `${krisis} Siswa`,  `${Math.round((krisis /hasilTingkat.length)*100)}%`,'> 71%',    'Perlu konseling individual segera.']
					],
					theme:'grid', headStyles:cHead, styles:cSty,
					columnStyles:{0:{cellWidth:22},1:{cellWidth:28},2:{cellWidth:20},3:{cellWidth:22},4:{halign:'left'}}
				});

				// ── BAGIAN C — Rekapitulasi 4 Bidang ─────────────────────
				nY = doc.lastAutoTable.finalY + 6;
				if(nY>(297-mB-30)){doc.addPage();nY=mT;cW=doc.internal.pageSize.getWidth();}
				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(11);
				doc.text("C. Rekapitulasi 4 Bidang Layanan Dasar (Rata-rata Tingkatan)", mL, nY);
				const dataC = Object.keys(rekap4).map(k=>{
					const avg=rekap4[k].count>0?Math.round(rekap4[k].total/rekap4[k].count):0;
					const ket=avg>=60?"Tinggi (Prioritas)":(avg>=30?"Sedang (Perhatian)":"Rendah (Stabil)");
					return [k, descMap[k]||"-", `${avg}%`, ket];
				});
				doc.autoTable({
					startY:nY+2, margin:{left:mL,right:mR,bottom:mB},
					head:[['Bidang Layanan','Deskripsi / Fokus Pembinaan','Rata-rata','Keterangan']],
					body:dataC, theme:'grid', headStyles:cHead, styles:cSty,
					columnStyles:{1:{halign:'left'}}
				});

				// ── BAGIAN D — Rincian Area Masalah ──────────────────────
				nY = doc.lastAutoTable.finalY + 6;
				if(nY>(297-mB-30)){doc.addPage();nY=mT;cW=doc.internal.pageSize.getWidth();}
				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(11);
				doc.text("D. Rincian Pemetaan Seluruh Area Masalah Tingkatan", mL, nY);
				const rincianUrut = urutan.filter(k=>ttlPerBidang[k]).map(k=>({
					kode:k, bidang:KAMUS_AUM[k]||k,
					pct:Math.round(yesPerBidang[k]/ttlPerBidang[k]),
					skor:skorPerBidang[k]
				}));
				doc.autoTable({
					startY:nY+2, margin:{left:mL,right:mR,bottom:mB},
					head:[['Bidang','Area Kebutuhan / Masalah','Rata-rata Tingkatan','Total Skor']],
					body:rincianUrut.map(x=>[getBidang(x.bidang),x.bidang,`${x.pct}%`,`${x.skor} Indikator`]),
					theme:'grid', headStyles:cHead, styles:cSty,
					columnStyles:{1:{halign:'left'}}
				});

				// ── BAGIAN E — Program Layanan Seluruh Area (Landscape) ──
				doc.addPage("a4","landscape");
				cW=doc.internal.pageSize.getWidth(); nY=mT;
				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(11);
				doc.text("E. Rekomendasi Program Layanan Tingkatan (Seluruh Area, Diurutkan Prioritas Tertinggi)", mL, nY);
				nY += 5;

				rincianTingkat.forEach((x, idx) => {
					const p   = rakitProgT(x.kode);
					const lbl = `${idx + 1}.   ${getBidang(x.bidang).toUpperCase()}  —  ${x.bidang}  (${x.pct}%)`;

					if (nY + 30 > (doc.internal.pageSize.getHeight() - mB)) {
						doc.addPage("a4", "landscape");
						cW = doc.internal.pageSize.getWidth();
						nY = mT;
					}

					doc.autoTable({
						startY: nY,
						margin: { left: mL, right: mR, bottom: mB },
						head: [
							[{ content: lbl, colSpan: 6, styles: sGrp }],
							[
								{ content: 'Kategori',          styles: sSub },
								{ content: 'Strategi Layanan',  styles: sSub },
								{ content: 'Topik Materi',      styles: sSub },
								{ content: 'Tujuan Intervensi', styles: sSub },
								{ content: 'Metode & Media',    styles: sSub },
								{ content: 'Evaluasi',          styles: sSub },
							]
						],
						body: [[
							{ content: p.kat,   styles: sIsi },
							{ content: p.strat, styles: sIsi },
							{ content: p.topik, styles: sIsi },
							{ content: p.tjn,   styles: sIsi },
							{ content: p.met,   styles: sIsi },
							{ content: p.ev,    styles: sIsi },
						]],
						theme: 'plain',
						columnStyles: {
							0: { cellWidth: colW.kat   },
							1: { cellWidth: colW.strat },
							2: { cellWidth: colW.topik },
							3: { cellWidth: colW.tjn   },
							4: { cellWidth: colW.met   },
							5: { cellWidth: 'auto'     },
						},
						showHead: 'firstPage',
					});

					nY = doc.lastAutoTable.finalY + 3;
				});

				// ── BAGIAN G — Proporsi Kategori & Strategi (Portrait) ───
				doc.addPage("a4","portrait");
				cW=doc.internal.pageSize.getWidth(); cX=cW/2; nY=mT;

				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(11);
				doc.text("G. Analisis Proporsi Komponen Kategori Layanan (Tingkatan)", mL, nY);
				doc.autoTable({
					startY:nY+2, margin:{left:mL,right:mR,bottom:mB},
					head:[['Komponen Kategori Layanan BK','Jumlah Indikator','Persentase Beban']],
					body:dataKat.map(x=>[x.nama,`${x.skor} Indikator`,`${x.pct}%`]),
					theme:'grid', headStyles:cHead, styles:cSty
				});
				nY=doc.lastAutoTable.finalY+4;
				doc.setFont(SUPERAPP_FONT,"italic"); doc.setFontSize(10);
				const tG=`Kesimpulan: Beban penanganan tertinggi di tingkatan ${namaTingkat} menunjukkan kebutuhan layanan ${topKat.nama} sebesar ${topKat.pct}%.`;
				doc.text(doc.splitTextToSize(tG,cW-mL-mR),mL,nY);
				nY+=(doc.splitTextToSize(tG,cW-mL-mR).length*4)+6;

				if(nY>(297-mB-40)){doc.addPage("a4","portrait");nY=mT;cW=doc.internal.pageSize.getWidth();}

				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(11);
				doc.text("H. Analisis Proporsi Strategi Layanan (Tingkatan)", mL, nY);
				doc.autoTable({
					startY:nY+2, margin:{left:mL,right:mR,bottom:mB},
					head:[['Rekomendasi Strategi Layanan','Jumlah Indikator','Skala Kesesuaian']],
					body:dataStrat.map(x=>[x.nama,`${x.skor} Indikator`,`${x.pct}%`]),
					theme:'grid', headStyles:cHead, styles:cSty
				});
				nY=doc.lastAutoTable.finalY+4;
				doc.setFont(SUPERAPP_FONT,"italic"); doc.setFontSize(10);
				const tH=`Kesimpulan: Strategi intervensi paling relevan untuk tingkatan ${namaTingkat} adalah ${topStrat.nama} dengan skala kesesuaian ${topStrat.pct}%.`;
				doc.text(doc.splitTextToSize(tH,cW-mL-mR),mL,nY);
				nY+=(doc.splitTextToSize(tH,cW-mL-mR).length*4)+8;

				// ── BAGIAN I — Daftar Siswa Prioritas (KRISIS) ───────────
				if(nY>(297-mB-40)){doc.addPage("a4","portrait");nY=mT;cW=doc.internal.pageSize.getWidth();}
				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(11);
				doc.text("I. Daftar Siswa Prioritas Penanganan (Status KRISIS)", mL, nY);
				const dataI = siswaKrisis.length>0
					? siswaKrisis.sort((a,b)=>b.rata-a.rata).map((s,i)=>[i+1,s.nama,s.kelas,`${s.rata}%`,"Konseling Individual Segera"])
					: [["-","Tidak ada siswa berstatus KRISIS","-","-","-"]];
				doc.autoTable({
					startY:nY+2, margin:{left:mL,right:mR,bottom:mB},
					head:[['No.','Nama Siswa','Kelas','Rata-rata Kebutuhan','Keterangan']],
					body:dataI, theme:'grid', headStyles:cHead, styles:cSty,
					columnStyles:{1:{halign:'left'},4:{halign:'left'}}
				});

				// ── TANDA TANGAN ─────────────────────────────────────────
				nY=doc.lastAutoTable.finalY+12;
				if(nY>(297-mB-30)){doc.addPage("a4","portrait");nY=mT;}
				doc.setFont(SUPERAPP_FONT,"normal"); doc.setFontSize(10);
				const signX=cW-mR-65;
				doc.text(`${SUPERAPP_KOTA()}, ${formatTglTtd}`, signX, nY);
				doc.text("Guru Bimbingan dan Konseling,", signX, nY+5);
				doc.setFont(SUPERAPP_FONT,"bold");
				doc.text(document.getElementById('guruProfileName').innerText, signX, nY+25);
				doc.setFont(SUPERAPP_FONT,"normal");
				doc.text(SUPERAPP_SAYA(document.getElementById('guruProfileNIP').innerText.replace(/NI[PY][:.]\s*/i,'')), signX, nY+30);

				window.open(doc.output('bloburl'), '_blank');
				loadHide();

			} catch(err) {
				loadHide();
				Swal.fire('Gagal Mencetak', err.message, 'error');
			}
		}
		
		// ================================================================
		// CETAK PERKELAS — Render Tabel & Fungsi PDF
		// ================================================================

		function renderTabelCetakKelas() {
			// Isi dropdown filter tahun
			const selTahun = document.getElementById('filterTahunKelas');
			const selKelas = document.getElementById('filterNamaKelas');
			const tahunSet = [...new Set(dbHasil.map(h => h.ID_Tahun).filter(Boolean))];
			selTahun.innerHTML = '<option value="">— Semua Tahun —</option>';
			tahunSet.forEach(id => {
				const nama = (dbTahun.find(t => t.ID_Tahun === id) || {}).Nama_Tahun || id;
				selTahun.innerHTML += `<option value="${id}">${nama}</option>`;
			});

			const kelasSet = [...new Set(dbSiswa.map(s => s.Kelas).filter(Boolean))].sort();
			selKelas.innerHTML = '<option value="">— Semua Kelas —</option>';
			kelasSet.forEach(k => selKelas.innerHTML += `<option value="${k}">${k}</option>`);

			// Bangun baris tabel: group by Kelas + ID_Tahun
			const grouped = {};
			dbHasil.forEach(h => {
				const siswa = dbSiswa.find(s => s.ID_Siswa === h.ID_Siswa) || {};
				const key = `${siswa.Kelas}||${h.ID_Tahun}||${h.ID_Tingkat}`;
				if (!grouped[key]) grouped[key] = { kelas: siswa.Kelas || '-', tingkat: h.ID_Tingkat || '-', tahun: h.ID_Tahun || '-', hasilList: [] };
				grouped[key].hasilList.push(h);
			});

			const dataKelas = Object.keys(grouped).sort().map(key => {
				const g = grouped[key];
				g.terdaftar = dbSiswa.filter(s => s.Kelas === g.kelas && s.ID_Tingkat === g.tingkat).length;
				return g;
			});
			buatPaginasi(dataKelas, renderTblKelasPage, 'infoKelas', 'btnKelas');
		}

		function filterTabelCetakKelas() {
			const tahun = document.getElementById('filterTahunKelas').value;
			const kelas = document.getElementById('filterNamaKelas').value;
			document.querySelectorAll('#tblCetakKelas tbody tr').forEach(tr => {
				const cocokTahun = !tahun || tr.dataset.tahun === tahun;
				const cocokKelas = !kelas || tr.dataset.kelas === kelas;
				tr.style.display = cocokTahun && cocokKelas ? '' : 'none';
			});
		}

		async function cetakPDFKelas(namaKelas, idTahun, idTingkat) {
			try {
				loadShow("Menyiapkan Data Kelas...");

				// --- Ambil data program & referensi ---
				const [resThn, resTingkatRef, resProg] = await Promise.all([
					fetchAPI("read&sheet=Tahun Ajaran"),
					fetchAPI("read&sheet=Tingkat Kelas"),
					fetchAPI("read&sheet=Program Layanan")
				]);
				const dbProg       = resProg.data || [];
				const namaTahun    = ((resThn.data || []).find(t => t.ID_Tahun === idTahun) || {}).Nama_Tahun || idTahun;
				const namaTingkat  = ((resTingkatRef.data || []).find(t => t.ID_Tingkat === idTingkat) || {}).Nama_Tingkat || idTingkat;

				// --- Kumpulkan hasil siswa kelas ini ---
				const hasilKelas = dbHasil.filter(h => {
					const s = dbSiswa.find(x => x.ID_Siswa === h.ID_Siswa) || {};
					return s.Kelas === namaKelas && h.ID_Tahun === idTahun;
				});
				if (hasilKelas.length === 0) { loadHide(); return Swal.fire('Info', 'Belum ada siswa yang mengisi untuk kelas ini.', 'info'); }

				const siswaKelas    = dbSiswa.filter(s => s.Kelas === namaKelas && s.ID_Tingkat === idTingkat);
				const belumPartisipasi = siswaKelas.filter(s => !hasilKelas.some(h => h.ID_Siswa === s.ID_Siswa));

				// --- Helper ---
				const getBidangLayanan = (nama) => {
					const t = String(nama).toLowerCase();
					if (t.includes("kesehatan") || t.includes("spiritual") || t.includes("fisik") || t.includes("mental") || t.includes("moral") || t.includes("jasmani") || t.includes("psikologis") || t.includes("agama")) return "Pribadi";
					if (t.includes("teman") || t.includes("keluarga") || t.includes("sosial") || t.includes("digital") || t.includes("asuh") || t.includes("pergaulan") || t.includes("hubungan") || t.includes("etika")) return "Sosial";
					if (t.includes("belajar") || t.includes("waktu") || t.includes("akademik") || t.includes("literasi") || t.includes("motivasi") || t.includes("prestasi") || t.includes("kebiasaan")) return "Belajar";
					return "Karier";
				};

				const rakitProg = (kodeBidang) => {
					const programs = dbProg.filter(p => p.ID_Bidang_Tes === kodeBidang && p.ID_Tingkat === idTingkat);
					if (!programs.length) return { kat: "-", strat: "-", topik: "-", tjn: "-", met: "-", ev: "-" };
					if (programs.length === 1) {
						const p = programs[0];
						return {
							kat:   p.Kategori          || "-",
							strat: p.Strategi_Layanan  || "-",
							topik: p.Topik_Materi      || "-",
							tjn:   p.Tujuan_Layanan    || "-",
							met:   `${p.Metode || "-"} (${p.Media || "-"})`,
							ev:    p.Evaluasi          || "-"
						};
					}
					let r = { kat: "", strat: "", topik: "", tjn: "", met: "", ev: "" };
					programs.forEach((p, i) => {
						const no = `${i + 1}. `, br = i < programs.length - 1 ? "\n" : "";
						r.kat   += `${no}${p.Kategori         || "-"}${br}`;
						r.strat += `${no}${p.Strategi_Layanan || "-"}${br}`;
						r.topik += `${no}${p.Topik_Materi     || "-"}${br}`;
						r.tjn   += `${no}${p.Tujuan_Layanan   || "-"}${br}`;
						r.met   += `${no}${p.Metode || "-"} (${p.Media || "-"})${br}`;
						r.ev    += `${no}${p.Evaluasi         || "-"}${br}`;
					});
					return r;
				};

				// --- Agregasi skor kelas ---
				// Akumulasi per sub-bidang
				const ttlPerBidang = {}, yesPerBidang = {}, skorPerBidang = {};
				hasilKelas.forEach(h => {
					let bdl = {};
					try { bdl = JSON.parse(h.Skor_Akhir); } catch(e) { return; }
					(bdl.seluruh || []).forEach(x => {
						ttlPerBidang[x.kode]  = (ttlPerBidang[x.kode]  || 0) + 1;          // jumlah siswa yang punya data kode ini
						yesPerBidang[x.kode]  = (yesPerBidang[x.kode]  || 0) + x.pct;      // akumulasi pct
						skorPerBidang[x.kode] = (skorPerBidang[x.kode] || 0) + x.skor;     // akumulasi skor mentah
					});
				});

				// Rata-rata pct per sub-bidang, urutkan sesuai KAMUS_AUM agar konsisten
				const urutan = Object.keys(KAMUS_AUM);
				const rincianKelas = urutan
					.filter(k => ttlPerBidang[k])
					.map(k => ({
						kode:   k,
						bidang: KAMUS_AUM[k] || k,
						pct:    Math.round(yesPerBidang[k] / ttlPerBidang[k]),
						skor:   skorPerBidang[k]
					}))
					.sort((a, b) => b.pct - a.pct);   // urutkan tertinggi→terendah untuk bagian D

				// Rekap 4 bidang
				const rekap4 = { "Pribadi": { total: 0, count: 0 }, "Sosial": { total: 0, count: 0 }, "Belajar": { total: 0, count: 0 }, "Karier": { total: 0, count: 0 } };
				rincianKelas.forEach(x => { const b = getBidangLayanan(x.bidang); rekap4[b].total += x.pct; rekap4[b].count += 1; });

				// Peta risiko kelas
				let stabil = 0, waspada = 0, krisis = 0, siswaKrisis = [];
				hasilKelas.forEach(h => {
					let bdl = {}; try { bdl = JSON.parse(h.Skor_Akhir); } catch(e) {}
					const allPct = (bdl.seluruh || []).map(x => x.pct);
					const rata   = allPct.length ? Math.round(allPct.reduce((a, b) => a + b, 0) / allPct.length) : 0;
					const siswa  = dbSiswa.find(s => s.ID_Siswa === h.ID_Siswa) || { Nama_Siswa: h.ID_Siswa };
					if (rata >= 71)       { krisis++;  siswaKrisis.push({ nama: siswa.Nama_Siswa, rata }); }
					else if (rata >= 41)  { waspada++; }
					else                  { stabil++;  }
				});

				// Analisis proporsi E & F (agregat kelas)
				let totalSkorYaKelas = 0, mapKategoriKelas = {}, mapStrategiKelas = {};
				rincianKelas.forEach(x => {
					totalSkorYaKelas += x.skor;
					const refProgs = dbProg.filter(p => p.ID_Bidang_Tes === x.kode && p.ID_Tingkat === idTingkat);
					if (refProgs.length === 0) {
						mapKategoriKelas["Belum Terpetakan"]   = (mapKategoriKelas["Belum Terpetakan"]   || 0) + x.skor;
						mapStrategiKelas["Belum Terpetakan"]   = (mapStrategiKelas["Belum Terpetakan"]   || 0) + x.skor;
					} else {
						const bagi = x.skor / refProgs.length;
						refProgs.forEach(refProg => {
							const kat   = refProg.Kategori          || "Belum Terpetakan";
							const strat = refProg.Strategi_Layanan  || "Belum Terpetakan";
							mapKategoriKelas[kat]   = (mapKategoriKelas[kat]   || 0) + bagi;
							mapStrategiKelas[strat] = (mapStrategiKelas[strat] || 0) + bagi;
						});
					}
				});
				const dataKategoriKelas  = Object.keys(mapKategoriKelas).map(k => ({ nama: k, skor: Math.round(mapKategoriKelas[k]),  pct: totalSkorYaKelas > 0 ? Math.round((mapKategoriKelas[k]  / totalSkorYaKelas) * 100) : 0 })).sort((a, b) => b.pct - a.pct);
				const dataStrategiKelas  = Object.keys(mapStrategiKelas).map(k => ({ nama: k, skor: Math.round(mapStrategiKelas[k]), pct: totalSkorYaKelas > 0 ? Math.round((mapStrategiKelas[k] / totalSkorYaKelas) * 100) : 0 })).sort((a, b) => b.pct - a.pct);
				const topKatKelas   = dataKategoriKelas[0]  || { nama: "-", pct: 0 };
				const topStratKelas = dataStrategiKelas[0]  || { nama: "-", pct: 0 };

				const formatTglTtd = tglCetak();

				// ================================================================
				// INISIALISASI PDF
				// ================================================================
				const { jsPDF } = window.jspdf;
				const doc = new jsPDF('p', 'mm', 'a4');
				const mL = 20, mR = 20, mT = 20, mB = 20;
				let cW = doc.internal.pageSize.getWidth();
				let cX = cW / 2;

				const corpStyles     = { font: SUPERAPP_FONT, fontSize: 8.5, halign: 'center', valign: 'middle', lineColor: [0,0,0], lineWidth: 0.2, textColor: [0,0,0], cellPadding: 1.5 };
				const corpHeadStyles = { fillColor: [230,230,230], textColor: [0,0,0], fontStyle: 'bold', halign: 'center', valign: 'middle', lineColor: [0,0,0], lineWidth: 0.2, cellPadding: 1.5 };

				// ================================================================
				// HALAMAN 1 — PORTRAIT: Header, Identitas, Status Partisipasi, A, B, C
				// ================================================================

				// Header kop
				const [logoKiriB64, logoKananB64] = await Promise.all([
					urlToBase64(dbSekolah.Logo_Kiri  || ''),
					urlToBase64(dbSekolah.Logo_Kanan || '')
				]);
				cetakLogoAman(doc, logoKiriB64,  mL,           mT - 4, 22, 22);
				cetakLogoAman(doc, logoKananB64, cW - mR - 22, mT - 4, 22, 22);

				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(14);
				doc.text(`${dbSekolah.Pemerintah || ''}`, cX, mT, { align:"center" });
				doc.text(`${dbSekolah.Instansi   || 'DINAS PENDIDIKAN DAN KEBUDAYAAN'}`, cX, mT+6, { align:"center" });
				const h3 = (window.SUPERAPP_IDENTITAS || {}).header3 ? 6 : 0; if (h3) doc.text((window.SUPERAPP_IDENTITAS || {}).header3, cX, mT + 12, { align: 'center' });
				doc.setFontSize(16); doc.text(`${dbSekolah.Nama_Sekolah || 'SEKOLAH KITA'}`, cX, mT+13 + h3, { align:"center" });
				doc.setFontSize(14); doc.text((window.SUPERAPP_IDENTITAS?.judul_bk || 'BIMBINGAN DAN KONSELING').toUpperCase(), cX, mT+19 + h3, { align:"center" });
				doc.setFont(SUPERAPP_FONT,"normal"); doc.setFontSize(10);
				const extraY3 = cetakAlamatSekolah(doc, dbSekolah.Alamat || '', cX, mT+24 + h3, { geser: h3 });
				doc.setLineWidth(0.8); doc.line(mL, mT+28+extraY3, cW-mR, mT+28+extraY3);
				doc.setLineWidth(0.3); doc.line(mL, mT+29.5+extraY3, cW-mR, mT+29.5+extraY3);

				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(12);
				doc.text("LAPORAN ANALISIS KEBUTUHAN SISWA PERKELAS (AUM - ONLINE)", cX, mT+35+extraY3, { align:"center" });

				// Identitas kelas
				doc.autoTable({
					startY: mT+38+extraY3, margin: { left:mL, right:mR },
					body: [
						['Kelas', ':', namaKelas, 'Tahun Ajaran', ':', namaTahun],
						['Tingkat', ':', namaTingkat, 'Jumlah Peserta Mengisi', ':', `${hasilKelas.length} Siswa`]
					],
					theme: 'plain',
					styles: { font: SUPERAPP_FONT, fontSize:10, cellPadding:1, textColor:[0,0,0] },
					columnStyles: { 0:{fontStyle:'bold',cellWidth:25}, 1:{cellWidth:3}, 2:{cellWidth:55}, 3:{fontStyle:'bold',cellWidth:40}, 4:{cellWidth:3}, 5:{cellWidth:30} }
				});

				// Status partisipasi
				let nY = doc.lastAutoTable.finalY + 5;
				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(11);
				doc.text("Status Partisipasi Kelas", mL, nY);
				const dataPart = [
					['Terdaftar', `${siswaKelas.length} Siswa`, ''],
					['Sudah Mengisi', `${hasilKelas.length} Siswa`, `${Math.round((hasilKelas.length/siswaKelas.length)*100)}%`],
					['Belum Mengisi', `${belumPartisipasi.length} Siswa`, belumPartisipasi.map(s => s.Nama_Siswa).join(", ") || '-']
				];
				doc.autoTable({
					startY: nY+2, margin:{left:mL,right:mR},
					head:[['Status','Jumlah','Keterangan / Nama Siswa']],
					body: dataPart, theme:'grid', headStyles:corpHeadStyles, styles:corpStyles,
					columnStyles:{2:{halign:'left'}}
				});

				// Bagian A
				nY = doc.lastAutoTable.finalY + 6;
				const descMap = { "Pribadi":"Pengembangan potensi diri, penyelesaian masalah psikologis.", "Sosial":"Kemampuan beradaptasi dan berinteraksi sehat.", "Belajar":"Pembentukan kebiasaan belajar efektif, motivasi.", "Karier":"Pemetaan bakat, minat, serta perencanaan masa depan." };
				const dataTabelA = Object.keys(rekap4).map(k => {
					const avg = rekap4[k].count > 0 ? Math.round(rekap4[k].total / rekap4[k].count) : 0;
					const ket = avg >= 60 ? "Tinggi (Prioritas)" : (avg >= 30 ? "Sedang (Perhatian)" : "Rendah (Stabil)");
					return [k, descMap[k] || "-", `${avg}%`, ket];
				});
				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(11);
				doc.text("A. Rekapitulasi 4 Bidang Layanan Dasar (Rata-rata Kelas)", mL, nY);
				doc.autoTable({
					startY: nY+2, margin:{left:mL,right:mR,bottom:mB},
					head:[['Bidang Layanan','Deskripsi / Fokus Pembinaan','Rata-rata Kelas','Keterangan']],
					body: dataTabelA, theme:'grid', headStyles:corpHeadStyles, styles:corpStyles,
					columnStyles:{1:{halign:'left'}}
				});

				// Bagian B — urutan KAMUS_AUM (tidak di-sort ulang)
				nY = doc.lastAutoTable.finalY + 6;
				const rincianUrut = urutan.filter(k => ttlPerBidang[k]).map(k => ({
					kode:k, bidang:KAMUS_AUM[k]||k,
					pct: Math.round(yesPerBidang[k]/ttlPerBidang[k]),
					skor: skorPerBidang[k]
				}));
				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(11);
				doc.text("B. Rincian Pemetaan Seluruh Area Masalah Kelas", mL, nY);
				doc.autoTable({
					startY: nY+2, margin:{left:mL,right:mR,bottom:mB},
					head:[['Bidang','Area Kebutuhan / Masalah','Rata-rata Kelas','Total Skor']],
					body: rincianUrut.map(x => [getBidangLayanan(x.bidang), x.bidang, `${x.pct}%`, `${x.skor} Indikator`]),
					theme:'grid', headStyles:corpHeadStyles, styles:corpStyles,
					columnStyles:{1:{halign:'left'}}
				});

				// Bagian C — Peta Risiko
				nY = doc.lastAutoTable.finalY + 6;
				if (nY > (297 - mB - 30)) { doc.addPage(); nY = mT; cW = doc.internal.pageSize.getWidth(); cX = cW/2; }
				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(11);
				doc.text("C. Peta Risiko Kelas", mL, nY);
				doc.autoTable({
					startY: nY+2, margin:{left:mL,right:mR,bottom:mB},
					head:[['Kategori','Jumlah Siswa','Persentase','Rentang','Keterangan']],
					body:[
						['STABIL',  `${stabil} Siswa`,  `${Math.round((stabil /hasilKelas.length)*100)}%`, '0% - 40%', 'Kondisi adaptif, bimbingan preventif.'],
						['WASPADA', `${waspada} Siswa`, `${Math.round((waspada/hasilKelas.length)*100)}%`, '41% - 70%', 'Ada indikasi hambatan, perlu pemantauan.'],
						['KRISIS',  `${krisis} Siswa`,  `${Math.round((krisis /hasilKelas.length)*100)}%`, '> 71%', 'Perlu konseling individual segera.']
					],
					theme:'grid', headStyles:corpHeadStyles, styles:corpStyles,
					columnStyles:{ 
						0:{cellWidth:22}, 
						1:{cellWidth:28}, 
						2:{cellWidth:20}, 
						3:{cellWidth:22},
						4:{halign:'left'}
					},
				});

				// ================================================================
				// HALAMAN LANDSCAPE — Bagian D (Model Grouped Header) — FIXED
				// ================================================================
				doc.addPage("a4","landscape");
				cW = doc.internal.pageSize.getWidth(); cX = cW/2; nY = mT;

				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(11);
				doc.text("D. Rekomendasi Program Layanan Kelas (Seluruh Area, Diurutkan Prioritas Tertinggi)", mL, nY);
				nY += 5;

				const usableW = cW - mL - mR;

				// Lebar kolom — total harus = usableW (±1mm toleransi)
				// usableW landscape A4 = 297 - 20 - 20 = 257mm
				const colW = {
					kat:   33,
					strat: 38,
					topik: 38,
					tjn:   52,   // lebar
					met:   48,   // lebar
					ev:    48,   // lebar — sisa diisi 'auto' nanti
				};

				// Gaya header grup — abu-abu + tengah
				const styleGrupHead = {
					font: SUPERAPP_FONT, fontSize: 9, fontStyle: 'bold',
					halign: 'center',             // ← tengah
					valign: 'middle',
					fillColor: [230, 230, 230],   // ← abu-abu sama dengan sub-header
					textColor: [0, 0, 0],
					lineColor: [0, 0, 0], lineWidth: 0.2,
					cellPadding: { top: 2.5, bottom: 2.5, left: 3, right: 3 }
				};

				// Gaya sub-header
				const styleSubHead = {
					font: SUPERAPP_FONT, fontSize: 8, fontStyle: 'bold',
					halign: 'center', valign: 'middle',
					fillColor: [230, 230, 230],
					textColor: [0, 0, 0],
					lineColor: [0, 0, 0], lineWidth: 0.2,
					cellPadding: 1.5
				};

				// Gaya isi konten
				const styleIsi = {
					font: SUPERAPP_FONT, fontSize: 8,
					halign: 'left', valign: 'top',
					textColor: [0, 0, 0],
					lineColor: [0, 0, 0], lineWidth: 0.2,
					cellPadding: { top: 2, bottom: 2, left: 3, right: 3 }
				};

				rincianKelas.forEach((x, idx) => {
					const p = rakitProg(x.kode);
					const labelBidang = `${idx + 1}.   ${getBidangLayanan(x.bidang).toUpperCase()}  —  ${x.bidang}  (${x.pct}%)`;

					// Cek sisa ruang halaman
					const estimasiTinggi = 30;
					if (nY + estimasiTinggi > (doc.internal.pageSize.getHeight() - mB)) {
						doc.addPage("a4", "landscape");
						cW = doc.internal.pageSize.getWidth();
						nY = mT;
					}

					doc.autoTable({
						startY: nY,
						margin: { left: mL, right: mR, bottom: mB },

						// Tidak pakai tableWidth — biarkan kolom mengisi otomatis
						// lewat cellWidth di columnStyles

						head: [
							// Baris 1: Label bidang — merged, abu-abu, tengah
							[{
								content: labelBidang,
								colSpan: 6,
								styles: styleGrupHead
							}],
							// Baris 2: Sub-header kolom
							[
								{ content: 'Kategori',         styles: styleSubHead },
								{ content: 'Strategi Layanan', styles: styleSubHead },
								{ content: 'Topik Materi',     styles: styleSubHead },
								{ content: 'Tujuan Intervensi',styles: styleSubHead },
								{ content: 'Metode & Media',   styles: styleSubHead },
								{ content: 'Evaluasi',         styles: styleSubHead },
							]
						],

						body: [[
							{ content: p.kat,   styles: styleIsi },
							{ content: p.strat, styles: styleIsi },
							{ content: p.topik, styles: styleIsi },
							{ content: p.tjn,   styles: styleIsi },
							{ content: p.met,   styles: styleIsi },
							{ content: p.ev,    styles: styleIsi },
						]],

						theme: 'plain',
						columnStyles: {
							0: { cellWidth: colW.kat   },
							1: { cellWidth: colW.strat },
							2: { cellWidth: colW.topik },
							3: { cellWidth: colW.tjn   },
							4: { cellWidth: colW.met   },
							5: { cellWidth: 'auto'     }, // ← kolom Evaluasi isi sisa ruang hingga tepi kanan
						},
						showHead: 'firstPage',
					});

					nY = doc.lastAutoTable.finalY + 3;
				});

				// ================================================================
				// HALAMAN PORTRAIT — Bagian E, F, G & TTD
				// ================================================================
				doc.addPage("a4","portrait");
				cW = doc.internal.pageSize.getWidth(); cX = cW/2; nY = mT;

				// Bagian E
				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(11);
				doc.text("E. Analisis Proporsi Komponen Kategori Layanan (Kelas)", mL, nY);
				doc.autoTable({
					startY: nY+2, margin:{left:mL,right:mR,bottom:mB},
					head:[['Komponen Kategori Layanan BK','Jumlah Indikator Kelas','Persentase Beban']],
					body: dataKategoriKelas.map(x => [x.nama, `${x.skor} Indikator`, `${x.pct}%`]),
					theme:'grid', headStyles:corpHeadStyles, styles:corpStyles
				});
				nY = doc.lastAutoTable.finalY + 4;
				doc.setFont(SUPERAPP_FONT,"italic"); doc.setFontSize(10);
				const tekE = `Kesimpulan: Beban penanganan tertinggi di kelas ${namaKelas} menunjukkan kebutuhan layanan ${topKatKelas.nama} sebesar ${topKatKelas.pct}%.`;
				doc.text(doc.splitTextToSize(tekE, cW-mL-mR), mL, nY);
				nY += (doc.splitTextToSize(tekE, cW-mL-mR).length * 4) + 6;

				if (nY > (297-mB-40)) { doc.addPage("a4","portrait"); nY = mT; cW = doc.internal.pageSize.getWidth(); }

				// Bagian F
				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(11);
				doc.text("F. Analisis Proporsi Strategi Layanan (Kelas)", mL, nY);
				doc.autoTable({
					startY: nY+2, margin:{left:mL,right:mR,bottom:mB},
					head:[['Rekomendasi Strategi Layanan','Jumlah Indikator Kelas','Skala Kesesuaian']],
					body: dataStrategiKelas.map(x => [x.nama, `${x.skor} Indikator`, `${x.pct}%`]),
					theme:'grid', headStyles:corpHeadStyles, styles:corpStyles
				});
				nY = doc.lastAutoTable.finalY + 4;
				doc.setFont(SUPERAPP_FONT,"italic"); doc.setFontSize(10);
				const tekF = `Kesimpulan: Strategi intervensi paling relevan untuk kelas ${namaKelas} adalah ${topStratKelas.nama} dengan skala kesesuaian ${topStratKelas.pct}%.`;
				doc.text(doc.splitTextToSize(tekF, cW-mL-mR), mL, nY);
				nY += (doc.splitTextToSize(tekF, cW-mL-mR).length * 4) + 8;

				if (nY > (297-mB-40)) { doc.addPage("a4","portrait"); nY = mT; cW = doc.internal.pageSize.getWidth(); }

				// Bagian G — Daftar Seluruh Siswa
				const semuaSiswaG = hasilKelas.map(h => {
					const s = dbSiswa.find(x => x.ID_Siswa === h.ID_Siswa) || { Nama_Siswa: h.ID_Siswa };
					let bdl = {}; try { bdl = JSON.parse(h.Skor_Akhir); } catch(e) {}
					const allPct = (bdl.seluruh || []).map(x => x.pct);
					const rata = allPct.length ? Math.round(allPct.reduce((a,b) => a+b, 0) / allPct.length) : 0;
					const status = rata >= 71 ? "KRISIS" : (rata >= 41 ? "WASPADA" : "STABIL");
					const ket = rata >= 71 ? "Konseling Individual Segera" : (rata >= 41 ? "Pemantauan Proaktif" : "Bimbingan Preventif");
					return { nama: s.Nama_Siswa, rata, status, ket };
				}).sort((a,b) => b.rata - a.rata);

				belumPartisipasi.forEach(s => {
					semuaSiswaG.push({ nama: s.Nama_Siswa, rata: null, status: "-", ket: "Belum Mengisi" });
				});

				const bodyG = semuaSiswaG.map((s,i) => [
					i+1,
					s.nama,
					namaKelas,
					s.rata !== null ? `${s.rata}%` : "-",
					s.status,
					s.ket
				]);

				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(11);
				doc.text("G. Daftar Seluruh Siswa Berdasarkan Tingkat Kebutuhan", mL, nY);
				doc.autoTable({
					startY: nY+2, margin:{left:mL,right:mR,bottom:mB},
					head:[['No.','Nama Siswa','Kelas','Rata-rata Kebutuhan','Status Risiko','Keterangan']],
					body: bodyG, theme:'grid', headStyles:corpHeadStyles, styles:corpStyles,
					columnStyles:{1:{halign:'left'}, 5:{halign:'left'}}
				});

				// Tanda tangan
				nY = doc.lastAutoTable.finalY + 12;
				if (nY > (297-mB-30)) { doc.addPage("a4","portrait"); nY = mT; }
				doc.setFont(SUPERAPP_FONT,"normal"); doc.setFontSize(10);
				const signX = cW - mR - 65;
				doc.text(`${SUPERAPP_KOTA()}, ${formatTglTtd}`, signX, nY);
				doc.text("Guru Bimbingan dan Konseling,", signX, nY+5);
				doc.setFont(SUPERAPP_FONT,"bold");
				doc.text(document.getElementById('guruProfileName').innerText, signX, nY+25);
				doc.setFont(SUPERAPP_FONT,"normal");
				doc.text(SUPERAPP_SAYA(document.getElementById('guruProfileNIP').innerText.replace(/NI[PY][:.]\s*/i,'')), signX, nY+30);

				window.open(doc.output('bloburl'), '_blank');
				loadHide();

			} catch(err) {
				loadHide();
				Swal.fire('Gagal Mencetak', err.message, 'error');
			}
		}
		
		const modLihat = new bootstrap.Modal(document.getElementById('modalLihatToken'));

		function bukaModalLihat(tkn) {
			const t = dbTokens.find(x => x.Token === tkn);
			if(!t) return;
			const namaTkt = (dbTingkat.find(x=>x.ID_Tingkat===t.ID_Tingkat)||{}).Nama_Tingkat||t.ID_Tingkat;
			const namaThn = (dbTahun.find(x=>x.ID_Tahun===t.ID_Tahun)||{}).Nama_Tahun||t.ID_Tahun;

			// Info token
			document.getElementById('lihatTokenInfo').innerHTML=`
				<div class="col-6"><div style="font-size:11px;color:var(--ink-400);font-weight:700;text-transform:uppercase;letter-spacing:0.08em;">Token</div><div style="font-size:16px;font-weight:800;color:var(--gold-400);letter-spacing:0.1em;">${t.Token}</div></div>
				<div class="col-6"><div style="font-size:11px;color:var(--ink-400);font-weight:700;text-transform:uppercase;letter-spacing:0.08em;">Kelas</div><div style="font-size:15px;font-weight:700;color:var(--ink-000);">${t.Nama_Kelas}</div></div>
				<div class="col-4 mt-2"><div style="font-size:11px;color:var(--ink-400);font-weight:700;text-transform:uppercase;letter-spacing:0.08em;">Tingkat</div><div style="font-size:14px;font-weight:600;color:var(--ink-100);">${namaTkt}</div></div>
				<div class="col-4 mt-2"><div style="font-size:11px;color:var(--ink-400);font-weight:700;text-transform:uppercase;letter-spacing:0.08em;">Tahun Ajaran</div><div style="font-size:14px;font-weight:600;color:var(--ink-100);">${namaThn}</div></div>
				<div class="col-4 mt-2"><div style="font-size:11px;color:var(--ink-400);font-weight:700;text-transform:uppercase;letter-spacing:0.08em;">Status</div><div><span class="${t.Status==='Aktif'?'badge-aktif':'badge-selesai'}">${t.Status}</span></div></div>
			`;

			// Bangun data siswa
			const siswaKelas = dbSiswa.filter(s=>s.Kelas===t.Nama_Kelas&&s.ID_Tingkat===t.ID_Tingkat);
			const dataSiswaModal = [];

			// Siswa sudah mengisi
			siswaKelas.forEach(s=>{
				const hasil = dbHasil.find(h=>h.ID_Siswa===s.ID_Siswa&&h.ID_Tahun===t.ID_Tahun);
				if(hasil){
					let bdl={}; try{bdl=JSON.parse(hasil.Skor_Akhir);}catch(e){}
					const allPct=(bdl.seluruh||[]).map(x=>x.pct);
					const rata=allPct.length?Math.round(allPct.reduce((a,b)=>a+b,0)/allPct.length):0;
					dataSiswaModal.push({ nama:s.Nama_Siswa, rata, sudah:true });
				}
			});

			// Siswa belum mengisi
			siswaKelas.forEach(s=>{
				const sudah=dbHasil.some(h=>h.ID_Siswa===s.ID_Siswa&&h.ID_Tahun===t.ID_Tahun);
				if(!sudah) dataSiswaModal.push({ nama:s.Nama_Siswa, rata:null, sudah:false });
			});

			// Tambah div pagination di dalam modal jika belum ada
			if(!document.getElementById('infoLihatSiswa')){
				const tblWrap = document.querySelector('#tblLihatSiswa').closest('.table-responsive');
				tblWrap.insertAdjacentHTML('afterend',`
					<div class="pagination-wrap" id="paginasiLihatSiswa">
						<div class="pagination-info" id="infoLihatSiswa"></div>
						<div class="pagination-btns" id="btnLihatSiswa"></div>
					</div>
				`);
			}

			buatPaginasi(dataSiswaModal, (slice, start) => {
				const tbody = document.querySelector('#tblLihatSiswa tbody');
				tbody.innerHTML='';
				slice.forEach((s,i)=>{
					if(s.sudah){
						const status=s.rata>=71
							?'<span style="color:#B91C1C;font-weight:700;">KRISIS</span>'
							:(s.rata>=41
								?'<span style="color:#B45309;font-weight:700;">WASPADA</span>'
								:'<span style="color:#047857;font-weight:700;">STABIL</span>');
						tbody.innerHTML+=`<tr>
							<td>${start+i+1}</td>
							<td style="font-weight:600;color:var(--ink-000);">${s.nama}</td>
							<td>${status}</td>
							<td>${s.rata}%</td>
						</tr>`;
					} else {
						tbody.innerHTML+=`<tr>
							<td>${start+i+1}</td>
							<td style="font-weight:600;color:var(--ink-000);">${s.nama}</td>
							<td><span style="color:var(--ink-400);font-weight:700;">-</span></td>
							<td><span style="color:var(--ink-400);">Belum Mengisi</span></td>
						</tr>`;
					}
				});
			}, 'infoLihatSiswa', 'btnLihatSiswa', 10);

			modLihat.show();
		}
		
		// ================================================================
		// PAGINATION UTILITY
		// ================================================================
		function buatPaginasi(data, renderFn, infoId, btnId, perPage=5) {
			let halaman = 1;
			const total = () => Math.ceil(data.length / perPage);

			function daftarHalaman(cur, tot) {
				const delta = 1;
				const hasil = [];
				for (let i = 1; i <= tot; i++) {
					if (i === 1 || i === tot || (i >= cur - delta && i <= cur + delta)) hasil.push(i);
				}
				const withDots = [];
				let last = 0;
				for (const i of hasil) {
					if (last) {
						if (i - last === 2) withDots.push(last + 1);
						else if (i - last > 2) withDots.push('...');
					}
					withDots.push(i);
					last = i;
				}
				return withDots;
			}

			function render() {
				const start = (halaman-1)*perPage;
				const slice = data.slice(start, start+perPage);
				renderFn(slice, start);

				// Info
				document.getElementById(infoId).innerText =
					`Menampilkan ${start+1}–${Math.min(start+perPage, data.length)} dari ${data.length} data`;

				// Tombol
				const wrap = document.getElementById(btnId);
				wrap.innerHTML='';
				const prev = document.createElement('button');
				prev.className='btn-page'; prev.innerText='← Sebelumnya';
				prev.disabled = halaman===1;
				prev.onclick = ()=>{ halaman--; render(); };
				wrap.appendChild(prev);

				daftarHalaman(halaman, total()).forEach(item=>{
					if(item === '...'){
						const dots = document.createElement('span');
						dots.className = 'btn-page-dots'; dots.innerText = '…';
						wrap.appendChild(dots);
						return;
					}
					const b=document.createElement('button');
					b.className='btn-page'+(item===halaman?' active':'');
					b.innerText=item;
					b.onclick=(()=>{ const p=item; return ()=>{ halaman=p; render(); }; })();
					wrap.appendChild(b);
				});

				const next = document.createElement('button');
				next.className='btn-page'; next.innerText='Selanjutnya →';
				next.disabled = halaman===total();
				next.onclick = ()=>{ halaman++; render(); };
				wrap.appendChild(next);
			}
			render();
		}

		function renderTblHasilPage(slice, start) {
			const b = document.querySelector('#tblHasil tbody');
			b.innerHTML='';
			slice.forEach((h,i)=>{
				const n=(dbSiswa.find(s=>s.ID_Siswa===h.ID_Siswa)||{}).Nama_Siswa||h.ID_Siswa;
				const kls=(dbSiswa.find(s=>s.ID_Siswa===h.ID_Siswa)||{}).Kelas||'-';
				let t='-'; try{t=JSON.parse(h.Skor_Akhir).top3[0].bidang;}catch(e){}
				b.innerHTML+=`<tr>
					<td style="color:var(--ink-400);font-weight:700;">${start+i+1}</td>
					<td style="color:var(--ink-400);font-size:12px;">${new Date(h.Timestamp).toLocaleDateString('id')}</td>
					<td style="font-weight:700;color:var(--ink-000);">${n}</td>
					<td>${kls}</td>
					<td style="color:#B91C1C;font-weight:600;font-size:12px;">${t}</td>
					<td style="text-align:right;"><button class="btn-print-sm" onclick="cetakPDF('${h.ID_Hasil}')"><i class="fas fa-print"></i> Cetak</button></td>
				</tr>`;
			});
		}

		function renderTblKelasPage(slice, start) {
			const tbody = document.querySelector('#tblCetakKelas tbody');
			tbody.innerHTML='';
			slice.forEach((g,i)=>{
				const namaTingkatTbl=(dbTingkat.find(t=>t.ID_Tingkat===g.tingkat)||{}).Nama_Tingkat||g.tingkat;
				const namaTahunTbl=(dbTahun.find(t=>t.ID_Tahun===g.tahun)||{}).Nama_Tahun||g.tahun;
				tbody.innerHTML+=`<tr
					data-kelas="${g.kelas}"
					data-tahun="${g.tahun}">
					<td style="font-weight:700;color:var(--ink-400);">${start+i+1}</td>
					<td style="font-weight:700;color:var(--ink-000);">${g.kelas}</td>
					<td>${namaTingkatTbl}</td>
					<td>${namaTahunTbl}</td>
					<td><span class="badge-aktif">${g.hasilList.length} Siswa</span></td>
					<td>${g.terdaftar} Siswa</td>
					<td style="text-align:right;">
						<button class="btn-print-sm" onclick="cetakPDFKelas('${g.kelas}','${g.tahun}','${g.tingkat}')">
							<i class="fas fa-print"></i> Cetak PDF
						</button>
					</td>
				</tr>`;
			});
		}
		
		function filterCetakSiswa() {
			const kelas  = document.getElementById('filterKelasHasil').value;
			const idSis  = document.getElementById('filterNamaHasil').value;
			const cari   = document.getElementById('cariSiswaHasil').value.toLowerCase().trim();

			// Update dropdown nama menyesuaikan kelas
			const selNama = document.getElementById('filterNamaHasil');
			const nilaiNamaSekarang = selNama.value;
			const siswaFilter = kelas
				? dbSiswa.filter(s=>s.Kelas===kelas)
				: dbSiswa;
			selNama.innerHTML='<option value="">— Semua Siswa —</option>';
			siswaFilter.forEach(s=>{
				const adaHasil = dbHasil.some(h=>h.ID_Siswa===s.ID_Siswa);
				if(adaHasil) selNama.innerHTML+=`<option value="${s.ID_Siswa}" ${nilaiNamaSekarang===s.ID_Siswa?'selected':''}>${s.Nama_Siswa}</option>`;
			});

			// Filter data
			const filtered = dbHasil.filter(h=>{
				const s = dbSiswa.find(x=>x.ID_Siswa===h.ID_Siswa)||{};
				const cocokKelas = !kelas  || s.Kelas===kelas;
				const cocokNama  = !idSis  || h.ID_Siswa===idSis;
				const cocokCari  = !cari   || (s.Nama_Siswa||'').toLowerCase().includes(cari);
				return cocokKelas && cocokNama && cocokCari;
			});

			buatPaginasi(filtered, renderTblHasilPage, 'infoHasil', 'btnHasil');
		}
		
		// ================================================================
		// PROGRAM TAHUNAN — DATA & KONSTANTA
		// ================================================================

		const BULAN_GANJIL = ['Jul','Agu','Sep','Okt','Nov','Des'];
		const BULAN_GENAP  = ['Jan','Feb','Mar','Apr','Mei','Jun'];
		const BULAN_SEMUA  = [...BULAN_GANJIL, ...BULAN_GENAP];

		const TEMPLATE_PROGRAM = [
			{
				komponen: 'ASESMEN',
				baris: [
					{ kegiatan: 'Pelaksanaan AUM Online',       topik: 'Pengisian instrumen AUM oleh siswa', id_bidang: '' },
					{ kegiatan: 'Pengolahan & Analisis Data',   topik: 'Rekapitulasi dan analisis hasil AUM', id_bidang: '' },
					{ kegiatan: 'Penyusunan Program BK',        topik: 'Penyusunan program berdasarkan hasil AUM', id_bidang: '' },
				]
			},
			{
				komponen: 'LAYANAN DASAR',
				baris: [] // diisi otomatis dari AUM
			},
			{
				komponen: 'LAYANAN RESPONSIF',
				baris: [
					{ kegiatan: 'Konseling Individual',  topik: 'Penanganan masalah siswa secara personal', id_bidang: '' },
					{ kegiatan: 'Konseling Kelompok',    topik: 'Penanganan masalah kelompok kecil siswa',  id_bidang: '' },
					{ kegiatan: 'Referal & Alih Tangan', topik: 'Rujukan ke ahli apabila diperlukan',       id_bidang: '' },
				]
			},
			{
				komponen: 'PEMINATAN & PERENCANAAN INDIVIDUAL',
				baris: [
					{ kegiatan: 'Bimbingan Kelompok Karier', topik: 'Eksplorasi bakat, minat, dan rencana karier', id_bidang: '' },
					{ kegiatan: 'Konsultasi Perencanaan',    topik: 'Pendampingan rencana studi lanjut',           id_bidang: '' },
				]
			},
			{
				komponen: 'DUKUNGAN SISTEM',
				baris: [
					{ kegiatan: 'Kolaborasi Wali Kelas',        topik: 'Koordinasi data dan penanganan siswa',    id_bidang: '' },
					{ kegiatan: 'Kolaborasi Orang Tua',         topik: 'Home visit dan konsultasi orang tua',     id_bidang: '' },
					{ kegiatan: 'Pengembangan Profesi Guru BK', topik: 'Pelatihan, seminar, dan MGBK',            id_bidang: '' },
					{ kegiatan: 'Manajemen & Administrasi BK',  topik: 'Pengelolaan dokumen dan laporan BK',      id_bidang: '' },
				]
			}
		];

		let dbProgramSemester = [];
		let progTingkatAktif  = '';
		let progTahunAktif    = '';

		// ================================================================
		// INISIALISASI DROPDOWN PROGRAM TAHUNAN
		// ================================================================
		function initDropdownProgram() {
			const selTingkat = document.getElementById('progTingkat');
			const selTahun   = document.getElementById('progTahun');

			selTingkat.innerHTML = '<option value="">— Pilih Tingkatan —</option>';
			dbTingkat.forEach(t => {
				selTingkat.innerHTML += `<option value="${t.ID_Tingkat}">${t.Nama_Tingkat}</option>`;
			});

			selTahun.innerHTML = '<option value="">— Pilih Tahun —</option>';
			dbTahun.forEach(t => {
				selTahun.innerHTML += `<option value="${t.ID_Tahun}" ${t.Status === 'Aktif' ? 'selected' : ''}>${t.Nama_Tahun}</option>`;
			});
		}

		// ================================================================
		// LOAD PROGRAM TAHUNAN — GABUNGKAN DATA AUM + TEMPLATE + SIMPANAN
		// ================================================================
		async function loadProgramTahunan() {
			const idTingkat = document.getElementById('progTingkat').value;
			const idTahun   = document.getElementById('progTahun').value;
			if (!idTingkat || !idTahun) return;

			progTingkatAktif = idTingkat;
			progTahunAktif   = idTahun;

			try {
				loadShow('Memuat Program Tahunan...');

				const [resProg, resSimpan] = await Promise.all([
					fetchAPI('read&sheet=Program Layanan'),
					fetchAPI('read&sheet=Program Semester')
				]);

				const dbProg = resProg.data || [];
				dbProgramSemester = (resSimpan.data || []).filter(
					p => p.ID_Tingkat === idTingkat && p.ID_Tahun === idTahun
				);

				// Filter program layanan sesuai tingkatan
				const progTingkat = dbProg.filter(p => p.ID_Tingkat === idTingkat);

				// Kelompokkan berdasarkan Kategori
				const grouped = {};
				progTingkat.forEach(p => {
					const kat = p.Kategori || 'Lainnya';
					if (!grouped[kat]) grouped[kat] = [];
					grouped[kat].push(p);
				});

				// Tambah komponen baku di awal dan akhir
				const templateFinal = [];

				// ASESMEN — selalu di awal, statis
				templateFinal.push({
					komponen: 'ASESMEN',
					baris: [
						{ kegiatan: 'Pelaksanaan AUM Online',     topik: 'Pengisian instrumen AUM oleh siswa',          id_bidang: '', strategi: '-' },
						{ kegiatan: 'Pengolahan & Analisis Data', topik: 'Rekapitulasi dan analisis hasil AUM',          id_bidang: '', strategi: '-' },
						{ kegiatan: 'Penyusunan Program BK',      topik: 'Penyusunan program berdasarkan Analisis AUM',          id_bidang: '', strategi: '-' },
					]
				});

				// Komponen dari sheet Program Layanan, dikelompokkan per Kategori
				const urutan = ['Layanan Dasar', 'Layanan Responsif', 'Layanan Peminatan & Perencanaan Individual'];
				const kategoriLain = Object.keys(grouped).filter(k => !urutan.includes(k));
				const kategoriUrut = [...urutan.filter(k => grouped[k]), ...kategoriLain];

				kategoriUrut.forEach(kat => {
					if (!grouped[kat]) return;
					templateFinal.push({
						komponen: kat.toUpperCase(),
						baris: grouped[kat].map(p => ({
							kegiatan:  p.Topik_Materi      || '-',
							topik:     p.Tujuan_Layanan    || '-',
							id_bidang: p.ID_Bidang_Tes     || '',
							strategi:  p.Strategi_Layanan  || '-'
						}))
					});
				});

				// DUKUNGAN SISTEM — selalu di akhir, statis
				templateFinal.push({
					komponen: 'DUKUNGAN SISTEM',
					baris: [
						{ kegiatan: 'Kolaborasi Wali Kelas',        topik: 'Koordinasi data dan penanganan siswa',   id_bidang: '', strategi: '-' },
						{ kegiatan: 'Kolaborasi Orang Tua',         topik: 'Home visit dan konsultasi orang tua',    id_bidang: '', strategi: '-' },
						{ kegiatan: 'Pengembangan Profesi Guru BK', topik: 'Pelatihan, seminar, dan MGBK',           id_bidang: '', strategi: '-' },
						{ kegiatan: 'Manajemen & Administrasi BK',  topik: 'Pengelolaan dokumen dan laporan BK',     id_bidang: '', strategi: '-' },
					]
				});

				renderTabelProgram(templateFinal);
				loadHide();

			} catch(e) {
				loadHide();
				Swal.fire('Error', e.message, 'error');
			}
		}

		// ================================================================
		// RENDER TABEL PROGRAM BULAN
		// ================================================================
		function renderTabelProgram(template) {
			const MAP_BIDANG = { PRB: 'Pribadi', SOS: 'Sosial', BLJ: 'Belajar', KAR: 'Karier' };
			
			// Counter global — kunci utama fix ID duplikat
			let rowCounter = 0;

			let html = `
			<div class="prog-table-wrap">
			<table class="prog-table">
				<thead>
					<tr>
						<th class="col-komponen">Komponen</th>
						<th class="col-kegiatan">Kegiatan / Layanan</th>
						<th class="col-topik">Topik / Materi</th>
						${BULAN_GANJIL.map(b => `<th class="col-bulan sem-ganjil">${b}</th>`).join('')}
						${BULAN_GENAP.map(b  => `<th class="col-bulan sem-genap">${b}</th>`).join('')}
					</tr>
				</thead>
				<tbody>`;

			template.forEach(seksi => {
				// Baris header komponen
				html += `
				<tr class="row-komponen">
					<td class="td-komponen" colspan="3">
						<i class="fas fa-chevron-right" style="font-size:9px;margin-right:6px;opacity:0.6;"></i>
						${seksi.komponen}
					</td>
					${BULAN_SEMUA.map(() => '<td class="td-bulan"></td>').join('')}
				</tr>`;

				// Baris tiap kegiatan
				seksi.baris.forEach((baris) => {
					// Counter global naik — ID selalu unik di seluruh tabel
					rowCounter++;

					const simpan = dbProgramSemester.find(
						p => p.Komponen === seksi.komponen && p.Kegiatan === baris.kegiatan
					) || {};

					// Nama bidang dari prefix kode
					const prefixBidang = (baris.id_bidang || '').split('-')[0];
					const namaBidang   = MAP_BIDANG[prefixBidang] || '—';

					html += `<tr>
						<td class="td-komponen" style="font-size:10px;color:var(--ink-400);padding-left:20px;">
							${namaBidang}
						</td>
						<td class="td-kegiatan">${baris.kegiatan}</td>
						<td class="td-topik">${baris.topik}</td>`;

					BULAN_SEMUA.forEach(bulan => {
						const isGenap  = BULAN_GENAP.includes(bulan);
						// ID unik: pakai rowCounter bukan idx
						const inputId  = `chk_row${rowCounter}_${bulan}`;
						const checked  = simpan[bulan] == '1' ? 'checked' : '';
						const kelasChk = isGenap ? 'bulan-check genap' : 'bulan-check';
						html += `
						<td class="td-bulan">
							<input type="checkbox" id="${inputId}" class="${kelasChk}" ${checked}
								   data-komponen="${seksi.komponen}"
								   data-kegiatan="${baris.kegiatan}"
								   data-topik="${baris.topik}"
								   data-bidang="${baris.id_bidang || ''}"
								   data-strategi="${baris.strategi || '-'}"
								   data-bulan="${bulan}">
							<label for="${inputId}" class="bulan-label">✓</label>
						</td>`;
					});

					html += `</tr>`;
				});
			});

			html += `</tbody></table></div>`;
			document.getElementById('progTableArea').innerHTML = html;
		}

		// ================================================================
		// SIMPAN PROGRAM SEMESTER KE GOOGLE SHEETS
		// ================================================================
		async function simpanProgramSemester() {
			if (!progTingkatAktif || !progTahunAktif) {
				return Swal.fire('Perhatian', 'Pilih Tingkatan dan Tahun Ajaran terlebih dahulu.', 'warning');
			}

			try {
				loadShow('Menyimpan Program...');

				const checkboxes = document.querySelectorAll('.bulan-check');
				const mapData    = {};

				checkboxes.forEach(chk => {
					const key = `${chk.dataset.komponen}||${chk.dataset.kegiatan}`;
					if (!mapData[key]) {
						mapData[key] = {
							ID_Tingkat:    progTingkatAktif,
							ID_Tahun:      progTahunAktif,
							Komponen:      chk.dataset.komponen,
							Kegiatan:      chk.dataset.kegiatan,
							Topik:         chk.dataset.topik,
							ID_Bidang_Tes: chk.dataset.bidang,
							Jul:'0', Agu:'0', Sep:'0', Okt:'0', Nov:'0', Des:'0',
							Jan:'0', Feb:'0', Mar:'0', Apr:'0', Mei:'0', Jun:'0'
						};
					}
					mapData[key][chk.dataset.bulan] = chk.checked ? '1' : '0';
				});

				// Kirim 1 request JSON batch ke backend baru
				await fetchAPI('save_program_semester', {
					ID_Tingkat: progTingkatAktif,
					ID_Tahun:   progTahunAktif,
					rows:       Object.values(mapData)
				});

				// Refresh data lokal
				const resSimpan = await fetchAPI('read&sheet=Program Semester');
				dbProgramSemester = (resSimpan.data || []).filter(
					p => p.ID_Tingkat === progTingkatAktif && p.ID_Tahun === progTahunAktif
				);

				loadHide();
				Swal.fire({ toast: true, position: 'top-end', icon: 'success',
					title: 'Program berhasil disimpan!', showConfirmButton: false, timer: 2500 });

			} catch(e) {
				loadHide();
				Swal.fire('Gagal Menyimpan', e.message, 'error');
			}
		}

		async function cetakProgramTahunan(mode) {
			if (!progTingkatAktif || !progTahunAktif) {
				return Swal.fire('Perhatian', 'Pilih Tingkatan dan Tahun Ajaran terlebih dahulu.', 'warning');
			}

			try {
				loadShow('Menyiapkan PDF Program Lengkap...');

				// 1. TARIK DATA TAMBAHAN DARI BACKEND (Ditambah Program Layanan untuk AKPD Landscape)
				const [resDH, resVM, resHasil, resProg] = await Promise.all([
					fetchAPI("read&sheet=Dasar Hukum"),
					fetchAPI("read&sheet=Visi Misi BK"),
					fetchAPI("read&sheet=Hasil Skoring"),
					fetchAPI("read&sheet=Program Layanan")
				]);
				const dbDH = urutDasarHukum(resDH.data || []);
				const dbVM = (resVM.data || [])[0] || {}; 
				const hasilTingkat = (resHasil.data || []).filter(h => h.ID_Tingkat === progTingkatAktif && h.ID_Tahun === progTahunAktif);
				const dbProg = resProg.data || [];

				const namaTingkat  = (dbTingkat.find(t => t.ID_Tingkat === progTingkatAktif) || {}).Nama_Tingkat || progTingkatAktif;
				const namaTahun    = (dbTahun.find(t => t.ID_Tahun === progTahunAktif)       || {}).Nama_Tahun   || progTahunAktif;
				const judulMode    = mode === 'ganjil' ? 'SEMESTER GANJIL' : mode === 'genap' ? 'SEMESTER GENAP' : 'TAHUNAN';
				const formatTglTtd = tglCetak();

				const { jsPDF } = window.jspdf;
				const doc = new jsPDF('p', 'mm', 'a4');
				const mL = 20, mR = 20, mT = 20, mB = 20;
				let cW = doc.internal.pageSize.getWidth();
				let cX = cW / 2;
				let nY = mT; 

				const cSty  = { font: SUPERAPP_FONT, fontSize:8, halign:'center', valign:'middle',
								lineColor:[0,0,0], lineWidth:0.2, textColor:[0,0,0], cellPadding:1.5 };
				const cHead = { fillColor:[230,230,230], textColor:[0,0,0], fontStyle:'bold',
								halign:'center', valign:'middle', lineColor:[0,0,0], lineWidth:0.2, cellPadding:1.5 };
				
				const [logoKiriB64, logoKananB64] = await Promise.all([
					urlToBase64(dbSekolah.Logo_Kiri  || ''),
					urlToBase64(dbSekolah.Logo_Kanan || '')
				]);

				// =========================================================================
				// BAGIAN COVER (MUNCUL UNTUK SEMUA MODE)
				// =========================================================================
					
				// ── HALAMAN 1: COVER PORTRAIT ──────────────
				doc.setDrawColor(0,0,0); doc.setLineWidth(1.5);
				doc.rect(mL, mT, cW-mL-mR, doc.internal.pageSize.getHeight()-mT-mB);
				doc.setLineWidth(0.5);
				doc.rect(mL+3, mT+3, cW-mL-mR-6, doc.internal.pageSize.getHeight()-mT-mB-6);

				// Posisi Y didorong ke bawah mulai dari 35 agar aman dari garis bingkai atas
				doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(13);
				doc.text(dbSekolah.Pemerintah   || '',               cX, 35, {align:'center'});
				doc.text(dbSekolah.Instansi     || 'DINAS PENDIDIKAN DAN KEBUDAYAAN', cX, 42, {align:'center'});
				const h3 = (window.SUPERAPP_IDENTITAS || {}).header3 ? 7 : 0; if (h3) doc.text((window.SUPERAPP_IDENTITAS || {}).header3, cX, 49, { align: 'center' });
				doc.setFontSize(15);
				doc.text(dbSekolah.Nama_Sekolah || 'NAMA SEKOLAH',                    cX, 50 + h3, {align:'center'});
				doc.setFont(SUPERAPP_FONT,'normal'); doc.setFontSize(10);
				const extraY4a = cetakAlamatSekolah(doc, dbSekolah.Alamat || '', cX, 57 + h3, { geser: h3 });
				
				// Garis kop diperpendek sedikit (mL+8) agar tidak menempel pada bingkai samping
				// (ikut turun otomatis kalau alamat 2 baris, supaya tidak menabrak teks alamat)
				doc.setLineWidth(0.8); doc.line(mL+8, 62+extraY4a, cW-mR-8, 62+extraY4a);
				doc.setLineWidth(0.3); doc.line(mL+8, 64+extraY4a, cW-mR-8, 64+extraY4a);

				// Logo dan teks lainnya ikut didorong proporsional ke bawah
				// Jika hanya 1 logo (kiri saja / kanan saja) -> tampil RAPI DI TENGAH
				// Jika 2 logo -> tetap tampil kiri & kanan seperti biasa
				{
					const logoSizeCover = 30;
					const ada2LogoCover = !!(logoKiriB64 && logoKananB64);
					const posCover = posisiLogoCover(cX, logoSizeCover, 15, ada2LogoCover);
					if (ada2LogoCover) {
						cetakLogoAman(doc, logoKiriB64,  posCover.kiri,  75, logoSizeCover, logoSizeCover);
						cetakLogoAman(doc, logoKananB64, posCover.kanan, 75, logoSizeCover, logoSizeCover);
					} else if (logoKiriB64) {
						cetakLogoAman(doc, logoKiriB64,  posCover.tengah, 75, logoSizeCover, logoSizeCover);
					} else if (logoKananB64) {
						cetakLogoAman(doc, logoKananB64, posCover.tengah, 75, logoSizeCover, logoSizeCover);
					}
				}

				doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(22);
				doc.text(`PROGRAM ${judulMode}`,          cX, 120, {align:'center'});
				doc.setFontSize(20);
				doc.text('BIMBINGAN DAN KONSELING',       cX, 132, {align:'center'});

				doc.setFont(SUPERAPP_FONT,'normal'); doc.setFontSize(13);
				doc.text(`Tingkatan    :  ${namaTingkat}`, cX, 155, {align:'center'});
				doc.text(`Tahun Ajaran :  ${namaTahun}`,   cX, 163, {align:'center'});

				doc.setLineWidth(0.4);
				doc.rect(cX-55, 175, 110, 38);
				doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(12);
				doc.text('Disusun Oleh :', cX, 184, {align:'center'});
				doc.setFont(SUPERAPP_FONT,'normal'); doc.setFontSize(12);
				doc.text(document.getElementById('guruProfileName').innerText, cX, 193, {align:'center'});
				doc.text(SUPERAPP_SAYA(document.getElementById('guruProfileNIP').innerText.replace(/NI[PY][:.]\s*/i,'')), cX, 201, {align:'center'});

				doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(12);
				doc.text(dbSekolah.Nama_Sekolah || 'NAMA SEKOLAH', cX, 235, {align:'center'});
				doc.setFont(SUPERAPP_FONT,'normal'); doc.setFontSize(11);
				doc.text(String(namaTahun), cX, 244, {align:'center'});

				// =========================================================================
				// BAGIAN ISI PENDAHULUAN (BARU DIBATASI HANYA UNTUK TAHUNAN)
				// =========================================================================
				if (mode === 'tahunan') {

					// ── HALAMAN 2: LEMBAR PENGESAHAN (KOP SEKOLAH LENGKAP & RAPI) ────────
					doc.addPage('a4', 'portrait');
					cetakLogoAman(doc, logoKiriB64,  mL,       mT-4, 22, 22);
					cetakLogoAman(doc, logoKananB64, cW-mR-22, mT-4, 22, 22);

					doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(14);
					doc.text(dbSekolah.Pemerintah || '', cX, mT, {align:"center"});
					doc.text(dbSekolah.Instansi || 'DINAS PENDIDIKAN', cX, mT+6, {align:"center"});
					const h3 = (window.SUPERAPP_IDENTITAS || {}).header3 ? 6 : 0; if (h3) doc.text((window.SUPERAPP_IDENTITAS || {}).header3, cX, mT + 12, { align: 'center' });
					doc.setFontSize(16); doc.text(dbSekolah.Nama_Sekolah || 'NAMA SEKOLAH', cX, mT+13 + h3, {align:"center"});
					doc.setFontSize(14); doc.text((window.SUPERAPP_IDENTITAS?.judul_bk || 'BIMBINGAN DAN KONSELING').toUpperCase(), cX, mT+19 + h3, {align:"center"});
					doc.setFont(SUPERAPP_FONT,"normal"); doc.setFontSize(10);
					const extraY4b = cetakAlamatSekolah(doc, dbSekolah.Alamat || '', cX, mT+24 + h3, { geser: h3 });
					doc.setLineWidth(0.8); doc.line(mL, mT+28+extraY4b, cW-mR, mT+28+extraY4b);
					doc.setLineWidth(0.3); doc.line(mL, mT+29.5+extraY4b, cW-mR, mT+29.5+extraY4b);

					nY = mT + 45 + extraY4b;
					doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(14);
					doc.text('LEMBAR PENGESAHAN', cX, nY, {align:'center'});
					
					nY += 15;
					doc.setFont(SUPERAPP_FONT,'normal'); doc.setFontSize(12);
					let teksSah = `     Program Tahunan Bimbingan dan Konseling untuk Tingkatan ${namaTingkat} Tahun Ajaran ${namaTahun} pada instansi ${dbSekolah.Nama_Sekolah} ini telah disusun berdasarkan hasil instrumen Alat Ungkap Masalah (AUM). Program ini telah diperiksa, dievaluasi, dan disahkan penggunaannya sebagai pedoman pelaksanaan layanan Bimbingan dan Konseling selama satu tahun ajaran penuh.`;
					doc.text(teksSah, mL, nY, { maxWidth: cW - mL - mR, align: 'justify' });

					nY += 40;
					doc.text('Mengetahui,', mL+10, nY);
					doc.text(`${SUPERAPP_KOTA()}, ${formatTglTtd}`, cW-mR-65, nY);
					doc.text(SUPERAPP_JABATAN() + ',', mL+10, nY+6);
					doc.text('Guru Bimbingan dan Konseling,', cW-mR-65, nY+6);

					nY += 35;
					doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(11);
					doc.text(dbSekolah.Nama_Kepsek || '______________________', mL+10, nY);
					doc.text(document.getElementById('guruProfileName').innerText, cW-mR-65, nY);
					doc.setFont(SUPERAPP_FONT,'normal');
					doc.text(SUPERAPP_KEPSEK(dbSekolah.NIP_Kepsek), mL+10, nY+6);
					doc.text(SUPERAPP_SAYA(document.getElementById('guruProfileNIP').innerText.replace(/NI[PY][:.]\s*/i,'')), cW-mR-65, nY+6);

					// ── HALAMAN 3: KATA PENGANTAR ───────────────
					doc.addPage('a4', 'portrait');
					nY = mT + 10;
					doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(14);
					doc.text('KATA PENGANTAR', cX, nY, {align:'center'});
					
					nY += 15;
					doc.setFont(SUPERAPP_FONT,'normal'); doc.setFontSize(12);
					let p1 = `     Puji syukur senantiasa kita panjatkan kehadirat Tuhan Yang Maha Esa atas segala rahmat dan karunia-Nya, sehingga penyusunan Program Tahunan Bimbingan dan Konseling Tingkat ${namaTingkat} di ${dbSekolah.Nama_Sekolah} Tahun Ajaran ${namaTahun} ini dapat diselesaikan dengan baik.`;
					let p2 = `     Program ini disusun sebagai kerangka acuan dan pedoman operasional bagi Guru Bimbingan dan Konseling dalam menyelenggarakan layanan yang responsif, terarah, dan terukur. Penyusunan program ini didasarkan pada hasil asesmen Alat Ungkap Masalah (AUM) yang diisi langsung oleh peserta didik, sehingga setiap komponen layanan yang direncanakan benar-benar berakar pada kebutuhan riil (Need Assessment) di lapangan.`;
					let p3 = `     Kami menyadari bahwa keberhasilan program Bimbingan dan Konseling tidak lepas dari dukungan dan sinergi dari berbagai pihak. Oleh karena itu, kami mengucapkan terima kasih yang sebesar-besarnya kepada ${SUPERAPP_PIMPINAN()}, segenap dewan guru, wali kelas, serta orang tua peserta didik yang senantiasa mendukung optimalisasi layanan Bimbingan dan Konseling di sekolah ini.`;
					let p4 = `     Akhir kata, semoga dokumen Program Tahunan ini dapat diimplementasikan dengan maksimal demi memfasilitasi pencapaian tugas perkembangan peserta didik secara utuh, mencakup aspek pribadi, sosial, belajar, dan karier.`;

					// Spasi yang lebih rapat
					[p1, p2, p3, p4].forEach(paragraf => {
						doc.text(paragraf, mL, nY, { maxWidth: cW - mL - mR, align: 'justify' });
						nY += (doc.splitTextToSize(paragraf, cW-mL-mR).length * 5.5) + 2; 
					});

					// Tanda Tangan Rata Tengah
					nY += 12;
					doc.text(`${SUPERAPP_KOTA()}, ${formatTglTtd}`, cX, nY, {align: 'center'});
					doc.text('Penyusun,', cX, nY+6, {align: 'center'});
					doc.setFont(SUPERAPP_FONT,'bold');
					doc.text(document.getElementById('guruProfileName').innerText, cX, nY+30, {align: 'center'});

					// ── HALAMAN 4: DASAR HUKUM ────────────────
					doc.addPage('a4', 'portrait');
					nY = mT + 10;
					doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(14);
					doc.text('DASAR HUKUM', cX, nY, {align:'center'});
					
					nY += 15;
					doc.setFont(SUPERAPP_FONT,'normal'); doc.setFontSize(12);
					let dhList = dbDH.length > 0 ? dbDH : [
						{ Uraian: 'Undang-Undang Nomor 20 Tahun 2003 tentang Sistem Pendidikan Nasional.' },
						{ Uraian: 'Permendikbud Nomor 111 Tahun 2014 tentang Bimbingan dan Konseling pada Pendidikan Dasar dan Menengah.' },
						{ Uraian: 'Pedoman Operasional Penyelenggaraan (POP) Bimbingan dan Konseling dari Kementerian Pendidikan dan Kebudayaan.' }
					];

					dhList.forEach((dh, idx) => {
						let nomorTxt = `${idx+1}.`;
						let isiTxt = dh.Uraian || dh.Nomor;
						// pindah halaman kalau daftar terlalu panjang
						if (nY + doc.splitTextToSize(isiTxt, cW - mL - mR - 12).length * 6 > doc.internal.pageSize.getHeight() - 20) { doc.addPage('a4', 'portrait'); nY = mT + 10; }
						doc.text(nomorTxt, mL + 5, nY);
						doc.text(isiTxt, mL + 12, nY, { maxWidth: cW - mL - mR - 12, align: 'justify' });
						nY += (doc.splitTextToSize(isiTxt, cW - mL - mR - 12).length * 6) + 4;
					});

					// ── HALAMAN 5: VISI MISI BK (KOTAK CANTIK BERWARNA) ──────────────────
					doc.addPage('a4', 'portrait');
					nY = mT + 10;
					doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(14);
					doc.text('VISI DAN MISI BIMBINGAN DAN KONSELING', cX, nY, {align:'center'});
					
					nY += 12;
					
					let teksVisi = dbVM.Visi || 'Terwujudnya kehidupan kemanusiaan yang membahagiakan melalui tersedianya pelayanan bantuan dalam pemberian dukungan perkembangan dan pengentasan masalah agar peserta didik berkembang secara optimal, mandiri dan bahagia.';
					const listMisi = [dbVM.Misi_1, dbVM.Misi_2, dbVM.Misi_3, dbVM.Misi_4, dbVM.Misi_5].filter(Boolean);
					if (listMisi.length === 0) {
						listMisi.push('Memfasilitasi pengembangan potensi dan kemandirian peserta didik.');
						listMisi.push('Memberikan layanan responsif untuk mengentaskan masalah peserta didik secara efektif.');
						listMisi.push('Membangun kolaborasi positif dengan pemangku kepentingan sekolah.');
					}

					doc.setFont(SUPERAPP_FONT,'normal'); doc.setFontSize(12);
					let boxPad = 8;
					let textW = cW - mL - mR - (boxPad * 2);
					
					let tinggiVisi = doc.splitTextToSize(teksVisi, textW).length * 6;
					let tinggiMisi = 0;
					let arrMisiLines = [];
					listMisi.forEach(misi => {
						let lines = doc.splitTextToSize(misi, textW - 7);
						arrMisiLines.push(lines.length);
						tinggiMisi += (lines.length * 6) + 3;
					});

					let boxHeight = boxPad + 6 + 4 + tinggiVisi + 8 + 6 + 4 + tinggiMisi + boxPad;

					doc.setFillColor(248, 250, 252); 
					doc.setDrawColor(201, 168, 76);  
					doc.setLineWidth(0.4);
					doc.roundedRect(mL, nY, cW - mL - mR, boxHeight, 3, 3, 'FD');

					nY += boxPad + 6;
					
					doc.setFont(SUPERAPP_FONT,'bold');
					doc.text('A. VISI', cX, nY, {align:'center'});
					
					nY += 6;
					doc.setFont(SUPERAPP_FONT,'normal');
					doc.text(teksVisi, mL + boxPad, nY, { maxWidth: textW, align: 'justify' });
					
					nY += tinggiVisi + 6;
					
					doc.setFont(SUPERAPP_FONT,'bold');
					doc.text('B. MISI', cX, nY, {align:'center'});

					nY += 6;
					doc.setFont(SUPERAPP_FONT,'normal');
					listMisi.forEach((misi, i) => {
						doc.text(`${i+1}.`, mL + boxPad, nY);
						doc.text(misi, mL + boxPad + 7, nY, { maxWidth: textW - 7, align: 'justify' });
						nY += (arrMisiLines[i] * 6) + 3;
					});

					// ── KALKULASI DATA AUM UNTUK RASIONAL & AKPD ─────────────────────────
					let avgPribadi=0, avgSosial=0, avgBelajar=0, avgKarier=0;
					let rekapCount = { Pribadi:0, Sosial:0, Belajar:0, Karier:0 };
					let rekapTotal = { Pribadi:0, Sosial:0, Belajar:0, Karier:0 };
					const ttlPerBidang = {}, yesPerBidang = {};

					hasilTingkat.forEach(h => {
						try {
							let bdl = JSON.parse(h.Skor_Akhir);
							(bdl.seluruh || []).forEach(x => {
								let txt = String(x.bidang).toLowerCase();
								let bid = "Karier";
								if(txt.includes("kesehatan")||txt.includes("psikologis")||txt.includes("spiritual")) bid="Pribadi";
								else if(txt.includes("sosial")||txt.includes("keluarga")||txt.includes("digital")) bid="Sosial";
								else if(txt.includes("akademik")||txt.includes("belajar")||txt.includes("literasi")) bid="Belajar";
								rekapTotal[bid] += x.pct; rekapCount[bid] += 1;

								// Untuk AKPD Landscape
								ttlPerBidang[x.kode]  = (ttlPerBidang[x.kode]  || 0) + 1;
								yesPerBidang[x.kode]  = (yesPerBidang[x.kode]  || 0) + x.pct;
							});
						} catch(e){}
					});
					
					if(rekapCount.Pribadi > 0) avgPribadi = Math.round(rekapTotal.Pribadi / rekapCount.Pribadi);
					if(rekapCount.Sosial > 0) avgSosial = Math.round(rekapTotal.Sosial / rekapCount.Sosial);
					if(rekapCount.Belajar > 0) avgBelajar = Math.round(rekapTotal.Belajar / rekapCount.Belajar);
					if(rekapCount.Karier > 0) avgKarier = Math.round(rekapTotal.Karier / rekapCount.Karier);

					let arrayBidang = [
						{nama:'Pribadi', skor:avgPribadi}, {nama:'Sosial', skor:avgSosial},
						{nama:'Belajar', skor:avgBelajar}, {nama:'Karier', skor:avgKarier}
					].sort((a,b)=>b.skor-a.skor);
					let masalahTertinggi = arrayBidang[0].skor > 0 ? arrayBidang[0].nama : "Layanan Dasar";

					// ── PERSIAPAN DATA 12 SUB-BIDANG UNTUK RASIONAL ─────────────────────────
					const getPct = (kode) => ttlPerBidang[kode] ? Math.round((yesPerBidang[kode] || 0) / ttlPerBidang[kode]) : 0;
					
					let subAll = Object.keys(KAMUS_AUM).map(k => ({ nama: KAMUS_AUM[k], pct: getPct(k) })).sort((a,b) => b.pct - a.pct);
					let subTertinggi = subAll[0]?.nama || "Layanan Dasar";
					let subTertinggiPct = subAll[0]?.pct || 0;

					// ── HALAMAN 6: RASIONAL (Baku, Lengkap, Rata Kiri-Kanan) ────────────────────────────
					doc.addPage('a4', 'portrait');
					nY = mT + 10;
					doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(14);
					doc.text('RASIONAL', cX, nY, {align:'center'});
					
					nY += 15;
					doc.setFont(SUPERAPP_FONT,'normal'); doc.setFontSize(12);

					let r1 = `     Pelayanan Bimbingan dan Konseling merupakan komponen integral dari sistem pendidikan nasional yang diselenggarakan untuk memfasilitasi perkembangan peserta didik secara utuh dan optimal. Berdasarkan Peraturan Menteri Pendidikan dan Kebudayaan Nomor 111 Tahun 2014, layanan ini dirancang secara sistematis dan berkelanjutan guna mewujudkan kemandirian peserta didik dalam menavigasi dinamika kehidupan personal, sosial, akademik, hingga transisi karier di abad ke-21.`;
					
					let r2 = `     Berdasarkan hasil penyebaran instrumen Alat Ungkap Masalah (AUM) berbasis online kepada ${hasilTingkat.length} peserta didik tingkat ${namaTingkat} pada Tahun Ajaran ${namaTahun}, diperoleh profil empiris kebutuhan pada empat bidang utama: Bidang Pribadi (${avgPribadi}%), Bidang Sosial (${avgSosial}%), Bidang Belajar (${avgBelajar}%), dan Bidang Karier (${avgKarier}%). Secara terperinci, pemetaan 12 area masalah menunjukkan tingkat kebutuhan sebagai berikut: Jasmani dan Kesehatan (${getPct('PRB-01')}%), Kondisi Psikologis (${getPct('PRB-02')}%), Agama dan Spiritual (${getPct('PRB-03')}%), Pergaulan Sosial (${getPct('SOS-01')}%), Hubungan Keluarga (${getPct('SOS-02')}%), Etika Digital (${getPct('SOS-03')}%), Prestasi dan Akademik (${getPct('BLJ-01')}%), Kebiasaan dan Motivasi Belajar (${getPct('BLJ-02')}%), Literasi dan Cara Belajar (${getPct('BLJ-03')}%), Eksplorasi Karier (${getPct('KAR-01')}%), Perencanaan Masa Depan (${getPct('KAR-02')}%), serta Kemandirian dan Keputusan (${getPct('KAR-03')}%).`;
					
					let r3 = `     Analisis komprehensif terhadap konstelasi data tersebut menunjukkan bahwa dominasi masalah tertinggi berada pada area ${subTertinggi} (${subTertinggiPct}%). Hal ini menuntut adanya distribusi intervensi yang presisi dan proporsional. Oleh karena itu, program ini dirancang dengan menitikberatkan pada Layanan Dasar sebagai langkah preventif dan developmental, Layanan Responsif untuk penanganan masalah yang memerlukan bantuan segera (kuratif), Peminatan dan Perencanaan Individual (PPI) untuk mengoptimalkan potensi, serta didukung oleh Dukungan Sistem melalui kolaborasi dengan berbagai pemangku kepentingan di sekolah.`;
					
					let r4 = `     Secara keseluruhan, rancangan program ini diharapkan tidak sekadar menjadi dokumen administratif, melainkan wujud nyata dari pelayanan bimbingan dan konseling yang terukur, adaptif, dan akuntabel. Melalui intervensi yang tepat guna ini, diharapkan tercipta iklim sekolah yang kondusif guna mendukung kesejahteraan psikologis (psychological well-being) dan kemandirian peserta didik secara paripurna.`;
					
					[r1, r2, r3, r4].forEach(paragraf => {
						doc.text(paragraf, mL, nY, { maxWidth: cW - mL - mR, align: 'justify' });
						nY += (doc.splitTextToSize(paragraf, cW-mL-mR).length * 5.5) + 3;
					});

					// ── HALAMAN 7: DESKRIPSI KEBUTUHAN / AKPD (LANDSCAPE) ────────────────────────────
					doc.addPage('a4', 'landscape');
					cW = doc.internal.pageSize.getWidth(); cX = cW/2;
					nY = mT + 10;

					doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(14);
					doc.text('DESKRIPSI KEBUTUHAN (PROFIL LAYANAN)', cX, nY, {align:'center'});
					nY += 12;

					const rincianTingkat = Object.keys(KAMUS_AUM).filter(k=>ttlPerBidang[k]).map(k=>({
						kode: k, bidang: KAMUS_AUM[k], pct: Math.round(yesPerBidang[k]/ttlPerBidang[k])
					})).sort((a,b)=>b.pct-a.pct);

					const getBidangLayanan = (nama) => {
						const t = String(nama).toLowerCase();
						if (t.includes("kesehatan")||t.includes("spiritual")||t.includes("fisik")||t.includes("mental")||t.includes("moral")||t.includes("jasmani")||t.includes("psikologis")||t.includes("agama")) return "Pribadi";
						if (t.includes("teman")||t.includes("keluarga")||t.includes("sosial")||t.includes("digital")||t.includes("asuh")||t.includes("pergaulan")||t.includes("hubungan")||t.includes("etika")) return "Sosial";
						if (t.includes("belajar")||t.includes("waktu")||t.includes("akademik")||t.includes("literasi")||t.includes("motivasi")||t.includes("prestasi")||t.includes("kebiasaan")) return "Belajar";
						return "Karier";
					};

					const rakitProgT = (kodeBidang) => {
						const programs = dbProg.filter(p => p.ID_Bidang_Tes === kodeBidang && p.ID_Tingkat === progTingkatAktif);
						if (!programs.length) return { strat:"-", topik:"-", tjn:"-" };
						if (programs.length === 1) {
							const p = programs[0];
							return { strat: p.Strategi_Layanan||"-", topik: p.Topik_Materi||"-", tjn: p.Tujuan_Layanan||"-" };
						}
						let r = { strat:"", topik:"", tjn:"" };
						programs.forEach((p, i) => {
							const no = `${i+1}. `, br = i < programs.length-1 ? "\n" : "";
							r.strat += `${no}${p.Strategi_Layanan||"-"}${br}`;
							r.topik += `${no}${p.Topik_Materi||"-"}${br}`;
							r.tjn   += `${no}${p.Tujuan_Layanan||"-"}${br}`;
						});
						return r;
					};

					const sGrp  = { font: SUPERAPP_FONT, fontSize:9, fontStyle:'bold', halign:'center', valign:'middle', fillColor:[230,230,230], textColor:[0,0,0], lineColor:[0,0,0], lineWidth:0.2, cellPadding:{top:2.5,bottom:2.5,left:3,right:3} };
					const sSub  = { font: SUPERAPP_FONT, fontSize:8, fontStyle:'bold', halign:'center', valign:'middle', fillColor:[230,230,230], textColor:[0,0,0], lineColor:[0,0,0], lineWidth:0.2, cellPadding:1.5 };
					const sIsi  = { font: SUPERAPP_FONT, fontSize:8, halign:'left', valign:'top', textColor:[0,0,0], lineColor:[0,0,0], lineWidth:0.2, cellPadding:{top:2,bottom:2,left:3,right:3} };

					rincianTingkat.forEach((x, idx) => {
						const p   = rakitProgT(x.kode);
						const lbl = `${idx + 1}.   ${getBidangLayanan(x.bidang).toUpperCase()}  —  ${x.bidang}  (${x.pct}%)`;

						if (nY + 25 > (doc.internal.pageSize.getHeight() - mB)) {
							doc.addPage("a4", "landscape");
							cW = doc.internal.pageSize.getWidth();
							nY = mT;
						}

						doc.autoTable({
							startY: nY,
							margin: { left: mL, right: mR, bottom: mB },
							head: [
								[{ content: lbl, colSpan: 4, styles: sGrp }],
								[
									{ content: 'Strategi Layanan',  styles: sSub },
									{ content: 'Topik Materi',      styles: sSub },
									{ content: 'Tujuan Intervensi', styles: sSub },
									{ content: 'Kebutuhan (%)',     styles: sSub }
								]
							],
							body: [[
								{ content: p.strat, styles: sIsi },
								{ content: p.topik, styles: sIsi },
								{ content: p.tjn,   styles: sIsi },
								{ content: `${x.pct}%`, styles: {...sIsi, halign: 'center', valign: 'middle', fontStyle: 'bold', fontSize: 10} }
							]],
							theme: 'plain',
							columnStyles: {
								0: { cellWidth: 50 },
								1: { cellWidth: 70 },
								2: { cellWidth: 'auto' },
								3: { cellWidth: 25 },
							},
							showHead: 'firstPage',
						});

						nY = doc.lastAutoTable.finalY + 3;
					}); // <--- INI ADALAH TUTUP LOOPING TABEL

					// ── MEMANGGIL FUNGSI HALAMAN AKADEMIS (HANYA 1 KALI DI LUAR LOOP) ──
					nY = renderPoinTambahan(doc, nY, namaTingkat, namaTahun, subTertinggi, subTertinggiPct, mL, mR, cW, mT);
				}
				// =========================================================================
				// BATAS BAGIAN PENDAHULUAN (SELESAI)
				// =========================================================================


				// ── KODE HELPER TABEL LANDSCAPE INTI ─────────────────────────
				const buatTabelSemester = (bulanList, labelSemester, warnaCek) => {
					const MAP_BIDANG = { PRB:'Pribadi', SOS:'Sosial', BLJ:'Belajar', KAR:'Karier' };
					doc.addPage('a4', 'landscape');
					cW = doc.internal.pageSize.getWidth(); cX = cW / 2;

					// Kop ringkas
					doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(10);
					doc.text(`${dbSekolah.Nama_Sekolah||'SEKOLAH'} — PROGRAM BK ${judulMode} | ${labelSemester}`, cX, mT+4, {align:'center'});
					doc.setFont(SUPERAPP_FONT,'normal'); doc.setFontSize(8.5);
					doc.text(`Tingkatan: ${namaTingkat}  |  Tahun Ajaran: ${namaTahun}`, cX, mT+10, {align:'center'});
					doc.setLineWidth(0.4); doc.line(mL, mT+13, cW-mR, mT+13);

					// Kumpulkan data dari checkbox UI
					const checkboxes = document.querySelectorAll('.bulan-check');
					const mapRows    = {};
					checkboxes.forEach(chk => {
						const key = `${chk.dataset.komponen}||${chk.dataset.kegiatan}`;
						if (!mapRows[key]) {
							mapRows[key] = {
								komponen: chk.dataset.komponen,
								kegiatan: chk.dataset.kegiatan,
								topik:    chk.dataset.topik,
								strategi: chk.dataset.strategi || '-',
								bidang:   chk.dataset.bidang   || '',
								bulan:    {}
							};
						}
						if (bulanList.includes(chk.dataset.bulan)) {
							mapRows[key].bulan[chk.dataset.bulan] = chk.checked;
						}
					});

					// Head tabel
					const headRow1 = [
						{ content:'No.',      rowSpan:2, styles:cHead },
						{ content:'Komponen', rowSpan:2, styles:{...cHead, cellWidth:22} },
						{ content:'Strategi Layanan', rowSpan:2, styles:{...cHead, cellWidth:28} },
						{ content:'Kegiatan / Topik', rowSpan:2, styles:{...cHead, cellWidth:55} },
						{ content:'Tujuan Layanan',   rowSpan:2, styles:{...cHead, cellWidth:55} },
						{ content: labelSemester, colSpan: bulanList.length,
						  styles: {...cHead, fillColor: warnaCek} }
					];
					const headRow2 = bulanList.map(b => ({ content:b, styles:{...cHead, cellWidth:14} }));

					// Body tabel
					let no = 0;
					const bodyRows = [];

					// Kelompokkan per komponen
					const groupedRows = {};
					const urutan = [];
					Object.values(mapRows).forEach(row => {
						if (!groupedRows[row.komponen]) {
							groupedRows[row.komponen] = [];
							urutan.push(row.komponen);
						}
						groupedRows[row.komponen].push(row);
					});

					urutan.forEach(komponen => {
						const semuaBaris = groupedRows[komponen];

						// Filter: hanya baris yang punya minimal 1 bulan dicentang
						const barisTampil = semuaBaris.filter(row =>
							bulanList.some(b => row.bulan[b] === true)
						);

						// Header komponen selalu tampil
						bodyRows.push([{
							content:  komponen,
							colSpan:  5 + bulanList.length,
							styles:   { ...cSty, fontStyle:'bold', halign:'left',
										fillColor:[210,220,235], fontSize:8.5 }
						}]);

						if (barisTampil.length === 0) {
							// Tidak ada yang dicentang — tampilkan info kosong
							bodyRows.push([{
								content: '— Tidak ada kegiatan yang dijadwalkan —',
								colSpan: 5 + bulanList.length,
								styles:  { ...cSty, halign:'center', textColor:[160,160,160],
										   fontStyle:'italic', fontSize:7.5 }
							}]);
						} else {
							barisTampil.forEach(row => {
								no++;
								const bulanCells = bulanList.map(b => ({
									content: row.bulan[b] ? '✓' : '',
									styles:  { ...cSty,
										fillColor: row.bulan[b] ? warnaCek : [255,255,255],
										fontStyle: row.bulan[b] ? 'bold' : 'normal'
									}
								}));
								bodyRows.push([
									{ content: no,              styles: cSty },
									{ content: MAP_BIDANG[(row.bidang||'').split('-')[0]] || '—', styles: {...cSty, fontSize:7} },
									{ content: row.strategi,    styles: {...cSty, halign:'left', fontSize:7.5} },
									{ content: row.kegiatan,    styles: {...cSty, halign:'left', fontSize:7.5} },
									{ content: row.topik,       styles: {...cSty, halign:'left', fontSize:7} },
									...bulanCells
								]);
							});
						}
					});

					doc.autoTable({
						startY:       mT + 16,
						margin:       { left:mL, right:mR, bottom:mB },
						head:         [headRow1, headRow2],
						body:         bodyRows,
						theme:        'plain',
						columnStyles: {
							0: { cellWidth:8  },
							1: { cellWidth:22 },
							2: { cellWidth:28 },
							3: { cellWidth:55 },
							4: { cellWidth:55 },
							...Object.fromEntries(bulanList.map((_,i) => [5+i, {cellWidth:14}]))
						},
						showHead:     'everyPage',
					});
				};

				// ── PEMANGGILAN TABEL ───────────────────────────────────
				if (mode === 'tahunan' || mode === 'ganjil') {
					buatTabelSemester(['Jul','Agu','Sep','Okt','Nov','Des'], 'SEMESTER GANJIL (Juli — Desember)', [200,215,240]);
				}
				if (mode === 'tahunan' || mode === 'genap') {
					buatTabelSemester(['Jan','Feb','Mar','Apr','Mei','Jun'],  'SEMESTER GENAP (Januari — Juni)',   [245,235,200]);
				}


				// =========================================================================
				// BAGIAN AKHIR / PENUTUP
				// =========================================================================

				if (mode === 'tahunan') {
					// ── RENCANA ANGGARAN & PENUTUP (HANYA JIKA TAHUNAN) ──────────────────
					doc.addPage('a4', 'portrait');
					cW = doc.internal.pageSize.getWidth(); cX = cW / 2; nY = mT + 10;

					doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(14);
					doc.text('RENCANA ANGGARAN', cX, nY, {align:'center'}); nY+=15;

					let dataTableAnggaran = [];
					let totalAnggaran = 0;
					if(typeof dataAnggaranSementara !== 'undefined' && dataAnggaranSementara.length > 0) {
						dataTableAnggaran = dataAnggaranSementara.map((d, i) => {
							let sub = parseInt(d.vol) * parseInt(d.harga);
							totalAnggaran += sub;
							return [i+1, d.item, d.vol, `Rp ${parseInt(d.harga).toLocaleString('id-ID')}`, `Rp ${sub.toLocaleString('id-ID')}`];
						});
						dataTableAnggaran.push([{content:'Total Estimasi Anggaran', colSpan:4, styles:{fontStyle:'bold', halign:'right'}}, {content:`Rp ${totalAnggaran.toLocaleString('id-ID')}`, styles:{fontStyle:'bold'}}]);
					} else {
						dataTableAnggaran = [["-","(Anggaran belum ditambahkan via sistem)","-","-","-"]];
					}

					doc.autoTable({
						startY: nY, margin:{left:mL, right:mR},
						head:[['No.','Nama Kegiatan / Barang','Volume','Harga Satuan','Sub Total']],
						body: dataTableAnggaran, theme:'grid', headStyles:cHead, styles:cSty,
						columnStyles: { 1: { halign: 'left' }, 3: { halign: 'right' }, 4: { halign: 'right' } }
					});

					nY = doc.lastAutoTable.finalY + 20;
					doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(14);
					doc.text('PENUTUP', cX, nY, {align:'center'}); nY+=15;
					
					doc.setFont(SUPERAPP_FONT,'normal'); doc.setFontSize(12);
					let teksPenutup = `     Demikian Program Bimbingan dan Konseling ini disusun sebagai pijakan operasional pelaksanaan layanan dasar, responsif, peminatan, dan dukungan sistem di sekolah. Kami menyadari bahwa keberhasilan dan efektivitas program ini sangat bergantung pada dedikasi pelaksanaan yang konsisten, sinergi yang harmonis antar komponen pemangku kepentingan sekolah, serta dukungan aktif dari orang tua peserta didik. Melalui kolaborasi yang sinergis, diharapkan seluruh rangkaian kegiatan yang telah direncanakan dapat terlaksana dengan optimal. Evaluasi dan tindak lanjut akan terus dilakukan secara berkala dan komprehensif sebagai bahan refleksi untuk peningkatan kualitas mutu layanan Bimbingan dan Konseling di masa yang akan datang.`;
					doc.text(teksPenutup, mL, nY, { maxWidth: cW - mL - mR, align: 'justify' });
				}

				// ── HALAMAN TANDA TANGAN DINAMIS ─────────────────────────────────────────────
				// ── HALAMAN TANDA TANGAN DINAMIS ─────────────────────────────────────────────
				if (mode === 'tahunan') {
					// UNTUK TAHUNAN: Tanda tangan berada di halaman Portrait, setelah Penutup
					// Jarak diperlebar signifikan (45 point) agar tidak menabrak teks Penutup
					nY += 45; 
					
					// Jika sisa kertas di bawah penutup kurang dari 50mm, otomatis buat halaman baru
					if (nY > (doc.internal.pageSize.getHeight() - mB - 50)) {
						doc.addPage('a4', 'portrait');
						nY = mT + 15;
					}
					
					let signX = doc.internal.pageSize.getWidth() - mR - 65;
					
					doc.setFont(SUPERAPP_FONT,'normal'); doc.setFontSize(11);
					doc.text('Mengetahui,', mL+20, nY);
					doc.text(`${SUPERAPP_KOTA()}, ${formatTglTtd}`, signX, nY);
					doc.text(SUPERAPP_JABATAN() + ',', mL+20, nY+6);
					doc.text('Guru Bimbingan dan Konseling,', signX, nY+6);

					doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(11);
					doc.text(dbSekolah.Nama_Kepsek || '______________________', mL+20, nY+28);
					doc.setFont(SUPERAPP_FONT,'normal');
					doc.text(SUPERAPP_KEPSEK(dbSekolah.NIP_Kepsek), mL+20, nY+33);

					doc.setFont(SUPERAPP_FONT,'bold');
					doc.text(document.getElementById('guruProfileName').innerText, signX, nY+28);
					doc.setFont(SUPERAPP_FONT,'normal');
					doc.text(SUPERAPP_SAYA(document.getElementById('guruProfileNIP').innerText.replace(/NI[PY][:.]\s*/i,'')), signX, nY+33);

				} else {
					// UNTUK SEMESTER: Tanda tangan langsung menyambung di bawah tabel Landscape
					let ttdY = doc.lastAutoTable.finalY + 15;
					
					// Cek apakah tabel mentok sampai bawah kertas landscape
					if (ttdY > (doc.internal.pageSize.getHeight() - mB - 45)) {
						doc.addPage('a4', 'landscape');
						ttdY = mT + 10;
					}

					let signX = doc.internal.pageSize.getWidth() - mR - 65;

					doc.setFont(SUPERAPP_FONT,'normal'); doc.setFontSize(11);
					doc.text('Mengetahui,', mL+20, ttdY);
					doc.text(`${SUPERAPP_KOTA()}, ${formatTglTtd}`, signX, ttdY);
					doc.text(SUPERAPP_JABATAN() + ',', mL+20, ttdY+6);
					doc.text('Guru Bimbingan dan Konseling,', signX, ttdY+6);

					doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(11);
					doc.text(dbSekolah.Nama_Kepsek || '______________________', mL+20, ttdY+28);
					doc.setFont(SUPERAPP_FONT,'normal');
					doc.text(SUPERAPP_KEPSEK(dbSekolah.NIP_Kepsek), mL+20, ttdY+33);

					doc.setFont(SUPERAPP_FONT,'bold');
					doc.text(document.getElementById('guruProfileName').innerText, signX, ttdY+28);
					doc.setFont(SUPERAPP_FONT,'normal');
					doc.text(SUPERAPP_SAYA(document.getElementById('guruProfileNIP').innerText.replace(/NI[PY][:.]\s*/i,'')), signX, ttdY+33);
				}

				window.open(doc.output('bloburl'), '_blank');
				loadHide();

			} catch(e) {
				loadHide();
				Swal.fire('Gagal Mencetak', e.message, 'error');
			}
		}
		
		// VARIABEL DAN LOGIKA ANGGARAN
        let dataAnggaranSementara = [];
        const modAnggaran = new bootstrap.Modal(document.getElementById('modalAnggaran'));

        function bukaModalAnggaran() {
            if (dataAnggaranSementara.length === 0) tambahBarisAnggaran(); // Minimal 1 baris
            else renderTabelAnggaran();
            modAnggaran.show();
        }

        function tambahBarisAnggaran() {
            dataAnggaranSementara.push({ item: '', vol: 1, harga: 0 });
            renderTabelAnggaran();
        }

        function hapusBarisAnggaran(idx) {
            dataAnggaranSementara.splice(idx, 1);
            renderTabelAnggaran();
        }

        function renderTabelAnggaran() {
            let html = '';
            dataAnggaranSementara.forEach((d, i) => {
                html += `<tr>
                    <td><input type="text" class="field-input py-1" value="${d.item}" onchange="dataAnggaranSementara[${i}].item=this.value" placeholder="Contoh: ATK / Konsumsi"></td>
                    <td><input type="number" class="field-input py-1" value="${d.vol}" onchange="dataAnggaranSementara[${i}].vol=this.value"></td>
                    <td><input type="number" class="field-input py-1" value="${d.harga}" onchange="dataAnggaranSementara[${i}].harga=this.value"></td>
                    <td><button class="btn-edit-sm" style="color:var(--red-500);" onclick="hapusBarisAnggaran(${i})"><i class="fas fa-trash"></i></button></td>
                </tr>`;
            });
            document.getElementById('bodyAnggaran').innerHTML = html;
        }

        function simpanAnggaranLokal() {
            modAnggaran.hide();
            Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Anggaran disiapkan untuk cetak.', showConfirmButton: false, timer: 2000 });
        }
		
		// =========================================================================
		// FUNGSI HELPER: HALAMAN TUJUAN, STRATEGI, DAN EVALUASI (BAHASA SMP/SMA)
		// =========================================================================
		function renderPoinTambahan(doc, nY, namaTingkat, namaTahun, subTertinggi, subTertinggiPct, mL, mR, cW_old, mT) {
			
			// Hitung ulang lebar kertas karena posisinya kembali Portrait
			let cW = doc.internal.pageSize.getWidth(); 
			let cX = cW / 2;
			let ind = 7; // Jarak indentasi (spasi gantung) untuk penomoran

			// ── HALAMAN 8: TUJUAN DAN FUNGSI PROGRAM ──────────────
			doc.addPage('a4', 'portrait');
			cW = doc.internal.pageSize.getWidth(); cX = cW/2;
			nY = mT + 10;
			
			doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(14);
			doc.text('TUJUAN DAN FUNGSI PROGRAM', cX, nY, {align:'center'});
			
			nY += 15;
			doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(12);
			doc.text('1.', mL, nY);
			doc.text('Tujuan Program', mL + ind, nY);
			nY += 8;
			
			doc.setFont(SUPERAPP_FONT,'normal');
			let teksTujuan = `Program Bimbingan dan Konseling ini bertujuan untuk membantu peserta didik mencapai perkembangan yang optimal dan mandiri, baik dalam hal pribadi, sosial, belajar, maupun karier. Secara khusus, berdasarkan hasil pengisian Alat Ungkap Masalah (AUM), program ini difokuskan untuk membantu mengatasi masalah tertinggi yang dialami siswa pada bidang ${subTertinggi} sebesar ${subTertinggiPct}%. Dengan adanya layanan ini, diharapkan peserta didik dapat mengenali potensi dirinya, mengatasi berbagai hambatan yang ada, serta tumbuh menjadi individu yang lebih baik dan bahagia di sekolah.`;
			doc.text(teksTujuan, mL + ind, nY, { maxWidth: cW - mL - mR - ind, align: 'justify' });
			nY += (doc.splitTextToSize(teksTujuan, cW - mL - mR - ind).length * 5.5) + 6;
			
			doc.setFont(SUPERAPP_FONT,'bold');
			doc.text('2.', mL, nY);
			doc.text('Fungsi Layanan Bimbingan dan Konseling', mL + ind, nY);
			nY += 8;
			doc.setFont(SUPERAPP_FONT,'normal');
			
			let fList = [
				{ no: 'a.', teks: 'Fungsi Pemahaman: Membantu peserta didik agar lebih memahami potensi, bakat, dan minat dirinya, serta memahami keadaan lingkungan di sekitarnya dengan baik.' },
				{ no: 'b.', teks: 'Fungsi Preventif (Pencegahan): Melakukan langkah-langkah pencegahan agar peserta didik terhindar dari berbagai masalah yang dapat mengganggu belajarnya di sekolah.' },
				{ no: 'c.', teks: 'Fungsi Kuratif (Pengentasan): Memberikan bantuan secara langsung dan nyata untuk menyelesaikan masalah yang sedang dialami oleh peserta didik.' },
				{ no: 'd.', teks: 'Fungsi Pemeliharaan dan Pengembangan: Menciptakan lingkungan sekolah yang aman, nyaman, dan mendukung, sehingga peserta didik dapat terus mengembangkan bakat dan kemampuannya.' }
			];
			
			fList.forEach(item => {
				doc.text(item.no, mL + ind, nY);
				doc.text(item.teks, mL + ind + ind, nY, { maxWidth: cW - mL - mR - (ind * 2), align: 'justify' });
				nY += (doc.splitTextToSize(item.teks, cW - mL - mR - (ind * 2)).length * 5.5) + 3;
			});

			// ── HALAMAN 9: SASARAN DAN STRATEGI PELAYANAN ──────────────
			doc.addPage('a4', 'portrait');
			cW = doc.internal.pageSize.getWidth(); cX = cW/2;
			nY = mT + 10;

			doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(14);
			doc.text('SASARAN DAN STRATEGI PELAYANAN', cX, nY, {align:'center'});
			
			nY += 15;
			doc.setFontSize(12);
			
			// Sub-judul rata kiri seperti permintaan Bapak
			doc.text('1.', mL, nY);
			doc.text('Sasaran Layanan', mL + ind, nY);
			nY += 8;
			
			doc.setFont(SUPERAPP_FONT,'normal');
			let teksSasaran = `Program layanan Bimbingan dan Konseling ini ditujukan untuk seluruh peserta didik di tingkat ${namaTingkat} pada Tahun Ajaran ${namaTahun}. Layanan BK di sekolah bukan hanya diperuntukkan bagi siswa yang memiliki masalah atau melanggar aturan saja, melainkan untuk seluruh siswa. Tujuannya adalah memastikan setiap siswa mendapatkan bimbingan yang tepat untuk mengembangkan bakatnya, merencanakan masa depan, dan mampu beradaptasi dengan baik di lingkungan sekolah dan pertemanannya.`;
			doc.text(teksSasaran, mL + ind, nY, { maxWidth: cW - mL - mR - ind, align: 'justify' });
			nY += (doc.splitTextToSize(teksSasaran, cW - mL - mR - ind).length * 5.5) + 6;

			doc.setFont(SUPERAPP_FONT,'bold');
			doc.text('2.', mL, nY);
			doc.text('Strategi Pelayanan', mL + ind, nY);
			nY += 8;
			
			doc.setFont(SUPERAPP_FONT,'normal');
			let teksPengantarStrategi = `Agar tujuan program ini dapat tercapai dengan baik, pelaksanaan layanan dibagi ke dalam empat komponen utama, yaitu:`;
			doc.text(teksPengantarStrategi, mL + ind, nY, { maxWidth: cW - mL - mR - ind, align: 'justify' });
			nY += (doc.splitTextToSize(teksPengantarStrategi, cW - mL - mR - ind).length * 5.5) + 3;

			let stratList = [
				{ no: 'a.', teks: 'Layanan Dasar: Diberikan kepada seluruh siswa melalui kegiatan tatap muka terjadwal di dalam kelas (Bimbingan Klasikal), diskusi bersama kelompok kecil (Bimbingan Kelompok), serta pemberian informasi bermanfaat melalui papan bimbingan sekolah atau media sosial.' },
				{ no: 'b.', teks: 'Layanan Responsif: Diberikan khusus untuk siswa yang sedang menghadapi masalah dan membutuhkan bantuan segera. Kegiatannya meliputi konseling individu (tatap muka 4 mata), konseling kelompok, pertemuan membahas masalah siswa bersama wali kelas dan pihak terkait (Konferensi Kasus), menengahi perselisihan antarsiswa (Mediasi), serta merujuk ke ahli lain seperti psikolog atau dokter (Alih Tangan Kasus) jika dibutuhkan.' },
				{ no: 'c.', teks: 'Peminatan dan Perencanaan Individual: Membantu siswa untuk mengenali minat, bakat, dan kemampuan aslinya. Layanan ini berguna agar siswa tidak bingung dalam memilih ekstrakurikuler, menentukan jurusan, atau merencanakan pendidikan dan pekerjaan di masa depan.' },
				{ no: 'd.', teks: 'Dukungan Sistem: Kegiatan pendukung agar pelayanan BK berjalan lancar, seperti melakukan kunjungan ke rumah siswa (Home Visit) jika diperlukan, bekerja sama erat dengan wali kelas dan orang tua, merapikan data administrasi siswa, serta mengikuti kegiatan MGBK untuk meningkatkan ilmu Guru BK.' }
			];

			stratList.forEach(item => {
				doc.text(item.no, mL + ind, nY);
				doc.text(item.teks, mL + ind + ind, nY, { maxWidth: cW - mL - mR - (ind * 2), align: 'justify' });
				nY += (doc.splitTextToSize(item.teks, cW - mL - mR - (ind * 2)).length * 5.5) + 3;
			});

			// ── HALAMAN 10: EVALUASI, PELAPORAN, & TINDAK LANJUT ──────────────
			doc.addPage('a4', 'portrait');
			cW = doc.internal.pageSize.getWidth(); cX = cW/2;
			nY = mT + 10;

			doc.setFont(SUPERAPP_FONT,'bold'); doc.setFontSize(14);
			doc.text('EVALUASI, PELAPORAN, DAN TINDAK LANJUT', cX, nY, {align:'center'});
			
			nY += 15;
			doc.setFontSize(12);

			let evalList = [
				{ judul: '1. Evaluasi Proses', teks: 'Evaluasi proses dilakukan pada saat kegiatan layanan BK sedang berlangsung. Tujuannya adalah untuk melihat bagaimana keaktifan, semangat, dan tanggapan siswa saat mengikuti kegiatan. Dari evaluasi ini, Guru BK bisa menilai apakah materi yang disampaikan menarik, mudah dipahami, dan sesuai dengan apa yang dibutuhkan oleh siswa di kelas.' },
				{ judul: '2. Evaluasi Hasil', teks: 'Evaluasi hasil dilakukan setelah layanan BK selesai diberikan untuk melihat apakah ada perubahan positif pada diri siswa. Penilaiannya dilihat dari tiga hal: apakah siswa mendapatkan pengetahuan baru (understanding), apakah siswa merasa lebih lega dan nyaman (comfort), serta apakah ada perubahan sikap dan tindakan nyata yang lebih baik setelah mendapat layanan (action).' },
				{ judul: '3. Pelaporan', teks: 'Semua kegiatan bimbingan, konseling, dan evaluasi yang telah dilakukan akan dicatat dan disusun menjadi sebuah laporan resmi. Laporan ini akan diserahkan secara rutin kepada ' + SUPERAPP_PIMPINAN() + ' sebagai bukti bahwa tugas dan tanggung jawab pelayanan Bimbingan dan Konseling telah dilaksanakan dengan baik, tertib, dan transparan.' },
				{ judul: '4. Tindak Lanjut', teks: 'Tindak lanjut adalah langkah yang diambil berdasarkan hasil pelaporan dan evaluasi. Jika masih ada siswa yang membutuhkan pendampingan, Guru BK akan segera merencanakan jadwal pertemuan lanjutan. Selain itu, hasil evaluasi ini akan dijadikan bahan pelajaran untuk memperbaiki dan menyusun program BK yang lebih baik dan lebih bermanfaat di tahun ajaran berikutnya.' }
			];

			evalList.forEach(item => {
				doc.setFont(SUPERAPP_FONT,'bold');
				// Penomoran Rata Kiri
				doc.text(item.judul.split(' ')[0], mL, nY);
				// Judul Rata Kiri dengan Indent
				doc.text(item.judul.substring(3), mL + ind, nY); 
				nY += 6;
				
				doc.setFont(SUPERAPP_FONT,'normal');
				doc.text(item.teks, mL + ind, nY, { maxWidth: cW - mL - mR - ind, align: 'justify' });
				nY += (doc.splitTextToSize(item.teks, cW - mL - mR - ind).length * 5.5) + 6;
			});

			return nY;
		}
		
		// =========================================================================
		// FUNGSI CETAK BANK SOAL & ANALISIS BUTIR SOAL (PORTRAIT + TANDA TANGAN)
		// =========================================================================
		async function modalCetakBankSoal() {
			let optTingkat = dbTingkat.map(t => `<option value="${t.ID_Tingkat}">${t.Nama_Tingkat}</option>`).join('');
			let optTahun = dbTahun.map(t => `<option value="${t.ID_Tahun}">${t.Nama_Tahun}</option>`).join('');

			const { value: formValues } = await Swal.fire({
				title: 'Cetak Instrumen & Analisis',
				html: `
					<select id="swal-tingkat" class="swal2-input" style="width:85%; font-size:14px; background:var(--ink-700); color:var(--ink-100); border-color:var(--ink-600);">
						<option value="">— Pilih Tingkatan —</option>
						${optTingkat}
					</select>
					<select id="swal-tahun" class="swal2-input" style="width:85%; font-size:14px; background:var(--ink-700); color:var(--ink-100); border-color:var(--ink-600); margin-top:10px;">
						<option value="">— Pilih Tahun Ajaran —</option>
						${optTahun}
					</select>
				`,
				background: 'var(--ink-800)', color: 'var(--ink-100)',
				focusConfirm: false,
				showCancelButton: true,
				confirmButtonText: '<i class="fas fa-print"></i> Cetak PDF',
				cancelButtonText: 'Batal',
				preConfirm: () => {
					const tk = document.getElementById('swal-tingkat').value;
					const th = document.getElementById('swal-tahun').value;
					if(!tk || !th) { Swal.showValidationMessage('Harap pilih Tingkatan dan Tahun Ajaran'); }
					return { tingkat: tk, tahun: th };
				}
			});

			if (formValues) {
				prosesCetakBankSoal(formValues.tingkat, formValues.tahun);
			}
		}

		async function prosesCetakBankSoal(idTingkat, idTahun) {
			try {
				loadShow("Menyiapkan Dokumen Analisis Soal...");

				// 1. Tarik Data Bank Soal dari Server
				const resSoal = await fetchAPI("read&sheet=Bank Soal");
				const allSoal = resSoal.data || [];
				const soalTingkat = allSoal.filter(s => s.ID_Tingkat === idTingkat);

				if(soalTingkat.length === 0) {
					loadHide();
					return Swal.fire('Data Kosong', 'Belum ada bank soal untuk tingkatan ini di server.', 'info');
				}

				// 2. Ambil referensi Tingkat & Tahun
				const namaTingkat = (dbTingkat.find(t => t.ID_Tingkat === idTingkat) || {}).Nama_Tingkat || idTingkat;
				const namaTahun   = (dbTahun.find(t => t.ID_Tahun === idTahun) || {}).Nama_Tahun || idTahun;

				// 3. Filter Data Hasil & Hitung Persentase per Butir Soal
				const hasilFilter = dbHasil.filter(h => h.ID_Tingkat === idTingkat && h.ID_Tahun === idTahun);
				const totalSiswa = hasilFilter.length;
				
				let countYa = new Array(soalTingkat.length).fill(0);

				hasilFilter.forEach(h => {
					try {
						let bdl = JSON.parse(h.Skor_Akhir);
						(bdl.seluruh || []).forEach(x => {
							if(x.item_ya && Array.isArray(x.item_ya)) {
								x.item_ya.forEach(nomor => {
									if(nomor - 1 >= 0 && nomor - 1 < countYa.length) {
										countYa[nomor - 1]++;
									}
								});
							}
						});
					} catch(e) {}
				});

				// 4. Siapkan Data Tabel (Sesuai Urutan Asli Database)
				const getBidangLayanan = (nama) => {
					const t = String(nama).toLowerCase();
					if (t.includes("kesehatan")||t.includes("spiritual")||t.includes("fisik")||t.includes("mental")||t.includes("moral")||t.includes("jasmani")||t.includes("psikologis")||t.includes("agama")) return "Pribadi";
					if (t.includes("teman")||t.includes("keluarga")||t.includes("sosial")||t.includes("digital")||t.includes("asuh")||t.includes("pergaulan")||t.includes("hubungan")||t.includes("etika")) return "Sosial";
					if (t.includes("belajar")||t.includes("waktu")||t.includes("akademik")||t.includes("literasi")||t.includes("motivasi")||t.includes("prestasi")||t.includes("kebiasaan")) return "Belajar";
					return "Karier";
				};

				const dataTabel = soalTingkat.map((s, idx) => {
					let namaSub = KAMUS_AUM[s.ID_Bidang_Tes] || s.ID_Bidang_Tes;
					let bidangLayanan = getBidangLayanan(namaSub);
					let persentase = totalSiswa > 0 ? Math.round((countYa[idx] / totalSiswa) * 100) : 0;
					
					return [
						idx + 1,
						bidangLayanan.toUpperCase(),
						namaSub,
						s.Teks_Soal,
						`${persentase}%`
					];
				});

				// 5. Eksekusi Cetak PDF (Portrait)
				const { jsPDF } = window.jspdf;
				const doc = new jsPDF('p', 'mm', 'a4'); // 'p' DIUBAH MENJADI PORTRAIT
				const mL = 15, mR = 15, mT = 15, mB = 15; // Margin disesuaikan
				const cW = doc.internal.pageSize.getWidth();
				const cX = cW / 2;

				// Kop Surat
				const [logoKiriB64, logoKananB64] = await Promise.all([
					urlToBase64(dbSekolah.Logo_Kiri  || ''),
					urlToBase64(dbSekolah.Logo_Kanan || '')
				]);

				cetakLogoAman(doc, logoKiriB64,  mL,       mT, 24, 24);
				cetakLogoAman(doc, logoKananB64, cW-mR-24, mT, 24, 24);

				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(14);
				doc.text(dbSekolah.Pemerintah || '', cX, mT+4, {align:"center"});
				doc.text(dbSekolah.Instansi || 'DINAS PENDIDIKAN DAN KEBUDAYAAN', cX, mT+10, {align:"center"});
				const h3 = (window.SUPERAPP_IDENTITAS || {}).header3 ? 6 : 0; if (h3) doc.text((window.SUPERAPP_IDENTITAS || {}).header3, cX, mT + 16, { align: 'center' });
				doc.setFontSize(16);
				doc.text(dbSekolah.Nama_Sekolah || 'NAMA SEKOLAH', cX, mT+17 + h3, {align:"center"});
				doc.setFontSize(14);
				doc.text((window.SUPERAPP_IDENTITAS?.judul_bk || 'BIMBINGAN DAN KONSELING').toUpperCase(), cX, mT+24 + h3, {align:"center"});
				doc.setFont(SUPERAPP_FONT,"normal"); doc.setFontSize(10);
				const extraY6 = cetakAlamatSekolah(doc, dbSekolah.Alamat || 'Alamat Sekolah', cX, mT+30 + h3, { geser: h3 });

				// Garis Penutup Kop
				doc.setLineWidth(0.8); doc.line(mL, mT+34+extraY6, cW-mR, mT+34+extraY6);
				doc.setLineWidth(0.3); doc.line(mL, mT+35.5+extraY6, cW-mR, mT+35.5+extraY6);

				// Judul Dokumen
				let nY = mT + 48 + extraY6;
				doc.setFont(SUPERAPP_FONT,"bold"); doc.setFontSize(13);
				doc.text("DOKUMEN INSTRUMEN ALAT UNGKAP MASALAH (AUM) & ANALISIS BUTIR SOAL", cX, nY, {align:"center"});
				
				nY += 6;
				doc.setFont(SUPERAPP_FONT,"normal"); doc.setFontSize(11);
				doc.text(`Tingkatan: ${namaTingkat}   |   Tahun Ajaran: ${namaTahun}   |   Total Responden: ${totalSiswa} Siswa`, cX, nY, {align:"center"});

				// Tabel Cetak
				nY += 8;
				doc.autoTable({
					startY: nY,
					margin: { left: mL, right: mR, bottom: mB },
					head: [['No.', 'Bidang', 'Fokus / Sub-Bidang', 'Pernyataan Instrumen AUM', 'Hasil ("YA")']],
					body: dataTabel,
					theme: 'grid',
					headStyles: {
						fillColor: [230, 230, 230], textColor: [0, 0, 0], fontStyle: 'bold',
						halign: 'center', valign: 'middle', lineColor: [0, 0, 0], lineWidth: 0.2
					},
					styles: {
						font: SUPERAPP_FONT, fontSize: 9, halign: 'center', valign: 'middle',
						lineColor: [0, 0, 0], lineWidth: 0.2, textColor: [0, 0, 0], cellPadding: 2
					},
					columnStyles: {
						0: { cellWidth: 12 },  // No.
						1: { cellWidth: 20 }, // Bidang
						2: { cellWidth: 32 }, // Sub-Bidang
						3: { halign: 'left' }, // Teks Pernyataan (Sisa ruang kertas)
						4: { cellWidth: 22, fontStyle: 'bold' } // Hasil Kebutuhan
					}
				});

				// 6. PENAMBAHAN TANDA TANGAN (Otomatis & Presisi)
				let finalY = doc.lastAutoTable.finalY + 15;
				
				// Cek apakah sisa halaman cukup untuk tanda tangan (butuh sekitar 40mm)
				if (finalY > (doc.internal.pageSize.getHeight() - 45)) {
					doc.addPage('a4', 'portrait');
					finalY = mT + 20; // Mulai dari atas di halaman baru
				}

				const formatTglTtd = tglCetak();

				doc.setFont(SUPERAPP_FONT, 'normal');
				doc.setFontSize(11);
				doc.text(`${SUPERAPP_KOTA()}, ${formatTglTtd}`, cX, finalY, {align: 'center'});
				doc.text('Guru Bimbingan dan Konseling,', cX, finalY + 6, {align: 'center'});

				doc.setFont(SUPERAPP_FONT, 'bold');
				doc.text(document.getElementById('guruProfileName').innerText, cX, finalY + 28, {align: 'center'});
				doc.setFont(SUPERAPP_FONT, 'normal');
				doc.text(SUPERAPP_SAYA(document.getElementById('guruProfileNIP').innerText.replace(/NI[PY][:.]\s*/i,'')), cX, finalY + 33, {align: 'center'});

				window.open(doc.output('bloburl'), '_blank');
				loadHide();

			} catch(err) {
				loadHide();
				Swal.fire('Gagal Mencetak', err.message, 'error');
			}
		}
		
		// FUNGSI MEMBUKA MODAL INFO & PANDUAN
		function bukaModalInfo() {
			new bootstrap.Modal(document.getElementById('modalInfoAplikasi')).show();
		}
		function bukaModalPanduan() {
			new bootstrap.Modal(document.getElementById('modalPanduanAUM')).show();
		}
		
		async function urlToBase64(url) {
			// PENTING: url kosong/undefined WAJIB langsung return null di sini.
			// Kalau tidak, fetch('') pada server online (http/https) akan berhasil
			// mengambil ulang halaman itu sendiri (bukan error seperti di file://
			// lokal), sehingga logo yang sebenarnya kosong dianggap "ada" dan
			// merusak logika posisiLogoCover (logo tunggal jadi menempel kiri,
			// bukan di tengah).
			if (!url || !String(url).trim()) return null;
			try {
				const res = await fetch(url);
				const blob = await res.blob();
				return new Promise((resolve, reject) => {
					const reader = new FileReader();
					reader.onloadend = () => resolve(reader.result);
					reader.onerror = reject;
					reader.readAsDataURL(blob);
				});
			} catch(e) { return null; }
		}

		// --- CETAK LOGO SECARA AMAN (anti-gagal total jika 1 logo bermasalah) ---
		// Kalau logo gagal di-print (format aneh dsb), fungsi ini tidak akan
		// menghentikan proses pembuatan PDF secara keseluruhan.
		function cetakLogoAman(doc, b64, x, y, w, h) {
			if (!b64) return;
			try {
				doc.addImage(b64, 'PNG', x, y, w, h);
			} catch (e) {
				try { doc.addImage(b64, 'JPEG', x, y, w, h); } catch (err) { /* logo dilewati, PDF tetap lanjut */ }
			}
		}

		// --- HITUNG POSISI LOGO PADA KOP SURAT (kiri/kanan tetap rapi walau 1 logo saja) ---
		function posisiLogoKop(cW, mL, mR, logoSize) {
			return {
				kiri:  mL,
				kanan: cW - mR - logoSize
			};
		}

		// --- HITUNG POSISI LOGO PADA COVER (di tengah jika cuma 1, kiri-kanan jika 2) ---
		function posisiLogoCover(cX, logoSize, gap, ada2) {
			if (ada2) {
				return { kiri: cX - gap - logoSize, kanan: cX + gap };
			}
			// Hanya 1 logo (atau 0) -> selalu ditempatkan tepat di tengah
			return { tengah: cX - (logoSize / 2) };
		}

        function logout() {
            // Mengecek apakah siswa sedang berada di dalam halaman CBT (sedang ujian)
            const sedangUjian = document.getElementById('view-cbt').classList.contains('active');

            if (sedangUjian) {
                // KONDISI A: Sedang di dalam ujian dan menekan tombol keluar
                Swal.fire({
                    title: 'Tinggalkan Lembar Ujian?',
                    text: 'Jawaban sementara Anda sudah tersimpan. Anda akan kembali ke Beranda Siswa.',
                    icon: 'warning',
                    showCancelButton: true,
                    confirmButtonColor: '#9C7A24',
                    cancelButtonColor: '#57534E',
                    confirmButtonText: 'Ya, Ke Beranda',
                    cancelButtonText: 'Batal'
                }).then(r => {
                    if(r.isConfirmed) {
                        switchView('view-dashboard-siswa'); // Lari ke beranda siswa, BUKAN logout total
                    }
                });
            } else {
                // KONDISI B & C: Sedang di Dashboard (baik sebelum/sesudah tes) atau Guru BK
                Swal.fire({
                    title: 'Akhiri Sesi?',
                    text: 'Anda akan keluar sepenuhnya dari aplikasi.',
                    icon: 'warning',
                    showCancelButton: true,
                    confirmButtonColor: '#9C7A24',
                    cancelButtonColor: '#57534E',
                    confirmButtonText: 'Ya, Keluar',
                    cancelButtonText: 'Batal'
                }).then(r => {
                    if(r.isConfirmed) {
                        location.reload(); // Logout total dan kembali ke halaman login
                    }
                });
            }
        }