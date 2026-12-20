"""Draws the Rift from nothing but where the ten players of every game stood. No artwork of the game is used.

The picture is a sum over all matches of two seasons. Nobody's path can be read from it.
"""

from __future__ import annotations

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

from . import tables
from .config import WEB, Workspace

PIXELS = 640
SECONDS = slice(60, 1200)
SEEN = (35, 99.6)  #: percentiles that become invisible and white
TARGET = WEB / "img" / "rift.png"


def build(ws: Workspace) -> None:
    track, visits = tables.tracks(ws), np.zeros((PIXELS, PIXELS))
    for begin in range(0, len(track.xy), 100):
        xy = np.asarray(track.xy[begin : begin + 100, SECONDS], float).reshape(-1, 2)
        cell = (xy[np.isfinite(xy[:, 0])] / 14_800 * PIXELS).astype(int).clip(0, PIXELS - 1)
        np.add.at(visits, (PIXELS - 1 - cell[:, 1], cell[:, 0]), 1)
    light = np.log1p(gaussian_filter(visits, 1.1))
    dark, white = np.percentile(light, SEEN)
    alpha = (np.clip((light - dark) / (white - dark), 0, 1) ** 1.5 * 255).astype(np.uint8)
    Image.fromarray(np.dstack([np.full_like(alpha, 255), alpha]), "LA").save(TARGET, optimize=True)
    print(f"{int(visits.sum()):,} positions in {TARGET.name}")
