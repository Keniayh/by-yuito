/* Cursor: bolita de lana que rueda al moverse (punta del hilo arriba a la izquierda) */
window.Yuito = window.Yuito || {};
(function (Y) {
  var TIP_X = 3, TIP_Y = 3, hook, ball, spin = 0, hx, hy;

  function frame() {
    var m = Y.pointer, k = Y.env.reducedMotion ? 1 : .3, vx = (m.x - hx) * k;
    hx += vx; hy += (m.y - hy) * k;
    hook.style.transform = 'translate(' + (hx - TIP_X) + 'px,' + (hy - TIP_Y) + 'px)';
    if (ball && !Y.env.reducedMotion) { spin += vx * 2.2; ball.setAttribute('transform', 'rotate(' + spin.toFixed(1) + ' 26 26)'); }
  }

  Y.cursor = {
    init: function () {
      if (!Y.env.finePointer) return;
      hook = document.getElementById('hook'); ball = hook.querySelector('.yarn'); document.documentElement.classList.add('has-hook'); hx = Y.pointer.x; hy = Y.pointer.y;
      Y.loop.add(frame);
    }
  };
})(window.Yuito);
