/* Prueba de Yüito Nails en el panel con Supabase SIMULADO: pedidos, insumos,
   cotizador, y el medidor guardando y retomando una medición y la cajita.
   Ejecutar: node tests/nails.e2e.js   (requiere playwright y un servidor en :8765)
   FX_HAND: foto de una mano con moneda · FX_TIPS: foto de tips con moneda */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), assert = require('assert');
const BASE = 'http://127.0.0.1:8765', SHOTS = process.env.SHOTS || '/tmp/claude-0/shots/nails';
const HAND = process.env.FX_HAND, TIPS = process.env.FX_TIPS;
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0; const errors = [];
async function t(name, fn) { try { await fn(); pass++; console.log('  ok  ', name); } catch (e) { fail++; console.log('  FALLA', name, '\n        ', e.message.split('\n')[0]); } }
const mock = fs.readFileSync(path.join(__dirname, 'mock-supabase.js'), 'utf8');
async function newPage(ctx, init) {
  const page = await ctx.newPage();
  await page.addInitScript('window.__MOCK__ = ' + JSON.stringify(init));
  await page.route('**/vendor/supabase-js-*.js', r => r.fulfill({ contentType: 'text/javascript', body: mock }));
  await page.route('**/js/config.js', async r => { const res = await r.fetch(); let b = await res.text(); b = b.replace(/url: '[^']*'/, "url: 'https://mock.supabase.co'").replace(/publishableKey: '[^']*'/, "publishableKey: 'sb_publishable_test'"); r.fulfill({ response: res, body: b }); });
  await page.route('**/fonts.g*', r => r.abort());
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|ERR_TUNNEL|net::|Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', d => d.accept());
  return page;
}
const S = p => p.evaluate(() => JSON.parse(JSON.stringify({ ped: window.__mockState.nails_pedidos, ins: window.__mockState.nails_insumos.length, tips: window.__mockState.nails_tips.length, files: Object.keys(window.__mockState.files) })));
async function grab(p) { return p.evaluate(() => { const st = window.__mockState, files = {}; return Promise.all(Object.entries(st.files).map(([k, b]) => b.arrayBuffer().then(a => { files[k] = [b.type, Array.from(new Uint8Array(a))]; }))).then(() => JSON.stringify({ nails_pedidos: st.nails_pedidos, nails_insumos: st.nails_insumos, nails_tips: st.nails_tips, files })); }); }
const restore = j => `(function(){var d=${j};window.__MOCK__=window.__MOCK__||{};var f={};Object.keys(d.files).forEach(function(k){f[k]=new Blob([new Uint8Array(d.files[k][1])],{type:d.files[k][0]})});window.__MOCK__.state={nails_pedidos:d.nails_pedidos,nails_insumos:d.nails_insumos,nails_tips:d.nails_tips,files:f};})();`;

(async () => {
  const browser = await chromium.launch();
  for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    console.log('Pantalla ' + vp.width + 'px');
    const ctx = await browser.newContext({ viewport: vp, isMobile: vp.width < 500, hasTouch: vp.width < 500 });
    const p = await newPage(ctx, { users: [{ email: 'duena@yuito.test', password: 'secreta123', admin: true }] });
    await p.goto(BASE + '/admin/index.html');
    await p.fill('#l-email', 'duena@yuito.test'); await p.fill('#l-pass', 'secreta123'); await p.click('button[type=submit]'); await p.waitForSelector('#shell:not([hidden])');

    await t('pestañas nuevas visibles', async () => { for (const n of ['Pedidos uñas', 'Insumos', 'Cotizador']) assert(await p.locator('.tab', { hasText: n }).count()); });
    await p.click('.tab:has-text("Pedidos uñas")');
    await t('sin clientas muestra ayuda', async () => { await p.waitForSelector('text=Todavía no hay clientas'); });
    await t('crear clienta con foto de referencia, diseño y fecha', async () => {
      await p.click('[data-act=new]'); await p.fill('#n-nom', 'Clienta boda'); await p.fill('#n-ent', '2026-12-24'); await p.fill('#n-d2', 'Flor en relieve'); await p.fill('#n-d3', 'Escarchado');
      if (HAND) await p.setInputFiles('#n-ref', HAND), await p.waitForSelector('.nprev:not([hidden])');
      await p.click('.nform button[value=si]'); await p.waitForSelector('.ncard h3:has-text("Clienta boda")');
      const s = await S(p); assert.equal(s.ped.length, 1); assert.equal(s.ped[0].dedos[2], 'Flor en relieve'); if (HAND) assert(s.ped[0].ref_path && s.files.includes(s.ped[0].ref_path));
      if (HAND) await p.waitForSelector('.nthumb img:not([hidden])');
    });
    await t('validación: nombre obligatorio', async () => { await p.click('[data-act=new]'); await p.click('.nform button[value=si]'); await p.waitForSelector('.nform .err:not([hidden])'); await p.click('.nform button[value=no]'); });
    await p.screenshot({ path: SHOTS + '/pedidos-' + vp.width + '.png', fullPage: true });

    await p.click('.tab:has-text("Insumos")');
    await t('cargar lista de ejemplo', async () => { await p.click('[data-act=seed]'); await p.waitForFunction(() => document.querySelectorAll('.ntable tbody tr[data-id]').length === 12); assert.equal((await S(p)).ins, 12); });
    await t('editar precio se guarda solo y recalcula', async () => {
      const row = p.locator('tbody tr[data-id]').first(); await row.locator('[data-k=precio]').fill('30000');
      await p.waitForTimeout(900); const pr = await p.evaluate(() => window.__mockState.nails_insumos[0].precio); assert.equal(pr, 30000);
      assert.match(await row.locator('[data-c]').textContent(), /\$250/);
    });
    await p.screenshot({ path: SHOTS + '/insumos-' + vp.width + '.png', fullPage: true });

    await p.click('.tab:has-text("Pedidos uñas")'); await p.waitForSelector('.ncard'); await p.click('[data-act=cot]');
    await t('Cotizar abre el cotizador con la clienta elegida', async () => { await p.waitForSelector('#c-cli'); assert.notEqual(await p.inputValue('#c-cli'), ''); assert.match(await p.inputValue('#c-dis'), /Flor/); });
    await t('calcula sugerido y guarda lo cobrado en la clienta', async () => {
      assert.match(await p.textContent('[data-out=sum]'), /Sugerido sin kit\$[\d.]+/);
      await p.fill('#c-cob', '45000'); await p.click('[data-act=save]'); await p.waitForFunction(() => window.__mockState.nails_pedidos[0].cotizacion && window.__mockState.nails_pedidos[0].cotizacion.cobrado === 45000);
    });
    await p.screenshot({ path: SHOTS + '/cotizador-' + vp.width + '.png', fullPage: true });
    if (vp.width < 500) { await ctx.close(); continue; }

    // ---- medidor con la misma "nube" ----
    const id = (await S(p)).ped[0].id, saved = await grab(p);
    const m = await newPage(ctx, { users: [], autoLogin: true }); await m.addInitScript(restore(saved));
    await m.goto(BASE + '/admin/medidor/?pedido=' + id);
    await t('el medidor reconoce a la clienta del enlace', async () => { await m.waitForFunction(() => document.getElementById('ynCli') && document.getElementById('ynCli').value !== ''); assert.match(await m.textContent('#ynMsg'), /Suba la foto/); });
    if (HAND) {
      const box = async () => { const b = await m.locator('#c2').boundingBox(); const W = b.width, H = b.height, iw = 899, ih = 1599, sc = Math.min(W / iw, H / ih), tx = (W - iw * sc) / 2, ty = (H - ih * sc) / 2; return (x, y) => [b.x + tx + x * sc, b.y + ty + y * sc]; };
      await m.setInputFiles('#f2', HAND); await m.waitForTimeout(500); let P = await box();
      await m.mouse.click(...P(760, 865)); await m.click('#fit2'); await m.waitForTimeout(1200);
      await m.click('#dirs button[data-d="-90"]'); await m.click('#m2draw'); await m.locator('#c2').scrollIntoViewIfNeeded(); P = await box();
      for (let i = 0; i < 12; i++) { const a = 2 * Math.PI * i / 12; await m.mouse.click(...P(528 + 38 * Math.cos(a), 742 + 50 * Math.sin(a))); }
      await m.click("#nDone"); await m.click("#nails .chips button[data-n=\"Medio\"]");
      await t('guardar medición sube la foto y el estado', async () => {
        await m.click('#ynSave'); await m.waitForFunction(() => /Guardado en/.test(document.getElementById('ynMsg').textContent));
        const s = await S(m), med = s.ped[0].medicion; assert(med.derecha && med.derecha.foto && s.files.includes(med.derecha.foto)); assert.equal(med.derecha.state.nails.length, 1); assert.equal(med._ultima, 'derecha');
      });
      const saved2 = await grab(m);
      const m2 = await newPage(ctx, { users: [], autoLogin: true }); await m2.addInitScript(restore(saved2));
      await m2.goto(BASE + '/admin/medidor/?pedido=' + id);
      await t('al volver se abre la medición tal como quedó', async () => {
        await m2.waitForFunction(() => /abierta tal como la dejó/.test(document.getElementById('ynMsg').textContent), null, { timeout: 10000 });
        assert.match(await m2.textContent('#nails'), /Medio · \d+,\d mm/); assert.equal(await m2.locator('#e2').isHidden(), true);
      });
      await m2.screenshot({ path: SHOTS + '/medidor-retomado.png' });
    }
    if (TIPS) {
      await t('la cajita guarda un tip recortado en la nube', async () => {
        await m.click('#tab1'); await m.setInputFiles('#f1', TIPS); await m.waitForTimeout(500);
        const bx = async () => { await m.locator('#c1').scrollIntoViewIfNeeded(); const b = await m.locator('#c1').boundingBox(), iw = 1659, ih = 2212, sc = Math.min(b.width / iw, b.height / ih), tx = (b.width - iw * sc) / 2, ty = (b.height - ih * sc) / 2; return (x, y) => [b.x + tx + x * sc, b.y + ty + y * sc]; };
        let P = await bx(); await m.mouse.click(...P(838, 739)); await m.click('#fit1'); await m.waitForTimeout(1200); await m.click('#m1cut'); P = await bx();
        for (let i = 0; i < 12; i++) { const a = 2 * Math.PI * i / 12; await m.mouse.click(...P(1213 + 66 * Math.cos(a), 1600 + 150 * Math.sin(a))); }
        await m.click('#sizes button[data-s="8"]'); await m.click('#save1'); await m.waitForFunction(() => window.__mockState.nails_tips.length === 1);
        const s = await S(m); assert(s.files.includes('tips/talla-8.png'));
      });
    }
    if (HAND && TIPS && vp.width > 500) {
      await p.bringToFront(); await p.click('.tab:has-text("Pedidos uñas")'); await p.waitForSelector('.ncard');
      await t('subir fotos de manos y tips en la clienta', async () => {
        await p.locator('.ncard').first().locator('[data-act=edit]').click();
        await p.setInputFiles('#n-fizquierda', HAND); await p.setInputFiles('#n-ftips', TIPS);
        await p.click('#dlg-edit button[value=si]'); await p.waitForFunction(() => { const m = window.__mockState.nails_pedidos[0].medicion; return m && m.fotos && m.fotos.length === 2; });
        const s = await S(p), f = s.ped[0].medicion.fotos; assert.deepEqual(f.map(x => x.tipo).sort(), ['izquierda', 'tips']); f.forEach(x => assert(s.files.includes(x.path)));
      });
      const saved3 = await grab(p), id3 = (await S(p)).ped[0].id;
      const m3 = await newPage(ctx, { users: [], autoLogin: true }); await m3.addInitScript(restore(saved3));
      await m3.goto(BASE + '/admin/medidor/?pedido=' + id3); await m3.waitForSelector('#ynStrip button.ph');
      await t('en el medidor la foto de la mano se carga con un toque', async () => {
        await m3.locator('#ynStrip figure', { hasText: 'Mano izq.' }).locator('button.ph').click();
        await m3.waitForFunction(() => /cargada/.test(document.getElementById('ynMsg').textContent));
        assert.equal(await m3.inputValue('#ynMano'), 'Mano izquierda'); await m3.waitForFunction(() => window.YN.hasHand(), null, { timeout: 8000 });
      });
      await t('la foto de tips se carga en la pestaña 1', async () => {
        await m3.locator('#ynStrip figure', { hasText: 'Tips' }).locator('button.ph').click();
        await m3.waitForFunction(() => /tips cargada/.test(document.getElementById('ynMsg').textContent));
        assert(await m3.locator('#tab1.on').count());
      });
      await t('subir otra foto desde el medidor y borrarla', async () => {
        await m3.selectOption('#ynTipo', 'derecha'); await m3.setInputFiles('#ynUp', HAND);
        await m3.waitForFunction(() => window.__mockState.nails_pedidos[0].medicion.fotos.length === 3);
        const fig = m3.locator('#ynStrip figure', { hasText: 'Mano der.' }); await fig.locator('button.del').click(); await fig.locator('button.del').click();
        await m3.waitForFunction(() => window.__mockState.nails_pedidos[0].medicion.fotos.length === 2);
      });
      await m3.screenshot({ path: SHOTS + '/medidor-fotos.png' });
    }
    await ctx.close();
  }
  await browser.close();
  console.log('\n' + pass + ' bien, ' + fail + ' fallas'); if (errors.length) console.log('Errores de página:\n  ' + errors.join('\n  '));
  process.exit(fail || errors.length ? 1 : 0);
})();
