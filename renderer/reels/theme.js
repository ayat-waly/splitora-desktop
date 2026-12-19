/* apply the theme chosen in the main Splitora window */
try { document.documentElement.dataset.theme = localStorage.getItem('splitora-theme') || 'dark'; } catch (e) { /* default dark */ }
