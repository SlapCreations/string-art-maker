/* Recorte de fotografias (GrabCut) e operações de imagem. Tudo no computador. */
(function () {
  const { max, min, abs, sqrt, exp, log, round, hypot } = Math;
  function blur(a, w, h, s) {
    if (s < 0.3) return Float32Array.from(a);
    const r = max(1, Math.ceil(s * 2.5)), k = []; let q = 0;
    for (let i = -r; i <= r; i++) { const v = exp(-i * i / (2 * s * s)); k.push(v); q += v; }
    const t = new Float32Array(w * h), o = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let i = -r; i <= r; i++) { const X = x + i; v += k[i + r] * a[y * w + (X < 0 ? 0 : X >= w ? w - 1 : X)]; } t[y * w + x] = v / q; }
    for (let y = 0; y < h; y++) for (let i = -r; i <= r; i++) { const Y = y + i, b = (Y < 0 ? 0 : Y >= h ? h - 1 : Y) * w, c = k[i + r] / q; for (let x = 0; x < w; x++) o[y * w + x] += c * t[b + x]; }
    return o;
  }
  function labels(m, w, h) {
    const l = new Int32Array(w * h), st = new Int32Array(w * h), area = [0]; let n = 0;
    for (let s = 0; s < m.length; s++) if (m[s] && !l[s]) {
      let t = 0, a = 0; st[t++] = s; l[s] = ++n;
      while (t) { const p = st[--t], x = p % w, y = (p - x) / w; a++; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const q = Y * w + X; if (m[q] && !l[q]) { l[q] = n; st[t++] = q; } } }
      area.push(a);
    }
    return { l, n, area };
  }
  // ---------- recorte ----------
  function mincut(w, h, D0, D1, V) { // D0 custo de ser fundo, D1 custo de ser pessoa
    const n = w * h, ex = new Float32Array(n), cap = new Float32Array(n * 8), dx = [1, -1, 0, 0, 1, -1, 1, -1], dy = [0, 0, 1, -1, 1, -1, -1, 1], off = dx.map((x, i) => x + dy[i] * w);
    for (let p = 0; p < n; p++) { ex[p] = D0[p] - D1[p]; const x = p % w, y = (p - x) / w; for (let k = 0; k < 8; k++) { const X = x + dx[k], Y = y + dy[k]; if (X >= 0 && Y >= 0 && X < w && Y < h) cap[p * 8 + k] = V(p, p + off[k], k > 3); } }
    const src = Float32Array.from(ex, v => max(0, v)), snk = Float32Array.from(ex, v => max(0, -v)), lev = new Int32Array(n), Q = new Int32Array(n), it = new Uint8Array(n), path = new Int32Array(n), pk = new Uint8Array(n), E = 1e-4;
    for (let ph = 0; ph < 400; ph++) {
      lev.fill(-1); let a = 0, b = 0, found = false;
      for (let p = 0; p < n; p++) if (src[p] > E) { lev[p] = 0; Q[b++] = p; }
      while (a < b) { const p = Q[a++]; if (snk[p] > E) found = true; for (let k = 0; k < 8; k++) if (cap[p * 8 + k] > E) { const q = p + off[k]; if (lev[q] < 0) { lev[q] = lev[p] + 1; Q[b++] = q; } } }
      if (!found) break;
      it.fill(0);
      for (let s = 0; s < n; s++) while (src[s] > E) {
        let p = s, d = 0, ok = false;
        for (;;) {
          if (snk[p] > E) { ok = true; break; }
          let go = false;
          for (; it[p] < 8; it[p]++) { const k = it[p]; if (cap[p * 8 + k] > E && lev[p + off[k]] === lev[p] + 1) { path[d] = p; pk[d++] = k; p += off[k]; go = true; break; } }
          if (!go) { if (!d) break; p = path[--d]; it[p]++; }
        }
        if (!ok) break;
        let f = min(src[s], snk[p]); for (let i = 0; i < d; i++) f = min(f, cap[path[i] * 8 + pk[i]]);
        src[s] -= f; snk[p] -= f; for (let i = 0; i < d; i++) { const c = path[i], k = pk[i]; cap[c * 8 + k] -= f; cap[(c + off[k]) * 8 + (k ^ 1)] += f; }
      }
    }
    return Uint8Array.from(lev, v => v >= 0 ? 1 : 0);
  }
  function gmm(C, idx, K) { // misturas de cor por k-means, covariância diagonal
    const m = []; const st = max(1, floorDiv(idx.length, 3000)), S = idx.filter((_, i) => i % st === 0); if (!S.length) return null;
    m.push(S[S.length >> 1]); const d2 = (p, c) => (C[3 * p] - c[0]) ** 2 + (C[3 * p + 1] - c[1]) ** 2 + (C[3 * p + 2] - c[2]) ** 2;
    let cen = [[C[3 * m[0]], C[3 * m[0] + 1], C[3 * m[0] + 2]]];
    while (cen.length < K) { let b = 0, bi = S[0]; for (const p of S) { const v = min(...cen.map(c => d2(p, c))); if (v > b) { b = v; bi = p; } } cen.push([C[3 * bi], C[3 * bi + 1], C[3 * bi + 2]]); }
    let stt; for (let t = 0; t < 8; t++) { stt = cen.map(() => [0, 0, 0, 0, 0, 0, 0]); for (const p of S) { let b = 1e9, bi = 0; cen.forEach((c, i) => { const v = d2(p, c); if (v < b) { b = v; bi = i; } }); const s = stt[bi]; s[0]++; for (let k = 0; k < 3; k++) { s[1 + k] += C[3 * p + k]; s[4 + k] += C[3 * p + k] ** 2; } } cen = cen.map((c, i) => stt[i][0] ? [1, 2, 3].map(k => stt[i][k] / stt[i][0]) : c); }
    return cen.map((c, i) => { const s = stt[i], n = s[0] || 1, v = [0, 1, 2].map(k => max(s[4 + k] / n - c[k] ** 2, 0) + 12); return { c, v, w: log((s[0] + 1e-3) / S.length) - 0.5 * log(v[0] * v[1] * v[2]) }; });
  }
  const floorDiv = (a, b) => Math.floor(a / b);
  const nll = (G, C, p) => { let s = 0; for (const g of G) s += exp(g.w - 0.5 * ((C[3 * p] - g.c[0]) ** 2 / g.v[0] + (C[3 * p + 1] - g.c[1]) ** 2 / g.v[1] + (C[3 * p + 2] - g.c[2]) ** 2 / g.v[2])); return -log(s + 1e-12); };
  /* seeds: Uint8Array w*h da análise, 1 = manter, 2 = retirar */
  function segment(rgba, W, H, seeds) {
    const s = max(W, H) / 210, w = max(8, round(W / s)), h = max(8, round(H / s)), n = w * h, C = new Float32Array(3 * n), sd = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const x0 = floorDiv(x * W, w), x1 = max(x0 + 1, floorDiv((x + 1) * W, w)), y0 = floorDiv(y * H, h), y1 = max(y0 + 1, floorDiv((y + 1) * H, h)); let r = 0, g = 0, b = 0, c = 0, k1 = 0, k2 = 0;
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const q = j * W + i; r += rgba[4 * q]; g += rgba[4 * q + 1]; b += rgba[4 * q + 2]; c++; if (seeds) { k1 += seeds[q] === 1; k2 += seeds[q] === 2; } }
      const p = y * w + x; r /= c; g /= c; b /= c; C[3 * p] = 0.6 * (r + g + b) / 3 * 1.4; C[3 * p + 1] = (r - g) * 1.1; C[3 * p + 2] = ((r + g) / 2 - b) * 0.8; if (k1 + k2 > c * 0.25) sd[p] = k1 >= k2 ? 1 : 2;
    }
    let beta = 0, bn = 0; const df = (p, q) => (C[3 * p] - C[3 * q]) ** 2 + (C[3 * p + 1] - C[3 * q + 1]) ** 2 + (C[3 * p + 2] - C[3 * q + 2]) ** 2;
    for (let p = 0; p < n - w; p++) { beta += df(p, p + w); bn++; if ((p + 1) % w) { beta += df(p, p + 1); bn++; } } beta = 1 / (2 * beta / bn + 1e-6);
    const pos = new Float32Array(n); let a = new Uint8Array(n);
    for (let p = 0; p < n; p++) { const x = (p % w + 0.5) / w, y = (floorDiv(p, w) + 0.5) / h, e = ((x - 0.5) / 0.42) ** 2 + (y > 0.55 ? 0 : ((y - 0.55) / 0.5) ** 2); pos[p] = min(4, max(-1.2, (e - 0.75) * 2.2)); const edge = y < 0.05 || (y < 0.62 && (x < 0.05 || x > 0.95)); a[p] = sd[p] ? +(sd[p] === 1) : edge ? 0 : e < 0.55 ? 1 : 2; }
    for (let t = 0; t < 4; t++) {
      const fi = [], bi = []; for (let p = 0; p < n; p++) (a[p] === 1 ? fi : a[p] === 0 ? bi : []).push(p);
      const F = gmm(C, fi, 6), B = gmm(C, bi, 6); if (!F || !B) break;
      const D0 = new Float32Array(n), D1 = new Float32Array(n);
      for (let p = 0; p < n; p++) { if (sd[p]) { D0[p] = sd[p] === 1 ? 1e4 : 0; D1[p] = sd[p] === 1 ? 0 : 1e4; continue; } let d = nll(F, C, p) - nll(B, C, p); d = max(-7, min(7, d)) + pos[p]; if (d > 0) D1[p] = d; else D0[p] = -d; }
      a = mincut(w, h, D0, D1, (p, q, di) => (di ? 0.707 : 1) * (1 + 22 * exp(-beta * df(p, q))));
    }
    // só corpos grandes; tapa buracos pequenos
    const L = labels(a, w, h), big = max(...L.area); for (let p = 0; p < n; p++) if (a[p] && L.area[L.l[p]] < big * 0.12 && sd[p] !== 1) a[p] = 0;
    const inv = Uint8Array.from(a, v => v ? 0 : 1), I = labels(inv, w, h); for (let p = 0; p < n; p++) if (inv[p] && I.area[I.l[p]] < n * 0.012 && sd[p] !== 2) a[p] = 1;
    const f = blur(Float32Array.from(a), w, h, 0.9), o = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = min(w - 1, max(0, (x + 0.5) * w / W - 0.5)), v = min(h - 1, max(0, (y + 0.5) * h / H - 0.5)), i = floorDiv(u, 1), j = floorDiv(v, 1), i1 = min(w - 1, i + 1), j1 = min(h - 1, j + 1), fu = u - i, fv = v - j; o[y * W + x] = (f[j * w + i] * (1 - fu) + f[j * w + i1] * fu) * (1 - fv) + (f[j1 * w + i] * (1 - fu) + f[j1 * w + i1] * fu) * fv; }
    return Uint8Array.from(blur(o, W, H, s * 1.3), v => v > 0.5 ? 1 : 0);
  }
  window.Imagem = { blur, labels, segment };
})();
