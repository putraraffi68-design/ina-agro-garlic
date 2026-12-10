"""Menggambar pohon-pohon Random Forest prediksi panen agar bisa dibaca manusia.

Model yang dipakai aplikasi disimpan sebagai angka mentah di app/data/model_panen.json.
Skrip ini membaca file itu (tidak melatih ulang), lalu membuat:
  - docs/pohon/pohon_<n>.png : gambar pohon (kotak = pertanyaan, daun hijau = tebakan ton/ha)
  - docs/pohon/aturan_pohon.txt : pohon yang sama ditulis sebagai aturan JIKA ... MAKA ...
                                   + ringkasan seluruh 300 pohon

Jalankan:   python scripts/gambar_pohon.py               (pohon no. 1 dan pohon contoh yang mulai dari C-organik)
            python scripts/gambar_pohon.py 1 5 17         (pilih nomor pohon sendiri, mulai dari 1)
Butuh:      matplotlib  (pip install matplotlib)
"""
import collections
import csv
import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import FancyBboxPatch  # noqa: E402

AKAR = Path(__file__).resolve().parent.parent
DATA = AKAR / "app" / "data"
KELUAR = AKAR / "docs" / "pohon"
LABEL = {"suhu_rerata_c": ("Suhu rerata", "°C"), "curah_hujan_mm": ("Curah hujan", "mm/th"),
         "ph_tanah": ("pH tanah", ""), "c_organik_persen": ("C-organik", "%"),
         "lereng_persen": ("Lereng", "%"), "elevasi_m": ("Elevasi", "m")}


def fmt(v):
    return f"{v:,.0f}".replace(",", ".") if abs(v) >= 100 else f"{v:.2f}".replace(".", ",")


def syarat(fitur, t, i, kiri=True):
    nama, sat = LABEL[fitur[t["fitur"][i]]]
    return f"{nama} {'≤' if kiri else '>'} {fmt(t['ambang'][i])}{(' ' + sat) if sat else ''}"


def jumlah_data_lewat(t, X):
    """Berapa baris data latih (53 baris BPS) yang melewati tiap simpul."""
    n = [0] * len(t["kiri"])
    for x in X:
        i = 0
        n[i] += 1
        while t["kiri"][i] != -1:
            i = t["kiri"][i] if x[t["fitur"][i]] <= t["ambang"][i] else t["kanan"][i]
            n[i] += 1
    return n


def tata_letak(t):
    """Posisi (x, y) tiap simpul: daun berjajar rata, induk di tengah anak-anaknya."""
    pos, urut = {}, [0]

    def jalan(i, d):
        if t["kiri"][i] == -1:
            pos[i] = (urut[0], -d)
            urut[0] += 1
        else:
            jalan(t["kiri"][i], d + 1)
            jalan(t["kanan"][i], d + 1)
            pos[i] = ((pos[t["kiri"][i]][0] + pos[t["kanan"][i]][0]) / 2, -d)
    jalan(0, 0)
    return pos, urut[0]


def gambar(fitur, t, no, X, rerata):
    pos, n_daun = tata_letak(t)
    n_data = jumlah_data_lewat(t, X)
    kedalaman = -min(y for _, y in pos.values())
    sx, sy = 2.6, 1.9
    fig, ax = plt.subplots(figsize=(max(9, n_daun * sx + 1), (kedalaman + 1) * sy + 1.6))
    ax.set_xlim(-0.75, n_daun - 0.25)
    ax.set_ylim(-kedalaman - 0.6, 0.75)
    ax.axis("off")
    for i, (x, y) in pos.items():
        if t["kiri"][i] != -1:
            for anak, teks in ((t["kiri"][i], "ya"), (t["kanan"][i], "tidak")):
                ax2, ay2 = pos[anak]
                ax.annotate("", (ax2, ay2 + 0.3), (x, y - 0.3),
                            arrowprops=dict(arrowstyle="-|>", color="#6b7280", lw=1.2))
                ax.text((x + ax2) / 2, (y + ay2) / 2, teks, ha="center", va="center", fontsize=9,
                        color="#15803d" if teks == "ya" else "#b91c1c", fontweight="bold",
                        bbox=dict(boxstyle="round,pad=0.15", fc="white", ec="none"))
    for i, (x, y) in pos.items():
        daun = t["kiri"][i] == -1
        if daun:
            v = t["nilai"][i]
            isi = f"Tebakan\n{fmt(v)} ton/ha\n({n_data[i]} data)"
            warna = "#dcfce7" if v >= rerata else "#fef3c7"
        else:
            isi = f"{syarat(fitur, t, i)} ?\n\nrata-rata {fmt(t['nilai'][i])} ton/ha\n({n_data[i]} data)"
            warna = "#e0ecff"
        ax.add_patch(FancyBboxPatch((x - 0.47, y - 0.3), 0.94, 0.6, boxstyle="round,pad=0.02",
                                    fc=warna, ec="#374151", lw=1))
        ax.text(x, y, isi, ha="center", va="center", fontsize=8.5)
    ax.set_title(f"Pohon ke-{no} dari {len(MODEL['pohon'])} (Random Forest prediksi panen bawang putih)\n"
                 "Mulai dari kotak paling atas. Jawab pertanyaannya: ya -> ke kiri, tidak -> ke kanan.",
                 fontsize=11)
    fig.text(0.5, 0.01, f"Hijau = di atas rata-rata data latih ({fmt(rerata)} ton/ha), kuning = di bawahnya. "
             "'data' = berapa dari 53 baris data BPS yang sampai di kotak itu.", ha="center", fontsize=8.5,
             color="#4b5563")
    KELUAR.mkdir(parents=True, exist_ok=True)
    path = KELUAR / f"pohon_{no}.png"
    fig.savefig(path, dpi=150, bbox_inches="tight")
    plt.close(fig)
    return path


def aturan(fitur, t):
    baris = []

    def jalan(i, syarat_list):
        if t["kiri"][i] == -1:
            baris.append(f"  JIKA {' DAN '.join(syarat_list)}\n     MAKA tebakan = {fmt(t['nilai'][i])} ton/ha")
            return
        jalan(t["kiri"][i], syarat_list + [syarat(fitur, t, i, True)])
        jalan(t["kanan"][i], syarat_list + [syarat(fitur, t, i, False)])
    jalan(0, [])
    return "\n".join(baris)


MODEL = json.load(open(DATA / "model_panen.json", encoding="utf-8"))


def main():
    fitur, pohon = MODEL["fitur"], MODEL["pohon"]
    with open(DATA / "dataset_latih_panen.csv", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    X = [[float(r[k]) for k in fitur] for r in rows]
    rerata = sum(float(r["produktivitas_ton_ha"]) for r in rows) / len(rows)

    if len(sys.argv) > 1:
        pilihan = [int(a) for a in sys.argv[1:]]
    else:  # pohon no. 1 + pohon pertama yang bertanya C-organik dulu (pola paling umum)
        c_org = fitur.index("c_organik_persen")
        pilihan = [1, next(n + 1 for n, t in enumerate(pohon) if t["fitur"][0] == c_org)]

    teks = ["ATURAN POHON RANDOM FOREST - PREDIKSI PANEN BAWANG PUTIH (ton/ha)",
            "Model: app/data/model_panen.json. Setiap pohon menebak sendiri; hasil akhir aplikasi",
            f"= nilai tengah (median) dari tebakan {len(pohon)} pohon.", ""]
    for no in pilihan:
        p = gambar(fitur, pohon[no - 1], no, X, rerata)
        print("Gambar:", p.relative_to(AKAR))
        teks += [f"=== Pohon ke-{no} ===", aturan(fitur, pohon[no - 1]), ""]

    akar = collections.Counter(t["fitur"][0] for t in pohon)
    teks += [f"=== Ringkasan {len(pohon)} pohon: pertanyaan pertama (paling atas) ==="]
    teks += [f"  {LABEL[fitur[k]][0]:<12} {v:>3} pohon ({v / len(pohon):.0%})" for k, v in akar.most_common()]
    teks += [f"  Jumlah daun per pohon: "
             + ", ".join(f"{k} daun = {v} pohon" for k, v in
                         sorted(collections.Counter((len(t['kiri']) + 1) // 2 for t in pohon).items()))]
    (KELUAR / "aturan_pohon.txt").write_text("\n".join(teks) + "\n", encoding="utf-8")
    print("Aturan:", (KELUAR / "aturan_pohon.txt").relative_to(AKAR))


if __name__ == "__main__":
    main()
