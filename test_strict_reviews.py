import json, export_strict_reviews as e

def test_page_file_matches_evidence(tmp_path, monkeypatch):
    """web/strict-reviews.json must be what export_strict_reviews.py builds from evidence/; rerun it if this fails."""
    published = json.loads((e.HERE / "web" / "strict-reviews.json").read_text())
    real = e.HERE
    monkeypatch.setattr(e, "HERE", tmp_path)
    (tmp_path / "web").mkdir()
    (tmp_path / "evidence").symlink_to(real / "evidence")
    monkeypatch.setattr(e, "STRICT", real / "evidence" / e.STRICT.name)
    e.main()
    assert json.loads((tmp_path / "web" / "strict-reviews.json").read_text()) == published
    assert published["export_control"]["rereview_supported"] is True
