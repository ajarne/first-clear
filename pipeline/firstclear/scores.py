"""How a claim is compared with what happened. Used by every test in the record.

A line *claims* that a team is some points away from the league. The next game *delivers* what it landed away from the
league in that same direction. A line that says 20 points more than the league and then happens at the league rate
delivers 0.
"""

from __future__ import annotations

import numpy as np
import polars as pl

from .engine import log_loss

DRAWS = 1500


def interval(values: np.ndarray, series: np.ndarray, draws: int = DRAWS) -> list[float]:
    """95% range of a mean. Whole series are drawn again and again, because what happens in one stands together."""
    _, which = np.unique(series, return_inverse=True)
    total, count = np.bincount(which, weights=values), np.bincount(which)
    drawn = np.random.default_rng(0).integers(0, len(count), (draws, len(count)))
    means = total[drawn].sum(1) / count[drawn].sum(1)
    return [round(float(v), 4) for v in np.percentile(means, [2.5, 97.5])]


def mean(values: np.ndarray, series: np.ndarray) -> dict:
    return {"mean": round(float(np.mean(values)), 4), "range": interval(np.asarray(values, float), series)}


def claim(lines: pl.DataFrame, says: str) -> dict | None:
    """Claimed and delivered over many lines. ``says`` is the column with the share that is claimed."""
    if len(lines) < 20:
        return None
    distance = (lines[says] - lines["rate"]).to_numpy()
    landed = np.sign(distance) * (lines["y"] - lines["rate"]).to_numpy()
    return {
        "lines": len(lines),
        "claimed": round(float(np.abs(distance).mean()), 4),
        "delivered": round(float(landed.mean()), 4),
        "range": interval(landed, lines["series"].to_numpy()),
    }


def penalty(lines: pl.DataFrame, says: str) -> np.ndarray:
    """Log-loss of every row."""
    return log_loss(lines[says].to_numpy().clip(0.005, 0.995), lines["y"].to_numpy())


def calibration(lines: pl.DataFrame, says: str, least: int = 30) -> list[dict]:
    """Lines grouped by the number they showed, in steps of ten points."""
    shown, y, steps = lines[says].to_numpy(), lines["y"].to_numpy(), []
    group = np.minimum((shown * 10 + 1e-9).astype(int), 9)
    for k in range(10):
        here = group == k
        if here.sum() >= least:
            steps.append(
                {
                    "from": k / 10,
                    "lines": int(here.sum()),
                    "said": round(float(shown[here].mean()), 4),
                    "happened": round(float(y[here].mean()), 4),
                }
            )
    return steps
