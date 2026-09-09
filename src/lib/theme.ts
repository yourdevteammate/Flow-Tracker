import { useCallback, useEffect, useState } from "react";

/**
 * Light/dark theme for the whole app. The dark palette already lives in
 * `src/styles.css` under `.dark`; we only toggle that class on <html> and
 * persist the choice. The pre-paint snippet in `__root.tsx` applies the saved
 * theme before first render to avoid a flash.
 */
export type Theme = "light" | "dark";

const STORAGE_KEY = "chronoly.theme";

export function readTheme(): Theme {
  if (typeof window === "undefined") return "light";
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // ignore
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(theme: Theme) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", theme === "dark");
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => setTheme(readTheme()), []);
  const toggle = useCallback(() => {
    setTheme((prev) => {
      const next: Theme = prev === "dark" ? "light" : "dark";
      applyTheme(next);
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);
  return { theme, toggle } as const;
}
