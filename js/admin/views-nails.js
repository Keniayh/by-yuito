/* Panel · Yüito Nails: pedidos y medidas de clientas, insumos y cotizador.
   Todo es privado (RLS solo administradora). Las fotos van al bucket privado
   "nails-privado" y se muestran con enlaces firmados que vencen en una hora. */
window.Yuito = window.Yuito || {};
(function (Y) {
  var A = Y.adminApi, U = Y.ui, B = 'nails-privado';
  var DEDOS = ['Pulgar', 'Índice', 'Medio', 'Anular', 'Meñique'], MANOS = ['Mano derecha', 'Mano izquierda'];
  var ESTADOS = { midiendo: 'Midiendo', proceso: 'En proceso', entregado: 'Entregado' };
  var TIPOS = ['Tips', 'Gel', 'Esmalte', 'Decoración', 'Kit', 'Empaque'];
  var HORA_MIN = 10422;   // hora del salario mínimo en Colombia desde el 15-jul-2026 (jornada de 42 h)

  function db() { return A.client(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(v) { return '$' + Math.round(v || 0).toLocaleString('es-CO'); }
  function unwrap(r) { if (r.error) { var e = new Error(A.friendly(r.error)); e.raw = r.error; throw e; } return r.data; }
  function missing(e) { var r = (e && e.raw) || e || {}, m = (r.message || '') + ' ' + (r.code || ''); return /42P01|PGRST20[05]|nails_|Bucket not found/i.test(m); }
  function setupBox(host) {
    var b = document.createElement('div'); b.className = 'box';
    b.innerHTML = '<h3>Falta activar esta sección</h3><p>La base de datos todavía no tiene las tablas de Yüito Nails. Entre a Supabase → <b>SQL Editor</b>, pegue el contenido del archivo <code>supabase/migrations/004_nails.sql</code> del repositorio y pulse <b>Run</b>. Luego recargue esta página.</p>';
    host.appendChild(b);
  }
  function fail(host, st) { return function (e) { if (missing(e)) { st.hidden = true; setupBox(host); } else { st.className = 'state errtxt'; st.textContent = e.message; } }; }

  var urls = {};
  function signed(path) {
    if (!path) return Promise.resolve('');
    var c = urls[path]; if (c && c.t > Date.now()) return Promise.resolve(c.u);
    return db().storage.from(B).createSignedUrl(path, 3600).then(function (r) { if (r.error) return ''; urls[path] = { u: r.data.signedUrl, t: Date.now() + 50 * 60000 }; return r.data.signedUrl; });
  }

  /* ---------- datos ---------- */
  var api = {
    pedidos: function () { return db().from('nails_pedidos').select('*').order('created_at', { ascending: false }).then(unwrap); },
    savePedido: function (p) {
      var body = { nombre: p.nombre, telefono: p.telefono || '', entrega: p.entrega || null, estado: p.estado, dedos: p.dedos, tallas: p.tallas || {}, notas: p.notas || '' };
      if (p.ref_path !== undefined) body.ref_path = p.ref_path;
      return (p.id ? db().from('nails_pedidos').update(body).eq('id', p.id) : db().from('nails_pedidos').insert(body)).select().single().then(unwrap);
    },
    patchPedido: function (id, patch) { return db().from('nails_pedidos').update(patch).eq('id', id).select().single().then(unwrap); },
    deletePedido: function (id) {
      var ls = function (dir) { return db().storage.from(B).list(dir, { limit: 1000 }).then(function (r) { return (r.data || []).filter(function (f) { return f.id; }).map(function (f) { return dir + '/' + f.name; }); }); };
      return Promise.all([ls('pedidos/' + id), ls('pedidos/' + id + '/fotos')]).then(function (a) {
        var files = a[0].concat(a[1]); return files.length ? db().storage.from(B).remove(files) : null;
      }).then(function () { return db().from('nails_pedidos').delete().eq('id', id).then(unwrap); });
    },
    addFotos: function (id, list) {               // list: [{tipo, file}] · misma resolución, para medir
      return Promise.all(list.map(function (x, i) {
        var f = x.file, ready = /^image\/(jpeg|png|webp)$/.test(f.type) && f.size <= 10 * 1024 * 1024 ? Promise.resolve(f) :
          createImageBitmap(f).then(function (bmp) { var c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0); return new Promise(function (r) { c.toBlob(r, 'image/jpeg', 0.92); }); });
        return ready.then(function (blob) {
          var path = 'pedidos/' + id + '/fotos/' + x.tipo + '-' + Date.now() + '-' + i + (blob.type === 'image/png' ? '.png' : blob.type === 'image/webp' ? '.webp' : '.jpg');
          return api.upload(path, blob).then(function () { return { tipo: x.tipo, path: path, fecha: new Date().toISOString() }; });
        });
      })).then(function (nuevas) {
        return db().from('nails_pedidos').select('medicion').eq('id', id).single().then(unwrap).then(function (row) {
          var med = Object.assign({}, row.medicion || {}); med.fotos = (med.fotos || []).concat(nuevas);
          return api.patchPedido(id, { medicion: med });
        });
      });
    },
    upload: function (path, blob) { return db().storage.from(B).upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: true }).then(unwrap); },
    remove: function (path) { return path ? db().storage.from(B).remove([path]) : Promise.resolve(); },
    insumos: function () { return db().from('nails_insumos').select('*').order('sort_order').order('created_at').then(unwrap); },
    saveInsumo: function (i) {
      var body = { nombre: i.nombre, tipo: i.tipo, precio: Math.max(0, Math.round(+i.precio || 0)), rinde: Math.max(0.01, +i.rinde || 1), unidad: i.unidad, nota: i.nota || '', sort_order: i.sort_order || 0 };
      return (i.id ? db().from('nails_insumos').update(body).eq('id', i.id) : db().from('nails_insumos').insert(body)).select().single().then(unwrap);
    },
    deleteInsumo: function (id) { return db().from('nails_insumos').delete().eq('id', id).then(unwrap); }
  };
  Y.nailsApi = api;

  // Lista inicial: precios de referencia de Nails Station (Hola Señorita) y ejemplos para cambiar
  var SEED = [
    ['Tips soft gel almendra (caja)', 'Tips', 25000, 120, 'unidades', 'precio de ejemplo'],
    ['Base rubber Hola Señorita 10 ml', 'Gel', 13000, 15, 'sets', 'referencia Nails Station · rinde estimado'],
    ['Builder gel Hola Señorita 004 blanco lechoso 15 g', 'Gel', 16000, 12, 'sets', 'referencia Nails Station · rinde estimado'],
    ['Esmalte Hola Señorita (un color)', 'Esmalte', 12000, 20, 'sets', 'referencia Nails Station · rinde estimado'],
    ['Top coat Hola Señorita', 'Gel', 12000, 20, 'sets', 'referencia Nails Station · rinde estimado'],
    ['Escarcha / glitter', 'Decoración', 6000, 30, 'sets', 'precio de ejemplo'],
    ['Perlas y piedras (paquete)', 'Decoración', 8000, 15, 'sets', 'precio de ejemplo'],
    ['Pegante para press on', 'Kit', 6000, 1, 'unidades', 'precio de ejemplo'],
    ['Lima', 'Kit', 10000, 20, 'unidades', 'precio de ejemplo'],
    ['Palito de naranja', 'Kit', 5000, 50, 'unidades', 'precio de ejemplo'],
    ['Adhesivos (hoja)', 'Kit', 2000, 1, 'unidades', 'precio de ejemplo'],
    ['Bolsita + cartoncito impreso', 'Empaque', 1500, 1, 'unidades', 'precio de ejemplo']
  ];
  function perSet(i) { return i.rinde > 0 ? i.precio / i.rinde : 0; }   // en "unidades" es el costo de una unidad
  function isKit(i) { return i.tipo === 'Kit' || i.tipo === 'Empaque'; }

  /* ---------- Pedidos y medidas ---------- */
  function mountPedidos(host) {
    host.innerHTML = '<div class="toolbar"><h2>Pedidos de uñas</h2><button class="btn sm" type="button" data-act="new">+ Nueva clienta</button></div>' +
      '<p class="sub">Cada clienta guarda su foto de referencia, el diseño de cada dedo, las tallas, la medición del medidor y la cotización. Si deja una medición a medias, la retoma desde aquí con «Abrir medición».</p>' +
      '<div class="filters"><input type="search" data-f="q" placeholder="Buscar clienta" aria-label="Buscar clienta"><select data-f="e" aria-label="Filtrar por estado"><option value="">Todos los estados</option><option value="midiendo">Midiendo</option><option value="proceso">En proceso</option><option value="entregado">Entregado</option></select></div>' +
      '<p class="state" role="status">Cargando…</p><div class="ncards"></div>';
    var st = host.querySelector('.state'), list = host.querySelector('.ncards'), q = host.querySelector('[data-f=q]'), fe = host.querySelector('[data-f=e]'), rows = [];
    function draw() {
      var t = q.value.trim().toLowerCase(), e = fe.value;
      var L = rows.filter(function (p) { return (!t || p.nombre.toLowerCase().indexOf(t) >= 0) && (!e || p.estado === e); });
      list.innerHTML = L.length ? L.map(card).join('') : '<p class="state">' + (rows.length ? 'No hay clientas con ese filtro.' : 'Todavía no hay clientas. Pulse «+ Nueva clienta».') + '</p>';
      L.forEach(function (p) { if (p.ref_path) signed(p.ref_path).then(function (u) { var im = list.querySelector('[data-img="' + p.id + '"]'); if (im && u) { im.src = u; im.hidden = false; } }); });
    }
    function card(p) {
      var tallas = MANOS.filter(function (m) { return p.tallas && p.tallas[m] && p.tallas[m].some(Boolean); });
      var med = p.medicion && Object.keys(p.medicion).filter(function (k) { return p.medicion[k]; });
      var c = p.cotizacion;
      return '<article class="ncard">' +
        '<div class="ntop"><div class="nthumb"><img data-img="' + p.id + '" alt="Referencia de ' + esc(p.nombre) + '" hidden>' + (p.ref_path ? '' : '<span>Sin foto de referencia</span>') + '</div>' +
        '<div><h3>' + esc(p.nombre) + '</h3><div class="pmeta">' + (p.entrega ? 'Entrega ' + new Date(p.entrega + 'T12:00').toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' }) : 'Sin fecha de entrega') + (p.telefono ? ' · ' + esc(p.telefono) : '') + '</div>' +
        '<span class="nchip ' + p.estado + '">' + ESTADOS[p.estado] + '</span>' + (med && med.length ? ' <span class="nchip">Medición guardada</span>' : '') + '</div></div>' +
        (tallas.length ? tallas.map(function (m) { return '<div class="nfing" aria-label="Tallas ' + m + '"><em>' + m.replace('Mano ', '') + '</em>' + DEDOS.map(function (d, i) { return '<div><b>' + esc(p.tallas[m][i] || '–') + '</b>' + d + '</div>'; }).join('') + '</div>'; }).join('') : '<p class="pmeta">Sin tallas todavía.</p>') +
        '<p class="pmeta">' + (p.dedos && p.dedos.some(Boolean) ? DEDOS.map(function (d, i) { return p.dedos[i] ? '<b>' + d + ':</b> ' + esc(p.dedos[i]) : ''; }).filter(Boolean).join(' · ') : 'Sin diseño definido.') + '</p>' +
        (p.notas ? '<p class="pmeta">' + esc(p.notas) + '</p>' : '') +
        (c ? '<p class="pmeta"><b>Cotización:</b> sugerido ' + money(c.sugerido) + (c.cobrado ? ' · cobrado ' + money(c.cobrado) + ' · le quedó ' + money(c.ganancia) : '') + '</p>' : '') +
        '<div class="pactions"><a class="btn sm" href="/admin/medidor/?pedido=' + p.id + '">Abrir medición</a><button class="btn sm alt" type="button" data-act="cot" data-id="' + p.id + '">Cotizar</button>' +
        '<button class="btn sm alt" type="button" data-act="edit" data-id="' + p.id + '">Editar</button><button class="btn sm alt danger-o" type="button" data-act="del" data-id="' + p.id + '">Eliminar</button></div></article>';
    }
    function load() { st.hidden = false; return api.pedidos().then(function (r) { rows = r; st.hidden = true; draw(); }, fail(host, st)); }
    q.oninput = draw; fe.onchange = draw;
    host.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-act]'); if (!b) return;
      var p = rows.filter(function (x) { return x.id === b.dataset.id; })[0];
      if (b.dataset.act === 'new') editor(null, load);
      if (b.dataset.act === 'edit') editor(p, load);
      if (b.dataset.act === 'cot') { try { sessionStorage.setItem('yn-cot', p.id); } catch (e) { } Y.adminGo('cotizador'); }
      if (b.dataset.act === 'del') U.confirm('Eliminar a «' + p.nombre + '»', 'Se borran sus fotos, medidas y cotización. No se puede deshacer.', 'Eliminar').then(function (y) {
        if (y) api.deletePedido(p.id).then(function () { U.toast('Clienta eliminada.'); return load(); }, function (e) { U.toast(e.message, 'error'); });
      });
    });
    return load();
  }

  var FOTOS = [['izquierda', 'Mano izquierda'], ['derecha', 'Mano derecha'], ['tips', 'Tips']];
  function editor(p, done) {
    var d = document.getElementById('dlg-edit'), refBlob = null, tl = (p && p.tallas) || {};
    p = p || { nombre: '', telefono: '', entrega: '', estado: 'midiendo', dedos: ['', '', '', '', ''], notas: '' };
    d.innerHTML = '<form class="dlg-body nform" method="dialog" novalidate><h2>' + (p.id ? 'Editar clienta' : 'Nueva clienta') + '</h2>' +
      '<div class="n2"><div class="fld"><label for="n-nom">Nombre</label><input id="n-nom" maxlength="80" required value="' + esc(p.nombre) + '"></div>' +
      '<div class="fld"><label for="n-tel">Teléfono</label><input id="n-tel" maxlength="30" inputmode="tel" value="' + esc(p.telefono) + '"></div></div>' +
      '<div class="n2"><div class="fld"><label for="n-ent">Fecha de entrega</label><input id="n-ent" type="date" value="' + esc(p.entrega || '') + '"></div>' +
      '<div class="fld"><label for="n-est">Estado</label><select id="n-est">' + Object.keys(ESTADOS).map(function (k) { return '<option value="' + k + '"' + (k === p.estado ? ' selected' : '') + '>' + ESTADOS[k] + '</option>'; }).join('') + '</select></div></div>' +
      '<div class="fld"><label for="n-ref">Foto de referencia del diseño</label><input id="n-ref" type="file" accept="image/jpeg,image/png,image/webp"><label for="n-ref" class="btn sm alt filebtn">Elegir foto</label><img class="nprev" alt="" hidden></div>' +
      '<fieldset class="fld"><legend>Fotos para medir (con la moneda)</legend>' + FOTOS.map(function (x) {
        var n = (((p.medicion || {}).fotos) || []).filter(function (f) { return f.tipo === x[0]; }).length;
        return '<div class="nrow nfoto"><span>' + x[1] + '</span><input id="n-f' + x[0] + '" type="file" accept="image/*" multiple><label for="n-f' + x[0] + '" class="btn sm alt filebtn">Elegir</label><small data-c="' + x[0] + '">' + (n ? n + ' guardada' + (n > 1 ? 's' : '') : 'ninguna') + '</small></div>';
      }).join('') + '<p class="hint left">En el medidor solo toca la foto para cargarla, sin buscarla en la galería.</p></fieldset>' +
      '<fieldset class="fld"><legend>Diseño por dedo</legend>' + DEDOS.map(function (dd, i) { return '<div class="nrow"><label for="n-d' + i + '">' + dd + '</label><input id="n-d' + i + '" maxlength="120" value="' + esc(p.dedos[i]) + '"></div>'; }).join('') + '</fieldset>' +
      MANOS.map(function (m, k) { return '<fieldset class="fld"><legend>Tallas · ' + m + '</legend><div class="nfing in">' + DEDOS.map(function (dd, i) { return '<div><input id="n-t' + k + i + '" maxlength="4" aria-label="Talla ' + dd + ' ' + m + '" value="' + esc((tl[m] || [])[i] || '') + '">' + dd + '</div>'; }).join('') + '</div></fieldset>'; }).join('') +
      '<p class="hint left">Las tallas se llenan solas al guardar la medición en el medidor; aquí puede corregirlas.</p>' +
      '<div class="fld"><label for="n-not">Notas</label><textarea id="n-not" rows="3" maxlength="2000" placeholder="Forma, largo, color exacto, fecha del evento…">' + esc(p.notas) + '</textarea></div>' +
      '<p class="err" role="alert" hidden></p><div class="row end"><button class="btn sm alt" value="no" formnovalidate>Cancelar</button><button class="btn sm" type="submit" value="si">Guardar</button></div></form>';
    var f = d.querySelector('form'), prev = d.querySelector('.nprev'), err = d.querySelector('.err'), $ = function (id) { return d.querySelector('#' + id); };
    if (p.ref_path) signed(p.ref_path).then(function (u) { if (u) { prev.src = u; prev.hidden = false; } });
    FOTOS.forEach(function (x) { $('n-f' + x[0]).onchange = function () { var n = this.files.length; if (n) d.querySelector('[data-c="' + x[0] + '"]').textContent = '+ ' + n + ' nueva' + (n > 1 ? 's' : ''); }; });
    $('n-ref').onchange = function () {
      var file = this.files[0]; if (!file) return;
      Y.imaging.prepare(file).then(function (r) { refBlob = r.blob || r; prev.src = URL.createObjectURL(refBlob); prev.hidden = false; }, function (e) { err.textContent = e.message; err.hidden = false; });
    };
    f.addEventListener('submit', function (ev) {
      if (ev.submitter && ev.submitter.value !== 'si') return;
      ev.preventDefault(); err.hidden = true;
      var nom = $('n-nom').value.trim(); if (!nom) { err.textContent = 'Escriba el nombre de la clienta.'; err.hidden = false; $('n-nom').focus(); return; }
      var btn = ev.submitter; U.busy(btn, true, 'Guardando…');
      var tallas = {}; MANOS.forEach(function (m, k) { var a = DEDOS.map(function (x, i) { return $('n-t' + k + i).value.trim(); }); if (a.some(Boolean)) tallas[m] = a; });
      var body = { id: p.id, nombre: nom, telefono: $('n-tel').value.trim(), entrega: $('n-ent').value, estado: $('n-est').value, notas: $('n-not').value.trim(), tallas: tallas, dedos: DEDOS.map(function (x, i) { return $('n-d' + i).value.trim(); }) };
      api.savePedido(body).then(function (row) {
        if (!refBlob) return row;
        var path = 'pedidos/' + row.id + '/referencia-' + Date.now() + '.' + (refBlob.type === 'image/png' ? 'png' : refBlob.type === 'image/webp' ? 'webp' : 'jpg');
        return api.upload(path, refBlob).then(function () { var old = p.ref_path; return api.patchPedido(row.id, { ref_path: path }).then(function (r2) { if (old) api.remove(old); return r2; }); });
      }).then(function (row) {
        var list = []; FOTOS.forEach(function (x) { [].forEach.call($('n-f' + x[0]).files, function (f) { list.push({ tipo: x[0], file: f }); }); });
        if (!list.length) return row; U.busy(btn, true, 'Subiendo fotos…'); return api.addFotos(row.id, list);
      }).then(function () { d.close(); U.toast('Clienta guardada.'); done(); }, function (e) { U.busy(btn, false); err.textContent = missing(e) ? 'Falta activar la base de datos de Yüito Nails (archivo 004_nails.sql).' : e.message; err.hidden = false; });
    });
    d.showModal(); setTimeout(function () { $('n-nom').focus(); }, 30);
  }

  /* ---------- Insumos ---------- */
  function mountInsumos(host) {
    host.innerHTML = '<div class="toolbar"><h2>Insumos</h2><button class="btn sm" type="button" data-act="add">+ Agregar insumo</button></div>' +
      '<p class="sub">Escriba lo que pagó y para cuántos sets le alcanza. Con eso el cotizador calcula el costo de cada set. Los cambios se guardan solos.</p>' +
      '<p class="state" role="status">Cargando…</p><div class="ntable ins"><table><thead><tr><th>Insumo</th><th>Tipo</th><th class="nn">Precio</th><th class="nn">Rinde</th><th>Unidad</th><th class="nn">Costo por set</th><th><span class="sr">Borrar</span></th></tr></thead><tbody></tbody></table></div>' +
      '<p class="hint left">«Rinde» es para cuántos sets alcanza el envase. En tips, palitos, limas o bolsas ponga cuántas unidades trae el paquete y elija «unidades».</p>';
    var st = host.querySelector('.state'), tb = host.querySelector('tbody'), rows = [], timers = {};
    function draw() {
      if (!rows.length) {
        tb.innerHTML = '<tr><td colspan="7"><p class="state">Todavía no hay insumos.</p><button class="btn sm alt" type="button" data-act="seed">Cargar lista de ejemplo</button></td></tr>'; return;
      }
      tb.innerHTML = rows.map(function (i) {
        return '<tr data-id="' + i.id + '"><td><input data-k="nombre" maxlength="120" value="' + esc(i.nombre) + '" aria-label="Nombre">' + (i.nota ? '<div class="nnote">' + esc(i.nota) + '</div>' : '') + '</td>' +
          '<td data-l="Tipo"><select data-k="tipo" aria-label="Tipo">' + TIPOS.map(function (t) { return '<option' + (t === i.tipo ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></td>' +
          '<td class="nn" data-l="Precio"><input class="num" data-k="precio" type="number" min="0" step="500" inputmode="numeric" value="' + i.precio + '" aria-label="Precio"></td>' +
          '<td class="nn" data-l="Rinde"><input class="num sm" data-k="rinde" type="number" min="0.1" step="1" inputmode="decimal" value="' + i.rinde + '" aria-label="Rinde"></td>' +
          '<td data-l="Unidad"><select data-k="unidad" aria-label="Unidad"><option value="sets"' + (i.unidad === 'sets' ? ' selected' : '') + '>sets</option><option value="unidades"' + (i.unidad === 'unidades' ? ' selected' : '') + '>unidades</option></select></td>' +
          '<td class="nn" data-l="Costo por set" data-c>' + money(perSet(i)) + (i.unidad === 'unidades' ? ' c/u' : '') + '</td>' +
          '<td class="ndel"><button class="btn sm alt icon danger-o" type="button" data-act="del" aria-label="Borrar ' + esc(i.nombre) + '">×</button></td></tr>';
      }).join('');
    }
    function load() { return api.insumos().then(function (r) { rows = r; st.hidden = true; draw(); }, fail(host, st)); }
    tb.addEventListener('input', function (ev) {
      var tr = ev.target.closest('tr[data-id]'), k = ev.target.dataset.k; if (!tr || !k) return;
      var i = rows.filter(function (x) { return x.id === tr.dataset.id; })[0];
      i[k] = k === 'precio' || k === 'rinde' ? +ev.target.value : ev.target.value;
      if (k === 'precio' && i.nota) i.nota = '';
      tr.querySelector('[data-c]').textContent = money(perSet(i)) + (i.unidad === 'unidades' ? ' c/u' : '');
      clearTimeout(timers[i.id]); timers[i.id] = setTimeout(function () {
        if (!i.nombre.trim() || !(i.rinde > 0)) return;
        api.saveInsumo(i).then(function () { U.toast('Guardado.'); }, function (e) { U.toast(e.message, 'error'); });
      }, 700);
    });
    host.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'add') api.saveInsumo({ nombre: 'Nuevo insumo', tipo: 'Gel', precio: 0, rinde: 10, unidad: 'sets', sort_order: rows.length + 1 }).then(function (r) {
        rows.push(r); draw(); var inp = tb.querySelector('tr[data-id="' + r.id + '"] input'); if (inp) { inp.focus(); inp.select(); } }, function (e) { if (missing(e)) { st.hidden = true; setupBox(host); } else U.toast(e.message, 'error'); });
      if (b.dataset.act === 'seed') { U.busy(b, true, 'Cargando…'); Promise.all(SEED.map(function (s, k) { return api.saveInsumo({ nombre: s[0], tipo: s[1], precio: s[2], rinde: s[3], unidad: s[4], nota: s[5], sort_order: k + 1 }); })).then(load, function (e) { U.toast(e.message, 'error'); U.busy(b, false); }); }
      if (b.dataset.act === 'del') {
        var tr = b.closest('tr'), i = rows.filter(function (x) { return x.id === tr.dataset.id; })[0];
        U.confirm('Borrar «' + i.nombre + '»', 'Se quita de la lista de insumos.', 'Borrar').then(function (y) { if (y) api.deleteInsumo(i.id).then(function () { rows = rows.filter(function (x) { return x !== i; }); draw(); U.toast('Insumo borrado.'); }, function (e) { U.toast(e.message, 'error'); }); });
      }
    });
    return load();
  }

  /* ---------- Cotizador ---------- */
  function lsGet(k, d) { try { var v = localStorage.getItem('yn-' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem('yn-' + k, JSON.stringify(v)); } catch (e) { } }
  function mountCotizador(host) {
    host.innerHTML = '<div class="toolbar"><h2>Cotizador</h2></div><p class="sub">Marque lo que usa en el diseño y le sugiere un precio. Al final escriba cuánto cobró para ver cuánto le quedó.</p><p class="state" role="status">Cargando…</p><div class="ncot" hidden></div>';
    var st = host.querySelector('.state'), box = host.querySelector('.ncot'), INS = [], PED = [];
    var cfg = lsGet('cot', { tips: 12, horas: 2.5, hora: HORA_MIN, ind: 10, mar: 35, red: 5000, sel: {}, kit: {} });
    return Promise.all([api.insumos(), api.pedidos()]).then(function (r) {
      INS = r[0]; PED = r[1]; st.hidden = true; box.hidden = false;
      if (!Object.keys(cfg.sel).length) INS.forEach(function (i) { if (!isKit(i) && (i.tipo === 'Tips' || i.tipo === 'Gel')) cfg.sel[i.id] = 1; else if (isKit(i)) cfg.kit[i.id] = 1; });
      var want = ''; try { want = sessionStorage.getItem('yn-cot') || ''; sessionStorage.removeItem('yn-cot'); } catch (e) { }
      build(want);
    }, fail(host, st));

    function build(want) {
      var mat = INS.filter(function (i) { return !isKit(i); }), kit = INS.filter(isKit);
      box.innerHTML = '<div class="ncol">' +
        '<div class="box"><div class="n2"><div class="fld"><label for="c-cli">Clienta</label><select id="c-cli"><option value="">Sin clienta</option>' + PED.map(function (p) { return '<option value="' + p.id + '"' + (p.id === want ? ' selected' : '') + '>' + esc(p.nombre) + '</option>'; }).join('') + '</select></div>' +
        '<div class="fld"><label for="c-dis">Diseño</label><input id="c-dis" maxlength="200"></div></div>' +
        '<div class="n3"><div class="fld"><label for="c-tips">Tips</label><input id="c-tips" type="number" min="0" step="1" inputmode="numeric" value="' + cfg.tips + '"><p class="hint left">10 + repuestos</p></div>' +
        '<div class="fld"><label for="c-horas">Horas de trabajo</label><input id="c-horas" type="number" min="0" step="0.25" inputmode="decimal" value="' + cfg.horas + '"></div>' +
        '<div class="fld"><label for="c-hora">Valor de su hora</label><input id="c-hora" type="number" min="0" step="100" inputmode="numeric" value="' + cfg.hora + '"><p class="hint left">Mínimo legal desde jul-2026: ' + money(HORA_MIN) + '</p></div></div></div>' +
        '<div class="box"><h3>Materiales del diseño</h3>' + (mat.length ? '<div class="ntable"><table><thead><tr><th><span class="sr">Usar</span></th><th>Insumo</th><th class="nn">Usos</th><th class="nn">Costo</th></tr></thead><tbody>' + mat.map(function (i) {
          return '<tr><td><input type="checkbox" class="nck" data-s="' + i.id + '"' + (cfg.sel[i.id] ? ' checked' : '') + ' aria-label="Usar ' + esc(i.nombre) + '"></td><td>' + esc(i.nombre) + (i.tipo === 'Tips' ? ' <span class="nnote">(× tips)</span>' : '') + '</td><td class="nn">' + (i.tipo === 'Tips' ? '—' : '<input class="num sm" type="number" min="0.25" step="0.25" inputmode="decimal" data-q="' + i.id + '" value="' + (cfg.sel[i.id] || 1) + '" aria-label="Usos de ' + esc(i.nombre) + '">') + '</td><td class="nn" data-c="' + i.id + '"></td></tr>'; }).join('') + '</tbody></table></div><p class="hint left">«Usos» multiplica: ponga 2 si en este diseño gasta el doble de ese gel.</p>' : '<p class="state">Primero agregue sus insumos en la pestaña Insumos.</p>') + '</div>' +
        '<div class="box"><h3>Kit de aplicación</h3>' + (kit.length ? '<div class="ntable"><table><tbody>' + kit.map(function (i) { return '<tr><td><input type="checkbox" class="nck" data-k="' + i.id + '"' + (cfg.kit[i.id] ? ' checked' : '') + ' aria-label="Incluir ' + esc(i.nombre) + '"></td><td>' + esc(i.nombre) + '</td><td class="nn">' + money(perSet(i)) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="state">Sin insumos de tipo Kit o Empaque.</p>') + '</div>' +
        '<div class="box n3"><div class="fld"><label for="c-ind">Gastos indirectos %</label><input id="c-ind" type="number" min="0" step="1" inputmode="numeric" value="' + cfg.ind + '"><p class="hint left">Luz, lámpara, desgaste</p></div>' +
        '<div class="fld"><label for="c-mar">Ganancia %</label><input id="c-mar" type="number" min="0" step="5" inputmode="numeric" value="' + cfg.mar + '"></div>' +
        '<div class="fld"><label for="c-red">Redondear a</label><select id="c-red"><option value="1000"' + (cfg.red == 1000 ? ' selected' : '') + '>$1.000</option><option value="5000"' + (cfg.red == 5000 ? ' selected' : '') + '>$5.000</option></select></div></div></div>' +
        '<div class="box nres"><h3>Resultado</h3><div class="nsum" data-out="sum"></div>' +
        '<div class="fld"><label for="c-cob">Cuánto cobró finalmente</label><input id="c-cob" type="number" min="0" step="1000" inputmode="numeric" placeholder="Ej.: 45000"></div>' +
        '<div class="fld chk"><input id="c-kit" type="checkbox"><label for="c-kit">La vendió con kit</label></div>' +
        '<div class="nsum" data-out="real"></div><button class="btn sm" type="button" data-act="save">Guardar en la clienta</button></div>';
      var $ = function (id) { return box.querySelector('#' + id); };
      function pick() {
        var p = PED.filter(function (x) { return x.id === $('c-cli').value; })[0];
        $('c-dis').value = p ? (p.cotizacion && p.cotizacion.diseno) || (p.dedos || []).filter(Boolean).join(' / ') : '';
        $('c-cob').value = p && p.cotizacion && p.cotizacion.cobrado ? p.cotizacion.cobrado : ''; $('c-kit').checked = !!(p && p.cotizacion && p.cotizacion.conKit);
        calc();
      }
      $('c-cli').onchange = pick;
      box.addEventListener('input', function (ev) {
        var t = ev.target;
        if (t.dataset.s) cfg.sel[t.dataset.s] = t.checked ? (cfg.sel[t.dataset.s] || 1) : 0;
        if (t.dataset.q) cfg.sel[t.dataset.q] = +t.value || 0;
        if (t.dataset.k) cfg.kit[t.dataset.k] = t.checked ? 1 : 0;
        ['tips', 'horas', 'hora', 'ind', 'mar', 'red'].forEach(function (k) { var n = $('c-' + k); if (n) cfg[k] = +n.value || 0; });
        lsSet('cot', cfg); calc();
      });
      box.addEventListener('change', function (ev) { if (ev.target.id === 'c-red') { cfg.red = +ev.target.value; lsSet('cot', cfg); calc(); } });
      box.querySelector('[data-act=save]').onclick = function () {
        var p = PED.filter(function (x) { return x.id === $('c-cli').value; })[0];
        if (!p) { U.toast('Elija arriba la clienta para guardarle la cotización.', 'error'); $('c-cli').focus(); return; }
        var r = calc(), btn = this; U.busy(btn, true, 'Guardando…');
        var cot = { fecha: new Date().toISOString().slice(0, 10), diseno: $('c-dis').value.trim(), tips: cfg.tips, horas: cfg.horas, valorHora: cfg.hora, indirectos: cfg.ind, ganancia_pct: cfg.mar,
          materiales: Math.round(r.mat), kit: Math.round(r.kit), costo: Math.round(r.costo), sugerido: r.conKit ? r.sugK : r.sug, sugeridoSinKit: r.sug, sugeridoConKit: r.sugK, cobrado: r.cob || 0, conKit: r.conKit, ganancia: r.cob ? Math.round(r.gan) : 0 };
        api.patchPedido(p.id, { cotizacion: cot }).then(function (row) { p.cotizacion = row.cotizacion; U.busy(btn, false); U.toast('Cotización guardada en ' + p.nombre + '.'); }, function (e) { U.busy(btn, false); U.toast(e.message, 'error'); });
      };
      pick();
    }
    function calc() {
      var $ = function (id) { return box.querySelector('#' + id); };
      var mat = 0, tips = cfg.tips, h = cfg.horas, vh = cfg.hora, ind = cfg.ind / 100, mar = cfg.mar / 100, red = cfg.red || 1000;
      INS.filter(function (i) { return !isKit(i); }).forEach(function (i) {
        var on = !!cfg.sel[i.id], c = on ? (i.tipo === 'Tips' ? perSet(i) * tips : perSet(i) * (cfg.sel[i.id] || 1)) : 0; mat += c;
        var cell = box.querySelector('[data-c="' + i.id + '"]'); if (cell) cell.textContent = on ? money(c) : '—';
      });
      var kit = INS.filter(function (i) { return isKit(i) && cfg.kit[i.id]; }).reduce(function (a, i) { return a + perSet(i); }, 0);
      var mo = h * vh, indir = (mat + mo) * ind, costo = mat + mo + indir;
      function up(v) { return Math.ceil(v / red) * red; }
      var sug = up(costo * (1 + mar)), sugK = up(costo * (1 + mar) + kit * 1.15);
      box.querySelector('[data-out=sum]').innerHTML = '<div><span>Materiales del set</span><b>' + money(mat) + '</b></div><div><span>Su trabajo (' + String(h).replace('.', ',') + ' h × ' + money(vh) + ')</span><b>' + money(mo) + '</b></div>' +
        '<div><span>Indirectos</span><b>' + money(indir) + '</b></div><div><span>Costo total del set</span><b>' + money(costo) + '</b></div><div><span>Costo del kit</span><b>' + money(kit) + '</b></div>' +
        '<div class="big"><span>Sugerido sin kit</span><span>' + money(sug) + '</span></div><div class="big"><span>Sugerido con kit</span><span>' + money(sugK) + '</span></div>' +
        '<p class="hint left">Por debajo de ' + money(costo) + ' sin kit (o ' + money(costo + kit) + ' con kit) no se paga su hora.</p>';
      var cob = +$('c-cob').value || 0, conKit = $('c-kit').checked, gan = cob - (mat + indir + (conKit ? kit : 0)), ref = conKit ? sugK : sug;
      box.querySelector('[data-out=real]').innerHTML = cob ? '<div><span>Le queda después de materiales</span><b class="' + (gan >= 0 ? 'good' : 'bad') + '">' + money(gan) + '</b></div>' +
        '<div><span>Se pagó por hora</span><b class="' + (h && gan / h >= vh ? 'good' : 'bad') + '">' + (h ? money(gan / h) : '—') + '</b></div>' +
        '<div><span>Frente al sugerido</span><b>' + (cob >= ref ? 'igual o por encima' : money(ref - cob) + ' por debajo') + '</b></div>' : '';
      return { mat: mat, kit: kit, costo: costo, sug: sug, sugK: sugK, cob: cob, conKit: conKit, gan: gan };
    }
  }

  Y.viewNailsPedidos = { mount: function (h) { return mountPedidos(h) || Promise.resolve(); } };
  Y.viewInsumos = { mount: function (h) { return mountInsumos(h) || Promise.resolve(); } };
  Y.viewCotizador = { mount: function (h) { return mountCotizador(h) || Promise.resolve(); } };
})(window.Yuito);
