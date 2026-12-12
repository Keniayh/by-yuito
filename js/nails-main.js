/* Punto de entrada de la página Yüito Nails: carga los diseños de la categoría «yuito-nails» */
(function (Y) {
  function start() {
    Y.links.hydrate();
    var NAILS = 'yuito-nails';
    function show(list) { Y.nails.render(list || []); }
    Y.catalogService.load().then(function (data) {
      show(data.products.filter(function (p) { return p.category && p.category.slug === NAILS; }));
    }, function () { show([]); }).catch(function () { show([]); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window.Yuito);
