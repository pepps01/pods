/**
 * Light / dark mode for the web app. The choice ("system", "light" or "dark") is kept in
 * localStorage; <html data-theme> always holds the resolved mode, which tokens.css reads.
 */
export type ThemeChoice = 'system' | 'light' | 'dark';

export const THEME_KEY = 'pods-theme';

/**
 * Runs in <head> before the page paints, so a dark-mode reader never sees a white flash.
 * Kept tiny and dependency-free because it is inlined as a string.
 */
export const themeBootScript = `(function(){try{var c=localStorage.getItem('${THEME_KEY}');var d=c==='dark'||(c!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light'}catch(e){}})()`;

export function readThemeChoice(): ThemeChoice {
  try {
    const c = localStorage.getItem(THEME_KEY);
    return c === 'light' || c === 'dark' ? c : 'system';
  } catch {
    return 'system';
  }
}

const systemDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches;

export function applyTheme(choice: ThemeChoice = readThemeChoice()): void {
  const dark = choice === 'dark' || (choice === 'system' && systemDark());
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

export function saveThemeChoice(choice: ThemeChoice): void {
  try {
    if (choice === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {
    /* private mode: the choice lasts for this page only */
  }
  applyTheme(choice);
  window.dispatchEvent(new Event('pods-theme'));
}
