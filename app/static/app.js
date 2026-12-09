/* INA Agro-GARLIC — frontend (vanilla JS + Leaflet). Layar: Login, Home, Analisis, Hasil, Peta, Profil. */
const S = {
  token: localGet("ag_token"),
  user: null,
  tamu: localGet("ag_tamu") === "1",
  consentTamu: localGet("ag_consent") === "1",
  lokasi: { lat: -7.33, lon: 110.04 },  // default: Kledung, Temanggung (di dalam grid sentra)
  data: null,          // data otomatis lokasi
  manual: {},          // nilai manual dari uji tanah
  modeManual: false,
  hasil: null,
  kriteria: null,
  info: null,          // mode & sumber data
  dataMode: localGet("ag_data"),  // "riil" / "dummy" (demo); null = bawaan server
  maps: [],
};
const WARNA = { S1: "#1f7a3a", S2: "#7a9a1f", S3: "#c27c0e", N: "#b3261e" };
const $ = (s) => document.querySelector(s);

function localGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function localSet(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} }
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function angka(v) { return typeof v === "number" ? String(v).replace(".", ",") : esc(v); }

async function api(path, opt = {}) {
  if (S.dataMode && (!opt.method || opt.method === "GET") && path.startsWith("/api/v1/"))
    path += (path.includes("?") ? "&" : "?") + "data=" + S.dataMode;
  const headers = { "Content-Type": "application/json" };
  if (S.token) headers.Authorization = "Bearer " + S.token;
  const r = await fetch(path, { ...opt, headers, body: opt.body ? JSON.stringify(opt.body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.detail?.error || j.detail?.[0]?.msg || "Terjadi kesalahan (" + r.status + ")");
  return j;
}

function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 3200);
}
function modal(html) { $("#modal-body").innerHTML = html; $("#modal").hidden = false; }
function tutupModal() { $("#modal").hidden = true; }

function adaConsent() { return S.user ? S.user.consent : S.consentTamu; }
function masukAtauTamu() { return !!S.user || S.tamu; }

/* ---------------- router ---------------- */
const LAYAR = { login: layarLogin, home: layarHome, analisis: layarAnalisis, hasil: layarHasil, peta: layarPeta, metode: layarMetode, profil: layarProfil };

async function route() {
  S.maps.forEach((m) => m.remove()); S.maps = [];
  let r = location.hash.slice(1) || "home";
  if (!masukAtauTamu()) r = "login";
  if (r === "hasil" && !S.hasil) r = "analisis";
  const fn = LAYAR[r] || layarHome;
  $("#header").hidden = $("#footer").hidden = $("#bottom-nav").hidden = r === "login";
  document.body.classList.toggle("is-login", r === "login");
  const tab = r === "hasil" ? "analisis" : r;
  document.querySelectorAll(".site-nav a, .bottom-nav a").forEach((a) => a.classList.toggle("on", a.dataset.tab === tab));
  document.body.dataset.layar = r;
  $("#user-label").textContent = S.user ? (S.user.nama || S.user.kontak) : "Mode tamu";
  tampilModeData();
  window.scrollTo(0, 0);
  await fn();
}
window.addEventListener("hashchange", route);
function go(h) { if (location.hash === h) route(); else location.hash = h; }

async function init() {
  if (S.token) {
    try { S.user = await api("/api/v1/akun"); } catch { S.token = null; localSet("ag_token", null); }
  }
  try { S.kriteria = await api("/api/v1/kriteria"); } catch {}
  try { S.info = await api("/api/v1/info-data"); } catch {}
  if (S.dataMode && S.info && !S.info.mode_tersedia?.includes(S.dataMode)) S.dataMode = null;
  document.querySelectorAll("#data-switch [data-m]").forEach((b) => (b.onclick = () => gantiModeData(b.dataset.m)));
  route();
}

/* ---------------- Sumber data: riil / dummy (demo) ---------------- */
const LOKASI_AWAL = { riil: { lat: -7.33, lon: 110.04 }, dummy: { lat: -7.30, lon: 110.04 } };
function modeData() { return S.info?.mode || S.dataMode || "riil"; }
function tampilModeData() {
  const m = modeData();
  document.querySelectorAll("#data-switch [data-m]").forEach((b) => {
    b.classList.toggle("on", b.dataset.m === m);
    b.hidden = S.info?.mode_tersedia ? !S.info.mode_tersedia.includes(b.dataset.m) : false;
  });
  $("#demo-banner").hidden = m !== "dummy" || location.hash === "#login";
}
async function gantiModeData(m) {
  if (m === modeData()) return;
  S.dataMode = m; localSet("ag_data", m);
  try { S.info = await api("/api/v1/info-data"); } catch {}
  S.data = null; S.hasil = null; S.manual = {}; S.modeManual = false;
  S.lokasi = { ...LOKASI_AWAL[m] };
  toast(m === "dummy" ? "Mode demo: memakai data dummy" : "Memakai data riil");
  route();
}

/* ---------------- Layar 1: Login ---------------- */
const LOGO = `<svg class="logo" viewBox="0 0 120 120" aria-hidden="true">
  <path d="M60 22c3 10 8 13 8 13s20 8 20 33c0 18-13 28-28 28S32 86 32 68c0-25 20-33 20-33s5-3 8-13z" fill="#f1ecef"/>
  <path d="M60 36c-6 12-8 30 0 59M60 36c6 12 8 30 0 59M47 45c-8 12-7 32 6 48M73 45c8 12 7 32-6 48" fill="none" stroke="#5b2f5f" stroke-width="2.4"/>
  <path d="M60 22c-2-6 0-10 4-14" fill="none" stroke="#f1ecef" stroke-width="3.5" stroke-linecap="round"/></svg>`;

function layarLogin(daftar = false) {
  $("#view").innerHTML = `
  <section class="login-split">
    <div class="login-intro">
      <div class="merek">${LOGO}<span>INA Agro-GARLIC</span></div>
      <h1>Tahu lahan cocok <em>sebelum</em> tanam bawang putih.</h1>
      <p class="lead">INA Agro-GARLIC menilai kesesuaian lahan dari data iklim, tanah, dan lereng di titik kebun Anda.</p>
      <ul class="fitur">
        <li><b>Pilih lokasi lahan</b> di peta, lewat nama desa, atau koordinat.</li>
        <li><b>Data terisi otomatis:</b> suhu, curah hujan, pH, C-organik, lereng, drainase, tekstur.</li>
        <li><b>Kelas S1 sampai N</b> beserta faktor pembatas dan rekomendasi budidaya.</li>
        <li><b>Laporan PDF</b>, riwayat tersimpan, dan perkiraan hasil panen.</li>
      </ul>
      <p class="small">Sistem pakar rule-based mengikuti FAO (1976) dan juknis BBSDLP.</p>
      <div class="horizon" aria-hidden="true"></div>
    </div>
    <div class="login-panel"><div class="login-card">
      <h2>${daftar ? "Daftar akun baru" : "Masuk"}</h2>
      <form id="f-login" autocomplete="on">
        ${daftar ? `<label class="field"><span>Nama lengkap</span><input id="nama" autocomplete="name"></label>` : ""}
        <label class="field"><span>No. HP / Email</span><input id="kontak" autocomplete="username" required></label>
        <label class="field"><span>Kata sandi${daftar ? " (min. 6 karakter)" : ""}</span><input id="sandi" type="password" autocomplete="${daftar ? "new-password" : "current-password"}" required></label>
        <div id="err" class="error" hidden></div>
        <button class="btn primary" type="submit">${daftar ? "Daftar" : "Masuk"}</button>
        <button class="btn" type="button" id="b-toggle">${daftar ? "Sudah punya akun? Masuk" : "Daftar akun baru"}</button>
      </form>
      ${daftar ? "" : `<p class="center"><button class="link muted" id="b-lupa">Lupa kata sandi?</button></p>`}
      <label class="consent"><input type="checkbox" id="consent" ${S.consentTamu ? "checked" : ""}>
        <span>Saya setuju lokasi lahan saya dipakai <b>hanya</b> untuk analisis kesesuaian lahan (opt-in, bisa dicabut di Pengaturan Akun). <button type="button" class="link" id="b-privasi">Baca kebijakan privasi</button></span></label>
      <div class="sep"><span>atau</span></div>
      <button class="btn" id="b-tamu">Coba tanpa akun (mode tamu)</button>
    </div></div>
  </section>`;
  $("#b-toggle").onclick = () => layarLogin(!daftar);
  $("#b-privasi").onclick = kebijakanPrivasi;
  if ($("#b-lupa")) $("#b-lupa").onclick = () => modal(`<h3>Lupa kata sandi</h3><p>Pada prototipe ini reset kata sandi belum tersedia. Silakan daftar akun baru atau hubungi admin/penyuluh pendamping.</p>`);
  $("#b-tamu").onclick = () => {
    const c = $("#consent").checked;
    S.tamu = true; S.consentTamu = c; localSet("ag_tamu", "1"); localSet("ag_consent", c ? "1" : "0");
    go("#analisis");
  };
  $("#f-login").onsubmit = async (e) => {
    e.preventDefault();
    const err = $("#err"); err.hidden = true;
    const consent = $("#consent").checked;
    try {
      const body = { kontak: $("#kontak").value, sandi: $("#sandi").value };
      const r = daftar ? await api("/api/v1/auth/daftar", { method: "POST", body: { ...body, nama: $("#nama").value, consent } })
                       : await api("/api/v1/auth/masuk", { method: "POST", body });
      S.token = r.token; S.user = r.user; localSet("ag_token", r.token);
      if (consent && !S.user.consent) { await api("/api/v1/akun/consent", { method: "PUT", body: { consent: true } }); S.user.consent = true; }
      S.tamu = false; localSet("ag_tamu", null);
      go("#home");
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
  };
}

function kebijakanPrivasi() {
  modal(`<h3>Kebijakan privasi (ringkas)</h3>
  <ul class="rek"><li>Koordinat lahan hanya dipakai untuk mengambil data agroekologi dan menghitung kelas kesesuaian.</li>
  <li>Lokasi tidak dibagikan ke pihak lain dan tidak dipakai untuk iklan.</li>
  <li>Persetujuan (opt-in) dapat dicabut kapan saja di menu Profil &gt; Pengaturan Akun; setelah dicabut, analisis tidak dapat dijalankan.</li>
  <li>Riwayat analisis hanya disimpan bila Anda menekan tombol Simpan, dan dapat dihapus.</li></ul>`);
}

/* ---------------- Home ---------------- */
async function layarHome() {
  const nama = S.user ? (S.user.nama || S.user.kontak) : "Tamu";
  const riil = modeData() === "riil";
  const contoh = [["Suhu rerata", "18,4 °C", "S1"], ["Curah hujan", "2.100 mm", "S2"], ["pH tanah", "6,0", "S1"], ["Lereng", "6 %", "S1"]];
  $("#view").innerHTML = `
  <section class="hero-band"><div class="hero-in">
    <div class="hero-teks">
      <span class="pill-hero"><b>●</b> Sistem pakar FAO 1976 · Juknis BBSDLP${riil ? "" : " · mode demo"}</span>
      <div class="sapa">Halo, ${esc(nama)}</div>
      <h1>Tahu lahan cocok <em>sebelum</em> tanam bawang putih.</h1>
      <p class="lead">Pilih titik kebun di peta. Dalam hitungan detik Anda mendapat kelas kesesuaian, faktor pembatas, rekomendasi pupuk, dan perkiraan hasil panen.</p>
      <div class="hero-cta"><a class="btn gold" href="#analisis">Analisis lahan sekarang →</a><a class="btn ghost" href="#peta">Lihat peta ${riil ? "sentra" : "demo"}</a></div>
      <div class="angka-hero">
        <div><b>${S.info?.jumlah_kawasan ?? "–"}</b>${riil ? "sentra bawang putih" : "kawasan demo"}</div>
        <div><b>${S.info?.jumlah_unit ?? "–"}</b>${riil ? "unit lahan riil" : "petak data dummy"}</div>
        <div><b>7</b>parameter tanah &amp; iklim</div>
        <div><b>4</b>kelas S1 sampai N</div>
      </div>
    </div>
    <div class="hero-app" aria-hidden="true">
      <div class="top"><span>Contoh tampilan hasil</span><span>Laporan PDF ↓</span></div>
      <div class="mini-grid">${Array.from({ length: 36 }, (_, n) => { const d = Math.hypot(Math.floor(n / 9) - 1.6, (n % 9) - 4); return `<span class="bg-${["S1", "S2", "S3", "N"][Math.min(3, Math.floor(d / 1.6))]}"></span>`; }).join("")}</div>
      <div class="verdict"><div><div class="huruf kelas-S2">S2</div><b>Cukup sesuai</b></div>
        <div class="rows">${contoh.map(([a, b, k]) => `<div><span>${a}</span><b class="kelas-${k}">${b} · ${k}</b></div>`).join("")}<div><span>Prediksi panen</span><b>7,4 ton/ha</b></div></div></div>
    </div>
  </div></section>

  <section class="seksi">
    <span class="eyebrow">Fitur</span><h2>Semua yang dibutuhkan petani dan penyuluh</h2>
    <p class="lead-2">Satu alur sederhana, dari memilih lokasi sampai laporan siap dibawa ke lapangan.</p>
    <div class="fitur-grid">
      ${[["ic-pin", "Data lahan otomatis", "Suhu, curah hujan, pH, C-organik, lereng, drainase, dan tekstur terisi sendiri dari SoilGrids, ERA5, dan DEM."],
         ["ic-layer", "Kelas S1 sampai N", "Penilaian rule-based yang transparan: setiap kelas disertai faktor pembatas dan alasannya."],
         ["ic-leaf", "Rekomendasi budidaya", "Saran pengapuran, bahan organik, pengolahan lahan, dan dosis pupuk dasar per faktor pembatas."],
         ["ic-chart", "Prediksi hasil panen", "Model machine learning dari data produksi BPS memperkirakan ton per hektare beserta rentangnya."],
         ["ic-map", "Peta kesesuaian", "Sebaran kelas tiap petak lahan di sentra bawang putih dalam satu peta berwarna."],
         ["ic-doc", "Laporan & riwayat", "Unduh PDF untuk penyuluh dan simpan riwayat analisis di akun Anda."]]
        .map(([ic, t, d]) => `<div class="fitur-card"><i class="${ic}"></i><h3>${t}</h3><p>${d}</p></div>`).join("")}
    </div>
  </section>

  <section class="seksi">
    <span class="eyebrow">Cara kerja</span><h2>Empat langkah, kurang dari satu menit</h2>
    <div class="langkah">
      <div><b>01</b><h3>Pilih lokasi</h3><p>Cari nama desa, klik peta, atau pakai GPS.</p></div>
      <div><b>02</b><h3>Periksa data</h3><p>Ubah manual bila punya hasil uji tanah sendiri.</p></div>
      <div><b>03</b><h3>Lihat kelas</h3><p>Kelas akhir mengikuti faktor yang paling membatasi.</p></div>
      <div><b>04</b><h3>Bawa laporannya</h3><p>Rekomendasi dan PDF siap dipakai di lapangan.</p></div>
    </div>
    <div class="skala-blok">${[["S1", "Sangat sesuai"], ["S2", "Cukup sesuai"], ["S3", "Sesuai marginal"], ["N", "Tidak sesuai"]].map(([k, t]) => `<div class="bg-${k}"><b>${k}</b>${t}</div>`).join("")}</div>
    <p class="small muted">Kelas akhir mengikuti parameter yang paling buruk (hukum minimum). <a href="#metode">Pelajari metodenya</a>.</p>
  </section>

  <section class="seksi"><div class="grid-2">
    <div class="card" id="home-riw"><h3>Analisis tersimpan terakhir</h3><div class="muted small">${S.user ? "Memuat…" : "Masuk dengan akun untuk menyimpan riwayat analisis."}</div></div>
    <div class="card"><h3>${riil ? `Sentra bawang putih (${S.info?.jumlah_unit ?? ""} unit lahan riil)` : "Kawasan demo (data dummy)"}</h3><div id="home-kaw" class="kaw-list"><span class="small muted">Memuat…</span></div></div>
  </div></section>

  <section class="cta-band"><div><h2>Cek lahan Anda sekarang</h2><p>Gratis dan tanpa perlu daftar. Pakai mode demo untuk melihat keempat kelas kesesuaian.</p></div>
    <div class="cta-act"><a class="btn gold" href="#analisis">Mulai analisis →</a>${riil ? `<button class="btn ghost" onclick="gantiModeData('dummy')">Coba mode demo</button>` : ""}</div></section>`;
  api("/api/v1/kawasan").then((k) => {
    $("#home-kaw").innerHTML = k.map((x) => `<div class="kaw"><span>${esc(x.nama)}, <span class="muted">Kab. ${esc(x.kabupaten)}</span></span><button class="link" data-c="${x.pusat}">Analisis di sini</button></div>`).join("");
    document.querySelectorAll("#home-kaw [data-c]").forEach((b) => (b.onclick = () => {
      const [lat, lon] = b.dataset.c.split(",").map(Number); setLokasi(lat, lon, false); location.hash = "#analisis";
    }));
  }).catch(() => {});
  if (S.user) {
    try {
      const r = await api("/api/v1/riwayat");
      $("#home-riw").innerHTML = `<h3>Analisis tersimpan terakhir</h3>` + (r.length ? r.slice(0, 3).map(itemRiwayat).join("") : `<div class="muted small">Belum ada. Hasil analisis yang Anda simpan akan muncul di sini.</div>`);
      pasangRiwayat();
    } catch {}
  }
}

function itemRiwayat(h) {
  return `<div class="riw" data-id="${esc(h.analysis_id)}"><span class="badge bg-${h.kelas_akhir}">${h.kelas_akhir}</span>
    <div class="grow"><b>Desa ${esc(h.lokasi.desa)}</b>, ${esc(h.lokasi.kabupaten)}<div class="small muted">${esc((h.disimpan_pada || h.waktu || "").replace("T", " "))} · ${esc(h.label)}</div></div><span class="muted">›</span></div>`;
}
function pasangRiwayat() {
  document.querySelectorAll(".riw[data-id]").forEach((el) => (el.onclick = async () => {
    S.hasil = await api("/api/v1/analisis/" + el.dataset.id); S.hasil._tersimpan = true; location.hash = "#hasil";
  }));
}

function bantuan() {
  modal(`<h3>Cara pakai</h3><ol class="rek">
  <li>Cari nama desa/kecamatan atau ketik koordinat (mis. <i>-7.33, 110.04</i>), atau klik peta / tombol <b>Lokasi saya</b>.</li>
  <li>Periksa <b>data otomatis</b> lokasi. Jika punya hasil uji tanah sendiri, klik <b>Ubah manual</b>.</li>
  <li>Klik <b>Analisis Kesesuaian</b> untuk melihat kelas, faktor pembatas, dan rekomendasi.</li></ol>
  ${S.info?.mode === "riil" ? `<p class="small muted">Data riil: tanah dari SoilGrids (ISRIC, 250 m), iklim dari ERA5 2014–2023, lereng dari Copernicus DEM 90 m. Titik di dalam ${S.info.jumlah_kawasan} sentra tampil instan; titik lain di Indonesia diambil langsung (±5–10 detik). Drainase masih estimasi dari tekstur dan lereng. Ambang kriteria belum dikalibrasi pakar.</p>` : `<p class="small muted">Mode demo: data lokasi adalah data dummy untuk 3 kawasan (Temanggung, Sembalun, Tawangmangu), dirancang agar kelas S1, S2, S3, dan N semuanya muncul. Bukan hasil pengukuran lapangan.</p>`}`);
}

/* ---------------- Layar 2: Analisis Lahan ---------------- */
async function layarAnalisis() {
  $("#view").innerHTML = `
  <div class="page-head"><div><h1>Analisis Lahan</h1><p class="muted">Pilih lokasi lahan, periksa datanya, lalu jalankan analisis kesesuaian.</p></div></div>
  <div class="layout-2">
    <section class="col-map">
      <div class="search"><span class="mag">⌕</span><input id="q" placeholder="Cari desa / kecamatan / koordinat (mis. -7.33, 110.04)" autocomplete="off"><div id="sug" class="suggest" hidden></div></div>
      <div class="map-wrap"><div id="map" class="map tall"></div><button class="locbtn" id="b-gps">◎ Lokasi saya</button></div>
      <div class="coord" id="coord"></div>
    </section>
    <aside class="col-side">
      <div class="card" id="data-card"><h3>Data otomatis lokasi ini</h3><div id="data-isi" class="muted small">Memuat…</div></div>
      ${adaConsent() ? "" : `<div class="note">Anda belum menyetujui penggunaan lokasi untuk analisis. <button class="link" id="b-izin">Setujui sekarang</button></div>`}
      <button class="btn primary big" id="b-analisis">Analisis Kesesuaian</button>
      <div id="err" class="error" hidden></div>
    </aside>
  </div>`;

  const map = L.map("map", { zoomControl: true }).setView([S.lokasi.lat, S.lokasi.lon], 13);
  S.maps.push(map);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(map);
  api("/api/v1/kawasan").then((ks) => ks.forEach((k) => L.rectangle([[k.bbox.lat_min, k.bbox.lon_min], [k.bbox.lat_max, k.bbox.lon_max]],
    { color: "#5b2f5f", weight: 1.5, fill: false, dashArray: "5 5", interactive: false }).addTo(map))).catch(() => {});
  const pin = L.marker([S.lokasi.lat, S.lokasi.lon], { draggable: true }).addTo(map);
  pin.on("dragend", () => { const p = pin.getLatLng(); setLokasi(p.lat, p.lng); });
  map.on("click", (e) => { pin.setLatLng(e.latlng); setLokasi(e.latlng.lat, e.latlng.lng); });
  S._pin = pin; S._map = map;
  setTimeout(() => { map.invalidateSize(); map.setView([S.lokasi.lat, S.lokasi.lon]); }, 50);

  $("#b-gps").onclick = () => {
    if (!navigator.geolocation) return toast("Perangkat tidak mendukung GPS");
    navigator.geolocation.getCurrentPosition((p) => setLokasi(p.coords.latitude, p.coords.longitude, true),
      () => toast("Lokasi tidak dapat diakses. Izinkan akses lokasi di browser."), { enableHighAccuracy: true, timeout: 10000 });
  };
  if ($("#b-izin")) $("#b-izin").onclick = berikanConsent;
  pasangPencarian();
  $("#b-analisis").onclick = jalankanAnalisis;
  setLokasi(S.lokasi.lat, S.lokasi.lon, false);
}

async function berikanConsent() {
  if (S.user) { await api("/api/v1/akun/consent", { method: "PUT", body: { consent: true } }); S.user.consent = true; }
  else { S.consentTamu = true; localSet("ag_consent", "1"); }
  toast("Persetujuan disimpan"); route();
}

function pasangPencarian() {
  const q = $("#q"), sug = $("#sug");
  let t;
  q.oninput = () => {
    clearTimeout(t);
    const v = q.value.trim();
    const m = v.match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
    if (m) {
      sug.innerHTML = `<button data-lat="${m[1]}" data-lon="${m[2]}">Ke koordinat ${esc(m[1])}, ${esc(m[2])}</button>`; sug.hidden = false; pasang(); return;
    }
    if (v.length < 2) { sug.hidden = true; return; }
    t = setTimeout(async () => {
      const r = await api("/api/v1/cari?q=" + encodeURIComponent(v)).catch(() => []);
      sug.innerHTML = r.length ? r.map((x) => `<button data-lat="${x.lat}" data-lon="${x.lon}"><b>${esc(x.nama)}</b> <span class="small muted">${esc(x.keterangan)}</span></button>`).join("")
                               : `<button disabled>Tidak ditemukan</button>`;
      sug.hidden = false; pasang();
    }, 200);
  };
  q.onkeydown = (e) => { if (e.key === "Enter") { const b = sug.querySelector("button[data-lat]"); if (b) b.click(); } };
  function pasang() {
    sug.querySelectorAll("button[data-lat]").forEach((b) => (b.onclick = () => {
      setLokasi(parseFloat(b.dataset.lat), parseFloat(b.dataset.lon), true); sug.hidden = true; q.value = b.textContent.trim();
    }));
  }
  document.addEventListener("click", (e) => { if (!e.target.closest(".search")) sug.hidden = true; }, { once: true });
}

async function setLokasi(lat, lon, geser = false) {
  S.lokasi = { lat, lon };
  if (S._pin && $("#map")) {
    S._pin.setLatLng([lat, lon]);
    if (geser) S._map.setView([lat, lon], Math.max(S._map.getZoom(), 14));
  }
  if (!$("#coord")) return;
  $("#coord").textContent = `Koordinat: ${lat.toFixed(5)}, ${lon.toFixed(5)} · klik peta atau geser pin untuk memindah`;
  const sedang = setTimeout(() => { if ($("#data-isi")) $("#data-isi").innerHTML = `<div class="muted small">${modeData() === "riil" ? "Mengambil data riil tanah, iklim, dan lereng untuk titik ini… (±5–10 detik)" : "Memuat data dummy…"}</div>`; }, 400);
  const req = (S._req = (S._req || 0) + 1);
  try {
    const d = await api(`/api/v1/data-lokasi?lat=${lat}&lon=${lon}`);
    clearTimeout(sedang);
    if (req !== S._req) return;  // pengguna sudah memilih titik lain
    S.data = d;
  } catch (ex) {
    clearTimeout(sedang);
    if (req !== S._req) return;
    S.data = null;
    $("#data-isi").innerHTML = `<div class="error">${esc(ex.message)}.</div><div class="small muted">${S.info?.mode === "riil" ? "Pilih titik daratan di Indonesia. Sentra yang datanya sudah dikumpulkan ditandai kotak garis putus-putus." : "Mode demo hanya mencakup 3 kawasan data dummy (kotak garis putus-putus). Coba cari \"Kledung\", \"Sembalun\", atau \"Tawangmangu\", atau pindah ke data riil."}</div>`;
    return;
  }
  renderData();
}

function renderData() {
  const d = S.data, K = S.kriteria?.parameter || {};
  const baris = Object.keys(K).map((k) => {
    const p = K[k];
    const auto = d.nilai[k];
    const manual = S.manual[k];
    let isi;
    if (S.modeManual) {
      isi = p.jenis === "numerik"
        ? `<input type="text" inputmode="decimal" data-k="${k}" value="${manual ?? ""}" placeholder="${auto ?? "—"}">`
        : `<select data-k="${k}"><option value="">${auto ? "otomatis: " + esc(auto) : "—"}</option>${Object.keys(p.pilihan).map((o) => `<option ${manual === o ? "selected" : ""}>${o}</option>`).join("")}</select>`;
    } else {
      const v = manual ?? auto;
      isi = v == null ? `<span class="na">tidak tersedia</span>` : `${angka(v)} ${esc(p.satuan)}`;
    }
    const sb = d.sumber?.[k] || p.sumber;
    const src = manual != null && manual !== "" ? `<span class="manual">manual</span>` : (sb === "estimasi" ? `<span class="est">estimasi</span>` : esc(sb));
    return `<tr><td>${esc(p.label)}</td><td class="${S.modeManual ? "edit" : ""}">${isi}</td><td class="src">${src}</td></tr>`;
  }).join("");
  const nManual = Object.values(S.manual).filter((v) => v !== "" && v != null).length;
  const lengkap = Object.keys(K).filter((k) => (S.manual[k] ?? d.nilai[k]) != null && (S.manual[k] ?? d.nilai[k]) !== "").length;
  $("#data-isi").classList.remove("muted", "small");
  $("#data-isi").innerHTML = `
    <div class="small muted" style="margin-bottom:6px">Desa ${esc(d.lokasi.desa)}, ${d.lokasi.kecamatan && d.lokasi.kecamatan !== "-" ? `Kec. ${esc(d.lokasi.kecamatan)}, ` : ""}Kab. ${esc(d.lokasi.kabupaten)} · elevasi ±${d.elevasi_m} mdpl</div>
    <table><tbody>${baris}</tbody></table>
    <div class="small muted" style="margin-top:8px">Kelengkapan data: ${lengkap}/${Object.keys(K).length}${nManual ? ` · ${nManual} nilai manual` : ""} ·
      <button class="link" id="b-manual">${S.modeManual ? "Selesai ubah" : "Ubah manual"}</button>
      ${nManual ? ` · <button class="link" id="b-reset">Pakai data otomatis</button>` : ""}</div>`;
  $("#b-manual").onclick = () => { bacaManual(); S.modeManual = !S.modeManual; renderData(); };
  if ($("#b-reset")) $("#b-reset").onclick = () => { S.manual = {}; S.modeManual = false; renderData(); };
}

function bacaManual() {
  document.querySelectorAll("#data-isi [data-k]").forEach((el) => {
    const v = el.value.trim();
    if (v === "") delete S.manual[el.dataset.k];
    else S.manual[el.dataset.k] = el.tagName === "INPUT" ? parseFloat(v.replace(",", ".")) : v;
  });
}

async function jalankanAnalisis() {
  if (S.modeManual) { bacaManual(); S.modeManual = false; renderData(); }
  const err = $("#err"); err.hidden = true;
  if (!adaConsent()) { err.textContent = "Setujui penggunaan lokasi untuk analisis terlebih dahulu."; err.hidden = false; return; }
  const b = $("#b-analisis"); b.disabled = true; b.textContent = "Menganalisis…";
  try {
    S.hasil = await api("/api/v1/analisis", { method: "POST", body: {
      lat: S.lokasi.lat, lon: S.lokasi.lon, user_id: S.user?.id || null, consent: adaConsent(), parameter_manual: S.manual, data: modeData() } });
    location.hash = "#hasil";
  } catch (ex) { err.textContent = ex.message; err.hidden = false; }
  finally { b.disabled = false; b.textContent = "Analisis Kesesuaian"; }
}

/* ---------------- Layar 3: Hasil Kesesuaian ---------------- */
function layarHasil() {
  const h = S.hasil, K = S.kriteria?.parameter || {};
  const pembatas = h.faktor_pembatas_kode;
  const lapis = (k) => {
    const d = h.kelas_per_parameter[k];
    return `<div class="lapis ${d.kelas}${pembatas.includes(k) ? " batas" : ""}" style="--c:var(--${d.kelas})"><span class="strip"></span>
      <div class="nm">${esc(K[k]?.label || k)}${pembatas.includes(k) ? `<span class="pill-batas">faktor pembatas</span>` : ""}${d.sumber === "manual" ? `<span class="manual">manual</span>` : ""}<small>ideal ${esc(d.ideal)}</small></div>
      <div class="v">${angka(d.nilai)}${d.satuan ? " " + esc(d.satuan) : ""}${d.dekat_ambang ? " *" : ""}</div><div class="kl kelas-${d.kelas}">${d.kelas}</div></div>`;
  };
  $("#view").innerHTML = `
  <div class="page-head"><div><a class="back" href="#analisis">← Kembali ke Analisis Lahan</a><h1>Hasil Kesesuaian${h.sumber_data === "dummy" ? ` <span class="tag-dummy">data dummy</span>` : ""}</h1>
    <p class="muted">Desa ${esc(h.lokasi.desa)}, ${h.lokasi.kecamatan && h.lokasi.kecamatan !== "-" ? `Kec. ${esc(h.lokasi.kecamatan)}, ` : ""}Kab. ${esc(h.lokasi.kabupaten)} · ${h.lokasi.lat.toFixed(5)}, ${h.lokasi.lon.toFixed(5)}</p></div>
    <div class="head-act"><button class="btn" id="b-simpan">${h._tersimpan ? "Tersimpan ✓" : "Simpan ke riwayat"}</button>
      <button class="btn primary" id="b-pdf">Unduh PDF</button>
      <button class="btn-sm" id="b-menu" aria-label="Menu lain">⋯</button></div></div>
  <div class="layout-2 hasil">
    <section>
      <div class="vonis">
        <div class="vonis-kelas">
          <div class="huruf kelas-${h.kelas_akhir}">${h.kelas_akhir}</div>
          <div class="label">${esc(h.label)}</div>
          <p class="jelas">${esc(h.penjelasan)}</p>
          ${h.parameter_dekat_ambang.length ? `<p class="small muted">* Nilai dekat ambang batas kelas: ${esc(h.parameter_dekat_ambang.join(", "))}.</p>` : ""}
          ${h.parameter_hilang.length ? `<p class="small" style="color:var(--N)">Data tidak tersedia: ${esc(h.parameter_hilang.join(", "))}.</p>` : ""}
          <div class="meta">Kelengkapan data ${esc(h.kelengkapan_data)}, elevasi ±${h.elevasi_m ?? "-"} mdpl</div>
        </div>
        <div class="profil">
          <div class="profil-judul"><span>Profil lahan per parameter</span><span>Kelas</span></div>
          ${Object.keys(h.kelas_per_parameter).map(lapis).join("")}
        </div>
      </div>
      ${kartuPanen(h)}
      <div class="card"><h3>Rekomendasi budidaya</h3><ol class="rek">${h.rekomendasi.map((r) => `<li>${esc(r)}</li>`).join("")}</ol></div>
    </section>
    <aside class="col-side">
      <div class="card"><h3>Lokasi lahan</h3><div id="minimap" class="map mini"></div></div>
      <div class="note">${h.perlu_verifikasi_lapangan ? "<b>Disarankan verifikasi lapangan oleh penyuluh</b> karena data tidak lengkap atau ada nilai dekat ambang batas." : "Disarankan verifikasi lapangan oleh penyuluh sebelum tanam."}</div>
      <p class="small muted">ID analisis ${esc(h.analysis_id)}, diproses dalam ${angka(h.waktu_proses_ms)} ms.</p>
    </aside>
  </div>`;

  $("#b-menu").onclick = () => modal(`<h3>Menu</h3><p><a href="#analisis" onclick="tutupModal()">Analisis lokasi lain</a></p>
    <p><button class="link" onclick="tutupModal();window.print()">Cetak halaman</button></p>
    <p><button class="link" onclick="salinJSON()">Salin hasil (JSON)</button></p>`);
  $("#b-pdf").onclick = async () => {
    const b = $("#b-pdf"); b.disabled = true; b.textContent = "Menyiapkan…";
    try {
      const r = await fetch("/api/v1/laporan-pdf", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(h) });
      if (!r.ok) throw new Error("Gagal membuat PDF");
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a"); a.href = url; a.download = `laporan_${h.analysis_id}.pdf`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (ex) { toast(ex.message); }
    finally { b.disabled = false; b.textContent = "Unduh PDF"; }
  };
  $("#b-simpan").onclick = async () => {
    if (!S.user) { modal(`<h3>Simpan memerlukan akun</h3><p>Mode tamu tidak menyimpan riwayat. Masuk atau daftar untuk menyimpan, atau tekan <b>Unduh PDF</b> untuk menyimpan laporan ke perangkat.</p><p><a href="#login" onclick="tutupModal();keluarTamu()">Masuk / daftar</a></p>`); return; }
    try { await api("/api/v1/riwayat/" + h.analysis_id, { method: "POST" }); h._tersimpan = true; $("#b-simpan").textContent = "Tersimpan ✓"; toast("Disimpan ke riwayat"); }
    catch (ex) { toast(ex.message); }
  };
  const m = L.map("minimap", { scrollWheelZoom: false })
    .setView([h.lokasi.lat, h.lokasi.lon], 14);
  S.maps.push(m);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap" }).addTo(m);
  L.circleMarker([h.lokasi.lat, h.lokasi.lon], { radius: 10, color: WARNA[h.kelas_akhir], fillOpacity: .8 }).addTo(m);
}

function kartuPanen(h) {
  const p = h.prediksi_panen;
  if (!p) return `<div class="card"><h3>Prediksi hasil panen (ML)</h3><p class="small muted">Model belum tersedia untuk lokasi ini (model belum dilatih atau ada parameter yang kosong).</p></div>`;
  const [lo, hi] = p.rentang_ton_per_ha, maks = Math.max(hi, p.rerata_sentra_ton_per_ha || 0) * 1.25 || 1;
  const pct = (v) => Math.min(100, (100 * v) / maks).toFixed(1) + "%";
  return `<div class="card panen"><h3>Prediksi hasil panen <span class="tag-ai">ML · ${esc(p.model)}</span></h3>
    <div class="panen-angka"><b>${angka(p.ton_per_ha)}</b> ton/ha <span class="muted small">rentang ${angka(lo)}–${angka(hi)} ton/ha</span></div>
    <div class="bar"><span class="rng" style="left:${pct(lo)};width:calc(${pct(hi)} - ${pct(lo)})"></span><span class="pt" style="left:${pct(p.ton_per_ha)}"></span>
      ${p.rerata_sentra_ton_per_ha ? `<span class="avg" style="left:${pct(p.rerata_sentra_ton_per_ha)}" title="rata-rata sentra"></span>` : ""}</div>
    <p class="small muted">Rata-rata produktivitas sentra (BPS): ${angka(p.rerata_sentra_ton_per_ha)} ton/ha · galat rata-rata saat diuji ±${angka(p.mae_ton_per_ha)} ton/ha. ${esc(p.catatan)} <a class="link" href="#metode" onclick="S._fokus='ml'">cara kerja model</a></p>
    ${p.dalam_data_latih ? "" : `<div class="note small">Lokasi ini di luar kabupaten yang ada di data latih. Saat diuji pada kabupaten baru, model belum lebih akurat daripada rata-rata sentra, jadi anggap angka ini perkiraan kasar.</div>`}</div>`;
}
async function infoModel() {
  const m = await api("/api/v1/model-panen").catch(() => null);
  if (!m || m.tersedia === false) return modal("<h3>Model prediksi panen</h3><p>Model belum dilatih.</p>");
  modal(`<h3>Model prediksi hasil panen</h3>
    <p>${esc(m.model)} dilatih dengan ${m.jumlah_data} data produktivitas riil (${esc(m.sumber_target)}) dari ${m.jumlah_kabupaten} kabupaten, tahun ${m.tahun[0]}–${m.tahun[1]}. Fitur: cuaca tahun itu (ERA5) dan karakteristik lahan sentra (SoilGrids, DEM).</p>
    <p><b>Evaluasi (galat rata-rata/MAE, makin kecil makin baik):</b></p>
    <table><thead><tr><th>Skenario uji</th><th>Model</th><th>Tanpa model (rata-rata)</th></tr></thead><tbody>
      <tr><td>Tahun baru di kabupaten yang sudah dikenal</td><td><b>${angka(m.evaluasi_tahun_baru.mae_ton_ha)}</b> ton/ha</td><td>${angka(m.evaluasi_tahun_baru.mae_baseline_ton_ha)} ton/ha</td></tr>
      <tr><td>Kabupaten baru (belum pernah dilihat)</td><td><b>${angka(m.evaluasi_kabupaten_baru.mae_ton_ha)}</b> ton/ha</td><td>${angka(m.evaluasi_kabupaten_baru.mae_baseline_ton_ha)} ton/ha</td></tr></tbody></table>
    <p class="small muted">Model membantu menebak hasil di sentra yang datanya sudah ada, tetapi belum bisa diandalkan untuk lokasi baru karena data latih baru mencakup ${m.jumlah_kabupaten} kabupaten. Akurasinya akan naik bila data kabupaten lain ditambahkan.</p>
    <p><b>Faktor paling berpengaruh:</b></p><table><tbody>${Object.entries(m.kepentingan_fitur).map(([k, v]) => `<tr><td>${esc(k)}</td><td><div class="imp" style="width:${(v * 100).toFixed(0)}%"></div></td><td>${(v * 100).toFixed(0)}%</td></tr>`).join("")}</tbody></table>`);
}

function ringkasKelas(arr) {
  const c = {}; arr.forEach((k) => (c[k] = (c[k] || 0) + 1));
  return Object.entries(c).map(([k, n]) => (Object.keys(c).length === 1 ? k : `${n}×${k}`)).join(", ");
}
function salinJSON() { navigator.clipboard?.writeText(JSON.stringify(S.hasil, null, 2)); toast("Hasil disalin"); tutupModal(); }
function keluarTamu() { S.tamu = false; localSet("ag_tamu", null); }

/* ---------------- Peta kawasan ---------------- */
async function layarPeta() {
  $("#view").innerHTML = `
  <div class="page-head"><div><h1>Peta Kesesuaian</h1><p class="muted">Unit lahan (petak ±2 km) di sentra bawang putih, diwarnai menurut kelas kesesuaiannya. Klik petak untuk detail.</p></div></div>
  <div class="layout-2 peta">
    <section><div id="pmap" class="map full"></div></section>
    <aside class="col-side">
      <div class="card"><h3>Kawasan</h3><div class="chips" id="chips"></div></div>
      <div class="card"><h3>Legenda</h3><div class="legend">${["S1", "S2", "S3", "N"].map((k) => `<span style="--c:${WARNA[k]}">${k} · ${esc(S.kriteria?.label_kelas?.[k] || "")}</span>`).join("")}</div></div>
      <div class="card"><h3>Ringkasan kawasan</h3><div id="ringkas" class="small"></div></div>
      <p class="small muted">${S.info?.mode === "riil" ? "Sumber: SoilGrids (ISRIC), ERA5 (Open-Meteo), Copernicus DEM. Drainase diestimasi." : "Mode demo: nilai petak adalah data dummy, dirancang agar semua kelas S1–N muncul."}</p>
    </aside>
  </div>`;
  const map = L.map("pmap"); S.maps.push(map);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(map);
  const [kaw, units] = await Promise.all([api("/api/v1/kawasan"), api("/api/v1/peta-kesesuaian")]);
  units.forEach((u) => {
    const [a, b, c, d] = u.bbox;
    L.rectangle([[a, b], [c, d]], { color: WARNA[u.kelas], weight: .6, fillOpacity: .45 }).addTo(map)
      .bindPopup(`<b>Kelas ${u.kelas}</b><br>${u.faktor_pembatas.length ? "Pembatas: " + esc(u.faktor_pembatas.join(", ")) : "Tanpa faktor pembatas"}<br>Data ${u.kelengkapan_data}<br>
        <button class="link" onclick="analisisDi(${(a + c) / 2},${(b + d) / 2})">Analisis di sini ›</button>`);
  });
  const pilih = (k) => {
    map.fitBounds([[k.bbox.lat_min, k.bbox.lon_min], [k.bbox.lat_max, k.bbox.lon_max]]);
    document.querySelectorAll(".chip").forEach((c) => c.classList.toggle("on", c.dataset.id === k.id));
    const uk = units.filter((u) => u.id.startsWith(k.id + "-")), n = {};
    uk.forEach((u) => (n[u.kelas] = (n[u.kelas] || 0) + 1));
    const fp = {}; uk.forEach((u) => u.faktor_pembatas.forEach((f) => (fp[f] = (fp[f] || 0) + 1)));
    const top = Object.entries(fp).sort((a, b) => b[1] - a[1]).slice(0, 3);
    $("#ringkas").innerHTML = `<b>${esc(k.nama)}</b>, Kab. ${esc(k.kabupaten)}<table style="margin:8px 0"><tbody>${["S1", "S2", "S3", "N"].map((c) =>
      `<tr><td><span class="badge bg-${c}">${c}</span></td><td>${n[c] || 0} petak</td><td>${Math.round(100 * (n[c] || 0) / uk.length)}%</td></tr>`).join("")}</tbody></table>
      <div class="muted">Faktor pembatas terbanyak: ${esc(top.map(([f, c]) => `${f} (${c})`).join(", ") || "-")}</div>`;
  };
  $("#chips").innerHTML = kaw.map((k) => `<button class="chip" data-id="${k.id}">${esc(k.kabupaten)}</button>`).join("");
  document.querySelectorAll(".chip").forEach((c) => (c.onclick = () => pilih(kaw.find((k) => k.id === c.dataset.id))));
  pilih(kaw[0]);
}
function analisisDi(lat, lon) { S.lokasi = { lat, lon }; S.manual = {}; location.hash = "#analisis"; }
function bantuanPeta() {
  modal(`<h3>Peta kesesuaian</h3><p>Tiap petak adalah satu unit lahan di kawasan cakupan MVP, diwarnai menurut kelas kesesuaiannya untuk bawang putih. Klik petak untuk melihat faktor pembatas, lalu "Analisis di sini" untuk rincian dan rekomendasi.</p><p class="small muted">Sumber data: SoilGrids (ISRIC), ERA5 (Open-Meteo), Copernicus DEM; drainase diestimasi dari tekstur dan lereng.</p>`);
}

/* ---------------- Metode: sumber kriteria rule-based & penjelasan ML ---------------- */
function teksRentang(p, kelas) {
  if (p.jenis === "kategorik") return Object.entries(p.pilihan).filter(([, k]) => k === kelas).map(([o]) => o).join(", ") || "–";
  const f = (v) => String(v).replace(".", ",");
  const r = p.rentang.filter((x) => x.kelas === kelas).map((x) => (x.max === 99 ? `≥ ${f(x.min)}` : x.min <= 0 ? `< ${f(x.max)}` : `${f(x.min)}–${f(x.max)}`));
  if (kelas === "N") return "di luar rentang S1–S3";
  return r.join(" atau ") || "–";
}

async function layarMetode() {
  const K = S.kriteria || {}, P = K.parameter || {}, rj = K.rujukan || {};
  $("#view").innerHTML = `
  <div class="page-head"><div><h1>Metode &amp; Sumber</h1><p class="muted">Dari mana kelas kesesuaian berasal, dan bagaimana prediksi hasil panen dihitung.</p></div>
    <div class="head-act"><a class="btn" href="#metode" onclick="lompat('rb');return false">Rule-based</a><a class="btn" href="#metode" onclick="lompat('ml');return false">Prediksi panen (ML)</a><a class="btn" href="#metode" onclick="lompat('data');return false">Sumber data</a></div></div>

  <section class="card metode" id="sec-rb">
    <span class="eyebrow">Bagian 1 · Sistem pakar rule-based</span>
    <h2>Bagaimana kelas S1, S2, S3, dan N ditentukan</h2>
    <div class="alur">
      <div><b>1</b><span>Ambil 7 data lahan di titik yang dipilih</span></div>
      <div><b>2</b><span>Cocokkan tiap nilai dengan tabel kriteria → kelas per parameter</span></div>
      <div><b>3</b><span>Kelas akhir = kelas <i>terburuk</i> (hukum minimum)</span></div>
      <div><b>4</b><span>Parameter terburuk = faktor pembatas → rekomendasi</span></div>
    </div>
    <p>Contoh: suhu S1, pH S2, lereng S3, sisanya S1 → kelas akhir <b>S3</b>, faktor pembatasnya lereng. Cara ini disebut <i>matching</i> dengan hukum minimum: satu faktor yang paling buruk sudah cukup untuk membatasi hasil tanaman, walaupun faktor lain bagus.</p>
    <h3>Tabel kriteria yang dipakai aplikasi</h3>
    <div class="tabel-geser"><table class="tabel-kriteria"><thead><tr><th>Parameter</th><th class="kelas-S1">S1 Sangat sesuai</th><th class="kelas-S2">S2 Cukup sesuai</th><th class="kelas-S3">S3 Sesuai marginal</th><th class="kelas-N">N Tidak sesuai</th></tr></thead>
      <tbody>${Object.values(P).map((p) => `<tr><td><b>${esc(p.label)}</b>${p.satuan ? ` <span class="muted small">(${esc(p.satuan)})</span>` : ""}</td>${["S1", "S2", "S3", "N"].map((k) => `<td>${esc(teksRentang(p, k))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
    <h3>Asal kriteria ini</h3>
    <p>${esc(rj.ringkas || "")}</p>
    <ol class="rujukan">${(rj.daftar || []).map((r) => `<li><div>${esc(r.kutipan)}</div><div class="small muted">Dipakai untuk: ${esc(r.dipakai_untuk)}</div>${r.url ? `<a class="small" href="${esc(r.url)}" target="_blank" rel="noopener">Buka sumber ↗</a>` : ""}</li>`).join("")}</ol>
    <div class="note"><b>Yang disederhanakan dan masih perlu dibenahi</b><ul>${(rj.penyederhanaan || []).map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>
  </section>

  <section class="card metode" id="sec-ml">
    <span class="eyebrow">Bagian 2 · Machine learning</span>
    <h2>Prediksi hasil panen: cara kerja dan cara membacanya</h2>
    <p>Selain kelas kesesuaian, aplikasi memperkirakan <b>produktivitas bawang putih (ton per hektare)</b> di titik yang dianalisis. Kelas kesesuaian berasal dari aturan pakar, sedangkan angka ini berasal dari <b>pola data panen nyata</b> yang dipelajari komputer.</p>
    <div class="ml-grid">
      <div><h4>1. Data yang dipelajari</h4><p class="small" id="ml-data">Memuat…</p></div>
      <div><h4>2. Ciri yang dilihat model</h4><p class="small">Suhu rerata dan curah hujan tahun itu (ERA5), serta pH, C-organik, lereng, dan elevasi lahan sentra (SoilGrids, DEM). Drainase dan tekstur tidak ikut dipakai model.</p></div>
      <div><h4>3. Cara model menebak</h4><p class="small"><b>Random Forest</b> = kumpulan 300 "pohon keputusan". Tiap pohon belajar dari sampel data yang sedikit berbeda dan membuat aturan bercabang, misalnya (ilustrasi) <i>"jika C-organik &gt; 3% dan suhu &lt; 20 °C, hasil sekitar 8 ton/ha"</i>. Untuk lokasi baru, ke-300 pohon masing-masing menebak.</p></div>
      <div><h4>4. Angka yang tampil</h4><p class="small"><b>Angka besar</b> = nilai tengah (median) tebakan semua pohon. <b>Rentang</b> = 80% tebakan pohon berada di antara dua angka itu (persentil 10–90). Makin lebar rentangnya, makin ragu modelnya.</p></div>
    </div>
    <h3>Seberapa akurat?</h3>
    <p class="small">Model diuji dengan data yang <i>tidak</i> ikut dipelajari, lalu dibandingkan dengan tebakan paling sederhana: "pakai saja rata-rata semua sentra". Ukurannya MAE (galat rata-rata, makin kecil makin baik).</p>
    <div id="ml-eval" class="small muted">Memuat…</div>
    <h3>Faktor yang paling memengaruhi tebakan</h3>
    <div id="ml-fitur" class="small muted">Memuat…</div>
    <div class="note"><b>Cara memakai angka ini dengan benar</b><ul>
      <li>Anggap sebagai <b>perkiraan awal</b>, bukan janji hasil. Varietas, benih, pemupukan, hama, dan cuaca musim itu sangat menentukan.</li>
      <li>Lebih bisa dipercaya untuk lokasi di kabupaten yang ada di data latih. Di luar itu, aplikasi memberi tanda "perkiraan kasar".</li>
      <li>Model ini terpisah dari kelas kesesuaian: lahan kelas S3 bisa saja diprediksi panennya cukup baik bila petani sudah mengatasi faktor pembatasnya.</li>
    </ul></div>
  </section>

  <section class="card metode" id="sec-data">
    <span class="eyebrow">Bagian 3 · Sumber data</span>
    <h2>Data riil dan data dummy</h2>
    <div class="ml-grid dua">
      <div><h4>Data riil</h4><p class="small">Tanah dari SoilGrids 2.0 (ISRIC, 250 m), iklim dari ERA5 rata-rata 2014–2023 (Open-Meteo), lereng dan elevasi dari Copernicus DEM, nama desa dari OpenStreetMap. Drainase diestimasi dari tekstur dan lereng. Mencakup 11 sentra, dan titik lain di Indonesia diambil langsung.</p></div>
      <div><h4>Data dummy (mode demo)</h4><p class="small">3 kawasan (Temanggung, Sembalun, Tawangmangu) × 36 petak. Nilainya <b>dirancang</b> agar semua kelas muncul: sekitar 30% S1, 30% S2, 22% S3, dan 18% N, dengan faktor pembatas khas tiap kawasan. Dipakai untuk demo dan pengujian, <b>bukan</b> kondisi lapangan sebenarnya. Pilih lewat tombol <b>Data riil / Data dummy</b> di bagian atas.</p></div>
    </div>
  </section>`;
  if (S._fokus) { lompat(S._fokus); S._fokus = null; }
  const m = await api("/api/v1/model-panen").catch(() => null);
  if (!m || m.tersedia === false) { $("#ml-data").textContent = "Model belum dilatih."; return; }
  $("#ml-data").innerHTML = `${m.jumlah_data} data produktivitas riil dari BPS (produksi ÷ luas panen) di ${m.jumlah_kabupaten} kabupaten sentra, tahun ${m.tahun[0]}–${m.tahun[1]}. Rata-ratanya ${angka(m.rerata_produktivitas_ton_ha)} ton/ha.`;
  const ev = (e) => (e.mae_ton_ha < e.mae_baseline_ton_ha ? `<span class="kelas-S1">lebih baik dari rata-rata</span>` : `<span class="kelas-N">belum lebih baik dari rata-rata</span>`);
  $("#ml-eval").innerHTML = `<table><thead><tr><th>Skenario uji</th><th>Model</th><th>Tebak rata-rata</th><th>Kesimpulan</th></tr></thead><tbody>
    <tr><td>Tahun baru di kabupaten yang sudah dikenal</td><td><b>±${angka(m.evaluasi_tahun_baru.mae_ton_ha)}</b> ton/ha</td><td>±${angka(m.evaluasi_tahun_baru.mae_baseline_ton_ha)} ton/ha</td><td>${ev(m.evaluasi_tahun_baru)}</td></tr>
    <tr><td>Kabupaten baru (belum pernah dilihat)</td><td><b>±${angka(m.evaluasi_kabupaten_baru.mae_ton_ha)}</b> ton/ha</td><td>±${angka(m.evaluasi_kabupaten_baru.mae_baseline_ton_ha)} ton/ha</td><td>${ev(m.evaluasi_kabupaten_baru)}</td></tr></tbody></table>
    <p class="small muted">Artinya: untuk sentra yang datanya sudah ada, tebakan model rata-rata meleset sekitar ${angka(m.evaluasi_tahun_baru.mae_ton_ha)} ton/ha. Untuk kabupaten baru, model belum bisa diandalkan karena baru belajar dari ${m.jumlah_kabupaten} kabupaten. Menambah data kabupaten lain adalah cara utama meningkatkan akurasi.</p>`;
  $("#ml-fitur").innerHTML = `<table><tbody>${Object.entries(m.kepentingan_fitur).map(([k, v]) => `<tr><td>${esc(k)}</td><td style="width:55%"><div class="imp" style="width:${(v * 100).toFixed(0)}%"></div></td><td>${(v * 100).toFixed(0)}%</td></tr>`).join("")}</tbody></table>
    <p class="small muted">Persentase menunjukkan seberapa sering dan seberapa besar ciri itu dipakai pohon untuk memisahkan hasil tinggi dan rendah. Nilai 0% berarti model hampir tidak memakainya, bukan berarti ciri itu tidak penting bagi tanaman.</p>`;
}
function lompat(id) { const el = document.getElementById("sec-" + id); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); }

/* ---------------- Profil ---------------- */
async function layarProfil() {
  const u = S.user;
  $("#view").innerHTML = `
  <div class="page-head"><div><h1>Akun &amp; Riwayat</h1><p class="muted">${u ? esc(u.nama || "Pengguna") + " · " + esc(u.kontak) : "Mode tamu: riwayat tidak disimpan. Masuk/daftar untuk menyimpan hasil analisis."}</p></div>
    <div class="head-act"><button class="btn" id="b-keluar">${u ? "Keluar" : "Masuk / daftar"}</button></div></div>
  <div class="layout-2">
    <section><div class="card" id="riw"><h3>Riwayat analisis</h3><div class="muted small">${u ? "Memuat…" : "Tersedia setelah masuk."}</div></div></section>
    <aside class="col-side">
      <div class="card"><h3>Pengaturan akun &amp; privasi</h3>
        <label class="switch"><span>Izinkan lokasi lahan dipakai untuk analisis kesesuaian (opt-in)</span><input type="checkbox" id="sw-consent" ${adaConsent() ? "checked" : ""}></label>
        <p class="small muted">Jika dicabut, analisis tidak dapat dijalankan. <button class="link" onclick="kebijakanPrivasi()">Kebijakan privasi</button></p></div>
      <div class="card"><h3>Tentang metode</h3><p class="small">Sistem pakar rule-based mengikuti kerangka FAO (1976) dan juknis BBSDLP (disederhanakan). Tujuh parameter dinilai: suhu, curah hujan, pH, C-organik, lereng, drainase, tekstur. Kelas akhir = kelas terburuk. Ambang kriteria disimpan di file JSON agar dapat dikalibrasi pakar. <a href="#metode">Baca sumber kriteria</a></p></div>
    </aside>
  </div>`;
  $("#sw-consent").onchange = async (e) => {
    const c = e.target.checked;
    if (u) { await api("/api/v1/akun/consent", { method: "PUT", body: { consent: c } }); u.consent = c; }
    else { S.consentTamu = c; localSet("ag_consent", c ? "1" : "0"); }
    toast(c ? "Persetujuan diberikan" : "Persetujuan dicabut");
  };
  $("#b-keluar").onclick = async () => {
    if (u) { await api("/api/v1/auth/keluar", { method: "POST" }).catch(() => {}); }
    S.user = null; S.token = null; S.tamu = false; S.hasil = null; localSet("ag_token", null); localSet("ag_tamu", null);
    go("#login");
  };
  if (u) {
    const r = await api("/api/v1/riwayat").catch(() => []);
    $("#riw").innerHTML = `<h3>Riwayat analisis</h3>` + (r.length ? r.map((h) => itemRiwayat(h).replace("<span class=\"muted\">›</span>",
      `<button class="link small" data-hapus="${esc(h.analysis_id)}">hapus</button>`)).join("") : `<div class="muted small">Belum ada analisis tersimpan.</div>`);
    pasangRiwayat();
    document.querySelectorAll("[data-hapus]").forEach((b) => (b.onclick = async (e) => {
      e.stopPropagation(); await api("/api/v1/riwayat/" + b.dataset.hapus, { method: "DELETE" }); toast("Dihapus dari riwayat"); layarProfil();
    }));
  }
}

init();
