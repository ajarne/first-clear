"""What somebody sees who has just cloned the repository: every command works or says what is missing."""

import json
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


def test_a_clone_without_match_data_makes_a_site_with_the_practice_league(ws, fresh_clone, monkeypatch, tmp_path):
    monkeypatch.setattr(site, "REPO", tmp_path)
    site.build(replace(ws, bundle=tmp_path / "nothing"))
    assert json.loads((tmp_path / ".site" / "league" / "index.json").read_text())["madeUp"]
    assert not (tmp_path / ".site" / "data").exists()


def test_the_site_takes_the_real_sheets_unless_told_otherwise(ws, monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(site, "REPO", tmp_path)
    ws = replace(ws, bundle=config.WEB / "league")  # stands in for the sheets of real matches
    site.build(ws)
    target = tmp_path / ".site"
    assert (target / "data" / "index.json").read_bytes() == (config.WEB / "league" / "index.json").read_bytes()
    assert "real matches" in capsys.readouterr().out
    # what somebody loads is the app and those files, nothing that is only for working on it
    assert {path.name for path in target.iterdir()} == {*site.APP, "data"}
    assert not list(target.rglob("*.d.ts"))
    site.build(ws, practice=True)
    assert not (target / "data").exists()
