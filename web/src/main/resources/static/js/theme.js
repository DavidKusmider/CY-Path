// Runs before the page is drawn, so that the wrong theme never flashes. The dark theme is the default one
document.documentElement.dataset.theme = (() => {
  try {
    return localStorage.getItem('theme') === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
})();
