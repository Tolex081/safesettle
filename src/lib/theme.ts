/**
 * Palette references for Motion. These are CSS variables, not hex values: Motion resolves
 * them on the element it animates. The values themselves live only in globals.css.
 */
export const INK = {
  paper: "var(--paper)",
  paperDeep: "var(--paper-deep)",
  paperSunk: "var(--paper-sunk)",
  ink: "var(--ink)",
  ink2: "var(--ink-2)",
  ink3: "var(--ink-3)",
  rule: "var(--rule)",
  ruleStrong: "var(--rule-strong)",
  accent: "var(--accent)",
  accentPress: "var(--accent-press)",
  onAccent: "var(--on-accent)",
} as const;

export const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

/**
 * Inline <head> script that sets data-theme before first paint: a saved choice wins,
 * otherwise light. The OS preference is not followed, so light is the default for
 * everyone until they pick dark. ThemeToggle writes the same localStorage key.
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("theme");if(t!=="dark"){t="light"}document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;
