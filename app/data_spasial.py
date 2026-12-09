"""
Lapisan data spasial (pengganti sementara PostGIS).

Mode data (variabel lingkungan DATA_MODE):
  riil   (bawaan bila app/data/unit_lahan_riil.json ada): grid unit lahan riil di 11 sentra
          bawang putih + pengambilan data riil langsung untuk titik lain di Indonesia
  contoh : data dummy 3 kawasan (versi awal prototipe)
Kawasan MVP dibagi jadi petak grid (unit lahan). Tiap petak punya 7 parameter.
Query utama: lokasi (lat, lon) masuk unit lahan mana -> nilai parameternya.

Saat data asli tersedia, cukup ganti fungsi `cari_unit` dengan query PostGIS
(ST_Contains) tanpa mengubah API maupun rule engine.
"""
import json
import math
import os
import random
import threading
from pathlib import Path

DATA_PATH = Path(__file__).parent / "data" / "kawasan_dummy.json"
RIIL_PATH = Path(__file__).parent / "data" / "unit_lahan_riil.json"
INDONESIA = (-11.5, 6.5, 94.5, 141.5)  # lat_min, lat_max, lon_min, lon_max

# ---------------- data dummy (demo) ----------------
# Data dummy dirancang supaya SEMUA kelas rule-based (S1, S2, S3, N) dan berbagai faktor pembatas
# benar-benar muncul. Nilainya bukan pengukuran lapangan; selalu ditandai "data dummy" di aplikasi.
PORSI_KELAS = [("S1", 0.30), ("S2", 0.30), ("S3", 0.22), ("N", 0.18)]


def _rentang_kelas(param, kelas, arah):
    """Rentang (min, max) nilai numerik yang masuk kelas tertentu, di sisi 'rendah'/'tinggi' dari S1."""
    from rule_engine import PARAM
    p = PARAM[param]
    s1 = [r for r in p["rentang"] if r["kelas"] == "S1"][0]
    if kelas == "S1":
        return s1["min"], s1["max"]
    if kelas == "N":
        lo = min(r["min"] for r in p["rentang"])
        hi = max(r["max"] for r in p["rentang"])
        if arah == "rendah":
            return (lo * 0.75, lo) if lo > 0 else None
        return hi, hi * 1.25
    for r in p["rentang"]:
        if r["kelas"] == kelas and ((arah == "tinggi" and r["min"] >= s1["max"]) or (arah == "rendah" and r["max"] <= s1["min"])):
            return r["min"], r["max"]
    return None


def _nilai_kelas(param, kelas, arah, rng):
    """Nilai acak (tetap per seed) untuk satu parameter yang pasti jatuh di kelas yang diminta."""
    from rule_engine import PARAM, kelas_parameter
    p = PARAM[param]
    if p["jenis"] == "kategorik":
        pilihan = [o for o, k in p["pilihan"].items() if k == kelas]
        return rng.choice(pilihan) if pilihan else None
    r = _rentang_kelas(param, kelas, arah)
    if r is None:
        return None
    lo, hi = r
    if hi == 99:  # rentang terbuka ke atas (mis. C-organik ≥1,2) -> batasi ke nilai yang wajar
        hi = lo * 3.5
    tol = p.get("toleransi", 0) * 1.5
    lo, hi = (lo + tol, hi - tol) if hi - lo > 4 * tol else (lo, hi)
    angka = 0 if param == "curah_hujan_mm" else (2 if param == "c_organik_persen" else 1)
    for _ in range(20):
        v = round(rng.uniform(lo, hi), angka)
        if param == "curah_hujan_mm":
            v = int(round(v, -1))
        if kelas_parameter(param, v) == kelas:
            return v
    return None


def _bangun_unit_dummy(kawasan, n):
    from rule_engine import klasifikasi
    b = kawasan["bbox"]
    dlat = (b["lat_max"] - b["lat_min"]) / n
    dlon = (b["lon_max"] - b["lon_min"]) / n
    rng0 = random.Random(f"dummy-{kawasan['id']}")
    ci, cj = kawasan.get("pusat_terbaik", [n / 2 - 0.5, n / 2 - 0.5])
    # urutkan petak dari yang paling dekat "pusat terbaik" -> kelas S1 di tengah, N di pinggir
    sel = sorted(((i, j) for i in range(n) for j in range(n)),
                 key=lambda c: math.hypot(c[0] - ci, c[1] - cj) + rng0.uniform(0, 1.2))
    target, k = {}, 0
    for kelas, porsi in PORSI_KELAS:
        jml = round(porsi * n * n) if kelas != "N" else n * n - k
        for c in sel[k:k + jml]:
            target[c] = kelas
        k += jml
    pembatas = kawasan["pembatas_dummy"]  # [[parameter, arah], ...] khas kawasan ini
    units = []
    for i in range(n):
        for j in range(n):
            rng = random.Random(f"dummy-{kawasan['id']}-{i}-{j}")
            kelas = target[(i, j)]
            nilai = {}
            for param in ["suhu_rerata_c", "curah_hujan_mm", "ph_tanah", "c_organik_persen", "lereng_persen"]:
                nilai[param] = _nilai_kelas(param, "S1", None, rng)
            nilai["drainase"] = rng.choice(["baik", "agak baik"])
            nilai["tekstur"] = rng.choice(["sedang", "agak halus"])
            if kelas != "S1":
                calon = [pb for pb in pembatas if _nilai_kelas(pb[0], kelas, pb[1], random.Random(0)) is not None]
                for param, arah in rng.sample(calon, min(len(calon), rng.choice([1, 1, 2]))):
                    nilai[param] = _nilai_kelas(param, kelas, arah, rng)
                # sesekali satu parameter lain sedikit lebih baik dari kelas akhir (realistis, bukan pembatas)
                if kelas in ("S3", "N") and rng.random() < 0.5:
                    lain = [pb for pb in pembatas if nilai[pb[0]] is not None and
                            _nilai_kelas(pb[0], "S2", pb[1], random.Random(0)) is not None]
                    if lain:
                        param, arah = rng.choice(lain)
                        if klasifikasi(nilai)["kelas_per_parameter"][param]["kelas"] == "S1":
                            nilai[param] = _nilai_kelas(param, "S2", arah, rng)
            elif rng.random() < 0.12:  # beberapa petak S1 tanpa data uji tanah -> tampil "perlu verifikasi"
                nilai[rng.choice(["c_organik_persen", "tekstur"])] = None
            assert klasifikasi(nilai)["kelas_akhir"] == kelas, (kawasan["id"], i, j, kelas, nilai)
            lat0 = b["lat_min"] + i * dlat
            lon0 = b["lon_min"] + j * dlon
            units.append({
                "id": f"{kawasan['id']}-{i}-{j}",
                "kawasan_id": kawasan["id"],
                "bbox": [lat0, lon0, lat0 + dlat, lon0 + dlon],
                "nilai": nilai,
                "elevasi_m": int(round(rng.gauss(kawasan["dasar"]["elevasi_m"], 80), -1)),
            })
    return units


def _muat_dummy():
    with open(DATA_PATH, encoding="utf-8") as f:
        data = json.load(f)
    n = data["ukuran_grid"]
    kawasan = {k["id"]: k for k in data["kawasan"]}
    units = [u for k in data["kawasan"] for u in _bangun_unit_dummy(k, n)]
    return kawasan, units, {"semua": "DATA DUMMY untuk demo: dirancang agar kelas S1, S2, S3, dan N semuanya muncul; bukan pengukuran lapangan"}


def _muat_riil():
    with open(RIIL_PATH, encoding="utf-8") as f:
        data = json.load(f)
    # buang petak yang tumpang tindih dengan kawasan lain yang sudah dimuat (sentra berdekatan)
    units = []
    for u in data["units"]:
        la, lo = (u["bbox"][0] + u["bbox"][2]) / 2, (u["bbox"][1] + u["bbox"][3]) / 2
        if not any(v["bbox"][0] <= la < v["bbox"][2] and v["bbox"][1] <= lo < v["bbox"][3] for v in units):
            units.append(u)
    data["units"] = units
    kawasan = {}
    for k in data["kawasan"]:
        uk = [u for u in data["units"] if u["kawasan_id"] == k["id"]]
        if not uk:
            continue
        kawasan[k["id"]] = {**k, "bbox": {"lat_min": min(u["bbox"][0] for u in uk), "lat_max": max(u["bbox"][2] for u in uk),
                                          "lon_min": min(u["bbox"][1] for u in uk), "lon_max": max(u["bbox"][3] for u in uk)}}
    return kawasan, data["units"], data.get("sumber", {})


# Dua set data dimuat sekaligus; tiap request boleh memilih lewat parameter `data` (riil / dummy).
DATASET = {"dummy": _muat_dummy()}
if RIIL_PATH.exists():
    DATASET["riil"] = _muat_riil()

_env = (os.environ.get("DATA_MODE") or "").strip().lower()
MODE = "dummy" if _env in ("dummy", "contoh") else ("riil" if "riil" in DATASET else "dummy")
KAWASAN, UNITS, INFO_SUMBER = DATASET[MODE]  # bawaan server (dipakai bila request tidak memilih)


def pilih_mode(mode=None):
    """'riil' / 'dummy' (atau alias lama 'contoh'); kosong -> bawaan server."""
    m = (mode or "").strip().lower()
    if m == "contoh":
        m = "dummy"
    return m if m in DATASET else MODE


def kawasan_mode(mode=None):
    return DATASET[pilih_mode(mode)][0]


def units_mode(mode=None):
    return DATASET[pilih_mode(mode)][1]


def info_sumber(mode=None):
    return DATASET[pilih_mode(mode)][2]


_cache = {}
_kunci = threading.Lock()


def _cache_get(key, fn):
    with _kunci:
        if key in _cache:
            return _cache[key]
    v = fn()
    with _kunci:
        _cache[key] = v
    return v


def _jarak_km(lat1, lon1, lat2, lon2):
    r = 6371
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def cari_unit(lat, lon, mode=None):
    """Unit lahan yang memuat titik (lat, lon), atau None bila tidak ada."""
    for u in units_mode(mode):
        a, b, c, d = u["bbox"]
        if a <= lat < c and b <= lon < d:
            return u
    return None


def di_indonesia(lat, lon):
    a, b, c, d = INDONESIA
    return a <= lat <= b and c <= lon <= d


def sumber_parameter(mode=None):
    """Nama sumber per parameter untuk ditampilkan di aplikasi."""
    if pilih_mode(mode) != "riil":
        return {k: "data dummy" for k in ("suhu_rerata_c", "curah_hujan_mm", "ph_tanah", "c_organik_persen",
                                          "lereng_persen", "drainase", "tekstur")}
    import sumber_riil
    return dict(sumber_riil.SUMBER)


def _nama(lat, lon):
    import sumber_riil
    return _cache_get(("nama", round(lat, 3), round(lon, 3)), lambda: sumber_riil.nama_tempat(lat, lon))


def data_lokasi(lat, lon, mode=None):
    """Data otomatis untuk satu lokasi (dipakai layar Analisis Lahan). None = di luar cakupan."""
    mode = pilih_mode(mode)
    kaw = kawasan_mode(mode)
    u = cari_unit(lat, lon, mode)
    if mode != "riil":
        if u is None:
            return None
        k = kaw[u["kawasan_id"]]
        desa = min(k["desa"], key=lambda x: _jarak_km(lat, lon, x["lat"], x["lon"]))
        return {"unit_id": u["id"], "asal": "dummy", "data": "dummy",
                "lokasi": {"lat": lat, "lon": lon, "desa": desa["nama"], "kecamatan": desa["kecamatan"],
                           "kabupaten": k["kabupaten"], "provinsi": k["provinsi"], "kawasan": k["nama"]},
                "elevasi_m": u["elevasi_m"], "nilai": dict(u["nilai"])}

    if u is not None:  # titik di dalam grid riil yang sudah dikumpulkan -> instan
        k = kaw[u["kawasan_id"]]
        n = _nama(lat, lon)
        return {"unit_id": u["id"], "asal": "grid", "data": "riil",
                "lokasi": {"lat": lat, "lon": lon, "desa": n["desa"], "kecamatan": n["kecamatan"],
                           "kabupaten": k["kabupaten"], "provinsi": k["provinsi"], "kawasan": k["nama"]},
                "elevasi_m": u["elevasi_m"], "nilai": dict(u["nilai"])}

    if not di_indonesia(lat, lon):
        return None
    import sumber_riil  # titik lain di Indonesia -> ambil langsung dari sumber riil (±5–10 dtk, lalu di-cache)
    d = _cache_get(("titik", round(lat, 3), round(lon, 3)), lambda: sumber_riil.data_titik(lat, lon))
    n = d["nama"]
    return {"unit_id": None, "asal": "langsung", "data": "riil",
            "lokasi": {"lat": lat, "lon": lon, "desa": n["desa"], "kecamatan": n["kecamatan"],
                       "kabupaten": n["kabupaten"], "provinsi": n["provinsi"], "kawasan": None},
            "elevasi_m": d["elevasi_m"], "nilai": dict(d["nilai"]), "iklim_tahunan": d["tambahan"]["iklim_tahunan"]}


def kawasan_lokasi(d):
    """
    ID kawasan sentra untuk hasil data_lokasi(): dari unit lahan grid bila titiknya di dalam grid,
    kalau tidak dari nama kabupaten (mis. titik di Temanggung yang berada di luar petak grid).
    """
    if d.get("unit_id"):
        return d["unit_id"].rsplit("-", 2)[0]
    kab = str((d.get("lokasi") or {}).get("kabupaten") or "").strip().lower()
    for kaw in (kawasan_mode(m) for m in DATASET):
        for k in kaw.values():
            if kab and kab == str(k.get("kabupaten", "")).strip().lower():
                return k["id"]
    return None


def cari_tempat(q, batas=8, mode=None):
    """Pencarian kawasan sentra (lokal) + desa/kecamatan di seluruh Indonesia (Nominatim)."""
    mode = pilih_mode(mode)
    q = q.strip().lower()
    hasil = []
    for k in kawasan_mode(mode).values():
        if mode != "riil":
            for d in k["desa"]:
                teks = f"{d['nama']} {d['kecamatan']} {k['kabupaten']} {k['nama']}".lower()
                if q and q in teks:
                    hasil.append({"nama": d["nama"], "keterangan": f"Kec. {d['kecamatan']}, Kab. {k['kabupaten']} (data dummy)",
                                  "lat": d["lat"], "lon": d["lon"]})
        elif q and q in f"{k['nama']} {k['kabupaten']} {k['provinsi']}".lower():
            hasil.append({"nama": k["nama"], "keterangan": f"Sentra bawang putih, Kab. {k['kabupaten']}",
                          "lat": k["lat"], "lon": k["lon"]})
    if mode == "riil" and len(hasil) < batas:
        import sumber_riil
        hasil += _cache_get(("cari", q), lambda: sumber_riil.cari_nama(q))
    return hasil[:batas]


def daftar_kawasan(mode=None):
    return [{"id": k["id"], "nama": k["nama"], "kabupaten": k["kabupaten"], "provinsi": k.get("provinsi"), "bbox": k["bbox"],
             "pusat": [(k["bbox"]["lat_min"] + k["bbox"]["lat_max"]) / 2,
                       (k["bbox"]["lon_min"] + k["bbox"]["lon_max"]) / 2]}
            for k in kawasan_mode(mode).values()]
