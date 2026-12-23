/* Medidor dentro del panel de Yüito: guarda la cajita de tips y las mediciones de
   cada clienta en Supabase (privado, solo la cuenta administradora), para retomarlas.
   Usa la misma sesión del panel (mismo sitio), así que hay que entrar primero al panel. */
(function () {
  var cfg = window.Yuito && window.Yuito.config && window.Yuito.config.supabase;
  if (!cfg || !window.supabase) return;
  var db = window.supabase.createClient(cfg.url, cfg.publishableKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  var B = 'nails-privado';
  function ok(r) { if (r.error) throw r.error; return r.data; }
  function session() { return db.auth.getSession().then(function (r) { if (!r.data || !r.data.session) throw new Error('sin sesión'); return r.data.session; }); }
  function download(path) { return db.storage.from(B).download(path).then(ok); }

  window.YNCloud = {
    tips: {
      all: function () {
        return session().then(function () { return db.from('nails_tips').select('*').order('talla'); }).then(ok).then(function (rows) {
          return Promise.all(rows.map(function (r) { return download(r.path).then(function (blob) { return { rec: r.rec, blob: blob }; }, function () { return null; }); }));
        }).then(function (a) { return a.filter(Boolean); });
      },
      put: function (size, rec, blob) {
        var path = 'tips/talla-' + size + '.png';
        return db.storage.from(B).upload(path, blob, { contentType: 'image/png', upsert: true }).then(ok)
          .then(function () { return db.from('nails_tips').upsert({ talla: size, rec: rec, path: path }); }).then(ok);
      },
      del: function (size) {
        return db.from('nails_tips').delete().eq('talla', size).then(ok).then(function () { return db.storage.from(B).remove(['tips/talla-' + size + '.png']); });
      }
    }
  };

  /* ---------- barra de clienta ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var pedidos = [], cur = null;
  function sideKey(m) { return m === 'Mano izquierda' ? 'izquierda' : 'derecha'; }

  document.addEventListener('DOMContentLoaded', function () {
    var css = document.createElement('style');
    css.textContent = '.ynbar{max-width:1240px;margin:10px auto 0;padding:0 16px}.ynbar>div{background:#fff;border:2px solid var(--line);border-radius:16px;padding:10px 12px;display:flex;flex-wrap:wrap;gap:8px;align-items:center}' +
      '.ynbar a.back{font-family:Fredoka,sans-serif;font-weight:600;color:var(--wine);text-decoration:none;min-height:44px;display:inline-flex;align-items:center;padding:0 8px}' +
      '.ynbar select{min-height:44px}.ynbar .ynmsg{flex-basis:100%;margin:0;font-size:14px;color:var(--soft)}.ynbar .grow{flex:1 1 180px}';
    document.head.appendChild(css);
    var bar = document.createElement('div'); bar.className = 'ynbar';
    bar.innerHTML = '<div><a class="back" href="../">← Panel</a>' +
      '<select class="grow" id="ynCli" aria-label="Clienta"><option value="">Elija la clienta…</option></select>' +
      '<select id="ynMano" aria-label="Mano"><option>Mano derecha</option><option>Mano izquierda</option></select>' +
      '<button type="button" id="ynOpen">Abrir guardada</button><button type="button" id="ynSave" class="main">Guardar medición</button>' +
      '<p class="ynmsg" id="ynMsg" aria-live="polite">Elija la clienta para guardar o retomar su medición.</p></div>';
    var nav = document.querySelector('nav.tabs'); nav.parentNode.insertBefore(bar, nav.nextSibling);
    var $ = function (id) { return document.getElementById(id); }, msg = function (t) { $('ynMsg').textContent = t; };

    function refreshOpen() {
      var m = cur && cur.medicion && cur.medicion[sideKey($('ynMano').value)];
      $('ynOpen').disabled = !m; $('ynOpen').title = m ? 'Guardada el ' + new Date(m.fecha).toLocaleString('es-CO') : 'Esta mano aún no tiene medición guardada';
    }
    function pick(id, auto) {
      cur = pedidos.filter(function (p) { return p.id === id; })[0] || null; refreshOpen();
      if (!cur) { msg('Elija la clienta para guardar o retomar su medición.'); return; }
      if (window.YN) window.YN.setClient(cur.nombre);
      var med = cur.medicion || {}, last = med._ultima;
      if (auto && last && med[last]) { $('ynMano').value = last === 'izquierda' ? 'Mano izquierda' : 'Mano derecha'; refreshOpen(); open(); return; }
      msg(Object.keys(med).filter(function (k) { return k !== '_ultima'; }).length ? 'Tiene medición guardada: elija la mano y pulse «Abrir guardada».' : 'Suba la foto de la mano, mida y pulse «Guardar medición».');
    }
    function open() {
      var m = cur && cur.medicion && cur.medicion[sideKey($('ynMano').value)]; if (!m) return;
      if (window.YN.hasHand() && !confirm('Se reemplaza la foto y las marcas que tiene ahora en pantalla. ¿Continuar?')) return;
      msg('Abriendo la medición…'); $('ynOpen').disabled = true;
      download(m.foto).then(function (blob) { return window.YN.importHand(m.state, blob); }).then(function (falt) {
        msg('Medición de ' + cur.nombre + ' (' + $('ynMano').value.toLowerCase() + ') abierta tal como la dejó' + (falt.length ? '. Faltan en la cajita los tips: ' + falt.join(', ') + '.' : '.'));
        refreshOpen();
      }, function (e) { msg('No se pudo abrir: ' + (e.message || e)); refreshOpen(); });
    }
    function save() {
      if (!cur) { msg('Primero elija la clienta.'); $('ynCli').focus(); return; }
      if (!window.YN.hasHand()) { msg('Primero suba la foto de la mano en la pestaña 2.'); return; }
      var side = sideKey($('ynMano').value), ex = window.YN.exportHand(), path = 'pedidos/' + cur.id + '/mano-' + side + '.jpg';
      $('ynSave').disabled = true; msg('Guardando…');
      var file = ex.file, okType = file && /^image\/(jpeg|png|webp)$/.test(file.type) && file.size <= 10 * 1024 * 1024;
      var ready = okType ? Promise.resolve(file) : new Promise(function (res) {   // misma resolución: las marcas están en píxeles de la foto
        var c = document.createElement('canvas'); c.width = ex.state.w; c.height = ex.state.h;
        createImageBitmap(file).then(function (bmp) { c.getContext('2d').drawImage(bmp, 0, 0); c.toBlob(res, 'image/jpeg', 0.9); });
      });
      ready.then(function (blob) {
        path = 'pedidos/' + cur.id + '/mano-' + side + (blob.type === 'image/png' ? '.png' : blob.type === 'image/webp' ? '.webp' : '.jpg');
        return db.storage.from(B).upload(path, blob, { contentType: blob.type, upsert: true }).then(ok);
      }).then(function () {
        var med = Object.assign({}, cur.medicion || {}), tl = Object.assign({}, cur.tallas || {});
        med[side] = { state: ex.state, foto: path, fecha: new Date().toISOString() }; med._ultima = side;
        if (ex.state.tallas.some(Boolean)) tl[$('ynMano').value] = ex.state.tallas;
        var patch = { medicion: med, tallas: tl }; if (cur.estado === 'midiendo' && ex.state.tallas.filter(Boolean).length >= 4) patch.estado = 'proceso';
        return db.from('nails_pedidos').update(patch).eq('id', cur.id).select().single().then(ok);
      }).then(function (row) {
        Object.assign(cur, row); $('ynSave').disabled = false; refreshOpen();
        msg('Guardado en ' + cur.nombre + ' · ' + $('ynMano').value.toLowerCase() + ', ' + new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) + '. Puede cerrar y retomarla luego.');
      }, function (e) { $('ynSave').disabled = false; msg('No se pudo guardar: ' + (e.message || e) + (/nails_|Bucket/i.test(e.message || '') ? ' (falta activar 004_nails.sql en Supabase)' : '')); });
    }
    $('ynCli').onchange = function () { pick(this.value, false); try { history.replaceState(null, '', this.value ? '?pedido=' + this.value : location.pathname); } catch (e) { } };
    $('ynMano').onchange = function () { refreshOpen(); var s = document.getElementById('side'); if (s) s.value = this.value; };
    $('ynOpen').onclick = open; $('ynSave').onclick = save;

    session().then(function () { return db.from('nails_pedidos').select('id,nombre,estado,tallas,medicion').order('created_at', { ascending: false }); }).then(ok).then(function (rows) {
      pedidos = rows; $('ynCli').insertAdjacentHTML('beforeend', rows.map(function (p) { return '<option value="' + p.id + '">' + esc(p.nombre) + '</option>'; }).join(''));
      var want = new URLSearchParams(location.search).get('pedido');
      if (want && rows.some(function (p) { return p.id === want; })) { $('ynCli').value = want; pick(want, true); }
      if (!rows.length) msg('Todavía no hay clientas: créelas en el panel, pestaña «Pedidos uñas».');
    }, function (e) {
      $('ynSave').disabled = true; $('ynOpen').disabled = true;
      msg(/sin sesión/.test(e.message || '') ? 'Para guardar mediciones, entre primero al panel con su cuenta.' : /nails_|PGRST20|42P01/i.test((e.message || '') + (e.code || '')) ? 'Falta activar la base de datos de Yüito Nails (004_nails.sql en Supabase).' : 'No se pudo conectar: ' + (e.message || e));
    });
  });
})();
