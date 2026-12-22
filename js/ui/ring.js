// The focus ring: the barrel of a lens. Turn it from "last 20 games" to "next game" and the luck goes out of the sheet.
// It is drawn as a real cylinder seen from the side: whatever is engraved on it gets narrower towards the edges.
import { animate, calm, token } from "../dom.js";

const TURN = 1.04; // radians between the two words
const GRIP = 0.0165; // radians between two grooves
const END = 1.46; // beyond this angle the surface is seen edge-on

/**
 * *
 * @param {HTMLCanvasElement} canvas
 * @param {{ label: string, from: string, to: string, say: (f: number) => string, turned: (f: number) => void }} options
 */
export function focusRing(canvas, { label, from, to, say, turned }) {
  const pen = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
  let f = 0;
  let [width, height, rem] = [0, 0, 16];
  let frame = 0;
  let stop = () => {};
  const radius = () => width * 0.54;

  function resize() {
    const sharp = Math.min(2, devicePixelRatio || 1);
    [width, height] = [canvas.clientWidth, canvas.clientHeight];
    rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    canvas.width = width * sharp;
    canvas.height = height * sharp;
    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    draw();
  }

  /**
   * Where something engraved at this angle is seen, and how narrow.
   * @param {number} angle
   */
  const place = (angle) => ({ x: width / 2 + radius() * Math.sin(angle), narrow: Math.cos(angle) });

  /**
   * Letters follow the curve one by one.
   * @param {string} text
   * @param {number} centre
   */
  function engrave(text, centre) {
    pen.font = `600 ${1.32 * rem}px "Barlow Condensed", sans-serif`;
    const widths = [...text].map((letter) => pen.measureText(letter).width * 1.03);
    let at = centre - widths.reduce((a, b) => a + b, 0) / 2 / radius();
    for (const [i, letter] of [...text].entries()) {
      const angle = at + widths[i] / 2 / radius();
      at += widths[i] / radius();
      if (Math.abs(angle) > END) continue;
      const { x, narrow } = place(angle);
      pen.save();
      pen.translate(x, height / 2 + 0.06 * rem);
      pen.scale(narrow, 1);
      pen.fillStyle = `rgba(242, 245, 247, ${0.98 * narrow ** 1.5})`;
      pen.fillText(letter, 0, 0);
      pen.restore();
    }
    return widths.reduce((a, b) => a + b, 0) / radius();
  }

  function draw() {
    const turn = f * TURN;
    const grip = Math.round(height * 0.2);
    pen.clearRect(0, 0, width, height);
    const metal = pen.createLinearGradient(0, 0, width, 0);
    for (const [at, colour] of /** @type {[number, string][]} */ ([
      [0, "#0a0e12"],
      [0.2, "#161e26"],
      [0.5, "#2c3843"],
      [0.8, "#161e26"],
      [1, "#0a0e12"],
    ]))
      metal.addColorStop(at, colour);
    pen.fillStyle = metal;
    pen.fillRect(0, 0, width, height);

    for (let a = -END - (turn % GRIP); a < END; a += GRIP) {
      const { x, narrow } = place(a);
      if (x < 0 || x > width) continue;
      pen.fillStyle = `rgba(5, 8, 11, ${0.78 * narrow})`;
      for (const y of [0, height - grip]) pen.fillRect(x, y, Math.max(0.6, 2.6 * narrow), grip);
      pen.fillStyle = `rgba(196, 211, 224, ${0.17 * narrow})`;
      for (const y of [0, height - grip]) pen.fillRect(x + 2.8 * narrow, y, Math.max(0.4, narrow), grip);
    }
    pen.fillStyle = "rgba(5, 8, 11, 0.7)";
    pen.fillRect(0, grip, width, 1);
    pen.fillRect(0, height - grip - 1, width, 1);

    pen.textAlign = "center";
    pen.textBaseline = "middle";
    const first = engrave(from, -turn);
    const last = engrave(to, TURN - turn);

    // Between the words a wedge gets thinner: so much luck is left.
    const [begin, end] = [first / 2 + 0.05, TURN - last / 2 - 0.05];
    const thick = height * 0.15;
    const steps = 48;
    pen.beginPath();
    for (let i = 0; i <= 2 * steps; i++) {
      const way = i <= steps ? i / steps : 2 - i / steps;
      const angle = Math.max(-END, Math.min(END, begin + (end - begin) * way - turn));
      const half = (thick * (1 - way) + 1) / 2;
      pen.lineTo(place(angle).x, height / 2 + (i <= steps ? -half : half));
    }
    pen.closePath();
    const shine = pen.createLinearGradient(0, 0, width, 0);
    for (const at of [0, 0.25, 0.5, 0.75, 1])
      shine.addColorStop(at, `rgba(168, 182, 194, ${0.62 * Math.sin(Math.PI * at) ** 1.5})`);
    pen.fillStyle = shine;
    pen.fill();

    // the mark on the body of the lens does not turn
    pen.fillStyle = token("--mark");
    const mark = 0.45 * rem;
    pen.beginPath();
    pen.moveTo(width / 2 - mark, 0);
    pen.lineTo(width / 2 + mark, 0);
    pen.lineTo(width / 2, grip * 0.95);
    pen.closePath();
    pen.fill();
    pen.fillRect(width / 2 - 1, height - grip * 0.9, 2, grip * 0.9);
  }

  /** @param {number} to_ */
  function set(to_) {
    f = Math.min(1, Math.max(0, to_));
    canvas.setAttribute("aria-valuenow", String(Math.round(f * 100)));
    canvas.setAttribute("aria-valuetext", say(f));
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
    turned(f);
  }

  /**
   * Turns by itself.
   * @param {number} goal
   * @param {number} [ms]
   */
  function go(goal, ms = 900) {
    stop();
    const begin = f;
    stop = animate(calm() ? 0 : ms, (done) => {
      const eased = done < 0.5 ? 4 * done ** 3 : 1 - (2 - 2 * done) ** 3 / 2;
      set(begin + (goal - begin) * eased);
    });
  }

  /**
   * The same after a moment, unless somebody takes the ring first.
   * @param {number} goal
   * @param {number} ms
   * @param {number} wait
   */
  function soon(goal, ms, wait) {
    stop();
    const timer = setTimeout(() => go(goal, ms), wait);
    stop = () => clearTimeout(timer);
  }

  /** @type {{ x: number, f: number, moved: number } | null} */
  let grab = null;
  canvas.addEventListener("pointerdown", (event) => {
    stop();
    grab = { x: event.clientX, f, moved: 0 };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!grab) return;
    const way = event.clientX - grab.x;
    grab.moved = Math.max(grab.moved, Math.abs(way));
    // on a phone the thumb has less room, so the ring turns faster
    if (grab.moved > 3) set(grab.f - (way / (radius() * TURN)) * (width < 600 ? 1.6 : 1.2));
  });
  canvas.addEventListener("pointerup", (event) => {
    if (!grab) return;
    if (grab.moved <= 3) {
      // a click turns the ring to that place, a click on one of the two words all the way
      const box = canvas.getBoundingClientRect();
      const sine = (event.clientX - box.left - width / 2) / radius();
      const there = f + Math.asin(Math.min(1, Math.max(-1, sine))) / TURN;
      go(there < 0.15 ? 0 : there > 0.85 ? 1 : there, 700);
    } else if (f < 0.04 || f > 0.96) go(Math.round(f), 150);
    grab = null;
  });
  canvas.addEventListener("pointercancel", () => (grab = null));
  canvas.addEventListener("keydown", (event) => {
    /** @type {Record<string, number>} */
    const steps = {
      ArrowRight: 0.05,
      ArrowUp: 0.05,
      ArrowLeft: -0.05,
      ArrowDown: -0.05,
      PageUp: 0.25,
      PageDown: -0.25,
    };
    if (event.key in steps) {
      stop();
      set(f + steps[event.key]);
    } else if (event.key === "Home") go(0);
    else if (event.key === "End") go(1);
    else return;
    event.preventDefault();
  });

  for (const [name, value] of Object.entries({
    tabindex: "0",
    role: "slider",
    "aria-label": label,
    "aria-valuemin": "0",
    "aria-valuemax": "100",
  }))
    canvas.setAttribute(name, value);
  const watch = new ResizeObserver(resize);
  watch.observe(canvas);
  document.fonts.load('600 20px "Barlow Condensed"').then(draw, () => {});
  return {
    set,
    go,
    soon,
    draw,
    get value() {
      return f;
    },
    stop() {
      stop();
      watch.disconnect();
      cancelAnimationFrame(frame);
    },
  };
}
