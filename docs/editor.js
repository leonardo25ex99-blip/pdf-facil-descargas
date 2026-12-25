'use strict';
/* Editar PDF en iPhone: toca un texto para cambiarlo o borrarlo, agrega texto y borra zonas.
   Los cambios se guardan en una lista y se aplican siempre sobre el PDF original, así «Deshacer» es exacto. */

async function hEditar() {
  pedirPdf('Editar PDF', 'Toca un texto para cambiarlo o borrarlo. También puedes agregar texto y tapar zonas.', async f => {
    await abrirPdfLib(f); // avisa si tiene contraseña
    await editorPdf(f);
  });
}

async function editorPdf(f) {
  const original = await f.arrayBuffer(), pj = await libVer(), { PDFDocument, StandardFonts, rgb, degrees } = await libPdf();
  const cambios = []; let pagina = 1, modo = 'texto', zoom = 1, pdf = null, vp = null, textos = [], ocupado = false;
  const medidor = document.createElement('canvas').getContext('2d');

  // tipo de letra más parecido
  const letra = (fam, n, i) => StandardFonts[{ s: ['Helvetica', 'HelveticaBold', 'HelveticaOblique', 'HelveticaBoldOblique'], t: ['TimesRoman', 'TimesRomanBold', 'TimesRomanItalic', 'TimesRomanBoldItalic'], c: ['Courier', 'CourierBold', 'CourierOblique', 'CourierBoldOblique'] }[fam][(n ? 1 : 0) + (i ? 2 : 0)]];
  async function armar() {
    const d = await PDFDocument.load(original.slice(0)), fuentes = {}, pags = d.getPages();
    for (const c of cambios) {
      const p = pags[c.pag - 1], g = degrees(c.ang * 180 / Math.PI), cs = Math.cos(c.ang), sn = Math.sin(c.ang);
      if (c.tapar) { const t = c.tapar; p.drawRectangle({ x: t.x, y: t.y, width: t.w, height: t.h, rotate: g, color: rgb(...c.fondo) }); }
      if (c.texto) {
        const k = letra(c.fam, c.negrita, c.cursiva), fu = fuentes[k] || (fuentes[k] = await d.embedFont(k)), sabe = new Set(fu.getCharacterSet());
        c.texto.split('\n').forEach((l, i) => { const s = [...l].map(x => sabe.has(x.codePointAt(0)) ? x : '?').join(''); if (s) p.drawText(s, { x: c.x + sn * i * c.tam * 1.2, y: c.y - cs * i * c.tam * 1.2, size: c.tam, font: fu, color: rgb(...c.color), rotate: g }); });
      }
    }
    return d.save();
  }

  // Color de fondo (el que más se repite) y color de la letra (el más distinto al fondo)
  function colores(x0, y0, x1, y1) {
    const c = $('#hoja canvas'), a = Math.max(0, Math.floor(x0)), b = Math.max(0, Math.floor(y0)), w = Math.min(c.width - a, Math.ceil(x1 - x0)), h = Math.min(c.height - b, Math.ceil(y1 - y0)); if (w < 1 || h < 1) return { fondo: [1, 1, 1], tinta: [0, 0, 0] };
    const p = c.getContext('2d').getImageData(a, b, w, h).data, m = new Map(); let mejor = 0, f = [255, 255, 255];
    for (let i = 0; i < p.length; i += 4) { const k = (p[i] >> 3) << 10 | (p[i + 1] >> 3) << 5 | p[i + 2] >> 3, n = (m.get(k) || 0) + 1; m.set(k, n); if (n > mejor) { mejor = n; f = [p[i], p[i + 1], p[i + 2]]; } }
    let dm = -1, t = [0, 0, 0]; for (let i = 0; i < p.length; i += 4) { const d = Math.abs(p[i] - f[0]) + Math.abs(p[i + 1] - f[1]) + Math.abs(p[i + 2] - f[2]); if (d > dm) { dm = d; t = [p[i], p[i + 1], p[i + 2]]; } }
    return { fondo: f.map(v => v / 255), tinta: dm < 40 ? [0, 0, 0] : t.map(v => v / 255) };
  }
  const medir = (it, s) => { medidor.font = `100px "${it.cargada}", sans-serif`; const t = medidor.measureText(it.todo).width; return t ? medidor.measureText(s).width / t * it.wTodo : 0; };

  async function leerTextos(pg) {
    const tc = await pg.getTextContent(), sal = [];
    tc.items.forEach((t, idx) => {
      if (!t.str || !t.str.trim()) return; const [a, b, c, d, x, y] = t.transform, tam = Math.hypot(c, d) || Math.hypot(a, b), ang = Math.atan2(b, a); if (!tam) return;
      let info = {}; try { info = pg.commonObjs.get(t.fontName) || {}; } catch { } const nom = (info.name || '') + ' ' + (tc.styles[t.fontName]?.fontFamily || '');
      const it = { idx, todo: t.str, wTodo: t.width, str: t.str, w: t.width, x, y, tam, ang, cargada: info.loadedName || t.fontName, negrita: !!info.bold || /bold|black|heavy|semibold/i.test(nom), cursiva: !!info.italic || /italic|oblique/i.test(nom), fam: /courier|mono|consol/i.test(nom) ? 'c' : /times|georgia|garamond|cambria|roman|minion|(^|\s)serif/i.test(nom) && !/sans/i.test(info.name || '') ? 't' : 's' };
      // Lo que ya se cambió: solo queda el principio que no se tocó
      for (const k of cambios) if (k.pag === pagina && k.idx === idx) { it.str = it.todo.slice(0, k.queda); it.w = medir(it, it.str); }
      for (const k of cambios) if (k.pag === pagina && k.zona && k.antes > idx) { const mx = x + Math.cos(ang) * it.w / 2 - Math.sin(ang) * tam * 0.3, my = y + Math.sin(ang) * it.w / 2 + Math.cos(ang) * tam * 0.3, z = k.zona; if (mx > z[0] && mx < z[2] && my > z[1] && my < z[3]) it.str = ''; }
      if (it.str.trim()) sal.push(it);
    });
    leerTextos.total = tc.items.length; return sal;
  }
  const esquinas = it => { const cs = Math.cos(it.ang), sn = Math.sin(it.ang), P = (u, v) => vp.convertToViewportPoint(it.x + cs * u - sn * v, it.y + sn * u + cs * v), q = [P(0, -it.tam * 0.25), P(it.w, -it.tam * 0.25), P(it.w, it.tam * 0.95), P(0, it.tam * 0.95)], xs = q.map(p => p[0]), ys = q.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };

  async function pintar(recargar = true) {
    if (recargar) { pdf?.destroy(); pdf = await pj.getDocument({ data: await armar() }).promise; }
    pantalla('Editar PDF', `<div class="ed-barra"><div class="fila">${[['texto', 'Cambiar'], ['nuevo', '+ Texto'], ['borrar', 'Tapar']].map(([k, t]) => `<button class="chip ${modo === k ? 'activo' : ''}" data-m="${k}">${t}</button>`).join('')}<button class="chip" id="des" ${cambios.length ? '' : 'disabled'}>↶ Deshacer</button></div>
      <p class="gris" style="margin:4px 0 0">${{ texto: 'Toca un texto para cambiarlo o borrarlo.', nuevo: 'Toca el lugar donde va el texto nuevo.', borrar: 'Arrastra el dedo sobre lo que quieres tapar.' }[modo]}</p>
      <div class="ed-pag"><button class="chip" id="pa" ${pagina > 1 ? '' : 'disabled'} aria-label="Página anterior">◀</button><span>Página ${pagina} de ${pdf.numPages}</span><button class="chip" id="ps" ${pagina < pdf.numPages ? '' : 'disabled'} aria-label="Página siguiente">▶</button><button class="chip" id="zo">🔍 ${zoom}×</button></div></div>
      <div class="ed-caja"><div id="hoja"><canvas></canvas></div></div>`, { atras: () => { if (!cambios.length || confirm('¿Salir sin guardar los cambios?')) { pdf.destroy(); inicio(); } }, derecha: `<button class="txt" id="guardar" ${cambios.length ? '' : 'disabled'}>Guardar</button>` });
    const pg = await pdf.getPage(pagina), v1 = pg.getViewport({ scale: 1 }), ancho = $('.ed-caja').clientWidth * zoom, dpr = Math.min(3, Math.max(2, devicePixelRatio || 1), Math.sqrt(12e6 / (ancho * ancho * v1.height / v1.width)));
    vp = pg.getViewport({ scale: ancho / v1.width }); const hoja = $('#hoja'), c = $('canvas', hoja), vr = pg.getViewport({ scale: ancho / v1.width * dpr }); c.width = vr.width; c.height = vr.height; c.style.width = hoja.style.width = ancho + 'px'; c.style.height = hoja.style.height = vp.height + 'px';
    await pg.render({ canvasContext: c.getContext('2d'), viewport: vr }).promise; if (!document.contains(hoja)) return; textos = await leerTextos(pg); if (!document.contains(hoja)) return;
    const color = (x0, y0, x1, y1) => colores(x0 * dpr, y0 * dpr, x1 * dpr, y1 * dpr);
    if (modo === 'texto') {
      if (!textos.length) aviso('Esta página no tiene texto que se pueda cambiar (parece escaneada). Usa «Tapar» y «+ Texto».', 6000);
      textos.forEach(it => { const [x0, y0, x1, y1] = esquinas(it), e = document.createElement('button'); e.className = 'ed-t'; e.setAttribute('aria-label', it.str); e.style.cssText = `left:${x0 - 2}px;top:${y0 - 2}px;width:${x1 - x0 + 4}px;height:${y1 - y0 + 4}px`; e.onclick = () => cambiar(it, color(x0, y0, x1, y1)); hoja.appendChild(e); });
    } else if (modo === 'nuevo') hoja.onclick = e => { const r = hoja.getBoundingClientRect(); agregar(e.clientX - r.left, e.clientY - r.top); };
    else {
      hoja.style.touchAction = 'none'; let ini = null, m = null; const pos = e => { const r = hoja.getBoundingClientRect(); return [Math.max(0, Math.min(r.width, e.clientX - r.left)), Math.max(0, Math.min(r.height, e.clientY - r.top))]; };
      hoja.onpointerdown = e => { ini = pos(e); hoja.setPointerCapture(e.pointerId); m = document.createElement('div'); m.className = 'ed-m'; hoja.appendChild(m); };
      hoja.onpointermove = e => { if (!ini) return; const p = pos(e); m.style.cssText = `left:${Math.min(ini[0], p[0])}px;top:${Math.min(ini[1], p[1])}px;width:${Math.abs(p[0] - ini[0])}px;height:${Math.abs(p[1] - ini[1])}px`; };
      hoja.onpointercancel = () => { m?.remove(); ini = null; };
      hoja.onpointerup = e => {
        if (!ini) return; const p = pos(e), x0 = Math.min(ini[0], p[0]), x1 = Math.max(ini[0], p[0]), y0 = Math.min(ini[1], p[1]), y1 = Math.max(ini[1], p[1]); ini = null; if (x1 - x0 < 4 || y1 - y0 < 4) return m.remove();
        const a = vp.convertToPdfPoint(x0, y0), b = vp.convertToPdfPoint(x1, y1), z = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
        poner({ ang: 0, tapar: { x: z[0], y: z[1], w: z[2] - z[0], h: z[3] - z[1] }, fondo: color(x0, y0, x1, y1).fondo, zona: z, antes: leerTextos.total });
      };
    }
    app.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { modo = b.dataset.m; ver(false); });
    $('#des').onclick = () => { const c = cambios.pop(); if (c) pagina = c.pag; ver(); };
    $('#pa').onclick = () => { pagina--; ver(false); }; $('#ps').onclick = () => { pagina++; ver(false); }; $('#zo').onclick = () => { zoom = zoom === 1 ? 2 : zoom === 2 ? 3 : 1; ver(false); }; $('#guardar').onclick = guardar;
  }
  // Vuelve a dibujar sin perder el lugar donde ibas
  async function ver(recargar = true) {
    if (ocupado) return; ocupado = true; const caja = $('.ed-caja'), y = window.scrollY, x = caja?.scrollLeft || 0, pag = ver.pag, zo = ver.zo;
    try { await pintar(recargar); if (pag === pagina && zo === zoom) { window.scrollTo(0, y); $('.ed-caja').scrollLeft = x; } ver.pag = pagina; ver.zo = zoom; } catch (e) { aviso('No se pudo mostrar la página: ' + e.message, 5000); }
    ocupado = false;
  }
  function poner(c) { cambios.push({ pag: pagina, ...c }); ver(); }

  function cambiar(it, col) {
    const m = modal(`<h2>Cambiar texto</h2><textarea id="nt" rows="3" class="ed-area">${esc(it.str)}</textarea><div class="fila" style="margin-top:12px"><button class="btn rojo" id="bo">Borrar</button><button class="btn" id="ok">Cambiar</button></div><button class="btn borde ancho" id="no" style="margin-top:8px">Cancelar</button>`);
    const hacer = nuevo => {
      nuevo = nuevo.replace(/\s*\n\s*/g, ' '); m.remove(); if (nuevo === it.str) return;
      // Lo que está igual al principio se queda con su letra original; solo se cambia desde la primera palabra distinta
      let i = 0; while (i < it.str.length && i < nuevo.length && it.str[i] === nuevo[i]) i++;
      if (i < it.str.length || (i < nuevo.length && !/\s/.test(nuevo[i]))) while (i > 0 && !/\s/.test(it.str[i - 1])) i--;
      const dx = medir(it, it.str.slice(0, i)), cs = Math.cos(it.ang), sn = Math.sin(it.ang), x = it.x + cs * dx, y = it.y + sn * dx, baja = it.tam * 0.24;
      poner({ idx: it.idx, queda: i, ang: it.ang, tapar: { x: x + sn * baja - cs * 0.3, y: y - cs * baja - sn * 0.3, w: Math.max(0.1, it.w - dx) + 1, h: it.tam * 1.25 }, fondo: col.fondo, texto: nuevo.slice(i).trimEnd(), x, y, tam: it.tam, color: col.tinta, fam: it.fam, negrita: it.negrita, cursiva: it.cursiva });
    };
    $('#ok', m).onclick = () => hacer($('#nt', m).value); $('#bo', m).onclick = () => hacer(''); $('#no', m).onclick = () => m.remove();
  }
  function agregar(px, py) {
    const cerca = textos.map(t => { const [x0, y0, x1, y1] = esquinas(t); return [Math.hypot((x0 + x1) / 2 - px, (y0 + y1) / 2 - py), t]; }).sort((a, b) => a[0] - b[0])[0]?.[1], tam0 = Math.max(6, Math.min(72, Math.round(cerca?.tam || 12)));
    const m = modal(`<h2>Agregar texto</h2><textarea id="nt" rows="3" class="ed-area" placeholder="Escribe aquí"></textarea><div class="fila" style="margin:10px 0"><label class="campo" style="flex:1;margin:0"><span>Tamaño</span><select id="ta">${[...new Set([8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72, tam0])].sort((a, b) => a - b).map(t => `<option ${t === tam0 ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="campo" style="flex:1;margin:0"><span>Letra</span><select id="fa"><option value="s">Normal</option><option value="t" ${cerca?.fam === 't' ? 'selected' : ''}>Times</option><option value="c" ${cerca?.fam === 'c' ? 'selected' : ''}>Máquina</option></select></label>
      <label class="campo" style="flex:1;margin:0"><span>Color</span><select id="co"><option value="0,0,0">Negro</option><option value="0.05,0.2,0.6">Azul</option><option value="0.78,0.1,0.1">Rojo</option></select></label></div><label class="gris"><input type="checkbox" id="ne"> Negrita</label><div class="fila" style="margin-top:12px"><button class="btn borde" id="no">Cancelar</button><button class="btn" id="ok">Agregar</button></div>`);
    $('#nt', m).focus(); $('#no', m).onclick = () => m.remove();
    $('#ok', m).onclick = () => {
      const t = $('#nt', m).value.replace(/\s+$/, ''); if (!t) return aviso('Escribe el texto'); const tam = +$('#ta', m).value, [x, y] = vp.convertToPdfPoint(px, py), a = vp.convertToPdfPoint(px + 10, py), ang = Math.atan2(a[1] - y, a[0] - x); m.remove();
      poner({ ang, texto: t, x: x + Math.sin(ang) * tam * 0.35, y: y - Math.cos(ang) * tam * 0.35, tam, fam: $('#fa', m).value, negrita: $('#ne', m).checked, cursiva: false, color: $('#co', m).value.split(',').map(Number) });
    };
  }
  function guardar() {
    const tapadas = [...new Set(cambios.filter(c => c.tapar).map(c => c.pag))];
    const listo = async (boton, seguro) => trabajando(boton, 'Guardando…', async () => {
      let bytes = await armar();
      if (seguro) {
        // Las hojas con algo tapado se vuelven imagen: lo de abajo desaparece de verdad
        const ver2 = await pj.getDocument({ data: bytes.slice(0) }).promise, viejo = await PDFDocument.load(bytes), d = await PDFDocument.create(), n = viejo.getPageCount();
        for (let i = 0; i < n; i++) {
          if (!tapadas.includes(i + 1)) { d.addPage((await d.copyPages(viejo, [i]))[0]); continue; }
          const pg = await ver2.getPage(i + 1), v = pg.getViewport({ scale: 1 }), g = pg.getViewport({ scale: Math.min(3, 3200 / Math.max(v.width, v.height)) }), c = document.createElement('canvas'); c.width = g.width; c.height = g.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: x, viewport: g }).promise;
          d.addPage([v.width, v.height]).drawImage(await d.embedJpg(new Uint8Array(await (await lienzoABlob(c, 0.9)).arrayBuffer())), { x: 0, y: 0, width: v.width, height: v.height }); c.width = 0;
        }
        ver2.destroy(); bytes = await d.save();
      }
      document.querySelector('.modal')?.remove(); pdf.destroy(); await resultado('Editar PDF', [[`${baseNombre(f)} - editado.pdf`, pdfBlob(bytes)]], hEditar);
    });
    if (!tapadas.length) return listo($('#guardar'), false);
    const m = modal(`<h2>¿Cómo lo guardo?</h2><button class="btn ancho" id="a">Normal</button><p class="gris" style="margin:6px 0 14px">El texto se puede seleccionar. Lo que cambiaste o borraste queda <b>tapado</b>, pero alguien con otro programa podría recuperarlo.</p><button class="btn borde ancho" id="b">Para ocultar datos</button><p class="gris" style="margin:6px 0 0">Las hojas que cambiaste se guardan como imagen: lo borrado ya no se puede recuperar, pero el texto de esas hojas tampoco se selecciona.</p>`);
    $('#a', m).onclick = e => listo(e.target, false); $('#b', m).onclick = e => listo(e.target, true);
  }
  await ver();
}
