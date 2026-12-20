"""The Rift in words: ten zones and 29 named places, in game units (0 to about 14,800 both ways).

Blue's base is at the bottom left, red's at the top right. Topside is the half above the line between them.
"""

from __future__ import annotations

import numpy as np

SIZE = 14_800

# --- zones ------------------------------------------------------------------------------------------------------------
ZONES = (
    "blue topside jungle",
    "blue botside jungle",
    "red topside jungle",
    "red botside jungle",
    "top river",
    "bot river",
    "top lane",
    "mid lane",
    "bot lane",
    "base",
)
BLUE_TOP, BLUE_BOT, RED_TOP, RED_BOT, TOP_RIVER, BOT_RIVER, TOP, MID, BOT, BASE = range(len(ZONES))
NOWHERE = -1
#: The same zones seen by the red side: blue's jungle is the enemy's. The last entry keeps NOWHERE where it is.
SEEN_BY_RED = np.array([RED_TOP, RED_BOT, BLUE_TOP, BLUE_BOT, 4, 5, 6, 7, 8, 9, NOWHERE], np.int8)


def zone(x, y) -> np.ndarray:
    """Zone of every position. The base beats the lanes, lanes beat the river, the river beats the jungle."""
    x, y = np.asarray(x, np.float32), np.asarray(y, np.float32)
    along, across = x + y, y - x  # along: from blue's base to red's; across: positive on the topside
    blue_half, topside = along <= SIZE, across > 0
    found = np.full(x.shape, NOWHERE, np.int8)
    for where, name in (
        (blue_half & topside, BLUE_TOP),
        (blue_half & ~topside, BLUE_BOT),
        (~blue_half & topside, RED_TOP),
        (~blue_half & ~topside, RED_BOT),
        (np.abs(along - SIZE) < 1750, np.where(topside, TOP_RIVER, BOT_RIVER)),
        (np.abs(across) < 1150, MID),
        (
            ((x < 2100) & (y > 3500))
            | ((y > 12900) & (x < 11300))
            | ((x < 4100) & (y > 11000))
            | ((x < 3000) & (y > 9900)),
            TOP,
        ),
        (
            ((y < 2000) & (x > 3500))
            | ((x > 12900) & (y < 11300))
            | ((x > 11000) & (y < 4100))
            | ((x > 9900) & (y < 3000) & (across < -8200)),
            BOT,
        ),
        (((x < 3900) & (y < 3900) & (along < 6800)) | ((x > 10900) & (y > 10900) & (along > 23000)), BASE),
    ):
        found = np.where(where, name, found)
    return np.where(np.isfinite(x) & np.isfinite(y), found, NOWHERE).astype(np.int8)


# --- places -----------------------------------------------------------------------------------------------------------
#: Camps of both jungles, topside first. Blue and red do not have the same camps topside.
CAMPS = {
    "blue": {
        "Blue Buff": (3800, 7900),
        "Gromp": (2150, 8400),
        "Wolves": (3800, 6450),
        "Raptors": (6950, 5450),
        "Red Buff": (7750, 4000),
        "Krugs": (8400, 2700),
    },
    "red": {
        "Red Buff": (7100, 10900),
        "Krugs": (6400, 12200),
        "Raptors": (7850, 9500),
        "Wolves": (11000, 8400),
        "Blue Buff": (11050, 7000),
        "Gromp": (12700, 6450),
    },
}
RIVER = {
    "top scuttle": (4400, 9800),
    "Baron pit": (5000, 10400),
    "river above mid": (6200, 8600),
    "river below mid": (8600, 6200),
    "bot scuttle": (10400, 5000),
    "dragon pit": (9800, 4400),
}
#: All 29 places: six camps of blue, six of red, the river, three parts of each lane from blue to red, both bases.
PLACES = (
    *(f"{side} {camp}" for side, camps in CAMPS.items() for camp in camps),
    *RIVER,
    *(f"{lane} lane, {part}" for lane in ("top", "mid", "bot") for part in ("blue half", "middle", "red half")),
    "blue base",
    "red base",
)
_LANE_CENTRES = (
    *((1400, 7000), (2600, 12200), (7800, 13400)),
    *((4600, 4600), (7400, 7400), (10200, 10200)),
    *((7000, 1400), (12200, 2600), (13400, 7800)),
)
CENTRES = np.array(
    [*CAMPS["blue"].values(), *CAMPS["red"].values(), *RIVER.values(), *_LANE_CENTRES, (1800, 1800), (13000, 13000)],
    float,
)
_LANES = 18  #: places from here on are lanes and bases
#: ``MIRRORED[k]`` is the place that means to red what place k means to blue.
MIRRORED = np.array([*range(6, 12), *range(6), *range(12, 18), 20, 19, 18, 23, 22, 21, 26, 25, 24, 28, 27])


def place(x, y) -> np.ndarray:
    """Index into PLACES: lanes and bases by zone, everything else by the nearest camp or river spot."""
    x, y = np.asarray(x, np.float64), np.asarray(y, np.float64)
    along, where = x + y, zone(x, y)
    squared = (x[..., None] - CENTRES[:_LANES, 0]) ** 2 + (y[..., None] - CENTRES[:_LANES, 1]) ** 2
    found = np.where(np.isfinite(squared), squared, np.inf).argmin(-1)
    part = np.where(along < 12_800, 0, np.where(along < 16_800, 1, 2))
    for k, lane in enumerate((TOP, MID, BOT)):
        found = np.where(where == lane, _LANES + 3 * k + part, found)
    found = np.where(where == BASE, np.where(along < SIZE, _LANES + 9, _LANES + 10), found)
    return np.where(where == NOWHERE, NOWHERE, found).astype(np.int8)
