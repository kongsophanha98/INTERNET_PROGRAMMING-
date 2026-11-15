from quake.geo import region_of


def test_known_points():
    assert region_of(32.62, 130.66) == "Kyushu"      # Kumamoto
    assert region_of(38.30, 142.37) in ("Tohoku", "Offshore / other")   # Tohoku-Oki epicentre, offshore
    assert region_of(35.68, 139.76) == "Kanto"        # Tokyo
    assert region_of(43.06, 141.35) == "Hokkaido"     # Sapporo
