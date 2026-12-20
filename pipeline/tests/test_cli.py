"""What somebody sees who has just cloned the repository: every command works or says what is missing."""

import json
import shutil
import sys
from dataclasses import replace

import pytest

from firstclear import cli, config, site


@pytest.fixture
def fresh_clone(monkeypatch, tmp_path):
    monkeypatch.setenv("STL_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("FIRSTCLEAR_CACHE", str(tmp_path / "cache"))


def run(monkeypatch, *arguments):
    monkeypatch.setattr(sys, "argv", ["firstclear", *arguments])
    cli.main()


@pytest.mark.parametrize("step", ["all", "extract", "tables", "record", "export", "trial", "picture"])
def test_without_match_data_a_step_says_what_is_missing(fresh_clone, monkeypatch, step):
    with pytest.raises(SystemExit) as stopped:
        run(monkeypatch, step)
    assert "There " in str(stopped.value)
    assert "firstclear extract" in str(stopped.value) or "STL_DATA_DIR" in str(stopped.value)


def test_the_claims_can_be_printed(fresh_clone, monkeypatch, capsys):
    run(monkeypatch, "check")
    printed = capsys.readouterr().out
    record = json.loads(config.RECORD.read_text())
    for year, season in record["seasons"].items():
        assert f"{year} kept: {season['all']['kept']['lines']:,} lines" in printed
        assert f"{100 * record['rule_of_thumb'][year]['miss']['stands_out']['sheet']:.1f} points" in printed


def test_the_public_site_never_holds_real_sheets(fresh_clone, monkeypatch, tmp_path):
    monkeypatch.setattr(site, "REPO", tmp_path)
    run(monkeypatch, "site")
    index = json.loads((tmp_path / ".site" / "league" / "index.json").read_text())
    assert index["madeUp"]
    assert not (tmp_path / ".site" / "data").exists()
    assert not (tmp_path / ".site" / "sheets.fc").exists()
    assert not (tmp_path / ".judge-link.txt").exists()
    assert "data-hosted" in (tmp_path / ".site" / "index.html").read_text()


def test_the_real_sheets_go_into_a_folder_of_their_own(ws, monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(site, "REPO", tmp_path)
    with pytest.raises(SystemExit, match="There are no sheets"):
        site.build(replace(ws, bundle=tmp_path / "nothing"), for_the_judges=True)
    site.build(replace(ws, bundle=config.WEB / "league"), for_the_judges=True)
    assert not (tmp_path / ".site").exists()
    assert "Disallow: /" in (tmp_path / ".site-for-judges" / "robots.txt").read_text()
    printed = capsys.readouterr().out
    assert "password" in printed
    assert "#unlock=" not in printed
    # This fixture is synthetic. Give the judge book a marker absent from the public league.

    bundle = tmp_path / "fake"
    shutil.copytree(config.WEB / "league", bundle)
    marker = "A Team Of Testers"
    index = json.loads((bundle / "index.json").read_text())
    (bundle / "index.json").write_text(json.dumps({**index, "us": marker}))
    site.build(replace(ws, bundle=bundle), for_the_judges=True)
    target = tmp_path / ".site-for-judges"
    assert (target / "sheets.fc").stat().st_size
    assert not (target / "data").exists()
    assert (tmp_path / ".judge-link.txt").is_file()
    assert not (target / ".judge-link.txt").exists()
    assert not (target / "seal.js").exists()
    assert all(marker.encode() not in path.read_bytes() for path in target.rglob("*") if path.is_file())
    assert json.loads((target / "league" / "index.json").read_text())["madeUp"]
    assert "#unlock=" not in capsys.readouterr().out
