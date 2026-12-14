/* Yüito Nails: elegir diseño, forma, largo y talla, y pedir por WhatsApp con todo escrito.
   Los diseños son productos de la categoría «yuito-nails» del panel; si aún no hay,
   se muestra el kit con «diseño a su elección». */
window.Yuito = window.Yuito || {};
(function (Y) {
  var el = Y.dom.el, pick = { diseno: null, forma: null, largo: null, talla: null };
  var FALLBACK = [{ slug: 'kit', name: 'Diseño a su elección', price_cop: null, availability: 'disponible',
    images: [{ url: 'assets/images/nails/diseno-frances.webp', alt: 'Uñas Press On rosa con francés de Yüito Nails' }] }];

  function summary() {
    var sum = document.getElementById('nails-sum'), go = document.getElementById('nails-go');
    var parts = [];
    if (pick.diseno) parts.push(pick.diseno.name);
    if (pick.forma) parts.push(pick.forma);
    if (pick.largo) parts.push(pick.largo);
    if (pick.talla) parts.push(pick.talla === 'No sé mi talla' ? 'talla por medir' : 'talla ' + pick.talla);
    sum.textContent = parts.length ? 'Su kit: ' + parts.join(' · ') : 'Elija un diseño para empezar.';
    var cta = sum.parentNode; cta.classList.remove('bump'); void cta.offsetWidth; if (parts.length) cta.classList.add('bump');
    var msg = 'Hola, quiero un kit de uñas Press On de Yüito Nails.' +
      '\nDiseño: ' + (pick.diseno ? pick.diseno.name : 'por definir') +
      '\nForma: ' + (pick.forma || 'por definir') +
      '\nLargo: ' + (pick.largo || 'por definir') +
      '\nTalla: ' + (pick.talla || 'por definir');
    go.href = Y.links.whatsapp(msg);
  }

  function card(p) {
    var out = p.availability === 'agotado';
    var b = el('button', { type: 'button', class: 'nd', role: 'radio', 'aria-checked': 'false', 'aria-label': p.name + (out ? ' (agotado)' : ''), disabled: out,
      onclick: function () {
        pick.diseno = p;
        Array.prototype.forEach.call(document.querySelectorAll('#nails-rail .nd'), function (x) { x.setAttribute('aria-checked', x === b ? 'true' : 'false'); });
        summary();
      } }, [
      p.images.length ? el('img', { src: p.images[0].url, alt: '', loading: 'lazy' }) : el('span', { class: 'nd-noimg', text: 'Foto próximamente' }),
      el('span', { class: 'nd-name', text: p.name }),
      el('span', { class: 'nd-price', text: out ? 'Agotado' : Y.dom.price(p.price_cop) })]);
    return b;
  }

  function chips() {
    document.querySelectorAll('.nails-chips').forEach(function (g) {
      var key = g.dataset.opt;
      g.querySelectorAll('.nc').forEach(function (c) {
        c.addEventListener('click', function () {
          pick[key] = c.textContent.trim();
          g.querySelectorAll('.nc').forEach(function (x) { x.setAttribute('aria-pressed', x === c ? 'true' : 'false'); });
          if (key === 'talla' && pick.talla === 'No sé mi talla') { var d = document.querySelector('.nails-guide'); if (d) d.open = true; }
          summary();
        });
      });
    });
  }

  Y.nails = {
    render: function (list) {
      var rail = document.getElementById('nails-rail'); if (!rail) return;
      Y.dom.clear(rail);
      var items = list && list.length ? list : FALLBACK;
      items.forEach(function (p) { rail.appendChild(card(p)); });
      if (items.length === 1) rail.firstChild.click();
      if (!rail.dataset.ready) {
        rail.dataset.ready = '1'; chips();
        var root = document.documentElement;
        document.addEventListener('pointermove', function (e) {
          root.classList.toggle('in-nails', !!(e.target.closest && e.target.closest('#nails')));
        }, { passive: true });
      }
      summary();
    }
  };
})(window.Yuito);
