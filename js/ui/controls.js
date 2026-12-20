// Buttons and switches that several pages use.
import { el } from "../dom.js";

/** @import { Child } from "../dom.js" */
/** @import { Context } from "../main.js" */

/**
 * A choice between a few things that are all visible.
 * @template {string} T
 * @param {string} label
 * @param {[T, string][]} options
 * @param {T} value
 * @param {(value: T) => void} pick
 */
export function segmented(label, options, value, pick) {
  return el(
    "div.segmented",
    { role: "group", "aria-label": label },
    options.map(([key, text]) =>
      el("button", { type: "button", "aria-pressed": String(key === value), onclick: () => pick(key) }, text),
    ),
  );
}

/**
 * Switch between the opponent and our own team.
 * @param {Context} context
 */
export const teamSwitch = ({ series, who, set }) =>
  segmented(
    "Team",
    [
      ["them", series.teams[1].name],
      ["us", series.teams[0].name],
    ],
    who ? "them" : "us",
    (value) => set({ team: value === "us" ? "us" : null }),
  );

/**
 * A button that says what it did.
 * @param {string} text
 * @param {string} done
 * @param {() => Promise<void> | void} act
 */
export function action(text, done, act) {
  const button = el(
    "button.button",
    {
      type: "button",
      onclick: async () => {
        try {
          await act();
          button.textContent = done;
        } catch {
          button.textContent = "Did not work";
        }
        setTimeout(() => (button.textContent = text), 1800);
      },
    },
    text,
  );
  return button;
}

/**
 * Copies text, also where the clipboard is blocked.
 * @param {string} text
 */
export async function copy(text) {
  if (navigator.clipboard && isSecureContext) return navigator.clipboard.writeText(text);
  const area = el("textarea", { style: { position: "fixed", opacity: 0 } });
  area.value = text;
  document.body.append(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  if (!ok) throw new Error("copy refused");
}

/**
 * Details that are not needed to understand the page.
 * @param {string} title
 * @param {...(Child | Child[])} children
 */
export const fold = (title, ...children) => el("details", null, el("summary", null, title), ...children);
