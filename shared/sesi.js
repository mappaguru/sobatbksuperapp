// Menyimpan token sesi dari server dan mengirimnya di setiap permintaan API.
(function () {
  var asli = window.fetch.bind(window);
  window.fetch = async function (input, opts) {
    var url = String((input && input.url) || input);
    var m = url.match(/\/functions\/v1\/([\w-]+)/);
    if (!m) return asli(input, opts);
    var key = "sesi_" + m[1], token = sessionStorage.getItem(key);
    var siswa = sessionStorage.getItem("token_" + m[1]);
    if (token || siswa) {
      opts = Object.assign({}, opts);
      var h = new Headers(opts.headers);
      if (token) h.set("x-sesi", token);
      if (siswa) h.set("x-token", siswa);
      opts.headers = h;
    }
    var res = await asli(input, opts);
    try {
      var j = await res.clone().json();
      if (j && j.sesi_token) sessionStorage.setItem(key, j.sesi_token);
    } catch (e) {}
    return res;
  };
})();
