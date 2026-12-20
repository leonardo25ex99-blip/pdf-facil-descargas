'use strict';
/* Herramientas PDF para iPhone (igual que en Android). Usa pdf-lib y pdf.js, que se cargan solo cuando se necesitan. */

const _cargadas = {};
function cargarScript(src) {
  if (!_cargadas[src]) _cargadas[src] = new Promise((ok, mal) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => mal(new Error('No se pudo cargar ' + src + '. Revisa tu internet.')); document.head.appendChild(s); });
  return _cargadas[src];
}
async function libPdf() { await cargarScript('lib/pdf-lib.min.js'); return window.PDFLib; }
async function libVer() {
  await cargarScript('lib/pdf.min.js');
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
  return window.pdfjsLib;
}
async function abrirPdfLib(file) {
  const { PDFDocument } = await libPdf();
  try { return await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: false }); }
  catch (e) { if (/encrypt/i.test(e.message)) throw new Error('Ese PDF tiene contraseña. Quítasela primero en Android o Windows (Desbloquear PDF).'); throw new Error('No se pudo leer el PDF'); }
}
async function abrirPdfJs(file) { const pj = await libVer(); return pj.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise; }
const baseNombre = f => (f.name || 'documento').replace(/\.[^.]+$/, '');
const tamano = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';

// Rango "1-3, 5, 8-10" → [0,1,2,4,7,8,9]
function leerRango(t, total) {
  const res = [];
  for (const parte of String(t).split(',').map(s => s.trim()).filter(Boolean)) {
    const m = parte.match(/^(\d+)\s*-\s*(\d+)$/), u = parte.match(/^\d+$/);
    if (m) { let a = +m[1], b = +m[2]; if (a > b) [a, b] = [b, a]; for (let i = a; i <= b; i++) if (i >= 1 && i <= total) res.push(i - 1); }
    else if (u) { const i = +parte; if (i >= 1 && i <= total) res.push(i - 1); }
    else throw new Error('No entendí «' + parte + '». Escribe páginas así: 1-3, 5, 8');
  }
  if (!res.length) throw new Error('Escribe qué páginas (por ejemplo 1-3, 5)');
  return res;
}

// Pantalla de resultado: se guarda en Mis archivos › Resultados
async function resultado(titulo, archivos, volver) {
  const guardados = [];
  for (const [nombre, blob] of archivos) guardados.push(await guardarArchivo(nombre, 'Resultados', blob));
  let h = `<div class="tarjeta listo"><h3>¡Listo!</h3><p class="gris">${guardados.length === 1 ? 'Se guardó' : 'Se guardaron ' + guardados.length + ' archivos'} en Mis archivos › Resultados.</p></div>`;
  guardados.forEach((a, i) => { h += `<div class="tarjeta"><div class="renglon"><div class="crece"><b>${esc(a.nombre)}</b><span class="gris">${tamano(a.blob.size)}</span></div></div><div class="fila" style="margin-top:10px"><button class="btn" data-ab="${i}">Abrir</button><button class="btn borde" data-co="${i}">Compartir</button></div></div>`; });
  if (guardados.length > 1) h += `<button class="btn borde ancho" id="todos">Compartir todos</button>`;
  h += `<div style="height:10px"></div><button class="btn borde ancho" id="otra">Hacer otro</button>`;
  pantalla(titulo, h, { atras: inicio });
  app.querySelectorAll('[data-ab]').forEach(b => b.onclick = () => { const a = guardados[+b.dataset.ab]; abrirBlob(a.blob, a.nombre); });
  app.querySelectorAll('[data-co]').forEach(b => b.onclick = () => { const a = guardados[+b.dataset.co]; compartirBlob(a.blob, a.nombre); });
  if ($('#todos')) $('#todos').onclick = async () => {
    const fs = guardados.map(a => new File([a.blob], a.nombre, { type: a.blob.type }));
    if (navigator.canShare && navigator.canShare({ files: fs })) { try { await navigator.share({ files: fs }); } catch { } }
    else { const z = new JSZip(); guardados.forEach(a => z.file(a.nombre, a.blob)); compartirBlob(await z.generateAsync({ type: 'blob' }), titulo + '.zip'); }
  };
  $('#otra').onclick = volver;
}
const pdfBlob = bytes => new Blob([bytes], { type: 'application/pdf' });
async function trabajando(boton, texto, fn) {
  const t0 = boton.textContent; boton.disabled = true; boton.textContent = texto;
  try { await fn(); } catch (e) { aviso(e.message || 'No se pudo', 5000); }
  boton.disabled = false; boton.textContent = t0;
}

// Elegir PDF y mostrar el formulario de la herramienta
async function pedirPdf(titulo, desc, conPdf) {
  pantalla(titulo, `<div class="tarjeta suave"><p style="margin:0">${desc}</p></div><button class="btn ancho" id="elegir">Elegir PDF</button><div id="area"></div>`, { atras: inicio });
  $('#elegir').onclick = async () => {
    const [f] = await elegirArchivo('application/pdf,.pdf'); if (!f) return;
    $('#area').innerHTML = cargando('Abriendo ' + f.name + '…');
    try { await conPdf(f, $('#area')); } catch (e) { $('#area').innerHTML = `<p style="color:#C62828">${esc(e.message)}</p>`; }
  };
}

// Miniaturas de las páginas (pdf.js)
async function miniaturas(f, cont, { alTocar, marcadas } = {}) {
  const pdf = await abrirPdfJs(f);
  cont.innerHTML = `<p class="gris">${pdf.numPages} página(s)</p><div class="minis"></div>`;
  const caja = cont.querySelector('.minis');
  for (let i = 1; i <= pdf.numPages; i++) {
    const d = document.createElement('div'); d.className = 'mini'; d.dataset.i = i - 1;
    d.innerHTML = `<canvas></canvas><span>${i}</span>`; caja.appendChild(d);
    if (alTocar) d.onclick = () => alTocar(i - 1, d);
    if (marcadas?.has(i - 1)) d.classList.add('marcada');
  }
  for (let i = 1; i <= pdf.numPages; i++) {
    const pg = await pdf.getPage(i); const v = pg.getViewport({ scale: 1 }); const esc2 = 150 / v.width;
    const vp = pg.getViewport({ scale: esc2 }); const c = caja.children[i - 1].querySelector('canvas');
    c.width = vp.width; c.height = vp.height; await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  }
  return pdf;
}

// ---------------- Herramientas ----------------
function hUnir() {
  let lista = [];
  const pintar = () => {
    pantalla('Unir PDF', `<div class="tarjeta suave"><p style="margin:0">Elige dos o más PDF. Puedes cambiar el orden con las flechas.</p></div>
      <button class="btn borde ancho" id="mas">+ Agregar PDF</button><div style="height:12px"></div>
      ${lista.map((f, i) => `<div class="tarjeta renglon"><div class="num">${i + 1}</div><div class="crece"><b>${esc(f.name)}</b><span class="gris">${tamano(f.size)}</span></div><button class="chip" data-s="${i}">▲</button><button class="chip" data-b="${i}">▼</button><button class="chip" data-q="${i}">✕</button></div>`).join('')}
      <button class="btn ancho" id="unir" ${lista.length < 2 ? 'disabled' : ''}>Unir ${lista.length || ''} PDF</button>`, { atras: inicio });
    $('#mas').onclick = async () => { lista = lista.concat(await elegirArchivo('application/pdf,.pdf', true)); pintar(); };
    app.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { const i = +b.dataset.s; if (i > 0) [lista[i - 1], lista[i]] = [lista[i], lista[i - 1]]; pintar(); });
    app.querySelectorAll('[data-b]').forEach(b => b.onclick = () => { const i = +b.dataset.b; if (i < lista.length - 1) [lista[i + 1], lista[i]] = [lista[i], lista[i + 1]]; pintar(); });
    app.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { lista.splice(+b.dataset.q, 1); pintar(); });
    $('#unir').onclick = () => trabajando($('#unir'), 'Uniendo…', async () => {
      const { PDFDocument } = await libPdf(); const nuevo = await PDFDocument.create();
      for (const f of lista) { const d = await abrirPdfLib(f); (await nuevo.copyPages(d, d.getPageIndices())).forEach(p => nuevo.addPage(p)); }
      await resultado('Unir PDF', [[`Unido - ${baseNombre(lista[0])}.pdf`, pdfBlob(await nuevo.save())]], hUnir);
    });
  };
  pintar();
}
function hDividir() {
  pedirPdf('Dividir PDF', 'Separa el PDF en varios archivos: por rangos o cada cierto número de páginas.', async (f, area) => {
    const d = await abrirPdfLib(f); const n = d.getPageCount();
    area.innerHTML = `<p class="gris">${esc(f.name)} · ${n} página(s)</p>
      <label class="campo"><span>Cómo dividir</span><select id="modo"><option value="cada">Cada cierto número de páginas</option><option value="rangos">Por rangos (ej. 1-3, 4-6)</option></select></label>
      <label class="campo" id="lCada"><span>Páginas por archivo</span><input type="text" id="cada" inputmode="numeric" value="1"></label>
      <label class="campo oculto" id="lRang"><span>Rangos separados por coma</span><input type="text" id="rangos" placeholder="1-3, 4-6, 7"></label>
      <button class="btn ancho" id="ir">Dividir</button>`;
    $('#modo').onchange = () => { $('#lCada').classList.toggle('oculto', $('#modo').value !== 'cada'); $('#lRang').classList.toggle('oculto', $('#modo').value === 'cada'); };
    $('#ir').onclick = () => trabajando($('#ir'), 'Dividiendo…', async () => {
      const { PDFDocument } = await libPdf(); const grupos = [];
      if ($('#modo').value === 'cada') { const k = Math.max(1, parseInt($('#cada').value) || 1); for (let i = 0; i < n; i += k) grupos.push([...Array(Math.min(k, n - i)).keys()].map(x => x + i)); }
      else for (const r of $('#rangos').value.split(',').map(s => s.trim()).filter(Boolean)) grupos.push(leerRango(r, n));
      if (!grupos.length) throw new Error('Escribe los rangos');
      const out = [];
      for (const [gi, g] of grupos.entries()) { const nd = await PDFDocument.create(); (await nd.copyPages(d, g)).forEach(p => nd.addPage(p)); out.push([`${baseNombre(f)} - parte ${gi + 1} (pág ${g[0] + 1}${g.length > 1 ? '-' + (g[g.length - 1] + 1) : ''}).pdf`, pdfBlob(await nd.save())]); }
      await resultado('Dividir PDF', out, hDividir);
    });
  });
}
function hExtraer() {
  pedirPdf('Extraer páginas', 'Saca las páginas que quieras a un PDF nuevo.', async (f, area) => {
    const d = await abrirPdfLib(f); const n = d.getPageCount();
    area.innerHTML = `<p class="gris">${esc(f.name)} · ${n} página(s)</p><label class="campo"><span>Páginas a sacar</span><input type="text" id="r" placeholder="1-3, 5"></label><button class="btn ancho" id="ir">Extraer</button>`;
    $('#ir').onclick = () => trabajando($('#ir'), 'Extrayendo…', async () => {
      const { PDFDocument } = await libPdf(); const idx = leerRango($('#r').value, n); const nd = await PDFDocument.create();
      (await nd.copyPages(d, idx)).forEach(p => nd.addPage(p));
      await resultado('Extraer páginas', [[`${baseNombre(f)} - páginas.pdf`, pdfBlob(await nd.save())]], hExtraer);
    });
  });
}
function hEliminar() {
  pedirPdf('Eliminar páginas', 'Toca las páginas que quieres quitar (se marcan en rojo).', async (f, area) => {
    const quitar = new Set();
    area.innerHTML = '<div id="m"></div><button class="btn rojo ancho" id="ir" disabled>Quitar páginas</button>';
    const pdf = await miniaturas(f, $('#m'), { alTocar: (i, el) => { quitar.has(i) ? quitar.delete(i) : quitar.add(i); el.classList.toggle('quitar'); $('#ir').disabled = !quitar.size; $('#ir').textContent = quitar.size ? `Quitar ${quitar.size} página(s)` : 'Quitar páginas'; } });
    $('#ir').onclick = () => trabajando($('#ir'), 'Quitando…', async () => {
      if (quitar.size >= pdf.numPages) throw new Error('No puedes quitar todas las páginas');
      const d = await abrirPdfLib(f); [...quitar].sort((a, b) => b - a).forEach(i => d.removePage(i));
      await resultado('Eliminar páginas', [[`${baseNombre(f)} - editado.pdf`, pdfBlob(await d.save())]], hEliminar);
    });
  });
}
function hRotar() {
  pedirPdf('Rotar páginas', 'Toca las páginas que quieres girar, o gíralas todas.', async (f, area) => {
    const giro = {};
    area.innerHTML = `<div class="fila" style="margin-bottom:10px"><button class="btn borde" id="todas">↻ Girar todas</button></div><div id="m"></div><button class="btn ancho" id="ir">Guardar</button>`;
    const pinta = (i, el) => { el.querySelector('canvas').style.transform = `rotate(${giro[i] || 0}deg)`; };
    const pdf = await miniaturas(f, $('#m'), { alTocar: (i, el) => { giro[i] = ((giro[i] || 0) + 90) % 360; pinta(i, el); } });
    $('#todas').onclick = () => $('#m').querySelectorAll('.mini').forEach((el, i) => { giro[i] = ((giro[i] || 0) + 90) % 360; pinta(i, el); });
    $('#ir').onclick = () => trabajando($('#ir'), 'Girando…', async () => {
      const { degrees } = await libPdf(); const d = await abrirPdfLib(f);
      d.getPages().forEach((p, i) => { if (giro[i]) p.setRotation(degrees((p.getRotation().angle + giro[i]) % 360)); });
      await resultado('Rotar páginas', [[`${baseNombre(f)} - girado.pdf`, pdfBlob(await d.save())]], hRotar);
    });
  });
}
function hOrdenar() {
  pedirPdf('Ordenar páginas', 'Toca una página y luego toca dónde quieres moverla.', async (f, area) => {
    area.innerHTML = '<div id="m"></div><button class="btn ancho" id="ir">Guardar orden</button>';
    const pdf = await miniaturas(f, $('#m'));
    let orden = [...Array(pdf.numPages).keys()], elegida = null;
    const caja = $('#m').querySelector('.minis');
    const reordenar = () => { orden.forEach(i => caja.appendChild(caja.querySelector(`[data-i="${i}"]`))); [...caja.children].forEach((el, k) => el.querySelector('span').textContent = (k + 1) + (orden[k] !== k ? ` (era ${orden[k] + 1})` : '')); };
    caja.querySelectorAll('.mini').forEach(el => el.onclick = () => {
      const i = +el.dataset.i;
      if (elegida === null) { elegida = i; el.classList.add('marcada'); return; }
      const de = orden.indexOf(elegida), a = orden.indexOf(i); orden.splice(de, 1); orden.splice(a, 0, elegida);
      caja.querySelector(`[data-i="${elegida}"]`).classList.remove('marcada'); elegida = null; reordenar();
    });
    $('#ir').onclick = () => trabajando($('#ir'), 'Guardando…', async () => {
      const { PDFDocument } = await libPdf(); const d = await abrirPdfLib(f); const nd = await PDFDocument.create();
      (await nd.copyPages(d, orden)).forEach(p => nd.addPage(p));
      await resultado('Ordenar páginas', [[`${baseNombre(f)} - ordenado.pdf`, pdfBlob(await nd.save())]], hOrdenar);
    });
  });
}
// Imagen a PDF / Escanear: cada foto en una hoja tamaño carta, ajustada
async function imagenesAPdf(files, { margen = 24, hoja = 'carta' } = {}) {
  const { PDFDocument } = await libPdf(); const d = await PDFDocument.create();
  const [W, H] = hoja === 'carta' ? [612, 792] : [595, 842];
  for (const f of files) {
    const jpg = await aJpeg(f, 2200, 0.85);
    const img = await d.embedJpg(jpg.bytes);
    const horizontal = img.width > img.height;
    const [pw, ph] = horizontal ? [H, W] : [W, H];
    const p = d.addPage([pw, ph]); const s = Math.min((pw - 2 * margen) / img.width, (ph - 2 * margen) / img.height);
    p.drawImage(img, { x: (pw - img.width * s) / 2, y: (ph - img.height * s) / 2, width: img.width * s, height: img.height * s });
  }
  return d.save();
}
// Cualquier imagen (también HEIC del iPhone, que Safari sí abre) → JPEG reducido
function aJpeg(file, maxLado = 2200, calidad = 0.85, ajustar) {
  return new Promise((ok, mal) => {
    const u = URL.createObjectURL(file); const im = new Image();
    im.onload = () => {
      const s = Math.min(1, maxLado / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s);
      const x = c.getContext('2d'); if (ajustar) x.filter = ajustar; x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      c.toBlob(async b => ok({ bytes: new Uint8Array(await b.arrayBuffer()), w: c.width, h: c.height, blob: b }), 'image/jpeg', calidad);
    };
    im.onerror = () => { URL.revokeObjectURL(u); mal(new Error('No se pudo abrir la imagen ' + file.name)); };
    im.src = u;
  });
}
function hImagenes(titulo = 'Imagen a PDF', desc = 'Elige una o varias fotos; cada una queda en su hoja.', camara = false) {
  let fotos = [];
  const pintar = () => {
    pantalla(titulo, `<div class="tarjeta suave"><p style="margin:0">${desc}</p></div>
      <div class="fila"><button class="btn" id="cam">📷 Tomar foto</button><button class="btn borde" id="gal">🖼️ Elegir fotos</button></div>
      <div class="minis" style="margin-top:12px">${fotos.map((f, i) => `<div class="mini"><img src="${URL.createObjectURL(f)}"><span>${i + 1} ✕</span></div>`).join('')}</div>
      ${camara ? '<label style="display:flex;gap:8px;align-items:center;margin:10px 0" class="gris"><input type="checkbox" id="mejor" checked> Mejorar contraste (para documentos)</label>' : ''}
      <button class="btn ancho" id="ir" ${fotos.length ? '' : 'disabled'}>Crear PDF${fotos.length ? ' (' + fotos.length + ' hoja' + (fotos.length > 1 ? 's' : '') + ')' : ''}</button>`, { atras: inicio });
    $('#cam').onclick = async () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.capture = 'environment'; i.onchange = () => { fotos = fotos.concat([...i.files]); pintar(); }; i.click(); };
    $('#gal').onclick = async () => { fotos = fotos.concat(await elegirArchivo('image/*', true)); pintar(); };
    app.querySelectorAll('.mini').forEach((el, i) => el.onclick = () => { fotos.splice(i, 1); pintar(); });
    $('#ir').onclick = () => trabajando($('#ir'), 'Creando PDF…', async () => {
      let fs = fotos;
      if ($('#mejor')?.checked) fs = await Promise.all(fotos.map(async f => new File([(await aJpeg(f, 2400, 0.85, 'contrast(1.35) brightness(1.08) saturate(0.9)')).blob], f.name + '.jpg', { type: 'image/jpeg' })));
      await resultado(titulo, [[`${titulo === 'Imagen a PDF' ? 'Imágenes' : 'Escaneo'} ${hoyCarpeta(Date.now())}.pdf`, pdfBlob(await imagenesAPdf(fs))]], () => hImagenes(titulo, desc, camara));
    });
  };
  pintar();
}
function hIne() {
  const f = {};
  const pintar = () => {
    pantalla('INE y documentos', `<div class="tarjeta suave"><p style="margin:0">Toma foto del frente y de la vuelta. Quedan en una sola hoja carta, al tamaño real de la credencial.</p></div>
      ${['frente', 'vuelta'].map(k => `<div class="tarjeta"><h3>${k === 'frente' ? 'Frente' : 'Vuelta'}</h3>${f[k] ? `<img src="${URL.createObjectURL(f[k])}" style="width:100%;border-radius:8px">` : '<p class="gris">Sin foto</p>'}<div class="fila"><button class="btn borde" data-k="${k}">${f[k] ? 'Cambiar' : '📷 Tomar foto'}</button></div></div>`).join('')}
      <button class="btn ancho" id="ir" ${f.frente ? '' : 'disabled'}>Crear PDF</button>`, { atras: inicio });
    app.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.capture = 'environment'; i.onchange = () => { f[b.dataset.k] = i.files[0]; pintar(); }; i.click(); });
    $('#ir').onclick = () => trabajando($('#ir'), 'Creando…', async () => {
      const { PDFDocument } = await libPdf(); const d = await PDFDocument.create(); const p = d.addPage([612, 792]);
      const W = 85.6 * 72 / 25.4, Hh = 54 * 72 / 25.4; // tamaño real de la credencial: 85.6 × 54 mm
      let y = 792 - 90;
      for (const k of ['frente', 'vuelta']) {
        if (!f[k]) continue; const j = await aJpeg(f[k], 1600, 0.9); const img = await d.embedJpg(j.bytes);
        const s = Math.min(W / img.width, Hh / img.height), w = img.width * s, hh = img.height * s;
        p.drawImage(img, { x: (612 - w) / 2, y: y - hh, width: w, height: hh }); y -= Hh + 50;
      }
      await resultado('INE y documentos', [[`INE ${hoyCarpeta(Date.now())}.pdf`, pdfBlob(await d.save())]], hIne);
    });
  };
  pintar();
}
function hPdfAJpg() {
  pedirPdf('PDF a JPG', 'Cada página del PDF se guarda como imagen JPG.', async (f, area) => {
    const pdf = await abrirPdfJs(f);
    area.innerHTML = `<p class="gris">${esc(f.name)} · ${pdf.numPages} página(s)</p><label class="campo"><span>Calidad</span><select id="q"><option value="1.5">Normal</option><option value="2.5" selected>Alta</option><option value="1">Ligera</option></select></label><button class="btn ancho" id="ir">Convertir</button>`;
    $('#ir').onclick = () => trabajando($('#ir'), 'Convirtiendo…', async () => {
      const out = []; const s = +$('#q').value;
      for (let i = 1; i <= pdf.numPages; i++) {
        $('#ir').textContent = `Página ${i} de ${pdf.numPages}…`;
        const pg = await pdf.getPage(i); const vp = pg.getViewport({ scale: s }); const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: x, viewport: vp }).promise;
        out.push([`${baseNombre(f)} - página ${i}.jpg`, await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.9))]);
      }
      await resultado('PDF a JPG', out, hPdfAJpg);
    });
  });
}
function hComprimir() {
  pedirPdf('Comprimir PDF', 'Reduce el tamaño del PDF convirtiendo cada hoja en imagen ligera. El texto ya no se podrá seleccionar.', async (f, area) => {
    const pdf = await abrirPdfJs(f);
    area.innerHTML = `<p class="gris">${esc(f.name)} · ${tamano(f.size)} · ${pdf.numPages} página(s)</p>
      <label class="campo"><span>Nivel</span><select id="q"><option value="1.6|0.7">Recomendado</option><option value="1.2|0.5">Extremo (pesa menos)</option><option value="2|0.82">Poco (mejor calidad)</option></select></label><button class="btn ancho" id="ir">Comprimir</button>`;
    $('#ir').onclick = () => trabajando($('#ir'), 'Comprimiendo…', async () => {
      const [s, q] = $('#q').value.split('|').map(Number);
      const { PDFDocument } = await libPdf(); const d = await PDFDocument.create();
      for (let i = 1; i <= pdf.numPages; i++) {
        $('#ir').textContent = `Página ${i} de ${pdf.numPages}…`;
        const pg = await pdf.getPage(i); const v1 = pg.getViewport({ scale: 1 }); const vp = pg.getViewport({ scale: s });
        const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
        await pg.render({ canvasContext: x, viewport: vp }).promise;
        const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', q)); const img = await d.embedJpg(new Uint8Array(await b.arrayBuffer()));
        d.addPage([v1.width, v1.height]).drawImage(img, { x: 0, y: 0, width: v1.width, height: v1.height });
      }
      const bytes = await d.save();
      if (bytes.length >= f.size) aviso('Este PDF ya estaba muy ligero; el resultado no pesa menos.', 5000);
      await resultado('Comprimir PDF', [[`${baseNombre(f)} - comprimido.pdf`, pdfBlob(bytes)]], hComprimir);
    });
  });
}
function hMarcaAgua() {
  pedirPdf('Marca de agua', 'Pon un texto transparente en diagonal en todas las páginas.', async (f, area) => {
    area.innerHTML = `<label class="campo"><span>Texto</span><input type="text" id="t" value="COPIA"></label>
      <label class="campo"><span>Transparencia</span><select id="o"><option value="0.15">Suave</option><option value="0.25" selected>Media</option><option value="0.4">Fuerte</option></select></label>
      <button class="btn ancho" id="ir">Poner marca de agua</button>`;
    $('#ir').onclick = () => trabajando($('#ir'), 'Aplicando…', async () => {
      const { StandardFonts, rgb, degrees } = await libPdf(); const d = await abrirPdfLib(f); const font = await d.embedFont(StandardFonts.HelveticaBold);
      const t = $('#t').value.trim() || 'COPIA', op = +$('#o').value;
      for (const p of d.getPages()) {
        const { width, height } = p.getSize(); const diag = Math.hypot(width, height); let size = 80; while (font.widthOfTextAtSize(t, size) > diag * 0.75 && size > 10) size -= 2;
        const w = font.widthOfTextAtSize(t, size); const ang = Math.atan2(height, width);
        p.drawText(t, { x: width / 2 - Math.cos(ang) * w / 2 + Math.sin(ang) * size / 3, y: height / 2 - Math.sin(ang) * w / 2 - Math.cos(ang) * size / 3, size, font, color: rgb(0.5, 0.5, 0.5), opacity: op, rotate: degrees(ang * 180 / Math.PI) });
      }
      await resultado('Marca de agua', [[`${baseNombre(f)} - marca de agua.pdf`, pdfBlob(await d.save())]], hMarcaAgua);
    });
  });
}
function hNumerar() {
  pedirPdf('Números de página', 'Agrega el número de página abajo de cada hoja.', async (f, area) => {
    area.innerHTML = `<label class="campo"><span>Formato</span><select id="fm"><option value="a">1/10</option><option value="b">Página 1 de 10</option><option value="c">1</option></select></label>
      <label class="campo"><span>Lugar</span><select id="lu"><option value="c">Abajo al centro</option><option value="d">Abajo a la derecha</option><option value="i">Abajo a la izquierda</option></select></label>
      <button class="btn ancho" id="ir">Numerar</button>`;
    $('#ir').onclick = () => trabajando($('#ir'), 'Numerando…', async () => {
      const { StandardFonts, rgb } = await libPdf(); const d = await abrirPdfLib(f); const font = await d.embedFont(StandardFonts.Helvetica); const ps = d.getPages(); const n = ps.length;
      ps.forEach((p, i) => {
        const t = { a: `${i + 1}/${n}`, b: `Página ${i + 1} de ${n}`, c: `${i + 1}` }[$('#fm').value]; const { width } = p.getSize(); const w = font.widthOfTextAtSize(t, 10);
        const x = { c: (width - w) / 2, d: width - w - 36, i: 36 }[$('#lu').value];
        p.drawText(t, { x, y: 22, size: 10, font, color: rgb(0.25, 0.25, 0.25) });
      });
      await resultado('Números de página', [[`${baseNombre(f)} - numerado.pdf`, pdfBlob(await d.save())]], hNumerar);
    });
  });
}
async function textoDePdf(f) {
  const pdf = await abrirPdfJs(f); const hojas = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const c = await (await pdf.getPage(i)).getTextContent(); let t = '', y = null;
    for (const it of c.items) { if (y !== null && Math.abs(it.transform[5] - y) > 3) t += '\n'; else if (t && !t.endsWith(' ')) t += ' '; t += it.str; y = it.transform[5]; }
    hojas.push(t.replace(/[ \t]+/g, ' ').trim());
  }
  return hojas;
}
function hPdfATexto() {
  pedirPdf('PDF a texto', 'Saca todo el texto del PDF a un archivo .txt.', async (f, area) => {
    const hojas = await textoDePdf(f); const t = hojas.map((h, i) => `--- Página ${i + 1} ---\n${h}`).join('\n\n');
    if (!hojas.join('').trim()) { area.innerHTML = '<p style="color:#C62828">Este PDF no tiene texto (parece escaneado). En Android usa «Imagen a texto».</p>'; return; }
    await resultado('PDF a texto', [[`${baseNombre(f)}.txt`, new Blob([t], { type: 'text/plain;charset=utf-8' })]], hPdfATexto);
  });
}
function hLeer() {
  pedirPdf('Leer y resumir', 'Escucha el PDF en voz alta y saca un resumen.', async (f, area) => {
    const hojas = await textoDePdf(f); const todo = hojas.join('\n');
    if (!todo.trim()) { area.innerHTML = '<p style="color:#C62828">Este PDF no tiene texto que leer (parece escaneado).</p>'; return; }
    const oraciones = todo.replace(/-\s*\n\s*/g, '').replace(/\s*\n\s*/g, ' ').split(/(?<=[.!?])\s+/).filter(o => o.length > 25);
    const vacias = new Set('de la que el en y a los del se las por un para con no una su al lo como más pero sus le ya o este sí porque esta entre cuando muy sin sobre también me hasta hay donde quien desde todo nos durante todos uno les ni contra otros ese eso ante ellos e esto mí antes algunos qué unos yo otro otras otra él tanto esa estos mucho quienes nada muchos cual poco ella estar estas algunas algo nosotros'.split(' '));
    const fr = {}; oraciones.forEach(o => o.toLowerCase().match(/[a-záéíóúñü]+/g)?.forEach(w => { if (!vacias.has(w) && w.length > 3) fr[w] = (fr[w] || 0) + 1; }));
    const pun = oraciones.map((o, i) => [i, (o.toLowerCase().match(/[a-záéíóúñü]+/g) || []).reduce((s, w) => s + (fr[w] || 0), 0) / Math.sqrt(o.length)]);
    const k = Math.min(7, Math.max(3, Math.round(oraciones.length / 12)));
    const resumen = pun.sort((a, b) => b[1] - a[1]).slice(0, k).sort((a, b) => a[0] - b[0]).map(([i]) => oraciones[i]);
    area.innerHTML = `<div class="fila" style="margin-bottom:12px"><button class="btn" id="play">▶ Escuchar</button><button class="btn borde" id="stop">■ Detener</button></div>
      <label class="campo"><span>Velocidad</span><select id="vel"><option value="0.85">Lenta</option><option value="1" selected>Normal</option><option value="1.25">Rápida</option></select></label>
      <div class="tarjeta"><h3>Resumen</h3>${resumen.map(o => `<p>• ${esc(o)}</p>`).join('')}<button class="btn borde ancho" id="gres">Guardar resumen</button></div>`;
    const decir = t => { speechSynthesis.cancel(); const partes = t.match(/[^.!?]+[.!?]*/g) || [t]; partes.forEach(p => { const u = new SpeechSynthesisUtterance(p); u.lang = 'es-MX'; u.rate = +$('#vel').value; const v = speechSynthesis.getVoices().find(v => v.lang.startsWith('es-MX')) || speechSynthesis.getVoices().find(v => v.lang.startsWith('es')); if (v) u.voice = v; speechSynthesis.speak(u); }); };
    $('#play').onclick = () => decir(todo); $('#stop').onclick = () => speechSynthesis.cancel();
    $('#gres').onclick = async () => { const a = await guardarArchivo(`Resumen - ${baseNombre(f)}.txt`, 'Resultados', new Blob([resumen.join('\n\n')], { type: 'text/plain;charset=utf-8' })); compartirBlob(a.blob, a.nombre); };
  });
}
// --- Firmas ---
const Firmas = {
  async todas() { return (await DB.todos('archivos')).filter(a => a.dueno === base() && a.carpeta === 'Firmas'); },
};
function lienzoFirma(onListo) {
  const m = modal(`<h2>Dibuja tu firma</h2><canvas id="lf" style="width:100%;height:220px;background:#fff;border:2px solid var(--linea);border-radius:12px;touch-action:none"></canvas>
    <div class="fila" style="margin:10px 0"><button class="chip activo" data-c="#0D2A7A">Azul</button><button class="chip" data-c="#111111">Negro</button></div>
    <label class="campo"><span>Nombre (para guardarla)</span><input type="text" id="fn" placeholder="ej. Mi firma"></label>
    <div class="fila"><button class="btn borde" id="lim">Borrar</button><button class="btn" id="ok">Usar firma</button></div>`);
  const c = $('#lf', m); const r = c.getBoundingClientRect(); c.width = r.width * 2; c.height = r.height * 2; const x = c.getContext('2d');
  x.lineWidth = 5; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = '#0D2A7A'; let dib = false, hay = false;
  const pos = e => { const b = c.getBoundingClientRect(); return [(e.clientX - b.left) * 2, (e.clientY - b.top) * 2]; };
  c.onpointerdown = e => { dib = true; hay = true; x.beginPath(); x.moveTo(...pos(e)); c.setPointerCapture(e.pointerId); };
  c.onpointermove = e => { if (dib) { x.lineTo(...pos(e)); x.stroke(); } };
  c.onpointerup = () => dib = false;
  m.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { x.strokeStyle = b.dataset.c; m.querySelectorAll('[data-c]').forEach(z => z.classList.toggle('activo', z === b)); });
  $('#lim', m).onclick = () => { x.clearRect(0, 0, c.width, c.height); hay = false; };
  $('#ok', m).onclick = async () => {
    if (!hay) return aviso('Dibuja tu firma');
    const b = await recortarTransparente(c); m.remove();
    const nombre = ($('#fn', m).value.trim() || 'Firma ' + new Date().toLocaleDateString('es-MX').replace(/\//g, '-')) + '.png';
    await guardarArchivo(nombre, 'Firmas', b); onListo(b);
  };
}
function recortarTransparente(c) {
  const x = c.getContext('2d'); const d = x.getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let y = 0; y < c.height; y++) for (let k = 0; k < c.width; k++) if (d[(y * c.width + k) * 4 + 3] > 10) { if (k < x0) x0 = k; if (k > x1) x1 = k; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const o = document.createElement('canvas'); o.width = Math.max(1, x1 - x0 + 12); o.height = Math.max(1, y1 - y0 + 12);
  o.getContext('2d').drawImage(c, x0 - 6, y0 - 6, o.width, o.height, 0, 0, o.width, o.height);
  return new Promise(ok => o.toBlob(ok, 'image/png'));
}
async function hMisFirmas() {
  const fs = await Firmas.todas();
  pantalla('Mis firmas', `<button class="btn ancho" id="nueva">+ Dibujar firma nueva</button><div style="height:12px"></div>
    ${fs.length ? fs.map(a => `<div class="tarjeta"><img src="${URL.createObjectURL(a.blob)}" style="max-width:100%;max-height:120px"><div class="renglon" style="margin-top:8px"><div class="crece"><b>${esc(a.nombre.replace(/\.png$/, ''))}</b></div><button class="chip" data-q="${a.id}">Borrar</button></div></div>`).join('') : '<p class="gris">Todavía no tienes firmas guardadas.</p>'}`, { atras: inicio });
  $('#nueva').onclick = () => lienzoFirma(() => hMisFirmas());
  app.querySelectorAll('[data-q]').forEach(b => b.onclick = async () => { if (confirm('¿Borrar esta firma?')) { await DB.quitar('archivos', b.dataset.q); hMisFirmas(); } });
}
function hFirmar() {
  pedirPdf('Firmar PDF', 'Elige tu firma y toca en la hoja donde va.', async (f, area) => {
    const pdf = await abrirPdfJs(f); let pagina = 1, firma = null, firmaUrl = '', puestas = [], tam = 0.3;
    const elegirFirma = async () => {
      const fs = await Firmas.todas();
      const m = modal(`<h2>¿Qué firma?</h2>${fs.map(a => `<div class="tarjeta" data-f="${a.id}"><img src="${URL.createObjectURL(a.blob)}" style="max-width:100%;max-height:90px"></div>`).join('')}<button class="btn ancho" id="nf">+ Dibujar firma</button>`);
      m.querySelectorAll('[data-f]').forEach(d => d.onclick = () => { const a = fs.find(z => z.id === d.dataset.f); firma = a.blob; firmaUrl = URL.createObjectURL(firma); m.remove(); dibujar(); });
      $('#nf', m).onclick = () => { m.remove(); lienzoFirma(b => { firma = b; firmaUrl = URL.createObjectURL(b); dibujar(); }); };
    };
    area.innerHTML = `<div class="fila" style="margin-bottom:10px"><button class="btn borde" id="ef">✍️ Elegir firma</button></div>
      <div class="fila" style="align-items:center;margin-bottom:8px"><button class="chip" id="ant">◀</button><span id="np" class="gris" style="flex:1;text-align:center"></span><button class="chip" id="sig">▶</button></div>
      <div id="hoja" style="position:relative;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.25)"><canvas id="cv" style="width:100%;display:block"></canvas></div>
      <label class="campo" style="margin-top:12px"><span>Tamaño de la firma</span><input type="range" id="tam" min="0.1" max="0.7" step="0.02" value="0.3" style="width:100%"></label>
      <p class="gris">Toca la hoja para poner la firma. Toca una firma puesta para quitarla.</p>
      <button class="btn ancho" id="ir" disabled>Guardar PDF firmado</button>`;
    $('#ef').onclick = elegirFirma; $('#tam').oninput = () => { tam = +$('#tam').value; };
    const dibujar = async () => {
      $('#np').textContent = `Hoja ${pagina} de ${pdf.numPages}`;
      const pg = await pdf.getPage(pagina); const v1 = pg.getViewport({ scale: 1 }); const vp = pg.getViewport({ scale: 2 }); const c = $('#cv');
      c.width = vp.width; c.height = vp.height; await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      $('#hoja').querySelectorAll('img').forEach(i => i.remove());
      puestas.filter(p => p.pag === pagina).forEach(p => {
        const i = document.createElement('img'); i.src = p.url; Object.assign(i.style, { position: 'absolute', left: p.x * 100 + '%', top: p.y * 100 + '%', width: p.w * 100 + '%', transform: 'translate(-50%,-50%)' });
        i.onclick = e => { e.stopPropagation(); puestas.splice(puestas.indexOf(p), 1); $('#ir').disabled = !puestas.length; dibujar(); }; $('#hoja').appendChild(i);
      });
    };
    $('#hoja').onclick = async e => {
      if (!firma) return elegirFirma();
      const b = $('#hoja').getBoundingClientRect(); const im = await createImageBitmap(firma);
      puestas.push({ pag: pagina, x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height, w: tam, ratio: im.height / im.width, blob: firma, url: firmaUrl });
      $('#ir').disabled = false; dibujar();
    };
    $('#ant').onclick = () => { if (pagina > 1) { pagina--; dibujar(); } }; $('#sig').onclick = () => { if (pagina < pdf.numPages) { pagina++; dibujar(); } };
    await dibujar();
    $('#ir').onclick = () => trabajando($('#ir'), 'Firmando…', async () => {
      const d = await abrirPdfLib(f); const cache = new Map();
      for (const p of puestas) {
        if (!cache.has(p.blob)) cache.set(p.blob, await d.embedPng(new Uint8Array(await p.blob.arrayBuffer())));
        const img = cache.get(p.blob); const page = d.getPage(p.pag - 1); const { width, height } = page.getSize();
        const w = p.w * width, h = w * p.ratio; page.drawImage(img, { x: p.x * width - w / 2, y: height - p.y * height - h / 2, width: w, height: h });
      }
      await resultado('Firmar PDF', [[`${baseNombre(f)} - firmado.pdf`, pdfBlob(await d.save())]], hFirmar);
    });
  });
}
function hQr() {
  pantalla('Códigos QR', `<label class="campo"><span>Tipo</span><select id="tipo"><option value="url">Enlace o texto</option><option value="wa">WhatsApp</option><option value="wifi">Wi-Fi</option></select></label>
    <div id="cmp"></div>
    <label class="campo"><span>Color</span><select id="col"><option value="#000000">Negro</option><option value="#00796B">Verde</option><option value="#0D2A7A">Azul</option><option value="#C62828">Rojo</option></select></label>
    <button class="btn ancho" id="ir">Crear QR</button><div id="res" style="text-align:center;margin-top:14px"></div>`, { atras: inicio });
  const campos = () => {
    const t = $('#tipo').value;
    $('#cmp').innerHTML = t === 'url' ? '<label class="campo"><span>Enlace o texto</span><input type="text" id="a" placeholder="https://…"></label>'
      : t === 'wa' ? '<label class="campo"><span>Número de WhatsApp (10 dígitos)</span><input type="tel" id="a" inputmode="numeric"></label><label class="campo"><span>Mensaje (opcional)</span><input type="text" id="b"></label>'
        : '<label class="campo"><span>Nombre de la red</span><input type="text" id="a"></label><label class="campo"><span>Contraseña de la red</span><input type="text" id="b"></label>';
  };
  $('#tipo').onchange = campos; campos();
  $('#ir').onclick = async () => {
    await cargarScript('lib/qrcode.js');
    const t = $('#tipo').value, a = $('#a').value.trim(), b = ($('#b')?.value || '').trim(); if (!a) return aviso('Llena el campo');
    const txt = t === 'url' ? a : t === 'wa' ? `https://wa.me/52${digitos(a)}${b ? '?text=' + encodeURIComponent(b) : ''}` : `WIFI:T:WPA;S:${a.replace(/([\\;,:"])/g, '\\$1')};P:${b.replace(/([\\;,:"])/g, '\\$1')};;`;
    const q = qrcode(0, 'M'); q.addData(unescape(encodeURIComponent(txt))); q.make();
    const n = q.getModuleCount(), cel = Math.floor(900 / (n + 8)), c = document.createElement('canvas'); c.width = c.height = cel * (n + 8);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = $('#col').value;
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect((k + 4) * cel, (r + 4) * cel, cel, cel);
    const blob = await new Promise(ok => c.toBlob(ok, 'image/png'));
    $('#res').innerHTML = `<img src="${URL.createObjectURL(blob)}" style="width:70%;max-width:320px"><div class="fila" style="margin-top:10px"><button class="btn" id="g">Guardar y compartir</button></div>`;
    $('#g').onclick = async () => { const ar = await guardarArchivo(`QR ${hoyCarpeta(Date.now())}.png`, 'Resultados', blob); compartirBlob(ar.blob, ar.nombre); };
  };
}
function hZip() {
  let fs = [];
  const pintar = () => {
    pantalla('Carpeta comprimida (ZIP)', `<div class="tarjeta suave"><p style="margin:0">Junta varios archivos en una carpeta .zip que pesa menos y se manda de una vez.</p></div>
      <button class="btn borde ancho" id="mas">+ Agregar archivos</button><div style="height:10px"></div>
      ${fs.map((f, i) => `<div class="tarjeta renglon"><div class="crece"><b>${esc(f.name)}</b><span class="gris">${tamano(f.size)}</span></div><button class="chip" data-q="${i}">✕</button></div>`).join('')}
      <label class="campo"><span>Nombre de la carpeta</span><input type="text" id="n" value="Archivos ${hoyCarpeta(Date.now())}"></label>
      <button class="btn ancho" id="ir" ${fs.length ? '' : 'disabled'}>Crear ZIP</button>`, { atras: inicio });
    $('#mas').onclick = async () => { fs = fs.concat(await elegirArchivo('*/*', true)); pintar(); };
    app.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { fs.splice(+b.dataset.q, 1); pintar(); });
    $('#ir').onclick = () => trabajando($('#ir'), 'Comprimiendo…', async () => {
      const z = new JSZip(); fs.forEach(f => z.file(f.name, f));
      await resultado('Carpeta ZIP', [[limpiarNombre($('#n').value || 'Archivos') + '.zip', await z.generateAsync({ type: 'blob', mimeType: 'application/zip', compression: 'DEFLATE', compressionOptions: { level: 9 } })]], hZip);
    });
  };
  pintar();
}

// Lista de herramientas, en el mismo orden y colores que en Android
const HERRAMIENTAS = [
  ['VER', '👁️', '#00897B', 'Ver PDF', 'Abre y lee cualquier documento', () => verPdf()],
  ['ESCANEAR', '📄', '#00897B', 'Escanear documento', 'Foto de una hoja y guardar en PDF', () => hImagenes('Escanear documento', 'Toma foto de cada hoja; se mejora el contraste y quedan en un PDF.', true)],
  ['INE', '🪪', '#8E1B47', 'INE y documentos', 'INE, licencia o credencial: frente y vuelta en una hoja', hIne],
  ['LEER', '🔊', '#6A3FC3', 'Leer y resumir', 'Escucha el PDF en voz alta y saca un resumen', hLeer],
  ['MIS_ARCHIVOS', '📁', '#00695C', 'Mis archivos', 'Todo lo que has guardado, para compartir', () => vistaArchivos('')],
  ['EDITAR', '✏️', '#2B59C3', 'Editar PDF', 'Cambia o borra palabras, agrega texto', null],
  ['FIRMAR', '✍️', '#3F51B5', 'Firmar PDF', 'Dibuja tu firma y colócala', hFirmar],
  ['CONTRATOS', '📝', '#00796B', 'Llenar contratos', 'Marca los datos que cambian y llénalos rápido (Word, Excel)', () => vistaContratos()],
  ['UNIR', '🔗', '#E5532D', 'Unir PDF', 'Junta varios PDF en uno', hUnir],
  ['DIVIDIR', '✂️', '#EF6C00', 'Dividir PDF', 'Separa por páginas o rangos', hDividir],
  ['COMPRIMIR', '🗜️', '#2E7D32', 'Comprimir PDF', 'Reduce el tamaño del archivo', hComprimir],
  ['ROTAR', '🔄', '#6A1B9A', 'Rotar páginas', 'Gira todas o algunas páginas', hRotar],
  ['ELIMINAR', '🗑️', '#C62828', 'Eliminar páginas', 'Quita las páginas que no quieres', hEliminar],
  ['ORDENAR', '↕️', '#00838F', 'Ordenar páginas', 'Cambia el orden de las páginas', hOrdenar],
  ['EXTRAER', '📑', '#5D4037', 'Extraer páginas', 'Saca páginas a un PDF nuevo', hExtraer],
  ['IMG_A_PDF', '🖼️', '#F9A825', 'Imagen a PDF', 'Fotos o JPG a un solo PDF', () => hImagenes()],
  ['PDF_A_JPG', '🏞️', '#D81B60', 'PDF a JPG', 'Cada página como imagen', hPdfAJpg],
  ['MARCA_AGUA', '💧', '#0277BD', 'Marca de agua', 'Texto transparente en diagonal', hMarcaAgua],
  ['NUMERAR', '🔢', '#455A64', 'Números de página', 'Agrega 1/10 o Página 1 de 10', hNumerar],
  ['PROTEGER', '🔒', '#37474F', 'Proteger PDF', 'Ponle contraseña', null],
  ['DESBLOQUEAR', '🔓', '#558B2F', 'Desbloquear PDF', 'Quita la contraseña (si la sabes)', null],
  ['WORD_A_PDF', '📘', '#1565C0', 'Word a PDF', 'Documentos .docx a PDF', null],
  ['EXCEL_A_PDF', '📗', '#1E7E45', 'Excel a PDF', 'Hojas .xlsx o .csv a PDF', null],
  ['PPT_A_PDF', '📙', '#D24726', 'PowerPoint a PDF', 'Presentaciones .pptx a PDF', null],
  ['PDF_A_EXCEL', '📊', '#1E7E45', 'PDF a Excel', 'Tablas y datos a Excel', null],
  ['PDF_A_PPT', '📽️', '#D24726', 'PDF a PowerPoint', 'Cada hoja como diapositiva', null],
  ['QR', '🔳', '#263238', 'Códigos QR', 'Crea QR: enlace, WhatsApp, Wi-Fi', hQr],
  ['MEJORAR_FOTO', '✨', '#E91E63', 'Mejorar foto', 'Más nítida, con mejor luz y color', null],
  ['MIS_FIRMAS', '🖋️', '#0D2A7A', 'Mis firmas', 'Guarda tus firmas con nombre', hMisFirmas],
  ['IMG_A_TEXTO', '🔍', '#5E35B1', 'Imagen a texto', 'Saca el texto de fotos', null],
  ['PDF_A_WORD', '📄', '#1565C0', 'PDF a Word', 'Pasa el texto a un .docx', null],
  ['PDF_A_TEXTO', '🧾', '#6D4C41', 'PDF a texto', 'Saca todo el texto a un .txt', hPdfATexto],
  ['COMPRIMIR_ARCHIVOS', '🗂️', '#2E7D32', 'Comprimir Word, Excel y más', 'Reduce cualquier archivo', null],
  ['CREAR_ZIP', '📦', '#795548', 'Carpeta comprimida (ZIP)', 'Junta varios archivos en un .zip', hZip],
];
