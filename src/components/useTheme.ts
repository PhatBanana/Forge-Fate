import { useEffect, useState } from 'react';

const read = (): 'light' | 'dark' =>
  document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';

/** The theme as it is now, from the attribute `theme.ts` writes. For the
    canvases, which no stylesheet can reach. */
export function useTheme(): 'light' | 'dark' {
  const [theme, setTheme] = useState(read);
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(read()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);
  return theme;
}
