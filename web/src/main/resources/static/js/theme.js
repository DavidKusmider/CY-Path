// Runs before the page is drawn, so that the wrong theme or language never flashes
(() => {
  const saved = key => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const root = document.documentElement;
  root.dataset.theme = saved('theme') === 'light' ? 'light' : 'dark';
  root.dataset.motion = saved('motion') ?? (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'off' : 'on');
  root.lang = saved('lang') ?? (navigator.language?.toLowerCase().startsWith('fr') ? 'fr' : 'en');
})();
