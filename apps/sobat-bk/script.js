// ==========================================
        // KONFIGURASI SISTEM
        // ==========================================
        const GAS_API_URL = SUPERAPP_CONFIG.fn("sobat-bk-api"); // Supabase Edge Function (sesi dikirim otomatis oleh shared/sesi.js)

		let stateGuruUniversal = {
			data: [],
			filtered: [],
			halaman: 1,
			perHalaman: 8
		};
        
        const DATABASE_SCHEMA = {
			"Guru":        { headers: ["username","nama_lengkap","nip_nuptk","tempat_lahir","tanggal_lahir","jenis_kelamin","agama","alamat_lengkap","no_wa","email","pendidikan_terakhir","url_foto_profil","status_akun"] },
			"Aplikasi":    { headers: ["id_aplikasi","nama_aplikasi","deskripsi","url_aplikasi","url_ikon","mode_buka","status"] },
			"Portal":      { headers: ["id_portal","nama_layanan","deskripsi","url_layanan","url_ikon","mode_buka","status"] },
			"Media Ajar":  { headers: ["id_media","nama_rplbk","deskripsi","url_media","url_cover","diupload_oleh","tanggal_upload","status"] },
			"Video":       { headers: ["id_video","judul_video","deskripsi","url_youtube","url_thumbnail","ditambahkan_oleh","status"] },
			"Berita":      { headers: ["id_berita","judul_berita","kategori_berita","isi_berita","url_gambar_cover","penulis","tanggal_publikasi","status"] },
			"Karya":       { headers: ["id_karya","judul_karya","kategori_karya","isi_deskripsi_karya","url_gambar_karya","pembuat_karya","tanggal_upload","status"] },
			"Foto Galeri": { headers: ["id_galeri","judul_foto","keterangan_foto","url_foto","tanggal_upload","status"] },
			"Testimoni":   { headers: ["id_testimoni","nama_pengirim","peran","isi_testimoni","tanggal_kirim","status_tampil"] },
			"QnA":         { headers: ["id_qna","nama_penanya","pertanyaan","jawaban","tanggal_tanya","tanggal_jawab","status_tampil"] },
			"Pengguna":    { headers: ["id_pengguna","username","data_json","status","tanggal_daftar"] },
			"Laporan":     { headers: ["id_laporan","id_pengguna","status","tanggal_lapor","data_json"] },
			"Konsultasi":  { headers: ["id_konsultasi","id_pengguna","status","tanggal_mulai","tanggal_update","data_json"] },
			"Booking":     { headers: ["id_booking","id_pengguna","status","tanggal_booking","data_json"] },
			"Saran":       { headers: ["id_saran","id_pengguna","status","tanggal_kirim","data_json"] },
			"Izin":        { headers: ["id_izin","id_pengguna","status","tanggal_izin","data_json"] },
			"Pengumuman":  { headers: ["id_pengumuman","judul_pengumuman","deskripsi_pengumuman","tanggal_mulai","tanggal_berakhir","url_link","mode_buka","status"] },
			"Pengaturan":  { headers: ["id_pengaturan","kunci_pengaturan","nilai_pengaturan","deskripsi_pengaturan"] }
		};

		const sheetsConfig = [
			{ name: "Guru", icon: "ph-chalkboard-teacher" },
			{ name: "Portal", icon: "ph-globe-hemisphere-west" },
			{ name: "Media Ajar", icon: "ph-books" },
			{ name: "Video", icon: "ph-youtube-logo" },
			{ name: "Berita", icon: "ph-newspaper" },
			{ name: "Karya", icon: "ph-palette" },
			{ name: "Foto Galeri", icon: "ph-image" },
			{ name: "Testimoni", icon: "ph-chat-circle-text" },
			{ name: "QnA", icon: "ph-question" },
			{ name: "Pengguna", icon: "ph-users" },
			{ name: "Laporan", icon: "ph-flag" },
			{ name: "Konsultasi", icon: "ph-chats" },
			{ name: "Booking", icon: "ph-calendar-check" },
			{ name: "Saran", icon: "ph-lightbulb" },
			{ name: "Izin", icon: "ph-door-open" },
			{ name: "Pengumuman", icon: "ph-megaphone" },
			{ name: "Pengaturan", icon: "ph-gear" }
		];
        
        let currentSheet = "Berita";
        let tableData = [];
        let tableHeaders = [];
        let currentEditId = null;

        let publicDataDB = { berita: [], karya: [] };
        let kembaliKePage = 'page-beranda';
        let loggedInUser = null;
		let sesiKonsultasiList = []; // Menyimpan daftar sesi user
		let aktifKonsultasiId = null; // Menyimpan ID sesi yang sedang dibuka
		let dataGuruBKAktif = []; // Cache daftar guru BK
		
		let stateLaporPengguna = {
			data: [], filtered: [], halaman: 1, perHalaman: 3
		};
		
		// Menandakan posisi navigasi dashboard aktif
		let isAtDashboardHub = true;

        // ==========================================
        // FUNGSI ALERT & FORMAT TANGGAL
        // ==========================================
        const alertLoading = (msg = "Memproses...") => Swal.fire({ title: msg, allowOutsideClick: false, showConfirmButton: false, didOpen: () => Swal.showLoading() });
        const alertSuccess = (msg) => Swal.fire({ icon: 'success', title: 'Berhasil', text: msg, confirmButtonText: 'Tutup' });
        const alertError = (msg) => Swal.fire({ icon: 'error', title: 'Ups!', text: msg, confirmButtonText: 'Tutup' });

        const toBase64 = file => new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.readAsDataURL(file);
            reader.onload = () => resolve(reader.result);
            reader.onerror = error => reject(error);
        });

        // PERBAIKAN 3: FUNGSI KONVERTER TANGGAL AGAR TIDAK MUNCUL 000.000 (Z/T)
        function formatTanggal(str) {
            if(!str) return "-";
            if(typeof str === 'string' && (str.includes("T") || str.match(/^\d{4}-\d{2}-\d{2}$/))) {
                let d = new Date(str);
                if(!isNaN(d.getTime())) {
                    const months = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
                    return `${d.getDate().toString().padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`;
                }
            }
            return str;
        }

        // Konverter khusus untuk masuk ke kotak <input type="date">
        function formatTanggalInput(str) {
            if(!str) return "";
            if(typeof str === 'string' && (str.includes("T") || str.match(/^\d{4}-\d{2}-\d{2}$/))) {
                let d = new Date(str);
                if(!isNaN(d.getTime())) return d.toISOString().split('T')[0];
            }
            return str;
        }
		
		function fixDriveUrl(url) {
			if (!url) return '';
			if (url.includes('drive.google.com')) {
				let fileId = url.match(/\/d\/(.*?)(\/|$)/);
				if (fileId) return `https://drive.google.com/thumbnail?id=${fileId[1]}&sz=w400`;
			}
			return url;
		}

        // ==========================================
        // BERKAS: kompres otomatis di browser, unggah ke Drive BARU saat klik Simpan/Kirim
        // ==========================================
        const MAKS_GAMBAR_KB = 200, MAKS_PDF_KB = 1024;
        let pendingUnggah = {};   // formulir admin: { kolom: berkas siap unggah }

        function _muatGambar(file) {
            return new Promise((res, rej) => {
                const u = URL.createObjectURL(file), im = new Image();
                im.onload = () => { URL.revokeObjectURL(u); res(im); };
                im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Gambar tidak dapat dibaca.')); };
                im.src = u;
            });
        }
        // Kecilkan gambar sampai <= maksKB (dimensi & kualitas diturunkan bertahap). png=true: tetap PNG (transparan, untuk ikon).
        async function kompresGambar(file, { maksKB = MAKS_GAMBAR_KB, sisi = 1280, png = false } = {}) {
            const im = await _muatGambar(file);
            const toBlob = (cv, t, q) => new Promise(r => cv.toBlob(r, t, q));
            let s = sisi;
            for (let n = 0; n < 14; n++) {
                const k = Math.min(1, s / Math.max(im.width, im.height));
                const w = Math.max(1, Math.round(im.width * k)), h = Math.max(1, Math.round(im.height * k));
                const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
                const ctx = cv.getContext('2d');
                if (png) {
                    ctx.drawImage(im, 0, 0, w, h);
                    const b = await toBlob(cv, 'image/png');
                    if (b && b.size <= maksKB * 1024) return { blob: b, mime: 'image/png', ext: 'png' };
                } else {
                    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(im, 0, 0, w, h);
                    for (let q = 0.85; q >= 0.35; q -= 0.1) {
                        const b = await toBlob(cv, 'image/jpeg', q);
                        if (b && b.size <= maksKB * 1024) return { blob: b, mime: 'image/jpeg', ext: 'jpg' };
                    }
                }
                s = Math.round(s * 0.8);
                if (s < 64) break;
            }
            throw new Error('Gambar tidak dapat dikecilkan hingga ' + maksKB + ' KB.');
        }
        // Siapkan berkas (belum diunggah): gambar -> dikompres <200 KB, PDF -> maks 1 MB.
        async function siapkanBerkas(file, opt = {}) {
            const dasar = (file.name || 'berkas').replace(/\.[^.]+$/, '').slice(0, 60) || 'berkas';
            if (file.type.startsWith('image/')) {
                const png = !!opt.png && file.type === 'image/png';
                const r = await kompresGambar(file, { png, sisi: png ? 512 : 1280 });
                return { blob: r.blob, name: dasar + '.' + r.ext, mime: r.mime, kb: Math.ceil(r.blob.size / 1024) };
            }
            if (file.type === 'application/pdf') {
                if (file.size > MAKS_PDF_KB * 1024) {
                    throw new Error('PDF ' + Math.ceil(file.size / 1024) + ' KB melebihi batas 1 MB. ' +
                        (opt.bolehTautan ? 'Kecilkan PDF-nya, atau tempel tautan (mis. Google Drive) pada kolom tautan.' : 'Kecilkan PDF-nya atau gunakan foto/scan berupa gambar.'));
                }
                return { blob: file, name: file.name || (dasar + '.pdf'), mime: file.type, kb: Math.ceil(file.size / 1024) };
            }
            throw new Error('Jenis berkas tidak didukung. Pilih gambar atau PDF.');
        }
        // Unggah ke Google Drive (lewat server). Dipanggil HANYA saat tombol Simpan/Kirim ditekan.
        async function unggahBerkas(b) {
            try {
                const base64 = await toBase64(b.blob);
                const res = await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify({ action: 'upload', fileName: b.name, mimeType: b.mime, base64Data: base64.split(',')[1] }) });
                const r = await res.json();
                return r.status === 'success' ? { ok: true, url: r.url } : { ok: false, message: r.message || 'Gagal mengunggah berkas.' };
            } catch (e) { return { ok: false, message: 'Gagal terhubung ke penyimpanan. Periksa koneksi internet.' }; }
        }
        // Tempel tautan manual (alternatif untuk PDF > 1 MB)
        function setLinkBerkas(col, v) {
            document.getElementById('hidden-' + col).value = (v || '').trim();
            delete pendingUnggah[col];
            const f = document.getElementById('input-' + col); if (f) f.value = '';
            const i = document.getElementById('info-' + col); if (i) i.textContent = '';
        }

        // ID otomatis: AWALAN-TANGGAL-ACAK, mis. BRT-20261213-X7K2P
        const AWALAN_ID = { 'Aplikasi': 'APL', 'Portal': 'PTL', 'Media Ajar': 'MDA', 'Video': 'VID', 'Berita': 'BRT', 'Karya': 'KRY', 'Foto Galeri': 'GLR', 'Testimoni': 'TST', 'QnA': 'QNA', 'Pengumuman': 'PGM', 'Pengaturan': 'PGT', 'Pengguna': 'PGN' };
        function buatIdOtomatis(sheet) {
            const tgl = new Date().toISOString().slice(0, 10).replace(/-/g, '');
            const acak = (Math.random().toString(36) + '00000').slice(2, 7).toUpperCase();
            return (AWALAN_ID[sheet] || 'ID') + '-' + tgl + '-' + acak;
        }

        // Dropdown akun guru (dari Ruang Data) untuk menambah profil guru
        async function muatAkunGuruRuangData() {
            const sel = document.getElementById('input-username'); if (!sel) return;
            try {
                const res = await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify({ action: 'daftar_akun_guru' }) });
                const r = await res.json();
                if (r.status !== 'success') { sel.innerHTML = `<option value="">${r.message || 'Gagal memuat akun guru'}</option>`; return; }
                if (!r.data.length) { sel.innerHTML = '<option value="">Semua akun guru sudah punya profil</option>'; return; }
                const q = t => String(t || '').replace(/"/g, '&quot;');
                sel.innerHTML = '<option value="">-- Pilih akun guru dari Ruang Data --</option>' +
                    r.data.map(g => `<option value="${q(g.username)}" data-nama="${q(g.nama_guru)}" data-nip="${q(g.nip)}">${q(g.nama_guru || g.username)} (${q(g.username)})</option>`).join('');
                sel.onchange = () => {
                    const o = sel.selectedOptions[0];
                    const n = document.getElementById('input-nama_lengkap'); if (n && !n.value) n.value = o.dataset.nama || '';
                    const p = document.getElementById('input-nip_nuptk'); if (p && !p.value) p.value = o.dataset.nip || '';
                };
            } catch (e) { sel.innerHTML = '<option value="">Gagal memuat akun guru</option>'; }
        }

        // ==========================================
        // LOGIKA NAVIGASI PUBLIK (SINGLE PAGE)
        // ==========================================
        function navigasiPublic(targetId, elBtn) {
            document.querySelectorAll('.public-page').forEach(p => p.classList.add('hidden'));
            document.getElementById(targetId).classList.remove('hidden');
            window.scrollTo({top: 0, behavior: 'smooth'});
			if(targetId === 'page-layanan') cekSesiPengguna();

            // Penanda menu aktif dibaca dari data-pages, jadi tidak bergantung pada urutan tombol
            const navBtns = document.querySelectorAll('.nav-btn-public');
            const cocok = [...navBtns].find(btn => (btn.dataset.pages || '').split(' ').includes(targetId));
            if(cocok || elBtn) kembaliKePage = targetId;
            navBtns.forEach(btn => btn.classList.toggle('is-active', btn === cocok));
        }

        // ==========================================
        // INISIALISASI TAMU & PENARIKAN DATA
        // ==========================================
      window.onload = async () => {
			renderPreviewLayanan();
			renderStatusDaftar();
			tampilKutipan();
			await Swal.fire({
				html: `
					<div class="sb-atas">
						<div class="sb-cincin"><img src="../../assets/logo-sobatbk.png" alt="" onerror="this.style.visibility='hidden'"></div>
						<p class="sb-sekolah"><span data-identitas="nama"></span></p>
						<h2>SOBAT BK</h2>
						<p class="sb-sub">Superapp Layanan BK &amp; Administrasi Terpadu</p>
					</div>
					<p class="sb-isi">Pusat informasi BK, konsultasi online, laporan, asesmen, dan administrasi BK dalam satu tempat.</p>`,
				confirmButtonText: 'Masuk',
				buttonsStyling: false,
				allowOutsideClick: false,
				allowEscapeKey: false,
				customClass: { container: 'sb-latar', popup: 'sb-sambut', confirmButton: 'sb-masuk' },
				hideClass: { popup: 'sb-susut', backdrop: 'sb-jernih' },
				preConfirm: () => {
					Swal.getPopup().classList.add('sb-memuat');
					Swal.getConfirmButton().disabled = true;
					Swal.getConfirmButton().textContent = 'Menyiapkan…';
					return new Promise(selesai => setTimeout(() => selesai(true), 1400));
				}
			});
			fetchPublicData();
		};

        async function fetchPublicData() {
            try {
                const sheetsToFetch = ["Pengumuman", "Portal", "Video", "Berita", "Karya", "Foto Galeri", "QnA", "Testimoni"];
                for (let sheet of sheetsToFetch) {
                    let res = await fetch(GAS_API_URL, { method: "POST", body: JSON.stringify({ action: "read", sheet: sheet }) });
                    let dat = await res.json();
                    
                    let containerId = sheet.toLowerCase().replace(' ', '-') + "-container";
                    if(sheet === "Foto Galeri") containerId = "galeri-container";

                    if(dat.status === "success" && dat.data.length > 0) {
                        let activeData = dat.data.filter(d => d.status === "Aktif" || d.status_tampil === "Tampil");
                        
						if(sheet === "Pengumuman") { renderPengumuman(activeData); renderBerandaPengumuman(activeData); }
                        if(sheet === "Portal") { const abjad = [...activeData].sort((a, b) => String(a.nama_layanan || '').localeCompare(String(b.nama_layanan || ''), 'id', { sensitivity: 'base' })); renderPortal(abjad); renderBerandaPortal(activeData); updateStatistik("Portal", activeData); }
						if(sheet === "Video") { renderVideo(activeData); renderBerandaVideo(activeData); updateStatistik("Video", activeData); }
						if(sheet === "Berita") {
							// Kabar dengan tanggal publikasi terbaru tampil paling awal; tanpa tanggal di akhir
							const waktu = d => Date.parse(formatTanggalInput(d.tanggal_publikasi)) || 0;
							activeData.sort((a, b) => waktu(b) - waktu(a));
						}
						if(sheet === "Berita") { publicDataDB.berita = activeData; renderBerita(activeData); renderBerandaBerita(activeData); updateStatistik("Berita", activeData); }
						if(sheet === "Karya") { publicDataDB.karya = activeData; renderKarya(activeData); updateStatistik("Karya", activeData); }
						if(sheet === "Foto Galeri") {
							// Foto dengan tanggal unggah terbaru tampil paling awal; tanpa tanggal di akhir
							const waktu = d => Date.parse(formatTanggalInput(d.tanggal_upload)) || 0;
							activeData.sort((a, b) => waktu(b) - waktu(a));
						}
						if(sheet === "Foto Galeri") { renderGaleri(activeData); renderBerandaGaleri(activeData); }
						if(sheet === "QnA") renderQnA(activeData);
						if(sheet === "Testimoni") { renderTestimoni(activeData); renderBerandaTestimoni(activeData); }
                    } else {
						if(sheet === "Pengumuman") renderBerandaPengumuman([]);
						if(sheet === "Berita") renderBerandaBerita([]);
						if(sheet === "Portal") renderBerandaPortal([]);
                        if(document.getElementById(containerId)) {
                            document.getElementById(containerId).innerHTML = `<p class="col-span-full w-full text-center text-slate-400 italic text-sm py-10 border border-dashed border-slate-200 rounded-2xl bg-white">Belum ada data ${sheet}.</p>`;
                        }
                    }
                }
            } catch (error) { console.error("Gagal menarik data", error); }
        }
		
		async function refreshPublicData() {
			const icon = document.getElementById('icon-refresh');
			const btn = document.getElementById('btn-refresh');
			icon.classList.add('animate-spin');
			btn.disabled = true;
			await fetchPublicData();
			icon.classList.remove('animate-spin');
			btn.disabled = false;
			Swal.fire({
				toast: true,
				position: 'top-end',
				icon: 'success',
				title: 'Data berhasil diperbarui!',
				showConfirmButton: false,
				timer: 2000,
				timerProgressBar: true,
				customClass: { popup: 'rounded-2xl' }
			});
		}

        // ==========================================
        // RENDER TAMPILAN KARTU
        // ==========================================
        function renderPortal(data) {
			const container = document.getElementById("portal-container");
			if(!container) return;
			container.className = "ab-app-grid ab-app-grid-lebar";
			const hitung = document.getElementById("portal-count");
			if(hitung) hitung.textContent = data.length + ' aplikasi tersedia';
			container.innerHTML = data.map(kartuAplikasi).join('');
			const q = document.getElementById('cari-portal');
			if(q && q.value) cariPortal(q.value);
		}

		function cariPortal(teks) {
			const q = (teks || '').trim().toLowerCase();
			let ada = 0;
			document.querySelectorAll('#portal-container [data-cari]').forEach(t => { const ok = !q || t.dataset.cari.includes(q); t.hidden = !ok; if(ok) ada++; });
			const kosong = document.getElementById('portal-kosong');
			if(kosong) kosong.hidden = !q || ada > 0;
		}

        function renderVideo(data) {
			document.getElementById("video-container").innerHTML = data.map(v => {
				let vidId = '';
				if(v.url_youtube.includes('v=')) {
					vidId = v.url_youtube.split('v=')[1].split('&')[0];
				} else if(v.url_youtube.includes('youtu.be/')) {
					vidId = v.url_youtube.split('youtu.be/')[1].split('?')[0];
				}
				return `
				<div class="glass-card bg-white rounded-[2rem] overflow-hidden shadow-sm hover:shadow-xl transition border border-slate-100 group">
					<div class="relative w-full rounded-t-[2rem] overflow-hidden" style="padding-top:56.25%;">
						<iframe
							src="https://www.youtube.com/embed/${vidId}?rel=0&modestbranding=1"
							class="absolute top-0 left-0 w-full h-full"
							frameborder="0"
							allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
							allowfullscreen
							loading="lazy">
						</iframe>
					</div>
					<div class="p-5 border-t border-slate-100">
						<div class="flex items-start gap-3">
							<div class="w-8 h-8 bg-red-50 rounded-xl flex items-center justify-center shrink-0 mt-0.5">
								<i class="ph-fill ph-youtube-logo text-red-500 text-base"></i>
							</div>
							<div>
								<h5 class="font-bold text-slate-900 text-sm line-clamp-2 leading-snug group-hover:text-blue-600 transition">${v.judul_video}</h5>
								${v.deskripsi ? `<p class="text-slate-400 text-xs mt-1 line-clamp-2 leading-relaxed">${v.deskripsi}</p>` : ''}
								<p class="text-[10px] font-bold text-slate-300 uppercase tracking-widest mt-2">${v.ditambahkan_oleh || ''}</p>
							</div>
						</div>
					</div>
				</div>`;
			}).join('');
		}

        function renderBerita(data) {
			document.getElementById("berita-container").innerHTML = data.map((item, index) => `
				<article onclick="bukaDetail('berita', ${index})" class="cursor-pointer bg-white rounded-[2rem] overflow-hidden hover:-translate-y-1 hover:shadow-xl transition flex flex-col border border-slate-100 group shadow-sm">
					<div class="h-48 relative overflow-hidden">
						<img src="${fixDriveUrl(item.url_gambar_cover)}" class="w-full h-full object-cover group-hover:scale-105 transition">
						<div class="absolute inset-0 bg-gradient-to-t from-slate-900/60 to-transparent opacity-0 group-hover:opacity-100 transition"></div>
						<span class="absolute top-3 left-3 text-white text-[9px] font-bold uppercase tracking-widest px-3 py-1 rounded-full shadow ${
							item.kategori_berita === 'Artikel' ? 'bg-violet-500' :
							item.kategori_berita === 'Informasi' ? 'bg-emerald-500' :
							'bg-blue-600'
						}">${item.kategori_berita || 'Berita'}</span>
					</div>
					<div class="p-6 flex flex-col flex-1">
						<h3 class="font-extrabold text-slate-900 text-base mb-2 line-clamp-2 group-hover:text-blue-600 transition leading-snug">${item.judul_berita}</h3>
						<div class="text-slate-500 text-xs mb-4 line-clamp-3 leading-relaxed">${item.isi_berita.replace(/<[^>]*>?/gm, '')}</div>
						<div class="mt-auto flex items-center justify-between pt-3 border-t border-slate-100">
							<span class="text-[10px] font-bold text-slate-400 flex items-center gap-1">
								<i class="ph-bold ph-calendar-blank text-blue-400"></i> ${formatTanggal(item.tanggal_publikasi)}
							</span>
							<span class="text-[10px] font-bold text-slate-400 flex items-center gap-1">
								<i class="ph-bold ph-user-circle text-amber-400"></i> ${item.penulis || 'Admin'}
							</span>
						</div>
					</div>
				</article>`).join('');
		}

        function renderKarya(data) {
			document.getElementById("karya-container").innerHTML = data.map((item, index) => `
				<div onclick="bukaDetail('karya', ${index})" class="cursor-pointer bg-white rounded-[2rem] shadow-sm hover:shadow-2xl transition-all duration-300 text-center group border border-slate-100 overflow-hidden hover:-translate-y-2">
					<div class="relative h-48 bg-slate-100 overflow-hidden">
						<img src="${fixDriveUrl(item.url_gambar_karya)}" class="w-full h-full object-cover group-hover:scale-110 transition duration-500">
						<div class="absolute inset-0 bg-gradient-to-t from-slate-900/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition duration-300 flex flex-col justify-end p-4">
							<p class="text-white text-xs font-bold translate-y-4 group-hover:translate-y-0 transition duration-300 line-clamp-1">${item.judul_karya}</p>
						</div>
						<span class="absolute top-3 left-3 bg-amber-500 text-white text-[9px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full shadow">${item.kategori_karya}</span>
					</div>
					<div class="p-4">
						<h4 class="font-bold text-slate-900 text-sm line-clamp-1 group-hover:text-amber-600 transition">${item.judul_karya}</h4>
						<p class="text-[10px] text-slate-400 mt-1 font-bold flex items-center justify-center gap-1">
							<i class="ph-bold ph-user text-amber-400"></i> ${item.pembuat_karya}
						</p>
					</div>
				</div>`).join('');
		}

        function renderGaleri(data) {
            document.getElementById("galeri-container").innerHTML = data.map(item => `
                <div class="break-inside-avoid mb-4 rounded-3xl overflow-hidden relative group cursor-pointer shadow-sm border border-slate-100" onclick="Swal.fire({imageUrl: '${fixDriveUrl(item.url_foto)}', imageAlt: '${item.judul_foto}', title: '${item.judul_foto}', text: '${item.keterangan_foto}', confirmButtonColor: '#1e3a8a', customClass: { popup: 'rounded-3xl' }})">
                    <img src="${fixDriveUrl(item.url_foto)}" class="w-full object-cover hover:scale-105 transition duration-500">
                    <div class="absolute inset-0 bg-gradient-to-t from-slate-900/80 via-slate-900/20 to-transparent opacity-0 group-hover:opacity-100 transition flex flex-col justify-end p-5">
                        <p class="text-white text-sm font-bold translate-y-4 group-hover:translate-y-0 transition">${item.judul_foto}</p>
                    </div>
                </div>`).join('');
        }

        const qnaColors = [
			{ bg: 'bg-blue-50', border: 'border-blue-200', icon: 'text-blue-500', iconName: 'ph-student' },
			{ bg: 'bg-emerald-50', border: 'border-emerald-200', icon: 'text-emerald-500', iconName: 'ph-chats-circle' },
			{ bg: 'bg-amber-50', border: 'border-amber-200', icon: 'text-amber-500', iconName: 'ph-lightbulb' },
			{ bg: 'bg-purple-50', border: 'border-purple-200', icon: 'text-purple-500', iconName: 'ph-heart' },
			{ bg: 'bg-rose-50', border: 'border-rose-200', icon: 'text-rose-500', iconName: 'ph-hand-heart' },
		];

		function renderQnA(data) {
			document.getElementById("qna-container").innerHTML = data.map(item => `
				<details class="ab-card qna-item">
					<summary><b class="qna-ikon" aria-hidden="true"><i class="ph-fill ph-question"></i></b><span>${item.pertanyaan}</span><i class="ph-bold ph-caret-down" aria-hidden="true"></i></summary>
					<div class="qna-jawab">${item.jawaban}</div>
				</details>`).join('');
			cariQnA(document.getElementById("qna-cari").value);
		}

		function cariQnA(kata) {
			const q = kata.trim().toLowerCase();
			const daftar = [...document.querySelectorAll("#qna-container .qna-item")];
			daftar.forEach(el => el.hidden = !el.textContent.toLowerCase().includes(q));
			document.getElementById("qna-kosong").hidden = !q || daftar.some(el => !el.hidden);
		}
		
		function renderPengumuman(data) {
			const container = document.getElementById("pengumuman-container");
			if(!container) return;

			// Filter: hanya tampil jika tanggal hari ini dalam rentang aktif
			const today = new Date();
			today.setHours(0,0,0,0);

			const aktif = data.filter(item => {
				const mulai = new Date(item.tanggal_mulai);
				const berakhir = new Date(item.tanggal_berakhir);
				mulai.setHours(0,0,0,0);
				berakhir.setHours(23,59,59,999);
				return today >= mulai && today <= berakhir;
			});

			if(aktif.length === 0) {
				container.innerHTML = '<p class="ab-empty">Belum ada pengumuman aktif saat ini.</p>';
				return;
			}

			// terbaru di atas
			aktif.sort((a, b) => new Date(b.tanggal_mulai) - new Date(a.tanggal_mulai));
			window._pengumumanAktif = aktif;
			const HARI = 86400000;
			const awalHari = v => new Date(v).setHours(0,0,0,0);
			container.innerHTML = `<div class="ab-umum-list">` + aktif.map((item, idx) => {
				const mulai = new Date(item.tanggal_mulai);
				const umur = Math.round((today - awalHari(item.tanggal_mulai)) / HARI);
				const sisa = Math.round((awalHari(item.tanggal_berakhir) - today) / HARI);
				const label = (umur <= 2 ? '<span class="ab-umum-label baru">Baru</span>' : '') +
					(sisa <= 1 ? `<span class="ab-umum-label habis">Berakhir ${sisa === 0 ? 'hari ini' : 'besok'}</span>` : '');
				const punyaLink = item.url_link && String(item.url_link).trim() !== '';
				const isTab = (item.mode_buka || 'iframe') === 'tab';
				return `<details class="ab-card ab-umum" ${idx === 0 ? 'open' : ''}>
					<summary class="ab-umum-head">
						<span class="ab-umum-kotak"><b>${mulai.getDate()}</b><span>${mulai.toLocaleDateString('id-ID', { month: 'short' })}</span></span>
						<span class="ab-umum-info">
							<span class="ab-umum-judul">${escAB(item.judul_pengumuman)}</span>
							<span class="ab-umum-tgl">Berlaku s.d. ${escAB(formatTanggal(item.tanggal_berakhir))} ${label}</span>
						</span>
						<svg class="ab-umum-panah" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg>
					</summary>
					<div class="ab-umum-badan">
						<p class="ab-umum-isi">${escAB(item.deskripsi_pengumuman)}</p>
						${punyaLink ? `<button type="button" class="ab-umum-btn" onclick="bukaLinkPengumuman(${idx})">${isTab ? 'Buka di tab baru' : 'Buka selengkapnya'}</button>` : ''}
					</div>
				</details>`;
			}).join('') + `</div>`;
		}

		function bukaLinkPengumuman(i) {
			const it = (window._pengumumanAktif || [])[i];
			if(!it) return;
			if((it.mode_buka || 'iframe') === 'tab') window.open(it.url_link, '_blank');
			else openIframe(it.url_link, it.judul_pengumuman);
		}

        function renderTestimoni(data) {
			document.getElementById("testimoni-container").innerHTML = data.map(item => `
				<div class="break-inside-avoid bg-white p-7 rounded-[2rem] border border-slate-100 relative mb-6 shadow-sm hover:shadow-xl transition group hover:-translate-y-1 duration-300">
					<div class="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-amber-400 to-amber-500 rounded-t-[2rem]"></div>
					<i class="ph-fill ph-quotes text-slate-100 text-6xl absolute top-5 right-4 group-hover:text-amber-100 transition"></i>
					<div class="flex gap-1 mb-4 relative z-10">
						${[1,2,3,4,5].map(() => `<i class="ph-fill ph-star text-amber-400 text-sm"></i>`).join('')}
					</div>
					<p class="text-slate-600 text-sm leading-relaxed mb-6 font-medium relative z-10 italic">"${item.isi_testimoni}"</p>
					<div class="flex items-center gap-3 pt-4 border-t border-slate-100 relative z-10">
						<div class="w-11 h-11 rounded-full bg-gradient-to-tr from-blue-600 to-blue-900 flex items-center justify-center text-white shadow-md shrink-0">
							<i class="ph-fill ph-user text-lg"></i>
						</div>
						<div>
							<h4 class="font-bold text-slate-900 text-sm">${item.nama_pengirim}</h4>
							<span class="inline-block bg-amber-100 text-amber-700 text-[9px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full mt-0.5">${item.peran}</span>
						</div>
						<div class="ml-auto text-[10px] text-slate-300 font-bold">
							<i class="ph-bold ph-calendar-blank"></i> ${formatTanggal(item.tanggal_kirim)}
						</div>
					</div>
				</div>`).join('');
		}
		
		// ==========================================
		// FUNGSI BERANDA DINAMIS
		// ==========================================
		function updateStatistik(sheet, data) {
			const map = { "Berita": "stat-berita", "Video": "stat-video", "Karya": "stat-karya", "Portal": "stat-portal" };
			if(map[sheet]) {
				let el = document.getElementById(map[sheet]);
				if(el) { 
					let count = 0;
					let interval = setInterval(() => {
						count++;
						el.innerText = count;
						if(count >= data.length) clearInterval(interval);
					}, 80);
				}
			}
		}

		// ---------- Beranda Arah B ----------
		const escAB = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
		const svgAB = (d) => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"></path></svg>`;
		const IKON_APP = {
			'isi data diri siswa': 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21a8 8 0 0 1 16 0',
			'angket masalah (aum)': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M15.5 8.5l-2 5-5 2 2-5z',
			'tes persona': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M8 14s1.5 2 4 2 4-2 4-2 M9 9.5h.01 M15 9.5h.01',
			'aksara': 'M2 5h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z M22 5h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z',
			'evaluasi bk': 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
			'sipedas': 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
			'siap bk': 'M9 4h6v3H9z M7 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-1 M9 12h6 M9 16h6',
			'pintar bk': 'M2 9l10-5 10 5-10 5z M6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5',
			'sosiometri': 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M3 20a6 6 0 0 1 12 0 M17 11a3 3 0 1 0 0-6 M21 20a6 6 0 0 0-4-5.6'
		};
		const IKON_UMUM = 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z';

		// Kabar terbaru: 2 kartu di HP, 3 di laptop; berganti otomatis, bisa dipilih manual
		function geserKabar(el) {
			if(el._bersih) el._bersih();
			const nav = document.createElement('div');
			nav.className = 'kabar-nav';
			el.after(nav);
			let tahan = false, jeda = 0;
			const lebar = () => el.clientWidth + 14;
			const jumlah = () => el.clientWidth ? Math.max(1, Math.ceil((el.scrollWidth - 4) / lebar())) : 1;
			const kini = () => el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 ? jumlah() - 1 : Math.round(el.scrollLeft / lebar());
			const ke = i => el.scrollTo({ left: ((i + jumlah()) % jumlah()) * lebar(), behavior: 'smooth' });
			const tandai = () => nav.querySelectorAll('[data-hal]').forEach((t, n) => t.classList.toggle('aktif', n === kini()));
			const tombol = (teks, label, aksi) => {
				const t = document.createElement('button');
				t.type = 'button'; t.textContent = teks; t.setAttribute('aria-label', label);
				t.onclick = () => { jeda = Date.now() + 8000; aksi(); };
				nav.append(t);
				return t;
			};
			const susun = () => {
				nav.innerHTML = '';
				if(jumlah() < 2) return;
				tombol('‹', 'Sebelumnya', () => ke(kini() - 1)).className = 'panah';
				for(let i = 0; i < jumlah(); i++) tombol('', 'Halaman ' + (i + 1), () => ke(i)).dataset.hal = i;
				tombol('›', 'Berikutnya', () => ke(kini() + 1)).className = 'panah';
				tandai();
			};
			const sentuh = () => jeda = Date.now() + 8000;
			el.onpointerenter = e => { if(e.pointerType === 'mouse') tahan = true; };
			el.onpointerleave = () => tahan = false;
			el.ontouchstart = el.ontouchend = el.onwheel = sentuh;
			el.onscroll = tandai;
			const pantau = new ResizeObserver(susun);
			pantau.observe(el);
			const jam = setInterval(() => {
				if(!tahan && Date.now() > jeda && !document.hidden && jumlah() > 1) ke(kini() + 1);
			}, 4000);
			el._bersih = () => { clearInterval(jam); pantau.disconnect(); nav.remove(); };
			susun();
		}

		function renderBerandaBerita(data) {
			const el = document.getElementById("beranda-berita");
			if(!el) return;
			if(!data.length) { el.innerHTML = '<p class="ab-rail-empty">Belum ada kabar terbaru.</p>'; geserKabar(el); return; }
			el.innerHTML = data.slice(0, 12).map((item, i) => {
				const foto = (item.url_gambar_cover)
					? `<img class="ab-rail-photo" src="${escAB(fixDriveUrl(item.url_gambar_cover))}" alt="" loading="lazy" onerror="this.style.display='none'">` : '';
				return `<button type="button" class="ab-rail-item" onclick="bukaKabarBeranda(${i})">${foto}
					<span class="ab-rail-date">${escAB(formatTanggal(item.tanggal_publikasi))}</span>
					<span class="ab-rail-title">${escAB(item.judul_berita)}</span></button>`;
			}).join('');
			geserKabar(el);
		}

		function bukaKabarBeranda(index) {
			navigasiPublic('page-berita', document.querySelector('[data-pages~="page-berita"]'));
			setTimeout(() => bukaDetail('berita', index), 100);
		}

		function renderBerandaPengumuman(data) {
			const el = document.getElementById("beranda-pengumuman");
			if(!el) return;
			const hariIni = new Date(); hariIni.setHours(0, 0, 0, 0);
			const aktif = data.filter(item => {
				const mulai = new Date(item.tanggal_mulai), akhir = new Date(item.tanggal_berakhir);
				mulai.setHours(0, 0, 0, 0); akhir.setHours(23, 59, 59, 999);
				return hariIni >= mulai && hariIni <= akhir;
			});
			if(!aktif.length) { el.innerHTML = '<p class="ab-rail-empty">Belum ada pengumuman aktif saat ini.</p>'; geserKabar(el); return; }
			el.innerHTML = aktif.slice(0, 12).map(item => `<button type="button" class="ab-rail-item" onclick="navigasiPublic('page-pengumuman', null)">
				<span class="ab-rail-date">${escAB(formatTanggal(item.tanggal_mulai))}</span>
				<span class="ab-rail-title">${escAB(item.judul_pengumuman)}</span></button>`).join('');
			geserKabar(el);
		}

		// Kartu aplikasi: dipakai bersama oleh Beranda dan halaman Portal
		function kartuAplikasi(item, i) {
			const nama = String(item.nama_layanan || ''), desk = String(item.deskripsi || '');
			const isTab = (item.mode_buka || 'iframe') === 'tab';
			const path = IKON_APP[nama.trim().toLowerCase()];
			// ikon dari database didahulukan; ikon bawaan hanya bila kosong atau gagal dimuat
			const cadangan = svgAB(path || IKON_UMUM);
			const ikon = item.url_ikon
				? `<img src="${escAB(fixDriveUrl(item.url_ikon))}" alt="" onerror="this.hidden=true; this.nextElementSibling.hidden=false"><span hidden>${cadangan}</span>`
				: cadangan;
			return `<button type="button" class="ab-tile ab-app" data-cari="${escAB((nama + ' ' + desk).toLowerCase())}" onclick="bukaPortalBeranda('${escAB(String(item.id_portal))}')">
				<span class="ab-app-top">
					<span class="ab-app-ico">${ikon}</span>
					<span class="ab-app-badge"><i class="ph-bold ${isTab ? 'ph-arrow-square-out' : 'ph-frame-corners'}" aria-hidden="true"></i>${isTab ? 'Tab baru' : 'Dalam aplikasi'}</span>
				</span>
				<span class="ab-app-name">${escAB(nama)}</span>
				<span class="ab-app-desc">${escAB(desk)}</span>
				<span class="ab-app-go">Buka aplikasi ${svgAB('M5 12h14 M13 6l6 6-6 6').replace('width="24" height="24"', 'width="18" height="18"')}</span></button>`;
		}

		function renderBerandaPortal(data) {
			window._berandaPortal = data;
			const q = document.getElementById('cari-beranda');
			if(q && q.value) terapkanCariBeranda(q.value);
			else isiBerandaPortal(false);
		}

		// Jumlah klik tiap aplikasi, disimpan di perangkat pengunjung
		function klikAplikasi() {
			try { return JSON.parse(localStorage.getItem('sobatbk_klik_app')) || {}; } catch(e) { return {}; }
		}

		function isiBerandaPortal(semua) {
			const el = document.getElementById("beranda-portal"), data = window._berandaPortal;
			if(!el || !data) return;
			const hitung = document.getElementById("beranda-portal-count");
			if(hitung) { hitung.textContent = 'Buka semua aplikasi'; hitung.parentElement.title = 'Buka halaman semua aplikasi'; }
			if(!data.length) { el.innerHTML = '<p class="ab-empty" style="grid-column:1/-1">Belum ada aplikasi yang aktif.</p>'; return; }
			const klik = klikAplikasi();
			const urut = [...data].sort((a, b) => (klik[b.id_portal] || 0) - (klik[a.id_portal] || 0));
			el.innerHTML = (semua ? urut : urut.slice(0, 4)).map(kartuAplikasi).join('');
		}

		function bukaPortalBeranda(id) {
			const it = (window._berandaPortal || []).find(a => String(a.id_portal) === id);
			if(!it) return;
			const klik = klikAplikasi();
			klik[id] = (klik[id] || 0) + 1;
			try { localStorage.setItem('sobatbk_klik_app', JSON.stringify(klik)); } catch(e) {}
			const q = document.getElementById('cari-beranda');
			if(!q || !q.value) isiBerandaPortal(false);
			konfirmasiBukaPortal(it.url_layanan, it.nama_layanan, it.deskripsi, it.mode_buka || 'iframe', fixDriveUrl(it.url_ikon));
		}

		// Pilih peran di Beranda: buka halaman masuk dengan peran yang sesuai (atau langsung dashboard bila sesi masih aktif)
		function masukSebagai(peran) {
			navigasiPublic('page-layanan', null);
			if(penggunaLogin) return;
			pilihPeranLogin(peran);
			navigasiLayanan('layanan-login');
		}

		function bukaLayananCepat(id) {
			navigasiPublic('page-layanan', null);
			if(penggunaLogin) return navigasiLayanan('layanan-' + id);
			navigasiLayanan('layanan-login');
			Swal.fire({ toast: true, position: 'top-end', icon: 'info', title: 'Masuk dulu untuk membuka layanan ini', showConfirmButton: false, timer: 2500, customClass: { popup: 'rounded-2xl' } });
		}

		// Pencarian layanan cepat + aplikasi
		function terapkanCariBeranda(teks) {
			const q = (teks || '').trim().toLowerCase();
			isiBerandaPortal(!!q); // saat mencari, semua aplikasi ikut dicari
			let cocok = 0;
			['blok-layanan-cepat', 'blok-aplikasi'].forEach(id => {
				const blok = document.getElementById(id);
				if(!blok) return;
				const tiles = blok.querySelectorAll('[data-cari]');
				let ada = 0;
				tiles.forEach(t => { const ok = !q || t.dataset.cari.includes(q); t.hidden = !ok; if(ok) ada++; });
				blok.hidden = !!q && tiles.length > 0 && ada === 0;
				cocok += ada;
			});
			const kosong = document.getElementById('cari-kosong');
			if(kosong) kosong.hidden = !q || cocok > 0;
		}
		function cariBeranda(teks) {
			if((teks || '').trim() && document.getElementById('page-beranda').classList.contains('hidden')) {
				navigasiPublic('page-beranda', document.querySelector('[data-pages~="page-beranda"]'));
			}
			terapkanCariBeranda(teks);
		}

		function renderBerandaTestimoni(data) {
			const el = document.getElementById("beranda-testimoni");
			if(!el) return;
			el.innerHTML = data.map(item => `
				<div class="shrink-0 w-72 md:w-80 bg-white rounded-[2rem] p-7 border border-slate-100 shadow-sm hover:shadow-md transition relative group">
					<i class="ph-fill ph-quotes text-slate-100 text-5xl absolute top-4 right-4 group-hover:scale-110 transition"></i>
					<p class="text-slate-600 text-sm leading-relaxed mb-6 font-medium italic relative z-10 line-clamp-4">"${item.isi_testimoni}"</p>
					<div class="flex items-center gap-3 pt-4 border-t border-slate-50 relative z-10">
						<div class="w-10 h-10 rounded-full bg-gradient-to-tr from-amber-500 to-orange-400 flex items-center justify-center text-white shrink-0">
							<i class="ph-fill ph-user text-base"></i>
						</div>
						<div>
							<h4 class="font-bold text-slate-900 text-sm">${item.nama_pengirim}</h4>
							<p class="text-[10px] text-amber-600 font-bold uppercase tracking-wider">${item.peran}</p>
						</div>
					</div>
				</div>`).join('');
			const rel = document.getElementById('beranda-testimoni');
			if(rel && data.length) {
				const jalur = document.createElement('div');
				jalur.append(...rel.children);
				rel.append(jalur);
				alirkan(jalur, jalur.children.length, 280);
			}
		}

		// ==========================================
		// KUTIPAN MOTIVASI BERGANTI OTOMATIS
		// ==========================================
		const kutipanList = [
			"Setiap langkah kecil menuju impianmu adalah kemenangan yang nyata.",
			"Bimbingan bukan tentang memberi arah, tapi menyalakan cahaya dari dalam dirimu.",
			"Masalah yang kamu hadapi hari ini adalah kekuatan yang kamu miliki esok hari.",
			"Berani berbicara adalah langkah pertama menuju perubahan yang lebih baik.",
			"Kamu tidak sendiri — selalu ada ruang untuk bercerita dan hati yang siap mendengar.",
			"Nilai bukan satu-satunya ukuran dirimu; usaha dan sikapmu juga sangat berarti.",
			"Tidak apa-apa meminta bantuan. Itu tanda bahwa kamu ingin bertumbuh.",
			"Teman yang baik mengajakmu maju, bukan menjatuhkan.",
			"Kesalahan hari ini bisa menjadi pelajaran terbaik untuk besok.",
			"Kamu tidak harus sempurna untuk mulai mencoba.",
			"Satu kata baik darimu bisa mengubah hari seseorang.",
			"Hormati gurumu, sayangi orang tuamu, dan hargai dirimu sendiri.",
			"Disiplin kecil yang dilakukan setiap hari akan membawa hasil besar.",
			"Berhenti sejenak untuk beristirahat bukan berarti menyerah.",
			"Jangan bandingkan prosesmu dengan orang lain; setiap orang punya waktunya.",
			"Berani berkata tidak pada hal buruk adalah bentuk kekuatan.",
			"Orang tua dan sekolah yang berjalan bersama membuat anak melangkah lebih percaya diri."
		];
		let kutipanIndex = 0;

		function tampilKutipan() {
			const el = document.getElementById("kutipan-teks");
			const dots = document.getElementById("kutipan-dots");
			if(!el || !dots) return;

			el.classList.remove("kutipan-anim");
			void el.offsetWidth;
			el.classList.add("kutipan-anim");
			el.innerText = `"${kutipanList[kutipanIndex]}"`;

			dots.innerHTML = kutipanList.map((_, i) => `
				<span onclick="kutipanIndex=${i}; tampilKutipan();" 
					class="w-2 h-2 rounded-full cursor-pointer transition-all ${i === kutipanIndex ? 'bg-blue-900 w-6' : 'bg-blue-900/30'}">
				</span>`).join('');

			kutipanIndex = (kutipanIndex + 1) % kutipanList.length;
		}

		setInterval(tampilKutipan, 5000);

		// ==========================================
		// FORM TAMBAH TESTIMONI PUBLIK
		// ==========================================
		async function formTambahTestimoni() {
			const { value: formValues } = await Swal.fire({
				title: '✍️ Tulis Testimonimu',
				html: `
					<div style="text-align:left;display:flex;flex-direction:column;gap:12px;">
						<div>
							<label style="font-size:0.7rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;display:block;margin-bottom:6px;">Nama Lengkap</label>
							<input id="tsm-nama" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-amber-400" placeholder="Contoh: Budi Santoso">
						</div>
						<div>
							<label style="font-size:0.7rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;display:block;margin-bottom:6px;">Peran / Identitas</label>
							<select id="tsm-peran" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-amber-400">
								<option value="">-- Pilih Peran --</option>
								<option value="Siswa">Siswa</option>
								<option value="Orang Tua">Orang Tua</option>
								<option value="Alumni">Alumni</option>
								<option value="Guru">Guru</option>
							</select>
						</div>
						<div>
							<label style="font-size:0.7rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;display:block;margin-bottom:6px;">Isi Testimoni</label>
							<textarea id="tsm-isi" rows="4" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-amber-400 resize-none" placeholder="Ceritakan pengalamanmu dengan layanan SOBAT BK..."></textarea>
						</div>
					</div>
				`,
				showCancelButton: true,
				confirmButtonText: 'Kirim Testimoni',
				cancelButtonText: 'Batal',
				confirmButtonColor: '#1e3a8a',
				cancelButtonColor: '#94a3b8',
				customClass: { popup: 'rounded-3xl' },
				focusConfirm: false,
				preConfirm: () => {
					const nama = document.getElementById('tsm-nama').value.trim();
					const peran = document.getElementById('tsm-peran').value;
					const isi = document.getElementById('tsm-isi').value.trim();
					if(!nama || !peran || !isi) {
						Swal.showValidationMessage('Semua kolom wajib diisi!');
						return false;
					}
					if(isi.length < 20) {
						Swal.showValidationMessage('Testimoni minimal 20 karakter ya!');
						return false;
					}
					return { nama, peran, isi };
				}
			});

			if(formValues) {
				alertLoading("Mengirim testimoni...");
				const now = new Date().toISOString().split('T')[0];
				const idBaru = "TST-" + Date.now();
				const payload = {
					action: "create",
					sheet: "Testimoni",
					data: {
						id_testimoni: idBaru,
						nama_pengirim: formValues.nama,
						peran: formValues.peran,
						isi_testimoni: formValues.isi,
						tanggal_kirim: now,
						status_tampil: "Pending"
					}
				};
				try {
					let res = await fetch(GAS_API_URL, { method: "POST", body: JSON.stringify(payload) });
					let result = await res.json();
					if(result.status === "success") {
						Swal.fire({
							icon: 'success',
							title: 'Terima Kasih! 🙏',
							html: `<p style="color:#64748b;font-size:0.9rem;">Testimonimu telah diterima dan sedang menunggu persetujuan dari tim BK kami.</p>`,
							confirmButtonColor: '#1e3a8a',
							confirmButtonText: 'Tutup',
							customClass: { popup: 'rounded-3xl' }
						});
					} else { alertError(result.message); }
				} catch(e) { alertError("Gagal mengirim testimoni. Periksa koneksi internet."); }
			}
		}

        // ==========================================
        // FUNGSI MEMBUKA HALAMAN DETAIL BERITA/KARYA
        // ==========================================
        function bukaDetail(tipe, index) {
            let data = publicDataDB[tipe][index];
            
            if(tipe === 'berita') {
				document.getElementById("detail-gambar").src = fixDriveUrl(data.url_gambar_cover);
                document.getElementById("detail-judul").innerText = data.judul_berita;
                document.getElementById("detail-meta").innerHTML = `<i class="ph-bold ph-calendar-blank text-blue-600"></i> ${formatTanggal(data.tanggal_publikasi)} <span class="mx-2 text-slate-300">|</span> <i class="ph-bold ph-user-circle text-amber-500"></i> Oleh: ${data.penulis}`;
                document.getElementById("detail-isi").innerHTML = data.isi_berita;
            } else {
				document.getElementById("detail-gambar").src = fixDriveUrl(data.url_gambar_karya);
                document.getElementById("detail-judul").innerText = data.judul_karya;
                document.getElementById("detail-meta").innerHTML = `<i class="ph-bold ph-calendar-blank text-blue-600"></i> ${formatTanggal(data.tanggal_upload)} <span class="mx-2 text-slate-300">|</span> <i class="ph-bold ph-user-circle text-amber-500"></i> Kreator: ${data.pembuat_karya}`;
                document.getElementById("detail-isi").innerHTML = data.isi_deskripsi_karya;
            }
            
            navigasiPublic('page-detail', null);
        }

        // ==========================================
        // LOGIN & SIDEBAR GURU BK
        // ==========================================
        async function showLoginModal() {
			const { value: formValues } = await Swal.fire({
				html: `
					<div style="background:linear-gradient(135deg,#0f172a,#1e3a8a,#1e40af);border-radius:1.25rem 1.25rem 0 0;margin:-1.25rem -1.25rem 1.5rem -1.25rem;padding:2.5rem 2rem 2rem;position:relative;overflow:hidden;">
						<div style="position:absolute;top:-40px;right:-40px;width:160px;height:160px;background:rgba(245,158,11,0.15);border-radius:50%;"></div>
						<div style="position:absolute;bottom:-30px;left:-30px;width:120px;height:120px;background:rgba(255,255,255,0.05);border-radius:50%;"></div>
						<div style="position:relative;z-index:1;text-align:center;">
							<div style="width:72px;height:72px;background:linear-gradient(135deg,#f59e0b,#d97706);border-radius:1.25rem;display:flex;align-items:center;justify-content:center;margin:0 auto 14px;box-shadow:0 8px 32px rgba(245,158,11,0.4);">
								<i class="ph-fill ph-shield-check" style="font-size:2rem;color:white;"></i>
							</div>
							<p style="font-size:0.65rem;font-weight:800;color:#f59e0b;text-transform:uppercase;letter-spacing:0.15em;margin-bottom:4px;">Ruang Guru BK</p>
							<h2 style="font-size:1.4rem;font-weight:800;color:white;margin:0 0 4px;letter-spacing:-0.02em;">SOBAT BK</h2>
							<p style="font-size:0.75rem;color:rgba(255,255,255,0.5);margin:0;">Masuk dengan akun anda</p>
						</div>
					</div>

					<div style="padding:0 0.5rem;">
						<div style="margin-bottom:14px;">
							<label style="display:block;font-size:0.65rem;font-weight:800;color:#94a3b8;text-transform:uppercase;letter-spacing:0.1em;margin-bottom:7px;">
								<i class="ph-bold ph-user" style="margin-right:4px;color:#f59e0b;"></i> Username
							</label>
							<div style="position:relative;">
								<input id="swal-usr"
									style="width:100%;background:#f8fafc;border:2px solid #e2e8f0;border-radius:0.875rem;padding:12px 16px 12px 44px;font-size:0.875rem;font-family:'Plus Jakarta Sans',sans-serif;outline:none;transition:all 0.2s;box-sizing:border-box;"
									placeholder="Masukkan username"
									onfocus="this.style.borderColor='#f59e0b';this.style.boxShadow='0 0 0 3px rgba(245,158,11,0.15)'"
									onblur="this.style.borderColor='#e2e8f0';this.style.boxShadow='none'">
								<i class="ph-fill ph-user-circle" style="position:absolute;left:14px;top:50%;transform:translateY(-50%);color:#cbd5e1;font-size:1.1rem;pointer-events:none;"></i>
							</div>
						</div>

						<div style="margin-bottom:8px;">
							<label style="display:block;font-size:0.65rem;font-weight:800;color:#94a3b8;text-transform:uppercase;letter-spacing:0.1em;margin-bottom:7px;">
								<i class="ph-bold ph-lock" style="margin-right:4px;color:#f59e0b;"></i> Password
							</label>
							<div style="position:relative;">
								<input id="swal-pass" type="password"
									style="width:100%;background:#f8fafc;border:2px solid #e2e8f0;border-radius:0.875rem;padding:12px 44px 12px 44px;font-size:0.875rem;font-family:'Plus Jakarta Sans',sans-serif;outline:none;transition:all 0.2s;box-sizing:border-box;"
									placeholder="Masukkan password"
									onfocus="this.style.borderColor='#f59e0b';this.style.boxShadow='0 0 0 3px rgba(245,158,11,0.15)'"
									onblur="this.style.borderColor='#e2e8f0';this.style.boxShadow='none'">
								<i class="ph-fill ph-lock-key" style="position:absolute;left:14px;top:50%;transform:translateY(-50%);color:#cbd5e1;font-size:1.1rem;pointer-events:none;"></i>
								<button type="button"
									onclick="const p=document.getElementById('swal-pass');const i=this.querySelector('i');if(p.type==='password'){p.type='text';i.className='ph-bold ph-eye-slash';}else{p.type='password';i.className='ph-bold ph-eye';}"
									style="position:absolute;right:12px;top:50%;transform:translateY(-50%);background:none;border:none;cursor:pointer;color:#94a3b8;font-size:1.1rem;padding:4px;line-height:1;">
									<i class="ph-bold ph-eye"></i>
								</button>
							</div>
						</div>

						<p style="font-size:0.7rem;color:#94a3b8;text-align:center;margin-top:16px;padding-top:16px;border-top:1px solid #f1f5f9;">
							<i class="ph-fill ph-lock" style="margin-right:4px;color:#cbd5e1;"></i>
							Akses terbatas untuk Guru BK terdaftar
						</p>
					</div>
				`,
				showCancelButton: true,
				confirmButtonText: '<i class="ph-bold ph-sign-in" style="margin-right:6px;"></i> Masuk Sekarang',
				cancelButtonText: 'Batal',
				confirmButtonColor: '#1e3a8a',
				cancelButtonColor: '#94a3b8',
				focusConfirm: false,
				customClass: { popup: 'rounded-3xl', confirmButton: 'rounded-xl', cancelButton: 'rounded-xl' },
				preConfirm: () => {
					const usr = document.getElementById('swal-usr').value.trim();
					const pass = document.getElementById('swal-pass').value;
					if(!usr || !pass) {
						Swal.showValidationMessage('<i class="ph-bold ph-warning" style="margin-right:6px;"></i> Username dan password wajib diisi!');
						return false;
					}
					return [usr, pass];
				}
			});

            if (formValues) {
                alertLoading("Memverifikasi...");
                try {
                    let res = await fetch(GAS_API_URL, { method: "POST", body: JSON.stringify({ action: "login_guru", username: formValues[0], password: formValues[1] }) });
                    let result = await res.json();
                    if(result.status === "success" && result.user) {
                        loggedInUser = result.user;
                        Swal.close();
                        initDashboard(result.user);
                    } else { alertError(result.message || "Kredensial salah atau akun dinonaktifkan."); }
                } catch(e) { alertError("Kesalahan jaringan."); }
            }
        }

        function initDashboard(user) {
			document.getElementById("public-view").classList.add("hidden");
			document.getElementById("dashboard-view").classList.remove("hidden");
			document.getElementById("dashboard-view").classList.add("flex");
			document.getElementById("user-display").innerText = user.nama_lengkap;
			document.getElementById("header-avatar").src = fixDriveUrl(user.url_foto_profil);
			
			// Sembunyikan sidebar bawaan agar menjadi full-screen hub 1 halaman yang luas
			if(document.getElementById("sidebar")) document.getElementById("sidebar").classList.add("hidden");
			if(document.getElementById("mobile-sidebar-overlay")) document.getElementById("mobile-sidebar-overlay").classList.add("hidden");
			
			// Tampilkan Launchpad Hub Utama
			renderDashboardHub();
		}

		function renderDashboardHub() {
			isAtDashboardHub = true;
			currentEditId = null;
			
			// Atur Judul Header Utama
			document.getElementById("dashboard-title").innerHTML = `<span class="tracking-tight">SOBAT BK | PRO</span>`;
			document.getElementById("sheet-subtitle").innerText = "Sistem Online Layanan BK & Administrasi Terpadu";

			const wrapper = document.getElementById("dynamic-content-wrapper");
			
			// Sembunyikan bar tombol "Tambah Data Baru" bawaan tabel saat berada di Hub Utama
			const actionHeader = wrapper.previousElementSibling;
			if(actionHeader) actionHeader.classList.add("hidden");

			// Desain Layout Grid Kartu Hub Mewah
			wrapper.innerHTML = `
			<div class="w-full space-y-10 p-2 md:p-4 bg-slate-50/50 rounded-2xl">
				
				<div class="space-y-4">
					<div class="flex items-center gap-2.5 pb-2 border-b border-slate-200">
						<div class="w-1.5 h-5 rounded-full bg-gradient-to-b from-blue-600 to-indigo-600"></div>
						<h4 class="font-extrabold text-slate-800 text-xs tracking-wider uppercase">Blok Layanan BK</h4>
					</div>
					<div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
						
						<div onclick="loadTableData('Konsultasi')" class="bg-white border border-slate-100 rounded-2xl p-4 flex items-center gap-4 hover:border-blue-300 hover:-translate-y-1 hover:shadow-lg transition-all duration-300 cursor-pointer group shadow-sm">
							<div class="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-500 to-cyan-500 flex items-center justify-center text-white shadow-md shadow-blue-500/10 group-hover:scale-105 transition"><i class="ph-fill ph-chats text-2xl"></i></div>
							<div class="min-w-0 flex-1"><h5 class="font-extrabold text-slate-800 text-sm group-hover:text-blue-600 transition truncate">Konsultasi</h5><p class="text-slate-400 text-[10px] font-semibold truncate">Chat komunikasi bimbingan</p></div>
						</div>

						<div onclick="loadTableData('Laporan')" class="bg-white border border-slate-100 rounded-2xl p-4 flex items-center gap-4 hover:border-red-300 hover:-translate-y-1 hover:shadow-lg transition-all duration-300 cursor-pointer group shadow-sm">
							<div class="w-12 h-12 rounded-xl bg-gradient-to-br from-red-500 to-rose-600 flex items-center justify-center text-white shadow-md shadow-red-500/10 group-hover:scale-105 transition"><i class="ph-fill ph-flag text-2xl"></i></div>
							<div class="min-w-0 flex-1"><h5 class="font-extrabold text-slate-800 text-sm group-hover:text-red-600 transition truncate">Laporan</h5><p class="text-slate-400 text-[10px] font-semibold truncate">Kelola aduan perundungan</p></div>
						</div>

						<div onclick="loadTableData('Saran')" class="bg-white border border-slate-100 rounded-2xl p-4 flex items-center gap-4 hover:border-amber-300 hover:-translate-y-1 hover:shadow-lg transition-all duration-300 cursor-pointer group shadow-sm">
							<div class="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 flex items-center justify-center text-white shadow-md shadow-amber-500/10 group-hover:scale-105 transition"><i class="ph-fill ph-lightbulb text-2xl"></i></div>
							<div class="min-w-0 flex-1"><h5 class="font-extrabold text-slate-800 text-sm group-hover:text-amber-600 transition truncate">Kotak Saran</h5><p class="text-slate-400 text-[10px] font-semibold truncate">Tampungan aspirasi warga</p></div>
						</div>

						<div onclick="loadTableData('Booking')" class="bg-white border border-slate-100 rounded-2xl p-4 flex items-center gap-4 hover:border-emerald-300 hover:-translate-y-1 hover:shadow-lg transition-all duration-300 cursor-pointer group shadow-sm">
							<div class="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-md shadow-emerald-500/10 group-hover:scale-105 transition"><i class="ph-fill ph-calendar-check text-2xl"></i></div>
							<div class="min-w-0 flex-1"><h5 class="font-extrabold text-slate-800 text-sm group-hover:text-emerald-600 transition truncate">Booking Jadwal</h5><p class="text-slate-400 text-[10px] font-semibold truncate">Konseling tatap muka</p></div>
						</div>

						<div onclick="loadTableData('Izin')" class="bg-white border border-slate-100 rounded-2xl p-4 flex items-center gap-4 hover:border-violet-300 hover:-translate-y-1 hover:shadow-lg transition-all duration-300 cursor-pointer group shadow-sm">
							<div class="w-12 h-12 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-white shadow-md shadow-purple-500/10 group-hover:scale-105 transition"><i class="ph-fill ph-door-open text-2xl"></i></div>
							<div class="min-w-0 flex-1"><h5 class="font-extrabold text-slate-800 text-sm group-hover:text-violet-600 transition truncate">Izin Siswa</h5><p class="text-slate-400 text-[10px] font-semibold truncate">Persetujuan tidak hadir</p></div>
						</div>

						<div onclick="loadTableData('Portal')" class="bg-white border border-slate-100 rounded-2xl p-4 flex items-center gap-4 hover:border-sky-300 hover:-translate-y-1 hover:shadow-lg transition-all duration-300 cursor-pointer group shadow-sm">
							<div class="w-12 h-12 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 flex items-center justify-center text-white shadow-md shadow-sky-500/10 group-hover:scale-105 transition"><i class="ph-fill ph-globe-hemisphere-west text-2xl"></i></div>
							<div class="min-w-0 flex-1"><h5 class="font-extrabold text-slate-800 text-sm group-hover:text-sky-600 transition truncate">Portal</h5><p class="text-slate-400 text-[10px] font-semibold truncate">Pintasan tautan eksternal</p></div>
						</div>

					</div>
				</div>

				<div class="space-y-4">
					<div class="flex items-center gap-2.5 pb-2 border-b border-slate-200">
						<div class="w-1.5 h-5 rounded-full bg-gradient-to-b from-purple-600 to-pink-600"></div>
						<h4 class="font-extrabold text-slate-800 text-xs tracking-wider uppercase">Blok Media & Informasi</h4>
					</div>
					<div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
						
						<div onclick="loadTableData('Berita')" class="bg-white border border-slate-100 rounded-2xl p-4 flex items-center gap-4 hover:border-blue-300 hover:-translate-y-1 hover:shadow-lg transition-all duration-300 cursor-pointer group shadow-sm">
							<div class="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-600 to-cyan-600 flex items-center justify-center text-white shadow-md group-hover:scale-105 transition"><i class="ph-fill ph-newspaper text-2xl"></i></div>
							<div class="min-w-0 flex-1"><h5 class="font-extrabold text-slate-800 text-sm group-hover:text-blue-600 transition truncate">Berita & Artikel</h5><p class="text-slate-400 text-[10px] font-semibold truncate">Publikasi kabar sekolah</p></div>
						</div>

						<div onclick="loadTableData('Pengumuman')" class="bg-white border border-slate-100 rounded-2xl p-4 flex items-center gap-4 hover:border-amber-300 hover:-translate-y-1 hover:shadow-lg transition-all duration-300 cursor-pointer group shadow-sm">
							<div class="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-500 to-rose-500 flex items-center justify-center text-white shadow-md group-hover:scale-105 transition"><i class="ph-fill ph-megaphone text-2xl"></i></div>
							<div class="min-w-0 flex-1"><h5 class="font-extrabold text-slate-800 text-sm group-hover:text-amber-600 transition truncate">Pengumuman</h5><p class="text-slate-400 text-[10px] font-semibold truncate">Kelola papan pengumuman</p></div>
						</div>

						<div onclick="loadTableData('Video')" class="bg-white border border-slate-100 rounded-2xl p-4 flex items-center gap-4 hover:border-red-300 hover:-translate-y-1 hover:shadow-lg transition-all duration-300 cursor-pointer group shadow-sm">
							<div class="w-12 h-12 rounded-xl bg-gradient-to-br from-red-600 to-orange-600 flex items-center justify-center text-white shadow-md group-hover:scale-105 transition"><i class="ph-fill ph-youtube-logo text-2xl"></i></div>
							<div class="min-w-0 flex-1"><h5 class="font-extrabold text-slate-800 text-sm group-hover:text-red-600 transition truncate">Galeri Video</h5><p class="text-slate-400 text-[10px] font-semibold truncate">Media edukasi visual</p></div>
						</div>

						<div onclick="loadTableData('Media Ajar')" class="bg-white border border-slate-100 rounded-2xl p-4 flex items-center gap-4 hover:border-emerald-300 hover:-translate-y-1 hover:shadow-lg transition-all duration-300 cursor-pointer group shadow-sm">
							<div class="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-600 flex items-center justify-center text-white shadow-md group-hover:scale-105 transition"><i class="ph-fill ph-books text-2xl"></i></div>
							<div class="min-w-0 flex-1"><h5 class="font-extrabold text-slate-800 text-sm group-hover:text-emerald-600 transition truncate">Media Ajar</h5><p class="text-slate-400 text-[10px] font-semibold truncate">Upload materi RPL BK</p></div>
						</div>

						<div onclick="loadTableData('Karya')" class="bg-white border border-slate-100 rounded-2xl p-4 flex items-center gap-4 hover:border-purple-300 hover:-translate-y-1 hover:shadow-lg transition-all duration-300 cursor-pointer group shadow-sm">
							<div class="w-12 h-12 rounded-xl bg-gradient-to-br from-purple-600 to-pink-600 flex items-center justify-center text-white shadow-md group-hover:scale-105 transition"><i class="ph-fill ph-palette text-2xl"></i></div>
							<div class="min-w-0 flex-1"><h5 class="font-extrabold text-slate-800 text-sm group-hover:text-purple-600 transition truncate">Karya Siswa</h5><p class="text-slate-400 text-[10px] font-semibold truncate">Apresiasi bakat kreativitas</p></div>
						</div>

						<div onclick="loadTableData('Foto Galeri')" class="bg-white border border-slate-100 rounded-2xl p-4 flex items-center gap-4 hover:border-fuchsia-300 hover:-translate-y-1 hover:shadow-lg transition-all duration-300 cursor-pointer group shadow-sm">
							<div class="w-12 h-12 rounded-xl bg-gradient-to-br from-fuchsia-500 to-pink-500 flex items-center justify-center text-white shadow-md group-hover:scale-105 transition"><i class="ph-fill ph-image text-2xl"></i></div>
							<div class="min-w-0 flex-1"><h5 class="font-extrabold text-slate-800 text-sm group-hover:text-fuchsia-600 transition truncate">Foto Kegiatan</h5><p class="text-slate-400 text-[10px] font-semibold truncate">Jejak dokumentasi visual</p></div>
						</div>

					</div>
				</div>

				<div class="space-y-4">
					<div class="flex items-center gap-2.5 pb-2 border-b border-slate-200">
						<div class="w-1.5 h-5 rounded-full bg-gradient-to-b from-slate-600 to-slate-800"></div>
						<h4 class="font-extrabold text-slate-800 text-xs tracking-wider uppercase">Blok Administrasi & Moderasi</h4>
					</div>
					<div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
						
						<div onclick="loadTableData('Pengguna')" class="bg-white border border-slate-100 rounded-2xl p-4 flex items-center gap-4 hover:border-slate-400 hover:-translate-y-1 hover:shadow-lg transition-all duration-300 cursor-pointer group shadow-sm">
							<div class="w-12 h-12 rounded-xl bg-gradient-to-br from-slate-600 to-slate-700 flex items-center justify-center text-white shadow-md group-hover:scale-105 transition"><i class="ph-fill ph-users text-2xl"></i></div>
							<div class="min-w-0 flex-1"><h5 class="font-extrabold text-slate-800 text-sm group-hover:text-slate-700 transition truncate">Data Pengguna</h5><p class="text-slate-400 text-[10px] font-semibold truncate">Database Akun Siswa/Ortu</p></div>
						</div>

						<div onclick="loadTableData('Guru')" class="bg-white border border-slate-100 rounded-2xl p-4 flex items-center gap-4 hover:border-blue-900 hover:-translate-y-1 hover:shadow-lg transition-all duration-300 cursor-pointer group shadow-sm">
							<div class="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-950 to-blue-800 flex items-center justify-center text-white shadow-md group-hover:scale-105 transition"><i class="ph-fill ph-chalkboard-teacher text-2xl"></i></div>
							<div class="min-w-0 flex-1"><h5 class="font-extrabold text-slate-800 text-sm group-hover:text-blue-900 transition truncate">Profil Privat</h5><p class="text-slate-400 text-[10px] font-semibold truncate">Kelola data profil Anda</p></div>
						</div>

						<div onclick="loadTableData('QnA')" class="bg-white border border-slate-100 rounded-2xl p-4 flex items-center gap-4 hover:border-teal-300 hover:-translate-y-1 hover:shadow-lg transition-all duration-300 cursor-pointer group shadow-sm">
							<div class="w-12 h-12 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center text-white shadow-md group-hover:scale-105 transition"><i class="ph-fill ph-question text-2xl"></i></div>
							<div class="min-w-0 flex-1"><h5 class="font-extrabold text-slate-800 text-sm group-hover:text-teal-600 transition truncate">Tanya Jawab</h5><p class="text-slate-400 text-[10px] font-semibold truncate">Moderasi & jawab QnA</p></div>
						</div>

						<div onclick="loadTableData('Testimoni')" class="bg-white border border-slate-100 rounded-2xl p-4 flex items-center gap-4 hover:border-orange-300 hover:-translate-y-1 hover:shadow-lg transition-all duration-300 cursor-pointer group shadow-sm">
							<div class="w-12 h-12 rounded-xl bg-gradient-to-br from-orange-500 to-amber-600 flex items-center justify-center text-white shadow-md group-hover:scale-105 transition"><i class="ph-fill ph-chat-circle-text text-2xl"></i></div>
							<div class="min-w-0 flex-1"><h5 class="font-extrabold text-slate-800 text-sm group-hover:text-orange-600 transition truncate">Testimoni</h5><p class="text-slate-400 text-[10px] font-semibold truncate">Saring ulasan beranda</p></div>
						</div>

						<div onclick="loadTableData('Pengaturan')" class="bg-white border border-slate-100 rounded-2xl p-4 flex items-center gap-4 hover:border-zinc-400 hover:-translate-y-1 hover:shadow-lg transition-all duration-300 cursor-pointer group shadow-sm">
							<div class="w-12 h-12 rounded-xl bg-gradient-to-br from-slate-500 to-zinc-600 flex items-center justify-center text-white shadow-md group-hover:scale-105 transition"><i class="ph-fill ph-gear text-2xl"></i></div>
							<div class="min-w-0 flex-1"><h5 class="font-extrabold text-slate-800 text-sm group-hover:text-zinc-600 transition truncate">Pengaturan</h5><p class="text-slate-400 text-[10px] font-semibold truncate">Konfigurasi kunci sistem</p></div>
						</div>

					</div>
				</div>

			</div>`;
		}

        function logout() {
			Swal.fire({
				title: 'Akhiri Sesi?',
				html: `<p style="color:#64748b;font-size:0.9rem;">Semua pekerjaan yang belum tersimpan akan hilang.</p>`,
				icon: 'question',
				showCancelButton: true,
				confirmButtonText: 'Ya, Keluar',
				cancelButtonText: 'Batal',
				confirmButtonColor: '#ef4444',
				cancelButtonColor: '#94a3b8',
				customClass: { popup: 'rounded-3xl' }
			}).then((result) => {
				if (result.isConfirmed) {
					const nama = loggedInUser?.nama_lengkap || 'Guru BK';
					loggedInUser = null;
					sessionStorage.removeItem('sesi_sobat-bk-api');
					try { const ss = JSON.parse(sessionStorage.getItem('superapp_session') || localStorage.getItem('superapp_session') || 'null'); if (ss && ss.token) sessionStorage.setItem('sobatbk_sso_manual', ss.token); } catch(e) {}
					document.getElementById("dashboard-view").classList.add("hidden");
					document.getElementById("dashboard-view").classList.remove("flex");
					document.getElementById("public-view").classList.remove("hidden");
					Swal.fire({
						title: 'Sampai Jumpa! 👋',
						html: `<p style="color:#64748b;font-size:0.95rem;">Terima kasih telah bertugas, <strong style="color:#1e3a8a;">${nama}</strong>.<br>Semangat terus melayani siswa!</p>`,
						icon: 'success',
						confirmButtonText: 'Tutup',
						confirmButtonColor: '#1e3a8a',
						timer: 3000,
						timerProgressBar: true,
						customClass: { popup: 'rounded-3xl' }
					});
				}
			});
		}

        function toggleSidebar() {
            const sb = document.getElementById('sidebar');
            const ov = document.getElementById('mobile-sidebar-overlay');
            if (sb.classList.contains('-translate-x-full')) {
                sb.classList.remove('-translate-x-full'); ov.classList.remove('hidden');
            } else {
                sb.classList.add('-translate-x-full'); ov.classList.add('hidden');
            }
        }

        // ==========================================
        // CRUD DINAMIS & TABEL DASHBOARD
        // ==========================================
        async function loadTableData(sheetName) {
			currentSheet = sheetName;
			isAtDashboardHub = false;
			
			// MODIFIKASI: Mengubah judul header menjadi tombol kembali ke Hub Utama
			document.getElementById("dashboard-title").innerHTML = `
				<div class="flex items-center gap-3">
					<button onclick="renderDashboardHub()" class="flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-600 w-8 h-8 rounded-xl text-sm transition shadow-sm border border-slate-200" title="Kembali ke Menu Utama">
						<i class="ph-bold ph-arrow-left"></i>
					</button>
					<span class="font-extrabold text-slate-900">${sheetName}</span>
				</div>
			`;
			document.getElementById("table-name-display").innerText = sheetName;
			document.getElementById("sheet-subtitle").innerText = "Manajemen Data / " + sheetName;

			const wrapper = document.getElementById("dynamic-content-wrapper");
			
			// MODIFIKASI: Munculkan kembali bar tombol "Tambah Data Baru" bawaan tabel saat masuk menu kerja
			const menuTanpaTambah = [
				"Guru", "Pengguna", 
				"Laporan", "Konsultasi", "Booking", "Saran", "Izin",
				"Testimoni", "Pengaturan"
			];

			const actionHeader = wrapper.previousElementSibling;
			if(actionHeader) {
				if(menuTanpaTambah.includes(sheetName)) {
					actionHeader.classList.add("hidden");
				} else {
					actionHeader.classList.remove("hidden");
				}
			}

			wrapper.innerHTML = `<div class="p-8 text-center text-slate-400 font-medium w-full flex flex-col items-center justify-center h-full"><div class="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-2"></div>Memuat data...</div>`;
			
			try {
				let res = await fetch(GAS_API_URL, { method: "POST", body: JSON.stringify({ action: "read", sheet: sheetName }) });
				let result = await res.json();
				
				if(result.status === "success") {
					tableData = result.data;
					if (sheetName === 'Portal') tableData.sort((a, b) => String(a.nama_layanan || '').localeCompare(String(b.nama_layanan || ''), 'id', { sensitivity: 'base' }));
					tableHeaders = tableData.length > 0 ? Object.keys(tableData[0]) : [];
					
					stateGuruUniversal.data = tableData;
					stateGuruUniversal.filtered = tableData;
					stateGuruUniversal.halaman = 1;
					
					renderDynamicTable();
				} else { alertError(result.message); }
			} catch(e) { alertError(e.message); }
		}

        function renderDynamicTable() {
            const wrapper = document.getElementById("dynamic-content-wrapper");
            wrapper.innerHTML = "";

            if(tableData.length === 0) {
                wrapper.innerHTML = `<div class="p-8 text-center text-slate-400 italic text-sm w-full h-full flex items-center justify-center">Data masih kosong. Silakan tambah data baru.</div>`;
                return;
            }
			
			// KONDISI VIDEO -> Tampil Berupa Kartu Grid YouTube (Sudah Paginasi)
			if(currentSheet === "Video") {
				const start = (stateGuruUniversal.halaman - 1) * stateGuruUniversal.perHalaman;
				const sliceData = stateGuruUniversal.filtered.slice(start, start + stateGuruUniversal.perHalaman);

				let html = `<div class="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6 w-full">`;
				sliceData.forEach((row) => {
					let vidId = '';
					if(row.url_youtube && row.url_youtube.includes('v=')) {
						vidId = row.url_youtube.split('v=')[1].split('&')[0];
					} else if(row.url_youtube && row.url_youtube.includes('youtu.be/')) {
						vidId = row.url_youtube.split('youtu.be/')[1].split('?')[0];
					}
					const rowId = row[tableHeaders[0]];
					html += `
					<div class="glass-card bg-white rounded-[2rem] overflow-hidden shadow-sm hover:shadow-xl transition border border-slate-100 group flex flex-col">
						<div class="relative w-full overflow-hidden rounded-t-[2rem]" style="padding-top:56.25%;">
							<iframe
								src="https://www.youtube.com/embed/${vidId}?rel=0&modestbranding=1"
								class="absolute top-0 left-0 w-full h-full border-none"
								allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
								allowfullscreen
								loading="lazy">
							</iframe>
							<span class="absolute top-2 left-2 bg-red-500 text-white text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full flex items-center gap-1 z-10 pointer-events-none">
								<i class="ph-fill ph-youtube-logo"></i> YouTube
							</span>
						</div>
						<div class="p-4 flex flex-col flex-1">
							<h4 class="font-bold text-slate-800 text-xs line-clamp-2 leading-snug mb-1 group-hover:text-blue-600 transition">${row.judul_video}</h4>
							<p class="text-slate-400 text-[10px] mb-3 line-clamp-1">${row.ditambahkan_oleh || ''}</p>
							<div class="mt-auto flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
								<a href="${row.url_youtube}" target="_blank"
									class="bg-red-100 text-red-500 p-2 rounded-lg hover:bg-red-500 hover:text-white transition" title="Tonton di YouTube">
									<i class="ph-bold ph-youtube-logo text-sm"></i>
								</a>
								<button onclick="showFormModal('view', '${rowId}')"
									class="bg-slate-100 text-slate-600 p-2 rounded-lg hover:bg-slate-300 transition" title="Lihat Detail">
									<i class="ph-bold ph-eye text-sm"></i>
								</button>
								<button onclick="showFormModal('edit', '${rowId}')"
									class="bg-amber-100 text-amber-600 p-2 rounded-lg hover:bg-amber-500 hover:text-white transition" title="Edit">
									<i class="ph-bold ph-pencil-simple text-sm"></i>
								</button>
								<button onclick="hapusData('${rowId}')"
									class="bg-red-100 text-red-600 p-2 rounded-lg hover:bg-red-500 hover:text-white transition" title="Hapus">
									<i class="ph-bold ph-trash text-sm"></i>
								</button>
							</div>
						</div>
					</div>`;
				});
				html += `</div>`;
				html += buatTombolPaginasiDashboardUniversal();
				wrapper.innerHTML = html;
				return;
			}
			
			// KONDISI MEDIA AJAR -> Kartu Media Ajar RPL (Sudah Paginasi)
			if(currentSheet === "Media Ajar") {
				const start = (stateGuruUniversal.halaman - 1) * stateGuruUniversal.perHalaman;
				const sliceData = stateGuruUniversal.filtered.slice(start, start + stateGuruUniversal.perHalaman);

				let html = `<div class="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6 w-full">`;
				sliceData.forEach((row) => {
					const rowId = row[tableHeaders[0]];
					html += `
					<div class="glass-card bg-white rounded-[2rem] overflow-hidden shadow-sm hover:shadow-xl transition border border-slate-100 group flex flex-col">
						<div class="relative h-36 overflow-hidden rounded-t-[2rem] bg-gradient-to-br from-blue-950 to-blue-700">
							<img src="${fixDriveUrl(row.url_cover)}"
								onerror="this.style.display='none'"
								class="absolute inset-0 w-full h-full object-cover opacity-80 group-hover:scale-105 transition duration-300">
							<div class="absolute inset-0 bg-gradient-to-t from-blue-900/80 to-transparent"></div>
							<div class="absolute bottom-3 left-3 right-3">
								<span class="bg-white/20 backdrop-blur text-white text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full flex items-center gap-1 w-fit">
									<i class="ph-fill ph-books"></i> Media Ajar
								</span>
							</div>
						</div>
						<div class="p-4 flex flex-col flex-1">
							<h4 class="font-bold text-slate-800 text-xs line-clamp-2 leading-snug mb-1 group-hover:text-blue-600 transition">${row.nama_rplbk}</h4>
							<p class="text-slate-400 text-[10px] mb-1 line-clamp-1 flex items-center gap-1">
								<i class="ph-bold ph-user text-amber-400"></i> ${row.diupload_oleh || '-'}
							</p>
							<p class="text-slate-300 text-[10px] mb-3 flex items-center gap-1">
								<i class="ph-bold ph-calendar-blank text-blue-300"></i> ${formatTanggal(row.tanggal_upload)}
							</p>
							<div class="mt-auto flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
								<a href="${row.url_media}" target="_blank"
									class="bg-blue-100 text-blue-600 p-2 rounded-lg hover:bg-blue-600 hover:text-white transition" title="Buka Media">
									<i class="ph-bold ph-arrow-square-out text-sm"></i>
								</a>
								<button onclick="openIframe('${row.url_media}', '${row.nama_rplbk}')"
									class="bg-emerald-100 text-emerald-600 p-2 rounded-lg hover:bg-emerald-500 hover:text-white transition" title="Buka dalam Aplikasi">
									<i class="ph-bold ph-play text-sm"></i>
								</button>
								<button onclick="showFormModal('view', '${rowId}')"
									class="bg-slate-100 text-slate-600 p-2 rounded-lg hover:bg-slate-300 transition" title="Lihat Detail">
									<i class="ph-bold ph-eye text-sm"></i>
								</button>
								<button onclick="showFormModal('edit', '${rowId}')"
									class="bg-amber-100 text-amber-600 p-2 rounded-lg hover:bg-amber-500 hover:text-white transition" title="Edit">
									<i class="ph-bold ph-pencil-simple text-sm"></i>
								</button>
								<button onclick="hapusData('${rowId}')"
									class="bg-red-100 text-red-600 p-2 rounded-lg hover:bg-red-500 hover:text-white transition" title="Hapus">
									<i class="ph-bold ph-trash text-sm"></i>
								</button>
							</div>
						</div>
					</div>`;
				});
				html += `</div>`;
				html += buatTombolPaginasiDashboardUniversal();
				wrapper.innerHTML = html;
				return;
			}

            // KONDISI APLIKASI -> Kartu Aplikasi Premium (Sudah Paginasi)
			if(currentSheet === "Aplikasi") {
				const start = (stateGuruUniversal.halaman - 1) * stateGuruUniversal.perHalaman;
				const sliceData = stateGuruUniversal.filtered.slice(start, start + stateGuruUniversal.perHalaman);

				const accentColors = [
					{ dot: '#6366f1', light: '#eef2ff' },
					{ dot: '#f59e0b', light: '#fffbeb' },
					{ dot: '#8b5cf6', light: '#f5f3ff' },
					{ dot: '#10b981', light: '#ecfdf5' },
					{ dot: '#ef4444', light: '#fef2f2' },
					{ dot: '#ec4899', light: '#fdf2f8' },
					{ dot: '#0ea5e9', light: '#f0f9ff' },
					{ dot: '#f97316', light: '#fff7ed' },
				];

				let html = `
				<div style="background: linear-gradient(135deg, #eef2ff 0%, #f0f4ff 40%, #faf5ff 70%, #eff6ff 100%); border-radius: 1.5rem; padding: 1.5rem;">
					<div class="grid grid-cols-2 md:grid-cols-4 gap-4 w-full">`;

				sliceData.forEach((row, idx) => {
					const rowId = row[tableHeaders[0]];
					const ac = accentColors[idx % accentColors.length];
					const isTab = (row.mode_buka || 'iframe') === 'tab';
					html += `
					<div onclick="konfirmasiBukaAplikasi('${row.url_aplikasi}', '${row.nama_aplikasi}', '${row.deskripsi}', '${row.mode_buka || 'iframe'}', '${fixDriveUrl(row.url_ikon)}')"
						class="kartu-portal-cerah cursor-pointer flex flex-col items-center text-center p-5 group">

						<div class="absolute top-3 left-3 w-1.5 h-1.5 rounded-full opacity-60 group-hover:scale-150 group-hover:opacity-100 transition-all duration-300"
							style="background:${ac.dot};"></div>
						<div class="absolute top-3 right-3 text-[9px] font-black text-slate-200 group-hover:text-amber-400 transition tracking-widest">
							${String(idx + 1).padStart(2, '0')}
						</div>

						<div class="ikon-portal-cerah w-14 h-14 rounded-2xl flex items-center justify-center mb-3 overflow-hidden shrink-0 relative z-10">
							<img src="${fixDriveUrl(row.url_ikon)}"
								onerror="this.parentElement.innerHTML='<i class=\\'ph-fill ph-app-window text-indigo-400 text-xl\\'></i>'"
								class="w-9 h-9 object-contain">
						</div>

						<h4 class="font-extrabold text-slate-800 text-xs group-hover:text-indigo-700 transition line-clamp-2 leading-snug mb-1 relative z-10">${row.nama_aplikasi}</h4>
						<p class="text-slate-400 text-[9px] line-clamp-2 leading-relaxed mb-3 flex-1 relative z-10">${row.deskripsi}</p>

						<span class="badge-portal-cerah relative z-10 inline-flex items-center gap-1 font-bold px-3 py-1 rounded-full text-[8px] uppercase tracking-wider">
							<i class="ph-bold ${isTab ? 'ph-arrow-square-out' : 'ph-frame-corners'}"></i>
							${isTab ? 'Buka' : 'Buka'}
						</span>

						<div class="absolute bottom-0 left-0 h-[3px] w-0 group-hover:w-full transition-all duration-500 rounded-b-[1.75rem]"
							style="background: linear-gradient(90deg, ${ac.dot}, #f59e0b, ${ac.dot});"></div>
					</div>`;
				});

				html += `</div></div>`;
				html += buatTombolPaginasiDashboardUniversal();
				wrapper.innerHTML = html;
				return;
			}

            // KONDISI 2: MENU GURU -> Tampil Berupa Profil Privat Saja (TANPA PAGINASI)
			if(currentSheet === "Guru") {
				// Proteksi jika data belum selesai dimuat dari server
				if(!tableData || tableData.length === 0) {
					wrapper.innerHTML = `<div class="p-8 text-center text-slate-400 font-medium w-full flex flex-col items-center justify-center h-full"><div class="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-2"></div>Memuat data profil...</div>`;
					return;
				}

				let myData = tableData.find(r => r.username === loggedInUser.username);
				if(!myData) {
					wrapper.innerHTML = `<div class="p-8 text-center text-red-500 font-bold">Data Anda tidak ditemukan di dalam sistem.</div>`;
					return;
				}

				// Pastikan susunan header aman
				if(tableHeaders.length === 0) tableHeaders = Object.keys(tableData[0]);
				const rowId = myData[tableHeaders[0]] || ''; 
				
				// Langsung cetak profil tunggal tanpa looping sliceData
				wrapper.innerHTML = `
				<div class="max-w-3xl mx-auto w-full mt-6">
					<div class="relative rounded-[2.5rem] overflow-hidden shadow-xl mb-6">
						<div class="h-44 bg-gradient-to-br from-blue-950 via-blue-800 to-amber-500 relative">
							<div class="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/stardust.png')] opacity-20"></div>
							<div class="absolute bottom-0 left-0 right-0 h-20 bg-gradient-to-t from-white/10 to-transparent"></div>
						</div>
						<div class="bg-white px-6 md:px-10 pb-8 pt-0">
							<div class="flex flex-col md:flex-row gap-6 items-center md:items-end -mt-16 mb-6">
								<div class="relative shrink-0">
									<img src="${fixDriveUrl(myData.url_foto_profil)}" 
										onerror="this.src='https://ui-avatars.com/api/?name=${encodeURIComponent(myData.nama_lengkap)}&background=1e3a8a&color=fff&size=128'"
										class="w-32 h-32 rounded-[1.5rem] object-cover border-4 border-white shadow-2xl bg-slate-100">
									<span class="absolute -bottom-2 -right-2 w-8 h-8 bg-green-400 border-4 border-white rounded-full shadow-md"></span>
								</div>
								<div class="text-center md:text-left flex-1 pt-2 md:pt-16">
									<p class="text-[10px] font-bold text-amber-500 uppercase tracking-widest mb-1">Guru Bimbingan & Konseling</p>
									<h3 class="text-2xl md:text-3xl font-extrabold text-slate-900 leading-tight">${myData.nama_lengkap}</h3>
									<p class="text-blue-600 font-bold text-sm mt-1">${myData.pendidikan_terakhir}</p>
								</div>
								<p class="shrink-0 text-xs font-bold text-slate-500">Ubah data di Ruang Data Sekolah</p>
							</div>

							<div class="grid grid-cols-3 gap-4 p-5 bg-gradient-to-r from-blue-950 to-blue-800 rounded-2xl text-center mb-2">
								<div>
									<p class="text-[9px] font-bold text-blue-300 uppercase tracking-widest mb-1">Jenis Kelamin</p>
									<p class="text-white font-extrabold text-sm">${myData.jenis_kelamin || '-'}</p>
								</div>
								<div class="border-x border-blue-700">
									<p class="text-[9px] font-bold text-blue-300 uppercase tracking-widest mb-1">Agama</p>
									<p class="text-white font-extrabold text-sm">${myData.agama || '-'}</p>
								</div>
								<div>
									<p class="text-[9px] font-bold text-blue-300 uppercase tracking-widest mb-1">Pendidikan</p>
									<p class="text-white font-extrabold text-sm">${myData.pendidikan_terakhir || '-'}</p>
								</div>
							</div>
						</div>
					</div>

					<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
						<div class="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 flex items-center gap-4 hover:shadow-md transition">
							<div class="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center shrink-0">
								<i class="ph-fill ph-identification-card text-blue-600 text-xl"></i>
							</div>
							<div>
								<p class="text-[10px] font-bold text-slate-400 uppercase tracking-widest">NIP / NUPTK</p>
								<p class="font-bold text-slate-800 text-sm mt-0.5">${myData.nip_nuptk || '-'}</p>
							</div>
						</div>

						<div class="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 flex items-center gap-4 hover:shadow-md transition">
							<div class="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center shrink-0">
								<i class="ph-fill ph-cake text-amber-500 text-xl"></i>
							</div>
							<div>
								<p class="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Tempat, Tanggal Lahir</p>
								<p class="font-bold text-slate-800 text-sm mt-0.5">${myData.tempat_lahir || '-'}, ${formatTanggal(myData.tanggal_lahir)}</p>
							</div>
						</div>

						<div class="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 flex items-center gap-4 hover:shadow-md transition">
							<div class="w-10 h-10 rounded-xl bg-green-50 flex items-center justify-center shrink-0">
								<i class="ph-fill ph-whatsapp-logo text-green-500 text-xl"></i>
							</div>
							<div>
								<p class="text-[10px] font-bold text-slate-400 uppercase tracking-widest">No. WhatsApp</p>
								<p class="font-bold text-slate-800 text-sm mt-0.5">${myData.no_wa || '-'}</p>
							</div>
						</div>

						<div class="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 flex items-center gap-4 hover:shadow-md transition">
							<div class="w-10 h-10 rounded-xl bg-purple-50 flex items-center justify-center shrink-0">
								<i class="ph-fill ph-envelope-simple text-purple-500 text-xl"></i>
							</div>
							<div>
								<p class="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Email</p>
								<p class="font-bold text-slate-800 text-sm mt-0.5">${myData.email || '-'}</p>
							</div>
						</div>

						<div class="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 flex items-center gap-4 hover:shadow-md transition md:col-span-2">
							<div class="w-10 h-10 rounded-xl bg-rose-50 flex items-center justify-center shrink-0">
								<i class="ph-fill ph-map-pin text-rose-500 text-xl"></i>
							</div>
							<div>
								<p class="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Alamat Lengkap</p>
								<p class="font-bold text-slate-800 text-sm mt-0.5">${myData.alamat_lengkap || '-'}</p>
							</div>
						</div>
					</div>
				</div>`;
				return; // Keluar dari fungsi agar tidak terkena kode paginasi universal di bawah
			}
			
			// KONDISI PENGGUNA -> Tampilan Kartu Mewah
			if(currentSheet === "Pengguna") {
				const statusWarna = {
					'Aktif':    { bg: 'bg-emerald-500', ring: 'ring-emerald-200', badge: 'bg-emerald-50 text-emerald-600 border-emerald-200' },
					'Nonaktif': { bg: 'bg-amber-500',   ring: 'ring-amber-200',   badge: 'bg-amber-50 text-amber-600 border-amber-200' },
				};

				// Hitung statistik
				const totalAktif    = tableData.filter(r => r.status === 'Aktif').length;
				const totalNonaktif = tableData.filter(r => r.status === 'Nonaktif').length;
				const totalSiswa    = tableData.filter(r => { try { return JSON.parse(r.data_json).status === 'Siswa'; } catch(e) { return false; } }).length;
				const totalOrtu     = tableData.filter(r => { try { return JSON.parse(r.data_json).status === 'Orang Tua'; } catch(e) { return false; } }).length;
				const totalUmum     = tableData.filter(r => { try { return JSON.parse(r.data_json).status === 'Umum'; } catch(e) { return false; } }).length;

				let html = `
				<div class="w-full space-y-6">

					<!-- STATISTIK RINGKAS -->
					<div class="grid grid-cols-2 md:grid-cols-5 gap-3">
						${[
							{ label: 'Total',    nilai: tableData.length, warna: 'from-blue-900 to-blue-700',     ikon: 'ph-users' },
							{ label: 'Aktif',    nilai: totalAktif,       warna: 'from-emerald-600 to-emerald-500', ikon: 'ph-check-circle' },
							{ label: 'Nonaktif', nilai: totalNonaktif,    warna: 'from-amber-500 to-amber-400',   ikon: 'ph-clock' },
							{ label: 'Siswa',    nilai: totalSiswa,       warna: 'from-violet-600 to-violet-500', ikon: 'ph-student' },
							{ label: 'Orang Tua',nilai: totalOrtu,        warna: 'from-pink-600 to-pink-500',     ikon: 'ph-baby' },
						].map(s => `
						<div class="bg-gradient-to-br ${s.warna} rounded-2xl p-4 text-center text-white shadow-lg">
							<i class="ph-fill ${s.ikon} text-2xl opacity-80 mb-1 block"></i>
							<p class="text-2xl font-extrabold">${s.nilai}</p>
							<p class="text-[10px] font-bold uppercase tracking-widest opacity-80">${s.label}</p>
						</div>`).join('')}
					</div>

					<!-- SEARCH & FILTER -->
					<div class="flex flex-col md:flex-row gap-3">
						<div class="relative flex-1">
							<input id="pengguna-search" type="text" placeholder="Cari nama atau username..."
								oninput="filterPengguna()"
								class="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3 pl-10 text-sm outline-none focus:border-blue-400 transition">
							<i class="ph-bold ph-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300 text-base"></i>
						</div>
						<div class="flex gap-2 flex-wrap" id="pengguna-filter-btns">
							${['Semua','Aktif','Nonaktif','Siswa','Orang Tua','Umum'].map((s, i) => `
							<button onclick="setFilterPengguna('${s}', this)"
								class="pengguna-filter-btn px-4 py-2 rounded-full text-xs font-bold border transition
								${i === 0 ? 'bg-blue-900 text-white border-blue-900' : 'bg-slate-100 text-slate-500 border-slate-200 hover:border-blue-400 hover:text-blue-600'}">
								${s}
							</button>`).join('')}
						</div>
					</div>

					<!-- GRID KARTU PENGGUNA -->
					<div id="pengguna-list" class="grid grid-cols-1 md:grid-cols-2 gap-4"></div>

					<!-- PAGINASI -->
					<div id="pengguna-paginasi" class="mt-4"></div>

				</div>`;

				wrapper.innerHTML = html;
				inisialisasiPengguna(tableData);
				return;
			}
			
			// KONDISI LAPORAN -> Tampilan Kartu Khusus Guru
			if(currentSheet === "Laporan") {
				wrapper.innerHTML = `
				<div class="w-full" id="guru-laporan-wrap">
					<div class="mb-4 space-y-3">
						<div class="relative">
							<input id="lm-search" type="text" placeholder="Cari nama pelapor atau judul..."
								oninput="filterLayananGuru()"
								class="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3 pl-10 text-sm outline-none focus:border-blue-400 transition">
							<i class="ph-bold ph-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300 text-base"></i>
						</div>
						<div class="flex gap-2 flex-wrap" id="lm-filter-btns">
							${['Semua','Masuk','Diproses','Selesai','Ditolak'].map((s,i) => `
							<button onclick="setFilterStatusGuru('${s}', this)"
								class="lm-filter-btn px-4 py-2 rounded-full text-xs font-bold border transition
								${i===0 ? 'bg-blue-900 text-white border-blue-900' : 'bg-slate-100 text-slate-500 border-slate-200 hover:border-blue-400 hover:text-blue-600'}">
								${s}
							</button>`).join('')}
						</div>
					</div>
					<div id="guru-laporan-list" class="space-y-4"></div>
					<div id="guru-laporan-paginasi" class="mt-5"></div>
				</div>`;

				fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify({ action: 'read', sheet: 'Pengguna' }) })
					.then(r => r.json())
					.then(result => {
						if(result.status === 'success') dataPengguna = result.data;
						inisialisasiFilterGuru(tableData, 'guru-laporan', renderItemLaporanGuru);
					});
				return;
			}
			
			// KONDISI LAYANAN: Saran, Laporan, Booking, Izin, Konsultasi -> Tampilan Kartu Khusus
			if(currentSheet === "Saran") {
				wrapper.innerHTML = `
				<div class="w-full" id="guru-saran-wrap">
					<div class="mb-4 space-y-3">
						<div class="relative">
							<input id="lm-search" type="text" placeholder="Cari nama pengirim..."
								oninput="filterLayananGuru()"
								class="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3 pl-10 text-sm outline-none focus:border-blue-400 transition">
							<i class="ph-bold ph-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300 text-base"></i>
						</div>
						<div class="flex gap-2 flex-wrap" id="lm-filter-btns">
							${['Semua','Masuk','Ditanggapi'].map((s,i) => `
							<button onclick="setFilterStatusGuru('${s}', this)"
								class="lm-filter-btn px-4 py-2 rounded-full text-xs font-bold border transition
								${i===0 ? 'bg-blue-900 text-white border-blue-900' : 'bg-slate-100 text-slate-500 border-slate-200 hover:border-blue-400 hover:text-blue-600'}">
								${s}
							</button>`).join('')}
						</div>
					</div>
					<div id="guru-saran-list" class="space-y-4"></div>
					<div id="guru-saran-paginasi" class="mt-5"></div>
				</div>`;

				fetch(GAS_API_URL, { method: "POST", body: JSON.stringify({ action: "read", sheet: "Pengguna" }) })
					.then(r => r.json())
					.then(result => {
						if(result.status === "success") dataPengguna = result.data;
						inisialisasiFilterGuru(tableData, 'guru-saran', renderItemSaranGuru);
					});
				return;
			}
			
			if (currentSheet === "Booking") {
				wrapper.innerHTML = `
				<div class="w-full" id="guru-booking-wrap">
					<div class="mb-4 space-y-3">
						<div class="relative">
							<input id="lm-search" type="text" placeholder="Cari nama siswa atau keperluan..."
								oninput="filterLayananGuru()"
								class="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3 pl-10 text-sm outline-none focus:border-emerald-400 transition">
							<i class="ph-bold ph-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300 text-base"></i>
						</div>
						<div class="flex gap-2 flex-wrap" id="lm-filter-btns">
							${['Semua','Menunggu','Dikonfirmasi','Selesai','Ditolak','Dibatalkan'].map((s, i) => `
							<button onclick="setFilterStatusGuru('${s}', this)"
								class="lm-filter-btn px-4 py-2 rounded-full text-xs font-bold border transition
								${i === 0 ? 'bg-blue-900 text-white border-blue-900' : 'bg-slate-100 text-slate-500 border-slate-200 hover:border-blue-400 hover:text-blue-600'}">
								${s}
							</button>`).join('')}
						</div>
						<!-- Tombol Bersihkan Riwayat -->
						<div class="flex gap-2 flex-wrap">
							<button onclick="bersihkanBookingGuru('Selesai')"
								class="flex items-center gap-2 bg-amber-50 text-amber-600 border border-amber-200 px-4 py-2 rounded-xl text-xs font-bold hover:bg-amber-500 hover:text-white transition">
								<i class="ph-bold ph-broom"></i> Bersihkan yang Selesai
							</button>
							<button onclick="bersihkanBookingGuru('semua')"
								class="flex items-center gap-2 bg-red-50 text-red-500 border border-red-200 px-4 py-2 rounded-xl text-xs font-bold hover:bg-red-500 hover:text-white transition">
								<i class="ph-bold ph-trash"></i> Hapus Semua
							</button>
						</div>
					</div>
					<div id="guru-booking-list" class="space-y-4"></div>
					<div id="guru-booking-paginasi" class="mt-5"></div>
				</div>`;

				fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify({ action: 'read', sheet: 'Pengguna' }) })
					.then(r => r.json())
					.then(result => {
						if (result.status === 'success') dataPengguna = result.data;
						// Filter booking milik guru yang login
						const dataBookingGuru = tableData.filter(r => {
							try { return JSON.parse(r.data_json).id_guru === loggedInUser.username; } catch (e) { return false; }
						}).sort((a, b) => b.tanggal_booking.localeCompare(a.tanggal_booking));
						inisialisasiFilterGuru(dataBookingGuru, 'guru-booking', renderItemBookingGuru);
					});
				return;
			}
			
			// KONDISI IZIN -> Tampilan Kartu Khusus Guru
			if(currentSheet === "Izin") {
				wrapper.innerHTML = `
				<div class="w-full" id="guru-izin-wrap">
					<div class="mb-4 space-y-3">
						<div class="relative">
							<input id="lm-search" type="text" placeholder="Cari nama pengaju..."
								oninput="filterLayananGuru()"
								class="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3 pl-10 text-sm outline-none focus:border-violet-400 transition">
							<i class="ph-bold ph-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300 text-base"></i>
						</div>
						<div class="flex gap-2 flex-wrap" id="lm-filter-btns">
							${['Semua','Masuk','Disetujui','Ditolak'].map((s,i) => `
							<button onclick="setFilterStatusGuru('${s}', this)"
								class="lm-filter-btn px-4 py-2 rounded-full text-xs font-bold border transition
								${i===0 ? 'bg-blue-900 text-white border-blue-900' : 'bg-slate-100 text-slate-500 border-slate-200 hover:border-violet-400 hover:text-violet-600'}">
								${s}
							</button>`).join('')}
						</div>
					</div>
					<div id="guru-izin-list" class="space-y-4"></div>
					<div id="guru-izin-paginasi" class="mt-5"></div>
				</div>`;

				fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify({ action: 'read', sheet: 'Pengguna' }) })
					.then(r => r.json())
					.then(result => {
						if(result.status === 'success') dataPengguna = result.data;
						inisialisasiFilterGuru(tableData, 'guru-izin', renderItemIzinGuru);
					});
				return;
			}
			
			// KONDISI KONSULTASI -> Layout Terbagi (Split Pane seperti WhatsApp Web)
            if(currentSheet === "Konsultasi") {
                // Filter hanya konsultasi yang ditujukan ke guru yang sedang login (kecuali Admin/Superadmin jika ada logika itu, sementara disamakan username guru)
                const dataKonsultasiSaya = tableData.filter(r => {
                    try { return JSON.parse(r.data_json).id_guru === loggedInUser.username; } 
                    catch(e) { return false; }
                }).sort((a,b) => new Date(b.tanggal_update) - new Date(a.tanggal_update));

                wrapper.innerHTML = `
                <div class="flex h-[calc(100vh-180px)] w-full gap-4 relative">
                    <div class="w-full md:w-1/3 bg-white border border-slate-200 rounded-2xl flex flex-col overflow-hidden shadow-sm shrink-0">
                        <div class="p-4 border-b border-slate-100 bg-slate-50 space-y-3">
							<div class="flex items-center justify-between">
								<h4 class="font-extrabold text-slate-800 text-sm flex items-center gap-2">
									<i class="ph-bold ph-chats-teardrop text-blue-600"></i> Kotak Masuk
								</h4>
								<div class="flex items-center gap-1.5">
									<!-- Refresh -->
									<button onclick="refreshKonsultasiGuru()" title="Refresh"
										class="w-7 h-7 bg-slate-100 hover:bg-blue-100 text-slate-500 hover:text-blue-600 rounded-lg flex items-center justify-center transition" id="btn-refresh-konsul">
										<i class="ph-bold ph-arrows-clockwise text-sm" id="icon-refresh-konsul"></i>
									</button>
									<!-- Hapus Riwayat Selesai -->
									<button onclick="hapusSemuaKonsultasi('Selesai')" title="Hapus semua yang selesai"
										class="w-7 h-7 bg-amber-50 hover:bg-amber-500 text-amber-500 hover:text-white rounded-lg flex items-center justify-center transition">
										<i class="ph-bold ph-broom text-sm"></i>
									</button>
									<!-- Hapus Semua -->
									<button onclick="hapusSemuaKonsultasi('semua')" title="Hapus semua sesi"
										class="w-7 h-7 bg-red-50 hover:bg-red-500 text-red-500 hover:text-white rounded-lg flex items-center justify-center transition">
										<i class="ph-bold ph-trash text-sm"></i>
									</button>
								</div>
							</div>
							<div class="flex bg-slate-200/50 p-1 rounded-xl">
								<button onclick="filterGuruKonsul('Aktif', this)" class="guru-konsul-tab flex-1 py-1.5 text-[10px] font-bold rounded-lg transition bg-white text-blue-600 shadow-sm">Aktif</button>
								<button onclick="filterGuruKonsul('Selesai', this)" class="guru-konsul-tab flex-1 py-1.5 text-[10px] font-bold rounded-lg transition text-slate-500 hover:text-slate-700">Selesai</button>
							</div>
						</div>
                        <div id="guru-konsul-list" class="flex-1 overflow-y-auto bg-slate-50/50 p-2 space-y-2">
                            </div>
                    </div>

                    <div id="guru-konsul-chat-panel" class="hidden md:flex flex-1 bg-slate-50 border border-slate-200 rounded-2xl flex-col overflow-hidden shadow-sm relative">
                        <div class="flex-1 flex flex-col items-center justify-center text-slate-400">
                            <i class="ph-fill ph-chats-circle text-6xl text-slate-200 mb-4"></i>
                            <p class="font-bold text-sm">Pilih sesi konsultasi untuk mulai membalas</p>
                        </div>
                    </div>
                </div>`;

                // Simpan data di global sementara untuk fungsi filter
                window._guruDataKonsul = dataKonsultasiSaya;
                filterGuruKonsul('Aktif', document.querySelector('.guru-konsul-tab'));
                return;
            }
			
			// KONDISI BERITA -> Kartu Berita Mewah (Sudah Paginasi)
			if(currentSheet === "Berita") {
				// 1. Rumus Potong Data Per Halaman
				const start = (stateGuruUniversal.halaman - 1) * stateGuruUniversal.perHalaman;
				const sliceData = stateGuruUniversal.filtered.slice(start, start + stateGuruUniversal.perHalaman);

				let html = `<div class="grid grid-cols-1 md:grid-cols-3 gap-6 w-full">`;
				
				// 2. Ubah dari tableData menjadi sliceData
				sliceData.forEach((row) => {
					const rowId = row[tableHeaders[0]];
					const statusColor = row.status === 'Aktif' ? 'bg-emerald-500' : 'bg-amber-500';
					html += `
					<div class="glass-card bg-white rounded-[2rem] overflow-hidden shadow-sm hover:shadow-xl transition border border-slate-100 group flex flex-col">
						<div class="relative h-48 overflow-hidden bg-slate-100">
							<img src="${fixDriveUrl(row.url_gambar_cover)}" onerror="this.style.display='none'" class="w-full h-full object-cover group-hover:scale-105 transition duration-500">
							<span class="absolute top-3 left-3 bg-blue-600 text-white text-[9px] font-bold uppercase px-3 py-1 rounded-full shadow-md">${row.kategori_berita}</span>
							<span class="absolute top-3 right-3 ${statusColor} text-white text-[9px] font-bold uppercase px-3 py-1 rounded-full shadow-md">${row.status}</span>
						</div>
						<div class="p-5 flex flex-col flex-1">
							<h4 class="font-extrabold text-slate-800 text-sm mb-2 line-clamp-2 group-hover:text-blue-600 transition">${row.judul_berita}</h4>
							<p class="text-[10px] text-slate-400 font-bold flex items-center gap-1 mb-4">
								<i class="ph-bold ph-calendar-blank"></i> ${formatTanggal(row.tanggal_publikasi)} <span class="mx-1">·</span> <i class="ph-bold ph-user-circle"></i> ${row.penulis}
							</p>
							<div class="mt-auto flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
								<button onclick="showFormModal('view', '${rowId}')" class="bg-slate-100 text-slate-600 p-2 rounded-lg hover:bg-slate-300 transition" title="Lihat"><i class="ph-bold ph-eye text-sm"></i></button>
								<button onclick="showFormModal('edit', '${rowId}')" class="bg-amber-100 text-amber-600 p-2 rounded-lg hover:bg-amber-500 hover:text-white transition" title="Edit"><i class="ph-bold ph-pencil-simple text-sm"></i></button>
								<button onclick="hapusData('${rowId}')" class="bg-red-100 text-red-600 p-2 rounded-lg hover:bg-red-500 hover:text-white transition" title="Hapus"><i class="ph-bold ph-trash text-sm"></i></button>
							</div>
						</div>
					</div>`;
				});
				html += `</div>`;
				
				// 3. Tempelkan komponen mesin tombol halaman di bawah grid kartu
				html += buatTombolPaginasiDashboardUniversal();
				
				wrapper.innerHTML = html;
				return;
			}

			// KONDISI PORTAL -> Kartu Layanan Portal (Sudah Paginasi)
			if(currentSheet === "Portal") {
				const start = (stateGuruUniversal.halaman - 1) * stateGuruUniversal.perHalaman;
				const sliceData = stateGuruUniversal.filtered.slice(start, start + stateGuruUniversal.perHalaman);

				let html = `<div class="grid grid-cols-2 md:grid-cols-4 gap-4 w-full">`;
				sliceData.forEach((row, idx) => {
					const rowId = row[tableHeaders[0]];
					const isAktif = row.status === 'Aktif';
					html += `
					<div class="glass-card bg-white rounded-[1.5rem] p-5 flex flex-col items-center text-center shadow-sm hover:shadow-xl transition border border-slate-100 group relative">
						<span class="absolute top-3 right-3 w-2 h-2 rounded-full ${isAktif ? 'bg-emerald-500' : 'bg-amber-500'} animate-pulse" title="${row.status}"></span>
						<div class="w-14 h-14 rounded-2xl bg-blue-50 flex items-center justify-center mb-3">
							<img src="${fixDriveUrl(row.url_ikon)}" onerror="this.parentElement.innerHTML='<i class=\\'ph-fill ph-globe-hemisphere-west text-blue-400 text-2xl\\'></i>'" class="w-8 h-8 object-contain">
						</div>
						<h4 class="font-extrabold text-slate-800 text-xs mb-1 group-hover:text-blue-600 transition line-clamp-1">${row.nama_layanan}</h4>
						<p class="text-[9px] text-slate-400 line-clamp-2 mb-3 flex-1">${row.deskripsi}</p>
						<div class="mt-auto flex items-center justify-center gap-2 pt-3 border-t border-slate-100 w-full">
							<button onclick="showFormModal('edit', '${rowId}')" class="bg-amber-100 text-amber-600 p-2 rounded-lg hover:bg-amber-500 hover:text-white transition flex-1 flex justify-center"><i class="ph-bold ph-pencil-simple text-sm"></i></button>
							<button onclick="hapusData('${rowId}')" class="bg-red-100 text-red-600 p-2 rounded-lg hover:bg-red-500 hover:text-white transition shrink-0"><i class="ph-bold ph-trash text-sm"></i></button>
						</div>
					</div>`;
				});
				html += `</div>`;
				html += buatTombolPaginasiDashboardUniversal();
				wrapper.innerHTML = html;
				return;
			}

			// KONDISI PENGUMUMAN -> Manajemen Timeline Modern (Sudah Paginasi)
			if(currentSheet === "Pengumuman") {
				const start = (stateGuruUniversal.halaman - 1) * stateGuruUniversal.perHalaman;
				const sliceData = stateGuruUniversal.filtered.slice(start, start + stateGuruUniversal.perHalaman);

				let html = `<div class="grid grid-cols-1 md:grid-cols-2 gap-4 w-full">`;
				sliceData.forEach((row) => {
					const rowId = row[tableHeaders[0]];
					const isAktif = row.status === 'Aktif';
					html += `
					<div class="bg-white rounded-2xl p-5 shadow-sm border ${isAktif ? 'border-blue-200 ring-1 ring-blue-50' : 'border-slate-200'} hover:shadow-md transition flex flex-col relative overflow-hidden">
						${isAktif ? `<div class="absolute top-0 left-0 w-1 h-full bg-blue-500"></div>` : `<div class="absolute top-0 left-0 w-1 h-full bg-slate-300"></div>`}
						<div class="pl-2 flex-1">
							<div class="flex justify-between items-start mb-2">
								<h4 class="font-extrabold text-slate-800 text-sm leading-snug pr-4">${row.judul_pengumuman}</h4>
								<span class="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${isAktif ? 'bg-blue-100 text-blue-600' : 'bg-slate-100 text-slate-500'} shrink-0">${row.status}</span>
							</div>
							<p class="text-[10px] text-slate-500 font-bold flex items-center gap-1.5 mb-2 bg-slate-50 w-max px-2 py-1 rounded-lg">
								<i class="ph-bold ph-calendar-blank text-blue-400"></i> ${formatTanggal(row.tanggal_mulai)} <span class="text-slate-300">→</span> ${formatTanggal(row.tanggal_berakhir)}
							</p>
							<p class="text-xs text-slate-600 line-clamp-2 mb-4">${row.deskripsi_pengumuman}</p>
						</div>
						<div class="pl-2 flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
							<button onclick="showFormModal('view', '${rowId}')" class="bg-slate-100 text-slate-600 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-slate-200 transition"><i class="ph-bold ph-eye"></i> Detail</button>
							<button onclick="showFormModal('edit', '${rowId}')" class="bg-amber-100 text-amber-600 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-amber-500 hover:text-white transition"><i class="ph-bold ph-pencil-simple"></i> Edit</button>
							<button onclick="hapusData('${rowId}')" class="bg-red-100 text-red-600 p-1.5 rounded-lg hover:bg-red-500 hover:text-white transition"><i class="ph-bold ph-trash"></i></button>
						</div>
					</div>`;
				});
				html += `</div>`;
				html += buatTombolPaginasiDashboardUniversal();
				wrapper.innerHTML = html;
				return;
			}

			// KONDISI TESTIMONI -> Panel Moderasi Testimoni (Sudah Paginasi)
			if(currentSheet === "Testimoni") {
				const start = (stateGuruUniversal.halaman - 1) * stateGuruUniversal.perHalaman;
				const sliceData = stateGuruUniversal.filtered.slice(start, start + stateGuruUniversal.perHalaman);

				let html = `<div class="grid grid-cols-1 md:grid-cols-3 gap-4 w-full">`;
				sliceData.forEach((row) => {
					const rowId = row[tableHeaders[0]];
					const isTampil = row.status_tampil === 'Tampil';
					html += `
					<div class="bg-white rounded-2xl p-6 shadow-sm border ${isTampil ? 'border-amber-200' : 'border-slate-200'} relative flex flex-col">
						<i class="ph-fill ph-quotes text-slate-100 text-5xl absolute top-3 right-4"></i>
						<div class="flex gap-1 mb-3 relative z-10">
							${[1,2,3,4,5].map(() => `<i class="ph-fill ph-star text-amber-400 text-xs"></i>`).join('')}
						</div>
						<p class="text-sm text-slate-600 italic line-clamp-4 flex-1 relative z-10">"${row.isi_testimoni}"</p>
						<div class="mt-4 pt-3 border-t border-slate-50 flex items-center justify-between relative z-10">
							<div>
								<p class="text-xs font-bold text-slate-800">${row.nama_pengirim}</p>
								<p class="text-[9px] font-bold text-amber-500 uppercase">${row.peran}</p>
							</div>
						</div>
						<div class="mt-4 flex items-center justify-between gap-2 relative z-10">
							<button onclick="toggleModerasi('Testimoni', '${rowId}', '${isTampil ? 'Pending' : 'Tampil'}')" class="flex-1 px-3 py-1.5 rounded-lg text-[10px] font-bold transition border ${isTampil ? 'bg-amber-50 text-amber-600 border-amber-200 hover:bg-amber-100' : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'}">
								<i class="ph-bold ${isTampil ? 'ph-eye' : 'ph-eye-slash'}"></i> ${isTampil ? 'Sembunyikan' : 'Publikasikan'}
							</button>
							<button onclick="showFormModal('edit', '${rowId}')" class="bg-blue-50 text-blue-600 p-1.5 rounded-lg hover:bg-blue-500 hover:text-white transition"><i class="ph-bold ph-pencil-simple"></i></button>
							<button onclick="hapusData('${rowId}')" class="bg-red-50 text-red-500 p-1.5 rounded-lg hover:bg-red-500 hover:text-white transition"><i class="ph-bold ph-trash"></i></button>
						</div>
					</div>`;
				});
				html += `</div>`;
				html += buatTombolPaginasiDashboardUniversal();
				wrapper.innerHTML = html;
				return;
			}

			// KONDISI QnA -> Kartu Tanya Jawab (Sudah Paginasi)
			if(currentSheet === "QnA") {
				const start = (stateGuruUniversal.halaman - 1) * stateGuruUniversal.perHalaman;
				const sliceData = stateGuruUniversal.filtered.slice(start, start + stateGuruUniversal.perHalaman);

				let html = `<div class="grid grid-cols-1 md:grid-cols-2 gap-4 w-full">`;
				sliceData.forEach((row) => {
					const rowId = row[tableHeaders[0]];
					const isDijawab = row.jawaban && row.jawaban.trim() !== '';
					const isTampil = row.status_tampil === 'Tampil';
					html += `
					<div class="bg-white rounded-2xl p-5 shadow-sm border ${isDijawab ? 'border-emerald-200' : 'border-rose-200'} flex flex-col">
						<div class="flex items-start gap-3 mb-3">
							<div class="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
								<i class="ph-bold ph-user text-slate-500"></i>
							</div>
							<div class="flex-1">
								<p class="text-[10px] font-bold text-slate-400 mb-0.5">${row.nama_penanya} <span class="mx-1">·</span> ${formatTanggal(row.tanggal_tanya)}</p>
								<p class="text-sm font-extrabold text-slate-800">${row.pertanyaan}</p>
							</div>
						</div>
						<div class="bg-slate-50 rounded-xl p-4 flex-1 mb-4">
							<p class="text-[9px] font-bold uppercase tracking-widest mb-1 flex items-center gap-1 ${isDijawab ? 'text-emerald-600' : 'text-rose-500'}">
								<i class="ph-fill ph-chalkboard-teacher"></i> Jawaban BK
							</p>
							<p class="text-xs ${isDijawab ? 'text-slate-700' : 'text-slate-400 italic'}">${isDijawab ? row.jawaban : 'Belum ada jawaban. Silakan edit untuk menjawab.'}</p>
						</div>
						<div class="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
							<button onclick="toggleModerasi('QnA', '${rowId}', '${isTampil ? 'Pending' : 'Tampil'}')" class="px-3 py-1.5 rounded-lg text-[10px] font-bold transition border ${isTampil ? 'bg-blue-50 text-blue-600 border-blue-200' : 'bg-slate-50 text-slate-500 border-slate-200'}">
								<i class="ph-bold ${isTampil ? 'ph-eye' : 'ph-eye-slash'}"></i> ${isTampil ? 'Tampil di Web' : 'Disembunyikan'}
							</button>
							<div class="flex gap-2">
								<button onclick="showFormModal('edit', '${rowId}')" class="bg-emerald-100 text-emerald-600 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-emerald-500 hover:text-white transition"><i class="ph-bold ph-pencil-simple"></i> ${isDijawab ? 'Edit' : 'Jawab'}</button>
								<button onclick="hapusData('${rowId}')" class="bg-red-100 text-red-600 p-1.5 rounded-lg hover:bg-red-500 hover:text-white transition"><i class="ph-bold ph-trash"></i></button>
							</div>
						</div>
					</div>`;
				});
				html += `</div>`;
				html += buatTombolPaginasiDashboardUniversal();
				wrapper.innerHTML = html;
				return;
			}

			// KONDISI PENGATURAN -> List Menu Konfigurasi Tampil Semua (TANPA PAGINASI)
			if(currentSheet === "Pengaturan") {
				if(tableHeaders.length === 0 && tableData.length > 0) tableHeaders = Object.keys(tableData[0]);
				
				let html = `<div class="max-w-3xl mx-auto w-full bg-white rounded-[2rem] border border-slate-100 shadow-sm p-2">`;
				
				tableData.forEach((row) => {
					html += `
					<div class="flex items-center p-4 border-b border-slate-50 hover:bg-slate-50 transition rounded-xl group">
						<div class="flex-1 pr-4">
							<h4 class="font-bold text-slate-800 text-sm mb-1">${row.kunci_pengaturan.replace(/_/g, ' ').toUpperCase()}</h4>
							<p class="text-[10px] text-slate-400 mb-2">${row.deskripsi_pengaturan || 'Konfigurasi sistem'}</p>
							<div class="bg-slate-100 px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700 font-mono truncate max-w-sm">
								${row.kunci_pengaturan.toLowerCase().includes('folder') || row.kunci_pengaturan.toLowerCase().includes('id') 
									? '•'.repeat(20) 
									: row.nilai_pengaturan}
							</div>
						</div>
					</div>`;
				});
				html += `</div>`;
				wrapper.innerHTML = html;
				return;
			}
			
			// KONDISI KARYA -> Kartu Karya Siswa Mewah (Sudah Paginasi)
			if(currentSheet === "Karya") {
				const start = (stateGuruUniversal.halaman - 1) * stateGuruUniversal.perHalaman;
				const sliceData = stateGuruUniversal.filtered.slice(start, start + stateGuruUniversal.perHalaman);

				let html = `<div class="grid grid-cols-1 md:grid-cols-4 gap-6 w-full">`;
				sliceData.forEach((row) => {
					const rowId = row[tableHeaders[0]];
					const statusColor = row.status === 'Aktif' ? 'bg-emerald-500' : 'bg-amber-500';
					html += `
					<div class="glass-card bg-white rounded-[2rem] overflow-hidden shadow-sm hover:shadow-xl transition border border-slate-100 group flex flex-col">
						<div class="relative h-44 overflow-hidden bg-slate-50">
							<img src="${fixDriveUrl(row.url_gambar_karya)}" onerror="this.style.display='none'" class="w-full h-full object-cover group-hover:scale-105 transition duration-500">
							<span class="absolute top-3 left-3 bg-purple-600 text-white text-[9px] font-bold uppercase px-2.5 py-1 rounded-full shadow-md">${row.kategori_karya}</span>
							<span class="absolute top-3 right-3 ${statusColor} text-white text-[9px] font-bold uppercase px-2.5 py-1 rounded-full shadow-md">${row.status}</span>
						</div>
						<div class="p-4 flex flex-col flex-1">
							<h4 class="font-extrabold text-slate-800 text-xs mb-1 line-clamp-2 group-hover:text-purple-600 transition leading-snug">${row.judul_karya}</h4>
							<p class="text-[10px] text-slate-400 font-bold flex items-center gap-1 mb-4">
								<i class="ph-bold ph-user text-amber-400"></i> Kreator: ${row.pembuat_karya}
							</p>
							<div class="mt-auto flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
								<button onclick="showFormModal('view', '${rowId}')" class="bg-slate-100 text-slate-600 p-2 rounded-lg hover:bg-slate-300 transition" title="Lihat"><i class="ph-bold ph-eye text-sm"></i></button>
								<button onclick="showFormModal('edit', '${rowId}')" class="bg-amber-100 text-amber-600 p-2 rounded-lg hover:bg-amber-500 hover:text-white transition" title="Edit"><i class="ph-bold ph-pencil-simple text-sm"></i></button>
								<button onclick="hapusData('${rowId}')" class="bg-red-100 text-red-600 p-2 rounded-lg hover:bg-red-500 hover:text-white transition" title="Hapus"><i class="ph-bold ph-trash text-sm"></i></button>
							</div>
						</div>
					</div>`;
				});
				html += `</div>`;
				html += buatTombolPaginasiDashboardUniversal();
				wrapper.innerHTML = html;
				return;
			}

			// KONDISI FOTO GALERI -> Grid Dokumentasi Visual Premium (Sudah Paginasi)
			if(currentSheet === "Foto Galeri") {
				const start = (stateGuruUniversal.halaman - 1) * stateGuruUniversal.perHalaman;
				const sliceData = stateGuruUniversal.filtered.slice(start, start + stateGuruUniversal.perHalaman);

				let html = `<div class="grid grid-cols-2 md:grid-cols-4 gap-4 w-full">`;
				sliceData.forEach((row) => {
					const rowId = row[tableHeaders[0]];
					html += `
					<div class="glass-card bg-white rounded-[1.75rem] overflow-hidden shadow-sm hover:shadow-xl transition border border-slate-100 group flex flex-col">
						<div class="relative aspect-video overflow-hidden bg-slate-50 cursor-pointer" onclick="Swal.fire({imageUrl: '${fixDriveUrl(row.url_foto)}', title: '${row.judul_foto}', confirmButtonColor: '#1e3a8a', customClass: {popup: 'rounded-3xl'}})">
							<img src="${fixDriveUrl(row.url_foto)}" onerror="this.style.display='none'" class="w-full h-full object-cover group-hover:scale-105 transition duration-500">
							<span class="absolute bottom-2 right-2 bg-black/60 backdrop-blur text-white text-[8px] font-bold px-2 py-0.5 rounded-md">${formatTanggal(row.tanggal_upload)}</span>
						</div>
						<div class="p-3 flex flex-col flex-1">
							<h4 class="font-bold text-slate-800 text-xs line-clamp-1 mb-0.5">${row.judul_foto}</h4>
							<p class="text-[9px] text-slate-400 line-clamp-1 mb-3">${row.keterangan_foto || '-'}</p>
							<div class="mt-auto flex items-center justify-end gap-1.5 pt-2 border-t border-slate-100">
								<button onclick="showFormModal('edit', '${rowId}')" class="bg-amber-50 text-amber-600 p-2 rounded-lg hover:bg-amber-500 hover:text-white transition" title="Edit"><i class="ph-bold ph-pencil-simple text-sm"></i></button>
								<button onclick="hapusData('${rowId}')" class="bg-red-50 text-red-600 p-2 rounded-lg hover:bg-red-500 hover:text-white transition" title="Hapus"><i class="ph-bold ph-trash text-sm"></i></button>
							</div>
						</div>
					</div>`;
				});
				html += `</div>`;
				html += buatTombolPaginasiDashboardUniversal();
				wrapper.innerHTML = html;
				return;
			}

            // KONDISI 3: MENU LAINNYA -> Tampilan Tabel Standar dengan Scroll
            let html = `
            <div class="w-full overflow-x-auto hide-scroll pb-4">
                <table class="w-full text-left border-collapse min-w-[800px]">
                    <thead class="bg-slate-200/50 text-slate-600 backdrop-blur-md z-10 border-b-2 border-slate-200">
                        <tr>`;
            
            tableHeaders.forEach(col => {
                if(!col.includes("isi_") && !col.includes("deskripsi")) {
                    html += `<th class="px-4 py-4 font-bold uppercase tracking-wider text-xs whitespace-nowrap">${col.replace(/_/g, ' ')}</th>`;
                }
            });
            html += `<th class="px-4 py-4 font-bold text-center uppercase tracking-wider text-xs whitespace-nowrap">Aksi Manajemen</th></tr></thead><tbody class="divide-y divide-slate-100 text-sm bg-white">`;

            tableData.forEach((row) => {
                html += `<tr class="hover:bg-slate-50 transition">`;
                
                tableHeaders.forEach(col => {
                    if(!col.includes("isi_") && !col.includes("deskripsi")) {
                        let cellData = row[col] || "-";
                        
                        // Perbaikan Format Tanggal di dalam tabel
                        if(col.includes("tanggal")) { cellData = formatTanggal(cellData); }
                        
                        if(typeof cellData === 'string' && cellData.startsWith("http") && (col.includes("url_foto") || col.includes("cover") || col.includes("ikon"))) {
							cellData = `<img src="${fixDriveUrl(cellData)}" class="h-10 w-10 object-cover rounded-lg shadow-sm border border-slate-200" onerror="this.style.display='none'">`;
                        } else if (cellData.length > 30) {
                            cellData = `<span class="truncate block w-48" title="${cellData}">${cellData}</span>`;
                        }
                        html += `<td class="px-4 py-3 text-slate-600 whitespace-nowrap font-medium">${cellData}</td>`;
                    }
                });

                const rowId = row[tableHeaders[0]];
                let actionHtml = `<div class="flex justify-center gap-2">`;
                
                if((currentSheet === "Media Ajar" && row.url_media) || (currentSheet === "Video" && row.url_youtube)) {
					let targetUrl = row.url_media || row.url_youtube;
					let targetNama = row.nama_rplbk || row.judul_video || "Membuka Media...";
					actionHtml += `<button onclick="openIframe('${targetUrl}', '${targetNama}')" class="bg-blue-100 text-blue-600 p-2 rounded-lg hover:bg-blue-600 hover:text-white transition" title="Buka"><i class="ph-bold ph-play"></i></button>`;
				}

                actionHtml += `
                    <button onclick="showFormModal('view', '${rowId}')" class="bg-slate-100 text-slate-600 p-2 rounded-lg hover:bg-slate-300 transition" title="Lihat Detail"><i class="ph-bold ph-eye"></i></button>
                    <button onclick="showFormModal('edit', '${rowId}')" class="bg-amber-100 text-amber-600 p-2 rounded-lg hover:bg-amber-500 hover:text-white transition" title="Edit"><i class="ph-bold ph-pencil-simple"></i></button>
                    <button onclick="hapusData('${rowId}')" class="bg-red-100 text-red-600 p-2 rounded-lg hover:bg-red-500 hover:text-white transition" title="Hapus"><i class="ph-bold ph-trash"></i></button>
                </div>`;
                
                html += `<td class="px-4 py-3">${actionHtml}</td></tr>`;
            });
            
            html += `</tbody></table></div>`;
            wrapper.innerHTML = html;
        }
		
		function konfirmasiBukaPortal(url, nama, deskripsi, mode, ikonUrl) {
			const isTab = mode === 'tab';
			Swal.fire({
				html: `
					<div class="sb-atas">
						<div class="sb-cincin"><img src="${escAB(ikonUrl)}" alt="" onerror="this.style.visibility='hidden'"></div>
						<p class="sb-sekolah">SOBAT BK SUPERAPP</p>
						<h3>${escAB(nama)}</h3>
					</div>
					<p class="sb-isi">${escAB(deskripsi || 'Anda akan diarahkan ke layanan ini.')}</p>
					<p class="sb-mode">${isTab ? 'Dibuka di tab baru' : 'Dibuka di dalam aplikasi'}</p>`,
				showCancelButton: true,
				confirmButtonText: 'Buka',
				cancelButtonText: 'Batal',
				buttonsStyling: false,
				customClass: { container: 'sb-latar', popup: 'sb-sambut sb-app', confirmButton: 'sb-masuk', cancelButton: 'sb-batal', actions: 'sb-aksi' },
				showClass: { backdrop: 'sb-kabur', popup: 'sb-muncul' },
				hideClass: { backdrop: 'sb-jernih', popup: 'sb-susut' },
				// tab baru harus dibuka saat tombol diklik agar tidak diblokir browser
				preConfirm: () => { if(isTab) window.open(tandaiPortal(url), '_blank'); }
			}).then(result => {
				if(result.isConfirmed && !isTab) openIframe(url, nama);
			});
		}

        // FUNGSI POPUP KONFIRMASI BUKA APLIKASI
        function konfirmasiBukaAplikasi(url, nama, deskripsi, mode, ikonUrl) {
			const isTab = mode === 'tab';
			Swal.fire({
				title: nama,
				html: `
					<div style="margin-bottom:14px;">
						<img src="${ikonUrl}" onerror="this.style.display='none'" style="width:64px;height:64px;object-fit:contain;border-radius:1rem;margin:0 auto 10px;display:block;border:1px solid #e2e8f0;padding:8px;background:#f8fafc;">
					</div>
					<p style="color:#64748b;font-size:0.9rem;margin-bottom:12px;">${deskripsi || 'Anda akan diarahkan ke layanan aplikasi ini.'}</p>
					<span style="display:inline-flex;align-items:center;gap:6px;font-size:0.7rem;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;padding:4px 12px;border-radius:999px;background:${isTab ? '#d1fae5' : '#dbeafe'};color:${isTab ? '#059669' : '#2563eb'};">
						<i class="ph-bold ${isTab ? 'ph-arrow-square-out' : 'ph-frame-corners'}"></i>
						${isTab ? 'Akan dibuka di tab baru' : 'Akan dibuka dalam aplikasi'}
					</span>
				`,
				icon: 'info',
				showCancelButton: true,
				confirmButtonColor: '#1e3a8a',
				cancelButtonColor: '#94a3b8',
				confirmButtonText: 'Buka Sekarang',
				cancelButtonText: 'Batal',
				customClass: { popup: 'rounded-3xl' }
			}).then((result) => {
				if (result.isConfirmed) {
					if(isTab) {
						window.open(tandaiPortal(url), '_blank');
					} else {
						openIframe(url, nama);
					}
				}
			});
		}

        // ==========================================
        // FUNGSI MODAL FORM (LIHAT, TAMBAH, EDIT)
        // ==========================================
        function closeCrudModal() {
            const m = document.getElementById('crud-modal-overlay');
            m.classList.add('opacity-0'); document.getElementById('crud-modal-content').classList.add('scale-95');
            setTimeout(() => { m.classList.add('hidden'); m.classList.remove('flex'); }, 300);
        }

        function showFormModal(mode, id = null) {
			if(tableHeaders.length === 0) {
				const schemaSheet = sheetsConfig.find(s => s.name === currentSheet);
				if(schemaSheet && DATABASE_SCHEMA[currentSheet]) {
					tableHeaders = DATABASE_SCHEMA[currentSheet].headers;
				} else {
					alertError("Struktur tabel belum ada."); 
					return;
				}
			}
            
            const modal = document.getElementById('crud-modal-overlay');
            const title = document.getElementById('crud-modal-title');
            const body = document.getElementById('crud-modal-body');
            const footer = document.getElementById('crud-modal-footer');
            const btnSave = document.getElementById('btn-save-crud');
            
            currentEditId = id;
            pendingUnggah = {};
            let rowData = mode !== 'create' ? tableData.find(r => r[tableHeaders[0]] == id) : {};
            let isReadOnly = mode === 'view';

            title.innerText = mode === 'create' ? `Tambah ${currentSheet}` : mode === 'edit' ? `Edit ${currentSheet}` : `Detail ${currentSheet}`;
            footer.style.display = isReadOnly ? 'none' : 'flex';
            
            let htmlForm = '';
            tableHeaders.forEach(col => {
                let label = col.replace(/_/g, ' ').toUpperCase();
                let val = rowData[col] || '';
                // Amankan tanda kutip dkk. agar isi kolom tidak terpotong saat mode edit/lihat
                const aman = String(val).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
                let disabledAttr = isReadOnly ? 'disabled class="w-full bg-slate-100 border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-500"' : 'class="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none transition"';
                
                // ID dibuat otomatis (tidak ditampilkan). Pengecualian: sheet Guru memakai akun Ruang Data.
                if (col === tableHeaders[0] && currentSheet !== 'Guru') {
                    htmlForm += `<input type="hidden" id="input-${col}" value="${mode === 'create' ? buatIdOtomatis(currentSheet) : val}">`;
                    return;
                }
                htmlForm += `<div class="mb-4"><label class="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">${label}</label>`;
                
				// DROPDOWN & INPUT TEKS KHUSUS
				const dropdownMap = {
					'jenis_kelamin':   ['Laki-laki', 'Perempuan'],
					'agama':           ['Islam', 'Kristen', 'Katolik', 'Hindu', 'Buddha', 'Konghucu'],
					'status_akun':     ['Aktif', 'Nonaktif'],
					'status':          ['Aktif', 'Nonaktif'],
					'status_tampil':   ['Tampil', 'Pending'],
					'kategori_berita': ['Berita', 'Artikel', 'Informasi'],
					'mode_buka':       ['iframe', 'tab'],
					'peran':           ['Siswa', 'Orang Tua', 'Alumni', 'Guru'],
				};
				const inputTeksBiasa = ['judul_foto', 'keterangan_foto'];
				
                if(currentSheet === 'Guru' && col === 'username' && mode === 'create') {
                    htmlForm += `<select id="input-username" class="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none transition cursor-pointer"><option value="">Memuat akun guru...</option></select>
                        <p class="text-[10px] text-slate-400 mt-1">Akun guru dibuat di Ruang Data SOBAT BK, lalu dipilih di sini.</p>`;
                } else if(col !== 'url_youtube' && !inputTeksBiasa.includes(col) && (col.includes("url_") || col.includes("cover") || col.includes("ikon") || col.includes("foto"))) {
                    if(isReadOnly) {
						htmlForm += val ? `<img src="${fixDriveUrl(val)}" class="h-24 rounded-lg object-contain border border-slate-200 bg-white p-1">` : `<span class="text-sm italic text-slate-400">Tidak ada file</span>`;
                    } else {
                        if (currentSheet === 'Portal' && col === 'url_ikon') htmlForm += pilihanIkonPortal(val);
                        htmlForm += `
                            <input type="file" id="input-${col}" accept="image/*,application/pdf" class="w-full bg-white border border-slate-200 text-sm rounded-xl file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-bold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 transition file-uploader">
                            <input type="hidden" id="hidden-${col}" value="${aman}">
                            <input type="url" id="link-${col}" placeholder="atau tempel tautan (Google Drive, dll)" oninput="setLinkBerkas('${col}', this.value)" class="w-full mt-2 bg-white border border-slate-200 rounded-xl px-4 py-2 text-xs outline-none focus:ring-2 focus:ring-blue-500">
                            <p id="info-${col}" class="text-[10px] text-emerald-600 font-bold mt-1"></p>
                            ${val ? `<p class="text-[10px] text-amber-600 font-bold mt-1 mt-2">File terlampir. Upload baru untuk mengganti.</p>` : ''}
                        `;
                    }
                } else if(col.includes("isi_") || col.includes("deskripsi")) {
					const safeVal = aman;
					
					if(col === 'isi_berita' && !isReadOnly) {
						htmlForm += `
							<div id="quill-editor-${col}" style="background:white;"></div>
							<input type="hidden" id="input-${col}" value="${safeVal}">
						`;
					} else if(col === 'isi_berita' && isReadOnly) {
						htmlForm += `<div class="prose max-w-none bg-white border border-slate-200 rounded-xl p-4 text-sm text-slate-700 leading-relaxed">${val}</div>`;
					} else {
						htmlForm += `<textarea id="input-${col}" rows="4" ${disabledAttr}>${aman}</textarea>`;
					}
				
				} else if(dropdownMap[col]) {
					if(isReadOnly) {
						htmlForm += `<input type="text" value="${aman}" disabled class="w-full bg-slate-100 border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-500">`;
					} else {
						const opts = dropdownMap[col].map(o => `<option value="${o}" ${val === o ? 'selected' : ''}>${o}</option>`).join('');
						htmlForm += `<select id="input-${col}" class="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none transition cursor-pointer">
							<option value="">-- Pilih ${label} --</option>
							${opts}
						</select>`;
					}
				} else if(inputTeksBiasa.includes(col)) {
					htmlForm += `<input type="text" id="input-${col}" value="${aman}" ${isReadOnly ? 'disabled class="w-full bg-slate-100 border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-500"' : 'class="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none transition"'} placeholder="Tulis ${label.toLowerCase()} di sini...">`;
								
                } else if (col.includes("tanggal")) {
                    // Jadikan kolom input jenis Date kalender agar format otomatis pas saat Edit/Tambah
                    let formatTgl = formatTanggalInput(val);
                    let readOnlyKey = (mode === 'edit' && col === tableHeaders[0]) ? 'readonly class="w-full bg-slate-100 border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-500"' : disabledAttr;
                    htmlForm += `<input type="date" id="input-${col}" value="${formatTgl}" ${readOnlyKey}>`;
                } else {
                    let readOnlyKey = (mode === 'edit' && col === tableHeaders[0]) ? 'readonly class="w-full bg-slate-100 border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-500"' : disabledAttr;
                    htmlForm += `<input type="text" id="input-${col}" value="${aman}" ${readOnlyKey}>`;
                }
                htmlForm += `</div>`;
            });

            body.innerHTML = htmlForm;
            if(mode === 'create' && currentSheet === 'Guru') muatAkunGuruRuangData();

			// Inisialisasi Quill Editor jika ada kolom isi_berita
			if(!isReadOnly && document.getElementById('quill-editor-isi_berita')) {
				const quill = new Quill('#quill-editor-isi_berita', {
					theme: 'snow',
					modules: {
						toolbar: [
							[{ 'header': [1, 2, 3, false] }],
							['bold', 'italic', 'underline', 'strike'],
							[{ 'color': [] }, { 'background': [] }],
							[{ 'align': [] }, { 'align': 'center' }, { 'align': 'right' }, { 'align': 'justify' }],
							[{ 'list': 'ordered' }, { 'list': 'bullet' }],
							['blockquote', 'link'],
							['clean']
						]
					},
					placeholder: 'Tulis isi berita di sini...'
				});

				/// Isi konten awal saat Edit
				const existingVal = document.getElementById('input-isi_berita').value || '';
				if(existingVal) quill.root.innerHTML = existingVal;

				// Sync nilai ke hidden input setiap kali konten berubah
				quill.on('text-change', () => {
					document.getElementById('input-isi_berita').value = quill.root.innerHTML;
				});

				// Pastikan nilai tersync saat pertama kali juga
				document.getElementById('input-isi_berita').value = quill.root.innerHTML;
			}
            
            if(!isReadOnly) {
                document.querySelectorAll('.file-uploader').forEach(el => {
                    el.addEventListener('change', async function(e) {
                        const col = el.id.replace('input-', '');
                        const info = document.getElementById('info-' + col);
                        const file = e.target.files[0];
                        delete pendingUnggah[col];
                        if(info) info.textContent = '';
                        if(!file) return;
                        try {
                            if(info) info.textContent = 'Memproses berkas...';
                            const siap = await siapkanBerkas(file, { png: col.includes('ikon'), bolehTautan: true });
                            pendingUnggah[col] = siap;
                            const l = document.getElementById('link-' + col); if(l) l.value = '';
                            if(info) info.textContent = '✓ Siap (' + siap.kb + ' KB). Akan diunggah ke Google Drive saat Anda klik Simpan.';
                        } catch(err) {
                            if(info) info.textContent = '';
                            alertError(err.message); e.target.value = '';
                        }
                    });
                });


                btnSave.onclick = () => saveCrudData(mode);
            }

            modal.classList.remove('hidden'); modal.classList.add('flex');
            setTimeout(() => { modal.classList.remove('opacity-0'); document.getElementById('crud-modal-content').classList.remove('scale-95'); }, 10);
        }

        // Ikon siap pakai untuk form Portal (disimpan sebagai gambar SVG di url_ikon)
        function pilihanIkonPortal(terpilih) {
            const daftar = ['📝','🧭','🧠','📚','⭐','🛡️','📋','💡','🎯','💬','❤️','🎓','🤝','🌐','📅','📊','🎥','📞'];
            return '<div class="flex flex-wrap gap-2 mb-2">' + daftar.map(e => {
                const url = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><text x="32" y="50" font-size="50" text-anchor="middle">' + e + '</text></svg>');
                return `<button type="button" data-ikon="${url}" onclick="pilihIkonPortal(this)" class="ikon-siap w-10 h-10 text-xl rounded-xl border border-slate-200 bg-white ${url === terpilih ? 'ring-2 ring-blue-600' : ''}">${e}</button>`;
            }).join('') + '</div>';
        }

        function pilihIkonPortal(btn) {
            delete pendingUnggah['url_ikon'];                       // batalkan berkas yang belum diunggah
            document.getElementById('hidden-url_ikon').value = btn.dataset.ikon;
            document.getElementById('input-url_ikon').value = '';
            document.getElementById('link-url_ikon').value = '';
            document.getElementById('info-url_ikon').textContent = '✓ Ikon dipilih. Klik Simpan.';
            document.querySelectorAll('.ikon-siap').forEach(b => b.classList.toggle('ring-2', b === btn));
            btn.classList.add('ring-blue-600');
        }

        async function saveCrudData(mode) {
            let submitData = {};
            tableHeaders.forEach(col => {
                // Kolom file memakai input tersembunyi "hidden-<kolom>"; kolom lain memakai "input-<kolom>".
                // Dibaca sesuai elemen yang ada, sehingga judul_foto / keterangan_foto (teks biasa) tidak keliru.
                const elHidden = document.getElementById(`hidden-${col}`);
                const el = elHidden || document.getElementById(`input-${col}`);
                submitData[col] = el ? el.value : '';
            });
            if(currentSheet === 'Guru' && mode === 'create' && !submitData.username) { alertError('Pilih akun guru dari daftar.'); return; }

            // Berkas baru diunggah ke Google Drive SEKARANG (saat Simpan), bukan saat dipilih.
            const diunggah = [];
            const kolomBaru = Object.keys(pendingUnggah);
            if(kolomBaru.length) {
                alertLoading('Mengunggah berkas lalu menyimpan...');
                for(const col of kolomBaru) {
                    const up = await unggahBerkas(pendingUnggah[col]);
                    if(!up.ok) { alertError(up.message); return; }     // formulir tetap terbuka, tidak ada data tersimpan
                    submitData[col] = up.url; diunggah.push(up.url);
                }
            }

            closeCrudModal();
            alertLoading("Menyimpan ke Database...");

            let finalAction = (mode === 'edit') ? 'update' : mode;
            let payload = { action: finalAction, sheet: currentSheet, data: submitData };
            if (finalAction === 'update') {
                payload.idField = tableHeaders[0];
                payload.idValue = currentEditId;
            }

            let tersimpan = false;
            try {
                let res = await fetch(GAS_API_URL, { method: "POST", body: JSON.stringify(payload) });
                let result = await res.json();
                if(result.status === "success") { tersimpan = true; pendingUnggah = {}; alertSuccess(result.message); loadTableData(currentSheet); }
                else { alertError(result.message); }
            } catch(e) { alertError("Gagal menghubungi server."); }
            // simpan gagal -> buang berkas yang barusan diunggah agar Drive tidak berantakan
            if(!tersimpan && diunggah.length) {
                fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify({ action: 'buang_berkas', urls: diunggah }) }).catch(() => {});
            }
        }
		
		async function formTanggapiSaran(idSaran) {
			const row = tableData.find(r => r[tableHeaders[0]] === idSaran);
			if(!row) return;
			let dataJson = {};
			try { dataJson = JSON.parse(row.data_json); } catch(e) {}

			const { value: tanggapan } = await Swal.fire({
				title: 'Beri Tanggapan Saran',
				html: `
					<div style="text-align:left;">
						<div style="background:#f8fafc;border-radius:0.75rem;padding:12px 16px;margin-bottom:14px;border:1px solid #e2e8f0;">
							<p style="font-size:0.65rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:6px;">Saran dari ${dataJson.nama_pengirim}</p>
							<p style="font-size:0.85rem;color:#475569;font-style:italic;">"${dataJson.isi_saran}"</p>
						</div>
						<label style="font-size:0.65rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;display:block;margin-bottom:6px;">Tanggapan Guru BK</label>
						<textarea id="input-tanggapan" rows="4"
							style="width:100%;background:#f8fafc;border:2px solid #e2e8f0;border-radius:0.875rem;padding:12px 16px;font-size:0.875rem;font-family:'Plus Jakarta Sans',sans-serif;outline:none;resize:none;box-sizing:border-box;"
							placeholder="Tulis tanggapan di sini...">${dataJson.tanggapan_guru || ''}</textarea>
					</div>
				`,
				showCancelButton: true,
				confirmButtonText: 'Simpan Tanggapan',
				cancelButtonText: 'Batal',
				confirmButtonColor: '#1e3a8a',
				cancelButtonColor: '#94a3b8',
				customClass: { popup: 'rounded-3xl' },
				focusConfirm: false,
				preConfirm: () => {
					const val = document.getElementById('input-tanggapan').value.trim();
					if(!val) { Swal.showValidationMessage('Tanggapan tidak boleh kosong!'); return false; }
					return val;
				}
			});

			if(tanggapan) {
				alertLoading('Menyimpan tanggapan...');
				const now = new Date().toISOString().split('T')[0];
				const dataJsonBaru = JSON.stringify({
					...dataJson,
					tanggapan_guru: tanggapan,
					id_guru: loggedInUser.username,
					nama_guru: loggedInUser.nama_lengkap,
					tanggal_tanggapan: now
				});

				try {
					const res = await fetch(GAS_API_URL, {
						method: 'POST',
						body: JSON.stringify({
							action: 'update',
							sheet: 'Saran',
							idField: tableHeaders[0],
							idValue: idSaran,
							data: {
								status: 'Ditanggapi',
								data_json: dataJsonBaru
							}
						})
					});
					const result = await res.json();
					if(result.status === 'success') {
						alertSuccess('Tanggapan berhasil disimpan!');
						loadTableData('Saran');
					} else { alertError(result.message); }
				} catch(e) { alertError('Gagal menyimpan tanggapan.'); }
			}
		}
		
		// ==========================================
		// FILTER + LOAD MORE UNTUK DASHBOARD GURU
		// ==========================================
		const loadMoreStateGuru = {
			data: [], filtered: [], halaman: 1, perHalaman: 5, renderFn: null
		};

		function inisialisasiFilterGuru(data, prefix, renderFn) {
			loadMoreStateGuru.data = data;
			loadMoreStateGuru.filtered = data;
			loadMoreStateGuru.halaman = 1;
			loadMoreStateGuru.renderFn = renderFn;
			renderDataGuru(prefix);
		}

		function setFilterStatusGuru(status, elBtn) {
			document.querySelectorAll('.lm-filter-btn').forEach(btn => {
				btn.classList.remove('bg-blue-900', 'text-white', 'border-blue-900');
				btn.classList.add('bg-slate-100', 'text-slate-500', 'border-slate-200');
			});
			elBtn.classList.remove('bg-slate-100', 'text-slate-500', 'border-slate-200');
			elBtn.classList.add('bg-blue-900', 'text-white', 'border-blue-900');

			const keyword = document.getElementById('lm-search')?.value.toLowerCase() || '';
			loadMoreStateGuru.filtered = loadMoreStateGuru.data.filter(item => {
				const matchStatus = status === 'Semua' || item.status === status;
				return matchStatus && getNamaPengirim(item).toLowerCase().includes(keyword);
			});
			loadMoreStateGuru.halaman = 1;
			
			// PERBAIKAN: Deteksi prefix ID secara dinamis sesuai menu yang aktif
			let prefix = 'guru-data';
			if (currentSheet === 'Laporan') prefix = 'guru-laporan';
			if (currentSheet === 'Saran') prefix = 'guru-saran';
			if (currentSheet === 'Izin') prefix = 'guru-izin';
			if (currentSheet === 'Booking') prefix = 'guru-booking';
			
			renderDataGuru(prefix);
		}

		function filterLayananGuru() {
			const keyword = document.getElementById('lm-search')?.value.toLowerCase() || '';
			const activeBtn = document.querySelector('.lm-filter-btn.bg-blue-900');
			const activeStatus = activeBtn ? activeBtn.innerText.trim() : 'Semua';
			loadMoreStateGuru.filtered = loadMoreStateGuru.data.filter(item => {
				const matchStatus = activeStatus === 'Semua' || item.status === activeStatus;
				return matchStatus && getNamaPengirim(item).toLowerCase().includes(keyword);
			});
			loadMoreStateGuru.halaman = 1;
			
			// PERBAIKAN: Deteksi prefix ID secara dinamis saat mengetik di kolom pencarian
			let prefix = 'guru-data';
			if (currentSheet === 'Laporan') prefix = 'guru-laporan';
			if (currentSheet === 'Saran') prefix = 'guru-saran';
			if (currentSheet === 'Izin') prefix = 'guru-izin';
			if (currentSheet === 'Booking') prefix = 'guru-booking';
			
			renderDataGuru(prefix);
		}

		function renderDataGuru(prefix) {
			const listEl = document.getElementById(`${prefix}-list`);
			const paginasiEl = document.getElementById(`${prefix}-paginasi`);
			if(!listEl) return;

			const { filtered, halaman, perHalaman, renderFn } = loadMoreStateGuru;
			const totalHalaman = Math.ceil(filtered.length / perHalaman);
			const start = (halaman - 1) * perHalaman;
			const slice = filtered.slice(start, start + perHalaman);

			if(filtered.length === 0) {
				listEl.innerHTML = `<p class="text-slate-400 text-sm text-center py-10 italic">Tidak ada data ditemukan.</p>`;
				if(paginasiEl) paginasiEl.innerHTML = '';
				return;
			}

			listEl.innerHTML = slice.map(renderFn).join('');

			if(paginasiEl) paginasiEl.innerHTML = renderPaginasi(
				halaman, totalHalaman, filtered.length, start,
				`gantiHalamanGuru`, prefix
			);
		}

		function gantiHalamanGuru(h, prefix) {
			loadMoreStateGuru.halaman = h;
			renderDataGuru(prefix);
			document.getElementById(`${prefix}-list`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
		}
		
		function renderItemLaporanGuru(row) {
			let dj = {};
			try { dj = JSON.parse(row.data_json); } catch(e) {}
			const rowId = row[tableHeaders[0]];

			const statusWarna = {
				'Masuk':    { badge: 'bg-blue-50 text-blue-600 border-blue-200',    strip: 'bg-blue-500' },
				'Diproses': { badge: 'bg-amber-50 text-amber-600 border-amber-200',  strip: 'bg-amber-400' },
				'Selesai':  { badge: 'bg-emerald-50 text-emerald-600 border-emerald-200', strip: 'bg-emerald-400' },
				'Ditolak':  { badge: 'bg-red-50 text-red-600 border-red-200',        strip: 'bg-red-500' },
			};
			const sw = statusWarna[row.status] || statusWarna['Masuk'];

			const namaPeran = getInfoPengguna(row.id_pengguna);

			return `
			<div class="bg-white rounded-[1.5rem] border border-slate-100 shadow-sm hover:shadow-md transition overflow-hidden">
				<div class="h-1.5 w-full ${sw.strip}"></div>
				<div class="p-6">

					<!-- Header -->
					<div class="flex items-start justify-between gap-4 mb-5">
						<div class="flex items-start gap-3 flex-1">
							<div class="w-11 h-11 rounded-2xl ${dj.is_anonim ? 'bg-slate-100' : 'bg-red-50'} flex items-center justify-center shrink-0 mt-0.5">
								<i class="ph-fill ${dj.is_anonim ? 'ph-user-slash text-slate-400' : 'ph-flag text-red-500'} text-xl"></i>
							</div>
							<div>
								<p class="font-extrabold text-slate-900 text-sm">${dj.judul_laporan || '-'}</p>
								<p class="text-slate-400 text-[10px] mt-0.5 font-bold flex items-center gap-1.5 flex-wrap">
									<span class="flex items-center gap-1"><i class="ph-bold ph-user text-blue-400"></i>
										${dj.is_anonim
											? '<span class="bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full text-[9px] font-bold">ANONIM</span>'
											: dj.nama_pelapor}
									</span>
									<span class="text-slate-200">·</span>
									<span>${namaPeran}</span>
									<span class="text-slate-200">·</span>
									<span class="flex items-center gap-1"><i class="ph-bold ph-calendar-blank text-blue-400"></i>${formatTanggal(row.tanggal_lapor)}</span>
								</p>
							</div>
						</div>
						<span class="shrink-0 text-[9px] font-bold uppercase tracking-wider px-3 py-1.5 rounded-full border ${sw.badge}">${row.status}</span>
					</div>

					<!-- Detail Kejadian -->
					<div class="bg-slate-50 rounded-2xl p-4 mb-4 grid grid-cols-2 md:grid-cols-4 gap-3">
						<div>
							<p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Terduga Pelaku</p>
							<p class="text-slate-800 text-xs font-bold">${dj.nama_pelaku || '-'}</p>
						</div>
						<div>
							<p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Lokasi</p>
							<p class="text-slate-800 text-xs font-bold">${dj.lokasi_kejadian || '-'}</p>
						</div>
						<div>
							<p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Tanggal</p>
							<p class="text-slate-800 text-xs font-bold">${formatTanggal(dj.tanggal_kejadian) || '-'}</p>
						</div>
						<div>
							<p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Jam</p>
							<p class="text-slate-800 text-xs font-bold">${dj.jam_kejadian || '-'}</p>
						</div>
					</div>

					<!-- Kronologi -->
					<div class="bg-slate-50 rounded-xl p-4 mb-4">
						<p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-2">Kronologi</p>
						<p class="text-slate-700 text-sm leading-relaxed italic">"${dj.isi_laporan || '-'}"</p>
					</div>

					<!-- Foto Bukti (Preview Langsung) -->
					${dj.url_bukti_foto ? `
					<div class="mb-4">
						<p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-2">Bukti Foto</p>
						<div class="relative rounded-2xl overflow-hidden border border-slate-200 cursor-pointer group"
							onclick="Swal.fire({imageUrl:'${fixDriveUrl(dj.url_bukti_foto)}',imageAlt:'Bukti Foto',title:'Bukti Foto Laporan',confirmButtonColor:'#1e3a8a',customClass:{popup:'rounded-3xl'}})">
							<img src="${fixDriveUrl(dj.url_bukti_foto)}"
								onerror="this.parentElement.innerHTML='<div class=\'p-4 text-center text-slate-400 text-xs\'>Gagal memuat foto</div>'"
								class="w-full max-h-48 object-cover group-hover:opacity-90 transition">
							<div class="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/20 transition flex items-center justify-center">
								<div class="opacity-0 group-hover:opacity-100 transition bg-white/90 px-3 py-1.5 rounded-full text-xs font-bold text-slate-700 flex items-center gap-1">
									<i class="ph-bold ph-magnifying-glass-plus"></i> Perbesar
								</div>
							</div>
						</div>
					</div>` : ''}

					<!-- Tanggapan & Catatan (jika sudah ada) -->
					${dj.tanggapan_guru ? `
					<div class="bg-emerald-50 border border-emerald-200 rounded-xl p-4 mb-4">
						<p class="text-[9px] font-bold text-emerald-600 uppercase tracking-widest mb-2 flex items-center gap-1">
							<i class="ph-fill ph-chat-circle-text"></i> Tanggapan
						</p>
						<p class="text-slate-700 text-xs leading-relaxed">${dj.tanggapan_guru}</p>
						${dj.catatan_guru ? `
						<div class="mt-3 pt-3 border-t border-emerald-200">
							<p class="text-[9px] font-bold text-emerald-600/70 uppercase tracking-widest mb-1">Catatan Tambahan</p>
							<p class="text-slate-600 text-xs leading-relaxed">${dj.catatan_guru}</p>
						</div>` : ''}
						<p class="text-emerald-500/70 text-[9px] mt-2 flex items-center gap-1">
							<i class="ph-bold ph-user"></i> ${dj.nama_guru}
							<span class="mx-1">·</span>
							<i class="ph-bold ph-calendar-check"></i> ${formatTanggal(dj.tanggal_tanggapan)}
						</p>
					</div>` : ''}

					<!-- Alasan Tolak -->
					${row.status === 'Ditolak' && dj.alasan_tolak ? `
					<div class="bg-red-50 border border-red-200 rounded-xl p-4 mb-4">
						<p class="text-[9px] font-bold text-red-600 uppercase tracking-widest mb-1.5 flex items-center gap-1">
							<i class="ph-fill ph-x-circle"></i> Alasan Penolakan
						</p>
						<p class="text-slate-700 text-xs leading-relaxed">${dj.alasan_tolak}</p>
					</div>` : ''}

					<!-- Tombol Aksi Guru -->
					<div class="flex items-center gap-2 pt-4 border-t border-slate-100 flex-wrap">
						${row.status === 'Masuk' ? `
						<button onclick="formTanggapiLaporan('${rowId}', 'Diproses')"
							class="flex items-center gap-2 bg-amber-500 text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-amber-600 hover:-translate-y-0.5 transition shadow-sm">
							<i class="ph-bold ph-magnifying-glass"></i> Proses
						</button>
						<button onclick="formTanggapiLaporan('${rowId}', 'Ditolak')"
							class="flex items-center gap-2 bg-red-100 text-red-600 px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-red-500 hover:text-white transition">
							<i class="ph-bold ph-x-circle"></i> Tolak
						</button>` : ''}

						${row.status === 'Diproses' ? `
						<button onclick="formTanggapiLaporan('${rowId}', 'Selesai')"
							class="flex items-center gap-2 bg-emerald-500 text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-emerald-600 hover:-translate-y-0.5 transition shadow-sm">
							<i class="ph-bold ph-check-circle"></i> Tandai Selesai
						</button>
						<button onclick="formTanggapiLaporan('${rowId}', 'edit')"
							class="flex items-center gap-2 bg-slate-100 text-slate-600 px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-slate-200 transition">
							<i class="ph-bold ph-pencil-simple"></i> Edit Tanggapan
						</button>` : ''}

						${row.status === 'Selesai' ? `
						<span class="flex items-center gap-1.5 text-emerald-500 text-xs font-bold bg-emerald-50 px-4 py-2.5 rounded-xl border border-emerald-200">
							<i class="ph-fill ph-check-circle"></i> Laporan Selesai
						</span>
						<button onclick="formTanggapiLaporan('${rowId}', 'edit')"
							class="flex items-center gap-2 bg-slate-100 text-slate-600 px-4 py-2.5 rounded-xl font-bold text-xs hover:bg-slate-200 transition">
							<i class="ph-bold ph-pencil-simple"></i> Edit
						</button>` : ''}

						<div class="ml-auto">
							<button onclick="hapusData('${rowId}')"
								class="w-9 h-9 bg-red-50 text-red-400 rounded-xl hover:bg-red-500 hover:text-white transition flex items-center justify-center" title="Hapus Laporan">
								<i class="ph-bold ph-trash text-sm"></i>
							</button>
						</div>
					</div>
				</div>
			</div>`;
		}

		async function formTanggapiLaporan(idLaporan, aksi) {
			const row = tableData.find(r => r[tableHeaders[0]] === idLaporan);
			if(!row) return;
			let dj = {};
			try { dj = JSON.parse(row.data_json); } catch(e) {}

			const judulMap = {
				'Diproses': '🔍 Proses Laporan',
				'Selesai':  '✅ Selesaikan Laporan',
				'Ditolak':  '❌ Tolak Laporan',
				'edit':     '✏️ Edit Tanggapan',
			};

			const { value: formValues } = await Swal.fire({
				title: judulMap[aksi] || 'Tanggapi Laporan',
				html: `
					<div style="text-align:left;display:flex;flex-direction:column;gap:12px;">
						<!-- Info laporan -->
						<div style="background:#f8fafc;border-radius:0.75rem;padding:12px 16px;border:1px solid #e2e8f0;">
							<p style="font-size:0.65rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:4px;">Laporan</p>
							<p style="font-size:0.875rem;font-weight:700;color:#0f172a;margin-bottom:2px;">${dj.judul_laporan}</p>
							<p style="font-size:0.75rem;color:#64748b;">Pelapor: ${dj.is_anonim ? '<em>Anonim</em>' : dj.nama_pelapor}</p>
						</div>

						${aksi === 'Ditolak' ? `
						<!-- Alasan Penolakan -->
						<div>
							<label style="font-size:0.65rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;display:block;margin-bottom:6px;">Alasan Penolakan <span style="color:#ef4444;">*</span></label>
							<textarea id="input-alasan" rows="3"
								style="width:100%;background:#f8fafc;border:2px solid #e2e8f0;border-radius:0.875rem;padding:12px 16px;font-size:0.875rem;font-family:'Plus Jakarta Sans',sans-serif;outline:none;resize:none;box-sizing:border-box;"
								placeholder="Jelaskan alasan penolakan laporan ini...">${dj.alasan_tolak || ''}</textarea>
						</div>` : `
						<!-- Tanggapan -->
						<div>
							<label style="font-size:0.65rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;display:block;margin-bottom:6px;">Tanggapan untuk Pelapor <span style="color:#ef4444;">*</span></label>
							<textarea id="input-tanggapan" rows="4"
								style="width:100%;background:#f8fafc;border:2px solid #e2e8f0;border-radius:0.875rem;padding:12px 16px;font-size:0.875rem;font-family:'Plus Jakarta Sans',sans-serif;outline:none;resize:none;box-sizing:border-box;"
								placeholder="Tulis tanggapan yang akan terlihat oleh pelapor...">${dj.tanggapan_guru || ''}</textarea>
						</div>
						<!-- Catatan Tambahan -->
						<div>
							<label style="font-size:0.65rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;display:block;margin-bottom:6px;">Catatan Tambahan <span style="font-size:0.6rem;color:#cbd5e1;">(opsional, terlihat pelapor)</span></label>
							<textarea id="input-catatan" rows="3"
								style="width:100%;background:#f8fafc;border:2px solid #e2e8f0;border-radius:0.875rem;padding:12px 16px;font-size:0.875rem;font-family:'Plus Jakarta Sans',sans-serif;outline:none;resize:none;box-sizing:border-box;"
								placeholder="Catatan tambahan, langkah tindak lanjut, dll...">${dj.catatan_guru || ''}</textarea>
						</div>`}
					</div>
				`,
				showCancelButton: true,
				confirmButtonText: aksi === 'Ditolak' ? 'Tolak Laporan' : aksi === 'Selesai' ? 'Selesaikan' : aksi === 'edit' ? 'Simpan' : 'Proses',
				cancelButtonText: 'Batal',
				confirmButtonColor: aksi === 'Ditolak' ? '#ef4444' : '#1e3a8a',
				cancelButtonColor: '#94a3b8',
				customClass: { popup: 'rounded-3xl' },
				focusConfirm: false,
				preConfirm: () => {
					if(aksi === 'Ditolak') {
						const alasan = document.getElementById('input-alasan').value.trim();
						if(!alasan) { Swal.showValidationMessage('Alasan penolakan wajib diisi!'); return false; }
						return { alasan };
					} else {
						const tanggapan = document.getElementById('input-tanggapan').value.trim();
						const catatan = document.getElementById('input-catatan').value.trim();
						if(!tanggapan) { Swal.showValidationMessage('Tanggapan wajib diisi!'); return false; }
						return { tanggapan, catatan };
					}
				}
			});

			if(formValues) {
				alertLoading('Menyimpan...');
				const now = new Date().toISOString().split('T')[0];
				let statusBaru = aksi === 'edit' ? row.status : aksi;

				let djBaru;
				if(aksi === 'Ditolak') {
					djBaru = JSON.stringify({ ...dj, alasan_tolak: formValues.alasan, id_guru: loggedInUser.username, nama_guru: loggedInUser.nama_lengkap, tanggal_tanggapan: now });
				} else {
					djBaru = JSON.stringify({ ...dj, tanggapan_guru: formValues.tanggapan, catatan_guru: formValues.catatan, alasan_tolak: '', id_guru: loggedInUser.username, nama_guru: loggedInUser.nama_lengkap, tanggal_tanggapan: now });
				}

				try {
					const res = await fetch(GAS_API_URL, {
						method: 'POST',
						body: JSON.stringify({
							action: 'update',
							sheet: 'Laporan',
							idField: tableHeaders[0],
							idValue: idLaporan,
							data: { status: statusBaru, data_json: djBaru }
						})
					});
					const result = await res.json();
					if(result.status === 'success') {
						Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Berhasil disimpan!', showConfirmButton: false, timer: 2000, customClass: { popup: 'rounded-2xl' } });
						loadTableData('Laporan');
					} else { alertError(result.message); }
				} catch(e) { alertError('Gagal menyimpan.'); }
			}
		}

		function renderItemSaranGuru(row) {
			let dataJson = {};
			try { dataJson = JSON.parse(row.data_json); } catch(e) {}
			const rowId = row[tableHeaders[0]];
			const statusWarna = {
				'Masuk': 'bg-amber-500/10 text-amber-600 border-amber-200',
				'Ditanggapi': 'bg-emerald-500/10 text-emerald-600 border-emerald-200',
			};
			const sw = statusWarna[row.status] || 'bg-slate-100 text-slate-500 border-slate-200';
			return `
			<div class="bg-white rounded-[1.5rem] border border-slate-100 shadow-sm hover:shadow-md transition overflow-hidden">
				<div class="h-1 w-full ${row.status === 'Ditanggapi' ? 'bg-emerald-400' : 'bg-amber-400'}"></div>
				<div class="p-6">
					<div class="flex items-start justify-between gap-4 mb-4">
						<div class="flex items-center gap-3">
							<div class="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center shrink-0">
								<i class="ph-fill ph-lightbulb text-amber-500 text-xl"></i>
							</div>
							<div>
								<p class="font-extrabold text-slate-900 text-sm">${dataJson.nama_pengirim || '-'}</p>
								<p class="text-[10px] text-slate-400 font-bold flex items-center gap-1 mt-0.5">
									<i class="ph-bold ph-calendar-blank text-blue-400"></i> ${formatTanggal(row.tanggal_kirim)}
									<span class="mx-1">·</span> ${getInfoPengguna(row.id_pengguna)}
								</p>
							</div>
						</div>
						<span class="shrink-0 text-[9px] font-bold uppercase tracking-wider px-3 py-1.5 rounded-full border ${sw}">${row.status}</span>
					</div>
					<div class="bg-slate-50 rounded-xl p-4 mb-4">
						<p class="text-slate-700 text-sm leading-relaxed italic">"${dataJson.isi_saran || '-'}"</p>
					</div>
					${dataJson.tanggapan_guru ? `
					<div class="bg-emerald-50 border border-emerald-100 rounded-xl p-4 mb-4">
						<p class="text-[10px] font-bold text-emerald-600 uppercase tracking-widest mb-1.5 flex items-center gap-1">
							<i class="ph-fill ph-chalkboard-teacher"></i> Tanggapan Guru BK
						</p>
						<p class="text-slate-700 text-sm leading-relaxed">${dataJson.tanggapan_guru}</p>
						<p class="text-emerald-500/70 text-[9px] mt-2 flex items-center gap-1">
							<i class="ph-bold ph-user"></i> ${dataJson.nama_guru}
							<span class="mx-1">·</span>
							<i class="ph-bold ph-calendar-check"></i> ${formatTanggal(dataJson.tanggal_tanggapan)}
						</p>
					</div>` : ''}
					<div class="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
						${row.status === 'Masuk' ? `
						<button onclick="formTanggapiSaran('${rowId}')"
							class="flex items-center gap-2 bg-blue-600 text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-blue-700 hover:-translate-y-0.5 transition shadow-sm">
							<i class="ph-bold ph-chat-circle-text"></i> Beri Tanggapan
						</button>` : `
						<button onclick="formTanggapiSaran('${rowId}')"
							class="flex items-center gap-2 bg-slate-100 text-slate-600 px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-slate-200 transition">
							<i class="ph-bold ph-pencil-simple"></i> Edit Tanggapan
						</button>`}
						<button onclick="hapusData('${rowId}')"
							class="w-9 h-9 bg-red-50 text-red-400 rounded-xl hover:bg-red-500 hover:text-white transition flex items-center justify-center">
							<i class="ph-bold ph-trash text-sm"></i>
						</button>
					</div>
				</div>
			</div>`;
		}

        function hapusData(idValue) {
            Swal.fire({
                title: 'Hapus Data ini?', text: "Data tidak bisa dikembalikan setelah dihapus.", icon: 'warning', showCancelButton: true,
                confirmButtonColor: '#ef4444', cancelButtonColor: '#94a3b8', confirmButtonText: 'Ya, Hapus'
            }).then(async (result) => {
                if (result.isConfirmed) {
                    alertLoading("Menghapus Data...");
                    try {
                        let res = await fetch(GAS_API_URL, { method: "POST", body: JSON.stringify({ action: "delete", sheet: currentSheet, idField: tableHeaders[0], idValue: idValue }) });
                        let resultJson = await res.json();
                        if(resultJson.status === "success") { alertSuccess(resultJson.message); loadTableData(currentSheet); } 
                        else { alertError(resultJson.message); }
                    } catch(e) { alertError("Sistem gagal menghapus data."); }
                }
            });
        }
		
		// ==========================================
		// SISTEM PENGGUNA DASHBOARD GURU
		// ==========================================
		const statePengguna = {
			data: [], filtered: [], halaman: 1, perHalaman: 15
		};

		function inisialisasiPengguna(data) {
			statePengguna.data = data;
			statePengguna.filtered = data;
			statePengguna.halaman = 1;
			renderKartuPengguna();
		}

		function setFilterPengguna(filter, elBtn) {
			document.querySelectorAll('.pengguna-filter-btn').forEach(btn => {
				btn.classList.remove('bg-blue-900', 'text-white', 'border-blue-900');
				btn.classList.add('bg-slate-100', 'text-slate-500', 'border-slate-200');
			});
			elBtn.classList.remove('bg-slate-100', 'text-slate-500', 'border-slate-200');
			elBtn.classList.add('bg-blue-900', 'text-white', 'border-blue-900');

			const keyword = document.getElementById('pengguna-search')?.value.toLowerCase() || '';
			statePengguna.filtered = statePengguna.data.filter(item => {
				let dj = {};
				try { dj = JSON.parse(item.data_json); } catch(e) {}
				const nama = (dj.nama || '').toLowerCase();
				const username = (item.username || '').toLowerCase();
				const matchSearch = nama.includes(keyword) || username.includes(keyword);

				if(filter === 'Semua')     return matchSearch;
				if(filter === 'Aktif')     return item.status === 'Aktif' && matchSearch;
				if(filter === 'Nonaktif')  return item.status === 'Nonaktif' && matchSearch;
				if(filter === 'Siswa')     return dj.status === 'Siswa' && matchSearch;
				if(filter === 'Orang Tua') return dj.status === 'Orang Tua' && matchSearch;
				if(filter === 'Umum')      return dj.status === 'Umum' && matchSearch;
				return matchSearch;
			});
			statePengguna.halaman = 1;
			renderKartuPengguna();
		}

		function filterPengguna() {
			const keyword = document.getElementById('pengguna-search')?.value.toLowerCase() || '';
			const activeBtn = document.querySelector('.pengguna-filter-btn.bg-blue-900');
			const activeFilter = activeBtn ? activeBtn.innerText.trim() : 'Semua';
			setFilterPengguna(activeFilter, activeBtn || document.querySelector('.pengguna-filter-btn'));
		}

		function gantiHalamanPengguna(h) {
			statePengguna.halaman = h;
			renderKartuPengguna();
			document.getElementById('pengguna-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
		}

		function renderKartuPengguna() {
			const listEl = document.getElementById('pengguna-list');
			const paginasiEl = document.getElementById('pengguna-paginasi');
			if(!listEl) return;

			const { filtered, halaman, perHalaman } = statePengguna;
			const totalHalaman = Math.ceil(filtered.length / perHalaman);
			const start = (halaman - 1) * perHalaman;
			const slice = filtered.slice(start, start + perHalaman);

			if(filtered.length === 0) {
				listEl.innerHTML = `<div class="col-span-2 text-center py-16 text-slate-400 italic text-sm">Tidak ada data ditemukan.</div>`;
				if(paginasiEl) paginasiEl.innerHTML = '';
				return;
			}

			listEl.className = 'bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden';
			const aman = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
			listEl.innerHTML = slice.map(row => {
				let dj = {};
				try { dj = JSON.parse(row.data_json) || {}; } catch(e) {}
				const isAktif = row.status === 'Aktif';
				const id = aman(row.id_pengguna);
				const ortu = dj.status === 'Orang Tua' || String(row.id_pengguna).startsWith('ORT-');
				const rinci = [['No. HP', dj.no_hp], ['Terdaftar', formatTanggal(row.tanggal_daftar)], ['Kelas', dj.kelas], ['Nama Siswa', dj.nama_siswa], ['Alamat', dj.alamat]]
					.filter(x => x[1]).map(x => `<p><span class="text-slate-400">${x[0]}:</span> <b>${aman(x[1])}</b></p>`).join('');
				const tombol = 'w-8 h-8 shrink-0 rounded-lg flex items-center justify-center';
				return `
				<div class="flex items-start gap-2 px-3 py-2">
					<details class="flex-1 min-w-0">
						<summary class="cursor-pointer list-none">
							<p class="font-extrabold text-slate-800 text-xs truncate"><span class="inline-block w-2 h-2 rounded-full mr-1.5 ${isAktif ? 'bg-emerald-500' : 'bg-amber-500'}"></span>${aman(dj.nama || '-')}</p>
							<p class="text-[11px] text-slate-500 truncate">@${aman(row.username)} · ${aman(dj.status || '-')}${dj.kelas ? ' · ' + aman(dj.kelas) : ''} · ${isAktif ? 'Aktif' : 'Nonaktif'} ▾</p>
						</summary>
						<div class="text-[11px] text-slate-700 bg-slate-50 rounded-lg p-2 mt-1 break-words">${rinci}</div>
					</details>
					<button onclick="toggleStatusPengguna('${id}', '${isAktif ? 'Nonaktif' : 'Aktif'}')" title="${isAktif ? 'Nonaktifkan' : 'Aktifkan'}" class="${tombol} ${isAktif ? 'bg-amber-50 text-amber-600' : 'bg-emerald-50 text-emerald-600'}"><i class="ph-bold ${isAktif ? 'ph-prohibit' : 'ph-check-circle'}"></i></button>
					${ortu ? `<button onclick="resetPinOrtu('${id}')" title="Reset PIN" class="${tombol} bg-blue-50 text-blue-600"><i class="ph-bold ph-key"></i></button>` : ''}
					<button onclick="hapusData('${id}')" title="Hapus" class="${tombol} bg-red-50 text-red-500"><i class="ph-bold ph-trash"></i></button>
				</div>`;
			}).join('');

			// Paginasi — gunakan fungsi renderPaginasi yang sudah ada
			if(paginasiEl) {
				if(totalHalaman <= 1) {
					paginasiEl.innerHTML = `
					<p class="text-[10px] font-bold text-slate-400 text-center">
						Menampilkan ${filtered.length} data
					</p>`;
				} else {
					const akhir = Math.min(start + perHalaman, filtered.length);
					let pages = [];
					if(totalHalaman <= 5) {
						for(let i = 1; i <= totalHalaman; i++) pages.push(i);
					} else {
						pages = [1];
						if(halaman > 3) pages.push('...');
						for(let i = Math.max(2, halaman-1); i <= Math.min(totalHalaman-1, halaman+1); i++) pages.push(i);
						if(halaman < totalHalaman-2) pages.push('...');
						pages.push(totalHalaman);
					}

					const tombol = pages.map(p => {
						if(p === '...') return `<span class="w-9 h-9 flex items-center justify-center text-slate-400 text-xs font-bold">…</span>`;
						return `<button onclick="gantiHalamanPengguna(${p})"
							class="w-9 h-9 rounded-xl text-xs font-extrabold transition
							${p === halaman ? 'bg-blue-900 text-white shadow-lg' : 'bg-slate-100 text-slate-500 hover:bg-blue-50 hover:text-blue-700'}">
							${p}
						</button>`;
					}).join('');

					paginasiEl.innerHTML = `
					<div class="flex items-center justify-center gap-1.5 flex-wrap">
						<button onclick="gantiHalamanPengguna(${halaman-1})" ${halaman===1?'disabled':''}
							class="w-9 h-9 rounded-xl text-xs font-extrabold transition ${halaman===1?'bg-slate-100 text-slate-300 cursor-not-allowed':'bg-slate-100 text-slate-500 hover:bg-blue-50 hover:text-blue-700'}">«</button>
						${tombol}
						<button onclick="gantiHalamanPengguna(${halaman+1})" ${halaman===totalHalaman?'disabled':''}
							class="w-9 h-9 rounded-xl text-xs font-extrabold transition ${halaman===totalHalaman?'bg-slate-100 text-slate-300 cursor-not-allowed':'bg-slate-100 text-slate-500 hover:bg-blue-50 hover:text-blue-700'}">»</button>
					</div>
					<p class="text-[10px] font-bold text-slate-400 text-center mt-2">
						Menampilkan ${start+1}–${akhir} dari ${filtered.length} data
					</p>`;
				}
			}
		}

		async function toggleStatusPengguna(idPengguna, statusBaru) {
			const label = statusBaru === 'Aktif' ? 'mengaktifkan' : 'menonaktifkan';
			const konfirmasi = await Swal.fire({
				title: `${statusBaru === 'Aktif' ? 'Aktifkan' : 'Nonaktifkan'} Akun?`,
				html: `<p style="color:#64748b;font-size:0.9rem;">Apakah kamu yakin ingin ${label} akun ini?</p>`,
				icon: 'question',
				showCancelButton: true,
				confirmButtonText: 'Ya, Lanjutkan',
				cancelButtonText: 'Batal',
				confirmButtonColor: statusBaru === 'Aktif' ? '#10b981' : '#f59e0b',
				cancelButtonColor: '#94a3b8',
				customClass: { popup: 'rounded-3xl' }
			});

			if(!konfirmasi.isConfirmed) return;

			alertLoading(`${statusBaru === 'Aktif' ? 'Mengaktifkan' : 'Menonaktifkan'} akun...`);
			try {
				const res = await fetch(GAS_API_URL, {
					method: 'POST',
					body: JSON.stringify({
						action: 'update',
						sheet: 'Pengguna',
						idField: 'id_pengguna',
						idValue: idPengguna,
						data: { status: statusBaru }
					})
				});
				const result = await res.json();
				if(result.status === 'success') {
					Swal.fire({
						toast: true,
						position: 'top-end',
						icon: 'success',
						title: `Akun berhasil di${statusBaru === 'Aktif' ? 'aktifkan' : 'nonaktifkan'}!`,
						showConfirmButton: false,
						timer: 2000,
						customClass: { popup: 'rounded-2xl' }
					});
					loadTableData('Pengguna');
				} else { alertError(result.message); }
			} catch(e) { alertError('Gagal memperbarui status akun.'); }
		}

        // ==========================================
        // UTILITAS IFRAME
        // ==========================================
        // Tandai alamat aplikasi SUPERAPP yang dibuka dari Portal (agar tombol "Tanggal cetak" disembunyikan)
        function tandaiPortal(url) {
            try {
                const u = new URL(url, location.href);
                if (u.origin !== location.origin && !(u.protocol === 'file:' && location.protocol === 'file:')) return url;
                u.searchParams.set('dari', 'portal');
                return u.href;
            } catch (e) { return url; }
        }

        function openIframe(url, nama) {
			const m = document.getElementById("iframe-modal");
			document.getElementById("iframe-loader").classList.remove("hidden");
			document.getElementById("iframe-title").innerText = nama || "Membuka Aplikasi...";
			if(url.includes("youtube.com/watch?v=")) url = url.replace("watch?v=", "embed/");
			// Konversi URL Drive ke format preview agar bisa tampil di iframe
			if(url.includes("drive.google.com/file/d/")) {
				let fileId = url.match(/\/d\/(.*?)(\/|$)/);
				if(fileId) url = `https://drive.google.com/file/d/${fileId[1]}/preview`;
			}
			document.getElementById("app-iframe").src = tandaiPortal(url);
			
			m.classList.remove('hidden'); m.classList.add('flex');
			setTimeout(() => m.classList.remove('opacity-0'), 10);
		}
        function closeIframe() {
            const m = document.getElementById("iframe-modal");
            m.classList.add('opacity-0');
            setTimeout(() => { m.classList.add('hidden'); m.classList.remove('flex'); document.getElementById("app-iframe").src = ""; }, 300);
        }
		
		// ==========================================
		// GALERI AUTO-SLIDE BERANDA
		// ==========================================
		let galeriSlideIndex = 0;
		let galeriSlideTimer = null;
		let galeriDragStart = 0;
		let galeriDragging = false;
		let galeriTotal = 0;

		function renderBerandaGaleri(data) {
			const track = document.getElementById("galeri-track");
			const dots = document.getElementById("galeri-dots");
			if(!track || !dots || data.length === 0) return;

			galeriTotal = data.length;

			// Foto mengalir terus
			track.innerHTML = data.map(item => `
				<button type="button" class="alir-foto" onclick="Swal.fire({imageUrl:'${fixDriveUrl(item.url_foto)}',imageAlt:'${item.judul_foto}',title:'${item.judul_foto}',text:'${item.keterangan_foto}',confirmButtonColor:'#1e3a8a',customClass:{popup:'rounded-3xl'}})">
					<img src="${fixDriveUrl(item.url_foto)}" alt="${item.judul_foto}">
					<span>${item.judul_foto}</span>
				</button>`).join('');
			dots.innerHTML = '';
			alirkan(track, data.length, 240);
		}

		function goGaleriSlide(idx) {
			const track = document.getElementById("galeri-track");
			const slides = track.querySelectorAll('.galeri-slide');
			if(!slides.length) return;
			galeriSlideIndex = idx;
			track.style.transform = `translateX(-${idx * 100}%)`;

			document.querySelectorAll('[id^="gdot-"]').forEach((d, i) => {
				d.className = `transition-all duration-300 rounded-full ${i === idx ? 'w-6 h-2.5 bg-blue-600' : 'w-2.5 h-2.5 bg-slate-300'}`;
			});
		}

		function initGaleriSlide(totalSlides) {
			const outer = document.getElementById("galeri-slide-outer");
			if(!outer) return;

			clearInterval(galeriSlideTimer);
			galeriSlideTimer = setInterval(() => {
				galeriSlideIndex = (galeriSlideIndex + 1) % totalSlides;
				goGaleriSlide(galeriSlideIndex);
			}, 3000);

			// Drag/Swipe
			outer.addEventListener('mousedown', e => { galeriDragStart = e.clientX; galeriDragging = true; });
			outer.addEventListener('mousemove', e => { if(!galeriDragging) return; });
			outer.addEventListener('mouseup', e => {
				if(!galeriDragging) return;
				galeriDragging = false;
				const diff = galeriDragStart - e.clientX;
				if(Math.abs(diff) > 50) {
					galeriSlideIndex = diff > 0
						? Math.min(galeriSlideIndex + 1, totalSlides - 1)
						: Math.max(galeriSlideIndex - 1, 0);
					goGaleriSlide(galeriSlideIndex);
				}
			});
			outer.addEventListener('touchstart', e => { galeriDragStart = e.touches[0].clientX; }, { passive: true });
			outer.addEventListener('touchend', e => {
				const diff = galeriDragStart - e.changedTouches[0].clientX;
				if(Math.abs(diff) > 40) {
					galeriSlideIndex = diff > 0
						? Math.min(galeriSlideIndex + 1, totalSlides - 1)
						: Math.max(galeriSlideIndex - 1, 0);
					goGaleriSlide(galeriSlideIndex);
				}
			}, { passive: true });
		}

		// ==========================================
		// 3 VIDEO TERBARU BERANDA
		// ==========================================
		function renderBerandaVideo(data) {
			const el = document.getElementById("beranda-video");
			if(!el) return;
			const tiga = data.slice(0, 4);
			el.innerHTML = tiga.map(v => {
				let vidId = '';
				if(v.url_youtube.includes('v=')) {
					vidId = v.url_youtube.split('v=')[1].split('&')[0];
				} else if(v.url_youtube.includes('youtu.be/')) {
					vidId = v.url_youtube.split('youtu.be/')[1].split('?')[0];
				}
				return `
				<div class="glass-card bg-white rounded-[2rem] overflow-hidden shadow-sm hover:shadow-xl transition border border-slate-100 group">
					<div class="relative w-full rounded-t-[2rem] overflow-hidden" style="padding-top:56.25%;">
						<iframe
							src="https://www.youtube.com/embed/${vidId}?rel=0&modestbranding=1"
							class="absolute top-0 left-0 w-full h-full"
							frameborder="0"
							allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
							allowfullscreen loading="lazy">
						</iframe>
					</div>
					<div class="p-5 border-t border-slate-100">
						<div class="flex items-start gap-3">
							<div class="w-8 h-8 bg-red-50 rounded-xl flex items-center justify-center shrink-0 mt-0.5">
								<i class="ph-fill ph-youtube-logo text-red-500 text-base"></i>
							</div>
							<div>
								<h5 class="font-bold text-slate-900 text-sm line-clamp-2 leading-snug group-hover:text-blue-600 transition">${v.judul_video}</h5>
								${v.deskripsi ? `<p class="text-slate-400 text-xs mt-1 line-clamp-1 leading-relaxed">${v.deskripsi}</p>` : ''}
								<p class="text-[10px] font-bold text-slate-300 uppercase tracking-widest mt-2">${v.ditambahkan_oleh || ''}</p>
							</div>
						</div>
					</div>
				</div>`;
			}).join('');
		}
		
		function renderStatusDaftar() { /* pendaftaran hanya untuk orang tua: tidak ada pilihan status lagi */ }
		
		function renderPreviewLayanan() {
			const data = [
				{ icon: 'ph-flag',           label: 'Lapor',      warna: 'from-red-500 to-rose-600' },
				{ icon: 'ph-chats',          label: 'Konsultasi', warna: 'from-blue-500 to-blue-600' },
				{ icon: 'ph-calendar-check', label: 'Booking',    warna: 'from-emerald-500 to-emerald-600' },
				{ icon: 'ph-lightbulb',      label: 'Saran',      warna: 'from-amber-500 to-amber-600' },
				{ icon: 'ph-door-open',      label: 'Izin',       warna: 'from-violet-500 to-violet-600' },
			];
			document.getElementById('preview-layanan').innerHTML = data.map(l => `
				<div class="bg-white/10 backdrop-blur border border-white/15 rounded-2xl p-4 flex flex-col items-center gap-2 hover:bg-white/15 transition">
					<div class="w-10 h-10 rounded-xl bg-gradient-to-br ${l.warna} flex items-center justify-center shadow-lg">
						<i class="ph-fill ${l.icon} text-white text-lg"></i>
					</div>
					<p class="text-white text-xs font-bold">${l.label}</p>
				</div>`).join('');
		}

		function renderKartuLayananDashboard() {
			const data = [
				{ id: 'lapor',      icon: 'ph-flag',           label: 'Lapor',         deskripsi: 'Laporkan perundungan atau masalah lainnya', warna: 'from-red-500 to-rose-600',        shadow: 'shadow-red-500/20' },
				{ id: 'konsultasi', icon: 'ph-chats',          label: 'Konsultasi',    deskripsi: 'Chat langsung dengan Guru BK',              warna: 'from-blue-500 to-blue-600',       shadow: 'shadow-blue-500/20' },
				{ id: 'booking',    icon: 'ph-calendar-check', label: 'Booking Jadwal',deskripsi: 'Pesan jadwal konseling tatap muka',         warna: 'from-emerald-500 to-emerald-600', shadow: 'shadow-emerald-500/20' },
				{ id: 'saran',      icon: 'ph-lightbulb',      label: 'Kotak Saran',   deskripsi: 'Sampaikan saran untuk sekolah',             warna: 'from-amber-500 to-amber-600',     shadow: 'shadow-amber-500/20' },
				{ id: 'izin',       icon: 'ph-door-open',      label: 'Izin',          deskripsi: 'Ajukan izin sakit atau tidak hadir',        warna: 'from-violet-500 to-violet-600',   shadow: 'shadow-violet-500/20' },
			];
			document.getElementById('grid-layanan-dashboard').innerHTML = data.map(l => `
				<button type="button" class="ds-kartu ds-${l.id}" onclick="navigasiLayanan('layanan-${l.id}')">
					<span class="ds-ikon"><i class="ph-fill ${l.icon}"></i></span>
					<b>${l.label}</b><small>${l.deskripsi}</small>
				</button>`).join('');
		}
		
		// ==========================================
		// VARIABEL SESI PENGGUNA LAYANAN BK
		// ==========================================
		let penggunaLogin = null;
		let dataPengguna = [];
		let captchaJawaban = { login: 0, register: 0 };

		// ==========================================
		// NAVIGASI INTERNAL LAYANAN BK
		// ==========================================
		function navigasiLayanan(targetId) {
			document.querySelectorAll('.layanan-sub').forEach(el => el.classList.add('hidden'));
			document.getElementById(targetId).classList.remove('hidden');
			window.scrollTo({ top: 0, behavior: 'smooth' });

			// Inisialisasi halaman layanan saat dibuka
			if(targetId === 'layanan-saran') bukaLayananSaran();
			if(targetId === 'layanan-lapor') bukaLayananLapor();
			if(targetId === 'layanan-konsultasi') bukaLayananKonsultasi();
			if(targetId === 'layanan-izin') bukaLayananIzin();
			if(targetId === 'layanan-booking') bukaLayananBooking();
		}

		// ==========================================
		// CAPTCHA MATEMATIKA SEDERHANA
		// ==========================================
		function buatCaptcha(tipe) {
			const a = Math.floor(Math.random() * 10) + 1;
			const b = Math.floor(Math.random() * 10) + 1;
			const ops = ['+', '-', 'x'];
			const op = ops[Math.floor(Math.random() * ops.length)];
			let jawaban;
			if(op === '+') jawaban = a + b;
			else if(op === '-') jawaban = a - b;
			else jawaban = a * b;
			captchaJawaban[tipe] = jawaban;
			document.getElementById(`captcha-soal-${tipe}`).innerText = `${a} ${op} ${b} = ?`;
		}

		function cekCaptchaPerlu() {
			return !localStorage.getItem('sobatbk_captcha_verified');
		}

		function tandaiCaptchaSelesai() {
			localStorage.setItem('sobatbk_captcha_verified', '1');
		}

		// ==========================================
		// PILIH STATUS DAFTAR (SISWA/ORTU/UMUM)
		// ==========================================
		function pilihStatusDaftar(status) {
			// Reset semua tombol
			document.querySelectorAll('.status-daftar-btn').forEach(btn => {
				btn.classList.remove('border-blue-500', 'bg-blue-50', 'text-blue-700');
				btn.classList.add('border-slate-200', 'text-slate-500');
			});

			// Aktifkan tombol terpilih
			const btnId = `status-btn-${status.replace(' ', '-')}`;
			const btn = document.getElementById(btnId);
			if(btn) {
				btn.classList.remove('border-slate-200', 'text-slate-500');
				btn.classList.add('border-blue-500', 'bg-blue-50', 'text-blue-700');
			}

			// Sembunyikan semua field dinamis dulu
			['reg-field-kelas', 'reg-field-nama-siswa', 'reg-field-alamat'].forEach(id => {
				document.getElementById(id).classList.add('hidden');
			});

			// Tampilkan field sesuai status
			if(status === 'Siswa') {
				document.getElementById('reg-field-kelas').classList.remove('hidden');
			} else if(status === 'Orang Tua') {
				document.getElementById('reg-field-kelas').classList.remove('hidden');
				document.getElementById('reg-field-nama-siswa').classList.remove('hidden');
			} else if(status === 'Umum') {
				document.getElementById('reg-field-alamat').classList.remove('hidden');
			}

			// Tampilkan CAPTCHA jika perlu
			if(cekCaptchaPerlu()) {
				document.getElementById('captcha-box-register').classList.remove('hidden');
				buatCaptcha('register');
			}
		}

		// ==========================================
		// PROSES REGISTER
		// ==========================================
		async function prosesRegister() {
			const nisn = document.getElementById('reg-username').value.trim();
			const nama = document.getElementById('reg-nama').value.trim();
			const nohp = document.getElementById('reg-nohp').value.trim();
			const hubungan = document.getElementById('reg-hubungan')?.value || 'Orang Tua';

			if(!nisn || !nama || !nohp) { alertError('NISN anak, nama, dan nomor HP wajib diisi!'); return; }
			if(!/^\d{5,20}$/.test(nisn)) { alertError('NISN hanya berisi angka.'); return; }
			if(nohp.replace(/\D/g, '').length < 10) { alertError('Nomor HP tidak valid!'); return; }

			// CAPTCHA (sekali per perangkat)
			if(cekCaptchaPerlu()) {
				const box = document.getElementById('captcha-box-register');
				if(box.classList.contains('hidden')) {
					box.classList.remove('hidden'); buatCaptcha('register');
					alertError('Selesaikan verifikasi CAPTCHA terlebih dahulu!'); return;
				}
				const jawabUser = parseInt(document.getElementById('captcha-jawab-register').value);
				if(isNaN(jawabUser) || jawabUser !== captchaJawaban['register']) {
					alertError('Jawaban CAPTCHA salah! Coba lagi.'); buatCaptcha('register'); return;
				}
			}

			alertLoading('Mendaftarkan akun...');
			try {
				const res = await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify({ action: 'register', username: nisn, nama, no_hp: nohp, hubungan }) });
				const result = await res.json();
				if(result.status === 'success') {
					tandaiCaptchaSelesai();
					['reg-username','reg-nama','reg-nohp'].forEach(id => document.getElementById(id).value = '');
					Swal.fire({
						icon: result.aktif ? 'success' : 'info',
						title: result.aktif ? 'Akun Aktif' : 'Menunggu Verifikasi',
						html: `<p style="color:#64748b;font-size:0.9rem;line-height:1.7;">${result.message}</p>` +
							(result.nama_siswa ? `<p style="margin-top:8px;font-size:0.8rem;color:#1e3a8a;font-weight:700;">Siswa: ${result.nama_siswa}</p>` : ''),
						confirmButtonText: 'Baik, Mengerti', confirmButtonColor: '#1e3a8a', customClass: { popup: 'rounded-3xl' }
					}).then(() => navigasiLayanan('layanan-login'));
				} else { alertError(result.message); }
			} catch(e) { alertError('Gagal terhubung ke server. Periksa koneksi internet.'); }
		}

		// ==========================================
		// PERAN LOGIN: ORANG TUA (NISN + No. HP [+PIN]) / SISWA (NISN + sandi Ruang Data)
		// ==========================================
		let peranLogin = 'ortu';
		function pilihPeranLogin(p) {
			peranLogin = p;
			const aktif = 'border-blue-500 bg-blue-50 text-blue-700', mati = 'border-slate-200 text-slate-500 hover:border-blue-400';
			const set = (id, on) => { const el = document.getElementById(id); if(el) el.className = 'py-2.5 rounded-xl text-xs font-bold border-2 transition ' + (on ? aktif : mati); };
			set('peran-login-ortu', p === 'ortu'); set('peran-login-siswa', p === 'siswa');
			const inp = document.getElementById('login-nohp');
			document.getElementById('lbl-login-user').innerText = p === 'ortu' ? 'NISN Anak' : 'NISN';
			document.getElementById('lbl-login-pass').innerText = p === 'ortu' ? 'Nomor HP Orang Tua' : 'Kata Sandi';
			inp.type = p === 'ortu' ? 'tel' : 'password';
			inp.placeholder = p === 'ortu' ? 'Contoh: 081234567890' : 'Sandi akun sekolah (awal: NISN)';
			document.getElementById('sub-login-layanan').innerText = p === 'ortu' ? 'Orang tua: NISN anak & nomor HP terdaftar' : 'Siswa: pakai akun sekolah (sama dengan Ruang Data)';
			document.getElementById('login-field-pin').classList.add('hidden');
		}

		async function aturPinOrtu() {
			if(!penggunaLogin || penggunaLogin.peran !== 'Orang Tua') return;
			const punya = !!penggunaLogin.punya_pin;
			const { value: f } = await Swal.fire({
				title: punya ? 'Ganti / Hapus PIN' : 'Pasang PIN Pengaman',
				html: `<p style="font-size:0.8rem;color:#64748b;margin-bottom:10px;">PIN 4-8 angka akan diminta setiap kali masuk, sehingga akun aman walau nomor HP diketahui orang lain.</p>` +
					(punya ? `<input id="pin-lama" type="password" inputmode="numeric" maxlength="8" class="swal2-input" placeholder="PIN lama">` : '') +
					`<input id="pin-baru" type="password" inputmode="numeric" maxlength="8" class="swal2-input" placeholder="${punya ? 'PIN baru (kosongkan untuk menghapus PIN)' : 'PIN baru (4-8 angka)'}">`,
				showCancelButton: true, confirmButtonText: 'Simpan', cancelButtonText: 'Batal', confirmButtonColor: '#1e3a8a',
				customClass: { popup: 'rounded-3xl' },
				preConfirm: () => ({ lama: document.getElementById('pin-lama')?.value || '', baru: document.getElementById('pin-baru').value.trim() })
			});
			if(!f) return;
			if(!punya && !f.baru) { alertError('Isi PIN baru.'); return; }
			alertLoading('Menyimpan PIN...');
			try {
				const res = await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify({ action: 'atur_pin', pin_lama: f.lama, pin_baru: f.baru }) });
				const r = await res.json();
				if(r.status === 'success') {
					penggunaLogin.punya_pin = !!r.punya_pin;
					sessionStorage.setItem('sobatbk_pengguna', JSON.stringify(penggunaLogin));
					alertSuccess(r.message);
				} else { alertError(r.message); }
			} catch(e) { alertError('Gagal menyimpan PIN.'); }
		}

		async function resetPinOrtu(idPengguna) {
			const k = await Swal.fire({ icon: 'question', title: 'Reset PIN?', text: 'PIN orang tua ini akan dihapus. Mereka bisa memasangnya lagi setelah masuk.', showCancelButton: true, confirmButtonText: 'Ya, Reset', cancelButtonText: 'Batal', confirmButtonColor: '#f59e0b', customClass: { popup: 'rounded-3xl' } });
			if(!k.isConfirmed) return;
			alertLoading('Mereset PIN...');
			try {
				const res = await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify({ action: 'reset_pin', id_pengguna: idPengguna }) });
				const r = await res.json();
				if(r.status === 'success') alertSuccess(r.message); else alertError(r.message);
			} catch(e) { alertError('Gagal mereset PIN.'); }
		}

		// ==========================================
		// PROSES LOGIN
		// ==========================================
		async function prosesLogin() {
			const username = document.getElementById('login-username').value.trim();
			const nohp = document.getElementById('login-nohp').value.trim();

			if(!username || !nohp) { alertError(peranLogin === 'siswa' ? 'NISN dan kata sandi wajib diisi!' : 'NISN dan nomor HP wajib diisi!'); return; }

			// Tampilkan CAPTCHA jika pertama kali
			if(cekCaptchaPerlu()) {
				const captchaBox = document.getElementById('captcha-box-login');
				if(captchaBox.classList.contains('hidden')) {
					captchaBox.classList.remove('hidden');
					buatCaptcha('login');
					alertError('Selesaikan verifikasi CAPTCHA terlebih dahulu!');
					return;
				}
				const jawabUser = parseInt(document.getElementById('captcha-jawab-login').value);
				if(isNaN(jawabUser) || jawabUser !== captchaJawaban['login']) {
					alertError('Jawaban CAPTCHA salah! Coba lagi.');
					buatCaptcha('login');
					return;
				}
			}

			alertLoading('Memverifikasi akun...');
			try {
				const res = await fetch(GAS_API_URL, {
					method: 'POST',
					body: JSON.stringify(peranLogin === 'siswa' ? { action: 'login_siswa', username, password: nohp } : { action: 'login', username, no_hp: nohp, pin: (document.getElementById('login-pin')?.value || '').trim() })
				});
				const result = await res.json();
				if(result.status === 'success') {
					// Cek status akun
					if(result.user.status === 'Nonaktif') {
						Swal.fire({
							icon: 'warning',
							title: 'Akun Belum Aktif',
							html: `
								<div style="text-align:center;">
									<div style="width:64px;height:64px;background:linear-gradient(135deg,#fef3c7,#fde68a);border-radius:1rem;display:flex;align-items:center;justify-content:center;margin:0 auto 16px;border:2px solid #f59e0b;">
										<i class="ph-fill ph-clock" style="font-size:2rem;color:#d97706;"></i>
									</div>
									<p style="color:#64748b;font-size:0.9rem;line-height:1.6;">Akunmu sedang dalam proses verifikasi.<br>Silakan cek kembali secara berkala.</p>
								</div>
							`,
							confirmButtonText: 'Baik, Mengerti',
							confirmButtonColor: '#1e3a8a',
							customClass: { popup: 'rounded-3xl' }
						});
						return;
					}
					tandaiCaptchaSelesai();
					penggunaLogin = result.user;
					sessionStorage.setItem('sobatbk_pengguna', JSON.stringify(penggunaLogin));
					initDashboardPengguna(penggunaLogin);
				} else if(result.code === 'PERLU_PIN') {
					document.getElementById('login-field-pin').classList.remove('hidden');
					document.getElementById('login-pin').focus();
					alertError(result.message);
				} else {
					alertError(result.message);
				}
			} catch(e) {
				alertError('Gagal terhubung ke server. Periksa koneksi internet.');
			}
		}

		// ==========================================
		// INIT DASHBOARD PENGGUNA
		// ==========================================
		async function initDashboardPengguna(user) {
			renderKartuLayananDashboard();
			document.getElementById('dashboard-nama-pengguna').innerText = user.nama;
			document.getElementById('btn-atur-pin').classList.toggle('hidden', user.peran !== 'Orang Tua');
			document.getElementById('dashboard-status-pengguna').innerText = (user.peran || user.status) +
				(user.kelas ? ` — ${user.kelas}` : '') +
				(user.nama_siswa ? ` (${user.nama_siswa})` : '');

			Swal.fire({
				toast: true,
				position: 'top-end',
				icon: 'success',
				title: `Selamat datang, ${user.nama}! 👋`,
				showConfirmButton: false,
				timer: 2500,
				timerProgressBar: true,
				customClass: { popup: 'rounded-2xl' }
			});

			navigasiLayanan('layanan-dashboard');
			await muatRiwayatPengguna(user.id_pengguna);
		}

		// ==========================================
		// MUAT RIWAYAT LAYANAN PENGGUNA
		// ==========================================
		// Kotak "Ada yang baru": balasan Guru BK dan perubahan status yang belum diketuk
		function tampilkanYangBaru(daftar) {
			const el = document.getElementById('ds-baru');
			let dilihat = [];
			try { dilihat = JSON.parse(localStorage.getItem('sobatbk_dilihat')) || []; } catch(e) {}
			const baru = [];
			daftar.forEach(item => {
				const chat = item.riwayat_chat || [];
				const dibalas = item._sheet === 'Konsultasi' && chat.length && chat[chat.length - 1].dari === 'guru';
				const berubah = item.status && !['Masuk', 'Menunggu', 'Aktif'].includes(item.status);
				if(!dibalas && !berubah) return;
				const id = item['id_' + item._sheet.toLowerCase()] || item.judul_laporan || item.tanggal_izin || item.tanggal_booking || item.tanggal_kirim;
				const kunci = [penggunaLogin && penggunaLogin.id_pengguna, item._sheet, id, item.status, chat.length].join('|');
				if(dilihat.includes(kunci)) return;
				baru.push({ kunci, tujuan: item._sheet === 'Laporan' ? 'lapor' : item._sheet.toLowerCase(), icon: item._icon,
					teks: dibalas ? 'Guru BK membalas chat kamu' : `${item._label}: ${item.status}` });
			});
			el.hidden = !baru.length;
			el.innerHTML = '<h4>Ada yang baru untukmu</h4>' + baru.slice(0, 3).map((n, i) =>
				`<button type="button" data-i="${i}"><i class="ph-fill ${n.icon}"></i><span>${escAB(n.teks)}</span><i class="ph-bold ph-caret-right"></i></button>`).join('');
			el.onclick = ev => {
				const tombol = ev.target.closest('button');
				if(!tombol) return;
				const n = baru[tombol.dataset.i];
				try { localStorage.setItem('sobatbk_dilihat', JSON.stringify(dilihat.concat(n.kunci).slice(-200))); } catch(e) {}
				tombol.remove();
				el.hidden = !el.querySelector('button');
				navigasiLayanan('layanan-' + n.tujuan);
			};
		}

		async function muatRiwayatPengguna(idPengguna) {
			const container = document.getElementById('riwayat-container');
			container.innerHTML = `<div class="flex items-center justify-center gap-2 py-6"><div class="w-5 h-5 border-2 border-amber-400 border-t-transparent rounded-full animate-spin"></div><p class="text-blue-300/60 text-xs">Memuat riwayat...</p></div>`;

			const layananList = [
				{ sheet: 'Laporan', icon: 'ph-flag', warna: 'text-red-400', label: 'Laporan' },
				{ sheet: 'Konsultasi', icon: 'ph-chats', warna: 'text-blue-400', label: 'Konsultasi' },
				{ sheet: 'Booking', icon: 'ph-calendar-check', warna: 'text-emerald-400', label: 'Booking' },
				{ sheet: 'Saran', icon: 'ph-lightbulb', warna: 'text-amber-400', label: 'Saran' },
				{ sheet: 'Izin', icon: 'ph-door-open', warna: 'text-violet-400', label: 'Izin' },
			];

			let semuaRiwayat = [];
			tampilkanYangBaru([]);

			for(let layanan of layananList) {
				try {
					const res = await fetch(GAS_API_URL, {
						method: 'POST',
						body: JSON.stringify({ action: 'read', sheet: layanan.sheet })
					});
					const result = await res.json();
					if(result.status === 'success') {
						const milik = result.data.filter(d => d.id_pengguna === idPengguna);
						milik.forEach(item => {
							let dataJson = {};
							try { dataJson = JSON.parse(item.data_json); } catch(e) {}
							semuaRiwayat.push({
								...item, ...dataJson,
								_sheet: layanan.sheet,
								_icon: layanan.icon,
								_warna: layanan.warna,
								_label: layanan.label
							});
						});
					}
				} catch(e) {}
			}

			if(semuaRiwayat.length === 0) {
				container.innerHTML = `<p class="text-blue-300/60 text-sm text-center py-6 italic">Belum ada riwayat layanan.</p>`;
				return;
			}

			// Urutkan terbaru
			semuaRiwayat.sort((a, b) => {
				const tA = a.tanggal_lapor || a.tanggal_mulai || a.tanggal_booking || a.tanggal_kirim || a.tanggal_izin || '';
				const tB = b.tanggal_lapor || b.tanggal_mulai || b.tanggal_booking || b.tanggal_kirim || b.tanggal_izin || '';
				return tB.localeCompare(tA);
			});

			const statusWarna = {
				'Masuk': 'bg-blue-500/20 text-blue-300',
				'Diproses': 'bg-amber-500/20 text-amber-300',
				'Selesai': 'bg-emerald-500/20 text-emerald-300',
				'Aktif': 'bg-blue-500/20 text-blue-300',
				'Menunggu': 'bg-amber-500/20 text-amber-300',
				'Dikonfirmasi': 'bg-emerald-500/20 text-emerald-300',
				'Ditolak': 'bg-red-500/20 text-red-300',
				'Disetujui': 'bg-emerald-500/20 text-emerald-300',
				'Ditanggapi': 'bg-emerald-500/20 text-emerald-300',
				'Direschedule': 'bg-violet-500/20 text-violet-300',
			};

			tampilkanYangBaru(semuaRiwayat);
			container.innerHTML = semuaRiwayat.slice(0, 5).map(item => {
				const tanggal = item.tanggal_lapor || item.tanggal_mulai || item.tanggal_booking || item.tanggal_kirim || item.tanggal_izin || '-';
				const judul = item.judul_laporan || item.judul_konsultasi || item.keperluan || item.isi_saran || item.jenis_izin || '-';
				const swarna = statusWarna[item.status] || 'bg-slate-500/20 text-slate-300';
				return `
				<div class="flex items-center gap-4 bg-white/5 rounded-2xl p-4 border border-white/10 hover:bg-white/10 transition">
					<div class="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
						<i class="ph-fill ${item._icon} ${item._warna} text-lg"></i>
					</div>
					<div class="flex-1 min-w-0">
						<p class="text-white font-bold text-sm truncate">${judul}</p>
						<p class="text-blue-300/60 text-[10px] mt-0.5 flex items-center gap-1">
							<i class="ph-bold ph-calendar-blank"></i> ${formatTanggal(tanggal)}
							<span class="mx-1">·</span> ${item._label}
						</p>
					</div>
					<span class="shrink-0 text-[9px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full ${swarna}">${item.status}</span>
				</div>`;
			}).join('');
		}
		
		// ==========================================
		// SISTEM FILTER + SEARCH + LOAD MORE UNIVERSAL
		// ==========================================
		const loadMoreState = {
			data: [], filtered: [], halaman: 1, perHalaman: 5
		};

		function inisialisasiFilterLayanan(data, containerId, renderFn, statusList = ['Semua','Masuk','Ditanggapi']) {
			loadMoreState.data = data;
			loadMoreState.filtered = data;
			loadMoreState.tampil = 5;

			const container = document.getElementById(containerId);
			if(!container) return;

			// Buat UI filter + search
			const filterHtml = `
			<div class="mb-4 space-y-3">
				<!-- Search -->
				<div class="relative">
					<input id="lm-search" type="text" placeholder="Cari nama pengirim..."
						oninput="filterLayanan('${containerId}', '${renderFn}')"
						class="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-3 pl-10 text-sm text-white placeholder-white/30 outline-none focus:border-amber-400/50 transition">
					<i class="ph-bold ph-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-white/30 text-base"></i>
				</div>
				<!-- Filter Status -->
				<div class="flex gap-2 flex-wrap" id="lm-filter-btns">
					${statusList.map((s, i) => `
					<button onclick="setFilterStatus('${s}', '${containerId}', '${renderFn}', this)"
						class="lm-filter-btn px-4 py-2 rounded-full text-xs font-bold border transition
						${i === 0 ? 'bg-amber-500 text-blue-900 border-amber-500' : 'bg-white/5 text-white/60 border-white/15 hover:border-amber-400/50 hover:text-white'}">
						${s}
					</button>`).join('')}
				</div>
			</div>
			<!-- Kontainer Data -->
			<div id="${containerId}-list" class="space-y-3"></div>
			<!-- Load More -->
			<div id="${containerId}-paginasi" class="mt-5"></div>`;

			container.innerHTML = filterHtml;
			renderDataLayanan(containerId, renderFn);
		}

		function setFilterStatus(status, containerId, renderFn, elBtn) {
			// Update tombol aktif
			document.querySelectorAll('.lm-filter-btn').forEach(btn => {
				btn.classList.remove('bg-amber-500', 'text-blue-900', 'border-amber-500');
				btn.classList.add('bg-white/5', 'text-white/60', 'border-white/15');
			});
			elBtn.classList.remove('bg-white/5', 'text-white/60', 'border-white/15');
			elBtn.classList.add('bg-amber-500', 'text-blue-900', 'border-amber-500');

			// Filter data
			const keyword = document.getElementById('lm-search')?.value.toLowerCase() || '';
			loadMoreState.filtered = loadMoreState.data.filter(item => {
				const matchStatus = status === 'Semua' || item.status === status;
				const nama = getNamaPengirim(item).toLowerCase();
				const matchSearch = nama.includes(keyword);
				return matchStatus && matchSearch;
			});

			loadMoreState.tampil = 5;
			renderDataLayanan(containerId, renderFn);
		}

		function inisialisasiFilterLayanan(data, containerId, renderFn, statusList = ['Semua','Masuk','Ditanggapi']) {
			loadMoreState.data = data;
			loadMoreState.filtered = data;
			loadMoreState.halaman = 1;

			const container = document.getElementById(containerId);
			if(!container) return;

			container.innerHTML = `
			<div class="mb-4 space-y-3">
				<div class="relative">
					<input id="lm-search" type="text" placeholder="Cari nama pengirim..."
						oninput="filterLayanan('${containerId}', '${renderFn}')"
						class="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-3 pl-10 text-sm text-white placeholder-white/30 outline-none focus:border-amber-400/50 transition">
					<i class="ph-bold ph-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-white/30 text-base"></i>
				</div>
				<div class="flex gap-2 flex-wrap" id="lm-filter-btns">
					${statusList.map((s, i) => `
					<button onclick="setFilterStatus('${s}', '${containerId}', '${renderFn}', this)"
						class="lm-filter-btn px-4 py-2 rounded-full text-xs font-bold border transition
						${i === 0 ? 'bg-amber-500 text-blue-900 border-amber-500' : 'bg-white/5 text-white/60 border-white/15 hover:border-amber-400/50 hover:text-white'}">
						${s}
					</button>`).join('')}
				</div>
			</div>
			<div id="${containerId}-list" class="space-y-3"></div>
			<div id="${containerId}-paginasi" class="mt-5"></div>`;

			renderDataLayanan(containerId, renderFn);
		}

		function setFilterStatus(status, containerId, renderFn, elBtn) {
			document.querySelectorAll('.lm-filter-btn').forEach(btn => {
				btn.classList.remove('bg-amber-500', 'text-blue-900', 'border-amber-500');
				btn.classList.add('bg-white/5', 'text-white/60', 'border-white/15');
			});
			elBtn.classList.remove('bg-white/5', 'text-white/60', 'border-white/15');
			elBtn.classList.add('bg-amber-500', 'text-blue-900', 'border-amber-500');

			const keyword = document.getElementById('lm-search')?.value.toLowerCase() || '';
			loadMoreState.filtered = loadMoreState.data.filter(item => {
				const matchStatus = status === 'Semua' || item.status === status;
				return matchStatus && getNamaPengirim(item).toLowerCase().includes(keyword);
			});
			loadMoreState.halaman = 1;
			renderDataLayanan(containerId, renderFn);
		}

		function filterLayanan(containerId, renderFn) {
			const keyword = document.getElementById('lm-search')?.value.toLowerCase() || '';
			const activeBtn = document.querySelector('.lm-filter-btn.bg-amber-500');
			const activeStatus = activeBtn ? activeBtn.innerText.trim() : 'Semua';
			loadMoreState.filtered = loadMoreState.data.filter(item => {
				const matchStatus = activeStatus === 'Semua' || item.status === activeStatus;
				return matchStatus && getNamaPengirim(item).toLowerCase().includes(keyword);
			});
			loadMoreState.halaman = 1;
			renderDataLayanan(containerId, renderFn);
		}

		function renderDataLayanan(containerId, renderFn) {
			const listEl = document.getElementById(`${containerId}-list`);
			const paginasiEl = document.getElementById(`${containerId}-paginasi`);
			if(!listEl) return;

			const { filtered, halaman, perHalaman } = loadMoreState;
			const totalHalaman = Math.ceil(filtered.length / perHalaman);
			const start = (halaman - 1) * perHalaman;
			const slice = filtered.slice(start, start + perHalaman);

			if(filtered.length === 0) {
				listEl.innerHTML = `<p class="text-white/40 text-sm text-center py-6 italic">Tidak ada data ditemukan.</p>`;
				if(paginasiEl) paginasiEl.innerHTML = '';
				return;
			}

			if(renderFn === 'renderItemSaran') listEl.innerHTML = slice.map(renderItemSaran).join('');

			if(paginasiEl) paginasiEl.innerHTML = renderPaginasi(
				halaman, totalHalaman, filtered.length, start,
				`gantiHalamanLayanan`, containerId
			);
		}

		function gantiHalamanLayanan(h, containerId) {
			loadMoreState.halaman = h;
			renderDataLayanan(containerId, 'renderItemSaran');
			document.getElementById(`${containerId}-list`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
		}
		
		function renderPaginasi(halaman, totalHalaman, totalData, start, fnGanti, param) {
			if(totalHalaman <= 1) return '';

			const akhir = Math.min(start + loadMoreStateGuru.perHalaman, totalData);
			const info = `<p class="text-[10px] font-bold text-slate-400 text-center mt-2">
				Menampilkan ${start + 1}–${akhir} dari ${totalData} data
			</p>`;

			// Buat nomor halaman (max 5 nomor, dengan elipsis jika banyak)
			let pages = [];
			if(totalHalaman <= 5) {
				for(let i = 1; i <= totalHalaman; i++) pages.push(i);
			} else {
				pages = [1];
				if(halaman > 3) pages.push('...');
				for(let i = Math.max(2, halaman - 1); i <= Math.min(totalHalaman - 1, halaman + 1); i++) pages.push(i);
				if(halaman < totalHalaman - 2) pages.push('...');
				pages.push(totalHalaman);
			}

			const tombolHalaman = pages.map(p => {
				if(p === '...') return `<span class="w-9 h-9 flex items-center justify-center text-slate-400 text-xs font-bold">…</span>`;
				const aktif = p === halaman;
				return `<button onclick="${fnGanti}(${p}, '${param}')"
					class="w-9 h-9 rounded-xl text-xs font-extrabold transition
					${aktif
						? 'bg-blue-900 text-white shadow-lg shadow-blue-900/20'
						: 'bg-slate-100 text-slate-500 hover:bg-blue-50 hover:text-blue-700'}">
					${p}
				</button>`;
			}).join('');

			const prev = `<button onclick="${fnGanti}(${halaman - 1}, '${param}')" ${halaman === 1 ? 'disabled' : ''}
				class="w-9 h-9 rounded-xl text-xs font-extrabold transition
				${halaman === 1 ? 'bg-slate-100 text-slate-300 cursor-not-allowed' : 'bg-slate-100 text-slate-500 hover:bg-blue-50 hover:text-blue-700'}">
				«
			</button>`;

			const next = `<button onclick="${fnGanti}(${halaman + 1}, '${param}')" ${halaman === totalHalaman ? 'disabled' : ''}
				class="w-9 h-9 rounded-xl text-xs font-extrabold transition
				${halaman === totalHalaman ? 'bg-slate-100 text-slate-300 cursor-not-allowed' : 'bg-slate-100 text-slate-500 hover:bg-blue-50 hover:text-blue-700'}">
				»
			</button>`;

			return `
			<div class="flex items-center justify-center gap-1.5 flex-wrap">
				${prev} ${tombolHalaman} ${next}
			</div>
			${info}`;
		}

		// Helper: ambil nama pengirim dari data_json
		function getNamaPengirim(item) {
			try {
				const dj = JSON.parse(item.data_json);
				return dj.nama_pengirim || dj.nama_pengguna || '-';
			} catch(e) { return '-'; }
		}
		
		function getInfoPengguna(idPengguna) {
			const p = dataPengguna.find(u => u.id_pengguna === idPengguna);
			if(!p) return idPengguna;
			try {
				const dj = JSON.parse(p.data_json);
				const status = dj.status || '-';
				if(status === 'Orang Tua' && dj.nama_siswa) {
					return `${status} <span class="text-amber-500 font-bold">(Siswa: ${dj.nama_siswa})</span>`;
				}
				if(status === 'Siswa' && dj.kelas) {
					return `${status} — ${dj.kelas}`;
				}
				return status;
			} catch(e) { return idPengguna; }
		}
		
		// ==========================================
		// LAYANAN LAPORAN
		// ==========================================
		let identitasLaporPilihan = 'cantumkan';
		let laporFotoUploading = false;

		function pilihIdentitasLapor(pilihan, elBtn) {
			identitasLaporPilihan = pilihan;
			document.querySelectorAll('.lapor-identitas-btn').forEach(btn => {
				btn.classList.remove('border-amber-400', 'bg-amber-500/20', 'text-amber-300');
				btn.classList.add('border-white/15', 'text-white/60');
			});
			elBtn.classList.remove('border-white/15', 'text-white/60');
			elBtn.classList.add('border-amber-400', 'bg-amber-500/20', 'text-amber-300');
		}

		let laporFotoBerkas = null;   // berkas siap unggah (belum ke Drive)
		async function handleUploadBuktiFoto(input) {
			const file = input.files[0];
			laporFotoBerkas = null;
			if (!file) return;
			laporFotoUploading = true;
			alertLoading('Memproses foto...');
			try {
				const siap = await siapkanBerkas(file);
				laporFotoBerkas = siap;
				document.getElementById('lapor-foto-url').value = '';
				document.getElementById('lapor-foto-img').src = URL.createObjectURL(siap.blob);
				document.getElementById('lapor-foto-nama').innerText = siap.name + ' (' + siap.kb + ' KB) — diunggah saat Kirim';
				document.getElementById('lapor-foto-preview').classList.remove('hidden');
				document.getElementById('lapor-foto-btn').classList.add('hidden');
				Swal.close();
			} catch (e) {
				alertError(e.message || 'Gagal memproses foto.');
				input.value = '';
			} finally {
				laporFotoUploading = false;
			}
		}

		function hapusBuktiFoto() {
			laporFotoBerkas = null;
			document.getElementById('lapor-foto-url').value = '';
			document.getElementById('lapor-foto-input').value = '';
			document.getElementById('lapor-foto-preview').classList.add('hidden');
			document.getElementById('lapor-foto-btn').classList.remove('hidden');
			document.getElementById('lapor-foto-img').src = '';
			document.getElementById('lapor-foto-nama').innerText = '';
		}

		async function bukaLayananLapor() {
			if (!penggunaLogin) return;
			// Reset form
			document.getElementById('lapor-judul').value = '';
			document.getElementById('lapor-isi').value = '';
			document.getElementById('lapor-pelaku').value = '';
			document.getElementById('lapor-lokasi').value = '';
			document.getElementById('lapor-tanggal').value = '';
			document.getElementById('lapor-jam').value = '';
			hapusBuktiFoto();
			identitasLaporPilihan = 'cantumkan';
			document.querySelectorAll('.lapor-identitas-btn').forEach(btn => {
				btn.classList.remove('border-amber-400', 'bg-amber-500/20', 'text-amber-300');
				btn.classList.add('border-white/15', 'text-white/60');
			});
			await muatRiwayatLaporan();
		}

		async function kirimLaporan() {
			if (!penggunaLogin) return;

			if (!identitasLaporPilihan) { alertError('Pilih identitas pelapor terlebih dahulu!'); return; }

			const judul = document.getElementById('lapor-judul').value.trim();
			const isi = document.getElementById('lapor-isi').value.trim();
			const pelaku = document.getElementById('lapor-pelaku').value.trim();
			const lokasi = document.getElementById('lapor-lokasi').value.trim();
			const tanggal = document.getElementById('lapor-tanggal').value;
			const jam = document.getElementById('lapor-jam').value;
			let fotoUrl = document.getElementById('lapor-foto-url').value;

			if (!judul) { alertError('Judul laporan wajib diisi!'); return; }
			if (!isi || isi.length < 20) { alertError('Kronologi laporan minimal 20 karakter!'); return; }
			if (!pelaku) { alertError('Nama terduga pelaku wajib diisi!'); return; }
			if (!lokasi) { alertError('Lokasi kejadian wajib diisi!'); return; }
			if (!tanggal) { alertError('Tanggal kejadian wajib diisi!'); return; }
			if (!jam) { alertError('Jam kejadian wajib diisi!'); return; }
			if (laporFotoUploading) { alertError('Tunggu foto selesai diunggah!'); return; }

			const namaPelapor = identitasLaporPilihan === 'anonim' ? 'Anonim' : penggunaLogin.nama;

			alertLoading(laporFotoBerkas ? 'Mengunggah foto lalu mengirim laporan...' : 'Mengirim laporan...');
			if (laporFotoBerkas) {
				const up = await unggahBerkas(laporFotoBerkas);
				if (!up.ok) { alertError(up.message); return; }
				fotoUrl = up.url;
			}
			const now = new Date().toISOString().split('T')[0];
			const idBaru = 'LPR-' + Date.now();

			const payload = {
				action: 'create',
				sheet: 'Laporan',
				data: {
					id_laporan: idBaru,
					id_pengguna: penggunaLogin.id_pengguna,
					status: 'Masuk',
					tanggal_lapor: now,
					data_json: JSON.stringify({
						nama_pelapor: namaPelapor,
						is_anonim: identitasLaporPilihan === 'anonim',
						judul_laporan: judul,
						isi_laporan: isi,
						nama_pelaku: pelaku,
						lokasi_kejadian: lokasi,
						tanggal_kejadian: tanggal,
						jam_kejadian: jam,
						url_bukti_foto: fotoUrl,
						tanggapan_guru: '',
						catatan_guru: '',
						alasan_tolak: '',
						id_guru: '',
						nama_guru: '',
						tanggal_tanggapan: ''
					})
				}
			};

			try {
				const res = await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify(payload) });
				const result = await res.json();
				if (result.status === 'success') {
					Swal.fire({
						icon: 'success',
						title: 'Laporan Terkirim! 🚨',
						html: `
							<div style="text-align:center;">
								<p style="color:#64748b;font-size:0.9rem;line-height:1.7;margin-bottom:12px;">
									Laporanmu telah diterima dan akan segera ditindaklanjuti oleh <strong>Guru BK</strong>.
								</p>
								<div style="background:#fef2f2;border:1px solid #fecaca;border-radius:0.75rem;padding:12px 16px;">
									<p style="font-size:0.75rem;color:#ef4444;line-height:1.6;">
										🔒 Identitasmu ${identitasLaporPilihan === 'anonim' ? '<strong>dirahasiakan</strong>' : 'tercatat'} dalam sistem.
									</p>
								</div>
							</div>
						`,
						confirmButtonText: 'Pantau Status',
						confirmButtonColor: '#1e3a8a',
						customClass: { popup: 'rounded-3xl' }
					});
					// Reset form
					document.getElementById('lapor-judul').value = '';
					document.getElementById('lapor-isi').value = '';
					document.getElementById('lapor-pelaku').value = '';
					document.getElementById('lapor-lokasi').value = '';
					document.getElementById('lapor-tanggal').value = '';
					document.getElementById('lapor-jam').value = '';
					hapusBuktiFoto();
					await muatRiwayatLaporan();
				} else {
					alertError(result.message);
				}
			} catch (e) {
				alertError('Gagal mengirim laporan. Periksa koneksi internet.');
			}
		}

		async function muatRiwayatLaporan() {
			const container = document.getElementById('lapor-pengguna-list');
			const paginasiEl = document.getElementById('lapor-pengguna-paginasi');
			if (!container) return;
			
			container.innerHTML = `<div class="flex items-center justify-center gap-2 py-4"><div class="w-4 h-4 border-2 border-red-400 border-t-transparent rounded-full animate-spin"></div><p class="text-blue-300/60 text-xs">Memuat...</p></div>`;
			if (paginasiEl) paginasiEl.innerHTML = '';

			try {
				const res = await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify({ action: 'read', sheet: 'Laporan' }) });
				const result = await res.json();
				if (result.status === 'success') {
					// Filter laporan milik user yang sedang login
					const milik = result.data.filter(d => d.id_pengguna === penggunaLogin.id_pengguna);
					// Urutkan dari laporan terbaru
					milik.sort((a, b) => b.tanggal_lapor.localeCompare(a.tanggal_lapor));
					
					// Simpan ke state global laporan
					stateLaporPengguna.data = milik;
					stateLaporPengguna.filtered = milik;
					stateLaporPengguna.halaman = 1;

					// Reset tombol filter ke posisi 'Semua'
					document.querySelectorAll('.lapor-filter-btn').forEach((btn, i) => {
						if(i === 0) {
							btn.className = "lapor-filter-btn px-4 py-1.5 rounded-full text-[10px] font-bold border transition bg-amber-500 text-blue-900 border-amber-500";
						} else {
							btn.className = "lapor-filter-btn px-4 py-1.5 rounded-full text-[10px] font-bold border transition bg-white/5 text-white/60 border-white/15 hover:border-amber-400/50 hover:text-white";
						}
					});

					renderDataLaporanPengguna();
				}
			} catch (e) {
				container.innerHTML = `<p class="text-red-400/60 text-sm text-center py-6">Gagal memuat riwayat.</p>`;
			}
		}

		function filterLaporanPengguna(status, elBtn) {
			document.querySelectorAll('.lapor-filter-btn').forEach(btn => {
				btn.className = "lapor-filter-btn px-4 py-1.5 rounded-full text-[10px] font-bold border transition bg-white/5 text-white/60 border-white/15 hover:border-amber-400/50 hover:text-white";
			});
			elBtn.className = "lapor-filter-btn px-4 py-1.5 rounded-full text-[10px] font-bold border transition bg-amber-500 text-blue-900 border-amber-500";

			if (status === 'Semua') {
				stateLaporPengguna.filtered = stateLaporPengguna.data;
			} else {
				stateLaporPengguna.filtered = stateLaporPengguna.data.filter(item => item.status === status);
			}
			stateLaporPengguna.halaman = 1;
			renderDataLaporanPengguna();
		}

		function renderDataLaporanPengguna() {
			const listEl = document.getElementById('lapor-pengguna-list');
			const paginasiEl = document.getElementById('lapor-pengguna-paginasi');
			if (!listEl) return;

			const { filtered, halaman, perHalaman } = stateLaporPengguna;
			const totalHalaman = Math.ceil(filtered.length / perHalaman);
			const start = (halaman - 1) * perHalaman;
			const slice = filtered.slice(start, start + perHalaman);

			if (filtered.length === 0) {
				listEl.innerHTML = `<p class="text-blue-300/60 text-sm text-center py-6 italic">Tidak ada laporan dengan status ini.</p>`;
				if (paginasiEl) paginasiEl.innerHTML = '';
				return;
			}

			// Render item laporan menggunakan fungsi renderItemLaporanPengguna yang sudah Anda miliki sebelumnya
			listEl.innerHTML = slice.map(renderItemLaporanPengguna).join('');

			// Render komponen tombol paginasi
			if (paginasiEl) {
				if (totalHalaman <= 1) {
					paginasiEl.innerHTML = `<p class="text-[9px] font-bold text-blue-300/40 text-center">Menampilkan semua data laporan</p>`;
				} else {
					let tombol = [];
					for (let i = 1; i <= totalHalaman; i++) {
						tombol.push(`
							<button onclick="gantiHalamanLaporPengguna(${i})"
								class="w-7 h-7 rounded-lg text-[10px] font-extrabold transition
								${i === halaman ? 'bg-amber-500 text-blue-900 shadow-md' : 'bg-white/5 text-white/60 hover:bg-white/10'}">
								${i}
							</button>
						`);
					}
					paginasiEl.innerHTML = `
						<div class="flex items-center justify-center gap-1">
							<button onclick="gantiHalamanLaporPengguna(${halaman - 1})" ${halaman === 1 ? 'disabled' : ''}
								class="w-7 h-7 rounded-lg text-[10px] font-extrabold transition ${halaman === 1 ? 'text-white/20 cursor-not-allowed' : 'bg-white/5 text-white/60 hover:bg-white/10'}">«</button>
							${tombol.join('')}
							<button onclick="gantiHalamanLaporPengguna(${halaman + 1})" ${halaman === totalHalaman ? 'disabled' : ''}
								class="w-7 h-7 rounded-lg text-[10px] font-extrabold transition ${halaman === totalHalaman ? 'text-white/20 cursor-not-allowed' : 'bg-white/5 text-white/60 hover:bg-white/10'}">»</button>
						</div>
					`;
				}
			}
		}

		function gantiHalamanLaporPengguna(h) {
			stateLaporPengguna.halaman = h;
			renderDataLaporanPengguna();
			document.getElementById('lapor-pengguna-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
		}

		function renderItemLaporanPengguna(item) {
			let dj = {};
			try { dj = JSON.parse(item.data_json); } catch(e) {}

			const statusWarna = {
				'Masuk':    'bg-blue-500/20 text-blue-300 border-blue-500/30',
				'Diproses': 'bg-amber-500/20 text-amber-300 border-amber-500/30',
				'Selesai':  'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
				'Ditolak':  'bg-red-500/20 text-red-300 border-red-500/30',
			};
			const sw = statusWarna[item.status] || 'bg-slate-500/20 text-slate-300 border-slate-500/30';

			return `
			<div class="bg-white/5 rounded-2xl border border-white/10 overflow-hidden hover:bg-white/10 transition">
				<div class="h-1 w-full ${item.status === 'Selesai' ? 'bg-emerald-400' : item.status === 'Ditolak' ? 'bg-red-500' : item.status === 'Diproses' ? 'bg-amber-400' : 'bg-blue-400'}"></div>
				<div class="p-5">
					<div class="flex items-start justify-between gap-3 mb-3">
						<div class="flex-1">
							<p class="text-white font-bold text-sm leading-snug">${dj.judul_laporan || '-'}</p>
							<p class="text-blue-300/50 text-[10px] mt-1 flex items-center gap-1">
								<i class="ph-bold ph-calendar-blank"></i> ${formatTanggal(item.tanggal_lapor)}
								${dj.is_anonim ? '<span class="ml-2 bg-slate-500/30 text-slate-300 px-2 py-0.5 rounded-full text-[9px] font-bold">ANONIM</span>' : ''}
							</p>
						</div>
						<span class="shrink-0 text-[9px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border ${sw}">${item.status}</span>
					</div>

					<!-- Detail kejadian -->
					<div class="grid grid-cols-2 gap-2 mb-3">
						<div class="bg-white/5 rounded-xl p-2.5">
							<p class="text-[9px] font-bold text-blue-300/60 uppercase tracking-wider mb-1">Pelaku</p>
							<p class="text-white/80 text-xs font-bold truncate">${dj.nama_pelaku || '-'}</p>
						</div>
						<div class="bg-white/5 rounded-xl p-2.5">
							<p class="text-[9px] font-bold text-blue-300/60 uppercase tracking-wider mb-1">Lokasi</p>
							<p class="text-white/80 text-xs font-bold truncate">${dj.lokasi_kejadian || '-'}</p>
						</div>
					</div>

					<!-- Tanggapan Guru -->
					${dj.tanggapan_guru ? `
					<div class="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-4 mb-3">
						<p class="text-[10px] font-bold text-emerald-400 uppercase tracking-widest mb-1.5 flex items-center gap-1">
							<i class="ph-fill ph-chalkboard-teacher"></i> Tanggapan Guru BK
						</p>
						<p class="text-white/80 text-xs leading-relaxed">${dj.tanggapan_guru}</p>
						${dj.catatan_guru ? `
						<div class="mt-3 pt-3 border-t border-emerald-500/20">
							<p class="text-[10px] font-bold text-emerald-400/70 uppercase tracking-widest mb-1">Catatan Tambahan</p>
							<p class="text-white/60 text-xs leading-relaxed">${dj.catatan_guru}</p>
						</div>` : ''}
						<p class="text-emerald-400/50 text-[9px] mt-2 flex items-center gap-1">
							<i class="ph-bold ph-user"></i> ${dj.nama_guru || 'Guru BK'}
							<span class="mx-1">·</span>
							<i class="ph-bold ph-calendar-blank"></i> ${formatTanggal(dj.tanggal_tanggapan)}
						</p>
					</div>` : ''}

					<!-- Alasan Tolak -->
					${item.status === 'Ditolak' && dj.alasan_tolak ? `
					<div class="bg-red-500/10 border border-red-500/20 rounded-xl p-4 mb-3">
						<p class="text-[10px] font-bold text-red-400 uppercase tracking-widest mb-1.5 flex items-center gap-1">
							<i class="ph-fill ph-x-circle"></i> Alasan Penolakan
						</p>
						<p class="text-white/80 text-xs leading-relaxed">${dj.alasan_tolak}</p>
					</div>` : ''}

				</div>
			</div>`;
		}
		
		// ==========================================
		// LAYANAN SARAN
		// ==========================================
		async function bukaLayananSaran() {
			if(!penggunaLogin) return;
			document.getElementById('saran-nama').value = penggunaLogin.nama;
			document.getElementById('saran-isi').value = '';
			await muatRiwayatSaran();
		}

		async function muatRiwayatSaran() {
			const container = document.getElementById('riwayat-saran');
			if (!container) return;

			// 1. Tampilkan state "Memuat..."
			container.innerHTML = `<div class="flex items-center justify-center gap-2 py-4"><div class="w-4 h-4 border-2 border-amber-400 border-t-transparent rounded-full animate-spin"></div><p class="text-blue-300/60 text-xs">Memuat...</p></div>`;

			try {
				// 2. Fetch data dari API (Cukup panggil 1 kali saja)
				const res = await fetch(GAS_API_URL, {
					method: 'POST',
					body: JSON.stringify({ action: 'read', sheet: 'Saran' })
				});
				const result = await res.json();

				// 3. Proses data jika sukses
				if (result.status === 'success') {
					const milik = result.data.filter(d => d.id_pengguna === penggunaLogin.id_pengguna);

					// Jika tidak ada data saran milik user
					if (milik.length === 0) {
						container.innerHTML = `<p class="text-blue-300/60 text-sm text-center py-6 italic">Belum ada saran yang dikirim.</p>`;
						return;
					}

					// Jika ada data, inisialisasi filter/tampilan
					inisialisasiFilterLayanan(milik, 'riwayat-saran', 'renderItemSaran');
				}
			} catch (e) {
				// Tangkap error jika fetch gagal
				container.innerHTML = `<p class="text-red-400/60 text-sm text-center py-6">Gagal memuat riwayat.</p>`;
			}
		}

		// Pisahkan fungsi render agar lebih rapi dan dapat digunakan ulang (reusable)
		function renderItemSaran(item) {
			let dataJson = {};
			try { 
				dataJson = JSON.parse(item.data_json); 
			} catch(e) {
				// Jika JSON invalid, biarkan dataJson kosong
			}

			// Deklarasi warna status cukup di sini saja
			const statusWarna = {
				'Masuk': 'bg-amber-500/20 text-amber-300 border-amber-500/30',
				'Ditanggapi': 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
			};
			
			const sw = statusWarna[item.status] || 'bg-slate-500/20 text-slate-300 border-slate-500/30';

			return `
			<div class="bg-white/5 rounded-2xl p-5 border border-white/10 hover:bg-white/10 transition">
				<div class="flex items-start justify-between gap-3 mb-3">
					<p class="text-white text-sm font-bold leading-snug flex-1">"${dataJson.isi_saran || '-'}"</p>
					<span class="shrink-0 text-[9px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border ${sw}">${item.status}</span>
				</div>
				<p class="text-blue-300/50 text-[10px] mb-3 flex items-center gap-1">
					<i class="ph-bold ph-calendar-blank"></i> ${formatTanggal(item.tanggal_kirim)}
				</p>
				${dataJson.tanggapan_guru ? `
				<div class="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-4 mt-2">
					<p class="text-[10px] font-bold text-emerald-400 uppercase tracking-widest mb-1.5 flex items-center gap-1">
						<i class="ph-fill ph-chalkboard-teacher"></i> Tanggapan Guru BK
					</p>
					<p class="text-white/80 text-xs leading-relaxed">${dataJson.tanggapan_guru}</p>
					<p class="text-emerald-400/60 text-[9px] mt-2 flex items-center gap-1">
						<i class="ph-bold ph-user"></i> ${dataJson.nama_guru || 'Guru BK'}
						<span class="mx-1">·</span>
						<i class="ph-bold ph-calendar-blank"></i> ${formatTanggal(dataJson.tanggal_tanggapan)}
					</p>
				</div>` : ''}
			</div>`;
		}

		async function kirimSaran() {
			if(!penggunaLogin) return;
			const isi = document.getElementById('saran-isi').value.trim();
			if(!isi) { alertError('Isi saran tidak boleh kosong!'); return; }
			if(isi.length < 10) { alertError('Saran minimal 10 karakter ya!'); return; }

			alertLoading('Mengirim saran...');
			const now = new Date().toISOString().split('T')[0];
			const idBaru = 'SRN-' + Date.now();

			const payload = {
				action: 'create',
				sheet: 'Saran',
				data: {
					id_saran: idBaru,
					id_pengguna: penggunaLogin.id_pengguna,
					status: 'Masuk',
					tanggal_kirim: now,
					data_json: JSON.stringify({
						nama_pengirim: penggunaLogin.nama,
						isi_saran: isi,
						tanggapan_guru: '',
						id_guru: '',
						nama_guru: '',
						tanggal_tanggapan: ''
					})
				}
			};

			try {
				const res = await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify(payload) });
				const result = await res.json();
				if(result.status === 'success') {
					Swal.fire({
						icon: 'success',
						title: 'Saran Terkirim! 💡',
						html: `<p style="color:#64748b;font-size:0.9rem;">Terima kasih! Saranmu telah diterima dan akan ditanggapi oleh Guru BK.</p>`,
						confirmButtonText: 'Tutup',
						confirmButtonColor: '#1e3a8a',
						customClass: { popup: 'rounded-3xl' }
					});
					document.getElementById('saran-isi').value = '';
					await muatRiwayatSaran();
				} else { alertError(result.message); }
			} catch(e) { alertError('Gagal mengirim. Periksa koneksi internet.'); }
		}

		// ==========================================
		// LOGOUT PENGGUNA
		// ==========================================
		function logoutPengguna() {
			Swal.fire({
				title: 'Keluar dari Layanan BK?',
				icon: 'question',
				showCancelButton: true,
				confirmButtonText: 'Ya, Keluar',
				cancelButtonText: 'Batal',
				confirmButtonColor: '#ef4444',
				cancelButtonColor: '#94a3b8',
				customClass: { popup: 'rounded-3xl' }
			}).then(result => {
				if(result.isConfirmed) {
					penggunaLogin = null;
					sessionStorage.removeItem('sobatbk_pengguna');
					sessionStorage.removeItem('sesi_sobat-bk-api');
					navigasiLayanan('layanan-landing');
					Swal.fire({
						toast: true,
						position: 'top-end',
						icon: 'success',
						title: 'Berhasil keluar!',
						showConfirmButton: false,
						timer: 2000,
						customClass: { popup: 'rounded-2xl' }
					});
				}
			});
		}

		// Cek sesi tersimpan saat halaman layanan dibuka
		function cekSesiPengguna() {
			const sesi = sessionStorage.getItem('sobatbk_pengguna');
			if(sesi) {
				try {
					penggunaLogin = JSON.parse(sesi);
					initDashboardPengguna(penggunaLogin);
				} catch(e) {
					sessionStorage.removeItem('sobatbk_pengguna');
				}
			}
		}
		
		// ==========================================
		// LAYANAN KONSULTASI (SISI PENGGUNA)
		// ==========================================

		async function bukaLayananKonsultasi() {
			if(!penggunaLogin) return;
			
			// Reset form
			document.getElementById('konsultasi-topik').value = '';
			document.getElementById('konsultasi-deskripsi').value = '';
			document.getElementById('konsultasi-topik-counter').innerText = '0/100';
			document.getElementById('konsultasi-desk-counter').innerText = '0/500';
			
			await muatDaftarGuruBK();
			await muatSesiKonsultasi();
		}

		// Menarik daftar Guru BK aktif dari Sheet 'Guru'
		async function muatDaftarGuruBK() {
			const container = document.getElementById('konsultasi-list-guru');
			try {
				let res = await fetch(GAS_API_URL, { method: "POST", body: JSON.stringify({ action: "read", sheet: "Guru" }) });
				let result = await res.json();
				if(result.status === "success") {
					dataGuruBKAktif = result.data.filter(g => g.status_akun === "Aktif");
					
					if(dataGuruBKAktif.length === 0) {
						container.innerHTML = `<p class="text-xs text-red-400 italic">Mohon maaf, saat ini tidak ada Guru BK yang aktif.</p>`;
						return;
					}

					container.innerHTML = dataGuruBKAktif.map((g, i) => `
						<label class="flex items-center gap-3 p-3 rounded-xl border border-white/10 bg-white/5 cursor-pointer hover:bg-white/10 transition group">
							<input type="radio" name="pilih_guru" value="${g.username}" class="w-4 h-4 text-amber-500 bg-transparent border-white/20 focus:ring-amber-500 focus:ring-2">
							<div class="flex items-center gap-3 flex-1">
								<img src="${fixDriveUrl(g.url_foto_profil)}" onerror="this.src='https://ui-avatars.com/api/?name=${encodeURIComponent(g.nama_lengkap)}&background=1e3a8a&color=fff'" class="w-8 h-8 rounded-full object-cover">
								<div>
									<p class="text-white text-xs font-bold">${g.nama_lengkap}</p>
									<p class="text-blue-300/60 text-[10px]">${g.jenis_kelamin === 'Perempuan' ? 'Ibu Guru' : 'Bapak Guru'}</p>
								</div>
							</div>
						</label>
					`).join('');
				}
			} catch(e) {
				container.innerHTML = `<p class="text-xs text-red-400">Gagal memuat daftar guru.</p>`;
			}
		}

		// Counter karakter input baru
		document.getElementById('konsultasi-topik').addEventListener('input', function() { document.getElementById('konsultasi-topik-counter').innerText = `${this.value.length}/100`; });
		document.getElementById('konsultasi-deskripsi').addEventListener('input', function() { document.getElementById('konsultasi-desk-counter').innerText = `${this.value.length}/500`; });

		async function kirimSesiKonsultasi() {
			if(!penggunaLogin) return;

			const guruTerpilih = document.querySelector('input[name="pilih_guru"]:checked');
			const topik = document.getElementById('konsultasi-topik').value.trim();
			const deskripsi = document.getElementById('konsultasi-deskripsi').value.trim();

			if(!guruTerpilih) { alertError("Silakan pilih Guru BK terlebih dahulu!"); return; }
			if(!topik) { alertError("Topik konsultasi tidak boleh kosong!"); return; }
			if(!deskripsi) { alertError("Ceritakan masalahmu secara singkat!"); return; }

			const guruData = dataGuruBKAktif.find(g => g.username === guruTerpilih.value);
			
			// Cek limit 3 sesi aktif
			const sesiAktif = sesiKonsultasiList.filter(s => s.status === 'Aktif');
			if(sesiAktif.length >= 3) {
				alertError("Kamu sudah memiliki 3 sesi aktif. Selesaikan sesi sebelumnya untuk membuka yang baru.");
				return;
			}

			alertLoading("Membuat sesi konsultasi...");
			const now = new Date();
			const idBaru = 'KNS-' + Date.now();

			// PERBAIKAN: Ambil status pengguna dengan cara yang aman
			let statusPengguna = penggunaLogin.status || "Siswa";
			try {
				if (penggunaLogin.data_json && typeof penggunaLogin.data_json === 'string') {
					statusPengguna = JSON.parse(penggunaLogin.data_json).status || statusPengguna;
				}
			} catch(e) {}

			const dataJson = {
				judul_konsultasi: topik,
				id_guru: guruData.username,
				nama_guru: guruData.nama_lengkap,
				nip_guru: guruData.nip_nuptk || "-",
				nama_pengguna: penggunaLogin.nama || penggunaLogin.username,
				status_pengguna: statusPengguna,
				riwayat_chat: [
					{ dari: "siswa", nama: penggunaLogin.nama || "Siswa", pesan: deskripsi, waktu: now.toISOString() }
				],
				ditutup_oleh: "",
				alasan_tutup: ""
			};

			const payload = {
				action: 'create',
				sheet: 'Konsultasi',
				data: {
					id_konsultasi: idBaru,
					id_pengguna: penggunaLogin.id_pengguna,
					status: 'Aktif',
					tanggal_mulai: now.toISOString().split('T')[0],
					tanggal_update: now.toISOString(),
					data_json: JSON.stringify(dataJson)
				}
			};

			try {
				const res = await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify(payload) });
				const result = await res.json();
				if(result.status === 'success') {
					Swal.fire({ icon: 'success', title: 'Sesi Berhasil Dibuat!', text: 'Guru BK akan segera membalas pesanmu.', timer: 2000, showConfirmButton: false, customClass: { popup: 'rounded-3xl' } });
					document.getElementById('konsultasi-topik').value = '';
					document.getElementById('konsultasi-deskripsi').value = '';
					document.querySelector('input[name="pilih_guru"]:checked').checked = false;
					await muatSesiKonsultasi();
				} else { alertError(result.message); }
			} catch(e) { alertError("Gagal menghubungi server."); }
		}

		async function muatSesiKonsultasi() {
			const container = document.getElementById('konsultasi-sesi-list');
			container.innerHTML = `<div class="flex items-center justify-center gap-2 py-4"><div class="w-4 h-4 border-2 border-amber-400 border-t-transparent rounded-full animate-spin"></div><p class="text-blue-300/60 text-xs">Memuat sesi...</p></div>`;
			
			try {
				const res = await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify({ action: 'read', sheet: 'Konsultasi' }) });
				const result = await res.json();
				
				if(result.status === 'success') {
					sesiKonsultasiList = result.data.filter(d => d.id_pengguna === penggunaLogin.id_pengguna);
					// Urutkan berdasarkan tanggal update terbaru
					sesiKonsultasiList.sort((a, b) => new Date(b.tanggal_update) - new Date(a.tanggal_update));
					
					// Cek limit sesi
					const sesiAktif = sesiKonsultasiList.filter(s => s.status === 'Aktif');
					const infoBatas = document.getElementById('konsultasi-info-batas');
					if(sesiAktif.length >= 3) infoBatas.classList.remove('hidden'); else infoBatas.classList.add('hidden');

					renderListKonsultasi('semua');
				}
			} catch(e) { container.innerHTML = `<p class="text-red-400/60 text-xs text-center py-4">Gagal memuat data.</p>`; }
		}

		function filterSesiKonsultasi(filter, elBtn) {
			document.querySelectorAll('.sesi-filter-btn').forEach(btn => {
				btn.classList.remove('bg-amber-500', 'text-blue-900', 'border-amber-500');
				btn.classList.add('bg-white/5', 'text-white/60', 'border-white/15');
			});
			elBtn.classList.remove('bg-white/5', 'text-white/60', 'border-white/15');
			elBtn.classList.add('bg-amber-500', 'text-blue-900', 'border-amber-500');
			renderListKonsultasi(filter);
		}

		function renderListKonsultasi(filter) {
			const container = document.getElementById('konsultasi-sesi-list');
			let dataRender = sesiKonsultasiList;
			if(filter !== 'semua') dataRender = dataRender.filter(s => s.status === filter);

			if(dataRender.length === 0) {
				container.innerHTML = `<p class="text-white/40 text-sm text-center py-6 italic">Tidak ada sesi ditemukan.</p>`;
				return;
			}

			const wWarna = { 'Aktif': 'bg-blue-500 text-white', 'Selesai': 'bg-emerald-500 text-white', 'Dibatalkan': 'bg-red-500 text-white' };

			container.innerHTML = dataRender.map(item => {
				let dj = {}; try { dj = JSON.parse(item.data_json); } catch(e){}
				const lastMsg = dj.riwayat_chat && dj.riwayat_chat.length > 0 ? dj.riwayat_chat[dj.riwayat_chat.length - 1] : null;
				
				return `
				<div onclick="bukaPanelChat('${item.id_konsultasi}')" class="bg-white/5 rounded-2xl p-4 border border-white/10 hover:bg-white/10 cursor-pointer transition flex items-center gap-4">
					<div class="w-12 h-12 rounded-full bg-blue-900/50 flex items-center justify-center border border-blue-500/30 shrink-0">
						<i class="ph-fill ph-user-circle text-blue-400 text-2xl"></i>
					</div>
					<div class="flex-1 min-w-0">
						<div class="flex justify-between items-start mb-1">
							<p class="text-white text-sm font-bold truncate">${dj.judul_konsultasi || 'Konsultasi'}</p>
							<span class="text-[8px] font-bold uppercase px-2 py-0.5 rounded-full ${wWarna[item.status]} ml-2 shrink-0">${item.status}</span>
						</div>
						<p class="text-blue-300/70 text-[10px] mb-1"><i class="ph-bold ph-chalkboard-teacher"></i> ${dj.nama_guru}</p>
						<p class="text-white/50 text-xs truncate italic">${lastMsg ? (lastMsg.dari === 'siswa' ? 'Kamu: ' : 'Guru: ') + lastMsg.pesan : 'Belum ada pesan'}</p>
					</div>
				</div>`;
			}).join('');
		}

		// Logika Chat di Sisi Pengguna
		function bukaPanelChat(idSesi) {
			const sesi = sesiKonsultasiList.find(s => s.id_konsultasi === idSesi);
			if (!sesi) return;
			aktifKonsultasiId = idSesi;
			const dj = JSON.parse(sesi.data_json);

			document.getElementById('chat-judul').innerText    = dj.judul_konsultasi;
			document.getElementById('chat-guru').innerText     = "Bersama: " + dj.nama_guru;
			document.getElementById('chat-deskripsi-awal').innerText = dj.riwayat_chat[0].pesan;

			// Status badge
			const badge = document.getElementById('chat-status-badge');
			badge.innerText   = sesi.status;
			badge.className   = `text-[9px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border ${
				sesi.status === 'Aktif'
					? 'bg-blue-500/20 text-blue-300 border-blue-500/30'
					: sesi.status === 'Selesai'
						? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
						: 'bg-red-500/20 text-red-300 border-red-500/30'}`;

			// Tombol batal & input
			const btnBatal  = document.getElementById('btn-batalkan-sesi');
			const inputArea = document.getElementById('chat-input-area');
			if (sesi.status === 'Aktif') {
				btnBatal.classList.remove('hidden');
				inputArea.classList.remove('hidden');
			} else {
				btnBatal.classList.add('hidden');
				inputArea.classList.add('hidden');
			}

			renderIsiChat(dj.riwayat_chat, dj.alasan_tutup);
			document.getElementById('konsultasi-panel-chat').classList.remove('hidden');
		}
		
		// Refresh chat sisi pengguna
		async function refreshChatPengguna() {
			if (!aktifKonsultasiId) return;
			const iconEl = document.getElementById('icon-refresh-chat-pengguna');
			const btnEl  = document.getElementById('btn-refresh-chat-pengguna');
			if (iconEl) iconEl.classList.add('animate-spin');
			if (btnEl)  btnEl.disabled = true;

			try {
				const res    = await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify({ action: 'read', sheet: 'Konsultasi' }) });
				const result = await res.json();

				if (result.status === 'success') {
					const milikSaya = result.data.filter(d => d.id_pengguna === penggunaLogin.id_pengguna);
					milikSaya.sort((a, b) => new Date(b.tanggal_update) - new Date(a.tanggal_update));

					// Cek pesan baru
					const sesiLama   = sesiKonsultasiList.find(s => s.id_konsultasi === aktifKonsultasiId);
					const sesiBaru   = milikSaya.find(s => s.id_konsultasi === aktifKonsultasiId);
					const djLama     = sesiLama ? JSON.parse(sesiLama.data_json) : null;
					const djBaru     = sesiBaru ? JSON.parse(sesiBaru.data_json) : null;
					const adaPesanBaru = djBaru && djLama &&
						djBaru.riwayat_chat.length > djLama.riwayat_chat.length;

					// Update state lokal
					sesiKonsultasiList = milikSaya;

					// Re-render isi chat
					if (djBaru) {
						const msgEl = document.getElementById('chat-messages');
						if (msgEl) {
							const wasAtBottom = msgEl.scrollHeight - msgEl.scrollTop <= msgEl.clientHeight + 50;
							renderIsiChat(djBaru.riwayat_chat, djBaru.alasan_tutup);
							if (wasAtBottom) msgEl.scrollTop = msgEl.scrollHeight;
						}

						// Toast jika ada pesan baru
						if (adaPesanBaru) {
							const toastEl = document.getElementById('toast-pesan-baru-pengguna');
							if (toastEl) {
								toastEl.classList.remove('hidden');
								setTimeout(() => toastEl.classList.add('hidden'), 3000);
							}
						}

						// Refresh list sesi juga
						renderListKonsultasi('semua');
					}
				}
			} catch (e) {
				console.error('Gagal refresh chat pengguna', e);
			} finally {
				if (iconEl) iconEl.classList.remove('animate-spin');
				if (btnEl)  btnEl.disabled = false;
			}
		}

		function tutupPanelChat() {
			aktifKonsultasiId = null;
			document.getElementById('konsultasi-panel-chat').classList.add('hidden');
		}

		function renderIsiChat(riwayat, alasanTutup = "") {
			const container = document.getElementById('chat-messages');
			let html = '';
			
			// Mulai dari index 1 karena index 0 adalah deskripsi awal
			for(let i = 1; i < riwayat.length; i++) {
				const chat = riwayat[i];
				const isSaya = chat.dari === 'siswa';
				const wkt = new Date(chat.waktu).toLocaleTimeString('id-ID', {hour: '2-digit', minute:'2-digit'});
				
				html += `
				<div class="flex flex-col ${isSaya ? 'items-end' : 'items-start'} mb-3">
					<div class="max-w-[80%] ${isSaya ? 'bg-amber-500 text-blue-950 rounded-l-2xl rounded-tr-2xl' : 'bg-white/10 border border-white/10 text-white rounded-r-2xl rounded-tl-2xl'} p-3 shadow-sm">
						<p class="text-xs leading-relaxed break-words whitespace-pre-wrap">${chat.pesan}</p>
					</div>
					<span class="text-[9px] text-white/40 mt-1 mx-1">${wkt}</span>
				</div>`;
			}

			if(alasanTutup) {
				html += `<div class="text-center mt-6 mb-2">
					<span class="bg-red-500/20 border border-red-500/30 text-red-300 text-[10px] px-4 py-1.5 rounded-full font-bold">
						Sesi ditutup: ${alasanTutup}
					</span>
				</div>`;
			}

			if(html === '') html = `<p class="text-blue-300/40 text-xs text-center py-10 italic">Belum ada balasan...</p>`;
			
			container.innerHTML = html;
			container.scrollTop = container.scrollHeight;

			// Batas 20 pesan per sesi
			const infoBatasChat = document.getElementById('chat-batas-info');
			if(riwayat.length >= 21 && document.getElementById('chat-status-badge').innerText === 'AKTIF') { // 1 desc + 20 pesan
				infoBatasChat.classList.remove('hidden');
				document.getElementById('chat-input-area').classList.add('hidden');
			} else {
				infoBatasChat.classList.add('hidden');
			}
		}

		function autoResizeChatInput(el) {
			el.style.height = 'auto';
			el.style.height = (el.scrollHeight) + 'px';
		}

		function hitungKarakterChat(el) {
			document.getElementById('chat-karakter-counter').innerText = `${el.value.length}/500`;
		}

		async function kirimPesanKonsultasi() {
			const input = document.getElementById('chat-input-pesan');
			const pesan = input.value.trim();
			if(!pesan || !aktifKonsultasiId) return;

			const sesi = sesiKonsultasiList.find(s => s.id_konsultasi === aktifKonsultasiId);
			let dj = JSON.parse(sesi.data_json);

			// Update UI Local dulu biar kerasa cepat
			const newChat = { dari: 'siswa', nama: penggunaLogin.nama, pesan: pesan, waktu: new Date().toISOString() };
			dj.riwayat_chat.push(newChat);
			renderIsiChat(dj.riwayat_chat);
			
			input.value = '';
			autoResizeChatInput(input);
			hitungKarakterChat(input);

			// Disable button send temporarily
			const btn = document.getElementById('btn-kirim-pesan');
			btn.disabled = true;
			btn.innerHTML = `<i class="ph-bold ph-spinner animate-spin"></i>`;

			// Kirim ke backend
			try {
				await fetch(GAS_API_URL, {
					method: 'POST',
					body: JSON.stringify({
						action: 'update',
						sheet: 'Konsultasi',
						idField: 'id_konsultasi',
						idValue: aktifKonsultasiId,
						data: { tanggal_update: new Date().toISOString(), data_json: JSON.stringify(dj) }
					})
				});
			} catch(e) {
				alertError("Pesan gagal terkirim (Jaringan error)");
			}
			
			btn.disabled = false;
			btn.innerHTML = `<i class="ph-bold ph-paper-plane-tilt text-base"></i>`;
			muatSesiKonsultasi(); // reload in background
		}

		async function konfirmasiBatalkanSesi() {
			Swal.fire({
				title: 'Batalkan Sesi?',
				text: "Kamu tidak bisa mengirim pesan lagi setelah sesi dibatalkan.",
				icon: 'warning',
				showCancelButton: true,
				confirmButtonColor: '#ef4444',
				cancelButtonColor: '#94a3b8',
				confirmButtonText: 'Ya, Batalkan'
			}).then(async (result) => {
				if(result.isConfirmed) {
					alertLoading("Membatalkan sesi...");
					const sesi = sesiKonsultasiList.find(s => s.id_konsultasi === aktifKonsultasiId);
					let dj = JSON.parse(sesi.data_json);
					dj.ditutup_oleh = "Siswa";
					dj.alasan_tutup = "Dibatalkan oleh siswa";

					try {
						const res = await fetch(GAS_API_URL, {
							method: 'POST',
							body: JSON.stringify({
								action: 'update',
								sheet: 'Konsultasi',
								idField: 'id_konsultasi',
								idValue: aktifKonsultasiId,
								data: { status: 'Dibatalkan', tanggal_update: new Date().toISOString(), data_json: JSON.stringify(dj) }
							})
						});
						const responseJson = await res.json();
						if(responseJson.status === 'success') {
							Swal.fire({ toast:true, position:'top-end', icon:'success', title:'Sesi dibatalkan', showConfirmButton:false, timer:1500 });
							tutupPanelChat();
							muatSesiKonsultasi();
						}
					} catch(e) { alertError("Gagal menghubungi server"); }
				}
			});
		}
		
		async function refreshKonsultasiGuru() {
			const iconEl = document.getElementById('icon-refresh-konsul');
			const btnEl  = document.getElementById('btn-refresh-konsul');
			if (iconEl) iconEl.classList.add('animate-spin');
			if (btnEl)  btnEl.disabled = true;

			try {
				const res    = await fetch(GAS_API_URL, {
					method: 'POST',
					body: JSON.stringify({ action: 'read', sheet: 'Konsultasi' })
				});
				const result = await res.json();

				if (result.status === 'success') {
					// Update data lokal guru
					window._guruDataKonsul = result.data.filter(d => {
						try { return JSON.parse(d.data_json).id_guru === loggedInUser.username; }
						catch(e) { return false; }
					}).sort((a, b) => new Date(b.tanggal_update) - new Date(a.tanggal_update));

					// Re-render list kotak masuk
					const activeTab = document.querySelector('.guru-konsul-tab.text-blue-600');
					const statusTab = activeTab ? activeTab.innerText.trim() : 'Aktif';
					filterGuruKonsul(statusTab, activeTab);
				}
			} catch(e) {
				console.error('Gagal refresh kotak masuk:', e);
			} finally {
				if (iconEl) iconEl.classList.remove('animate-spin');
				if (btnEl)  btnEl.disabled = false;
			}
		}
		
		// ==========================================
		// KONSULTASI - SISI GURU (DASHBOARD)
		// ==========================================
		let aktifKonsulGuruId = null;

		function filterGuruKonsul(status, elBtn) {
			document.querySelectorAll('.guru-konsul-tab').forEach(b => {
				b.classList.remove('bg-white', 'text-blue-600', 'shadow-sm');
				b.classList.add('text-slate-500');
			});
			if (elBtn) {
				elBtn.classList.remove('text-slate-500');
				elBtn.classList.add('bg-white', 'text-blue-600', 'shadow-sm');
			}

			const container = document.getElementById('guru-konsul-list');
			let dataShow = window._guruDataKonsul.filter(d =>
				d.status === status || (status === 'Selesai' && d.status === 'Dibatalkan')
			);

			if (dataShow.length === 0) {
				container.innerHTML = `<p class="text-center text-slate-400 text-xs italic py-10">Tidak ada sesi.</p>`;
				return;
			}

			const wWarna = {
				'Aktif': 'bg-blue-100 text-blue-700',
				'Selesai': 'bg-emerald-100 text-emerald-700',
				'Dibatalkan': 'bg-red-100 text-red-600'
			};

			container.innerHTML = dataShow.map(item => {
				let dj = JSON.parse(item.data_json);
				let unread = item.status === 'Aktif' && dj.riwayat_chat[dj.riwayat_chat.length - 1].dari === 'siswa';

				return `
				<div class="group relative rounded-xl border border-slate-100 bg-white hover:bg-blue-50 transition overflow-hidden ${aktifKonsulGuruId === item.id_konsultasi ? 'ring-2 ring-blue-500' : ''}">
					<!-- Klik area chat -->
					<div onclick="bukaChatGuru('${item.id_konsultasi}')" class="p-3 cursor-pointer pr-10">
						${unread ? `<span class="absolute top-3 right-8 w-2 h-2 bg-red-500 rounded-full"></span>` : ''}
						<p class="font-bold text-slate-800 text-xs truncate">${dj.judul_konsultasi}</p>
						<p class="text-[10px] text-slate-500 mt-1 flex items-center justify-between">
							<span><i class="ph-bold ph-user text-amber-500"></i> ${dj.nama_pengguna}</span>
							<span class="text-[8px] font-bold px-2 py-0.5 rounded-full ${wWarna[item.status] || 'bg-slate-100 text-slate-500'}">${item.status}</span>
						</p>
						<p class="text-[9px] text-slate-400 mt-1">
							${new Date(item.tanggal_update).toLocaleString('id-ID', {day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit'})}
						</p>
					</div>
					<!-- Tombol Hapus per sesi -->
					<button onclick="hapusSatuKonsultasi('${item.id_konsultasi}', event)"
						class="absolute top-2 right-2 w-6 h-6 bg-red-50 text-red-400 rounded-lg flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-red-500 hover:text-white transition"
						title="Hapus sesi ini">
						<i class="ph-bold ph-trash text-[10px]"></i>
					</button>
				</div>`;
			}).join('');
		}
		
		async function hapusSatuKonsultasi(id, event) {
			event.stopPropagation(); // Cegah klik masuk ke chat
			const konfirmasi = await Swal.fire({
				title: 'Hapus sesi ini?',
				text: 'Seluruh riwayat chat dalam sesi ini akan terhapus permanen.',
				icon: 'warning',
				showCancelButton: true,
				confirmButtonColor: '#ef4444',
				cancelButtonColor: '#94a3b8',
				confirmButtonText: 'Ya, Hapus',
				cancelButtonText: 'Batal',
				customClass: { popup: 'rounded-3xl' }
			});
			if (!konfirmasi.isConfirmed) return;

			alertLoading('Menghapus sesi...');
			try {
				const res = await fetch(GAS_API_URL, {
					method: 'POST',
					body: JSON.stringify({
						action: 'delete',
						sheet: 'Konsultasi',
						idField: 'id_konsultasi',
						idValue: id
					})
				});
				const result = await res.json();
				if (result.status === 'success') {
					Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Sesi dihapus!', showConfirmButton: false, timer: 1800, customClass: { popup: 'rounded-2xl' } });
					if (aktifKonsulGuruId === id) tutupPopupChatMobile();
					loadTableData('Konsultasi');
				} else { alertError(result.message); }
			} catch (e) { alertError('Gagal menghapus.'); }
		}

		async function hapusSemuaKonsultasi(statusTarget) {
			const labelMap = { 'Selesai': 'Selesai & Dibatalkan', 'semua': 'SEMUA' };
			const konfirmasi = await Swal.fire({
				title: `Hapus Semua ${labelMap[statusTarget] || statusTarget}?`,
				html: `<p style="color:#64748b;font-size:0.9rem;">Data yang dihapus <strong>tidak bisa dikembalikan</strong>.</p>`,
				icon: 'warning',
				showCancelButton: true,
				confirmButtonColor: '#ef4444',
				cancelButtonColor: '#94a3b8',
				confirmButtonText: 'Ya, Hapus Semua',
				cancelButtonText: 'Batal',
				customClass: { popup: 'rounded-3xl' }
			});
			if (!konfirmasi.isConfirmed) return;

			// Tentukan data yang akan dihapus
			let targetData = window._guruDataKonsul;
			if (statusTarget !== 'semua') {
				targetData = targetData.filter(d => d.status === 'Selesai' || d.status === 'Dibatalkan');
			}

			if (targetData.length === 0) { alertError('Tidak ada data untuk dihapus.'); return; }

			alertLoading(`Menghapus ${targetData.length} sesi...`);
			let berhasil = 0;
			for (const item of targetData) {
				try {
					const res = await fetch(GAS_API_URL, {
						method: 'POST',
						body: JSON.stringify({
							action: 'delete',
							sheet: 'Konsultasi',
							idField: 'id_konsultasi',
							idValue: item.id_konsultasi
						})
					});
					const result = await res.json();
					if (result.status === 'success') berhasil++;
				} catch (e) {}
			}

			Swal.fire({
				icon: berhasil === targetData.length ? 'success' : 'warning',
				title: `${berhasil} dari ${targetData.length} sesi dihapus`,
				confirmButtonColor: '#1e3a8a',
				customClass: { popup: 'rounded-3xl' }
			});
			tutupPopupChatMobile();
			loadTableData('Konsultasi');
		}

		function bukaChatGuru(id) {
			aktifKonsulGuruId = id;
			const item = window._guruDataKonsul.find(d => d.id_konsultasi === id);
			if (!item) return;
			const dj = JSON.parse(item.data_json);

			const isMobile   = window.innerWidth < 768;
			const chatKonten = buatKontenChat(id, item, dj);

			if (isMobile) {
				// Sembunyikan panel desktop, tampilkan popup mobile
				const panelDesktop = document.getElementById('guru-konsul-chat-panel');
				if (panelDesktop) {
					panelDesktop.classList.add('hidden');
					panelDesktop.innerHTML = '';
				}
				const popup = document.getElementById('guru-chat-popup-mobile');
				popup.innerHTML = chatKonten;
				popup.classList.remove('hidden');
			} else {
				// Sembunyikan popup mobile, tampilkan panel desktop
				const popup = document.getElementById('guru-chat-popup-mobile');
				if (popup) {
					popup.classList.add('hidden');
					popup.innerHTML = '';
				}
				const panel = document.getElementById('guru-konsul-chat-panel');
				panel.classList.remove('hidden');
				panel.innerHTML = chatKonten;
			}

			// Scroll ke bawah
			setTimeout(() => {
				const msgEl = document.getElementById('guru-chat-messages');
				if (msgEl) msgEl.scrollTop = msgEl.scrollHeight;
			}, 50);

			// Highlight kartu aktif
			const activeTab = document.querySelector('.guru-konsul-tab.text-blue-600');
			const statusTab = activeTab ? activeTab.innerText.trim() : 'Aktif';
			filterGuruKonsul(statusTab, activeTab);
		}
		
		function buatKontenChat(id, item, dj) {
			const isMobile = window.innerWidth < 768;

			let chatHtml = `
			<div class="h-14 bg-blue-950/80 backdrop-blur border-b border-white/10 px-4 flex items-center justify-between shrink-0">
				<div class="flex items-center gap-3">
					${isMobile ? `
					<button onclick="tutupPopupChatMobile()" class="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center text-white hover:bg-white/20 transition shrink-0">
						<i class="ph-bold ph-arrow-left"></i>
					</button>` : ''}
					<div>
						<h3 class="font-extrabold text-white text-sm leading-tight">${dj.judul_konsultasi}</h3>
						<p class="text-[10px] text-blue-300/70 font-bold">${dj.nama_pengguna} · ${dj.status_pengguna}</p>
					</div>
				</div>
				<div class="flex items-center gap-2">
					<!-- TOMBOL REFRESH GURU -->
					<button onclick="refreshChatGuru('${id}')" id="btn-refresh-chat-guru-${id}"
						class="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white/70 hover:text-white flex items-center justify-center transition"
						title="Refresh pesan">
						<i class="ph-bold ph-arrows-clockwise text-sm" id="icon-refresh-chat-guru-${id}"></i>
					</button>
					${item.status === 'Aktif' ? `
					<button onclick="tutupSesiOlehGuru('${id}')" class="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-3 py-1.5 rounded-xl text-[10px] font-bold hover:bg-emerald-500 hover:text-white transition flex items-center gap-1.5">
						<i class="ph-bold ph-check-square-offset"></i> Tutup Sesi
					</button>` : `
					<span class="px-3 py-1 bg-white/10 text-white/50 text-[10px] font-bold rounded-lg border border-white/10">${item.status}</span>`}
				</div>
			</div>

			<!-- AREA PESAN + TOAST NOTIF -->
			<div class="relative flex-1 overflow-hidden flex flex-col">
				<!-- Toast notif pesan baru -->
				<div id="toast-pesan-baru-guru-${id}"
					class="hidden absolute top-3 left-1/2 -translate-x-1/2 z-10 bg-amber-500 text-blue-900 text-xs font-extrabold px-4 py-2 rounded-full shadow-lg flex items-center gap-2 animate-bounce">
					<i class="ph-fill ph-bell-ringing"></i> Ada pesan baru!
				</div>

				<div id="guru-chat-messages" class="flex-1 overflow-y-auto p-4 space-y-3 bg-[#E2E8F0]/30">
					<div class="bg-white/5 border border-white/10 p-3 rounded-xl mb-4 mx-auto text-center">
						<p class="text-[10px] font-bold text-blue-300/60 uppercase tracking-widest mb-1">Deskripsi Awal Siswa</p>
						<p class="text-xs ${isMobile ? 'text-white/70' : 'text-slate-600'} italic">"${dj.riwayat_chat[0].pesan}"</p>
					</div>
					${renderPesanChat(dj.riwayat_chat, dj.alasan_tutup, isMobile)}
				</div>
			</div>`;

			if (item.status === 'Aktif') {
				chatHtml += `
				<div class="bg-blue-950/50 border-t border-white/10 p-3 shrink-0 flex gap-2">
					<textarea id="guru-input-pesan" rows="1"
						class="flex-1 bg-white/5 border border-white/15 rounded-2xl px-4 py-2.5 text-sm text-white placeholder-white/30 outline-none focus:border-amber-400/50 transition resize-none max-h-28"
						placeholder="Ketik balasan untuk siswa..."
						oninput="this.style.height='auto';this.style.height=this.scrollHeight+'px'"></textarea>
					<button onclick="kirimPesanGuru('${id}')"
						class="w-10 h-10 bg-amber-500 text-blue-900 rounded-2xl flex items-center justify-center hover:bg-amber-400 transition shadow-lg shrink-0 self-end">
						<i class="ph-bold ph-paper-plane-tilt"></i>
					</button>
				</div>`;
			} else {
				chatHtml += `
				<div class="bg-blue-950/50 border-t border-white/10 p-3 shrink-0 text-center text-[10px] text-white/30 font-bold">
					Sesi ini telah berakhir
				</div>`;
			}

			return chatHtml;
		}

		function tutupPopupChatMobile() {
			const popup = document.getElementById('guru-chat-popup-mobile');
			if (popup) {
				popup.classList.add('hidden');
				popup.innerHTML = ''; // Bersihkan konten lama
			}
			aktifKonsulGuruId = null;
		}
		
		// Helper render pesan chat (dipisah agar bisa dipanggil ulang saat refresh)
		function renderPesanChat(riwayat, alasanTutup = "", isMobile = false) {
			let html = '';
			for (let i = 1; i < riwayat.length; i++) {
				const c = riwayat[i];
				const isGuru = c.dari === 'guru';
				const wkt = new Date(c.waktu).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
				html += `
				<div class="flex flex-col ${isGuru ? 'items-end' : 'items-start'}">
					<div class="max-w-[80%] ${isGuru
						? 'bg-blue-600 text-white rounded-l-2xl rounded-tr-2xl'
						: isMobile
							? 'bg-white/10 border border-white/10 text-white rounded-r-2xl rounded-tl-2xl'
							: 'bg-white border border-slate-200 text-slate-700 rounded-r-2xl rounded-tl-2xl'} p-3 shadow-sm">
						<p class="text-xs leading-relaxed break-words whitespace-pre-wrap">${c.pesan}</p>
					</div>
					<span class="${isMobile ? 'text-white/30' : 'text-slate-400'} text-[9px] mt-0.5 mx-1">${wkt}</span>
				</div>`;
			}
			if (alasanTutup) {
				html += `
				<div class="text-center mt-4">
					<span class="${isMobile ? 'bg-white/10 text-white/50 border-white/10' : 'bg-slate-100 text-slate-500 border-slate-200'} px-3 py-1 rounded-full text-[10px] font-bold border">
						Sesi ditutup: ${alasanTutup}
					</span>
				</div>`;
			}
			return html || `<p class="text-blue-300/40 text-xs text-center py-10 italic">Belum ada balasan...</p>`;
		}

		// Refresh chat guru
		async function refreshChatGuru(id) {
			const iconEl = document.getElementById(`icon-refresh-chat-guru-${id}`);
			const btnEl  = document.getElementById(`btn-refresh-chat-guru-${id}`);
			if (iconEl) iconEl.classList.add('animate-spin');
			if (btnEl)  btnEl.disabled = true;

			try {
				const res    = await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify({ action: 'read', sheet: 'Konsultasi' }) });
				const result = await res.json();

				if (result.status === 'success') {
					// Update data lokal guru
					const dataBaruGuru = result.data.filter(d => {
						try { return JSON.parse(d.data_json).id_guru === loggedInUser.username; } catch(e) { return false; }
					}).sort((a, b) => new Date(b.tanggal_update) - new Date(a.tanggal_update));

					// Cek apakah ada pesan baru
					const itemLama  = window._guruDataKonsul.find(d => d.id_konsultasi === id);
					const itemBaru  = dataBaruGuru.find(d => d.id_konsultasi === id);
					const djLama    = itemLama ? JSON.parse(itemLama.data_json) : null;
					const djBaru    = itemBaru ? JSON.parse(itemBaru.data_json) : null;
					const adaPesanBaru = djBaru && djLama &&
						djBaru.riwayat_chat.length > djLama.riwayat_chat.length;

					// Update state global
					window._guruDataKonsul = dataBaruGuru;

					// Re-render isi chat
					if (itemBaru && djBaru) {
						const isMobile   = window.innerWidth < 768;
						const msgContainer = document.getElementById('guru-chat-messages');
						if (msgContainer) {
							const wasAtBottom = msgContainer.scrollHeight - msgContainer.scrollTop <= msgContainer.clientHeight + 50;
							msgContainer.innerHTML = `
							<div class="bg-white/5 border border-white/10 p-3 rounded-xl mb-4 mx-auto text-center">
								<p class="text-[10px] font-bold text-blue-300/60 uppercase tracking-widest mb-1">Deskripsi Awal Siswa</p>
								<p class="text-xs ${isMobile ? 'text-white/70' : 'text-slate-600'} italic">"${djBaru.riwayat_chat[0].pesan}"</p>
							</div>
							${renderPesanChat(djBaru.riwayat_chat, djBaru.alasan_tutup, isMobile)}`;
							if (wasAtBottom) msgContainer.scrollTop = msgContainer.scrollHeight;
						}

						// Refresh list sesi juga
						const activeTab = document.querySelector('.guru-konsul-tab.text-blue-600');
						const statusTab = activeTab ? activeTab.innerText.trim() : 'Aktif';
						filterGuruKonsul(statusTab, activeTab);

						// Tampilkan toast jika ada pesan baru
						if (adaPesanBaru) {
							const toastEl = document.getElementById(`toast-pesan-baru-guru-${id}`);
							if (toastEl) {
								toastEl.classList.remove('hidden');
								setTimeout(() => toastEl.classList.add('hidden'), 3000);
							}
						}
					}
				}
			} catch (e) {
				console.error('Gagal refresh chat guru', e);
			} finally {
				if (iconEl) iconEl.classList.remove('animate-spin');
				if (btnEl)  btnEl.disabled = false;
			}
		}

		async function kirimPesanGuru(id) {
			const input = document.getElementById('guru-input-pesan');
			const pesan = input.value.trim();
			if(!pesan) return;

			const itemIndex = window._guruDataKonsul.findIndex(d => d.id_konsultasi === id);
			let item = window._guruDataKonsul[itemIndex];
			let dj = JSON.parse(item.data_json);

			dj.riwayat_chat.push({ dari: 'guru', nama: loggedInUser.nama_lengkap, pesan: pesan, waktu: new Date().toISOString() });
			
			// Update local state untuk UI Realtime feel
			item.data_json = JSON.stringify(dj);
			item.tanggal_update = new Date().toISOString();
			bukaChatGuru(id); // re-render chat
			filterGuruKonsul('Aktif', document.querySelector('.guru-konsul-tab.text-blue-600')); // refresh sort

			// Simpan ke DB
			fetch(GAS_API_URL, {
				method: 'POST',
				body: JSON.stringify({ action: 'update', sheet: 'Konsultasi', idField: 'id_konsultasi', idValue: id, data: { tanggal_update: item.tanggal_update, data_json: item.data_json } })
			});
		}

		function tutupSesiOlehGuru(id) {
			Swal.fire({
				title: 'Tutup Sesi Konsultasi?',
				input: 'text',
				inputLabel: 'Tulis ringkasan/alasan penutupan sesi',
				inputPlaceholder: 'Contoh: Masalah terselesaikan, siswa sudah paham.',
				showCancelButton: true,
				confirmButtonText: 'Tutup Sesi',
				confirmButtonColor: '#10b981',
				cancelButtonText: 'Batal',
				preConfirm: (alasan) => {
					if(!alasan) Swal.showValidationMessage("Alasan/ringkasan wajib diisi!");
					return alasan;
				}
			}).then((res) => {
				if(res.isConfirmed) {
					alertLoading("Menutup Sesi...");
					const item = window._guruDataKonsul.find(d => d.id_konsultasi === id);
					let dj = JSON.parse(item.data_json);
					dj.ditutup_oleh = "Guru BK";
					dj.alasan_tutup = res.value;

					fetch(GAS_API_URL, {
						method: 'POST',
						body: JSON.stringify({ action: 'update', sheet: 'Konsultasi', idField: 'id_konsultasi', idValue: id, data: { status: 'Selesai', tanggal_update: new Date().toISOString(), data_json: JSON.stringify(dj) } })
					}).then(r => r.json()).then(resp => {
						if(resp.status === 'success') {
							Swal.fire({toast:true, icon:'success', title:'Sesi berhasil ditutup', timer:2000, showConfirmButton:false});
							loadTableData("Konsultasi"); // Reload full data
						}
					});
				}
			});
		}
		
		async function toggleModerasi(sheetMenu, idValue, statusBaru) {
			alertLoading("Memperbarui status...");
			let idField = sheetMenu === "Testimoni" ? "id_testimoni" : "id_qna";
			
			try {
				let res = await fetch(GAS_API_URL, {
					method: "POST",
					body: JSON.stringify({
						action: "update",
						sheet: sheetMenu,
						idField: idField,
						idValue: idValue,
						data: { status_tampil: statusBaru }
					})
				});
				let result = await res.json();
				if(result.status === "success") {
					Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Status diperbarui', showConfirmButton: false, timer: 1500 });
					loadTableData(sheetMenu);
				} else {
					alertError(result.message);
				}
			} catch(e) {
				alertError("Gagal memperbarui status.");
			}
		}
		
		// ==========================================
		// LAYANAN IZIN (SISI PENGGUNA)
		// ==========================================
		let izinJenisPilihan = '';
		let izinSuratUploading = false;
		let stateIzinPengguna = { data: [], filtered: [], halaman: 1, perHalaman: 3 };

		function pilihJenisIzin(jenis, elBtn) {
			izinJenisPilihan = jenis;
			document.querySelectorAll('.izin-jenis-btn').forEach(btn => {
				btn.classList.remove('border-violet-400', 'bg-violet-500/20', 'text-violet-300');
				btn.classList.add('border-white/15', 'text-white/60');
			});
			elBtn.classList.remove('border-white/15', 'text-white/60');
			elBtn.classList.add('border-violet-400', 'bg-violet-500/20', 'text-violet-300');

			// Tampilkan upload surat hanya jika Sakit
			const uploadWrap = document.getElementById('izin-upload-wrap');
			if(jenis === 'Sakit') {
				uploadWrap.classList.remove('hidden');
			} else {
				uploadWrap.classList.add('hidden');
				hapusSuratIzin();
			}
		}

		let izinSuratBerkas = null;   // berkas siap unggah (belum ke Drive)
		async function handleUploadSuratIzin(input) {
			const file = input.files[0];
			izinSuratBerkas = null;
			if(!file) return;
			izinSuratUploading = true;
			alertLoading('Memproses berkas...');
			try {
				const siap = await siapkanBerkas(file);
				izinSuratBerkas = siap;
				document.getElementById('izin-surat-url').value = '';
				document.getElementById('izin-surat-nama').innerText = siap.name + ' (' + siap.kb + ' KB) — diunggah saat Kirim';
				document.getElementById('izin-surat-preview').classList.remove('hidden');
				document.getElementById('izin-surat-btn').classList.add('hidden');
				Swal.close();
			} catch(e) {
				alertError(e.message || 'Gagal memproses berkas.');
				input.value = '';
			} finally {
				izinSuratUploading = false;
			}
		}

		function hapusSuratIzin() {
			izinSuratBerkas = null;
			document.getElementById('izin-surat-url').value = '';
			document.getElementById('izin-surat-input').value = '';
			document.getElementById('izin-surat-preview').classList.add('hidden');
			document.getElementById('izin-surat-btn').classList.remove('hidden');
			document.getElementById('izin-surat-nama').innerText = '-';
		}

		async function bukaLayananIzin() {
			if(!penggunaLogin) return;
			izinJenisPilihan = '';
			document.querySelectorAll('.izin-jenis-btn').forEach(btn => {
				btn.classList.remove('border-violet-400', 'bg-violet-500/20', 'text-violet-300');
				btn.classList.add('border-white/15', 'text-white/60');
			});
			document.getElementById('izin-tgl-mulai').value = '';
			document.getElementById('izin-tgl-selesai').value = '';
			document.getElementById('izin-keterangan').value = '';
			document.getElementById('izin-ket-counter').innerText = '0/300';
			document.getElementById('izin-upload-wrap').classList.add('hidden');
			hapusSuratIzin();

			// Muat daftar guru (reuse dataGuruBKAktif jika sudah ada)
			await muatDaftarGuruIzin();
			await muatRiwayatIzin();
		}

		async function muatDaftarGuruIzin() {
			const container = document.getElementById('izin-list-guru');
			try {
				if(dataGuruBKAktif.length === 0) {
					const res = await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify({ action: 'read', sheet: 'Guru' }) });
					const result = await res.json();
					if(result.status === 'success') dataGuruBKAktif = result.data.filter(g => g.status_akun === 'Aktif');
				}
				if(dataGuruBKAktif.length === 0) {
					container.innerHTML = `<p class="text-xs text-red-400 italic">Tidak ada Guru BK aktif.</p>`;
					return;
				}
				container.innerHTML = dataGuruBKAktif.map(g => `
					<label class="flex items-center gap-3 p-3 rounded-xl border border-white/10 bg-white/5 cursor-pointer hover:bg-white/10 transition">
						<input type="radio" name="pilih_guru_izin" value="${g.username}" class="w-4 h-4 text-violet-500 bg-transparent border-white/20 focus:ring-violet-500 focus:ring-2">
						<div class="flex items-center gap-3 flex-1">
							<img src="${fixDriveUrl(g.url_foto_profil)}"
								onerror="this.src='https://ui-avatars.com/api/?name=${encodeURIComponent(g.nama_lengkap)}&background=1e3a8a&color=fff'"
								class="w-8 h-8 rounded-full object-cover shrink-0">
							<div>
								<p class="text-white text-xs font-bold">${g.nama_lengkap}</p>
								<p class="text-blue-300/60 text-[10px]">NIP: ${g.nip_nuptk || '-'}</p>
							</div>
						</div>
					</label>`).join('');
			} catch(e) {
				container.innerHTML = `<p class="text-xs text-red-400">Gagal memuat daftar guru.</p>`;
			}
		}

		// Counter keterangan
		document.addEventListener('DOMContentLoaded', () => {
			const ketEl = document.getElementById('izin-keterangan');
			if(ketEl) ketEl.addEventListener('input', function() {
				document.getElementById('izin-ket-counter').innerText = `${this.value.length}/300`;
			});
		});

		async function kirimPengajuanIzin() {
			if(!penggunaLogin) return;

			const guruTerpilih = document.querySelector('input[name="pilih_guru_izin"]:checked');
			const tglMulai    = document.getElementById('izin-tgl-mulai').value;
			const tglSelesai  = document.getElementById('izin-tgl-selesai').value;
			const keterangan  = document.getElementById('izin-keterangan').value.trim();
			let suratUrl      = document.getElementById('izin-surat-url').value;

			if(!guruTerpilih)  { alertError('Pilih Guru BK terlebih dahulu!'); return; }
			if(!izinJenisPilihan) { alertError('Pilih jenis izin terlebih dahulu!'); return; }
			if(!tglMulai)      { alertError('Tanggal mulai wajib diisi!'); return; }
			if(!tglSelesai)    { alertError('Tanggal selesai wajib diisi!'); return; }
			if(tglSelesai < tglMulai) { alertError('Tanggal selesai tidak boleh sebelum tanggal mulai!'); return; }
			if(!keterangan)    { alertError('Keterangan wajib diisi!'); return; }
			if(izinSuratUploading) { alertError('Tunggu surat selesai diunggah!'); return; }

			const guruData = dataGuruBKAktif.find(g => g.username === guruTerpilih.value);
			alertLoading(izinSuratBerkas ? 'Mengunggah surat lalu mengirim pengajuan...' : 'Mengirim pengajuan izin...');
			if(izinSuratBerkas) {
				const up = await unggahBerkas(izinSuratBerkas);
				if(!up.ok) { alertError(up.message); return; }
				suratUrl = up.url;
			}

			const now = new Date();
			const idBaru = 'IZN-' + Date.now();

			const payload = {
				action: 'create',
				sheet: 'Izin',
				data: {
					id_izin: idBaru,
					id_pengguna: penggunaLogin.id_pengguna,
					status: 'Masuk',
					tanggal_izin: now.toISOString().split('T')[0],
					data_json: JSON.stringify({
						jenis_izin: izinJenisPilihan,
						nama_pengguna: penggunaLogin.nama,
						status_pengguna: penggunaLogin.status || '-',
						kelas: penggunaLogin.kelas || '-',
						tanggal_izin_mulai: tglMulai,
						tanggal_izin_selesai: tglSelesai,
						keterangan: keterangan,
						url_surat: suratUrl,
						id_guru: guruData.username,
						nama_guru: guruData.nama_lengkap,
						catatan_guru: '',
						tanggal_proses: ''
					})
				}
			};

			try {
				const res = await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify(payload) });
				const result = await res.json();
				if(result.status === 'success') {
					Swal.fire({
						icon: 'success',
						title: 'Pengajuan Terkirim! 📋',
						html: `<p style="color:#64748b;font-size:0.9rem;">Izin <strong>${izinJenisPilihan}</strong> kamu telah dikirim ke <strong>${guruData.nama_lengkap}</strong> dan menunggu konfirmasi.</p>`,
						confirmButtonText: 'Pantau Status',
						confirmButtonColor: '#1e3a8a',
						customClass: { popup: 'rounded-3xl' }
					});
					// Reset form
					izinJenisPilihan = '';
					document.querySelectorAll('.izin-jenis-btn').forEach(btn => {
						btn.classList.remove('border-violet-400', 'bg-violet-500/20', 'text-violet-300');
						btn.classList.add('border-white/15', 'text-white/60');
					});
					document.getElementById('izin-tgl-mulai').value = '';
					document.getElementById('izin-tgl-selesai').value = '';
					document.getElementById('izin-keterangan').value = '';
					document.getElementById('izin-ket-counter').innerText = '0/300';
					document.getElementById('izin-upload-wrap').classList.add('hidden');
					hapusSuratIzin();
					document.querySelector('input[name="pilih_guru_izin"]:checked').checked = false;
					await muatRiwayatIzin();
				} else { alertError(result.message); }
			} catch(e) { alertError('Gagal menghubungi server.'); }
		}

		async function muatRiwayatIzin() {
			const container  = document.getElementById('izin-pengguna-list');
			const paginasiEl = document.getElementById('izin-pengguna-paginasi');
			if(!container) return;
			container.innerHTML = `<div class="flex items-center justify-center gap-2 py-4"><div class="w-4 h-4 border-2 border-violet-400 border-t-transparent rounded-full animate-spin"></div><p class="text-blue-300/60 text-xs">Memuat...</p></div>`;
			if(paginasiEl) paginasiEl.innerHTML = '';

			try {
				const res = await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify({ action: 'read', sheet: 'Izin' }) });
				const result = await res.json();
				if(result.status === 'success') {
					const milik = result.data
						.filter(d => d.id_pengguna === penggunaLogin.id_pengguna)
						.sort((a, b) => b.tanggal_izin.localeCompare(a.tanggal_izin));

					stateIzinPengguna.data     = milik;
					stateIzinPengguna.filtered = milik;
					stateIzinPengguna.halaman  = 1;

					// Reset filter ke Semua
					document.querySelectorAll('.izin-filter-btn').forEach((btn, i) => {
						btn.className = i === 0
							? "izin-filter-btn px-4 py-1.5 rounded-full text-[10px] font-bold border transition bg-amber-500 text-blue-900 border-amber-500"
							: "izin-filter-btn px-4 py-1.5 rounded-full text-[10px] font-bold border transition bg-white/5 text-white/60 border-white/15 hover:border-amber-400/50 hover:text-white";
					});
					renderDataIzinPengguna();
				}
			} catch(e) {
				container.innerHTML = `<p class="text-red-400/60 text-sm text-center py-6">Gagal memuat riwayat.</p>`;
			}
		}

		function filterIzinPengguna(status, elBtn) {
			document.querySelectorAll('.izin-filter-btn').forEach(btn => {
				btn.className = "izin-filter-btn px-4 py-1.5 rounded-full text-[10px] font-bold border transition bg-white/5 text-white/60 border-white/15 hover:border-amber-400/50 hover:text-white";
			});
			elBtn.className = "izin-filter-btn px-4 py-1.5 rounded-full text-[10px] font-bold border transition bg-amber-500 text-blue-900 border-amber-500";

			stateIzinPengguna.filtered = status === 'Semua'
				? stateIzinPengguna.data
				: stateIzinPengguna.data.filter(d => d.status === status);
			stateIzinPengguna.halaman = 1;
			renderDataIzinPengguna();
		}

		function renderDataIzinPengguna() {
			const listEl     = document.getElementById('izin-pengguna-list');
			const paginasiEl = document.getElementById('izin-pengguna-paginasi');
			if(!listEl) return;

			const { filtered, halaman, perHalaman } = stateIzinPengguna;
			const totalHalaman = Math.ceil(filtered.length / perHalaman);
			const start = (halaman - 1) * perHalaman;
			const slice = filtered.slice(start, start + perHalaman);

			if(filtered.length === 0) {
				listEl.innerHTML = `<p class="text-blue-300/60 text-sm text-center py-6 italic">Tidak ada izin ditemukan.</p>`;
				if(paginasiEl) paginasiEl.innerHTML = '';
				return;
			}

			listEl.innerHTML = slice.map(renderItemIzinPengguna).join('');

			if(paginasiEl) {
				if(totalHalaman <= 1) {
					paginasiEl.innerHTML = '';
				} else {
					let tombol = [];
					for(let i = 1; i <= totalHalaman; i++) {
						tombol.push(`<button onclick="gantiHalamanIzinPengguna(${i})"
							class="w-7 h-7 rounded-lg text-[10px] font-extrabold transition ${i === halaman ? 'bg-amber-500 text-blue-900' : 'bg-white/5 text-white/60 hover:bg-white/10'}">${i}</button>`);
					}
					paginasiEl.innerHTML = `
					<div class="flex items-center justify-center gap-1 mt-2">
						<button onclick="gantiHalamanIzinPengguna(${halaman-1})" ${halaman===1?'disabled':''}
							class="w-7 h-7 rounded-lg text-[10px] font-extrabold transition ${halaman===1?'text-white/20 cursor-not-allowed':'bg-white/5 text-white/60 hover:bg-white/10'}">«</button>
						${tombol.join('')}
						<button onclick="gantiHalamanIzinPengguna(${halaman+1})" ${halaman===totalHalaman?'disabled':''}
							class="w-7 h-7 rounded-lg text-[10px] font-extrabold transition ${halaman===totalHalaman?'text-white/20 cursor-not-allowed':'bg-white/5 text-white/60 hover:bg-white/10'}">»</button>
					</div>`;
				}
			}
		}

		function gantiHalamanIzinPengguna(h) {
			stateIzinPengguna.halaman = h;
			renderDataIzinPengguna();
			document.getElementById('izin-pengguna-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
		}

		function renderItemIzinPengguna(item) {
			let dj = {};
			try { dj = JSON.parse(item.data_json); } catch(e){}

			const statusWarna = {
				'Masuk':     'bg-blue-500/20 text-blue-300 border-blue-500/30',
				'Disetujui': 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
				'Ditolak':   'bg-red-500/20 text-red-300 border-red-500/30',
			};
			const sw = statusWarna[item.status] || 'bg-slate-500/20 text-slate-300 border-slate-500/30';
			const stripColor = item.status === 'Disetujui' ? 'bg-emerald-400' : item.status === 'Ditolak' ? 'bg-red-500' : 'bg-violet-400';
			const ikonJenis  = dj.jenis_izin === 'Sakit' ? 'ph-first-aid' : 'ph-calendar-x';

			return `
			<div class="bg-white/5 rounded-2xl border border-white/10 overflow-hidden hover:bg-white/10 transition">
				<div class="h-1 w-full ${stripColor}"></div>
				<div class="p-5">
					<div class="flex items-start justify-between gap-3 mb-4">
						<div class="flex items-center gap-3">
							<div class="w-10 h-10 rounded-xl bg-violet-500/20 flex items-center justify-center shrink-0">
								<i class="ph-fill ${ikonJenis} text-violet-400 text-xl"></i>
							</div>
							<div>
								<p class="text-white font-extrabold text-sm">${dj.jenis_izin || '-'}</p>
								<p class="text-blue-300/60 text-[10px] mt-0.5 flex items-center gap-1">
									<i class="ph-bold ph-calendar-blank"></i>
									${formatTanggal(dj.tanggal_izin_mulai)}
									${dj.tanggal_izin_mulai !== dj.tanggal_izin_selesai ? ` <span class="text-white/30">→</span> ${formatTanggal(dj.tanggal_izin_selesai)}` : ''}
								</p>
							</div>
						</div>
						<span class="shrink-0 text-[9px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border ${sw}">${item.status}</span>
					</div>

					<div class="bg-white/5 rounded-xl p-3 mb-3">
						<p class="text-[9px] font-bold text-blue-300/60 uppercase tracking-widest mb-1">Keterangan</p>
						<p class="text-white/80 text-xs leading-relaxed">${dj.keterangan || '-'}</p>
					</div>

					<div class="flex items-center justify-between text-[10px] text-blue-300/50 font-bold mb-3">
						<span class="flex items-center gap-1">
							<i class="ph-bold ph-chalkboard-teacher text-amber-400"></i> ${dj.nama_guru || '-'}
						</span>
						${dj.url_surat ? `
						<a href="${dj.url_surat}" target="_blank"
							class="flex items-center gap-1 text-violet-400 hover:text-violet-300 transition">
							<i class="ph-bold ph-file-text"></i> Lihat Surat
						</a>` : ''}
					</div>

					${dj.catatan_guru ? `
					<div class="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-3">
						<p class="text-[9px] font-bold text-emerald-400 uppercase tracking-widest mb-1 flex items-center gap-1">
							<i class="ph-fill ph-chalkboard-teacher"></i> Catatan Guru BK
						</p>
						<p class="text-white/80 text-xs leading-relaxed">${dj.catatan_guru}</p>
						<p class="text-emerald-400/50 text-[9px] mt-1">
							<i class="ph-bold ph-calendar-check"></i> ${formatTanggal(dj.tanggal_proses)}
						</p>
					</div>` : ''}

					${item.status === 'Ditolak' && dj.catatan_guru ? `
					<div class="bg-red-500/10 border border-red-500/20 rounded-xl p-3 mt-3">
						<p class="text-[9px] font-bold text-red-400 uppercase tracking-widest mb-1 flex items-center gap-1">
							<i class="ph-fill ph-x-circle"></i> Alasan Penolakan
						</p>
						<p class="text-white/80 text-xs">${dj.catatan_guru}</p>
					</div>` : ''}
				</div>
			</div>`;
		}
		
		// ==========================================
		// IZIN - RENDER & PROSES SISI GURU
		// ==========================================
		function renderItemIzinGuru(row) {
			let dj = {};
			try { dj = JSON.parse(row.data_json); } catch(e) {}
			const rowId = row[tableHeaders[0]];

			const statusWarna = {
				'Masuk':     { badge: 'bg-violet-50 text-violet-600 border-violet-200', strip: 'bg-violet-400' },
				'Disetujui': { badge: 'bg-emerald-50 text-emerald-600 border-emerald-200', strip: 'bg-emerald-400' },
				'Ditolak':   { badge: 'bg-red-50 text-red-600 border-red-200', strip: 'bg-red-500' },
			};
			const sw = statusWarna[row.status] || statusWarna['Masuk'];
			const ikonJenis = dj.jenis_izin === 'Sakit' ? 'ph-first-aid' : 'ph-calendar-x';
			const namaPeran = getInfoPengguna(row.id_pengguna);

			return `
			<div class="bg-white rounded-[1.5rem] border border-slate-100 shadow-sm hover:shadow-md transition overflow-hidden">
				<div class="h-1.5 w-full ${sw.strip}"></div>
				<div class="p-6">

					<!-- Header -->
					<div class="flex items-start justify-between gap-4 mb-5">
						<div class="flex items-start gap-3 flex-1">
							<div class="w-11 h-11 rounded-2xl bg-violet-50 flex items-center justify-center shrink-0">
								<i class="ph-fill ${ikonJenis} text-violet-500 text-xl"></i>
							</div>
							<div>
								<p class="font-extrabold text-slate-900 text-sm">${dj.jenis_izin || '-'}</p>
								<p class="text-slate-400 text-[10px] mt-0.5 font-bold flex items-center gap-1.5 flex-wrap">
									<span class="flex items-center gap-1">
										<i class="ph-bold ph-user text-blue-400"></i> ${dj.nama_pengguna || '-'}
									</span>
									<span class="text-slate-200">·</span>
									<span>${namaPeran}</span>
									<span class="text-slate-200">·</span>
									<span class="flex items-center gap-1">
										<i class="ph-bold ph-calendar-blank text-blue-400"></i>
										${formatTanggal(row.tanggal_izin)}
									</span>
								</p>
							</div>
						</div>
						<span class="shrink-0 text-[9px] font-bold uppercase tracking-wider px-3 py-1.5 rounded-full border ${sw.badge}">
							${row.status}
						</span>
					</div>

					<!-- Detail Tanggal Izin -->
					<div class="bg-slate-50 rounded-2xl p-4 mb-4 grid grid-cols-2 md:grid-cols-3 gap-3">
						<div>
							<p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Jenis</p>
							<p class="text-slate-800 text-xs font-bold">${dj.jenis_izin || '-'}</p>
						</div>
						<div>
							<p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Mulai</p>
							<p class="text-slate-800 text-xs font-bold">${formatTanggal(dj.tanggal_izin_mulai)}</p>
						</div>
						<div>
							<p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Selesai</p>
							<p class="text-slate-800 text-xs font-bold">${formatTanggal(dj.tanggal_izin_selesai)}</p>
						</div>
					</div>

					<!-- Keterangan -->
					<div class="bg-slate-50 rounded-xl p-4 mb-4">
						<p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-2">Keterangan Pengaju</p>
						<p class="text-slate-700 text-sm leading-relaxed italic">"${dj.keterangan || '-'}"</p>
					</div>

					<!-- Surat (jika ada) -->
					${dj.url_surat ? `
					<div class="mb-4">
						<a href="${dj.url_surat}" target="_blank"
							class="inline-flex items-center gap-2 bg-violet-50 text-violet-600 border border-violet-200 px-4 py-2.5 rounded-xl text-xs font-bold hover:bg-violet-100 transition">
							<i class="ph-fill ph-file-text text-base"></i> Lihat Surat Keterangan
							<i class="ph-bold ph-arrow-square-out text-xs"></i>
						</a>
					</div>` : ''}

					<!-- Catatan Guru (jika sudah diproses) -->
					${dj.catatan_guru ? `
					<div class="${row.status === 'Disetujui' ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'} border rounded-xl p-4 mb-4">
						<p class="text-[9px] font-bold ${row.status === 'Disetujui' ? 'text-emerald-600' : 'text-red-600'} uppercase tracking-widest mb-1.5 flex items-center gap-1">
							<i class="ph-fill ph-chalkboard-teacher"></i>
							${row.status === 'Disetujui' ? 'Catatan Persetujuan' : 'Alasan Penolakan'}
						</p>
						<p class="text-slate-700 text-xs leading-relaxed">${dj.catatan_guru}</p>
						<p class="text-slate-400 text-[9px] mt-2 flex items-center gap-1">
							<i class="ph-bold ph-calendar-check"></i> Diproses: ${formatTanggal(dj.tanggal_proses)}
						</p>
					</div>` : ''}

					<!-- Tombol Aksi Guru -->
					<div class="flex items-center gap-2 pt-4 border-t border-slate-100 flex-wrap">
						${row.status === 'Masuk' ? `
						<button onclick="formProsesIzin('${rowId}', 'Disetujui')"
							class="flex items-center gap-2 bg-emerald-500 text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-emerald-600 hover:-translate-y-0.5 transition shadow-sm">
							<i class="ph-bold ph-check-circle"></i> Setujui
						</button>
						<button onclick="formProsesIzin('${rowId}', 'Ditolak')"
							class="flex items-center gap-2 bg-red-100 text-red-600 px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-red-500 hover:text-white transition">
							<i class="ph-bold ph-x-circle"></i> Tolak
						</button>` : `
						<span class="flex items-center gap-1.5 text-xs font-bold px-4 py-2.5 rounded-xl border
							${row.status === 'Disetujui'
								? 'text-emerald-500 bg-emerald-50 border-emerald-200'
								: 'text-red-500 bg-red-50 border-red-200'}">
							<i class="ph-fill ${row.status === 'Disetujui' ? 'ph-check-circle' : 'ph-x-circle'}"></i>
							${row.status === 'Disetujui' ? 'Izin Disetujui' : 'Izin Ditolak'}
						</span>
						<button onclick="formProsesIzin('${rowId}', 'edit')"
							class="flex items-center gap-2 bg-slate-100 text-slate-600 px-4 py-2.5 rounded-xl font-bold text-xs hover:bg-slate-200 transition">
							<i class="ph-bold ph-pencil-simple"></i> Edit
						</button>`}

						<div class="ml-auto">
							<button onclick="hapusData('${rowId}')"
								class="w-9 h-9 bg-red-50 text-red-400 rounded-xl hover:bg-red-500 hover:text-white transition flex items-center justify-center"
								title="Hapus">
								<i class="ph-bold ph-trash text-sm"></i>
							</button>
						</div>
					</div>

				</div>
			</div>`;
		}

		async function formProsesIzin(idIzin, aksi) {
			const row = tableData.find(r => r[tableHeaders[0]] === idIzin);
			if(!row) return;
			let dj = {};
			try { dj = JSON.parse(row.data_json); } catch(e) {}

			const judulMap = {
				'Disetujui': '✅ Setujui Izin',
				'Ditolak':   '❌ Tolak Izin',
				'edit':      '✏️ Edit Keputusan'
			};

			const { value: formValues } = await Swal.fire({
				title: judulMap[aksi] || 'Proses Izin',
				html: `
				<div style="text-align:left;display:flex;flex-direction:column;gap:12px;">

					<!-- Info Ringkas -->
					<div style="background:#f8fafc;border-radius:0.75rem;padding:12px 16px;border:1px solid #e2e8f0;">
						<p style="font-size:0.65rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:4px;">Pengaju</p>
						<p style="font-size:0.875rem;font-weight:700;color:#0f172a;margin-bottom:2px;">${dj.nama_pengguna} — ${dj.jenis_izin}</p>
						<p style="font-size:0.75rem;color:#64748b;">
							${formatTanggal(dj.tanggal_izin_mulai)}
							${dj.tanggal_izin_mulai !== dj.tanggal_izin_selesai ? ' s/d ' + formatTanggal(dj.tanggal_izin_selesai) : ''}
						</p>
					</div>

					<!-- Keputusan (jika edit, bisa ubah) -->
					${aksi === 'edit' ? `
					<div>
						<label style="font-size:0.65rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;display:block;margin-bottom:6px;">Ubah Keputusan</label>
						<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
							<button type="button" onclick="document.getElementById('izin-keputusan-edit').value='Disetujui';this.style.background='#d1fae5';this.style.color='#059669';document.querySelectorAll('.izin-keputusan-opt')[1].style.background='';document.querySelectorAll('.izin-keputusan-opt')[1].style.color='';"
								class="izin-keputusan-opt" style="padding:10px;border:2px solid #e2e8f0;border-radius:0.75rem;font-size:0.75rem;font-weight:700;cursor:pointer;transition:all 0.2s;background:${row.status === 'Disetujui' ? '#d1fae5' : ''};color:${row.status === 'Disetujui' ? '#059669' : ''};">
								✅ Disetujui
							</button>
							<button type="button" onclick="document.getElementById('izin-keputusan-edit').value='Ditolak';this.style.background='#fee2e2';this.style.color='#dc2626';document.querySelectorAll('.izin-keputusan-opt')[0].style.background='';document.querySelectorAll('.izin-keputusan-opt')[0].style.color='';"
								class="izin-keputusan-opt" style="padding:10px;border:2px solid #e2e8f0;border-radius:0.75rem;font-size:0.75rem;font-weight:700;cursor:pointer;transition:all 0.2s;background:${row.status === 'Ditolak' ? '#fee2e2' : ''};color:${row.status === 'Ditolak' ? '#dc2626' : ''};">
								❌ Ditolak
							</button>
						</div>
						<input type="hidden" id="izin-keputusan-edit" value="${row.status}">
					</div>` : ''}

					<!-- Catatan -->
					<div>
						<label style="font-size:0.65rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;display:block;margin-bottom:6px;">
							${aksi === 'Ditolak' ? 'Alasan Penolakan' : 'Catatan untuk Siswa'}
							<span style="color:#ef4444;"> *</span>
						</label>
						<textarea id="izin-catatan-guru" rows="3"
							style="width:100%;background:#f8fafc;border:2px solid #e2e8f0;border-radius:0.875rem;padding:12px 16px;font-size:0.875rem;font-family:'Plus Jakarta Sans',sans-serif;outline:none;resize:none;box-sizing:border-box;"
							placeholder="${aksi === 'Ditolak' ? 'Tuliskan alasan penolakan...' : 'Tuliskan catatan untuk siswa...'}"
						>${dj.catatan_guru || ''}</textarea>
					</div>

				</div>`,
				showCancelButton: true,
				confirmButtonText: aksi === 'Ditolak' ? 'Tolak Izin' : aksi === 'edit' ? 'Simpan' : 'Setujui Izin',
				cancelButtonText: 'Batal',
				confirmButtonColor: aksi === 'Ditolak' ? '#ef4444' : '#10b981',
				cancelButtonColor: '#94a3b8',
				customClass: { popup: 'rounded-3xl' },
				focusConfirm: false,
				preConfirm: () => {
					const catatan = document.getElementById('izin-catatan-guru').value.trim();
					if(!catatan) { Swal.showValidationMessage('Catatan wajib diisi!'); return false; }
					const keputusan = aksi === 'edit'
						? document.getElementById('izin-keputusan-edit').value
						: aksi;
					return { catatan, keputusan };
				}
			});

			if(formValues) {
				alertLoading('Memproses izin...');
				const now = new Date().toISOString().split('T')[0];
				const djBaru = JSON.stringify({
					...dj,
					catatan_guru: formValues.catatan,
					id_guru: loggedInUser.username,
					nama_guru: loggedInUser.nama_lengkap,
					tanggal_proses: now
				});

				try {
					const res = await fetch(GAS_API_URL, {
						method: 'POST',
						body: JSON.stringify({
							action: 'update',
							sheet: 'Izin',
							idField: tableHeaders[0],
							idValue: idIzin,
							data: { status: formValues.keputusan, data_json: djBaru }
						})
					});
					const result = await res.json();
					if(result.status === 'success') {
						Swal.fire({
							toast: true, position: 'top-end', icon: 'success',
							title: `Izin berhasil ${formValues.keputusan === 'Disetujui' ? 'disetujui' : 'ditolak'}!`,
							showConfirmButton: false, timer: 2000,
							customClass: { popup: 'rounded-2xl' }
						});
						loadTableData('Izin');
					} else { alertError(result.message); }
				} catch(e) { alertError('Gagal menyimpan.'); }
			}
		}
		
		// ==========================================
		// BOOKING - STATE & INIT PENGGUNA
		// ==========================================
		let stateBookingPengguna = { data: [], filtered: [], halaman: 1, perHalaman: 3 };

		async function bukaLayananBooking() {
			if (!penggunaLogin) return;
			document.getElementById('booking-keperluan').value = '';
			document.getElementById('booking-deskripsi').value = '';
			document.getElementById('booking-tanggal').value = '';
			document.getElementById('booking-jam').value = '';
			document.getElementById('booking-keperluan-counter').innerText = '0/120';
			document.getElementById('booking-deskripsi-counter').innerText = '0/500';
			await muatDaftarGuruBooking();
			await muatRiwayatBooking();
		}

		async function muatDaftarGuruBooking() {
			const container = document.getElementById('booking-list-guru');
			try {
				if (dataGuruBKAktif.length === 0) {
					const res = await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify({ action: 'read', sheet: 'Guru' }) });
					const result = await res.json();
					if (result.status === 'success') dataGuruBKAktif = result.data.filter(g => g.status_akun === 'Aktif');
				}
				if (dataGuruBKAktif.length === 0) {
					container.innerHTML = `<p class="text-xs text-red-400 italic">Tidak ada Guru BK aktif.</p>`;
					return;
				}
				container.innerHTML = dataGuruBKAktif.map(g => `
					<label class="flex items-center gap-3 p-3 rounded-xl border border-white/10 bg-white/5 cursor-pointer hover:bg-white/10 transition">
						<input type="radio" name="pilih_guru_booking" value="${g.username}" class="w-4 h-4 text-emerald-500 bg-transparent border-white/20 focus:ring-emerald-500 focus:ring-2">
						<div class="flex items-center gap-3 flex-1">
							<img src="${fixDriveUrl(g.url_foto_profil)}"
								onerror="this.src='https://ui-avatars.com/api/?name=${encodeURIComponent(g.nama_lengkap)}&background=1e3a8a&color=fff'"
								class="w-8 h-8 rounded-full object-cover shrink-0">
							<div>
								<p class="text-white text-xs font-bold">${g.nama_lengkap}</p>
								<p class="text-blue-300/60 text-[10px]">NIP: ${g.nip_nuptk || '-'}</p>
							</div>
						</div>
					</label>`).join('');
			} catch (e) {
				container.innerHTML = `<p class="text-xs text-red-400">Gagal memuat daftar guru.</p>`;
			}
		}

		// Counter karakter
		document.getElementById('booking-keperluan')?.addEventListener('input', function () {
			document.getElementById('booking-keperluan-counter').innerText = `${this.value.length}/120`;
		});
		document.getElementById('booking-deskripsi')?.addEventListener('input', function () {
			document.getElementById('booking-deskripsi-counter').innerText = `${this.value.length}/500`;
		});

		async function kirimBooking() {
			if (!penggunaLogin) return;

			const guruTerpilih = document.querySelector('input[name="pilih_guru_booking"]:checked');
			const keperluan    = document.getElementById('booking-keperluan').value.trim();
			const deskripsi    = document.getElementById('booking-deskripsi').value.trim();
			const tanggal      = document.getElementById('booking-tanggal').value;
			const jam          = document.getElementById('booking-jam').value;

			if (!guruTerpilih) { alertError('Pilih Guru BK terlebih dahulu!'); return; }
			if (!keperluan)    { alertError('Keperluan / topik konseling wajib diisi!'); return; }
			if (!deskripsi || deskripsi.length < 10) { alertError('Deskripsi masalah minimal 10 karakter!'); return; }
			if (!tanggal)      { alertError('Tanggal diinginkan wajib diisi!'); return; }
			if (!jam)          { alertError('Jam diinginkan wajib dipilih!'); return; }

			// Cegah tanggal yang sudah lewat
			const hariIni = new Date().toISOString().split('T')[0];
			if (tanggal < hariIni) { alertError('Tanggal tidak boleh di masa lalu!'); return; }

			const guruData = dataGuruBKAktif.find(g => g.username === guruTerpilih.value);
			alertLoading('Mengirim booking...');

			const now    = new Date();
			const idBaru = 'BKG-' + Date.now();

			const payload = {
				action: 'create',
				sheet: 'Booking',
				data: {
					id_booking: idBaru,
					id_pengguna: penggunaLogin.id_pengguna,
					status: 'Menunggu',
					tanggal_booking: now.toISOString().split('T')[0],
					data_json: JSON.stringify({
						nama_pengguna:       penggunaLogin.nama,
						status_pengguna:     penggunaLogin.status || '-',
						kelas:               penggunaLogin.kelas || '-',
						keperluan:           keperluan,
						deskripsi_masalah:   deskripsi,
						tanggal_diinginkan:  tanggal,
						jam_diinginkan:      jam,
						id_guru:             guruData.username,
						nama_guru:           guruData.nama_lengkap,
						// Diisi guru saat konfirmasi
						tanggal_konfirmasi:  '',
						jam_konfirmasi:      '',
						catatan_guru:        '',
						alasan_tolak:        '',
						tanggal_proses:      ''
					})
				}
			};

			try {
				const res    = await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify(payload) });
				const result = await res.json();
				if (result.status === 'success') {
					Swal.fire({
						icon: 'success',
						title: 'Booking Terkirim! 📅',
						html: `<p style="color:#64748b;font-size:0.9rem;">Booking konseling kamu telah dikirim ke <strong>${guruData.nama_lengkap}</strong>. Tunggu konfirmasi jadwal ya!</p>`,
						confirmButtonText: 'Pantau Status',
						confirmButtonColor: '#1e3a8a',
						customClass: { popup: 'rounded-3xl' }
					});
					// Reset form
					document.getElementById('booking-keperluan').value = '';
					document.getElementById('booking-deskripsi').value = '';
					document.getElementById('booking-tanggal').value = '';
					document.getElementById('booking-jam').value = '';
					document.getElementById('booking-keperluan-counter').innerText = '0/120';
					document.getElementById('booking-deskripsi-counter').innerText = '0/500';
					const checked = document.querySelector('input[name="pilih_guru_booking"]:checked');
					if (checked) checked.checked = false;
					await muatRiwayatBooking();
				} else { alertError(result.message); }
			} catch (e) { alertError('Gagal menghubungi server.'); }
		}

		async function muatRiwayatBooking() {
			const container  = document.getElementById('booking-pengguna-list');
			const paginasiEl = document.getElementById('booking-pengguna-paginasi');
			if (!container) return;

			container.innerHTML = `<div class="flex items-center justify-center gap-2 py-4"><div class="w-4 h-4 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin"></div><p class="text-blue-300/60 text-xs">Memuat...</p></div>`;
			if (paginasiEl) paginasiEl.innerHTML = '';

			try {
				const res    = await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify({ action: 'read', sheet: 'Booking' }) });
				const result = await res.json();
				if (result.status === 'success') {
					const milik = result.data
						.filter(d => d.id_pengguna === penggunaLogin.id_pengguna)
						.sort((a, b) => b.tanggal_booking.localeCompare(a.tanggal_booking));

					stateBookingPengguna.data     = milik;
					stateBookingPengguna.filtered = milik;
					stateBookingPengguna.halaman  = 1;

					// Reset tombol filter ke Semua
					document.querySelectorAll('.booking-filter-btn').forEach((btn, i) => {
						btn.className = i === 0
							? 'booking-filter-btn px-4 py-1.5 rounded-full text-[10px] font-bold border transition bg-amber-500 text-blue-900 border-amber-500'
							: 'booking-filter-btn px-4 py-1.5 rounded-full text-[10px] font-bold border transition bg-white/5 text-white/60 border-white/15 hover:border-amber-400/50 hover:text-white';
					});
					renderDataBookingPengguna();
				}
			} catch (e) {
				container.innerHTML = `<p class="text-red-400/60 text-sm text-center py-6">Gagal memuat riwayat.</p>`;
			}
		}

		function filterBookingPengguna(status, elBtn) {
			document.querySelectorAll('.booking-filter-btn').forEach(btn => {
				btn.className = 'booking-filter-btn px-4 py-1.5 rounded-full text-[10px] font-bold border transition bg-white/5 text-white/60 border-white/15 hover:border-amber-400/50 hover:text-white';
			});
			elBtn.className = 'booking-filter-btn px-4 py-1.5 rounded-full text-[10px] font-bold border transition bg-amber-500 text-blue-900 border-amber-500';

			stateBookingPengguna.filtered = status === 'Semua'
				? stateBookingPengguna.data
				: stateBookingPengguna.data.filter(d => d.status === status);
			stateBookingPengguna.halaman = 1;
			renderDataBookingPengguna();
		}

		function renderDataBookingPengguna() {
			const listEl     = document.getElementById('booking-pengguna-list');
			const paginasiEl = document.getElementById('booking-pengguna-paginasi');
			if (!listEl) return;

			const { filtered, halaman, perHalaman } = stateBookingPengguna;
			const totalHalaman = Math.ceil(filtered.length / perHalaman);
			const start = (halaman - 1) * perHalaman;
			const slice = filtered.slice(start, start + perHalaman);

			if (filtered.length === 0) {
				listEl.innerHTML = `<p class="text-blue-300/60 text-sm text-center py-6 italic">Tidak ada booking ditemukan.</p>`;
				if (paginasiEl) paginasiEl.innerHTML = '';
				return;
			}

			listEl.innerHTML = slice.map(renderItemBookingPengguna).join('');

			if (paginasiEl) {
				if (totalHalaman <= 1) { paginasiEl.innerHTML = ''; return; }
				let tombol = [];
				for (let i = 1; i <= totalHalaman; i++) {
					tombol.push(`<button onclick="gantiHalamanBookingPengguna(${i})"
						class="w-7 h-7 rounded-lg text-[10px] font-extrabold transition ${i === halaman ? 'bg-amber-500 text-blue-900' : 'bg-white/5 text-white/60 hover:bg-white/10'}">${i}</button>`);
				}
				paginasiEl.innerHTML = `
				<div class="flex items-center justify-center gap-1 mt-2">
					<button onclick="gantiHalamanBookingPengguna(${halaman - 1})" ${halaman === 1 ? 'disabled' : ''}
						class="w-7 h-7 rounded-lg text-[10px] font-extrabold transition ${halaman === 1 ? 'text-white/20 cursor-not-allowed' : 'bg-white/5 text-white/60 hover:bg-white/10'}">«</button>
					${tombol.join('')}
					<button onclick="gantiHalamanBookingPengguna(${halaman + 1})" ${halaman === totalHalaman ? 'disabled' : ''}
						class="w-7 h-7 rounded-lg text-[10px] font-extrabold transition ${halaman === totalHalaman ? 'text-white/20 cursor-not-allowed' : 'bg-white/5 text-white/60 hover:bg-white/10'}">»</button>
				</div>`;
			}
		}

		function gantiHalamanBookingPengguna(h) {
			stateBookingPengguna.halaman = h;
			renderDataBookingPengguna();
			document.getElementById('booking-pengguna-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
		}

		function renderItemBookingPengguna(item) {
			let dj = {};
			try { dj = JSON.parse(item.data_json); } catch (e) {}

			const statusWarna = {
				'Menunggu':    { strip: 'bg-amber-400',   badge: 'bg-amber-500/20 text-amber-300 border-amber-500/30' },
				'Dikonfirmasi':{ strip: 'bg-blue-400',    badge: 'bg-blue-500/20 text-blue-300 border-blue-500/30' },
				'Selesai':     { strip: 'bg-emerald-400', badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' },
				'Ditolak':     { strip: 'bg-red-500',     badge: 'bg-red-500/20 text-red-300 border-red-500/30' },
				'Dibatalkan':  { strip: 'bg-slate-400',   badge: 'bg-slate-500/20 text-slate-300 border-slate-500/30' },
			};
			const sw = statusWarna[item.status] || statusWarna['Menunggu'];

			return `
			<div class="bg-white/5 rounded-2xl border border-white/10 overflow-hidden hover:bg-white/10 transition">
				<div class="h-1 w-full ${sw.strip}"></div>
				<div class="p-5">
					<div class="flex items-start justify-between gap-3 mb-4">
						<div class="flex items-center gap-3">
							<div class="w-10 h-10 rounded-xl bg-emerald-500/20 flex items-center justify-center shrink-0">
								<i class="ph-fill ph-calendar-check text-emerald-400 text-xl"></i>
							</div>
							<div>
								<p class="text-white font-extrabold text-sm leading-snug">${dj.keperluan || '-'}</p>
								<p class="text-blue-300/60 text-[10px] mt-0.5 flex items-center gap-1">
									<i class="ph-bold ph-chalkboard-teacher text-amber-400"></i> ${dj.nama_guru || '-'}
								</p>
							</div>
						</div>
						<span class="shrink-0 text-[9px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border ${sw.badge}">${item.status}</span>
					</div>

					<!-- Deskripsi Masalah -->
					<div class="bg-white/5 rounded-xl p-3 mb-3">
						<p class="text-[9px] font-bold text-blue-300/60 uppercase tracking-widest mb-1">Deskripsi Masalah</p>
						<p class="text-white/70 text-xs leading-relaxed italic">"${dj.deskripsi_masalah || '-'}"</p>
					</div>

					<!-- Jadwal Diinginkan vs Dikonfirmasi -->
					<div class="grid grid-cols-2 gap-2 mb-3">
						<div class="bg-white/5 rounded-xl p-2.5">
							<p class="text-[9px] font-bold text-blue-300/60 uppercase tracking-widest mb-1">Jadwal Diinginkan</p>
							<p class="text-white/80 text-xs font-bold">${formatTanggal(dj.tanggal_diinginkan)}</p>
							<p class="text-white/50 text-[10px]">Pukul ${dj.jam_diinginkan || '-'}</p>
						</div>
						${dj.tanggal_konfirmasi ? `
						<div class="bg-blue-500/10 border border-blue-500/20 rounded-xl p-2.5">
							<p class="text-[9px] font-bold text-blue-300 uppercase tracking-widest mb-1">Jadwal Dikonfirmasi</p>
							<p class="text-white font-bold text-xs">${formatTanggal(dj.tanggal_konfirmasi)}</p>
							<p class="text-blue-300 text-[10px]">Pukul ${dj.jam_konfirmasi || '-'}</p>
						</div>` : `
						<div class="bg-white/5 rounded-xl p-2.5 flex items-center justify-center">
							<p class="text-white/20 text-[10px] italic text-center">Menunggu konfirmasi guru</p>
						</div>`}
					</div>

					<!-- Catatan / Alasan Tolak Guru -->
					${dj.catatan_guru ? `
					<div class="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-3 mb-2">
						<p class="text-[9px] font-bold text-emerald-400 uppercase tracking-widest mb-1 flex items-center gap-1">
							<i class="ph-fill ph-chalkboard-teacher"></i> Catatan Guru BK
						</p>
						<p class="text-white/80 text-xs leading-relaxed">${dj.catatan_guru}</p>
					</div>` : ''}
					${item.status === 'Ditolak' && dj.alasan_tolak ? `
					<div class="bg-red-500/10 border border-red-500/20 rounded-xl p-3 mb-2">
						<p class="text-[9px] font-bold text-red-400 uppercase tracking-widest mb-1 flex items-center gap-1">
							<i class="ph-fill ph-x-circle"></i> Alasan Penolakan
						</p>
						<p class="text-white/80 text-xs">${dj.alasan_tolak}</p>
					</div>` : ''}

					<!-- Tombol Batalkan (hanya jika Menunggu) -->
					${item.status === 'Menunggu' ? `
					<div class="pt-3 border-t border-white/10 mt-3">
						<button onclick="batalkanBookingPengguna('${item.id_booking}')"
							class="flex items-center gap-2 bg-red-500/20 text-red-300 border border-red-500/30 px-4 py-2 rounded-xl text-xs font-bold hover:bg-red-500 hover:text-white transition">
							<i class="ph-bold ph-x-circle"></i> Batalkan Booking
						</button>
					</div>` : ''}
				</div>
			</div>`;
		}

		async function batalkanBookingPengguna(idBooking) {
			const konfirmasi = await Swal.fire({
				title: 'Batalkan Booking?',
				text: 'Booking yang dibatalkan tidak bisa dikembalikan.',
				icon: 'warning',
				showCancelButton: true,
				confirmButtonText: 'Ya, Batalkan',
				cancelButtonText: 'Tidak',
				confirmButtonColor: '#ef4444',
				cancelButtonColor: '#94a3b8',
				customClass: { popup: 'rounded-3xl' }
			});
			if (!konfirmasi.isConfirmed) return;

			alertLoading('Membatalkan booking...');
			try {
				const res    = await fetch(GAS_API_URL, {
					method: 'POST',
					body: JSON.stringify({
						action: 'update',
						sheet: 'Booking',
						idField: 'id_booking',
						idValue: idBooking,
						data: { status: 'Dibatalkan' }
					})
				});
				const result = await res.json();
				if (result.status === 'success') {
					Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Booking dibatalkan', showConfirmButton: false, timer: 2000, customClass: { popup: 'rounded-2xl' } });
					muatRiwayatBooking();
				} else { alertError(result.message); }
			} catch (e) { alertError('Gagal membatalkan.'); }
		}
		
		function renderItemBookingGuru(row) {
			let dj = {};
			try { dj = JSON.parse(row.data_json); } catch (e) {}
			const rowId = row[tableHeaders[0]];

			const statusWarna = {
				'Menunggu':    { badge: 'bg-amber-50 text-amber-600 border-amber-200',    strip: 'bg-amber-400' },
				'Dikonfirmasi':{ badge: 'bg-blue-50 text-blue-600 border-blue-200',       strip: 'bg-blue-400' },
				'Selesai':     { badge: 'bg-emerald-50 text-emerald-600 border-emerald-200', strip: 'bg-emerald-400' },
				'Ditolak':     { badge: 'bg-red-50 text-red-600 border-red-200',          strip: 'bg-red-500' },
				'Dibatalkan':  { badge: 'bg-slate-50 text-slate-500 border-slate-200',    strip: 'bg-slate-400' },
			};
			const sw = statusWarna[row.status] || statusWarna['Menunggu'];
			const namaPeran = getInfoPengguna(row.id_pengguna);

			return `
			<div class="bg-white rounded-[1.5rem] border border-slate-100 shadow-sm hover:shadow-md transition overflow-hidden">
				<div class="h-1.5 w-full ${sw.strip}"></div>
				<div class="p-6">

					<!-- Header -->
					<div class="flex items-start justify-between gap-4 mb-5">
						<div class="flex items-start gap-3 flex-1">
							<div class="w-11 h-11 rounded-2xl bg-emerald-50 flex items-center justify-center shrink-0">
								<i class="ph-fill ph-calendar-check text-emerald-500 text-xl"></i>
							</div>
							<div>
								<p class="font-extrabold text-slate-900 text-sm">${dj.keperluan || '-'}</p>
								<p class="text-slate-400 text-[10px] mt-0.5 font-bold flex items-center gap-1.5 flex-wrap">
									<span class="flex items-center gap-1">
										<i class="ph-bold ph-user text-blue-400"></i> ${dj.nama_pengguna || '-'}
									</span>
									<span class="text-slate-200">·</span>
									<span>${namaPeran}</span>
									<span class="text-slate-200">·</span>
									<span class="flex items-center gap-1">
										<i class="ph-bold ph-calendar-blank text-blue-400"></i> ${formatTanggal(row.tanggal_booking)}
									</span>
								</p>
							</div>
						</div>
						<span class="shrink-0 text-[9px] font-bold uppercase tracking-wider px-3 py-1.5 rounded-full border ${sw.badge}">${row.status}</span>
					</div>

					<!-- Deskripsi Masalah Siswa -->
					<div class="bg-slate-50 rounded-xl p-4 mb-4">
						<p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-2">Deskripsi Masalah Siswa</p>
						<p class="text-slate-700 text-sm leading-relaxed italic">"${dj.deskripsi_masalah || '-'}"</p>
					</div>

					<!-- Jadwal Diinginkan vs Dikonfirmasi -->
					<div class="grid grid-cols-2 gap-3 mb-4">
						<div class="bg-slate-50 rounded-xl p-3">
							<p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Jadwal Diinginkan</p>
							<p class="text-slate-800 font-bold text-xs">${formatTanggal(dj.tanggal_diinginkan)}</p>
							<p class="text-slate-500 text-[10px]">Pukul ${dj.jam_diinginkan || '-'}</p>
						</div>
						${dj.tanggal_konfirmasi ? `
						<div class="bg-blue-50 border border-blue-100 rounded-xl p-3">
							<p class="text-[9px] font-bold text-blue-600 uppercase tracking-widest mb-1">Jadwal Dikonfirmasi</p>
							<p class="text-blue-800 font-bold text-xs">${formatTanggal(dj.tanggal_konfirmasi)}</p>
							<p class="text-blue-500 text-[10px]">Pukul ${dj.jam_konfirmasi || '-'}</p>
						</div>` : `
						<div class="bg-slate-50 rounded-xl p-3 flex items-center justify-center">
							<p class="text-slate-300 text-[10px] italic">Belum dikonfirmasi</p>
						</div>`}
					</div>

					<!-- Catatan / Alasan -->
					${dj.catatan_guru ? `
					<div class="bg-emerald-50 border border-emerald-200 rounded-xl p-4 mb-4">
						<p class="text-[9px] font-bold text-emerald-600 uppercase tracking-widest mb-1">Catatan Guru</p>
						<p class="text-slate-700 text-xs">${dj.catatan_guru}</p>
						<p class="text-slate-400 text-[9px] mt-1"><i class="ph-bold ph-calendar-check"></i> ${formatTanggal(dj.tanggal_proses)}</p>
					</div>` : ''}
					${row.status === 'Ditolak' && dj.alasan_tolak ? `
					<div class="bg-red-50 border border-red-200 rounded-xl p-4 mb-4">
						<p class="text-[9px] font-bold text-red-600 uppercase tracking-widest mb-1">Alasan Penolakan</p>
						<p class="text-slate-700 text-xs">${dj.alasan_tolak}</p>
					</div>` : ''}

					<!-- Tombol Aksi Guru -->
					<div class="flex items-center gap-2 pt-4 border-t border-slate-100 flex-wrap">
						${row.status === 'Menunggu' ? `
						<button onclick="formProsesBooking('${rowId}', 'Dikonfirmasi')"
							class="flex items-center gap-2 bg-blue-600 text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-blue-700 hover:-translate-y-0.5 transition shadow-sm">
							<i class="ph-bold ph-calendar-check"></i> Konfirmasi Jadwal
						</button>
						<button onclick="formProsesBooking('${rowId}', 'Ditolak')"
							class="flex items-center gap-2 bg-red-100 text-red-600 px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-red-500 hover:text-white transition">
							<i class="ph-bold ph-x-circle"></i> Tolak
						</button>` : ''}

						${row.status === 'Dikonfirmasi' ? `
						<button onclick="formProsesBooking('${rowId}', 'Selesai')"
							class="flex items-center gap-2 bg-emerald-500 text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-emerald-600 hover:-translate-y-0.5 transition shadow-sm">
							<i class="ph-bold ph-check-circle"></i> Tandai Selesai
						</button>
						<button onclick="formProsesBooking('${rowId}', 'Dikonfirmasi')"
							class="flex items-center gap-2 bg-slate-100 text-slate-600 px-4 py-2.5 rounded-xl font-bold text-xs hover:bg-slate-200 transition">
							<i class="ph-bold ph-arrows-clockwise"></i> Reschedule
						</button>` : ''}

						${row.status === 'Selesai' ? `
						<span class="flex items-center gap-1.5 text-emerald-500 text-xs font-bold bg-emerald-50 px-4 py-2.5 rounded-xl border border-emerald-200">
							<i class="ph-fill ph-check-circle"></i> Konseling Selesai
						</span>` : ''}

						${row.status === 'Dibatalkan' ? `
						<span class="flex items-center gap-1.5 text-slate-400 text-xs font-bold bg-slate-50 px-4 py-2.5 rounded-xl border border-slate-200">
							<i class="ph-fill ph-x-circle"></i> Dibatalkan Siswa
						</span>` : ''}

						<div class="ml-auto">
							<button onclick="hapusData('${rowId}')"
								class="w-9 h-9 bg-red-50 text-red-400 rounded-xl hover:bg-red-500 hover:text-white transition flex items-center justify-center">
								<i class="ph-bold ph-trash text-sm"></i>
							</button>
						</div>
					</div>
				</div>
			</div>`;
		}

		async function formProsesBooking(idBooking, aksi) {
			const row = tableData.find(r => r[tableHeaders[0]] === idBooking);
			if (!row) return;
			let dj = {};
			try { dj = JSON.parse(row.data_json); } catch (e) {}

			const judulMap = {
				'Dikonfirmasi': '📅 Konfirmasi / Reschedule Jadwal',
				'Selesai':      '✅ Tandai Konseling Selesai',
				'Ditolak':      '❌ Tolak Booking',
			};

			const { value: formValues } = await Swal.fire({
				title: judulMap[aksi],
				html: `
				<div style="text-align:left;display:flex;flex-direction:column;gap:12px;">
					<!-- Info Siswa -->
					<div style="background:#f8fafc;border-radius:0.75rem;padding:12px 16px;border:1px solid #e2e8f0;">
						<p style="font-size:0.65rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:4px;">Siswa</p>
						<p style="font-size:0.875rem;font-weight:700;color:#0f172a;margin-bottom:2px;">${dj.nama_pengguna} — ${dj.keperluan}</p>
						<p style="font-size:0.75rem;color:#64748b;font-style:italic;">"${dj.deskripsi_masalah}"</p>
						<p style="font-size:0.7rem;color:#94a3b8;margin-top:4px;">Diinginkan: ${formatTanggal(dj.tanggal_diinginkan)} pukul ${dj.jam_diinginkan}</p>
					</div>

					${aksi === 'Dikonfirmasi' ? `
					<!-- Tanggal & Jam Konfirmasi -->
					<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
						<div>
							<label style="font-size:0.65rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;display:block;margin-bottom:6px;">Tanggal Konfirmasi *</label>
							<input type="date" id="book-tgl-konfirmasi" value="${dj.tanggal_diinginkan}"
								style="width:100%;background:#f8fafc;border:2px solid #e2e8f0;border-radius:0.875rem;padding:10px 12px;font-size:0.875rem;outline:none;box-sizing:border-box;color-scheme:light;">
						</div>
						<div>
							<label style="font-size:0.65rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;display:block;margin-bottom:6px;">Jam Konfirmasi *</label>
							<select id="book-jam-konfirmasi"
								style="width:100%;background:#f8fafc;border:2px solid #e2e8f0;border-radius:0.875rem;padding:10px 12px;font-size:0.875rem;outline:none;box-sizing:border-box;">
								${['07:00','07:30','08:00','08:30','09:00','09:30','10:00','10:30','11:00','11:30','12:00','13:00','13:30','14:00']
									.map(j => `<option value="${j}" ${j === dj.jam_diinginkan ? 'selected' : ''}>${j}</option>`).join('')}
							</select>
						</div>
					</div>
					<div>
						<label style="font-size:0.65rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;display:block;margin-bottom:6px;">Catatan untuk Siswa *</label>
						<textarea id="book-catatan" rows="3"
							style="width:100%;background:#f8fafc;border:2px solid #e2e8f0;border-radius:0.875rem;padding:12px;font-size:0.875rem;font-family:'Plus Jakarta Sans',sans-serif;outline:none;resize:none;box-sizing:border-box;"
							placeholder="Contoh: Harap hadir tepat waktu di ruang BK lt.1...">${dj.catatan_guru || ''}</textarea>
					</div>` : ''}

					${aksi === 'Selesai' ? `
					<div>
						<label style="font-size:0.65rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;display:block;margin-bottom:6px;">Catatan / Ringkasan Konseling *</label>
						<textarea id="book-catatan" rows="4"
							style="width:100%;background:#f8fafc;border:2px solid #e2e8f0;border-radius:0.875rem;padding:12px;font-size:0.875rem;font-family:'Plus Jakarta Sans',sans-serif;outline:none;resize:none;box-sizing:border-box;"
							placeholder="Tuliskan ringkasan hasil konseling yang telah berlangsung...">${dj.catatan_guru || ''}</textarea>
					</div>` : ''}

					${aksi === 'Ditolak' ? `
					<div>
						<label style="font-size:0.65rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;display:block;margin-bottom:6px;">Alasan Penolakan *</label>
						<textarea id="book-alasan" rows="3"
							style="width:100%;background:#f8fafc;border:2px solid #e2e8f0;border-radius:0.875rem;padding:12px;font-size:0.875rem;font-family:'Plus Jakarta Sans',sans-serif;outline:none;resize:none;box-sizing:border-box;"
							placeholder="Jelaskan alasan penolakan booking ini..."></textarea>
					</div>` : ''}
				</div>`,
				showCancelButton: true,
				confirmButtonText: aksi === 'Ditolak' ? 'Tolak Booking' : aksi === 'Selesai' ? 'Simpan & Selesaikan' : 'Konfirmasi Jadwal',
				cancelButtonText: 'Batal',
				confirmButtonColor: aksi === 'Ditolak' ? '#ef4444' : aksi === 'Selesai' ? '#10b981' : '#2563eb',
				cancelButtonColor: '#94a3b8',
				customClass: { popup: 'rounded-3xl' },
				focusConfirm: false,
				preConfirm: () => {
					if (aksi === 'Dikonfirmasi') {
						const tgl = document.getElementById('book-tgl-konfirmasi').value;
						const jam = document.getElementById('book-jam-konfirmasi').value;
						const cat = document.getElementById('book-catatan').value.trim();
						if (!tgl || !jam || !cat) { Swal.showValidationMessage('Semua field wajib diisi!'); return false; }
						return { tgl_konfirmasi: tgl, jam_konfirmasi: jam, catatan: cat };
					}
					if (aksi === 'Selesai') {
						const cat = document.getElementById('book-catatan').value.trim();
						if (!cat) { Swal.showValidationMessage('Catatan/ringkasan konseling wajib diisi!'); return false; }
						return { catatan: cat };
					}
					if (aksi === 'Ditolak') {
						const alasan = document.getElementById('book-alasan').value.trim();
						if (!alasan) { Swal.showValidationMessage('Alasan penolakan wajib diisi!'); return false; }
						return { alasan };
					}
				}
			});

			if (!formValues) return;

			alertLoading('Menyimpan...');
			const now = new Date().toISOString().split('T')[0];

			let djBaru;
			if (aksi === 'Dikonfirmasi') {
				djBaru = { ...dj, tanggal_konfirmasi: formValues.tgl_konfirmasi, jam_konfirmasi: formValues.jam_konfirmasi, catatan_guru: formValues.catatan, alasan_tolak: '', tanggal_proses: now };
			} else if (aksi === 'Selesai') {
				djBaru = { ...dj, catatan_guru: formValues.catatan, tanggal_proses: now };
			} else {
				djBaru = { ...dj, alasan_tolak: formValues.alasan, catatan_guru: '', tanggal_proses: now };
			}

			try {
				const res    = await fetch(GAS_API_URL, {
					method: 'POST',
					body: JSON.stringify({
						action: 'update',
						sheet: 'Booking',
						idField: tableHeaders[0],
						idValue: idBooking,
						data: { status: aksi, data_json: JSON.stringify(djBaru) }
					})
				});
				const result = await res.json();
				if (result.status === 'success') {
					Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Berhasil disimpan!', showConfirmButton: false, timer: 2000, customClass: { popup: 'rounded-2xl' } });
					loadTableData('Booking');
				} else { alertError(result.message); }
			} catch (e) { alertError('Gagal menyimpan.'); }
		}

		async function bersihkanBookingGuru(target) {
			const label = target === 'semua' ? 'SEMUA booking' : 'booking yang sudah Selesai & Dibatalkan';
			const konfirmasi = await Swal.fire({
				title: `Hapus ${target === 'semua' ? 'Semua' : 'Riwayat Selesai'}?`,
				html: `<p style="color:#64748b;font-size:0.9rem;">Akan menghapus <strong>${label}</strong>. Data tidak bisa dikembalikan.</p>`,
				icon: 'warning',
				showCancelButton: true,
				confirmButtonColor: '#ef4444',
				cancelButtonColor: '#94a3b8',
				confirmButtonText: 'Ya, Hapus',
				cancelButtonText: 'Batal',
				customClass: { popup: 'rounded-3xl' }
			});
			if (!konfirmasi.isConfirmed) return;

			const targetData = target === 'semua'
				? tableData.filter(r => { try { return JSON.parse(r.data_json).id_guru === loggedInUser.username; } catch(e) { return false; } })
				: tableData.filter(r => {
					try {
						const dj = JSON.parse(r.data_json);
						return dj.id_guru === loggedInUser.username && (r.status === 'Selesai' || r.status === 'Dibatalkan');
					} catch(e) { return false; }
				});

			if (targetData.length === 0) { alertError('Tidak ada data untuk dihapus.'); return; }

			alertLoading(`Menghapus ${targetData.length} data...`);
			let berhasil = 0;
			for (const item of targetData) {
				try {
					const res = await fetch(GAS_API_URL, {
						method: 'POST',
						body: JSON.stringify({ action: 'delete', sheet: 'Booking', idField: tableHeaders[0], idValue: item[tableHeaders[0]] })
					});
					const r = await res.json();
					if (r.status === 'success') berhasil++;
				} catch (e) {}
			}

			Swal.fire({ icon: berhasil === targetData.length ? 'success' : 'warning', title: `${berhasil} dari ${targetData.length} data dihapus`, confirmButtonColor: '#1e3a8a', customClass: { popup: 'rounded-3xl' } });
			loadTableData('Booking');
		}
		
		// ==========================================
		// INDUK MESIN PAGINASI UNIVERSAL (DASHBOARD GURU)
		// ==========================================
		function buatTombolPaginasiDashboardUniversal() {
			const { filtered, halaman, perHalaman } = stateGuruUniversal;
			const totalHalaman = Math.ceil(filtered.length / perHalaman);
			if (totalHalaman <= 1) return '';

			const start = (halaman - 1) * perHalaman;
			const akhir = Math.min(start + perHalaman, filtered.length);

			let tombol = [];
			for (let i = 1; i <= totalHalaman; i++) {
				tombol.push(`
					<button onclick="gantiHalamanDashboardUniversal(${i})"
						class="w-8 h-8 rounded-xl text-xs font-extrabold transition
						${i === halaman 
							? 'bg-blue-900 text-white shadow-md shadow-blue-900/20' 
							: 'bg-slate-100 text-slate-500 hover:bg-blue-50'}">
						${i}
					</button>
				`);
			}

			return `
			<div class="w-full mt-8 pt-4 border-t border-slate-100 flex flex-col items-center gap-2 shrink-0">
				<div class="flex items-center gap-1">
					<button onclick="gantiHalamanDashboardUniversal(${halaman - 1})" ${halaman === 1 ? 'disabled' : ''}
						class="w-8 h-8 rounded-xl text-xs font-extrabold transition ${halaman === 1 ? 'text-slate-300 cursor-not-allowed' : 'bg-slate-100 text-slate-500 hover:bg-blue-50'}">«</button>
					${tombol.join('')}
					<button onclick="gantiHalamanDashboardUniversal(${halaman + 1})" ${halaman === totalHalaman ? 'disabled' : ''}
						class="w-8 h-8 rounded-xl text-xs font-extrabold transition ${halaman === totalHalaman ? 'text-slate-300 cursor-not-allowed' : 'bg-slate-100 text-slate-500 hover:bg-blue-50'}">»</button>
				</div>
				<p class="text-[10px] font-bold text-slate-400">
					Menampilkan ${start + 1}–${akhir} dari ${filtered.length} data ${currentSheet}
				</p>
			</div>`;
		}

		function gantiHalamanDashboardUniversal(nomorHalaman) {
			stateGuruUniversal.halaman = nomorHalaman;
			renderDynamicTable(); // Panggil ulang render untuk memotong data halaman baru
			document.getElementById("dynamic-content-wrapper")?.scrollTo({ top: 0, behavior: 'smooth' });
		}
		
		// Re-render chat saat ukuran layar berubah (laptop <-> HP)
		let resizeTimer = null;
		window.addEventListener('resize', () => {
			// Debounce agar tidak spam saat drag resize
			clearTimeout(resizeTimer);
			resizeTimer = setTimeout(() => {
				// Hanya jalankan jika ada sesi chat yang sedang aktif
				if (!aktifKonsulGuruId) return;
				const item = window._guruDataKonsul?.find(d => d.id_konsultasi === aktifKonsulGuruId);
				if (!item) return;
				// Re-render ke panel yang sesuai mode saat ini
				bukaChatGuru(aktifKonsulGuruId);
			}, 300);
		});
		
		if ('serviceWorker' in navigator) {
            window.addEventListener('load', () => {
                navigator.serviceWorker.register('./sw.js')
                .then(reg => console.log('Service Worker terdaftar!', reg))
                .catch(err => console.log('Service Worker gagal:', err));
            });
        }

// ==========================================
// SSO GURU: dibuka dari Super App -> masuk otomatis pakai token Ruang Data (tanpa password)
// ==========================================
window.addEventListener('load', async () => {
	if (window.parent === window) return;                         // hanya saat tertanam di shell
	let ss = null;
	try { ss = JSON.parse(sessionStorage.getItem('superapp_session') || localStorage.getItem('superapp_session') || 'null'); } catch (e) {}
	if (!ss || !ss.token || !ss.user || !ss.user.username) return;
	if (ss.exp && Date.now() > ss.exp) return;
	try { if (sessionStorage.getItem('sobatbk_sso_manual') === ss.token) return; } catch (e) {}   // sudah keluar manual
	if (loggedInUser) return;
	try {
		const res = await fetch(GAS_API_URL, { method: 'POST', body: JSON.stringify({ action: 'login_guru', username: ss.user.username, password: 'sso:' + ss.token }) });
		const r = await res.json();
		if (r.status === 'success' && r.user) { loggedInUser = r.user; initDashboard(r.user); }
	} catch (e) { /* diam: guru tetap bisa masuk manual */ }
});

// Tata letak 5 layanan: riwayat di kiri, form atau chat di kanan. Di HP form dibuka lewat tombol.
['lapor', 'konsultasi', 'booking', 'saran', 'izin'].forEach(nama => {
	const wadah = document.querySelector('#layanan-' + nama + ' > div');
	if(!wadah) return;
	const [kepala, form, riwayat] = wadah.children;
	wadah.classList.add('ds-dua');
	form.classList.add('ds-form');
	riwayat.classList.add('ds-riwayat');
	const tombol = document.createElement('button');
	tombol.type = 'button';
	tombol.className = 'ds-tambah';
	const atur = buka => {
		wadah.classList.toggle('ds-buat', buka);
		tombol.textContent = buka ? 'Kembali ke riwayat' : '+ Buat ' + (nama === 'lapor' ? 'laporan' : nama) + ' baru';
		window.scrollTo(0, 0);
	};
	tombol.onclick = () => atur(!wadah.classList.contains('ds-buat'));
	kepala.querySelector('button').addEventListener('click', () => atur(false));
	kepala.after(tombol);
	atur(false);
});

// HP: Pengumuman & Kabar terbaru pindah ke atas tombol peran; laptop: kembali ke samping
(() => {
	const rail = document.querySelector('#page-beranda .ab-rail');
	const peran = document.querySelector('#page-beranda .ab-roles');
	const badan = document.querySelector('#page-beranda .ab-body');
	if(!rail || !peran || !badan) return;
	const layar = window.matchMedia('(max-width: 899px)');
	const atur = () => layar.matches ? peran.before(rail) : badan.append(rail);
	layar.addEventListener('change', atur);
	atur();
})();


// Satu isi tampil selebar halaman, berganti halus tiap 4 detik
function alirkan(jalur) {
	const isi = [...jalur.children];
	const titik = document.createElement('div');
	titik.className = 'pudar-titik';
	let kini = 0;
	const tampil = i => {
		kini = i;
		isi.forEach((el, n) => el.classList.toggle('aktif', n === i));
		[...titik.children].forEach((el, n) => el.classList.toggle('aktif', n === i));
	};
	if(isi.length > 1) isi.forEach((_, i) => {
		const t = document.createElement('button');
		t.type = 'button';
		t.setAttribute('aria-label', 'Tampilkan nomor ' + (i + 1));
		t.onclick = () => tampil(i);
		titik.append(t);
	});
	jalur.classList.add('pudar');
	if(jalur.nextElementSibling && jalur.nextElementSibling.className === 'pudar-titik') jalur.nextElementSibling.remove();
	jalur.after(titik);
	tampil(0);
	// geser dengan jari atau seret mouse
	let mulai = null, diam = 0;
	jalur.onpointerdown = e => mulai = e.clientX;
	jalur.onpointercancel = () => mulai = null;
	jalur.onpointerup = e => {
		const jarak = mulai === null ? 0 : e.clientX - mulai;
		mulai = null;
		if(Math.abs(jarak) < 40) return;
		diam = Date.now() + 6000;
		tampil((kini + (jarak < 0 ? 1 : isi.length - 1)) % isi.length);
	};
	clearInterval(jalur._jam);
	jalur._jam = setInterval(() => {
		if(!document.hidden && Date.now() > diam && !(window.matchMedia('(hover: hover)').matches && jalur.matches(':hover'))) tampil((kini + 1) % isi.length);
	}, 4000);
}


