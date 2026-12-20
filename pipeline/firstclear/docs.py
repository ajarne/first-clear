"""Numbers in the documents, straight from the record.

A number is followed by a comment that says where it comes from and how it is written. Nobody sees it on the rendered
page::

    claims 22<!--=seasons.2026.all.sheet.claimed:pt--> points in 15,752<!--=seasons.2026.all.sheet.lines:,--> lines

``firstclear docs`` writes the current values in front of the comments, and tests/test_docs.py fails when one is out
of date. So a text can be wrong, but not about a number.

Formats are Python's, plus ``pt`` and ``.1pt`` for points (a share times 100, without a sign), ``+.1pt`` with a sign,
and ``%``. A path that contains dots itself is written with slashes: ``kinds/d_slow/sheet/claimed``.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

from .config import RECORD, REPO

FILES = ("README.md", "METHOD.md", "DATA.md", "AI_SHOWCASE.md")
QUOTE = re.compile(r"([^\s|(*]+)<!--=([^:>]+?)(?::([^>]+?))?-->")
OPEN = re.compile(r"<!-- TODO ([^:\n]*)")


def look_up(record: dict, path: str):
    """``a.b.0.c`` or ``a/b/0/c`` in nested dictionaries and lists."""
    value = record
    for key in path.split("/" if "/" in path else "."):
        value = value[int(key)] if isinstance(value, list) else value[key]
    return value


def write(value, spec: str | None) -> str:
    if isinstance(value, str) or spec is None:
        return str(value)
    if spec.endswith("pt"):
        shown = format(100 * value, spec[:-2] + "f" if "." in spec else spec[:-2] + ".0f")
        return shown.replace("-", "−")
    return format(value, ".0%" if spec == "%" else spec).replace("-", "−")


def filled(text: str, record: dict) -> str:
    """The text with current values."""

    def quote(match: re.Match) -> str:
        _, path, spec = match.groups()
        return f"{write(look_up(record, path), spec)}<!--={path}{f':{spec}' if spec else ''}-->"

    return QUOTE.sub(quote, text)


def files() -> list[Path]:
    return [path for name in FILES if (path := REPO / name).exists()]


def update() -> None:
    record = json.loads(RECORD.read_text())
    for path in files():
        text = path.read_text()
        path.write_text(filled(text, record))
        missing = f", still to write: {', '.join(gaps)}" if (gaps := OPEN.findall(text)) else ""
        print(f"{path.name}: {len(QUOTE.findall(text))} numbers{missing}")
