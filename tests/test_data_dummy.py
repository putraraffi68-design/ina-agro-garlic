"""Data dummy (demo): semua kelas rule-based harus muncul, dan bisa dipilih per request."""
from collections import Counter

from fastapi.testclient import TestClient

import data_spasial
import main
from rule_engine import klasifikasi

c = TestClient(main.app)


def test_semua_kelas_muncul_di_tiap_kawasan():
    for kid in data_spasial.kawasan_mode("dummy"):
        kelas = Counter(klasifikasi(u["nilai"])["kelas_akhir"]
                        for u in data_spasial.units_mode("dummy") if u["kawasan_id"] == kid)
        assert set(kelas) == {"S1", "S2", "S3", "N"}, (kid, kelas)


def test_faktor_pembatas_beragam():
    faktor = Counter(f for u in data_spasial.units_mode("dummy") for f in klasifikasi(u["nilai"])["faktor_pembatas"])
    assert len(faktor) >= 6  # hampir semua parameter pernah jadi pembatas


def test_api_pilih_data_dummy():
    assert c.get("/api/v1/info-data", params={"data": "dummy"}).json()["mode"] == "dummy"
    peta = c.get("/api/v1/peta-kesesuaian", params={"data": "dummy"}).json()
    assert {u["kelas"] for u in peta} == {"S1", "S2", "S3", "N"}
    u = next(u for u in data_spasial.units_mode("dummy") if klasifikasi(u["nilai"])["kelas_akhir"] == "S1")
    lat, lon = (u["bbox"][0] + u["bbox"][2]) / 2, (u["bbox"][1] + u["bbox"][3]) / 2
    h = c.post("/api/v1/analisis", json={"lat": lat, "lon": lon, "consent": True, "data": "dummy"}).json()
    assert h["kelas_akhir"] == "S1" and h["sumber_data"] == "dummy"
    assert set(h["kelas_per_parameter"]["ph_tanah"]) >= {"nilai", "sumber"}
    assert c.post("/api/v1/laporan-pdf", json=h).content[:4] == b"%PDF"


def test_alias_lama_contoh():
    assert data_spasial.pilih_mode("contoh") == "dummy"
    assert data_spasial.pilih_mode("tidak-ada") == data_spasial.MODE
