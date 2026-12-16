// Pengenal siswa di data layanan. NISN diutamakan; nama hanya untuk data lama.
(() => {
  const norm = s => String(s || '').trim().toLowerCase();
  const kls = s => { const k = String(s || '').replace(/\s+/g, '').toUpperCase(); return k === '-' ? '' : k; };
  const sah = s => { const v = String(s || '').trim(); return v && v !== '-' ? v : ''; };
  const semua = () => (typeof metaData !== 'undefined' && metaData && metaData.siswa) || [];
  const senama = nama => semua().filter(s => norm(s.nama) === norm(nama));
  const MAJEMUK = { Anggota_Kelompok_Siswa: 'NISN_Anggota', Nama_Siswa_1: 'NISN_1', Nama_Siswa_2: 'NISN_2' };

  function urai(teks, kelas, nisn) {
    teks = String(teks || '');
    const detail = (teks.match(/\(([^)]*)\)/) || [])[1] || '';
    if (detail.includes('Kelas:')) kelas = detail.split('Kelas:')[1];
    else if (detail && !detail.includes('NISN:')) kelas = detail;
    return { nama: teks.split('(')[0].trim(), kelas: String(kelas || '').trim(), nisn: sah(nisn) || sah((detail.match(/NISN:\s*([^|]+)/) || [])[1]) };
  }

  // Semua siswa yang dibahas dalam satu catatan layanan
  function daftar(item) {
    const hasil = [];
    if (item.Status_Konsulti) {
      const t = String(item.Nama_Konsulti || '');
      if (item.Status_Konsulti === 'Siswa') hasil.push(urai(t, item.Kelas, item.NISN));
      else if (item.Status_Konsulti === 'Orangtua' && t.includes('Orangtua dari: ')) {
        const [anak, sisa] = t.split('Orangtua dari: ')[1].split(' [Kelas ');
        hasil.push({ nama: anak.trim(), kelas: (sisa || '').replace(/\].*$/, '').trim(), nisn: sah(item.NISN), ortu: t.split(' (HP:')[0].trim() });
      }
    } else {
      if (item.Nama_Siswa) hasil.push(urai(item.Nama_Siswa, item.Kelas, item.NISN));
      for (const [kolom, kolomNisn] of Object.entries(MAJEMUK)) {
        const nisn = String(item[kolomNisn] || '').split(',');
        String(item[kolom] || '').split(',').forEach((n, i) => { if (n.trim()) hasil.push(urai(n, '', nisn[i])); });
      }
    }
    return hasil.filter(e => sah(e.nama));
  }

  function temukan(e) {
    if (e.nisn) return semua().find(s => String(s.nisn) === String(e.nisn)) || e;
    let c = senama(e.nama);
    if (c.length > 1) c = c.filter(s => kls(s.kelas) === kls(e.kelas));
    return c.length === 1 ? c[0] : null;
  }

  function cocok(e, t) {
    if (e.nisn && sah(t.nisn)) return String(e.nisn) === String(t.nisn);
    if (norm(e.nama) !== norm(t.nama)) return false;
    const kembar = senama(t.nama);
    if (kembar.length <= 1) return true;
    // Nama kembar tanpa NISN: hanya diterima bila kelasnya menunjuk tepat satu siswa
    return !!kls(e.kelas) && kls(e.kelas) === kls(t.kelas) && kembar.filter(s => kls(s.kelas) === kls(t.kelas)).length === 1;
  }

  // Label konsultasi: dengan siswa atau dengan orang tua/wali
  const jenis = (item, e, dasar) => !item.Status_Konsulti ? dasar : dasar + (e.ortu ? ' - Orang Tua/Wali (' + e.ortu + ')' : item.Status_Konsulti === 'Siswa' ? ' - Siswa' : '');
  const ringkas = daftarItem => {
    const n = st => daftarItem.filter(i => i.Status_Konsulti === st).length, s = n('Siswa'), o = n('Orangtua');
    return s + o ? `Konsultasi ${s + o} kali (Siswa ${s}, Orang Tua/Wali ${o})` : '';
  };
  // Warna label di layar
  const warna = item => item.Status_Konsulti === 'Orangtua' ? 'bg-orange-100 text-orange-800' : 'bg-blue-100 text-blue-800';

  window.Siswa = {
    jenis, ringkas, warna,
    MAJEMUK, daftar, temukan, cocok,
    ada: (item, target) => daftar(item).find(e => cocok(e, target)),
    kunci: e => { const s = temukan(e); return s && sah(s.nisn) ? 'n:' + s.nisn : norm(e.nama) + '|' + kls(e.kelas); },
    pilih: (nama, nisn) => { const c = senama(nama); return c.find(s => nisn && String(s.nisn) === String(nisn)) || (c.length === 1 ? c[0] : null); },
    label: s => `${s.nama} | ${s.kelas || '-'} | NISN ${s.nisn || '-'}`,
    dariLabel: v => {
      const m = String(v || '').match(/^(.*?) \| (.*?) \| NISN (.*)$/);
      if (m) return semua().find(s => s.nama === m[1] && (String(s.nisn || '-') === m[3])) || null;
      const c = senama(v);
      return c.length === 1 ? c[0] : null;
    }
  };
})();
