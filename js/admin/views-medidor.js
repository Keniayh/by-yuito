/* Panel · Medidor de uñas (Yüito Nails): tallas de tips con moneda, en su propia página dentro del panel */
window.Yuito = window.Yuito || {};
(function (Y) {
  var el = Y.dom.el;
  function mount(host) {
    Y.dom.clear(host);
    host.appendChild(el('div', { class: 'toolbar' }, [el('h2', { text: 'Medidor de uñas' }),
      el('a', { class: 'btn sm alt', href: '/admin/medidor/', target: '_blank', rel: 'noopener', text: 'Abrir en pantalla completa' })]));
    host.appendChild(el('p', { class: 'sub', text: 'Recorte los tips con una moneda, pruébelos sobre la foto de la mano y saque la hoja a tamaño real para imprimir. Los tips recortados quedan guardados en este navegador.' }));
    host.appendChild(el('iframe', { class: 'medidor-frame', src: '/admin/medidor/', title: 'Medidor de tallas de uñas' }));
    return Promise.resolve();
  }
  Y.viewMedidor = { mount: mount };
})(window.Yuito);
