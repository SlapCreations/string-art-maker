/* Imagem -> desenho recortado e reduzido às cores dos filamentos. */
(function () {
  const { max, min, hypot, cbrt } = Math;
  const lin = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  function lab(r, g, b) { const R = lin[r], G = lin[g], B = lin[b], f = t => t > 0.008856 ? cbrt(t) : 7.787 * t + 16 / 116, x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), y = f(0.2126 * R + 0.7152 * G + 0.0722 * B), z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }
  const toLab = d => { const o = new Float32Array(d.length / 4 * 3); for (let i = 0; i < d.length / 4; i++) { const l = lab(d[4 * i], d[4 * i + 1], d[4 * i + 2]); o[3 * i] = l[0]; o[3 * i + 1] = l[1]; o[3 * i + 2] = l[2]; } return o; };
  // cor do fundo: a mais comum na borda da imagem, e que parte da borda ocupa
  function border(L, w, h) { const B = []; for (let x = 0; x < w; x++) B.push(x, (h - 1) * w + x); for (let y = 0; y < h; y++) B.push(y * w, y * w + w - 1); const H = new Map(); for (const p of B) { const k = [0, 1, 2].map(c => Math.round(L[3 * p + c] / 8)).join(); H.set(k, (H.get(k) || 0) + 1); } const k = [...H].sort((a, b) => b[1] - a[1])[0][0].split(',').map(v => v * 8); let s = [0, 0, 0], n = 0; for (const p of B) if (hypot(L[3 * p] - k[0], L[3 * p + 1] - k[1], L[3 * p + 2] - k[2]) < 9) { for (let c = 0; c < 3; c++) s[c] += L[3 * p + c]; n++; } s = s.map(v => v / (n || 1)); let q = 0; for (const p of B) if (hypot(L[3 * p] - s[0], L[3 * p + 1] - s[1], L[3 * p + 2] - s[2]) < 10) q++; return { c: s, share: q / B.length }; }
  /* A: {w,h,rgba,alpha,lab}. mode: auto|liso|foto|tudo */
  function cut(A, mode, tol, seed) {
    const { w, h, lab: L, alpha } = A, n = w * h; let used = mode, m = new Uint8Array(n), soft = null, clear = 0; for (let i = 0; i < n; i++) if (alpha[i] < 128) clear++;
    const b = border(L, w, h); if (mode === 'auto') used = clear > n * 0.01 ? 'alfa' : b.share > 0.6 ? 'liso' : 'foto';
    if (used === 'tudo') m.fill(1); else if (used === 'alfa') for (let i = 0; i < n; i++) m[i] = alpha[i] >= 128 ? 1 : 0;
    else if (used === 'liso') {
      m.fill(1); const st = [], bg = p => hypot(L[3 * p] - b.c[0], L[3 * p + 1] - b.c[1], L[3 * p + 2] - b.c[2]) < tol || alpha[p] < 128, go = p => { if (m[p] && bg(p)) { m[p] = 0; st.push(p); } };
      for (let x = 0; x < w; x++) { go(x); go((h - 1) * w + x); } for (let y = 0; y < h; y++) { go(y * w); go(y * w + w - 1); }
      while (st.length) { const p = st.pop(), x = p % w; if (x) go(p - 1); if (x < w - 1) go(p + 1); if (p >= w) go(p - w); if (p < n - w) go(p + w); }
    } else { A.auto = A.auto || Imagem.segment(A.rgba, w, h, null); m = Uint8Array.from(A.auto); soft = A.auto.soft.slice(); if (seed.some(v => v)) { m = Imagem.segment(A.rgba, w, h, seed, A.auto); soft = m.soft; } } // pincéis contam como pistas
    // soft: que parte de cada píxel é desenho; é o que dá um contorno fino
    if (used === 'liso') soft = Imagem.matte(A.rgba, m, w, h, 2); else if (!soft) soft = used === 'alfa' ? Float32Array.from(alpha, v => v / 255) : Float32Array.from(m);
    for (let i = 0; i < n; i++) if (seed[i]) soft[i] = m[i] = seed[i] === 1 ? 1 : 0;
    // sujidade solta
    const q = Imagem.labels(m, w, h), big = max(...q.area); for (let i = 0; i < n; i++) if (m[i] && q.area[q.l[i]] < big * 0.0015 && seed[i] !== 1) soft[i] = m[i] = 0;
    return { m, soft, used };
  }
  // k-means em Lab; os píxeis de transição entre cores não contam
  function palette(A, m, K) {
    const { w, h, lab: L, rgba } = A, S = [], st = max(1, Math.floor(Math.sqrt(w * h / 60000))); const D = (p, q) => hypot(L[3 * p] - L[3 * q], L[3 * p + 1] - L[3 * q + 1], L[3 * p + 2] - L[3 * q + 2]);
    for (const lim of [6, 1e9]) { S.length = 0; for (let y = 1; y < h - 1; y += st) for (let x = 1; x < w - 1; x += st) { const p = y * w + x; if (m[p] && D(p - 1, p + 1) < lim && D(p - w, p + w) < lim) S.push(p); } if (S.length > 300) break; }
    if (!S.length) return null;
    const d2 = (p, c) => { const l = (L[3 * p] - c[0]) * 0.8, a = L[3 * p + 1] - c[1], b = L[3 * p + 2] - c[2]; return l * l + a * a + b * b; }, C = p => [L[3 * p], L[3 * p + 1], L[3 * p + 2]];
    // sementes: cores frequentes e diferentes das já escolhidas
    const H = new Map(); for (const p of S) { const k = C(p).map(v => Math.round(v / 10)).join(); const e = H.get(k) || { n: 0, s: [0, 0, 0] }; e.n++; for (let c = 0; c < 3; c++) e.s[c] += L[3 * p + c]; H.set(k, e); } const bins = [...H.values()].map(e => ({ n: e.n, c: e.s.map(v => v / e.n) })), dc = (a, b) => (0.8 * (a[0] - b[0])) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
    const cen = [bins.reduce((a, b) => b.n > a.n ? b : a).c]; while (cen.length < K) { let bv = 0, bc = null; for (const e of bins) { const v = Math.sqrt(e.n) * min(...cen.map(c => dc(e.c, c))); if (v > bv) { bv = v; bc = e.c; } } if (!bc || min(...cen.map(c => dc(bc, c))) < 60) break; cen.push(bc); }
    for (let t = 0; t < 14; t++) { const s = cen.map(() => [0, 0, 0, 0]); for (const p of S) { let b = 1e18, bi = 0; for (let i = 0; i < cen.length; i++) { const v = d2(p, cen[i]); if (v < b) { b = v; bi = i; } } s[bi][3]++; for (let c = 0; c < 3; c++) s[bi][c] += L[3 * p + c]; } cen.forEach((c, i) => { if (s[i][3]) cen[i] = [0, 1, 2].map(k => s[i][k] / s[i][3]); }); }
    const cnt = cen.map(() => 0), rgb = cen.map(() => [0, 0, 0]); for (const p of S) { let b = 1e18, bi = 0; cen.forEach((c, i) => { const v = d2(p, c); if (v < b) { b = v; bi = i; } }); cnt[bi]++; for (let c = 0; c < 3; c++) rgb[bi][c] += rgba[4 * p + c]; }
    return cen.map((c, i) => ({ lab: c, n: cnt[i] / S.length, hex: '#' + rgb[i].map(v => Math.round(v / (cnt[i] || 1)).toString(16).padStart(2, '0')).join('') })).filter(c => c.n > 0.002).sort((a, b) => b.n - a.n);
  }
  function assign(A, m, pal) { const { w, h, lab: L } = A, o = new Int8Array(w * h).fill(-1); for (let p = 0; p < o.length; p++) if (m[p]) { let b = 1e18, bi = 0; for (let i = 0; i < pal.length; i++) { const c = pal[i].lab, l = (L[3 * p] - c[0]) * 0.8, a = L[3 * p + 1] - c[1], q = L[3 * p + 2] - c[2], v = l * l + a * a + q * q; if (v < b) { b = v; bi = i; } } o[p] = bi; } return o; }
  // N filamentos: cores da imagem, garantindo uma clara para as cordas
  function filaments(A, m, N) {
    if (N === 1) { const p = palette(A, m, 4).slice(0, 1); return { pal: p, colors: [p[0].hex], frame: 0, strings: 0 }; }
    let p = palette(A, m, N); if (!p) return null; const li = p.reduce((b, c, i) => c.lab[0] > p[b].lab[0] ? i : b, 0), light = p[li].lab[0] > 78 && hypot(p[li].lab[1], p[li].lab[2]) < 22;
    let s = li; if (!light) { if (p.length === N) p = palette(A, m, N - 1); s = p.length; }
    const colors = p.map(c => c.hex); if (!light) colors.push('#ffffff'); const f = p.findIndex((_, i) => i !== s);
    return { pal: p, colors, frame: f < 0 ? 0 : f, strings: s };
  }
  window.Cores = { toLab, cut, filaments, assign };
})();
