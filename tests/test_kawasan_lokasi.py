"""Titik di kabupaten sentra tetapi di luar petak grid tetap dikenali kawasannya (untuk prediksi panen)."""
import data_spasial


def test_kawasan_dari_unit_grid():
    assert data_spasial.kawasan_lokasi({"unit_id": "temanggung-3-4", "lokasi": {}}) == "temanggung"


def test_kawasan_dari_nama_kabupaten():
    k = next(iter(data_spasial.KAWASAN.values()))
    d = {"unit_id": None, "lokasi": {"kabupaten": k["kabupaten"].upper()}}
    assert data_spasial.kawasan_lokasi(d) == k["id"]


def test_kabupaten_lain_tidak_dikenal():
    assert data_spasial.kawasan_lokasi({"unit_id": None, "lokasi": {"kabupaten": "Bandung"}}) is None
