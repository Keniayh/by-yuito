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

  /* fotos guardadas en la clienta: medicion.fotos = [{tipo:'izquierda'|'derecha'|'tips', path, fecha}] */
  function asUpload(file) {                        // misma resolución; solo re-codifica si el formato o el peso no sirven
    if (/^image\/(jpeg|png|webp)$/.test(file.type) && file.size <= 10 * 1024 * 1024) return Promise.resolve(file);
    return createImageBitmap(file).then(function (bmp) {
      var c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0);
      return new Promise(function (res) { c.toBlob(res, 'image/jpeg', 0.92); });
    });
  }
  function addFotos(id, tipo, files) {
    return Promise.all([].map.call(files, function (f, i) {
      return asUpload(f).then(function (blob) {
        var path = 'pedidos/' + id + '/fotos/' + tipo + '-' + Date.now() + '-' + i + (blob.type === 'image/png' ? '.png' : blob.type === 'image/webp' ? '.webp' : '.jpg');
        return db.storage.from(B).upload(path, blob, { contentType: blob.type }).then(ok).then(function () { return { tipo: tipo, path: path, fecha: new Date().toISOString() }; });
      });
    })).then(function (nuevas) {
      return db.from('nails_pedidos').select('medicion').eq('id', id).single().then(ok).then(function (row) {
        var med = Object.assign({}, row.medicion || {}); med.fotos = (med.fotos || []).concat(nuevas);
        return db.from('nails_pedidos').update({ medicion: med }).eq('id', id).select().single().then(ok);
      });
    });
  }
  function delFoto(id, path) {
    return db.from('nails_pedidos').select('medicion').eq('id', id).single().then(ok).then(function (row) {
      var med = Object.assign({}, row.medicion || {}); med.fotos = (med.fotos || []).filter(function (f) { return f.path !== path; });
      return db.from('nails_pedidos').update({ medicion: med }).eq('id', id).select().single().then(ok);
    }).then(function (row) { db.storage.from(B).remove([path]); return row; });
  }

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
      '.ynfotos{flex-basis:100%;display:flex;flex-direction:column;gap:8px}.ynstrip{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px}' +
      '.ynstrip figure{margin:0;flex:0 0 auto;position:relative}.ynstrip button.ph{display:block;padding:0;width:86px;height:110px;border-radius:12px;overflow:hidden;border:2px solid var(--line);background:#f6f1f2}' +
      '.ynstrip button.ph img{width:100%;height:100%;object-fit:cover}.ynstrip figcaption{font-size:12px;text-align:center;color:var(--soft)}' +
      '.ynstrip button.del{position:absolute;top:-6px;right:-6px;width:28px;height:28px;min-height:0;padding:0;border-radius:50%;font-size:15px;line-height:1}' +
      '.ynadd{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.ynadd select{min-height:40px}.ynup{min-height:40px;display:inline-flex;align-items:center;padding:0 14px;cursor:pointer}.ynup input{display:none}' +
      '.ynbar select{min-height:44px}.ynbar .ynmsg{flex-basis:100%;margin:0;font-size:14px;color:var(--soft)}.ynbar .grow{flex:1 1 180px}';
    document.head.appendChild(css);
    var bar = document.createElement('div'); bar.className = 'ynbar';
    bar.innerHTML = '<div><a class="back" href="/admin/">← Panel</a>' +
      '<select class="grow" id="ynCli" aria-label="Clienta"><option value="">Elija la clienta…</option></select>' +
      '<select id="ynMano" aria-label="Mano"><option>Mano derecha</option><option>Mano izquierda</option></select>' +
      '<button type="button" id="ynOpen">Abrir guardada</button><button type="button" id="ynSave" class="main">Guardar medición</button>' +
      '<p class="ynmsg" id="ynMsg" aria-live="polite">Elija la clienta para guardar o retomar su medición.</p>' +
      '<div class="ynfotos" id="ynFotos" hidden><div class="ynstrip" id="ynStrip"></div>' +
      '<div class="ynadd"><select id="ynTipo" aria-label="Qué foto va a subir"><option value="izquierda">Mano izquierda</option><option value="derecha">Mano derecha</option><option value="tips">Tips</option></select>' +
      '<label class="file ynup">+ Subir fotos a la clienta<input id="ynUp" type="file" accept="image/*" multiple></label></div></div></div>';
    var nav = document.querySelector('nav.tabs'); nav.parentNode.insertBefore(bar, nav.nextSibling);
    var $ = function (id) { return document.getElementById(id); }, msg = function (t) { $('ynMsg').textContent = t; };

    function refreshOpen() {
      var m = cur && cur.medicion && cur.medicion[sideKey($('ynMano').value)];
      $('ynOpen').disabled = !m; $('ynOpen').title = m ? 'Guardada el ' + new Date(m.fecha).toLocaleString('es-CO') : 'Esta mano aún no tiene medición guardada';
    }
    function pick(id, auto) {
      cur = pedidos.filter(function (p) { return p.id === id; })[0] || null; refreshOpen(); fotos();
      if (!cur) { msg('Elija la clienta para guardar o retomar su medición.'); return; }
      if (window.YN) window.YN.setClient(cur.nombre);
      var med = cur.medicion || {}, last = med._ultima;
      if (auto && last && med[last]) { $('ynMano').value = last === 'izquierda' ? 'Mano izquierda' : 'Mano derecha'; refreshOpen(); open(); return; }
      msg(Object.keys(med).filter(function (k) { return k !== '_ultima'; }).length ? 'Tiene medición guardada: elija la mano y pulse «Abrir guardada».' : 'Suba la foto de la mano, mida y pulse «Guardar medición».');
    }
    var NOMBRE = { izquierda: 'Mano izq.', derecha: 'Mano der.', tips: 'Tips' };
    function fotos() {
      var box = $('ynFotos'); box.hidden = !cur; if (!cur) return;
      var list = ((cur.medicion || {}).fotos || []).slice().sort(function (a, b) { return a.tipo < b.tipo ? -1 : a.tipo > b.tipo ? 1 : 0; });
      $('ynStrip').innerHTML = list.length ? list.map(function (f, i) {
        return '<figure><button type="button" class="ph" data-i="' + i + '" aria-label="Cargar ' + NOMBRE[f.tipo] + '"><img alt="" data-p="' + esc(f.path) + '"></button>' +
          '<button type="button" class="del" data-d="' + esc(f.path) + '" aria-label="Borrar foto">×</button><figcaption>' + NOMBRE[f.tipo] + '</figcaption></figure>';
      }).join('') : '<p class="ynmsg">Esta clienta aún no tiene fotos guardadas. Súbalas aquí o en el panel y luego solo las toca para cargarlas.</p>';
      $('ynStrip')._list = list;
      $('ynStrip').querySelectorAll('img[data-p]').forEach(function (im) {
        db.storage.from(B).createSignedUrl(im.dataset.p, 3600).then(function (r) { if (r.data) im.src = r.data.signedUrl; });
      });
    }
    function cargar(f) {
      var hand = f.tipo !== 'tips';
      if (hand && window.YN.hasHand() && !confirm('Se reemplaza la foto de la mano y las marcas que tiene en pantalla. ¿Continuar?')) return;
      msg('Cargando foto…');
      download(f.path).then(function (blob) {
        var file = new File([blob], f.path.split('/').pop(), { type: blob.type || 'image/jpeg' }), dt = new DataTransfer(); dt.items.add(file);
        if (hand) {
          $('ynMano').value = f.tipo === 'izquierda' ? 'Mano izquierda' : 'Mano derecha'; $('ynMano').onchange();
          document.getElementById('tab2').click(); var inp = document.getElementById('f2');
          inp.files = dt.files; inp.dispatchEvent(new Event('change'));
          msg('Foto de la ' + $('ynMano').value.toLowerCase() + ' cargada. Marque la moneda y las uñas.');
        } else {
          document.getElementById('tab1').click(); var t = document.getElementById('f1');
          t.files = dt.files; t.dispatchEvent(new Event('change'));
          msg('Foto de tips cargada en la pestaña 1.');
        }
      }, function (e) { msg('No se pudo cargar la foto: ' + (e.message || e)); });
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
    $('ynStrip').onclick = function (e) {
      var d = e.target.closest('button.del');
      if (d) {
        if (!d.dataset.arm) { d.dataset.arm = 1; d.textContent = '?'; d.title = 'Toque otra vez para borrar'; setTimeout(function () { delete d.dataset.arm; d.textContent = '×'; }, 3000); return; }
        delFoto(cur.id, d.dataset.d).then(function (row) { Object.assign(cur, row); fotos(); msg('Foto borrada.'); }, function (er) { msg('No se pudo borrar: ' + (er.message || er)); });
        return;
      }
      var b = e.target.closest('button.ph'); if (b) cargar($('ynStrip')._list[+b.dataset.i]);
    };
    $('ynUp').onchange = function () {
      var files = this.files; if (!files.length || !cur) return; var n = files.length, tipo = $('ynTipo').value;
      msg('Subiendo ' + n + (n > 1 ? ' fotos…' : ' foto…'));
      addFotos(cur.id, tipo, files).then(function (row) { Object.assign(cur, row); fotos(); msg(n + (n > 1 ? ' fotos guardadas' : ' foto guardada') + ' en ' + cur.nombre + '. Tóquela para cargarla.'); }, function (er) { msg('No se pudo subir: ' + (er.message || er)); });
      this.value = '';
    };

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
