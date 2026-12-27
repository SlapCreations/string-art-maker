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
  // médias em janela quadrada de raio r, com custo independente do raio
  function box(a, w, h, r) {
    const t = new Float32Array(a.length), o = new Float32Array(a.length), c = new Float64Array(w);
    for (let y = 0; y < h; y++) { const b = y * w; let s = 0; for (let x = 0; x < min(r, w); x++) s += a[b + x]; for (let x = 0; x < w; x++) { if (x + r < w) s += a[b + x + r]; if (x - r > 0) s -= a[b + x - r - 1]; t[b + x] = s / (min(w - 1, x + r) - max(0, x - r) + 1); } }
    for (let y = 0; y < min(r, h); y++) for (let x = 0; x < w; x++) c[x] += t[y * w + x];
    for (let y = 0; y < h; y++) { if (y + r < h) for (let x = 0; x < w; x++) c[x] += t[(y + r) * w + x]; if (y - r > 0) for (let x = 0; x < w; x++) c[x] -= t[(y - r - 1) * w + x]; const q = min(h - 1, y + r) - max(0, y - r) + 1; for (let x = 0; x < w; x++) o[y * w + x] = c[x] / q; }
    return o;
  }
  function resize(f, w, h, W, H) { const o = new Float32Array(W * H); for (let y = 0; y < H; y++) { const v = min(h - 1, max(0, (y + 0.5) * h / H - 0.5)), j = floorDiv(v, 1), j1 = min(h - 1, j + 1), fv = v - j; for (let x = 0; x < W; x++) { const u = min(w - 1, max(0, (x + 0.5) * w / W - 0.5)), i = floorDiv(u, 1), i1 = min(w - 1, i + 1), fu = u - i; o[y * W + x] = (f[j * w + i] * (1 - fu) + f[j * w + i1] * fu) * (1 - fv) + (f[j1 * w + i] * (1 - fu) + f[j1 * w + i1] * fu) * fv; } } return o; }
  function reduce(rgba, W, H, seeds, dim) { // foto e pistas dos pincéis numa grelha com `dim` células no lado maior
    const s = max(1, max(W, H) / dim), w = max(8, round(W / s)), h = max(8, round(H / s)), n = w * h, C = new Float32Array(3 * n), sd = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const x0 = floorDiv(x * W, w), x1 = max(x0 + 1, floorDiv((x + 1) * W, w)), y0 = floorDiv(y * H, h), y1 = max(y0 + 1, floorDiv((y + 1) * H, h)); let r = 0, g = 0, b = 0, c = 0, k1 = 0, k2 = 0;
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const q = j * W + i; r += rgba[4 * q]; g += rgba[4 * q + 1]; b += rgba[4 * q + 2]; c++; if (seeds) { k1 += seeds[q] === 1; k2 += seeds[q] === 2; } }
      const p = y * w + x; r /= c; g /= c; b /= c; C[3 * p] = 0.6 * (r + g + b) / 3 * 1.4; C[3 * p + 1] = (r - g) * 1.1; C[3 * p + 2] = ((r + g) / 2 - b) * 0.8; if (k1 + k2 > c * 0.25) sd[p] = k1 >= k2 ? 1 : 2;
    }
    const df = (p, q) => (C[3 * p] - C[3 * q]) ** 2 + (C[3 * p + 1] - C[3 * q + 1]) ** 2 + (C[3 * p + 2] - C[3 * q + 2]) ** 2; let beta = 0, bn = 0;
    for (let p = 0; p < n - w; p++) { beta += df(p, p + w); bn++; if ((p + 1) % w) { beta += df(p, p + 1); bn++; } }
    return { w, h, n, C, sd, df, beta: 1 / (2 * beta / bn + 1e-6) };
  }
  const split = a => { const f = [], b = []; for (let p = 0; p < a.length; p++) (a[p] === 1 ? f : a[p] === 0 ? b : []).push(p); return [f, b]; };
  const seeds = (sd, D0, D1) => { for (let p = 0; p < sd.length; p++) if (sd[p]) { D0[p] = sd[p] === 1 ? 1e4 : 0; D1[p] = sd[p] === 1 ? 0 : 1e4; } };
  // 1.º passo: onde está a figura. `bust`: retrato cortado em baixo; senão, figura inteira ao centro
  function coarse(R, bust) {
    const { w, h, n, C, sd, df, beta } = R, pos = new Float32Array(n); let a = new Uint8Array(n);
    for (let p = 0; p < n; p++) {
      const x = (p % w + 0.5) / w, y = (floorDiv(p, w) + 0.5) / h; let e, edge;
      if (bust) { e = ((x - 0.5) / 0.42) ** 2 + (y > 0.55 ? 0 : ((y - 0.55) / 0.5) ** 2); edge = y < 0.05 || (y < 0.62 && (x < 0.05 || x > 0.95)); a[p] = edge ? 0 : e < 0.55 ? 1 : 2; }
      else { e = ((x - 0.5) / 0.46) ** 2 + ((y - 0.52) / 0.52) ** 2; edge = x < 0.03 || x > 0.97 || y < 0.03; a[p] = edge || e > 1.25 ? 0 : ((x - 0.5) / 0.2) ** 2 + ((y - 0.5) / 0.36) ** 2 < 1 ? 1 : 2; }
      pos[p] = min(4, max(-1.2, (e - 0.75) * 2.2)); if (!bust && edge) pos[p] = 1e4; if (sd[p]) a[p] = +(sd[p] === 1);
    }
    if (!bust) { // no meio da imagem também há fundo: o que se parece com as bordas não serve de amostra da figura
      const G = gmm(C, split(a)[1], 6); if (G) { const q = [], v = Float32Array.from({ length: n }, (_, p) => nll(G, C, p)); for (let p = 0; p < n; p++) if (!a[p]) q.push(v[p]); q.sort((x, y) => x - y); const lim = q[floorDiv(q.length * 0.9, 1)] + 1, keep = []; let all = 0; for (let p = 0; p < n; p++) if (a[p] === 1) { all++; if (v[p] > lim || sd[p]) keep.push(p); } if (keep.length > max(60, all * 0.12)) { for (let p = 0; p < n; p++) if (a[p] === 1) a[p] = 2; for (const p of keep) a[p] = 1; } }
    }
    for (let t = 0; t < 5; t++) {
      const [fi, bi] = split(a), F = gmm(C, fi, 6), B = gmm(C, bi, 6); if (!F || !B) break; const D0 = new Float32Array(n), D1 = new Float32Array(n), k = bust ? 1 : [1, 0.7, 0.4, 0.3, 0.3][t];
      for (let p = 0; p < n; p++) { const d = max(-7, min(7, nll(F, C, p) - nll(B, C, p))) + pos[p] * k; if (d > 0) D1[p] = d; else D0[p] = -d; }
      seeds(sd, D0, D1); const o = mincut(w, h, D0, D1, (p, q, di) => (di ? 0.707 : 1) * (1 + 22 * exp(-beta * df(p, q)))); let ch = 0; for (let p = 0; p < n; p++) ch += o[p] !== a[p]; a = o; if (ch < n * 0.0005) break;
    }
    let s = 0, c = 0, ar = 0; // um bom recorte segue contornos que existem na foto
    for (let p = 0; p < n; p++) { ar += a[p]; if ((p + 1) % w && a[p] !== a[p + 1]) { s += 1 - exp(-beta * df(p, p + 1)); c++; } if (p < n - w && a[p] !== a[p + w]) { s += 1 - exp(-beta * df(p, p + w)); c++; } }
    return { a, score: ar < n * 0.02 || ar > n * 0.97 || !c ? 0 : s / c };
  }
  function tidy(a, sd, w, h, body, hole) { const n = w * h, L = labels(a, w, h), big = max(...L.area); for (let p = 0; p < n; p++) if (a[p] && L.area[L.l[p]] < big * body && sd[p] !== 1) a[p] = 0; const inv = Uint8Array.from(a, v => v ? 0 : 1), I = labels(inv, w, h); for (let p = 0; p < n; p++) if (inv[p] && I.area[I.l[p]] < n * hole && sd[p] !== 2) a[p] = 1; }
  // 2.º passo: volta a decidir só junto ao contorno, com as cores que existem ali perto
  function refine(R, a, band, win) { const near = box(Float32Array.from(a), R.w, R.h, band); return decide(R, a, Uint8Array.from(near, v => v > 0.999 ? 1 : v < 0.001 ? 0 : 2), win, 0); }
  // T: 1 figura, 0 fundo, 2 por decidir; `keep` puxa para o que já lá estava
  function decide(R, a, T, win, keep) {
    const { w, h, n, C, sd, df, beta } = R, [fi, bi] = split(T); if (fi.length < 50 || bi.length < 50) return a;
    const model = (idx, v) => {
      const G = gmm(C, idx, 7), J = G.map(() => new Float32Array(n)), P = new Float32Array(G.length), g = new Float32Array(G.length), one = (q, c) => exp(-0.5 * ((C[3 * q] - c.c[0]) ** 2 / c.v[0] + (C[3 * q + 1] - c.c[1]) ** 2 / c.v[1] + (C[3 * q + 2] - c.c[2]) ** 2 / c.v[2])) / sqrt(c.v[0] * c.v[1] * c.v[2]);
      for (let p = 0; p < n; p++) if (T[p] === v) { let b = -1, bi = 0; for (let k = 0; k < G.length; k++) { const e = one(p, G[k]); if (e > b) { b = e; bi = k; } } J[bi][p] = 1; P[bi]++; }
      const Q = J.map(j => box(j, w, h, win)); return p => { let s = 1e-9, t = 0; for (let k = 0; k < g.length; k++) s += g[k] = Q[k][p]; for (let k = 0; k < g.length; k++) t += (0.12 * P[k] / idx.length + 0.88 * g[k] / s) * one(p, G[k]); return -log(t + 1e-9); };
    }, F = model(fi, 1), B = model(bi, 0), D0 = new Float32Array(n), D1 = new Float32Array(n);
    for (let p = 0; p < n; p++) { if (T[p] === 1) D0[p] = 60; else if (!T[p]) D1[p] = 60; else { const d = max(-7, min(7, F(p) - B(p))) + (a[p] ? -1 : 1) * (keep && keep[p]); if (d > 0) D1[p] = d; else D0[p] = -d; } }
    seeds(sd, D0, D1); return mincut(w, h, D0, D1, (p, q, di) => T[p] !== 2 && T[p] === T[q] ? 0 : (di ? 0.707 : 1) * (0.6 + 9 * exp(-beta * df(p, q))));
  }
  // 3.º passo: que parte de cada píxel do contorno é figura (0..1), para a linha cair entre píxeis e não aos degraus
  function matte(rgba, m, w, h, r) {
    const n = w * h, near = box(m, w, h, r), S = [new Float32Array(n), new Float32Array(n)], o = Float32Array.from(m), sm = blur(m, w, h, max(0.7, r * 0.45)), R = r * 2 + 2, acc = [];
    for (let p = 0; p < n; p++) if (near[p] > 0.999) S[1][p] = 1; else if (near[p] < 0.001) S[0][p] = 1;
    const cnt = S.map(s => box(s, w, h, R)); for (let c = 0; c < 3; c++) for (let k = 0; k < 2; k++) { const t = new Float32Array(n), u = new Float32Array(n); for (let p = 0; p < n; p++) if (S[k][p]) { const v = rgba[4 * p + c]; t[p] = v; u[p] = v * v; } acc.push([box(t, w, h, R), box(u, w, h, R)]); }
    for (let p = 0; p < n; p++) if (!S[0][p] && !S[1][p]) {
      let a = 0, d2 = 0, v2 = 0; if (cnt[0][p] > 1e-3 && cnt[1][p] > 1e-3) for (let c = 0; c < 3; c++) { const [b, bb] = acc[2 * c], [f, ff] = acc[2 * c + 1], B = b[p] / cnt[0][p], F = f[p] / cnt[1][p], d = F - B; a += (rgba[4 * p + c] - B) * d; d2 += d * d; v2 += max(0, bb[p] / cnt[0][p] - B * B) + max(0, ff[p] / cnt[1][p] - F * F); }
      const k = d2 / (d2 + 3 * v2 + 500); a = d2 ? max(0, min(1, a / d2)) : 0; o[p] = k * a + (1 - k) * sm[p];
    }
    return blur(o, w, h, 0.7);
  }
  // pincéis: só muda à volta do que foi pintado, e nas zonas da mesma cor ligadas à pincelada
  function retouch(rgba, W, H, sd, base) {
    const R = reduce(rgba, W, H, sd, 420), { w, h, n, C } = R, hit = Float32Array.from(R.sd, v => v ? 1 : 0), a = Uint8Array.from(resize(base.soft, W, H, w, h), v => v > 0.5 ? 1 : 0), zone = Uint8Array.from(box(hit, w, h, 10), v => v > 1e-6 ? 1 : 0), keep = new Float32Array(n).fill(5);
    for (const k of [1, 2]) {
      const S = []; for (let p = 0; p < n; p++) if (R.sd[p] === k) S.push(p); if (!S.length) continue; const G = gmm(C, S, min(3, S.length)), q = S.map(p => nll(G, C, p)).sort((x, y) => x - y), lim = q[floorDiv(q.length * 0.9, 1)] + 1, seen = new Uint8Array(n), st = S.slice(), old = k === 1 ? 0 : 1, rest = []; for (const p of S) seen[p] = 1;
      for (let p = 0; p < n; p++) if (a[p] === old && !zone[p]) rest.push(p); const O = rest.length ? gmm(C, rest, 6) : null, like = t => { const v = nll(G, C, t); return v < lim && (!O || v + 1 < nll(O, C, t)); }; // parecido com a pincelada e não com o resto
      while (st.length) { const p = st.pop(), x = p % w; zone[p] = 1; keep[p] = 0.3; for (const t of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (t >= 0 && t < n && !seen[t] && a[t] === old && like(t)) { seen[t] = 1; st.push(t); } }
    }
    const T = Uint8Array.from(a, (v, p) => R.sd[p] ? +(R.sd[p] === 1) : zone[p] ? 2 : v), b = decide(R, a, T, 45, keep); for (let p = 0; p < n; p++) if (R.sd[p]) b[p] = +(R.sd[p] === 1); tidy(b, R.sd, w, h, 0.02, 0.0002);
    const diff = new Float32Array(n); for (let p = 0; p < n; p++) diff[p] = a[p] !== b[p] || R.sd[p] ? 1 : 0; const Z = resize(box(diff, w, h, 3), w, h, W, H); return finish(rgba, W, H, sd, b, w, h, [[840, 4]], (soft, p) => Z[p] > 1e-4 ? soft : base.soft[p]);
  }
  function finish(rgba, W, H, sd, a, w, h, steps, mix) {
    for (const [dim, band] of steps) { if (max(w, h) >= max(W, H)) break; const Q = reduce(rgba, W, H, sd, dim); a = Uint8Array.from(resize(Float32Array.from(a), w, h, Q.w, Q.h), v => v > 0.5 ? 1 : 0); ({ w, h } = Q); for (let t = 0; t < (dim < 500 ? 2 : 1); t++) a = refine(Q, a, band, band * 5); tidy(a, Q.sd, w, h, 0.02, 0.0004); }
    const f = Float32Array.from(resize(Float32Array.from(a), w, h, W, H), v => v > 0.5 ? 1 : 0); let soft = matte(rgba, f, W, H, max(2, round(1.6 * max(W, H) / max(w, h)))); if (mix) soft = soft.map(mix); const m = Uint8Array.from(soft, v => v > 0.5 ? 1 : 0); m.soft = soft; return m;
  }
  /* seeds: Uint8Array w*h da análise, 1 = manter, 2 = retirar; base: o recorte automático, sem pistas. Devolve o recorte; .soft traz o contorno fino (0..1) */
  function segment(rgba, W, H, sd, base) {
    if (sd && sd.some(v => v)) return retouch(rgba, W, H, sd, base || segment(rgba, W, H, null)); if (base) return base;
    const R = reduce(rgba, W, H, null, 210), A = coarse(R, true), B = coarse(R, false), a = (B.score > A.score + 0.03 ? B : A).a; tidy(a, R.sd, R.w, R.h, 0.12, 0.004); return finish(rgba, W, H, null, a, R.w, R.h, [[420, 5], [840, 4]]);
  }
  window.Imagem = { blur, labels, segment, matte };
})();
