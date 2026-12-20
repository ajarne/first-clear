// Runs before the first paint, so that the page does not flash in the wrong colours.
try {
  if (localStorage.getItem("bright")) document.documentElement.dataset.theme = "bright";
} catch {
  // private windows may refuse, then it stays dark
}
