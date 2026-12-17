// Applique l'ambiance choisie avant le premier affichage (évite un flash).
(function () {
  try {
    var cfg = JSON.parse(localStorage.getItem('journal.cfg') || '{}');
    var ok = { musicien: 1, papier: 1, nuit: 1, net: 1 };
    if (cfg && ok[cfg.theme]) document.documentElement.setAttribute('data-theme', cfg.theme);
  } catch (e) { /* stockage indisponible : ambiance par défaut */ }
})();
