// Daftar saran pengganti <datalist> bawaan browser, yang sering tidak muncul di HP/PWA.
// Otomatis berlaku untuk semua <input list="...">, termasuk yang dibuat belakangan.
(function () {
  let input = null;
  const panel = document.createElement('div');
  panel.setAttribute('role', 'listbox');
  panel.style.cssText = 'position:fixed;z-index:100000;display:none;overflow-y:auto;border-radius:12px;border:1px solid #94a3b8;box-shadow:0 10px 30px rgba(0,0,0,.3);font-size:14px;text-align:left';

  const tutup = () => { panel.style.display = 'none'; };

  function tampil(semua) {
    const data = input && input.isConnected && document.getElementById(input.dataset.saran);
    if (!data || input.disabled || input.readOnly) return tutup();
    const kata = semua ? [] : input.value.toLowerCase().split(/\s+/).filter(Boolean);
    const cocok = Array.from(data.querySelectorAll('option'), o => o.value)
      .filter(v => v && kata.every(k => v.toLowerCase().includes(k)));
    if (!cocok.length) return tutup();

    const gelap = document.documentElement.classList.contains('dark');
    panel.style.background = gelap ? '#1e293b' : '#fff';
    panel.style.color = gelap ? '#f1f5f9' : '#1e293b';
    panel.textContent = '';
    cocok.slice(0, 100).forEach(v => {
      const el = document.createElement('div');
      el.setAttribute('role', 'option');
      el.textContent = v;
      el.style.cssText = 'padding:10px 14px;cursor:pointer;border-bottom:1px solid rgba(148,163,184,.25)';
      el.onclick = () => {
        input.value = v;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        tutup();
      };
      panel.appendChild(el);
    });
    if (cocok.length > 100) {
      const info = document.createElement('div');
      info.textContent = 'Ketik nama untuk mempersempit (' + cocok.length + ' data)';
      info.style.cssText = 'padding:10px 14px;opacity:.6';
      panel.appendChild(info);
    }

    // Di bawah kolom; pindah ke atas bila ruang bawah sempit (mis. keyboard HP terbuka)
    const r = input.getBoundingClientRect();
    const tinggi = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    const bawah = tinggi - r.bottom - 8, keAtas = bawah < 160 && r.top > bawah;
    panel.style.display = 'block';
    panel.style.left = r.left + 'px';
    panel.style.width = r.width + 'px';
    panel.style.maxHeight = Math.max(120, Math.min(280, keAtas ? r.top - 8 : bawah)) + 'px';
    panel.style.top = keAtas ? 'auto' : (r.bottom + 4) + 'px';
    panel.style.bottom = keAtas ? (window.innerHeight - r.top + 4) + 'px' : 'auto';
  }

  function pasang(e) {
    const el = e.target;
    if (!(el instanceof HTMLInputElement)) return;
    if (el.getAttribute('list')) {          // matikan saran bawaan browser
      el.dataset.saran = el.getAttribute('list');
      el.removeAttribute('list');
      el.setAttribute('autocomplete', 'off');
    }
    if (!el.dataset.saran) return;
    input = el;
    if (!panel.isConnected) document.body.appendChild(panel);
    tampil(true);
  }

  document.addEventListener('focusin', pasang);
  document.addEventListener('click', e => {
    if (panel.contains(e.target)) return;
    if (e.target instanceof HTMLInputElement && (e.target.dataset.saran || e.target.getAttribute('list'))) pasang(e);
    else tutup();
  }, true);
  document.addEventListener('input', e => { if (e.target === input && e.isTrusted) tampil(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' || e.key === 'Tab' || e.key === 'Enter') tutup(); }, true);
  panel.addEventListener('mousedown', e => e.preventDefault());   // fokus tetap di kolom
  window.addEventListener('scroll', e => { if (e.target !== panel) tutup(); }, true);
})();
