"""Steps: extract, tables, record, export and docs, or all of them in this order. On their own: league plays the made-up
league, trial scores an idea on older matches, picture draws the Rift, check prints the claims, site collects the files
for a web host."""

from __future__ import annotations

import argparse
import json
import time

from . import config, docs, export, extract, habits, league, picture, record, site, tables, trial


def build_tables(ws: config.Workspace) -> None:
    tables.build(ws)
    for season in (ws.season, ws.before):
        if season:
            print(f"{season.year}: {len(habits.build(ws, season)):,} team games, {len(habits.HABITS)} habits")


def play_league(ws: config.Workspace) -> None:
    """Invent a season and run every step after ``extract`` on it. Ends in web/league, which is in the repository."""
    made_up = league.workspace()
    season = league.write(made_up)
    print(f"{len(season.rows['games'])} made-up games")
    build_tables(made_up)
    export.build(made_up)


def ready(step: str, ws: config.Workspace) -> None:
    """Say plainly what is missing. A fresh clone has no match data, the licence does not allow that."""
    if step in ("extract", "all") and not (ws.data / "lol").exists():
        raise SystemExit(
            f"There is no match data in {ws.data}.\n"
            "Participants clone cloud9esports/stl-hackathon-2026-grid-starter and set STL_DATA_DIR to that folder.\n"
            "Without it you can run: firstclear league, firstclear check, firstclear docs, firstclear site"
        )
    if step in ("tables", "record", "export", "trial", "picture") and not (ws.cache / "tables").exists():
        raise SystemExit(
            f"There are no tables in {ws.cache}. Run: firstclear extract (needs the match data, see DATA.md)"
        )


def check(_: config.Workspace) -> None:
    """Print the claims of the app, the README and the video. Needs only web/record.json, which is in the repository."""
    r = json.loads(config.RECORD.read_text())

    def points(value: dict, key: str = "delivered") -> str:
        low, high = (100 * v for v in value["range"])
        return f"{100 * value[key]:.1f} ({low:.1f} to {high:.1f})"

    for year, season in r["seasons"].items():
        everything = season["all"]
        for name in ("sheet", "kept"):
            c = everything[name]
            print(f"{year} {name}: {c['lines']:,} lines claim {100 * c['claimed']:.1f} points, deliver {points(c)}")
        ten = season["budget"]["all"]["10"]["difference"]
        print(f"{year} ten lines against ten lines: {points(ten, 'mean')} points a line for First Clear")
        rule = r["rule_of_thumb"][year]
        miss = {
            name: f"{100 * value:.1f}"
            for name, value in rule["miss"]["stands_out"].items()
            if name != "lines" and isinstance(value, float)
        }
        print(
            f"{year} average miss on lines that stand out: sheet {miss['sheet']} points, "
            f"believing {rule['believe']:.0%} of it {miss['rule']}, First Clear {miss['first_clear']}, "
            f"of which luck {miss['luck']}"
        )
        caught = {name: v["mean"] for name, v in r["bans"][year]["caught"]["all"].items() if name != "drafts"}
        print(
            f"{year} five names catch {caught['ours']:.2f} of 3 opening bans, the last 20 games {caught['last20']:.2f}"
        )
        seen, clock = (points(r["start"][year][name], "mean") for name in ("known", "clock"))
        print(f"{year} right half of the map: {seen} if the start was seen, {clock} from the clock")
    for sheet in r["paste"]["test"]:
        kept = sheet["kept"]
        print(f"pasted, {sheet['games']} games: kept lines claim {100 * kept['claimed']:.1f}, deliver {points(kept)}")


def main() -> None:
    steps = {
        "extract": None,
        "tables": build_tables,
        "record": record.build,
        "export": export.build,
        "docs": lambda _: docs.update(),
    }
    parser = argparse.ArgumentParser(prog="firstclear", description=__doc__)
    parser.add_argument("step", choices=[*steps, "all", "league", "trial", "picture", "check", "site"])
    parser.add_argument("--workers", type=int, default=1, help="processes for extract")
    parser.add_argument("--limit", type=int, default=0, help="extract only the first series (smoke test)")
    parser.add_argument("--keep", action="store_true", help="make the result of trial the version to beat")
    parser.add_argument(
        "--for-the-judges", action="store_true", help="site: the real sheets, not for the public (see DATA.md)"
    )
    args = parser.parse_args()
    extra = {
        "league": play_league,
        "trial": lambda ws: trial.run(ws, args.keep),
        "picture": picture.build,
        "check": check,
        "site": lambda ws: site.build(ws, args.for_the_judges),
    }
    ws = config.real()
    ready(args.step, ws)
    for name in steps if args.step == "all" else [args.step]:
        begun = time.time()
        if name == "extract":
            extract.run(ws, args.workers, args.limit)
        else:
            (steps | extra)[name](ws)
        print(f"{name} done in {time.time() - begun:.0f} s", flush=True)


if __name__ == "__main__":
    main()
