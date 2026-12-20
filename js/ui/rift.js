// The picture of the Rift: where junglers stand, weighted by the chances of this moment. Drawn from positions of earlier
// games only (pipeline/firstclear/picture.py), there is no artwork of the game in it.
import { el, token } from "../dom.js";

/** @import { Index } from "../types" */
/** @import { Tables } from "../model/jungler.js" */

const SIZE = 14_800; // game units
const FAINT = 0.015; // cells below this share of the strongest one stay empty

/** @param {Index["map"]} map */
export function riftView(map) {
  const canvas = el("canvas");
  const node = el("div.film", { role: "img", "aria-label": "The map of Summoner's Rift" }, canvas);
  const pen = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
  const ground = new Image();
  const cloud = document.createElement("canvas");
  cloud.width = cloud.height = map.grid;
  const cloudPen = /** @type {CanvasRenderingContext2D} */ (
    cloud.getContext("2d", { willReadFrequently: true })
  );
  const places = [...map.cells].map((c) => (c === "." ? -1 : parseInt(c, 36)));
  /** @type {{ density: Uint8Array, chances: Float64Array } | null} */
  let heat = null;
  /** @type {number[] | null} places */
  let route = null;
  /** @type {number | null} a place */
  let seen = null;

  /**
   * Share of every place that falls into each of its cells.
   * @param {Tables} tables
   * @param {boolean} red
   */
  function spread(tables, red) {
    const cells = map.grid ** 2;
    const density = tables.density.subarray(red ? cells : 0, red ? 2 * cells : cells);
    const total = new Float64Array(map.places.length);
    for (let i = 0; i < cells; i++) if (places[i] >= 0) total[places[i]] += density[i];
    return Float64Array.from(density, (v, i) => (places[i] >= 0 ? v / (total[places[i]] || 1) : 0));
  }
  /** @type {{ of: Tables, red: boolean, shares: Float64Array } | null} */
  let shares = null;

  function paintCloud() {
    if (!heat || !shares) return;
    const picture = cloudPen.createImageData(map.grid, map.grid);
    const [r, g, b] = rgb(token("--who"));
    let most = 0;
    const values = shares.shares.map((share, i) => {
      const v = places[i] >= 0 && heat ? share * heat.chances[places[i]] : 0;
      most = Math.max(most, v);
      return v;
    });
    for (let i = 0; i < values.length; i++) {
      const row = map.grid - 1 - Math.floor(i / map.grid); // the first row is the bottom of the map
      const at = 4 * (row * map.grid + (i % map.grid));
      const strength = Math.max(0, values[i] / most - FAINT) / (1 - FAINT);
      picture.data.set([r, g, b, 255 * strength ** 0.55], at);
    }
    cloudPen.putImageData(picture, 0, 0);
  }

  function draw() {
    const side = node.clientWidth;
    const sharp = Math.min(2, devicePixelRatio || 1);
    if (!side) return;
    if (canvas.width !== Math.round(side * sharp)) canvas.width = canvas.height = Math.round(side * sharp);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const spot = (/** @type {number} */ x, /** @type {number} */ y) =>
      /** @type {const} */ ([(x / SIZE) * side, side - (y / SIZE) * side]);
    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    pen.clearRect(0, 0, side, side);
    if (ground.complete && ground.naturalWidth) {
      const bright = document.documentElement.dataset.theme === "bright";
      pen.globalAlpha = bright ? 0.4 : 0.3;
      pen.filter = bright ? "invert(1)" : "none";
      pen.drawImage(ground, 0, 0, side, side);
      pen.filter = "none";
      pen.globalAlpha = 1;
    }
    if (heat) {
      pen.imageSmoothingEnabled = true;
      pen.imageSmoothingQuality = "high";
      pen.filter = `blur(${(side * sharp) / 260}px)`;
      pen.drawImage(cloud, 0, 0, side, side);
      pen.filter = "none";
    }
    pen.lineWidth = 0.12 * rem;
    pen.strokeStyle = pen.fillStyle = token("--ink");
    if (route) {
      const stops = route.map((place) => spot(...map.centres[place]));
      pen.setLineDash([0.3 * rem, 0.25 * rem]);
      pen.beginPath();
      for (const [x, y] of stops) pen.lineTo(x, y);
      pen.stroke();
      pen.setLineDash([]);
      pen.font = `600 ${0.85 * rem}px Barlow, sans-serif`;
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      for (const [i, [x, y]] of stops.entries()) {
        pen.fillStyle = token("--ink");
        pen.beginPath();
        pen.arc(x, y, 0.72 * rem, 0, 7);
        pen.fill();
        pen.fillStyle = token("--page");
        pen.fillText(String(i + 1), x, y + 0.05 * rem);
      }
    }
    if (seen !== null) {
      const [x, y] = spot(...map.centres[seen]);
      pen.fillStyle = token("--page");
      pen.beginPath();
      pen.arc(x, y, 0.6 * rem, 0, 7);
      pen.fill();
      pen.lineWidth = 0.22 * rem;
      pen.stroke();
      pen.fillStyle = token("--ink");
      pen.beginPath();
      pen.arc(x, y, 0.24 * rem, 0, 7);
      pen.fill();
    }
  }

  ground.onload = draw;
  ground.src = "img/rift.png";
  const watch = new ResizeObserver(draw);
  watch.observe(node);
  const repaint = () => {
    paintCloud();
    draw();
  };
  addEventListener("themechange", repaint);

  return {
    node,
    /**
     * @param {Tables} tables
     * @param {boolean} red
     * @param {Float64Array} chances
     */
    heat(tables, red, chances) {
      if (shares?.of !== tables || shares.red !== red)
        shares = { of: tables, red, shares: spread(tables, red) };
      heat = { density: tables.density, chances };
      repaint();
    },
    /** @param {number[] | null} places_ */
    route(places_) {
      route = places_;
      draw();
    },
    /**
     * The place at which the jungler really was.
     * @param {number | null} place
     */
    real(place) {
      seen = place;
      draw();
    },
    stop() {
      watch.disconnect();
      removeEventListener("themechange", repaint);
    },
  };
}

/** @param {string} hex */
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
