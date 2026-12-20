/* apply the theme chosen in the main Splitora window */
try { document.documentElement.dataset.theme = localStorage.getItem('splitora-theme-v2') || 'light'; } catch (e) { /* default light */ }
