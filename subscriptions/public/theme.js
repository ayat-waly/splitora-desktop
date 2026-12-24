// Runs before the first paint so the page never flashes the wrong theme.
try { document.documentElement.dataset.theme = localStorage.getItem('splitora-panel-theme') === 'dark' ? 'dark' : 'light'; } catch { /* default: light */ }
