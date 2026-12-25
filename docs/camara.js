'use strict';
/* INE y documentos de 2 lados: cámara con modo inteligente (igual que DetectorDocumento.kt y CamaraDosLados.kt en Android). */

const Detector = (() => {
  const ANG = 180, SEN = [], COS = [], PROP = [1.294, 1.42, 1.585].map(Math.log), N = 24;
  for (let i = 0; i < ANG; i++) { SEN.push(Math.sin(i * Math.PI / ANG)); COS.push(Math.cos(i * Math.PI / ANG)); }

  function orillas(px, w, h) {
    const n = w * h, gx = new Float32Array(n), gy = new Float32Array(n), mag = new Float32Array(n), c = new Float32Array(n), t = new Float32Array(n);
    for (let canal = 0; canal < 3; canal++) {
      for (let i = 0; i < n; i++) c[i] = px[i * 4 + canal];
      for (let v = 0; v < 2; v++) {
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; t[i] = (c[x > 0 ? i - 1 : i] + 2 * c[i] + c[x < w - 1 ? i + 1 : i]) / 4; }
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; c[i] = (t[y > 0 ? i - w : i] + 2 * t[i] + t[y < h - 1 ? i + w : i]) / 4; }
      }
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const dx = c[i - w + 1] + 2 * c[i + 1] + c[i + w + 1] - c[i - w - 1] - 2 * c[i - 1] - c[i + w - 1];
        const dy = c[i + w - 1] + 2 * c[i + w] + c[i + w + 1] - c[i - w - 1] - 2 * c[i - w] - c[i - w + 1];
        const m = Math.sqrt(dx * dx + dy * dy); if (m > mag[i]) { mag[i] = m; gx[i] = dx; gy[i] = dy; }
      }
    }
    const hist = new Int32Array(256); for (let i = 0; i < n; i++) hist[Math.min(255, mag[i] / 4 | 0)]++;
    let acc = 0, p = 0; while (p < 255 && acc + hist[p] < n * 0.78) acc += hist[p++];
    const umbral = Math.min(90, Math.max(14, p * 4)), fina = new Uint8Array(n);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, m = mag[i]; if (m < umbral) continue;
      const ax = Math.abs(gx[i]), ay = Math.abs(gy[i]), diag = gx[i] * gy[i] > 0 ? w + 1 : w - 1;
      const paso = ax > ay ? (ay < 0.41 * ax ? 1 : diag) : (ax < 0.41 * ay ? w : diag);
      if (m >= mag[i - paso] && m > mag[i + paso]) fina[i] = 1;
    }
    return { w, h, gx, gy, mag, fina, umbral };
  }
  function rectas(o) {
    const diag = Math.floor(Math.hypot(o.w, o.h)) + 2, nr = diag + 1, votos = new Int32Array(ANG * nr);
    for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) {
      const i = y * o.w + x; if (!o.fina[i]) continue;
      const a = Math.trunc(Math.atan2(o.gy[i], o.gx[i]) * 180 / Math.PI);
      for (let d = -7; d <= 7; d++) { const g = ((a + d) % 180 + 180) % 180; votos[g * nr + Math.max(0, Math.min(nr - 1, Math.trunc((x * COS[g] + y * SEN[g] + diag) / 2)))]++; }
    }
    const mejores = acostadas => {
      const minimo = Math.floor((acostadas ? o.w : o.h) / 9), cand = [], sal = [], vistas = [];
      for (let g = 0; g < ANG; g++) { if ((g >= 46 && g <= 134) !== acostadas) continue; for (let k = 0; k < nr; k++) if (votos[g * nr + k] >= minimo) cand.push(g * nr + k); }
      cand.sort((a, b) => votos[b] - votos[a]);
      for (const v of cand) {
        const g = Math.floor(v / nr), r = v % nr * 2 - diag + 1;
        if (vistas.some(([g2, r2]) => { const dg = Math.abs(g - g2); return dg > 90 ? 180 - dg <= 6 && Math.abs(r + r2) <= 8 : dg <= 6 && Math.abs(r - r2) <= 8; })) continue;
        vistas.push([g, r]); sal.push({ c: COS[g], s: SEN[g], r }); if (sal.length === 22) break;
      }
      return sal;
    };
    return [mejores(true), mejores(false)];
  }
  const paralelas = (a, b) => Math.abs(a.c * b.c + a.s * b.s) > 0.93;
  function ordenar(h1, h2, v1, v2, w, h) {
    if (Math.abs(h1.s) < 0.1 || Math.abs(h2.s) < 0.1 || Math.abs(v1.c) < 0.1 || Math.abs(v2.c) < 0.1) return null;
    const y1 = (h1.r - h1.c * w / 2) / h1.s, y2 = (h2.r - h2.c * w / 2) / h2.s, x1 = (v1.r - v1.s * h / 2) / v1.c, x2 = (v2.r - v2.s * h / 2) / v2.c;
    if (Math.abs(y1 - y2) < h * 0.12 || Math.abs(x1 - x2) < w * 0.2) return null;
    return [y1 < y2 ? h1 : h2, x1 < x2 ? v2 : v1, y1 < y2 ? h2 : h1, x1 < x2 ? v1 : v2];
  }
  function esquinas(r, q) {
    for (let i = 0; i < 4; i++) {
      const a = r[(i + 3) % 4], b = r[i], d = a.c * b.s - a.s * b.c; if (Math.abs(d) < 0.3) return false;
      q[i * 2] = (a.r * b.s - b.r * a.s) / d; q[i * 2 + 1] = (a.c * b.r - b.c * a.r) / d;
    }
    return true;
  }
  function area(q) { let a = 0; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; a += q[i * 2] * q[j * 2 + 1] - q[j * 2] * q[i * 2 + 1]; } return Math.abs(a) / 2; }
  const lado = (q, i) => { const j = (i + 1) % 4; return Math.hypot(q[j * 2] - q[i * 2], q[j * 2 + 1] - q[i * 2 + 1]); };
  function raro(q) { const a = lado(q, 0) + lado(q, 2), b = lado(q, 1) + lado(q, 3), p = Math.log(Math.max(a, b) / Math.min(a, b)); return Math.max(0, Math.min(...PROP.map(x => Math.abs(p - x))) - 0.04); }
  function formaValida(q, w, h) {
    for (let i = 0; i < 4; i++) if (q[i * 2] < 1 || q[i * 2] > w - 2 || q[i * 2 + 1] < 1 || q[i * 2 + 1] > h - 2) return false;
    for (let i = 0; i < 4; i++) {
      const a = (i + 3) % 4, b = (i + 1) % 4, ux = q[a * 2] - q[i * 2], uy = q[a * 2 + 1] - q[i * 2 + 1], vx = q[b * 2] - q[i * 2], vy = q[b * 2 + 1] - q[i * 2 + 1];
      if (Math.abs(ux * vx + uy * vy) > 0.36 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) return false;
    }
    const l = [0, 1, 2, 3].map(i => lado(q, i));
    if (Math.min(l[0], l[2]) < 0.65 * Math.max(l[0], l[2]) || Math.min(l[1], l[3]) < 0.65 * Math.max(l[1], l[3])) return false;
    const a = l[0] + l[2], b = l[1] + l[3], p = Math.max(a, b) / Math.min(a, b); return p >= 1.08 && p <= 2.1;
  }
  const CERCA = [0, 1, -1, 2, -2];
  function puntos(o, rs, q) {
    let suma = 0, peor = 1;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, n = Math.max(12, Math.min(80, lado(q, i) / 2 | 0)), r = rs[i]; let hay = 0, claro = 0;
      for (let k = 0; k < n; k++) {
        const t = 0.07 + 0.86 * k / (n - 1), x = q[i * 2] + (q[j * 2] - q[i * 2]) * t, y = q[i * 2 + 1] + (q[j * 2 + 1] - q[i * 2 + 1]) * t;
        for (const d of CERCA) {
          const xx = x + r.c * d + 0.5 | 0, yy = y + r.s * d + 0.5 | 0; if (xx < 1 || yy < 1 || xx > o.w - 2 || yy > o.h - 2) continue;
          const p = yy * o.w + xx; if (o.mag[p] < o.umbral) continue;
          const dot = o.gx[p] * r.c + o.gy[p] * r.s; if (Math.abs(dot) < 0.88 * o.mag[p]) continue;
          hay++; if (dot > 0) claro++; break;
        }
      }
      const s = hay / n; if (s < 0.55) return 0;
      const v = s * (0.4 + 0.6 * Math.max(claro, hay - claro) / hay); suma += v; peor = Math.min(peor, v);
    }
    return peor < 0.5 || suma < 2.7 ? 0 : suma / 4 + 0.4 * peor;
  }
  function afinar(o, r, q, i) {
    const j = (i + 1) % 4, n = Math.max(2, lado(q, i) | 0), xs = [], ys = [];
    for (let k = 0; k <= n; k++) {
      const t = 0.07 + 0.86 * k / n, x = q[i * 2] + (q[j * 2] - q[i * 2]) * t, y = q[i * 2 + 1] + (q[j * 2 + 1] - q[i * 2 + 1]) * t; let mejor = 0, mx = 0, my = 0;
      for (let d = -3; d <= 3; d++) {
        const xx = x + r.c * d + 0.5 | 0, yy = y + r.s * d + 0.5 | 0; if (xx < 1 || yy < 1 || xx > o.w - 2 || yy > o.h - 2) continue;
        const p = yy * o.w + xx; if (o.fina[p] && o.mag[p] > mejor && Math.abs(o.gx[p] * r.c + o.gy[p] * r.s) > 0.88 * o.mag[p]) { mejor = o.mag[p]; mx = xx; my = yy; }
      }
      if (mejor > 0) { xs.push(mx); ys.push(my); }
    }
    if (xs.length < 10) return r;
    const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length; let sxx = 0, syy = 0, sxy = 0;
    xs.forEach((x, k) => { const a = x - mx, b = ys[k] - my; sxx += a * a; syy += b * b; sxy += a * b; });
    const g = 0.5 * Math.atan2(2 * sxy, sxx - syy) + Math.PI / 2, c = Math.cos(g), s = Math.sin(g);
    return Math.abs(c * r.c + s * r.s) < 0.98 ? r : { c, s, r: mx * c + my * s };
  }
  /** px RGBA. Regresa 8 números de 0 a 1 (arriba-izq, arriba-der, abajo-der, abajo-izq) o null. */
  function buscar(px, w, h) {
    const o = orillas(px, w, h), [hor, ver] = rectas(o), q = new Array(8); let mejor = 0, gana = null;
    for (let i = 0; i < hor.length; i++) for (let j = i + 1; j < hor.length; j++) {
      if (!paralelas(hor[i], hor[j])) continue;
      for (let k = 0; k < ver.length; k++) for (let l = k + 1; l < ver.length; l++) {
        if (!paralelas(ver[k], ver[l])) continue;
        const rs = ordenar(hor[i], hor[j], ver[k], ver[l], w, h); if (!rs || !esquinas(rs, q)) continue;
        const a = area(q) / (w * h); if (a < 0.08 || a > 0.95 || !formaValida(q, w, h)) continue;
        const p = puntos(o, rs, q); if (p <= 0) continue;
        const t = 5 + p + 0.45 * Math.log(a) - 1.4 * raro(q); if (t > mejor) { mejor = t; gana = rs; }
      }
    }
    if (!gana) return null;
    esquinas(gana, q); const f = new Array(8), finas = gana.map((r, i) => afinar(o, r, q, i));
    const fin = esquinas(finas, f) && formaValida(f, w, h) ? f : q;
    return fin.map((v, i) => Math.max(0, Math.min(1, v / (i % 2 ? h - 1 : w - 1))));
  }
  const distancia = (a, b) => { let m = 0; for (let i = 0; i < 4; i++) m = Math.max(m, Math.hypot(a[i * 2] - b[i * 2], a[i * 2 + 1] - b[i * 2 + 1])); return m; };
  /** El documento en miniatura, para saber si ya lo voltearon. */
  function miniatura(px, w, h, q) {
    const f = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let s = 0;
      for (let k = 0; k < 9; k++) {
        const u = 0.04 + 0.92 * (x + (k % 3 + 0.5) / 3) / N, v = 0.04 + 0.92 * (y + ((k / 3 | 0) + 0.5) / 3) / N;
        const a = (1 - u) * (1 - v), b = u * (1 - v), c = u * v, d = (1 - u) * v;
        const xx = Math.min(w - 1, (a * q[0] + b * q[2] + c * q[4] + d * q[6]) * (w - 1) + 0.5 | 0), yy = Math.min(h - 1, (a * q[1] + b * q[3] + c * q[5] + d * q[7]) * (h - 1) + 0.5 | 0), p = (yy * w + xx) * 4;
        s += px[p] * 0.3 + px[p + 1] * 0.59 + px[p + 2] * 0.11;
      }
      f[y * N + x] = s / 9;
    }
    return f;
  }
  /** 1 = el mismo lado (aunque esté girado). */
  function parecido(a, b) {
    let mejor = -1;
    for (let g = 0; g < 4; g++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, c = 0;
      for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
        const x2 = x + dx, y2 = y + dy, u = a[y * N + x];
        const v = b[g === 0 ? y2 * N + x2 : g === 1 ? x2 * N + N - 1 - y2 : g === 2 ? (N - 1 - y2) * N + N - 1 - x2 : (N - 1 - x2) * N + y2];
        sa += u; sb += v; saa += u * u; sbb += v * v; sab += u * v; c++;
      }
      const va = saa - sa * sa / c, vb = sbb - sb * sb / c;
      mejor = Math.max(mejor, va < 1 || vb < 1 ? (va < 1 && vb < 1 ? 1 : 0) : (sab - sa * sb / c) / Math.sqrt(va * vb));
    }
    return mejor;
  }
  return { buscar, distancia, miniatura, parecido, area };
})();

/** Cuenta cuánto lleva quieto el documento; tolera el temblor de la mano. */
class Quietud {
  constructor(falta = 1000) { this.falta = falta; this.reiniciar(); }
  reiniciar() { this.base = this.previo = null; this.desde = this.visto = 0; }
  avance(t) { return Math.max(0, Math.min(1, (t - this.desde) / this.falta)); }
  mirar(q, ahora) {
    const p = this.previo;
    if (!q || !p || Detector.distancia(p, q) > 0.018) {
      if (p && ahora - this.visto <= 300) return Math.min(0.95, this.avance(this.visto));
      this.reiniciar(); if (!q) return 0;
      this.base = q; this.desde = ahora;
    } else if (ahora - this.visto > 600 || Detector.distancia(this.base, q) > 0.035) { this.base = q; this.desde = ahora; }
    this.previo = q; this.visto = ahora; return this.avance(ahora);
  }
}

/** Imagen chica (el lado corto de 240) para buscar el documento. */
function chicaDe(fuente, w, h) {
  const e = 240 / Math.min(w, h), c = chicaDe.c || (chicaDe.c = document.createElement('canvas'));
  c.width = Math.round(w * e); c.height = Math.round(h * e);
  const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'medium'; x.drawImage(fuente, 0, 0, c.width, c.height);
  return { px: x.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
}

/** Endereza y recorta el documento. q: 8 números de 0 a 1. */
function enderezar(lienzo, q, maximo = 1700) {
  const W = lienzo.width, H = lienzo.height, p = q.map((v, i) => v * (i % 2 ? H - 1 : W - 1));
  const l = i => { const j = (i + 1) % 4; return Math.hypot(p[j * 2] - p[i * 2], p[j * 2 + 1] - p[i * 2 + 1]); };
  let w = Math.max(l(0), l(2)), h = Math.max(l(1), l(3)); const e = Math.min(1, maximo / Math.max(w, h)); w = Math.max(10, Math.round(w * e)); h = Math.max(10, Math.round(h * e));
  // Del cuadro (0..1) a las 4 esquinas en perspectiva
  const [x0, y0, x1, y1, x2, y2, x3, y3] = p, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den, k = (dx1 * sy - sx * dy1) / den, a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, d = y1 - y0 + g * y1, f = y3 - y0 + k * y3;
  const src = lienzo.getContext('2d').getImageData(0, 0, W, H).data, r = document.createElement('canvas'); r.width = w; r.height = h;
  const x = r.getContext('2d'), im = x.createImageData(w, h), o = im.data; let i = 0;
  for (let j = 0; j < h; j++) for (let c = 0; c < w; c++, i += 4) {
    const u = (c + 0.5) / w, v = (j + 0.5) / h, z = g * u + k * v + 1;
    const fx = Math.max(0, Math.min(W - 1.001, (a * u + b * v + x0) / z)), fy = Math.max(0, Math.min(H - 1.001, (d * u + f * v + y0) / z)), ix = fx | 0, iy = fy | 0, ax = fx - ix, ay = fy - iy, s = (iy * W + ix) * 4, s2 = s + W * 4;
    for (let n = 0; n < 3; n++) o[i + n] = (src[s + n] * (1 - ax) + src[s + 4 + n] * ax) * (1 - ay) + (src[s2 + n] * (1 - ax) + src[s2 + 4 + n] * ax) * ay;
    o[i + 3] = 255;
  }
  x.putImageData(im, 0, 0); return r;
}
function girarLienzo(c, veces = 1) {
  const r = document.createElement('canvas'), lado = veces % 2; r.width = lado ? c.height : c.width; r.height = lado ? c.width : c.height;
  const x = r.getContext('2d'); x.translate(r.width / 2, r.height / 2); x.rotate(veces * Math.PI / 2); x.drawImage(c, -c.width / 2, -c.height / 2); return r;
}
const lienzoABlob = (c, q = 0.92) => new Promise(ok => c.toBlob(ok, 'image/jpeg', q));
function fotoALienzo(file, maximo = 3000) {
  return new Promise((ok, mal) => {
    const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => { const s = Math.min(1, maximo / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c); };
    im.onerror = () => { URL.revokeObjectURL(u); mal(new Error('No se pudo abrir la foto')); }; im.src = u;
  });
}
/** Recorta solo si encuentra el documento; si no, deja la foto como está. */
function recortarSolo(c) { const m = chicaDe(c, c.width, c.height), q = Detector.buscar(m.px, m.w, m.h); return q ? enderezar(c, q) : c; }

async function abrirCamara(video, ancho = 2560, alto = 1920) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no deja usar la cámara. Abre PDF Fácil desde Safari.');
  let s;
  try { s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: ancho }, height: { ideal: alto } } }); }
  catch (e) { throw new Error(e.name === 'NotAllowedError' ? 'Falta el permiso de la cámara. Ciérrala, vuelve a entrar y toca «Permitir» (o actívalo en Ajustes › Safari › Cámara).' : 'No se pudo abrir la cámara'); }
  video.srcObject = s; video.muted = true; video.setAttribute('playsinline', '');
  try { await video.play(); } catch { }
  return s;
}

/** Toma frente y vuelta solo cuando el documento está quieto. Regresa [frente, vuelta] como lienzos ya recortados, o null si cancelan. */
function camaraInteligente() {
  return new Promise(terminar => {
    const m = document.createElement('div'); m.className = 'camara';
    m.innerHTML = `<div class="cam-barra"><button id="cx" aria-label="Regresar">←</button><b>Modo inteligente</b></div>
      <div class="cam-pasos"><span data-p="0">1. Frente</span><span data-p="1">2. Vuelta</span></div>
      <div class="cam-vista"><video playsinline muted autoplay></video><canvas></canvas><p class="cam-aviso">Abriendo la cámara…</p></div>
      <div class="cam-avance"><i></i></div>
      <div class="cam-botones"><button class="cam-txt oculto" id="cr">↺ Repetir frente</button><button id="ct" class="cam-tomar" aria-label="Tomar la foto" disabled>📷</button><button class="cam-txt oculto" id="cl">🔦 Luz</button></div>`;
    document.body.appendChild(m);
    const video = $('video', m), capa = $('canvas', m), texto = $('.cam-aviso', m), barra = $('.cam-avance i', m), quieto = new Quietud();
    let flujo = null, vivo = true, ocupado = false, esperar = 0, frente = null, cara = null, lugar = null, movio = true, visto = null, vistoEn = 0, ultimo = Date.now(), luz = false;
    const pasos = () => m.querySelectorAll('[data-p]').forEach((e, i) => { e.className = i === 0 && frente ? 'listo' : (i === 0) === !frente ? 'toca' : ''; e.textContent = (i === 0 && frente ? '✓ Frente' : ['1. Frente', '2. Vuelta'][i]); });
    const cerrar = r => { vivo = false; flujo?.getTracks().forEach(t => t.stop()); document.removeEventListener('visibilitychange', volver); m.remove(); terminar(r); };
    const abrir = async () => {
      try {
        const s = await abrirCamara(video); if (!vivo) return s.getTracks().forEach(t => t.stop());
        flujo?.getTracks().forEach(t => t.stop()); flujo = s; $('#ct', m).disabled = false; ultimo = Date.now();
        if (s.getVideoTracks()[0].getCapabilities?.().torch) $('#cl', m).classList.remove('oculto');
      } catch (e) { if (vivo) texto.textContent = e.message; }
    };
    // Al salir y regresar a la app, iPhone apaga la cámara
    const volver = () => { if (!document.hidden && vivo) { quieto.reiniciar(); if (!flujo || flujo.getVideoTracks()[0].readyState === 'ended') abrir(); else video.play().catch(() => { }); } };
    document.addEventListener('visibilitychange', volver);

    const pintar = (q, a) => {
      const W = capa.clientWidth, H = capa.clientHeight, d = window.devicePixelRatio || 1; capa.width = W * d; capa.height = H * d;
      barra.style.width = a * 100 + '%'; if (!q || !video.videoWidth) return;
      const x = capa.getContext('2d'), p = video.videoWidth / video.videoHeight, w = Math.min(W, H * p), h = w / p, x0 = (W - w) / 2, y0 = (H - h) / 2, color = a > 0.15 ? '52,199,89' : '255,193,7';
      x.scale(d, d); x.beginPath(); for (let i = 0; i < 4; i++) x.lineTo(x0 + q[i * 2] * w, y0 + q[i * 2 + 1] * h); x.closePath();
      x.fillStyle = `rgba(${color},${0.1 + 0.25 * a})`; x.fill(); x.lineWidth = 4; x.lineJoin = 'round'; x.strokeStyle = `rgb(${color})`; x.stroke();
    };
    const tomar = async enVivo => {
      if (ocupado || !video.videoWidth) return; ocupado = true;
      try {
        const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight; c.getContext('2d').drawImage(video, 0, 0);
        pintar(enVivo, 1); texto.textContent = 'Foto tomada…'; m.classList.add('flash'); setTimeout(() => m.classList.remove('flash'), 180);
        await espera(60);
        const k = chicaDe(c, c.width, c.height), q0 = Detector.buscar(k.px, k.w, k.h), q = q0 && (!enVivo || Detector.distancia(q0, enVivo) < 0.04) ? q0 : enVivo;
        const foto = q ? enderezar(c, q) : c;
        if (!vivo) return;
        if (frente) return cerrar([frente, foto]);
        frente = foto; cara = q ? Detector.miniatura(k.px, k.w, k.h, q) : null; lugar = q; movio = false; pasos(); $('#cr', m).classList.remove('oculto');
        texto.textContent = '¡Frente listo! Ahora voltea el documento'; pintar(null, 0);
      } catch { aviso('No se pudo tomar la foto. Intenta otra vez.'); }
      quieto.reiniciar(); esperar = Date.now() + 1200; ultimo = esperar; ocupado = false;
    };
    const ciclo = async () => {
      while (vivo) {
        await espera(90);
        if (!vivo) return; if (ocupado || document.hidden || Date.now() < esperar || video.readyState < 2 || !video.videoWidth) continue;
        const k = chicaDe(video, video.videoWidth, video.videoHeight), q = Detector.buscar(k.px, k.w, k.h), t = Date.now(); let a = quieto.mirar(q, t), msj;
        visto = q; vistoEn = t; if (q) ultimo = t;
        if (!movio && (!q || !lugar || Detector.distancia(q, lugar) > 0.06)) movio = true;
        if (!q) msj = t - ultimo > 7000 ? 'No distingo el documento. Ponlo sobre un fondo de otro color o toma la foto con el botón.' : frente ? 'Voltea el documento y pon la VUELTA' : 'Pon el FRENTE del documento, que se vea completo';
        else if (Detector.area(q) < 0.12) { a = 0; quieto.reiniciar(); msj = 'Acércate un poco más'; }
        else if (frente && (!movio || (cara && Detector.parecido(cara, Detector.miniatura(k.px, k.w, k.h, q)) > 0.65))) { a = 0; quieto.reiniciar(); msj = 'Todavía veo el frente. Voltea el documento (si ya lo volteaste, toca el botón)'; }
        else msj = 'Ya lo veo, no lo muevas…';
        texto.textContent = msj; pintar(q, a); if (a >= 1) await tomar(q);
      }
    };
    $('#cx', m).onclick = () => cerrar(null);
    $('#ct', m).onclick = () => tomar(Date.now() - vistoEn < 500 ? visto : null);
    $('#cr', m).onclick = () => { frente = cara = lugar = null; movio = true; quieto.reiniciar(); $('#cr', m).classList.add('oculto'); pasos(); };
    $('#cl', m).onclick = () => { luz = !luz; flujo?.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: luz }] }).catch(() => { }); };
    pasos(); abrir().then(ciclo);
  });
}

// ---------------- INE y documentos de 2 lados ----------------
const TIPOS_DOC = [['INE', 85.6, 54], ['Licencia de manejo', 85.6, 54], ['Credencial o tarjeta', 85.6, 54], ['Pasaporte', 125, 88], ['Hoja', 216, 279]];
function hIne() {
  const f = {}; let tipo = 0;
  const pintar = () => {
    const alguna = f.frente || f.vuelta;
    pantalla('INE y documentos', `<button class="btn ancho" id="int" style="background:#8E1B47;min-height:60px;font-size:17px">✨ Modo inteligente</button>
      <p class="gris" style="margin:8px 2px 14px">Pon el documento frente a la cámara y no lo muevas: la foto se toma sola. Luego lo volteas y se toma la del otro lado.</p>
      <label class="campo"><span>Tipo de documento</span><select id="tipo">${TIPOS_DOC.map((t, i) => `<option value="${i}" ${i === tipo ? 'selected' : ''}>${t[0]}</option>`).join('')}</select></label>
      ${['frente', 'vuelta'].map(k => `<div class="tarjeta"><h3>${k === 'frente' ? 'Frente' : 'Vuelta'}</h3>${f[k] ? `<img src="${f[k].toDataURL('image/jpeg', 0.8)}" style="width:100%;max-height:45vh;object-fit:contain;border-radius:8px">` : '<p class="gris">Sin foto</p>'}<div class="fila" style="margin-top:8px"><button class="btn borde" data-k="${k}">${f[k] ? '📷 Repetir' : '📷 Tomar foto'}</button><button class="btn borde" data-g="${k}">🖼️ Elegir</button>${f[k] ? `<button class="btn borde" data-v="${k}">↻ Girar</button>` : ''}</div></div>`).join('')}
      ${f.frente && f.vuelta ? '<button class="btn borde ancho" id="cambio" style="margin-bottom:12px">⇅ Cambiar de lugar frente y vuelta</button>' : ''}
      <button class="btn ancho" id="ir" ${alguna ? '' : 'disabled'}>Crear PDF</button>`, { atras: inicio });
    const cargar = async (k, file) => { if (!file) return; try { f[k] = recortarSolo(await fotoALienzo(file)); pintar(); } catch (e) { aviso(e.message); } };
    $('#int').onclick = async () => { const r = await camaraInteligente(); if (r) { [f.frente, f.vuelta] = r; pintar(); window.scrollTo(0, 0); } };
    $('#tipo').onchange = e => { tipo = +e.target.value; };
    app.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.capture = 'environment'; i.onchange = () => cargar(b.dataset.k, i.files[0]); i.click(); });
    app.querySelectorAll('[data-g]').forEach(b => b.onclick = async () => cargar(b.dataset.g, (await elegirArchivo('image/*'))[0]));
    app.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { f[b.dataset.v] = girarLienzo(f[b.dataset.v]); pintar(); });
    if ($('#cambio')) $('#cambio').onclick = () => { [f.frente, f.vuelta] = [f.vuelta, f.frente]; pintar(); };
    $('#ir').onclick = () => trabajando($('#ir'), 'Creando…', async () => {
      const [nombre, mw, mh] = TIPOS_DOC[tipo], { PDFDocument } = await libPdf(), d = await PDFDocument.create(), p = d.addPage([612, 792]);
      // Tamaño real; si los dos lados no caben (hoja), se reducen. Parados van lado a lado.
      const parado = mh > mw, W0 = mw * 72 / 25.4, H0 = mh * 72 / 25.4, M = 36, SEP = 28;
      const e = Math.min(1, parado ? Math.min((612 - 2 * M - SEP) / 2 / W0, (792 - 2 * M) / H0) : Math.min((612 - 2 * M) / W0, (792 - 2 * M - SEP) / 2 / H0)), W = W0 * e, H = H0 * e;
      const lados = ['frente', 'vuelta'].filter(k => f[k]), n = lados.length;
      for (let i = 0; i < n; i++) {
        let c = f[lados[i]]; if (parado !== c.height > c.width) c = girarLienzo(c);
        const img = await d.embedJpg(new Uint8Array(await (await lienzoABlob(c)).arrayBuffer())), s = Math.min(W / img.width, H / img.height), w = img.width * s, h = img.height * s;
        const cx = parado && n > 1 ? 306 + (i ? 1 : -1) * (W + SEP) / 2 : 306, cy = !parado && n > 1 ? 396 + (i ? -1 : 1) * (H + SEP) / 2 : 396;
        p.drawImage(img, { x: cx - w / 2, y: cy - h / 2, width: w, height: h });
      }
      await resultado('INE y documentos', [[`${nombre} ${hoyCarpeta(Date.now())}.pdf`, pdfBlob(await d.save())]], hIne);
    });
  };
  pintar();
}
