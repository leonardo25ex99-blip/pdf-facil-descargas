'use strict';
/* PDF Fácil para iPhone (app web). Usa la misma cuenta, plantillas y registro que Android y Windows. */

const PROYECTO = 'cobros-escolares';
const API_KEY = 'AIzaSyAfxH2gkR88iEnS4R7skcijjILEDW0x5Bc';
const DOCS = `https://firestore.googleapis.com/v1/projects/${PROYECTO}/databases/(default)/documents`;
const VERSION_WEB = '1.7 web';

const $ = (s, el = document) => el.querySelector(s);
const app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const digitos = t => String(t || '').replace(/\D/g, '').slice(-10);
const enc = s => new TextEncoder().encode(s);
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const COLORES = ['#FFD54F', '#81D4FA', '#A5D6A7', '#F48FB1', '#FFAB91', '#CE93D8', '#80CBC4', '#FFE082', '#B39DDB', '#90CAF9', '#C5E1A5', '#FFCC80'];
const colorCampo = n => COLORES[(n - 1) % COLORES.length];
const MIME = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', txt: 'text/plain', zip: 'application/zip' };
const extDe = n => (String(n).split('.').pop() || '').toLowerCase();
const fechaCorta = ms => new Date(ms).toLocaleString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const hoyCarpeta = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const limpiarNombre = s => String(s || '').replace(/[\\/:*?"<>|]/g, '_').trim();
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now() + Math.random()).replace(/-/g, '');

function aviso(t, ms = 3200) {
  const a = $('#aviso'); a.textContent = t; a.classList.remove('oculto');
  clearTimeout(aviso.t); aviso.t = setTimeout(() => a.classList.add('oculto'), ms);
}

// ---------------- Firestore (REST) ----------------
async function fsGet(ruta) {
  const r = await fetch(`${DOCS}/${ruta}?key=${API_KEY}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('El servidor respondió ' + r.status);
  return r.json();
}
async function fsPatch(ruta, fields, { mask, pre } = {}) {
  let q = `?key=${API_KEY}`;
  if (mask) q += mask.map(m => '&updateMask.fieldPaths=' + encodeURIComponent(m)).join('');
  if (pre === 'nuevo') q += '&currentDocument.exists=false';
  else if (pre) q += '&currentDocument.updateTime=' + encodeURIComponent(pre);
  const r = await fetch(`${DOCS}/${ruta}${q}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) });
  const t = await r.text();
  return { ok: r.ok, status: r.status, texto: t };
}
const S = v => ({ stringValue: String(v) });
const I = v => ({ integerValue: String(v) });
const leerS = (f, k) => f?.[k]?.stringValue ?? '';
const leerI = (f, k, d = 0) => { const v = f?.[k]?.integerValue; return v == null ? d : parseInt(v, 10); };
const conflicto = r => [400, 409, 412].includes(r.status) || /FAILED_PRECONDITION|ALREADY_EXISTS|NOT_FOUND/.test(r.texto);
const espera = ms => new Promise(r => setTimeout(r, ms));

// ---------------- Cuenta ----------------
async function huella(clave, sal) {
  const k = await crypto.subtle.importKey('raw', enc(clave), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc(sal), iterations: 20000, hash: 'SHA-256' }, k, 256));
}
function nuevaSal() { const b = new Uint8Array(16); crypto.getRandomValues(b); return hex(b); }
async function sha1(t) { return hex(await crypto.subtle.digest('SHA-1', enc(t))); }
const diaHoy = () => Math.floor((Date.now() - Date.UTC(2026, 0, 1)) / 86400000) + 1;
const fechaDeDia = d => new Date(Date.UTC(2026, 0, 1) + (d - 1) * 86400000).toLocaleDateString('es-MX', { timeZone: 'UTC' });

const LEGAL = '<p class="gris" style="text-align:center;font-size:12px"><a href="legal/privacidad.html" target="_blank" style="color:var(--verde)">Aviso de privacidad</a> · <a href="legal/terminos.html" target="_blank" style="color:var(--verde)">Términos</a> · <a href="legal/licencias.html" target="_blank" style="color:var(--verde)">Licencias</a></p>';
const AVISO_CORTO = '<p class="gris" style="font-size:12px">Leonardo Javier Garza Cadena, desarrollador de PDF Fácil, usa tu nombre, teléfono, correo y dependencia para activar tu licencia, tu cuenta y darte soporte. También, si no te opones, para avisos de la app y estadísticas; puedes negarte escribiendo a leonardo25.ex99@gmail.com. Tus documentos se procesan en tu equipo. <a href="legal/privacidad.html" target="_blank" style="color:var(--verde)">Aviso de privacidad completo</a>.</p>';
// Las cuentas (contraseñas) las revisa el servidor de PDF Fácil: la huella de la contraseña ya no baja al teléfono
const SERVIDOR = 'https://pdf-facil-pagos.leonardo25-ex99.workers.dev';
async function servidor(ruta, cuerpo) {
  const r = await fetch(SERVIDOR + ruta, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) });
  let j = {}; try { j = await r.json(); } catch { }
  if (!r.ok) { const e = new Error(j.error || ('El servidor respondió ' + r.status)); e.status = r.status; throw e; }
  return j;
}
async function obtenerCuenta(tel) {
  const d = await fsGet('solicitudes/C' + digitos(tel));
  if (!d) return null;
  const f = d.fields || {};
  return { telefono: leerS(f, 'telefono'), nombre: leerS(f, 'nombre'), correo: leerS(f, 'correo'), dependencia: leerS(f, 'dependencia'), sal: leerS(f, 'sal'), clave: leerS(f, 'clave'), vence: leerI(f, 'vence', -1), estado: leerS(f, 'estado'), f };
}
async function parcharCuenta(tel, campos) {
  campos.tipo = S('cuenta'); campos.telefono = S(digitos(tel)); campos.actualizado = I(Date.now());
  const r = await fsPatch('solicitudes/C' + digitos(tel), campos, { mask: Object.keys(campos) });
  if (!r.ok) throw new Error('No se pudo guardar (' + r.status + ')');
}
const Perfil = {
  get() { try { return JSON.parse(localStorage.getItem('perfil') || 'null'); } catch { return null; } },
  set(p) { localStorage.setItem('perfil', JSON.stringify(p)); },
  borrar() { localStorage.removeItem('perfil'); },
};
function estadoLicencia(p) {
  if (!p) return 'sin';
  if (p.estado === 'revocada') return 'revocada';
  if (p.vence < 0) return 'sin';
  if (p.vence > 0 && diaHoy() > p.vence) return 'vencida';
  return 'ok';
}
async function refrescarCuenta() {
  const p = Perfil.get(); if (!p) return;
  try {
    if (!p.sesion) { Perfil.borrar(); return; } // versión anterior: que vuelva a entrar
    let c;
    try { c = await servidor('/v1/cuenta/perfil', { telefono: p.telefono, sesion: p.sesion }); }
    catch (e) { if (e.status === 401) Perfil.borrar(); return; } // cambiaron la contraseña: que vuelva a entrar
    Object.assign(p, { nombre: c.nombre, dependencia: c.dependencia, correo: c.correo, vence: c.vence, estado: c.estado });
    Perfil.set(p);
  } catch { /* sin internet: se usa lo guardado */ }
}
const quienRegistra = () => { const p = Perfil.get() || {}; return p.nombre ? `${p.nombre} (${p.telefono})` : (p.telefono || 'iPhone'); };

// ---------------- Archivos guardados (en este iPhone) ----------------
const DB = {
  db: null,
  abrir() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((ok, mal) => {
      const r = indexedDB.open('pdffacil', 1);
      r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('plantillas', { keyPath: 'id' }); d.createObjectStore('archivos', { keyPath: 'id' }); };
      r.onsuccess = () => { this.db = r.result; ok(this.db); };
      r.onerror = () => mal(r.error);
    });
  },
  async op(tienda, modo, fn) {
    const d = await this.abrir();
    return new Promise((ok, mal) => {
      const tx = d.transaction(tienda, modo); const st = tx.objectStore(tienda); const r = fn(st);
      tx.oncomplete = () => ok(r && 'result' in r ? r.result : undefined); tx.onerror = () => mal(tx.error);
    });
  },
  todos(t) { return this.op(t, 'readonly', s => s.getAll()); },
  uno(t, id) { return this.op(t, 'readonly', s => s.get(id)); },
  poner(t, v) { return this.op(t, 'readwrite', s => s.put(v)); },
  quitar(t, id) { return this.op(t, 'readwrite', s => s.delete(id)); },
};
const base = () => { const p = Perfil.get(); return p ? 'u' + digitos(p.telefono) : 'u'; };
async function guardarArchivo(nombre, carpeta, blob, reemplazar = false) {
  const todos = (await DB.todos('archivos')).filter(a => a.dueno === base() && a.carpeta === carpeta);
  let n = nombre;
  const previo = todos.find(a => a.nombre === n);
  if (previo && reemplazar) { previo.blob = blob; previo.fecha = Date.now(); await DB.poner('archivos', previo); return previo; }
  let i = 2; const b = n.replace(/\.[^.]+$/, ''), e = extDe(n);
  while (todos.some(a => a.nombre === n)) n = `${b} (${i++}).${e}`;
  const a = { id: uuid(), dueno: base(), nombre: n, carpeta, fecha: Date.now(), blob };
  await DB.poner('archivos', a); return a;
}
function abrirBlob(blob, nombre) {
  const f = new File([blob], nombre, { type: blob.type || MIME[extDe(nombre)] || 'application/octet-stream' });
  const u = URL.createObjectURL(f);
  const w = window.open(u, '_blank');
  if (!w) location.href = u;
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}
async function compartirBlob(blob, nombre) {
  const f = new File([blob], nombre, { type: blob.type || MIME[extDe(nombre)] || 'application/octet-stream' });
  if (navigator.canShare && navigator.canShare({ files: [f] })) {
    try { await navigator.share({ files: [f], title: nombre }); } catch (e) { if (e.name !== 'AbortError') aviso('No se pudo compartir'); }
  } else { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = nombre; a.click(); }
}
function elegirArchivo(accept, multiple = false) {
  return new Promise(ok => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple;
    i.onchange = () => ok([...i.files]); i.click();
  });
}

// ---------------- Contratos: llenar documentos (igual que en Android y Windows) ----------------
const PARTES = {
  docx: [{ re: /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/, p: 'w:p', t: 'w:t' }],
  xlsx: [{ re: /^xl\/sharedStrings\.xml$/, p: 'si', t: 't' }, { re: /^xl\/worksheets\/sheet\d+\.xml$/, p: 'is', t: 't' }],
  pptx: [{ re: /^ppt\/(slides\/slide|notesSlides\/notesSlide)\d+\.xml$/, p: 'a:p', t: 'a:t' }],
};
const normal = s => String(s).replace(/\s+/g, ' ').trim();
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const patron = de => new RegExp(de.trim().split(/\s+/).filter(Boolean).map(escRe).join('[\\s\\u00A0]+'), 'g');

// Busca todos los datos en el texto ORIGINAL de una vez (largos primero, sin encimarse) y reemplaza de derecha a izquierda:
// así un valor nuevo nunca se vuelve a reemplazar.
// Un dato «solo ahí» guarda lo que tiene alrededor: texto␁antes␁después
const solo = x => String(x).split('\u0001')[0];
const compacto = s => s.replace(/[^\p{L}\p{N}]/gu, '');
function coincide(x, todo, s, e) {
  const p = String(x).split('\u0001'); if (p.length < 3) return true;
  const ini = s <= 0 ? 0 : todo.lastIndexOf('\n', s - 1) + 1; let fin = todo.indexOf('\n', e); if (fin < 0) fin = todo.length;
  const aA = p[1].charAt(0) === '\u0002', aD = p[2].endsWith('\u0002');
  const a = compacto(p[1]), d = compacto(p[2]), an = compacto(todo.slice(ini, s)), de = compacto(todo.slice(e, fin));
  if (aA) { if (an !== a) return false; } else { const x1 = a.slice(-15), y1 = an.slice(-15); if (x1.length <= y1.length ? !y1.endsWith(x1) : !x1.endsWith(y1)) return false; }
  if (aD) { if (de !== d) return false; } else { const x2 = d.slice(0, 15), y2 = de.slice(0, 15); if (x2.length <= y2.length ? !y2.startsWith(x2) : !x2.startsWith(y2)) return false; }
  return true;
}
let HALLADOS = new Set();
function buscarTodos(todo, cambios) {
  const el = [];
  for (const [de, a] of cambios) {
    const base = solo(de); if (!base.trim()) continue;
    const re = patron(base); re.lastIndex = 0; let m;
    while ((m = re.exec(todo))) { const s = m.index, e = s + m[0].length; if (!m[0].length) { re.lastIndex++; continue; } if (!coincide(de, todo, s, e)) continue; if (!el.some(x => s < x[1] && e > x[0])) { el.push([s, e, a]); HALLADOS.add(de); } }
  }
  return el.sort((x, y) => y[0] - x[0]);
}
function reemplazarEnParrafo(nodos, cambios) {
  if (!nodos.length) return 0;
  const hall = buscarTodos(nodos.map(x => x.textContent || '').join(''), cambios);
  for (const [s, e, a] of hall) {
    const textos = nodos.map(x => x.textContent || ''); let off = 0, puesto = false;
    nodos.forEach((nodo, k) => {
      const t = textos[k], a0 = off, b0 = off + t.length; off = b0;
      if (b0 <= s || a0 >= e) return;
      const ls = Math.max(s, a0) - a0, le = Math.min(e, b0) - a0;
      nodo.textContent = t.slice(0, ls) + (puesto ? '' : a) + t.slice(le);
      nodo.setAttribute('xml:space', 'preserve'); puesto = true;
    });
  }
  return hall.length;
}
async function llenarDocumento(blob, ext, cambios) {
  HALLADOS = new Set();
  const r = await llenarDocumento0(blob, ext, cambios);
  // Si un dato «solo ahí» no se encontró, se cambia en todos lados como antes
  if (!cambios.some(c => String(c[0]).includes('\u0001') && !HALLADOS.has(c[0]))) return r;
  return llenarDocumento0(blob, ext, cambios.map(c => HALLADOS.has(c[0]) ? c : [solo(c[0]), c[1]]));
}
async function llenarDocumento0(blob, ext, cambios) {
  const lista = cambios.filter(c => solo(c[0])).sort((x, y) => solo(y[0]).length - solo(x[0]).length);
  if (ext === 'txt') {
    let t = await blob.text(); const h = buscarTodos(t, lista);
    for (const [s, e, a] of h) t = t.slice(0, s) + a + t.slice(e);
    return { blob: new Blob([t], { type: MIME.txt }), n: h.length };
  }
  const zip = await JSZip.loadAsync(blob); let total = 0;
  for (const nombre of Object.keys(zip.files)) {
    const p = (PARTES[ext] || []).find(x => x.re.test(nombre)); if (!p) continue;
    const xml = await zip.file(nombre).async('string');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    let n = 0;
    for (const par of doc.getElementsByTagName(p.p)) n += reemplazarEnParrafo([...par.getElementsByTagName(p.t)], lista);
    if (n) { total += n; zip.file(nombre, new XMLSerializer().serializeToString(doc)); }
  }
  return { blob: await zip.generateAsync({ type: 'blob', mimeType: MIME[ext], compression: 'DEFLATE' }), n: total };
}
async function textoDocumento(blob, ext) {
  if (ext === 'txt') return (await blob.text()).split('\n');
  const zip = await JSZip.loadAsync(blob); const lineas = [];
  const nombres = Object.keys(zip.files).filter(n => (PARTES[ext] || []).some(p => p.re.test(n)))
    .sort((a, b) => a.replace(/\d+/g, d => d.padStart(5, '0')).localeCompare(b.replace(/\d+/g, d => d.padStart(5, '0'))));
  for (const n of nombres) {
    const p = PARTES[ext].find(x => x.re.test(n));
    const doc = new DOMParser().parseFromString(await zip.file(n).async('string'), 'application/xml');
    for (const par of doc.getElementsByTagName(p.p)) { const t = [...par.getElementsByTagName(p.t)].map(x => x.textContent).join(''); if (t.trim()) lineas.push(t); }
    lineas.push('');
  }
  return lineas;
}
// Plantilla compartida (.zip): plantilla.json + original.ext — el mismo formato de Android y Windows
async function empaquetar(p) {
  const z = new JSZip();
  z.file('plantilla.json', JSON.stringify({ tipo: 'plantilla-pdffacil', version: 1, id: p.id, nombre: p.nombre, ext: p.ext, fecha: p.fecha, uid: p.uid || '', campos: p.campos }, null, 2));
  z.file('original.' + p.ext, p.original);
  return z.generateAsync({ type: 'blob', mimeType: MIME.zip });
}
async function desempaquetar(blob) {
  const z = await JSZip.loadAsync(blob);
  const j = z.file('plantilla.json'); if (!j) throw new Error('Ese archivo no es una plantilla de PDF Fácil');
  const o = JSON.parse(await j.async('string'));
  const orig = Object.values(z.files).find(f => /^original\.[a-z]+$/.test(f.name));
  if (!orig) throw new Error('La plantilla viene incompleta');
  const ext = o.ext;
  return { id: Date.now().toString(36) + Math.floor(Math.random() * 99), nombre: o.nombre, ext, fecha: Date.now(), uid: o.uid || '',
    campos: (o.campos || []).map((c, i) => ({ n: c.n || i + 1, etiqueta: c.etiqueta, textos: c.textos || [] })), original: new Blob([await orig.async('arraybuffer')], { type: MIME[ext] }), dueno: base() };
}

// ---------------- Registro consecutivo (compartido en la nube) ----------------
const Registro = {
  async ruta(uid) { return 'partes/' + await sha1('registro|' + uid) + '_reg00'; },
  async leer(uid) {
    const d = await fsGet(await this.ruta(uid));
    if (!d) return { filas: [], marca: null };
    const s = d.fields?.d?.stringValue || '';
    const filas = s ? (JSON.parse(s).filas || []) : [];
    return { filas: filas.sort((a, b) => a.no - b.no), marca: d.updateTime };
  },
  async escribir(uid, filas, marca) {
    const r = await fsPatch(await this.ruta(uid), { d: S(JSON.stringify({ filas })) }, { pre: marca || 'nuevo' });
    if (r.ok) return true;
    if (conflicto(r)) return false;
    throw new Error(r.status === 403 ? 'Falta el permiso en Firebase para el registro' : 'No se pudo guardar el registro (' + r.status + ')');
  },
  async agregar(uid, usuario, valores, nombrePara) {
    for (let i = 0; i < 8; i++) {
      const { filas, marca } = await this.leer(uid);
      const no = filas.reduce((m, f) => Math.max(m, f.no), 0) + 1;
      const f = { id: uuid(), no, fecha: Date.now(), usuario, archivo: nombrePara(no), corregido: 0, corrigio: '', carpeta: '', valores };
      if (await this.escribir(uid, [...filas, f], marca)) return f;
      await espera(300 + Math.random() * 400);
    }
    throw new Error('Otra persona estaba guardando al mismo tiempo. Intenta otra vez.');
  },
  async cambiar(uid, id, fn) {
    for (let i = 0; i < 8; i++) {
      const { filas, marca } = await this.leer(uid);
      const v = filas.find(f => f.id === id); if (!v) throw new Error('Ese registro ya no existe');
      const nueva = fn({ ...v });
      if (await this.escribir(uid, filas.map(f => f.id === id ? nueva : f), marca)) return nueva;
      await espera(300 + Math.random() * 400);
    }
    throw new Error('Otra persona estaba guardando al mismo tiempo. Intenta otra vez.');
  },
};
// Excel del registro (mismas columnas que en Android y Windows)
async function excelRegistro(p, filas) {
  const x = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  const col = i => { let n = i + 1, s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
  const encab = ['No.', 'Fecha', 'Hecho por', ...p.campos.map(c => c.etiqueta), 'Archivo', 'Corregido'];
  let sb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>';
  encab.forEach((_, i) => { sb += `<col min="${i + 1}" max="${i + 1}" width="${i === 0 ? 7 : i === 1 ? 17 : i === 2 ? 26 : 24}" customWidth="1"/>`; });
  sb += '</cols><sheetData>';
  const fila = (r, celdas, est) => { sb += `<row r="${r}">`; celdas.forEach((v, i) => { const ref = col(i) + r; sb += typeof v === 'number' ? `<c r="${ref}" s="${est}"><v>${v}</v></c>` : `<c r="${ref}" s="${est}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`; }); sb += '</row>'; };
  fila(1, encab, 1);
  filas.slice().sort((a, b) => a.no - b.no).forEach((f, k) => fila(k + 2, [f.no, fechaCorta(f.fecha), f.usuario, ...p.campos.map(c => f.valores[c.n] || ''), f.archivo, f.corregido > 0 ? fechaCorta(f.corregido) + (f.corrigio ? ' por ' + f.corrigio : '') : ''], 0));
  sb += '</sheetData>' + (filas.length ? `<autoFilter ref="A1:${col(encab.length - 1)}${filas.length + 1}"/>` : '') + '</worksheet>';
  const hoja = x(p.nombre).slice(0, 31).replace(/[\\/?*[\]:]/g, ' ') || 'Registro';
  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  z.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${hoja}" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  z.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  z.file('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF00796B"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFBDBDBD"/></left><right style="thin"><color rgb="FFBDBDBD"/></right><top style="thin"><color rgb="FFBDBDBD"/></top><bottom style="thin"><color rgb="FFBDBDBD"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf></cellXfs></styleSheet>');
  z.file('xl/worksheets/sheet1.xml', sb);
  return z.generateAsync({ type: 'blob', mimeType: MIME.xlsx, compression: 'DEFLATE' });
}

// ---------------- Ticket para que el cliente revise ----------------
function lineasTicket(titulo, numero, datos) {
  const l = [{ t: 'REVISIÓN DE DATOS', b: true, c: true }, { t: titulo, c: true }];
  if (numero) l.push({ t: 'Contrato No. ' + numero, b: true, c: true });
  l.push({ t: fechaCorta(Date.now()), c: true }, { t: '-' });
  for (const [et, v] of datos) { l.push({ t: et.toUpperCase() + ':', b: true }, { t: v || '(sin cambio)' }, { t: '' }); }
  l.push({ t: '-' }, { t: 'Revise que sus datos sean correctos.' }, { t: '' }, { t: '' }, { t: '______________________________', c: true }, { t: 'Firma de conformidad del cliente', c: true });
  const q = (Perfil.get() || {}).nombre; if (q) l.push({ t: '' }, { t: 'Atendió: ' + q, c: true });
  return l;
}
async function mandarAComputadora(lineas) {
  const p = Perfil.get(); const ruta = 'partes/' + await sha1('impresion|' + digitos(p.telefono)) + '_imp00';
  for (let i = 0; i < 8; i++) {
    const d = await fsGet(ruta); const s = d?.fields?.d?.stringValue || '';
    const lista = (s ? JSON.parse(s) : []).filter(w => Date.now() - w.f < 12 * 3600000);
    lista.push({ id: uuid(), de: p.nombre || '', f: Date.now(), l: lineas });
    const r = await fsPatch(ruta, { d: S(JSON.stringify(lista)) }, { pre: d ? d.updateTime : 'nuevo' });
    if (r.ok) return; if (!conflicto(r)) throw new Error('No se pudo mandar (' + r.status + ')');
    await espera(250);
  }
  throw new Error('No se pudo mandar. Intenta otra vez.');
}
function imprimirAirPrint(lineas) {
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Ticket</title><style>@page{size:80mm auto;margin:4mm}body{font-family:Menlo,monospace;font-size:12px;width:72mm;margin:0}p{margin:0 0 2px;white-space:pre-wrap}.b{font-weight:700}.c{text-align:center}</style></head><body>${lineas.map(l => l.t === '-' ? '<hr>' : `<p class="${l.b ? 'b' : ''} ${l.c ? 'c' : ''}">${esc(l.t) || '&nbsp;'}</p>`).join('')}<script>onload=()=>{print()}<\/script></body></html>`;
  const w = window.open('', '_blank'); if (!w) { aviso('Permite las ventanas emergentes para imprimir'); return; }
  w.document.write(html); w.document.close();
}
function dialogoTicket(lineasFn) {
  const m = modal(`<h2>Imprimir para que el cliente revise</h2>
    <p class="gris">Elige dónde imprimir el ticket.</p>
    <button class="btn ancho" id="tPc">🖥️ En la impresora de mi computadora</button>
    <p class="gris" style="margin:6px 0 14px">Necesita PDF Fácil para Windows abierto con tu misma cuenta y la impresora elegida ahí.</p>
    <button class="btn borde ancho" id="tAir">🖨️ Impresora del iPhone (AirPrint)</button>
    <button class="btn borde ancho" style="margin-top:10px" id="tNo">Cancelar</button>`);
  $('#tNo', m).onclick = () => m.remove();
  $('#tAir', m).onclick = () => { m.remove(); imprimirAirPrint(lineasFn()); };
  $('#tPc', m).onclick = async () => {
    m.remove();
    try { await mandarAComputadora(lineasFn()); aviso('Listo: se mandó a tu computadora (sale en unos segundos)'); } catch (e) { aviso(e.message); }
  };
}

// ---------------- Interfaz ----------------
function modal(html) {
  const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = `<div class="caja">${html}</div>`;
  m.addEventListener('click', e => { if (e.target === m) m.remove(); });
  document.body.appendChild(m); return m;
}
function pantalla(titulo, cuerpo, { atras, derecha } = {}) {
  window.scrollTo(0, 0);
  app.innerHTML = `<div class="barra">${atras ? '<button id="atras" aria-label="Regresar">←</button>' : ''}<h1>${esc(titulo)}</h1>${derecha || ''}</div><div class="contenido">${cuerpo}</div>`;
  if (atras) $('#atras').onclick = atras;
}
const cargando = t => `<p class="gris">⏳ ${esc(t)}</p>`;

// ---- Entrar ----
function vistaEntrar() {
  pantalla('PDF Fácil', `
    <div class="tarjeta suave"><h3>Entra con tu cuenta</h3>
    <p class="gris">Usa el mismo número de WhatsApp y contraseña que en tu celular Android o en Windows. Tu licencia es la de tu número.</p></div>
    <label class="campo"><span>WhatsApp (10 dígitos)</span><input type="tel" id="tel" inputmode="numeric" maxlength="10" autocomplete="username" placeholder="8112345678" oninput="this.value=this.value.replace(/\\D/g,'').slice(0,10)"></label>
    <label class="campo"><span>Contraseña</span><input type="password" id="clave" autocomplete="current-password" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
    <label style="display:flex;gap:8px;align-items:center;margin:-6px 0 14px" class="gris"><input type="checkbox" id="ver"> Ver contraseña</label>
    <button class="btn ancho" id="entrar">Entrar</button>
    <p id="err" style="color:#C62828"></p>
    <p style="text-align:center"><a href="#" id="olvide" style="color:var(--verde)">Olvidé mi contraseña</a></p>
    <div class="tarjeta"><h3>¿Todavía no tienes cuenta?</h3><p class="gris">Regístrate aquí con tus datos. Cuando te autoricen, podrás usar todas las herramientas.</p><button class="btn borde ancho" id="registro">Registrarme</button></div>
    <p class="gris" style="text-align:center">PDF Fácil para iPhone · ${VERSION_WEB}</p>${LEGAL}`);
  $('#olvide').onclick = e => { e.preventDefault(); vistaRestablecer($('#tel').value); };
  $('#ver').onchange = () => { $('#clave').type = $('#ver').checked ? 'text' : 'password'; };
  $('#registro').onclick = () => vistaRegistrarme($('#tel').value);
  $('#entrar').onclick = async () => {
    const tel = digitos($('#tel').value), clave = $('#clave').value, err = $('#err');
    err.textContent = '';
    if (tel.length < 10) { err.textContent = 'Escribe tu número de WhatsApp de 10 dígitos'; return; }
    $('#entrar').disabled = true; $('#entrar').textContent = 'Revisando…';
    try {
      const c = await servidor('/v1/cuenta/entrar', { telefono: tel, clave, sesion: true, plataforma: 'iPhone' });
      if (c.estado === 'revocada') throw new Error('Tu cuenta está desactivada. Pide que la reactiven.');
      Perfil.set({ telefono: tel, nombre: c.nombre, dependencia: c.dependencia, correo: c.correo, vence: c.vence, estado: c.estado, sesion: c.sesion });
      inicio();
    } catch (e) { err.textContent = e.message.includes('fetch') ? 'Sin internet. Conéctate para entrar.' : e.message; }
    $('#entrar').disabled = false; $('#entrar').textContent = 'Entrar';
  };
}
// ---- Registrarse desde el iPhone (le llega la solicitud al Generador, igual que desde Android) ----
async function idEquipoWeb(tel) {
  const h = hex(await crypto.subtle.digest('SHA-256', enc('PDFFACIL-ID|web-iphone|' + digitos(tel))));
  return h.slice(0, 8).toUpperCase();
}
function vistaRegistrarme(telIni) {
  pantalla('Registrarme', `
    <div class="tarjeta suave"><p style="margin:0">Llena tus datos y crea tu contraseña. Te llega la autorización por WhatsApp; mientras tanto puedes entrar, pero las herramientas se abren cuando te activen.</p></div>
    <label class="campo"><span>Nombre completo</span><input type="text" id="rNom" autocomplete="name" autocapitalize="characters" style="text-transform:uppercase" oninput="this.value=this.value.toUpperCase()"></label>
    <label class="campo"><span>WhatsApp (10 dígitos)</span><input type="tel" id="rTel" inputmode="numeric" maxlength="10" value="${esc(digitos(telIni))}" autocomplete="tel" oninput="this.value=this.value.replace(/\\D/g,'').slice(0,10)"></label>
    <label class="campo"><span>Correo electrónico</span><input type="email" id="rCor" autocomplete="email" autocapitalize="characters" style="text-transform:uppercase" oninput="this.value=this.value.toUpperCase()"></label>
    <label class="campo"><span>Dependencia o lugar donde trabajas</span><input type="text" id="rDep" placeholder="ej. CFE"></label>
    <label class="campo"><span>Contraseña (mínimo 4)</span><input type="password" id="rC1" autocomplete="new-password" autocapitalize="off"></label>
    <label class="campo"><span>Escríbela otra vez</span><input type="password" id="rC2" autocomplete="new-password" autocapitalize="off"></label>
    <label style="display:flex;gap:8px;align-items:flex-start;margin:4px 0 12px"><input type="checkbox" id="rAcepto" style="margin-top:3px"> <span>Acepto los <a href="legal/terminos.html" target="_blank" style="color:var(--verde)">términos y condiciones</a> y el <a href="legal/privacidad.html" target="_blank" style="color:var(--verde)">aviso de privacidad</a></span></label>
    <button class="btn ancho" id="rOk">Mandar solicitud</button>
    <p id="err" style="color:#C62828"></p>${AVISO_CORTO}`, { atras: vistaEntrar });
  $('#rOk').onclick = async () => {
    const nombre = $('#rNom').value.trim().toUpperCase(), tel = digitos($('#rTel').value), correo = $('#rCor').value.trim().toLowerCase(), dep = $('#rDep').value.trim().toUpperCase(), c1 = $('#rC1').value;
    const err = $('#err'); err.textContent = '';
    if (nombre.length < 3) return err.textContent = 'Escribe tu nombre completo';
    if (tel.length < 10) return err.textContent = 'Escribe tu WhatsApp de 10 dígitos';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) return err.textContent = 'Escribe un correo válido';
    if (!dep) return err.textContent = 'Escribe tu dependencia o lugar de trabajo';
    if (c1.length < 4) return err.textContent = 'La contraseña debe tener al menos 4 caracteres';
    if (c1 !== $('#rC2').value) return err.textContent = 'Las contraseñas no son iguales';
    if (!$('#rAcepto').checked) return err.textContent = 'Para crear tu cuenta acepta los términos y el aviso de privacidad';
    const b = $('#rOk'); b.disabled = true; b.textContent = 'Mandando…';
    try {
      const nueva = await servidor('/v1/cuenta/registrar', { telefono: tel, nombre, dependencia: dep, correo, clave: c1 });
      const id = await idEquipoWeb(tel);
      const s = await fsPatch('solicitudes/' + id, { nombre: S(nombre), telefono: S(tel), nota: S('Registro desde iPhone'), estado: S('pendiente'), codigo: S(''), dependencia: S(dep), fecha: I(Date.now()), plataforma: S('iPhone'), correo: S(correo), aceptoLegal: I(Date.now()), versionLegal: S('2026-12-27'), plataformaLegal: S('web') },
        { mask: ['nombre', 'telefono', 'nota', 'estado', 'codigo', 'dependencia', 'fecha', 'plataforma', 'correo', 'aceptoLegal', 'versionLegal', 'plataformaLegal'] });
      if (!s.ok) throw new Error('No se pudo mandar la solicitud (' + s.status + ')');
      Perfil.set({ telefono: tel, nombre, dependencia: dep, correo, vence: -1, estado: '', sesion: nueva.sesion });
      aviso('Listo: se mandó tu solicitud. Te avisan por WhatsApp cuando te activen.', 5000);
      inicio();
    } catch (e) { err.textContent = String(e.message).includes('fetch') ? 'Sin internet. Conéctate para registrarte.' : e.message; b.disabled = false; b.textContent = 'Mandar solicitud'; }
  };
}

function vistaRestablecer(telIni) {
  pantalla('Restablecer contraseña', `
    <div class="tarjeta suave"><p style="margin:0">1. Pide el restablecimiento.<br>2. Te mandan un código de 6 números por WhatsApp.<br>3. Escribe el código y tu contraseña nueva.</p></div>
    <label class="campo"><span>WhatsApp (10 dígitos)</span><input type="tel" id="tel" inputmode="numeric" maxlength="10" value="${esc(digitos(telIni))}" oninput="this.value=this.value.replace(/\\D/g,'').slice(0,10)"></label>
    <button class="btn borde ancho" id="pedir">Pedir restablecer</button>
    <hr style="margin:20px 0;border:none;border-top:1px solid var(--linea)">
    <label class="campo"><span>Código que te mandaron</span><input type="text" id="cod" inputmode="numeric" maxlength="6"></label>
    <label class="campo"><span>Contraseña nueva (mínimo 4)</span><input type="password" id="n1" autocomplete="new-password"></label>
    <label class="campo"><span>Repite la contraseña</span><input type="password" id="n2" autocomplete="new-password"></label>
    <button class="btn ancho" id="cambiar">Cambiar contraseña</button>
    <p id="err" style="color:#C62828"></p>`, { atras: vistaEntrar });
  $('#pedir').onclick = async () => {
    const tel = digitos($('#tel').value);
    try {
      await servidor('/v1/cuenta/olvide', { telefono: tel });
      aviso('Listo. Cuando te llegue el código por WhatsApp, escríbelo aquí.', 5000);
    } catch (e) { $('#err').textContent = e.message; }
  };
  $('#cambiar').onclick = async () => {
    const tel = digitos($('#tel').value), cod = $('#cod').value.trim(), n1 = $('#n1').value;
    const err = $('#err'); err.textContent = '';
    if (n1.length < 4) { err.textContent = 'La contraseña debe tener al menos 4 caracteres'; return; }
    if (n1 !== $('#n2').value) { err.textContent = 'Las contraseñas no son iguales'; return; }
    try {
      await servidor('/v1/cuenta/restablecer', { telefono: tel, codigo: cod, clave: n1 });
      aviso('Contraseña cambiada. Ya puedes entrar.'); vistaEntrar();
    } catch (e) { err.textContent = e.message; }
  };
}

// ---- Inicio ----
function inicio() {
  const p = Perfil.get(); if (!p) return vistaEntrar();
  const est = estadoLicencia(p);
  let cuerpo = '';
  if (est !== 'ok') cuerpo += `<div class="tarjeta" style="border-color:#E65100"><h3>${est === 'vencida' ? 'Tu licencia venció' : est === 'revocada' ? 'Tu cuenta está desactivada' : 'Tu solicitud está en espera'}</h3><p class="gris">${est === 'sin' ? 'Cuando te autoricen se abren todas las herramientas. ' : ''}Por ahora solo puedes ver tus archivos y abrir PDF.</p><button class="btn borde ancho" id="revisar">Ya me activaron: revisar</button></div>`;
  cuerpo += '<div class="rejilla">' + HERRAMIENTAS.map(([id, ic, color, t, d, fn]) => {
    const libre = est === 'ok' || id === 'VER' || id === 'MIS_ARCHIVOS';
    const pronto = !fn;
    return `<div class="herr2 ${!libre || pronto ? 'apagada' : ''}" data-h="${id}"><div class="ic" style="background:${color}">${ic}</div><b>${t}</b><span>${pronto ? 'Pronto en iPhone · úsala en Android o Windows' : !libre ? 'Necesita licencia' : d}</span></div>`;
  }).join('') + '</div>';
  cuerpo += `<p class="gris" style="text-align:center;margin-top:24px">${esc(p.nombre || p.telefono)} · <a href="#" id="cuenta" style="color:var(--verde)">Mi cuenta</a><br>PDF Fácil para iPhone · ${VERSION_WEB}</p>`;
  pantalla('PDF Fácil', cuerpo);
  app.querySelectorAll('[data-h]').forEach(el => el.onclick = () => {
    const h = HERRAMIENTAS.find(x => x[0] === el.dataset.h);
    if (!h[5]) return aviso('Esta herramienta todavía no está en iPhone. Úsala en Android o Windows.');
    if (el.classList.contains('apagada')) return aviso('Necesitas tu licencia activa');
    h[5]();
  });
  $('#cuenta').onclick = e => { e.preventDefault(); vistaCuenta(); };
  if ($('#revisar')) $('#revisar').onclick = async () => { await refrescarCuenta(); if (!Perfil.get()) return vistaEntrar(); estadoLicencia(Perfil.get()) === 'ok' ? (aviso('¡Listo! Ya tienes tu licencia'), inicio()) : aviso('Todavía no te activan'); };
}
function vistaCuenta() {
  const p = Perfil.get(); const est = estadoLicencia(p);
  pantalla('Mi cuenta', `
    <div class="tarjeta"><h3>${esc(p.nombre || 'Sin nombre')}</h3>
    <p class="gris" style="margin:4px 0">WhatsApp: ${esc(p.telefono)}<br>Dependencia: ${esc(p.dependencia || '—')}<br>Correo: ${esc(p.correo || '—')}</p>
    <p style="margin:8px 0 0">Licencia: <b>${est === 'ok' ? (p.vence === 0 ? 'permanente' : 'vigente hasta el ' + fechaDeDia(p.vence)) : est === 'vencida' ? 'vencida' : est === 'revocada' ? 'desactivada' : 'sin licencia'}</b></p></div>
    <p class="gris">Para cambiar tu nombre o contraseña, hazlo desde tu celular Android o Windows en «Mi cuenta».</p>
    <button class="btn borde ancho" id="salir">Cerrar sesión</button>
    <p class="gris" style="margin-top:10px">Tus archivos y plantillas se quedan guardados en este iPhone para cuando vuelvas a entrar.</p>
    <button class="btn borde ancho" id="borrarCuenta" style="color:#C62828;border-color:#C62828;margin-top:18px">Borrar mi cuenta</button>
    <p class="gris" style="font-size:12px">Se borran tu cuenta, los equipos activados con tu número y tu ficha para compartir archivos. Las licencias ligadas a tu número se desactivan y no se pueden recuperar.</p>${LEGAL}`, { atras: inicio });
  $('#salir').onclick = () => { Perfil.borrar(); vistaEntrar(); };
  $('#borrarCuenta').onclick = async () => {
    if (!confirm('¿Borrar tu cuenta para siempre? Tus licencias ligadas a este número se desactivan y no se pueden recuperar.')) return;
    const b = $('#borrarCuenta'); b.disabled = true; b.textContent = 'Borrando…';
    try { await servidor('/v1/cuenta/borrar', { telefono: p.telefono, sesion: p.sesion }); Perfil.borrar(); aviso('Tu cuenta se borró'); vistaEntrar(); }
    catch (e) { aviso(e.message); b.disabled = false; b.textContent = 'Borrar mi cuenta'; }
  };
}
async function verPdf() {
  const [f] = await elegirArchivo('application/pdf,.pdf,.docx,.xlsx,.pptx,.txt,image/*'); if (!f) return;
  await guardarArchivo(f.name, 'Abiertos', f);
  abrirBlob(f, f.name);
}

// ---- Mis archivos ----
const tipoColor = e => ({ pdf: '#C62828', docx: '#2B579A', xlsx: '#1D6F42', pptx: '#D24726', zip: '#795548', txt: '#607D8B' })[e] || '#546E7A';
async function vistaArchivos(ruta) {
  const todos = (await DB.todos('archivos')).filter(a => a.dueno === base());
  const sub = new Set(), aqui = [];
  for (const a of todos) {
    if (a.carpeta === ruta) aqui.push(a);
    else if (ruta === '' || a.carpeta.startsWith(ruta + '/')) { const resto = ruta ? a.carpeta.slice(ruta.length + 1) : a.carpeta; if (resto) sub.add(resto.split('/')[0]); }
  }
  const partes = ruta ? ruta.split('/') : [];
  const migas = `<div class="ruta"><a href="#" data-r="">Mis archivos</a>${partes.map((p, i) => ` › <a href="#" data-r="${esc(partes.slice(0, i + 1).join('/'))}">${esc(p)}</a>`).join('')}</div>`;
  let h = migas + `<div class="fila" style="margin-bottom:14px"><button class="btn borde" id="agregar">+ Agregar archivo</button></div>`;
  [...sub].sort().reverse().forEach(c => { h += `<div class="tarjeta renglon" data-c="${esc(c)}"><div class="archivo"><div class="ic" style="background:#FFB300">📁</div></div><div class="crece"><b>${esc(c)}</b></div><span class="gris">›</span></div>`; });
  aqui.sort((a, b) => b.fecha - a.fecha).forEach(a => {
    const e = extDe(a.nombre);
    h += `<div class="tarjeta renglon archivo" data-a="${a.id}"><div class="ic" style="background:${tipoColor(e)}">${esc(e.toUpperCase().slice(0, 4))}</div><div class="crece"><b>${esc(a.nombre)}</b><span class="gris">${fechaCorta(a.fecha)}</span></div><span class="gris">⋯</span></div>`;
  });
  if (!sub.size && !aqui.length) h += '<p class="gris">Esta carpeta está vacía.</p>';
  pantalla(ruta ? partes[partes.length - 1] : 'Mis archivos', h, { atras: () => ruta ? vistaArchivos(partes.slice(0, -1).join('/')) : inicio() });
  app.querySelectorAll('[data-r]').forEach(el => el.onclick = e => { e.preventDefault(); vistaArchivos(el.dataset.r); });
  app.querySelectorAll('[data-c]').forEach(el => el.onclick = () => vistaArchivos(ruta ? ruta + '/' + el.dataset.c : el.dataset.c));
  app.querySelectorAll('[data-a]').forEach(el => el.onclick = () => {
    const a = aqui.find(x => x.id === el.dataset.a);
    const m = modal(`<h2 style="word-break:break-word">${esc(a.nombre)}</h2><p class="gris">${esc(a.carpeta || 'Mis archivos')} · ${fechaCorta(a.fecha)}</p>
      <button class="btn ancho" id="ab">Abrir</button><div style="height:10px"></div>
      <button class="btn borde ancho" id="co">Compartir (WhatsApp, correo, Archivos…)</button><div style="height:10px"></div>
      <button class="btn borde ancho" id="bo" style="color:#C62828;border-color:#C62828">Borrar</button>`);
    $('#ab', m).onclick = () => { m.remove(); abrirBlob(a.blob, a.nombre); };
    $('#co', m).onclick = () => { m.remove(); compartirBlob(a.blob, a.nombre); };
    $('#bo', m).onclick = async () => { if (!confirm('¿Borrar «' + a.nombre + '» de este iPhone?')) return; m.remove(); await DB.quitar('archivos', a.id); vistaArchivos(ruta); };
  });
  $('#agregar').onclick = async () => { const fs = await elegirArchivo('*/*', true); for (const f of fs) await guardarArchivo(f.name, ruta, f); if (fs.length) vistaArchivos(ruta); };
}

// ---- Contratos: lista ----
const misPlantillas = async () => (await DB.todos('plantillas')).filter(p => p.dueno === base()).sort((a, b) => b.fecha - a.fecha);
async function vistaContratos() {
  const lista = await misPlantillas();
  let h = `<details class="tarjeta suave"><summary>¿Cómo funciona?</summary>
    <p>1. Sube tu contrato (Word .docx, Excel .xlsx, PowerPoint .pptx o .txt) o importa una plantilla que te compartieron (.zip).</p>
    <p>2. Deja el dedo sobre cada dato que cambia, selecciónalo y toca «Marcar como campo». Ponle nombre: es un campo.</p>
    <p>3. Guarda la plantilla. Cada vez solo llenas los campos y se crea el documento nuevo, con su número consecutivo.</p>
    <p>4. Comparte la plantilla (.zip); sirve en iPhone, Android y Windows, y el consecutivo sigue.</p></details>
    <div class="fila" style="margin-bottom:16px"><button class="btn" id="nueva">+ Nueva plantilla</button><button class="btn borde" id="importar">Importar plantilla</button></div>
    <h3>Mis plantillas</h3>`;
  if (!lista.length) h += '<p class="gris">Todavía no tienes plantillas.</p>';
  lista.forEach(p => {
    h += `<div class="tarjeta"><div class="renglon"><div class="num" style="font-size:11px">${esc(p.ext.toUpperCase())}</div><div class="crece"><b>${esc(p.nombre)}</b><span class="gris">${p.campos.length ? p.campos.length + ' campo(s): ' + esc(p.campos.map(c => c.etiqueta).join(', ')) : 'Sin campos todavía'}</span></div></div>
      <div class="fila" style="margin-top:12px">${p.ext === 'pdf' ? '' : `<button class="btn" data-ll="${p.id}">Llenar</button><button class="btn borde" data-ma="${p.id}">Cambiar campos</button>`}${p.ext === 'pdf' || !p.campos.length ? '' : `<button class="btn borde" data-qr="${p.id}">QR clientes</button>`}<button class="btn borde" data-co="${p.id}">Compartir</button><button class="btn borde" data-bo="${p.id}" style="flex:0 0 auto;color:#C62828;border-color:#C62828">🗑</button></div>
      ${p.ext === 'pdf' ? '<p class="gris" style="margin:8px 0 0">Las plantillas de PDF todavía no se pueden llenar en iPhone; úsala en Android o Windows.</p>' : ''}</div>`;
  });
  pantalla('Llenar contratos', h, { atras: inicio });
  $('#nueva').onclick = async () => {
    const [f] = await elegirArchivo('.docx,.xlsx,.pptx,.txt'); if (!f) return;
    const ext = extDe(f.name);
    if (!['docx', 'xlsx', 'pptx', 'txt'].includes(ext)) return aviso('En iPhone se pueden usar Word .docx, Excel .xlsx, PowerPoint .pptx y .txt');
    const p = { id: Date.now().toString(36), nombre: f.name.replace(/\.[^.]+$/, ''), ext, campos: [], fecha: Date.now(), uid: '', original: new Blob([await f.arrayBuffer()], { type: MIME[ext] }), dueno: base() };
    await DB.poner('plantillas', p); vistaMarcar(p);
  };
  $('#importar').onclick = async () => {
    const [f] = await elegirArchivo('.zip,application/zip'); if (!f) return;
    try { const p = await desempaquetar(f); await DB.poner('plantillas', p); aviso('Plantilla «' + p.nombre + '» lista para llenar'); vistaContratos(); } catch (e) { aviso(e.message); }
  };
  const por = id => lista.find(p => p.id === id);
  app.querySelectorAll('[data-ll]').forEach(b => b.onclick = () => { const p = por(b.dataset.ll); p.campos.length ? vistaLlenar(p) : vistaMarcar(p); });
  app.querySelectorAll('[data-ma]').forEach(b => b.onclick = () => vistaMarcar(por(b.dataset.ma)));
  app.querySelectorAll('[data-co]').forEach(b => b.onclick = async () => { const p = await asegurarUid(por(b.dataset.co)); compartirBlob(await empaquetar(p), 'Plantilla ' + limpiarNombre(p.nombre) + '.zip'); });
  app.querySelectorAll('[data-qr]').forEach(b => b.onclick = () => qrClientes(por(b.dataset.qr)));
  app.querySelectorAll('[data-bo]').forEach(b => b.onclick = async () => {
    const p = por(b.dataset.bo);
    if (confirm(`¿Borrar la plantilla «${p.nombre}»? Los documentos que ya llenaste no se borran.`)) { await DB.quitar('plantillas', p.id); vistaContratos(); }
  });
}
async function asegurarUid(p) { if (!p.uid) { p.uid = uuid(); await DB.poner('plantillas', p); } return p; }

// ---- Contratos: marcar campos ----
async function vistaMarcar(p) {
  let campos = p.campos.map(c => ({ ...c, textos: [...c.textos] }));
  pantalla(p.campos.length ? 'Cambiar campos' : 'Nueva plantilla', `
    <label class="campo"><span>Nombre de la plantilla</span><input type="text" id="nombre" value="${esc(p.nombre)}"></label>
    <div id="lista"></div>
    <p class="gris">Deja el dedo sobre el texto que cambia, ajusta la selección y toca <b>Marcar como campo</b>.</p>
    <div id="vista">${cargando('Abriendo el documento…')}</div>
    <div style="height:14px"></div>
    <button class="btn ancho" id="guardar">Guardar plantilla</button>
    <div class="selbar oculto" id="selbar"><div class="t" id="seltxt"></div><button class="btn" id="marcar" style="min-height:40px;padding:8px 14px">Marcar como campo</button></div>`,
    { atras: vistaContratos });
  const pintarLista = () => {
    $('#lista').innerHTML = `<details ${campos.length <= 3 ? 'open' : ''} style="margin-bottom:10px"><summary style="font-size:18px">Campos (${campos.length})</summary><div style="margin-top:8px">` + (campos.length ? campos.map(c => `<div class="tarjeta renglon" style="padding:10px 12px;margin-bottom:8px"><span class="punto" style="background:${colorCampo(c.n)}"></span><div class="crece"><b>${c.n}. ${esc(c.etiqueta)}</b><span class="gris">«${esc(c.textos.map(solo).join('» · «'))}»</span></div><button class="chip" data-q="${c.n}">Quitar</button></div>`).join('') : '<p class="gris">Todavía no marcas ningún dato.</p>') + '</div></details>';
    $('#lista').querySelectorAll('[data-q]').forEach(b => b.onclick = () => { campos = campos.filter(c => c.n !== +b.dataset.q).map((c, i) => ({ ...c, n: i + 1 })); pintarLista(); resaltar(); });
  };
  const cont = $('#vista');
  try {
    if (p.ext === 'docx') {
      cont.innerHTML = '<div id="vistaDoc"><div id="hojas"></div></div>';
      await docx.renderAsync(p.original, $('#hojas'), null, { inWrapper: true, ignoreLastRenderedPageBreak: true, experimental: true, renderHeaders: true, renderFooters: true, breakPages: true });
      const ajustar = () => { const h = $('#hojas'); if (!h) return; const s = h.querySelector('section.docx'); if (!s) return; h.style.zoom = 1; const z = Math.min(1, ($('#vistaDoc').clientWidth - 12) / s.offsetWidth); h.style.zoom = z; };
      ajustar(); addEventListener('resize', ajustar);
    } else {
      const lineas = await textoDocumento(p.original, p.ext);
      cont.innerHTML = `<div class="textoDoc" id="hojas">${lineas.map(l => `<p>${esc(l) || '&nbsp;'}</p>`).join('')}</div>`;
    }
  } catch (e) { cont.innerHTML = `<p style="color:#C62828">No se pudo abrir el documento: ${esc(e.message)}</p>`; }
  // Colorea lo que ya está marcado (CSS Custom Highlight API)
  function resaltar() {
    if (!window.CSS?.highlights) return;
    CSS.highlights.clear();
    const raiz = $('#hojas'); if (!raiz) return;
    const nodos = []; let todo = '';
    const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { nodos.push({ n: w.currentNode, i: todo.length }); todo += w.currentNode.data; }
    const pos = k => { let lo = 0, hi = nodos.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (nodos[m].i <= k) lo = m; else hi = m - 1; } return nodos[lo]; };
    for (const c of campos) {
      const rs = [];
      for (const t0 of c.textos) {
        const re = patron(solo(t0)); let m;
        while ((m = re.exec(todo))) {
          if (m[0].length && !coincide(t0, todo, m.index, m.index + m[0].length)) continue;
          const a = pos(m.index), b = pos(m.index + m[0].length - 1);
          const r = new Range(); r.setStart(a.n, m.index - a.i); r.setEnd(b.n, m.index + m[0].length - b.i); rs.push(r);
          if (!m[0].length) break;
        }
      }
      if (rs.length) CSS.highlights.set('c' + (((c.n - 1) % 12) + 1), new Highlight(...rs));
    }
  }
  pintarLista(); resaltar();
  let seleccion = '';
  const onSel = () => {
    const s = document.getSelection(); const t = normal(s ? s.toString() : '');
    const dentro = s && s.rangeCount && $('#hojas')?.contains(s.getRangeAt(0).commonAncestorContainer);
    seleccion = dentro ? t : '';
    $('#selbar')?.classList.toggle('oculto', !seleccion);
    if ($('#seltxt')) $('#seltxt').textContent = '«' + seleccion + '»';
  };
  document.addEventListener('selectionchange', onSel);
  $('#marcar').onclick = () => {
    const texto = seleccion; if (!texto) return;
    if (campos.some(c => c.textos.includes(texto))) return aviso('Ese texto ya está marcado');
    const n = campos.length + 1;
    const m = modal(`<h2>¿Qué significa este dato?</h2><p style="color:var(--verdeO);font-weight:600;word-break:break-word">«${esc(texto)}»</p>
      <label class="campo"><span>Campo ${n}</span><input type="text" id="et" placeholder="ej. Nombre, Fecha, Domicilio"></label>
      ${campos.length ? `<p class="gris">O agrégalo a un campo que ya tienes:</p><div>${campos.map(c => `<button class="chip" data-a="${c.n}">${c.n}. ${esc(c.etiqueta)}</button>`).join('')}</div>` : ''}
      <div class="fila" style="margin-top:14px"><button class="btn borde" id="no">Cancelar</button><button class="btn" id="si">Guardar campo</button></div>`);
    setTimeout(() => $('#et', m).focus(), 50);
    $('#no', m).onclick = () => m.remove();
    m.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { campos.find(c => c.n === +b.dataset.a).textos.push(texto); m.remove(); fin(); });
    $('#si', m).onclick = () => { const et = $('#et', m).value.trim() || 'Campo ' + n; campos.push({ n, etiqueta: et, textos: [texto] }); m.remove(); fin(); };
    const fin = () => { document.getSelection().removeAllRanges(); pintarLista(); resaltar(); onSel(); };
  };
  $('#guardar').onclick = async () => {
    if (!campos.length) return aviso('Marca al menos un dato');
    p.nombre = $('#nombre').value.trim() || p.nombre; p.campos = campos;
    await DB.poner('plantillas', p);
    document.removeEventListener('selectionchange', onSel);
    aviso('Plantilla guardada'); vistaContratos();
  };
  $('#atras').addEventListener('click', () => document.removeEventListener('selectionchange', onSel));
}

// ---- Contratos: llenar ----
const Carpetas = {
  lista() { try { return JSON.parse(localStorage.getItem('carpetas_' + base()) || '[]'); } catch { return []; } },
  agregar(n) { const l = this.lista(); if (!l.includes(n)) { l.push(n); localStorage.setItem('carpetas_' + base(), JSON.stringify(l)); } },
};
const carpetaDestino = (carpeta, ms) => carpeta ? `Contratos/${limpiarNombre(carpeta)}/${hoyCarpeta(ms)}` : `Contratos/${hoyCarpeta(ms)}`;

async function vistaLlenar(p0) {
  const p = await asegurarUid(p0);
  const carpetas = Carpetas.lista();
  let h = `<div class="fila" style="margin-bottom:12px"><button class="btn borde" id="reg">📊 Registro</button></div>
    <div class="tarjeta suave" id="sig">${cargando('Buscando el siguiente número…')}</div>
    <div class="tarjeta" id="fol"><b>¿El cliente llenó sus datos con el QR?</b><div class="fila" style="margin-top:8px"><input type="text" id="folio" placeholder="Folio" autocapitalize="characters" style="flex:1"><button class="btn" id="cargarFolio" style="flex:0 0 auto">Cargar</button></div></div>
    <div id="pend"></div>
    <p class="gris">Escribe lo que quieres que diga en cada campo. Si dejas uno vacío, se queda como en el original. Marca ✓ si el dato está correcto o ✗ si está mal.</p>
    <div class="fila" style="margin-bottom:8px"><button class="btn borde" id="todoOk" style="flex:0 0 auto">✓ Todo correcto</button></div>`;
  p.campos.forEach(c => { h += `<div class="campo"><span><span class="punto" style="background:${colorCampo(c.n)}"></span>${c.n}. ${esc(c.etiqueta)}</span>
      <div style="display:flex;gap:6px;align-items:center"><input type="text" data-n="${c.n}" style="flex:1">
      <button class="marca ok" data-ok="${c.n}" title="Correcto">✓</button><button class="marca mal" data-mal="${c.n}" title="Está mal">✗</button></div>
      <input type="text" data-nota="${c.n}" placeholder="¿Qué está mal? (opcional)" style="display:none;margin-top:6px;color:#C62828">
      <small>Antes decía: ${esc(solo(c.textos[0]))}</small></div>`; });
  h += `<div id="pendCaja" class="tarjeta" style="display:none;background:#FFEBEE"><b style="color:#C62828">Hay datos marcados con ✗</b>
      <p class="gris">Déjalo pendiente: se guarda con su folio y cuando el cliente regrese con la papelería correcta lo buscas en «Pendientes» o con el folio y sigues donde te quedaste.</p>
      <input type="text" id="notaGen" placeholder="¿Qué papelería falta? (opcional)" style="width:100%"><div style="height:8px"></div>
      <button class="btn ancho" id="guardarPend" style="background:#E65100">Guardar como pendiente</button></div>
    <p id="faltan" style="color:#E65100;display:none"></p>`;
  h += `<label class="campo"><span>Guardar en</span><select id="carpeta"><option value="">Carpeta del día (Contratos)</option>${carpetas.map(c => `<option>${esc(c)}</option>`).join('')}<option value="__nueva">+ Nueva carpeta…</option></select></label>
    <label class="campo"><span>Nombre del documento</span><input type="text" id="nomdoc" value="${esc(p.nombre)}"><small>Se le pone el número al inicio y se guarda en su propia carpeta, dentro de la del día</small></label>
    <button class="btn borde ancho" id="ticket">🧾 Imprimir para que el cliente revise</button><div style="height:12px"></div>
    <button class="btn ancho" id="crear">Crear documento</button>
    <div id="res" style="margin-top:14px"></div>`;
  pantalla(p.nombre, h, { atras: vistaContratos });
  const ult = localStorage.getItem('ultcarpeta_' + p.id); if (ult && carpetas.includes(ult)) $('#carpeta').value = ult;
  let siguiente = null;
  const buscar = async () => {
    try { const { filas } = await Registro.leer(p.uid); siguiente = filas.reduce((m, f) => Math.max(m, f.no), 0) + 1; $('#sig').innerHTML = `<b># Este será el contrato No. ${siguiente}.</b><div class="gris">El consecutivo y el Excel son los mismos para todos los que usan esta plantilla.</div>`; }
    catch { siguiente = null; $('#sig').innerHTML = '<span class="gris">Sin internet: el contrato se crea, pero no se agrega al registro ni al Excel.</span>'; }
  };
  buscar();
  const valores = () => { const v = {}; app.querySelectorAll('[data-n]').forEach(i => { if (i.value.trim()) v[i.dataset.n] = i.value.trim(); }); return v; };
  $('#carpeta').onchange = () => { if ($('#carpeta').value === '__nueva') { const n = (prompt('Nombre de la carpeta nueva') || '').trim(); if (n) { Carpetas.agregar(limpiarNombre(n)); const o = document.createElement('option'); o.textContent = limpiarNombre(n); $('#carpeta').insertBefore(o, $('#carpeta').lastElementChild); $('#carpeta').value = limpiarNombre(n); } else $('#carpeta').value = ''; } };
  $('#reg').onclick = () => vistaRegistro(p);
  let folioCargado = null, delCliente = null;
  const marcas = {}, notasM = {};
  const pintar = () => {
    p.campos.forEach(c => {
      const m = marcas[c.n]; const bo = app.querySelector(`[data-ok="${c.n}"]`), bm = app.querySelector(`[data-mal="${c.n}"]`), nt = app.querySelector(`[data-nota="${c.n}"]`);
      bo.classList.toggle('on', m === true); bm.classList.toggle('on', m === false);
      nt.style.display = m === false ? '' : 'none'; if (m !== false) nt.value = ''; else nt.value = notasM[c.n] || nt.value;
    });
    const v = valores(); const hayMal = Object.values(marcas).some(x => x === false);
    const sin = p.campos.filter(c => v[c.n] && marcas[c.n] !== true);
    $('#pendCaja').style.display = hayMal ? '' : 'none';
    $('#faltan').style.display = !hayMal && sin.length && Object.keys(v).length ? '' : 'none';
    $('#faltan').textContent = 'Para autorizar, marca ✓ en: ' + sin.map(c => c.etiqueta).join(', ');
    $('#crear').disabled = hayMal || sin.length > 0 || !Object.keys(v).length;
  };
  const limpiarMarcas = () => { for (const k in marcas) delete marcas[k]; for (const k in notasM) delete notasM[k]; $('#notaGen').value = ''; };
  app.querySelectorAll('[data-ok]').forEach(b => b.onclick = () => { const n = b.dataset.ok; if (marcas[n] === true) delete marcas[n]; else { marcas[n] = true; delete notasM[n]; } pintar(); });
  app.querySelectorAll('[data-mal]').forEach(b => b.onclick = () => { const n = b.dataset.mal; if (marcas[n] === false) { delete marcas[n]; delete notasM[n]; } else marcas[n] = false; pintar(); });
  app.querySelectorAll('[data-nota]').forEach(i => i.oninput = () => { notasM[i.dataset.nota] = i.value; });
  app.querySelectorAll('[data-n]').forEach(i => i.addEventListener('input', () => { if (marcas[i.dataset.n] === true) delete marcas[i.dataset.n]; pintar(); }));
  $('#todoOk').onclick = () => { const v = valores(); p.campos.forEach(c => { if (v[c.n]) { marcas[c.n] = true; delete notasM[c.n]; } }); pintar(); };
  const idFol = async f => 'partes/' + await sha1('folio|' + p.uid + '|' + f) + '_fol00';
  const idPend = async () => 'partes/' + await sha1('pendientes|' + p.uid) + '_pen00';
  const leerPend = async () => { try { const d = await fsGet(await idPend()); return d ? JSON.parse(d.fields?.d?.stringValue || '[]') : []; } catch { return []; } };
  const guardarPendLista = async l => fsPatch(await idPend(), { d: S(JSON.stringify(l)) });
  const fh = ms => { const d = new Date(ms), z = n => String(n).padStart(2, '0'); return `${z(d.getDate())}/${z(d.getMonth() + 1)} ${z(d.getHours())}:${z(d.getMinutes())}`; };
  const mostrarPend = async () => {
    const l = (await leerPend()).sort((a, b) => b.fecha - a.fecha);
    $('#pend').innerHTML = !l.length || folioCargado ? '' : `<div class="tarjeta" style="background:#FFF3E0"><b style="color:#E65100">Pendientes (${l.length}) · faltaba papelería</b>
      ${l.slice(0, 20).map(x => `<div class="fila" data-pf="${esc(x.folio)}" style="cursor:pointer;margin-top:8px;align-items:center"><span style="color:#C62828">✗</span><div style="flex:1"><b>Folio ${esc(x.folio)}</b>${x.nombre ? ' · ' + esc(x.nombre) : ''}<div class="gris" style="font-size:12px">${esc(x.nota || 'Sin nota')} · ${fh(x.fecha)}</div></div><span style="color:var(--verde)">Continuar</span></div>`).join('')}</div>`;
    app.querySelectorAll('[data-pf]').forEach(e => e.onclick = () => { if (!$('#folio')) restaurarFol(); $('#folio').value = e.dataset.pf; cargarF(); });
  };
  mostrarPend(); pintar();
  $('#guardarPend').onclick = async () => {
    const b = $('#guardarPend'); b.disabled = true; b.textContent = 'Guardando…';
    try {
      const v = valores(); const ahora = Date.now();
      let fol = folioCargado, orig = delCliente;
      if (!fol) {
        const LET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        for (let k = 0; k < 6 && !fol; k++) {
          const f = Array.from(crypto.getRandomValues(new Uint8Array(6)), x => LET[x % LET.length]).join('');
          const r = await fsPatch(await idFol(f), { d: S(JSON.stringify({ valores: v, fecha: ahora, capturado: true })) }, { pre: 'nuevo' });
          if (r.ok) { fol = f; orig = { folio: f, valores: v, fecha: ahora }; }
        }
        if (!fol) throw new Error('No se pudo crear el folio');
      }
      const nm = {}; for (const k in marcas) nm[k] = marcas[k] ? 'ok' : 'mal';
      const nn = {}; for (const k in notasM) if (notasM[k] && marcas[k] === false) nn[k] = notasM[k];
      const quien = quienRegistra(), nota = $('#notaGen').value.trim();
      const r = await fsPatch(await idFol(fol), { d: S(JSON.stringify({ valores: orig.valores, fecha: orig.fecha, revision: { valores: v, marcas: nm, notas: nn, nota, quien, fecha: ahora } })) });
      if (!r.ok) throw new Error('No se pudo guardar (' + r.status + ')');
      const camNom = p.campos.find(c => /nombre/i.test(c.etiqueta));
      const nombre = (camNom && v[camNom.n]) || Object.values(v)[0] || '';
      const l = (await leerPend()).filter(x => x.folio !== fol); l.push({ folio: fol, nombre, nota: nota || Object.values(nn).join('; '), quien, fecha: ahora });
      await guardarPendLista(l);
      aviso('Quedó pendiente con el folio ' + fol);
      app.querySelectorAll('[data-n]').forEach(i => i.value = ''); limpiarMarcas(); folioCargado = null; delCliente = null;
      restaurarFol(); $('#crear').textContent = 'Crear documento';
      pintar(); mostrarPend();
    } catch (e) { aviso(e.message.includes('fetch') ? 'Sin internet' : e.message); }
    b.disabled = false; b.textContent = 'Guardar como pendiente';
  };
  const folHtml = $('#fol').innerHTML;
  const restaurarFol = () => { $('#fol').innerHTML = folHtml; $('#cargarFolio').onclick = cargarF; };
  const cargarF = async () => {
    const f = $('#folio').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (f.length < 4) return aviso('Escribe el folio que le salió al cliente');
    try {
      const d = await fsGet('partes/' + await sha1('folio|' + p.uid + '|' + f) + '_fol00');
      if (!d) throw new Error('No encontré el folio ' + f + ' en esta plantilla');
      const od = JSON.parse(d.fields?.d?.stringValue || '{}'); const v = od.valores || {};
      if (!Object.keys(v).length) throw new Error('El cliente no llenó ningún dato');
      const rv = od.revision; limpiarMarcas();
      const vv = rv && rv.valores && Object.keys(rv.valores).length ? rv.valores : v;
      app.querySelectorAll('[data-n]').forEach(i => { i.value = vv[i.dataset.n] || ''; });
      if (rv) { for (const k in rv.marcas || {}) marcas[k] = rv.marcas[k] === 'ok'; Object.assign(notasM, rv.notas || {}); $('#notaGen').value = rv.nota || ''; }
      folioCargado = f; delCliente = { folio: f, valores: v, fecha: od.fecha || 0, revision: rv };
      $('#fol').innerHTML = `<b>Datos del folio ${esc(f)} cargados.</b><div class="gris">Marca ✓ si cada dato está bien o ✗ si algo está mal.</div>` + (rv ? `<div style="color:#E65100;margin-top:6px">Quedó pendiente el ${fh(rv.fecha)} (${esc(rv.quien)})${rv.nota ? ': ' + esc(rv.nota) : ''}</div>` : '');
      $('#pend').innerHTML = ''; pintar();
      $('#crear').textContent = 'Autorizar y crear contrato';
    } catch (e) { aviso(e.message.includes('fetch') ? 'Sin internet' : e.message); }
  };
  $('#cargarFolio').onclick = cargarF;
  $('#ticket').onclick = () => dialogoTicket(() => { const v = valores(); return lineasTicket(p.nombre, siguiente, p.campos.map(c => [c.etiqueta, v[c.n] || ''])); });
  $('#crear').onclick = async () => {
    const vals = valores(); if (!Object.keys(vals).length) return aviso('Escribe al menos un dato');
    const b = $('#crear'); b.disabled = true; b.textContent = 'Creando el documento…';
    try {
      const baseNom = limpiarNombre($('#nomdoc').value) || p.nombre; const hoy = Date.now();
      const carpeta = $('#carpeta').value; localStorage.setItem('ultcarpeta_' + p.id, carpeta);
      let fila = null;
      try { fila = await Registro.agregar(p.uid, quienRegistra(), vals, no => `${String(no).padStart(3, '0')} - ${baseNom}.${p.ext}`); } catch { }
      // Cada contrato en su propia carpeta, dentro de la del día
      const destino = carpetaDestino(carpeta, hoy) + '/' + limpiarNombre((fila ? fila.archivo : `${baseNom}.${p.ext}`).replace(/\.[^.]+$/, ''));
      if (fila) try { await Registro.cambiar(p.uid, fila.id, f => ({ ...f, carpeta: destino })); } catch { }
      const cambios = p.campos.flatMap(c => vals[c.n] ? c.textos.map(t => [t, vals[c.n]]) : []);
      const { blob, n } = await llenarDocumento(p.original, p.ext, cambios);
      const a = await guardarArchivo(fila ? fila.archivo : `${baseNom}.${p.ext}`, destino, blob);
      // Dentro de la misma carpeta: lo que mandó el cliente, quién autorizó, fecha y hora y el No.
      try {
        const cl = delCliente && delCliente.folio === folioCargado ? delCliente : null;
        await guardarArchivo('Datos del cliente y autorizacion.pdf', destino, await pdfConstancia({ plantilla: p.nombre, no: fila ? fila.no : null, autorizo: quienRegistra(), fechaAutorizo: Date.now(), folio: cl && cl.folio, fechaCliente: cl && cl.fecha, campos: p.campos, delCliente: cl ? cl.valores : {}, finales: vals, archivo: a.nombre, revisado: true, pendienteAntes: cl && cl.revision ? `${fh(cl.revision.fecha)} (${cl.revision.quien})${cl.revision.nota ? ': ' + cl.revision.nota : ''}` : null }));
      } catch (e) { console.warn(e); }
      if (fila) try { const { filas } = await Registro.leer(p.uid); await guardarArchivo(`Registro - ${limpiarNombre(p.nombre).slice(0, 60)}.xlsx`, 'Contratos/Registros', await excelRegistro(p, filas), true); } catch { }
      app.querySelectorAll('[data-n]').forEach(i => i.value = '');
      if (folioCargado) { fetch(`${DOCS}/partes/${await sha1('folio|' + p.uid + '|' + folioCargado)}_fol00?key=${API_KEY}`, { method: 'DELETE' }).catch(() => { }); const fc = folioCargado; try { const l = await leerPend(); if (l.some(x => x.folio === fc)) await guardarPendLista(l.filter(x => x.folio !== fc)); } catch { } folioCargado = null; delCliente = null; }
      limpiarMarcas(); restaurarFol(); pintar(); mostrarPend();
      $('#res').innerHTML = `<div class="tarjeta listo"><h3>${fila ? `¡Listo! Contrato No. ${fila.no} (${n} cambio(s))` : `¡Listo! Se hicieron ${n} cambio(s).`}</h3>
        ${fila ? '' : '<p style="color:#E65100">Sin internet: no se agregó al registro ni al Excel.</p>'}
        ${n === 0 ? '<p style="color:#C62828">No encontré los datos marcados en el documento. Revisa los campos con «Cambiar campos».</p>' : ''}
        <p class="gris">Quedó en Mis archivos › ${esc(destino.replace(/\//g, ' › '))}</p>
        <div class="fila"><button class="btn" id="rAb">Abrir</button><button class="btn borde" id="rCo">Compartir</button>${fila ? '<button class="btn borde" id="rRe">Ver registro</button>' : ''}</div></div>`;
      $('#rAb').onclick = () => abrirBlob(a.blob, a.nombre);
      $('#rCo').onclick = () => compartirBlob(a.blob, a.nombre);
      if (fila) $('#rRe').onclick = () => vistaRegistro(p);
      $('#res').scrollIntoView({ behavior: 'smooth' });
      buscar();
    } catch (e) { aviso('No se pudo crear: ' + e.message); }
    b.textContent = folioCargado ? 'Autorizar y crear contrato' : 'Crear documento'; pintar();
  };
}

// ---- Contratos: registro y corregir ----
async function vistaRegistro(p) {
  pantalla('Registro · ' + p.nombre, cargando('Leyendo el registro…'), { atras: () => vistaLlenar(p), derecha: '<button id="act" aria-label="Actualizar">⟳</button>' });
  $('#act').onclick = () => vistaRegistro(p);
  let filas;
  try { filas = (await Registro.leer(p.uid)).filas; } catch (e) { $('.contenido').innerHTML = `<p style="color:#C62828">No se pudo leer el registro: ${esc(e.message)}</p>`; return; }
  let h = `<p class="gris">Cada contrato que se crea con esta plantilla queda aquí con su número. Si compartes la plantilla, quien la use sigue con el siguiente número. Toca un contrato para corregirlo.</p>
    <div class="fila" style="margin-bottom:14px"><button class="btn excel" id="xAb" ${filas.length ? '' : 'disabled'}>Abrir Excel</button><button class="btn borde" id="xCo" ${filas.length ? '' : 'disabled'}>Compartir Excel</button></div>`;
  if (!filas.length) h += '<p class="gris">Todavía no se ha creado ningún contrato con esta plantilla.</p>';
  filas.slice().sort((a, b) => b.no - a.no).forEach(f => {
    const tit = p.campos.map(c => f.valores[c.n]).filter(Boolean).slice(0, 2).join(' · ') || f.archivo;
    h += `<div class="tarjeta renglon" data-f="${f.id}"><div class="num">${f.no}</div><div class="crece"><b>${esc(tit)}</b><span class="gris">Hecho por ${esc(f.usuario)} · ${fechaCorta(f.fecha)}${f.corregido > 0 ? ' · corregido' + (f.corrigio ? ' por ' + esc(f.corrigio) : '') : ''}</span></div><span style="color:var(--verde);font-weight:600">Corregir</span></div>`;
  });
  $('.contenido').innerHTML = h;
  const excel = async compartir => { const b = await excelRegistro(p, filas); const a = await guardarArchivo(`Registro - ${limpiarNombre(p.nombre).slice(0, 60)}.xlsx`, 'Contratos/Registros', b, true); compartir ? compartirBlob(a.blob, a.nombre) : abrirBlob(a.blob, a.nombre); };
  $('#xAb').onclick = () => excel(false); $('#xCo').onclick = () => excel(true);
  app.querySelectorAll('[data-f]').forEach(el => el.onclick = () => {
    const f = filas.find(x => x.id === el.dataset.f);
    const m = modal(`<h2>Corregir contrato No. ${f.no}</h2><p class="gris">Cambia lo que estaba mal. Se vuelve a hacer el contrato con el mismo número y nombre, y se actualiza el Excel.</p>
      ${p.campos.map(c => `<label class="campo"><span>${c.n}. ${esc(c.etiqueta)}</span><input type="text" data-c="${c.n}" value="${esc(f.valores[c.n] || '')}"></label>`).join('')}
      <button class="btn borde ancho" id="cT">🧾 Imprimir para que el cliente revise</button>
      <div class="fila" style="margin-top:12px"><button class="btn borde" id="cNo">Cancelar</button><button class="btn" id="cSi">Guardar y rehacer</button></div>`);
    const vals = () => { const v = {}; m.querySelectorAll('[data-c]').forEach(i => { if (i.value.trim()) v[i.dataset.c] = i.value.trim(); }); return v; };
    $('#cNo', m).onclick = () => m.remove();
    $('#cT', m).onclick = () => dialogoTicket(() => { const v = vals(); return lineasTicket(p.nombre, f.no, p.campos.map(c => [c.etiqueta, v[c.n] || ''])); });
    $('#cSi', m).onclick = async () => {
      const nuevos = vals(); const b = $('#cSi', m); b.disabled = true; b.textContent = 'Rehaciendo…';
      try {
        const cambios = p.campos.flatMap(c => nuevos[c.n] ? c.textos.map(t => [t, nuevos[c.n]]) : []);
        const { blob } = await llenarDocumento(p.original, p.ext, cambios);
        const a = await guardarArchivo(f.archivo || `${String(f.no).padStart(3, '0')} - ${p.nombre}.${p.ext}`, f.carpeta || `Contratos/${hoyCarpeta(f.fecha)}`, blob, true);
        await Registro.cambiar(p.uid, f.id, x => ({ ...x, valores: nuevos, corregido: Date.now(), corrigio: quienRegistra() }));
        try { const { filas: fs } = await Registro.leer(p.uid); await guardarArchivo(`Registro - ${limpiarNombre(p.nombre).slice(0, 60)}.xlsx`, 'Contratos/Registros', await excelRegistro(p, fs), true); } catch { }
        m.remove(); aviso(`Contrato No. ${f.no} corregido`); await vistaRegistro(p); abrirBlob(a.blob, a.nombre);
      } catch (e) { aviso('No se pudo corregir: ' + e.message); b.disabled = false; b.textContent = 'Guardar y rehacer'; }
    };
  });
}

// ---------------- Arranque ----------------
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
(async () => {
  if (!window.crypto?.subtle) { app.innerHTML = '<p style="padding:20px">Abre PDF Fácil desde su dirección https:// en Safari.</p>'; return; }
  if (Perfil.get()) {
    inicio(); const antes = estadoLicencia(Perfil.get());
    await refrescarCuenta();
    if (!Perfil.get()) vistaEntrar(); else if (estadoLicencia(Perfil.get()) !== antes && $('.barra h1')?.textContent === 'PDF Fácil') inicio();
  }
  else vistaEntrar();
})();

// ---- QR para que el cliente llene sus datos (le da un folio) ----
async function qrClientes(p0) {
  const p = await asegurarUid(p0);
  const m = modal(`<h2>QR para clientes</h2><p class="gris">El cliente escanea el QR, escribe sus datos y le sale un FOLIO. Tú lo escribes en «Llenar» y se llenan los campos.</p><div id="qrz" style="text-align:center">${cargando('Preparando…')}</div>
    <div class="fila" style="margin-top:12px"><button class="btn" id="qG" disabled>Guardar y compartir</button><button class="btn borde" id="qC">Cerrar</button></div>`);
  $('#qC', m).onclick = () => m.remove();
  try {
    const d = { nombre: p.nombre, de: quienRegistra(), fecha: Date.now(), campos: p.campos.map(c => ({ n: c.n, etiqueta: c.etiqueta })) };
    const r = await fsPatch('partes/' + await sha1('formulario|' + p.uid) + '_frm00', { d: S(JSON.stringify(d)) });
    if (!r.ok) throw new Error('No se pudo publicar (' + r.status + ')');
    await cargarScript('lib/qrcode.js');
    const url = location.href.replace(/[^/]*$/, '') + 'f.html?p=' + p.uid;
    const q = qrcode(0, 'Q'); q.addData(url); q.make();
    const n = q.getModuleCount(), cel = Math.floor(900 / (n + 8)), cv = document.createElement('canvas'); cv.width = cel * (n + 8); cv.height = cv.width + cel * 6;
    const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.fillStyle = '#004D40';
    for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) if (q.isDark(i, k)) x.fillRect((k + 4) * cel, (i + 4) * cel, cel, cel);
    x.font = `bold ${cel * 3}px -apple-system, sans-serif`; x.textAlign = 'center'; x.fillText('Escanea y llena tus datos', cv.width / 2, cv.width + cel * 2.5);
    const blob = await new Promise(ok => cv.toBlob(ok, 'image/png'));
    $('#qrz', m).innerHTML = `<img src="${URL.createObjectURL(blob)}" style="width:80%;max-width:340px">`;
    $('#qG', m).disabled = false;
    $('#qG', m).onclick = async () => { const a = await guardarArchivo(`QR clientes - ${limpiarNombre(p.nombre).slice(0, 50)}.png`, 'Contratos/QR', blob, true); compartirBlob(a.blob, a.nombre); };
  } catch (e) { $('#qrz', m).innerHTML = `<p style="color:#C62828">${esc(e.message.includes('fetch') ? 'Sin internet' : e.message)}</p>`; }
}


// «Datos del cliente y autorización» (igual que en Android y Windows)
async function pdfConstancia(i) {
  const fh = ms => { const d = new Date(ms), z = n => String(n).padStart(2, '0'); return `${z(d.getDate())}/${z(d.getMonth() + 1)}/${d.getFullYear()} a las ${z(d.getHours())}:${z(d.getMinutes())} h`; };
  const L = [];
  L.push(['Datos del cliente y autorización', 1], [i.plantilla, 3], ['', 0]);
  L.push([`Contrato No. ${i.no != null ? String(i.no).padStart(3, '0') : '(sin número: se creó sin internet)'}`, 2], [`Archivo: ${i.archivo}`, 0], ['', 0]);
  L.push(['AUTORIZACIÓN', 2], [`Autorizó: ${i.autorizo || '(sin nombre)'}`, 0], [`Fecha y hora: ${fh(i.fechaAutorizo)}`, 0]);
  if (i.revisado) L.push(['Revisión: todos los datos se marcaron como correctos [OK].', 0]);
  if (i.pendienteAntes) L.push([`Antes quedó pendiente: ${i.pendienteAntes}`, 3]);
  L.push(['', 0]);
  if (i.folio) {
    L.push(['DATOS QUE MANDÓ EL CLIENTE', 2], [`Folio: ${i.folio}` + (i.fechaCliente > 0 ? `   ·   Llenado el ${fh(i.fechaCliente)}` : ''), 3]);
    i.campos.forEach(c => L.push([`${c.etiqueta}: ${i.delCliente[c.n] || '—'}`, 0]));
    const cam = i.campos.filter(c => i.finales[c.n] && (i.finales[c.n] || '') !== (i.delCliente[c.n] || ''));
    if (cam.length) { L.push(['', 0], ['CORREGIDO AL AUTORIZAR', 2]); cam.forEach(c => L.push([`${c.etiqueta}: ${i.finales[c.n]}`, 0])); }
  } else {
    L.push(['DATOS CAPTURADOS', 2], ['Los capturó quien autorizó (sin folio del cliente).', 3]);
    i.campos.forEach(c => L.push([`${c.etiqueta}: ${i.finales[c.n] || '—'}`, 0]));
  }
  const { PDFDocument, StandardFonts, rgb } = await libPdf();
  const doc = await PDFDocument.create();
  const f1 = await doc.embedFont(StandardFonts.Helvetica), f2 = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 612, H = 792, M = 54; let pg = doc.addPage([W, H]), y = H - M;
  const limpio = t => [...t].map(ch => { try { f1.encodeText(ch); return ch; } catch { return '?'; } }).join('');
  for (const [t0, e] of L) {
    const tam = e === 1 ? 18 : e === 2 ? 12.5 : 11, font = e === 1 || e === 2 ? f2 : f1;
    const color = e === 1 || e === 2 ? rgb(0, 0.3, 0.25) : e === 3 ? rgb(0.4, 0.4, 0.4) : rgb(0, 0, 0);
    const t = limpio(t0); const lineas = []; let li = '';
    for (const w of t.split(' ')) { const x = li ? li + ' ' + w : w; if (font.widthOfTextAtSize(x, tam) > W - 2 * M && li) { lineas.push(li); li = w; } else li = x; }
    lineas.push(li);
    if (e === 2) y -= 4;
    for (const l of lineas) { if (y < M + tam) { pg = doc.addPage([W, H]); y = H - M; } pg.drawText(l, { x: M, y, size: tam, font, color }); y -= tam * 1.45; }
  }
  return new Blob([await doc.save()], { type: 'application/pdf' });
}
