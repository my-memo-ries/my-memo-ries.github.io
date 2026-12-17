// Applique l'ambiance choisie avant le premier affichage (évite un flash).
(function () {
  try {
    var cfg = JSON.parse(localStorage.getItem('journal.cfg') || '{}');
    var ok = { iris: 1, musicien: 1, papier: 1, nuit: 1, net: 1 };
    if (cfg && cfg.look === 2 && ok[cfg.theme]) document.documentElement.setAttribute('data-theme', cfg.theme);
  } catch (e) { /* stockage indisponible : ambiance par défaut */ }
})();
