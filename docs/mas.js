'use strict';
/* Más herramientas para iPhone: proteger, desbloquear, Excel, Word, PowerPoint, comprimir, mejorar foto y leer QR. */

// Versión de pdf-lib que sabe poner y quitar contraseñas. Se carga aparte para no cambiar la que usan las demás herramientas.
let _seguro = null;
function libSegura() {
  return _seguro || (_seguro = (async () => {
    await libPdf(); const normalLib = window.PDFLib;
    try { await cargarScript('lib/pdf-lib-seguro.min.js'); return window.PDFLib; } finally { window.PDFLib = normalLib; }
  })().catch(e => { _seguro = null; throw e; }));
}
const errorHtml = t => `<p style="color:#C62828">${esc(t)}</p>`;

function hProteger() {
  pedirPdf('Proteger PDF', 'Ponle contraseña a tu PDF. Sin ella nadie lo puede abrir.', async (f, area) => {
    area.innerHTML = `<p class="gris">${esc(f.name)}</p><label class="campo"><span>Contraseña</span><input type="password" id="c1" autocomplete="new-password"></label>
      <label class="campo"><span>Escríbela otra vez</span><input type="password" id="c2" autocomplete="new-password"></label>
      <p class="gris">Guárdala bien: si la olvidas no se puede recuperar.</p><button class="btn ancho" id="ir">Proteger</button>`;
    $('#ir').onclick = () => trabajando($('#ir'), 'Protegiendo…', async () => {
      const c = $('#c1').value; if (!c) throw new Error('Escribe una contraseña'); if (c !== $('#c2').value) throw new Error('Las contraseñas no son iguales');
      const { PDFDocument } = await libSegura(); let d;
      try { d = await PDFDocument.load(await f.arrayBuffer()); } catch (e) { throw new Error(/encrypt|password/i.test(e.message) ? 'Ese PDF ya tiene contraseña' : 'No se pudo leer el PDF'); }
      await d.encrypt({ userPassword: c, ownerPassword: c, permissions: { printing: 'highResolution', modifying: true, copying: true, annotating: true, fillingForms: true, contentAccessibility: true, documentAssembly: true } });
      await resultado('Proteger PDF', [[`${baseNombre(f)} - protegido.pdf`, pdfBlob(await d.save())]], hProteger);
    });
  });
}
function hDesbloquear() {
  pedirPdf('Desbloquear PDF', 'Quita la contraseña de un PDF. Necesitas saberla.', async (f, area) => {
    area.innerHTML = `<p class="gris">${esc(f.name)}</p><label class="campo"><span>Contraseña del PDF</span><input type="password" id="c1" autocomplete="off"></label><button class="btn ancho" id="ir">Quitar contraseña</button>`;
    $('#ir').onclick = () => trabajando($('#ir'), 'Abriendo…', async () => {
      const { PDFDocument } = await libSegura(), datos = await f.arrayBuffer(); let d;
      const prueba = await PDFDocument.load(datos.slice(0), { ignoreEncryption: true }).catch(() => { throw new Error('No se pudo leer el PDF'); });
      if (!prueba.isEncrypted) throw new Error('Ese PDF no tiene contraseña');
      try { d = await PDFDocument.load(datos, { password: $('#c1').value }); } catch { throw new Error('La contraseña no es correcta'); }
      await resultado('Desbloquear PDF', [[`${baseNombre(f)} - sin contraseña.pdf`, pdfBlob(await d.save())]], hDesbloquear);
    });
  });
}

// ---------------- Leer renglones y columnas de un PDF ----------------
async function renglonesDePdf(f) {
  const pdf = await abrirPdfJs(f), hojas = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const its = (await (await pdf.getPage(i)).getTextContent()).items.filter(t => t.str && t.str.trim()).map(t => ({ t: t.str, x: t.transform[4], y: t.transform[5], w: t.width, h: Math.hypot(t.transform[2], t.transform[3]) || t.height || 10 }));
    its.sort((a, b) => b.y - a.y || a.x - b.x); const filas = [];
    for (const it of its) { const r = filas.find(r => Math.abs(r.y - it.y) < Math.max(2, it.h * 0.45)); if (r) r.its.push(it); else filas.push({ y: it.y, h: it.h, its: [it] }); }
    for (const r of filas) {
      r.its.sort((a, b) => a.x - b.x); r.celdas = [];
      for (const it of r.its) {
        const c = r.celdas[r.celdas.length - 1], hueco = c ? it.x - c.fin : 0;
        if (c && hueco < it.h * 0.9) { c.t += (hueco > it.h * 0.12 && !c.t.endsWith(' ') && !it.t.startsWith(' ') ? ' ' : '') + it.t; c.fin = Math.max(c.fin, it.x + it.w); }
        else r.celdas.push({ t: it.t, x: it.x, fin: it.x + it.w });
      }
    }
    hojas.push(filas);
  }
  return hojas;
}
/** Acomoda los renglones de una hoja en columnas. */
function tablaDe(filas) {
  let cols = [];
  for (const c of filas.filter(r => r.celdas.length > 1).flatMap(r => r.celdas).sort((a, b) => a.x - b.x)) { const u = cols[cols.length - 1]; if (u && c.x < u.fin - 1) u.fin = Math.max(u.fin, c.fin); else cols.push({ x: c.x, fin: c.fin }); }
  if (!cols.length) cols = [{ x: 0, fin: 1e6 }];
  return filas.map(r => {
    const f = cols.map(() => '');
    for (const c of r.celdas) { let m = 0, d = Infinity; cols.forEach((k, i) => { const e = c.x < k.fin && c.fin > k.x ? -Math.min(c.fin, k.fin) + Math.max(c.x, k.x) : Math.abs(c.x - k.x); if (r.celdas.length === 1 ? Math.abs(c.x - k.x) < d : e < d) { d = r.celdas.length === 1 ? Math.abs(c.x - k.x) : e; m = i; } }); f[m] = f[m] ? f[m] + ' ' + c.t.trim() : c.t.trim(); }
    return f;
  });
}
const xmlTxt = s => String(s ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const letraCol = i => { let n = i + 1, s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', OD = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PK = 'http://schemas.openxmlformats.org/package/2006/', CT = 'application/vnd.openxmlformats-officedocument.';
/** Un número de verdad; los folios, teléfonos y números con ceros adelante se quedan como texto. */
function comoNumero(t) {
  const m = /^(-?)\$?\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?$/.exec(t.trim()); if (!m) return null; const e = m[2].replace(/,/g, '');
  if ((e.length > 1 && e[0] === '0') || (e.length > 9 && !m[2].includes(',') && !m[3])) return null; return +(m[1] + e + (m[3] || ''));
}
async function crearXlsx(hojas) {
  const z = new JSZip(), n = hojas.length;
  z.file('[Content_Types].xml', `${XML}<Types xmlns="${PK}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}spreadsheetml.sheet.main+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CT}spreadsheetml.worksheet+xml"/>`).join('')}</Types>`);
  z.file('_rels/.rels', `${XML}<Relationships xmlns="${PK}relationships"><Relationship Id="rId1" Type="${OD}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  z.file('xl/workbook.xml', `${XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${OD}"><sheets>${hojas.map((h, i) => `<sheet name="${xmlTxt(h.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`);
  z.file('xl/_rels/workbook.xml.rels', `${XML}<Relationships xmlns="${PK}relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${OD}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`);
  hojas.forEach((h, k) => {
    const nc = Math.max(1, ...h.filas.map(f => f.length)), an = Array.from({ length: nc }, (_, i) => Math.min(60, Math.max(9, ...h.filas.map(f => String(f[i] ?? '').length + 2))));
    z.file(`xl/worksheets/sheet${k + 1}.xml`, `${XML}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${an.map((a, i) => `<col min="${i + 1}" max="${i + 1}" width="${a}" customWidth="1"/>`).join('')}</cols><sheetData>${h.filas.map((f, r) => `<row r="${r + 1}">${f.map((v, i) => { if (v === '' || v == null) return ''; const num = comoNumero(String(v)), ref = letraCol(i) + (r + 1); return num !== null ? `<c r="${ref}"><v>${num}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlTxt(v)}</t></is></c>`; }).join('')}</row>`).join('')}</sheetData></worksheet>`);
  });
  return z.generateAsync({ type: 'blob', mimeType: MIME.xlsx, compression: 'DEFLATE' });
}
const SIN_TEXTO = 'Este PDF no tiene texto (parece escaneado). Por ahora los escaneados se leen en Android o Windows.';
const vistaTabla = filas => `<div class="hojaDatos"><table style="border-collapse:collapse">${filas.slice(0, 30).map(f => `<tr>${f.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>`;
function hPdfAExcel() {
  pedirPdf('PDF a Excel', 'Pasa las tablas y datos del PDF a un Excel, una pestaña por página.', async (f, area) => {
    const hojas = (await renglonesDePdf(f)).map((r, i) => ({ nombre: 'Página ' + (i + 1), filas: tablaDe(r) })), con = hojas.filter(h => h.filas.length);
    if (!con.length) { area.innerHTML = errorHtml(SIN_TEXTO); return; }
    area.innerHTML = `<p class="gris">Así queda la ${esc(con[0].nombre.toLowerCase())}:</p>${vistaTabla(con[0].filas)}<button class="btn ancho excel" id="ir">Crear Excel (${con.length} pestaña${con.length > 1 ? 's' : ''})</button>`;
    $('#ir').onclick = () => trabajando($('#ir'), 'Creando…', async () => resultado('PDF a Excel', [[`${baseNombre(f)}.xlsx`, await crearXlsx(con)]], hPdfAExcel));
  });
}
function hPdfAWord() {
  pedirPdf('PDF a Word', 'Pasa el texto del PDF a un Word que puedes editar. No conserva imágenes ni el diseño exacto.', async (f, area) => {
    const hojas = await renglonesDePdf(f); if (!hojas.some(h => h.length)) { area.innerHTML = errorHtml(SIN_TEXTO); return; }
    const cuerpo = hojas.map((filas, n) => {
      const parr = []; const der = Math.max(0, ...filas.map(r => r.celdas[r.celdas.length - 1].fin));
      filas.forEach((r, i) => {
        const t = r.celdas.map(c => c.t.trim()).join('\t'), a = filas[i - 1], u = parr[parr.length - 1];
        // Sigue el mismo párrafo si está pegado al de arriba y aquel llegaba hasta la orilla
        const sigue = a && u && r.celdas.length === 1 && a.celdas.length === 1 && a.y - r.y < r.h * 1.7 && Math.abs(a.h - r.h) < 1 && a.celdas[0].fin > der * 0.88;
        if (sigue) u.t += ' ' + t; else parr.push({ t, h: r.h, antes: a ? a.y - r.y > r.h * 1.9 : false });
      });
      return parr.map(p => `<w:p><w:pPr><w:spacing w:before="${p.antes ? 200 : 0}" w:after="60"/></w:pPr><w:r><w:rPr><w:sz w:val="${Math.max(12, Math.min(96, Math.round(p.h * 2)))}"/></w:rPr>${p.t.split('\t').map(x => `<w:t xml:space="preserve">${xmlTxt(x)}</w:t>`).join('<w:tab/>')}</w:r></w:p>`).join('') + (n < hojas.length - 1 ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' : '');
    }).join('');
    area.innerHTML = `<p class="gris">${esc(f.name)} · ${hojas.length} página(s)</p><button class="btn ancho" id="ir">Crear Word</button>`;
    $('#ir').onclick = () => trabajando($('#ir'), 'Creando…', async () => {
      const z = new JSZip();
      z.file('[Content_Types].xml', `${XML}<Types xmlns="${PK}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${CT}wordprocessingml.document.main+xml"/></Types>`);
      z.file('_rels/.rels', `${XML}<Relationships xmlns="${PK}relationships"><Relationship Id="rId1" Type="${OD}/officeDocument" Target="word/document.xml"/></Relationships>`);
      z.file('word/document.xml', `${XML}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${cuerpo}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`);
      await resultado('PDF a Word', [[`${baseNombre(f)}.docx`, await z.generateAsync({ type: 'blob', mimeType: MIME.docx, compression: 'DEFLATE' })]], hPdfAWord);
    });
  });
}

// ---------------- Excel a PDF ----------------
function leerCsv(t) {
  t = t.replace(/^\uFEFF/, ''); const l1 = t.split('\n')[0], sep = [',', ';', '\t'].sort((a, b) => l1.split(b).length - l1.split(a).length)[0], filas = [[]]; let c = '', q = false;
  for (let i = 0; i < t.length; i++) { const x = t[i]; if (q) { if (x === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; } else if (x === '"') q = true; else if (x === sep) { filas[filas.length - 1].push(c); c = ''; } else if (x === '\n') { filas[filas.length - 1].push(c); c = ''; filas.push([]); } else if (x !== '\r') c += x; }
  filas[filas.length - 1].push(c); return filas.filter(f => f.some(x => x.trim()));
}
async function leerTextoCsv(f) { const b = await f.arrayBuffer(); try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); } }
async function leerXlsx(f) {
  const z = await JSZip.loadAsync(f), xml = async n => z.file(n) ? new DOMParser().parseFromString(await z.file(n).async('string'), 'application/xml') : null, tag = (d, t) => d ? [...d.getElementsByTagNameNS('*', t)] : [];
  const libro = await xml('xl/workbook.xml'); if (!libro) throw new Error('Ese archivo no es un Excel .xlsx');
  const rels = Object.fromEntries(tag(await xml('xl/_rels/workbook.xml.rels'), 'Relationship').map(r => [r.getAttribute('Id'), r.getAttribute('Target')]));
  const textos = tag(await xml('xl/sharedStrings.xml'), 'si').map(s => tag(s, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join(''));
  const est = await xml('xl/styles.xml'), propios = Object.fromEntries(tag(est, 'numFmt').map(n => [n.getAttribute('numFmtId'), n.getAttribute('formatCode')])), xfs = est ? tag(tag(est, 'cellXfs')[0], 'xf').map(x => +x.getAttribute('numFmtId')) : [];
  const base1904 = tag(libro, 'workbookPr')[0]?.getAttribute('date1904') === '1';
  const formato = (v, s) => {
    const id = xfs[s] || 0, cod = String(propios[id] || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''), n = +v; if (isNaN(n)) return v;
    if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47) || /[dmyhs]/i.test(cod.replace(/general/i, ''))) {
      const d = new Date(Math.round((n - 25569 + (base1904 ? 1462 : 0)) * 86400000)), p = x => String(x).padStart(2, '0'), hora = `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
      return n < 1 ? hora : `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}` + (n % 1 > 1e-6 ? ' ' + hora : '');
    }
    const dec = /\.(0+)/.exec(cod)?.[1].length ?? ([2, 4, 7, 8, 10, 39, 40, 44].includes(id) ? 2 : null), pct = id === 9 || id === 10 || cod.includes('%'), miles = [3, 4, 5, 6, 7, 8, 37, 38, 39, 40, 41, 42, 43, 44].includes(id) || cod.includes(','), peso = [5, 6, 7, 8, 42, 44].includes(id) || String(propios[id] || '').includes('$');
    const x = pct ? n * 100 : n; if (!cod && !id) return String(+x.toPrecision(12));
    return (x < 0 ? '-' : '') + (peso ? '$' : '') + Math.abs(x).toLocaleString('en-US', { useGrouping: miles, minimumFractionDigits: dec ?? 0, maximumFractionDigits: dec ?? (pct ? 0 : 10) }) + (pct ? '%' : '');
  };
  const hojas = [];
  for (const s of tag(libro, 'sheet')) {
    if (/hidden/i.test(s.getAttribute('state') || '')) continue;
    const t = rels[s.getAttribute('r:id') || s.getAttributeNS(OD, 'id')]; if (!t) continue; const doc = await xml(t.startsWith('/') ? t.slice(1) : 'xl/' + t); if (!doc) continue; const filas = [];
    for (const r of tag(doc, 'row')) {
      const fila = []; let sig = 0;
      for (const c of tag(r, 'c')) {
        const ref = c.getAttribute('r'); let i = sig; if (ref) { i = 0; for (const l of ref.replace(/\d+/g, '')) i = i * 26 + l.charCodeAt(0) - 64; i--; } sig = i + 1;
        const tipo = c.getAttribute('t'), v = tag(c, 'v')[0]?.textContent ?? ''; let x = v;
        if (tipo === 's') x = textos[+v] ?? ''; else if (tipo === 'inlineStr') x = tag(c, 't').map(q => q.textContent).join(''); else if (tipo === 'b') x = v === '1' ? 'VERDADERO' : 'FALSO'; else if (v !== '' && (!tipo || tipo === 'n')) x = formato(v, +c.getAttribute('s'));
        fila[i] = x;
      }
      const nr = +(r.getAttribute('r') || filas.length + 1); if (nr - filas.length < 200) while (filas.length < nr - 1) filas.push([]);
      filas.push(Array.from(fila, x => x ?? ''));
    }
    while (filas.length && !filas[filas.length - 1].some(Boolean)) filas.pop();
    if (filas.length) hojas.push({ nombre: s.getAttribute('name'), filas });
  }
  return hojas;
}
function hExcelAPdf() {
  pantalla('Excel a PDF', `<div class="tarjeta suave"><p style="margin:0">Pasa los datos de un Excel (.xlsx) o .csv a un PDF con su tabla. Colores, gráficas e imágenes no se incluyen.</p></div><button class="btn ancho excel" id="elegir">Elegir Excel</button><div id="area" style="margin-top:14px"></div>`, { atras: inicio });
  $('#elegir').onclick = async () => {
    const [f] = await elegirArchivo('.xlsx,.csv'); if (!f) return; const area = $('#area'); area.innerHTML = cargando('Abriendo ' + f.name + '…');
    try {
      const hojas = extDe(f.name) === 'csv' ? [{ nombre: baseNombre(f), filas: leerCsv(await leerTextoCsv(f)) }] : await leerXlsx(f); if (!hojas.length) throw new Error('El archivo está vacío');
      area.innerHTML = `${hojas.length > 1 ? `<label class="campo"><span>Hoja</span><select id="h"><option value="-1">Todas (${hojas.length})</option>${hojas.map((h, i) => `<option value="${i}">${esc(h.nombre)}</option>`).join('')}</select></label>` : ''}
        <label class="campo"><span>Posición</span><select id="o"><option value="a">Automática</option><option value="v">Vertical</option><option value="h">Horizontal</option></select></label>${vistaTabla(hojas[0].filas)}<button class="btn ancho" id="ir">Crear PDF</button>`;
      $('#ir').onclick = () => trabajando($('#ir'), 'Creando…', async () => {
        const i = $('#h') ? +$('#h').value : -1; await resultado('Excel a PDF', [[`${baseNombre(f)}.pdf`, pdfBlob(await tablasAPdf(i < 0 ? hojas : [hojas[i]], $('#o').value))]], hExcelAPdf);
      });
    } catch (e) { area.innerHTML = errorHtml(extDe(f.name) === 'xls' ? 'Ese es un Excel viejo (.xls). Guárdalo como .xlsx.' : e.message); }
  };
}
async function tablasAPdf(hojas, pos) {
  const { PDFDocument, StandardFonts, rgb } = await libPdf(), d = await PDFDocument.create(), fn = await d.embedFont(StandardFonts.Helvetica), fb = await d.embedFont(StandardFonts.HelveticaBold), sabe = new Set(fn.getCharacterSet());
  const limpio = s => [...String(s ?? '').replace(/\s+/g, ' ')].map(c => sabe.has(c.codePointAt(0)) ? c : '?').join('').trim(), M = 30;
  for (const h of hojas) {
    const filas = h.filas.map(f => f.map(limpio)), nc = Math.max(...filas.map(f => f.length)); if (!nc) continue;
    let anchos = Array.from({ length: nc }, (_, i) => Math.min(220, Math.max(12, ...filas.map(f => (f[i] ? fb.widthOfTextAtSize(f[i], 9) : 0) + 8))));
    const total = anchos.reduce((a, b) => a + b, 0), hor = pos === 'h' || (pos === 'a' && total > 552), W = hor ? 792 : 612, H = hor ? 612 : 792, e = Math.min(1, (W - 2 * M) / total), tam = Math.max(4.5, 9 * e); anchos = anchos.map(a => a * e);
    const partir = (t, w, fu) => { // en renglones que quepan
      const r = []; let l = ''; for (let p of t.split(' ')) { while (fu.widthOfTextAtSize(p, tam) > w && p.length > 1) { let k = p.length - 1; while (k > 1 && fu.widthOfTextAtSize((l ? l + ' ' : '') + p.slice(0, k), tam) > w) k--; if (l && k <= 1) { r.push(l); l = ''; continue; } r.push((l ? l + ' ' : '') + p.slice(0, k)); l = ''; p = p.slice(k); } const x = l ? l + ' ' + p : p; if (fu.widthOfTextAtSize(x, tam) > w && l) { r.push(l); l = p; } else l = x; } if (l || !r.length) r.push(l); return r; };
    let p, y; const nueva = () => { p = d.addPage([W, H]); y = H - M; p.drawText(limpio(h.nombre).slice(0, 80), { x: M, y: y - 10, size: 11, font: fb, color: rgb(0, 0.3, 0.25) }); y -= 20; }; nueva();
    const fila = (f, enc) => {
      const fu = enc ? fb : fn, tx = anchos.map((a, i) => partir(f[i] || '', a - 5, fu)), maxR = Math.floor((H - 2 * M - 60) / (tam * 1.2)), alto = Math.min(maxR, Math.max(...tx.map(t => t.length))) * tam * 1.2 + 5;
      if (y - alto < M) { nueva(); if (!enc && filas.length > 1) fila(filas[0], true); }
      let x = M; anchos.forEach((a, i) => { p.drawRectangle({ x, y: y - alto, width: a, height: alto, borderColor: rgb(0.7, 0.75, 0.74), borderWidth: 0.5, color: enc ? rgb(0.88, 0.95, 0.94) : rgb(1, 1, 1) }); const num = !enc && comoNumero(f[i] || '') !== null; tx[i].slice(0, maxR).forEach((t, k) => p.drawText(t, { x: num ? x + a - 2.5 - fu.widthOfTextAtSize(t, tam) : x + 2.5, y: y - 2 - tam - k * tam * 1.2, size: tam, font: fu })); x += a; }); y -= alto;
    };
    filas.forEach((f, i) => fila(f, i === 0));
  }
  return d.save();
}

// ---------------- PDF a PowerPoint: cada hoja como imagen a pantalla completa ----------------
function hPdfAPpt() {
  pedirPdf('PDF a PowerPoint', 'Cada hoja del PDF queda como una diapositiva (como imagen). Para diapositivas con texto editable usa Android o Windows.', async (f, area) => {
    const pdf = await abrirPdfJs(f); area.innerHTML = `<p class="gris">${esc(f.name)} · ${pdf.numPages} página(s)</p><button class="btn ancho" id="ir">Crear PowerPoint</button>`;
    $('#ir').onclick = () => trabajando($('#ir'), 'Creando…', async () => {
      const z = new JSZip(), n = pdf.numPages, U = 12700, v0 = (await pdf.getPage(1)).getViewport({ scale: 1 }), W = Math.round(v0.width * U), H = Math.round(v0.height * U), NS = `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${OD}" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"`;
      const grupo = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>', mapa = 'bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"', rel = l => `${XML}<Relationships xmlns="${PK}relationships">${l.map(([id, t, d]) => `<Relationship Id="${id}" Type="${OD}/${t}" Target="${d}"/>`).join('')}</Relationships>`;
      for (let i = 1; i <= n; i++) {
        $('#ir').textContent = `Página ${i} de ${n}…`; const pg = await pdf.getPage(i), v1 = pg.getViewport({ scale: 1 }), v = pg.getViewport({ scale: Math.min(2.5, 2000 / Math.max(v1.width, v1.height)) }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: x, viewport: v }).promise;
        z.file(`ppt/media/image${i}.jpg`, await lienzoABlob(c, 0.88)); c.width = 0; const e = Math.min(W / v1.width, H / v1.height), w = Math.round(v1.width * e), h = Math.round(v1.height * e);
        z.file(`ppt/slides/slide${i}.xml`, `${XML}<p:sld ${NS}><p:cSld><p:spTree>${grupo}<p:pic><p:nvPicPr><p:cNvPr id="2" name="Hoja ${i}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${Math.round((W - w) / 2)}" y="${Math.round((H - h) / 2)}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></p:spTree></p:cSld></p:sld>`);
        z.file(`ppt/slides/_rels/slide${i}.xml.rels`, rel([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'image', `../media/image${i}.jpg`]]));
      }
      const num = [...Array(n).keys()].map(i => i + 1), pm = `${CT}presentationml.`;
      z.file('[Content_Types].xml', `${XML}<Types xmlns="${PK}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/ppt/presentation.xml" ContentType="${pm}presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${pm}slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${pm}slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="${CT}theme+xml"/>${num.map(i => `<Override PartName="/ppt/slides/slide${i}.xml" ContentType="${pm}slide+xml"/>`).join('')}</Types>`);
      z.file('_rels/.rels', rel([['rId1', 'officeDocument', 'ppt/presentation.xml']]));
      z.file('ppt/presentation.xml', `${XML}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${num.map(i => `<p:sldId id="${255 + i}" r:id="rId${i + 1}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${W}" cy="${H}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`);
      z.file('ppt/_rels/presentation.xml.rels', rel([['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'], ...num.map(i => ['rId' + (i + 1), 'slide', `slides/slide${i}.xml`]), ['rId' + (n + 2), 'theme', 'theme/theme1.xml']]));
      z.file('ppt/slideMasters/slideMaster1.xml', `${XML}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${grupo}</p:spTree></p:cSld><p:clrMap ${mapa}/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`);
      z.file('ppt/slideMasters/_rels/slideMaster1.xml.rels', rel([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']]));
      z.file('ppt/slideLayouts/slideLayout1.xml', `${XML}<p:sldLayout ${NS} type="blank"><p:cSld name="En blanco"><p:spTree>${grupo}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`);
      z.file('ppt/slideLayouts/_rels/slideLayout1.xml.rels', rel([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]));
      const col = { dk1: '000000', lt1: 'FFFFFF', dk2: '1F3B37', lt2: 'EEF3F2', accent1: '00796B', accent2: 'E5532D', accent3: '2B59C3', accent4: 'F9A825', accent5: '6A1B9A', accent6: '558B2F', hlink: '1565C0', folHlink: '6A1B9A' }, relleno = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>', letra = '<a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/>';
      z.file('ppt/theme/theme1.xml', `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="PDF Facil"><a:themeElements><a:clrScheme name="PDF Facil">${Object.entries(col).map(([k, v]) => `<a:${k}><a:srgbClr val="${v}"/></a:${k}>`).join('')}</a:clrScheme><a:fontScheme name="PDF Facil"><a:majorFont>${letra}</a:majorFont><a:minorFont>${letra}</a:minorFont></a:fontScheme><a:fmtScheme name="PDF Facil"><a:fillStyleLst>${relleno.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${`<a:ln w="9525">${relleno}</a:ln>`.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${relleno.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`);
      await resultado('PDF a PowerPoint', [[`${baseNombre(f)}.pptx`, await z.generateAsync({ type: 'blob', mimeType: MIME.pptx, compression: 'DEFLATE' })]], hPdfAPpt);
    });
  });
}

// ---------------- Comprimir Word, Excel y más ----------------
async function achicarImagen(blob, tipo, lado, q) {
  const u = URL.createObjectURL(blob);
  try {
    const im = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = u; }), s = Math.min(1, lado / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(im.naturalWidth * s)); c.height = Math.max(1, Math.round(im.naturalHeight * s)); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); const r = await new Promise(ok => c.toBlob(ok, tipo, q)); return r && r.type === tipo ? r : null;
  } finally { URL.revokeObjectURL(u); }
}
async function comprimirUno(f, lado, q) {
  const e = extDe(f.name);
  if (['docx', 'xlsx', 'pptx'].includes(e)) {
    const z = await JSZip.loadAsync(f);
    for (const n of Object.keys(z.files)) {
      const m = /^(word|xl|ppt)\/media\/.+\.(jpe?g|png)$/i.exec(n); if (!m) continue; const d = await z.file(n).async('blob'); if (d.size < 40000) continue; const t = /png/i.test(m[2]) ? 'image/png' : 'image/jpeg';
      try { const r = await achicarImagen(new Blob([d], { type: t }), t, lado, q); if (r && r.size < d.size) z.file(n, r); } catch { /* se queda igual */ }
    }
    return [f.name, await z.generateAsync({ type: 'blob', mimeType: MIME[e], compression: 'DEFLATE', compressionOptions: { level: 9 } })];
  }
  if (/^(jpe?g|png|heic|heif|webp)$/.test(e)) return [baseNombre(f) + '.jpg', (await aJpeg(f, lado, q)).blob];
  const z = new JSZip(); z.file(f.name, f); return [f.name + '.zip', await z.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 9 } })];
}
function hComprimirArchivos() {
  pantalla('Comprimir archivos', `<div class="tarjeta suave"><p style="margin:0">Word, Excel y PowerPoint quedan en su mismo formato con las imágenes más ligeras. Las fotos quedan en JPG y lo demás en ZIP. Para PDF usa «Comprimir PDF».</p></div>
    <label class="campo"><span>Nivel</span><select id="q"><option value="1600|0.7">Recomendado</option><option value="1100|0.5">Extremo (pesa menos)</option></select></label><button class="btn ancho" id="ir">Elegir archivos</button>`, { atras: inicio });
  $('#ir').onclick = async () => {
    const [lado, q] = $('#q').value.split('|').map(Number), fs = await elegirArchivo('', true); if (!fs.length) return;
    trabajando($('#ir'), 'Comprimiendo…', async () => {
      const sal = []; let antes = 0, desp = 0, igual = 0;
      for (const f of fs) { const [n, b] = await comprimirUno(f, lado, q); antes += f.size; if (b.size < f.size) { const m = /(.*)(\.[^.]+)$/.exec(n); sal.push([`${m ? m[1] : n} - comprimido${m ? m[2] : ''}`, b]); desp += b.size; } else { desp += f.size; igual++; } }
      if (!sal.length) throw new Error('Ya estaban muy ligeros: no se pudo bajar más el peso.');
      await resultado('Comprimir archivos', sal, hComprimirArchivos); aviso(`De ${tamano(antes)} a ${tamano(desp)}` + (igual ? ` · ${igual} ya estaba(n) ligero(s)` : ''), 6000);
    });
  };
}

// ---------------- Mejorar foto ----------------
function mejorarPixeles(im, fuerza) {
  const { data: p, width: w, height: h } = im, n = w * h, hist = new Uint32Array(256), Y = new Float32Array(n); for (let i = 0; i < n; i++) { Y[i] = p[i * 4] * 0.299 + p[i * 4 + 1] * 0.587 + p[i * 4 + 2] * 0.114; hist[Y[i] | 0]++; }
  const pc = q => { let a = 0; for (let i = 0; i < 256; i++) if ((a += hist[i]) >= n * q) return i; return 255; }, lo = Math.min(60, pc(0.005)) * fuerza, hi = 255 - (255 - Math.max(150, pc(0.995))) * fuerza, med = Math.max(0.05, Math.min(0.95, (pc(0.5) - lo) / (hi - lo))), gam = Math.max(0.7, Math.min(1.15, 1 + (Math.log(0.48) / Math.log(med) - 1) * 0.6 * fuerza));
  const lut = new Float32Array(256); for (let i = 0; i < 256; i++) lut[i] = 255 * Math.pow(Math.max(0, Math.min(1, (i - lo) / (hi - lo))), gam); const sat = 1 + 0.14 * fuerza, nit = 0.9 * fuerza;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, a = y > 0 ? i - w : i, b = y < h - 1 ? i + w : i, c = x > 0 ? i - 1 : i, d = x < w - 1 ? i + 1 : i; let s = Y[i] - (Y[a] + Y[b] + Y[c] + Y[d]) / 4; s = Math.abs(s) < 3 ? 0 : Math.max(-24, Math.min(24, s)) * nit; // lo muy leve es granito: no se afila
    const k = i * 4, r = lut[p[k]], g = lut[p[k + 1]], z = lut[p[k + 2]], l = r * 0.299 + g * 0.587 + z * 0.114; p[k] = l + (r - l) * sat + s; p[k + 1] = l + (g - l) * sat + s; p[k + 2] = l + (z - l) * sat + s;
  }
  return im;
}
function hMejorarFoto() {
  pantalla('Mejorar foto', `<div class="tarjeta suave"><p style="margin:0">Arregla la luz, el color y la nitidez de una foto.</p></div><button class="btn ancho" id="elegir">Elegir foto</button><div id="area" style="margin-top:14px"></div>`, { atras: inicio });
  $('#elegir').onclick = async () => {
    const [f] = await elegirArchivo('image/*'); if (!f) return; $('#area').innerHTML = cargando('Mejorando…'); await espera(30);
    try {
      const c = await fotoALienzo(f, 2600), r = document.createElement('canvas'); r.width = c.width; r.height = c.height; let antes = false;
      $('#area').innerHTML = `<div id="ver"></div><label class="campo" style="margin-top:12px"><span>Fuerza</span><input type="range" id="fu" min="20" max="150" value="100" style="width:100%"></label><div class="fila"><button class="btn borde" id="an">Ver antes</button><button class="btn" id="ir">Guardar</button></div>`;
      const poner = () => { const x = antes ? c : r; x.style.cssText = 'width:100%;border-radius:10px;display:block'; $('#ver').replaceChildren(x); $('#an').textContent = antes ? 'Ver mejorada' : 'Ver antes'; };
      const hacer = () => { r.getContext('2d').putImageData(mejorarPixeles(c.getContext('2d').getImageData(0, 0, c.width, c.height), $('#fu').value / 100), 0, 0); antes = false; poner(); }; hacer();
      $('#fu').onchange = hacer; $('#an').onclick = () => { antes = !antes; poner(); };
      $('#ir').onclick = () => trabajando($('#ir'), 'Guardando…', async () => resultado('Mejorar foto', [[`${baseNombre(f)} - mejorada.jpg`, await lienzoABlob(r)]], hMejorarFoto));
    } catch (e) { $('#area').innerHTML = errorHtml(e.message); }
  };
}

// ---------------- Leer QR ----------------
async function hLeerQr() {
  await cargarScript('lib/jsqr.js').catch(e => aviso(e.message)); if (!window.jsQR) return;
  const leer = (fuente, w, h) => { const e = Math.min(1, 900 / Math.max(w, h)), c = document.createElement('canvas'); c.width = w * e; c.height = h * e; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(fuente, 0, 0, c.width, c.height); return window.jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data || null; };
  const mostrar = t => {
    const enlace = /^https?:\/\//i.test(t);
    pantalla('Leer QR', `<div class="tarjeta listo"><h3>${enlace ? 'Es un enlace' : 'Esto dice el QR'}</h3><p style="word-break:break-word;white-space:pre-wrap">${esc(t)}</p></div><div class="fila">${enlace ? '<button class="btn" id="ab">Abrir</button>' : ''}<button class="btn borde" id="co">Copiar</button></div>${enlace ? '<p class="gris">Antes de abrirlo, revisa que la dirección sea la que esperas.</p>' : ''}<div style="height:10px"></div><button class="btn borde ancho" id="otro">Leer otro</button>`, { atras: inicio });
    if ($('#ab')) $('#ab').onclick = () => window.open(t, '_blank', 'noopener'); $('#co').onclick = () => navigator.clipboard.writeText(t).then(() => aviso('Copiado'), () => aviso('No se pudo copiar')); $('#otro').onclick = hLeerQr;
  };
  pantalla('Leer QR', `<div class="tarjeta suave"><p style="margin:0">Apunta la cámara al código o elige una foto que lo tenga.</p></div><button class="btn ancho" id="cam">📷 Abrir cámara</button><div style="height:10px"></div><button class="btn borde ancho" id="gal">🖼️ Elegir foto</button>`, { atras: inicio });
  $('#gal').onclick = async () => { const [f] = await elegirArchivo('image/*'); if (!f) return; try { const c = await fotoALienzo(f, 1800), t = leer(c, c.width, c.height); t ? mostrar(t) : aviso('No encontré un QR en esa foto'); } catch (e) { aviso(e.message); } };
  $('#cam').onclick = async () => {
    const m = document.createElement('div'); m.className = 'camara'; m.innerHTML = '<div class="cam-barra"><button aria-label="Regresar">←</button><b>Leer QR</b></div><div class="cam-vista"><video playsinline muted autoplay></video><p class="cam-aviso">Apunta al código QR</p></div>'; document.body.appendChild(m);
    let vivo = true, s = null; const v = $('video', m), cerrar = () => { vivo = false; s?.getTracks().forEach(t => t.stop()); m.remove(); }; $('button', m).onclick = cerrar;
    try { s = await abrirCamara(v, 1280, 960); } catch (e) { $('.cam-aviso', m).textContent = e.message; return; }
    if (!vivo) return s.getTracks().forEach(t => t.stop());
    while (vivo) { await espera(150); if (!vivo || document.hidden || v.readyState < 2 || !v.videoWidth) continue; const t = leer(v, v.videoWidth, v.videoHeight); if (t && vivo) { cerrar(); mostrar(t); } }
  };
}
