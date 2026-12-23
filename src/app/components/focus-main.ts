/**
 * Moves focus to the page content. For a button that disappears once it is pressed:
 * otherwise focus falls back to `<body>`, and a keyboard user loses their place.
 *
 * `<main>` cannot take focus by itself, hence the `tabIndex`; -1 keeps it out of the
 * Tab order. The focus ring is off: there is nothing to press in `<main>` itself, and
 * the ring would frame the whole page, even for a mouse user who closed a dialog with
 * Escape. GOV.UK Frontend does the same for its skip link (`skip-link/_mixin.scss`).
 */
export function focusMain(): void {
  const main = document.querySelector("main");
  if (!main) return;
  main.tabIndex = -1;
  main.style.outline = "none";
  main.focus({ preventScroll: true });
}
