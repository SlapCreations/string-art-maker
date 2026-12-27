/* String art: moldura + desenho + cordas suspensas -> malhas fechadas -> projeto 3MF para a P2S. Medidas em mm, origem ao centro, Y para cima. */
(function () {
  const { max, min, abs, sqrt, round, floor, ceil, hypot, PI, cos, sin, atan2 } = Math, BED = 256, LH = 0.2, NOZ = 0.4;
  const tick = () => new Promise(r => setTimeout(r)), r2 = x => round(x * 100) / 100, lay = x => r2(round(x / LH) * LH);

  // ================= grelha =================
  function edt(m, w, h, wantIdx) { // distância exata ao píxel marcado mais próximo; idx = esse píxel
    const INF = 1e12, n = w * h, N = max(w, h), f = new Float64Array(N), v = new Int32Array(N), z = new Float64Array(N + 1), g = new Float64Array(n), gi = wantIdx ? new Int32Array(n) : null, d = new Float32Array(n), idx = wantIdx ? new Int32Array(n) : null;
    for (let x = 0; x < w; x++) { let last = -1; for (let y = 0; y < h; y++) { const p = y * w + x; if (m[p]) last = y; g[p] = last < 0 ? INF : y - last; if (gi) gi[p] = last; } last = -1; for (let y = h - 1; y >= 0; y--) { const p = y * w + x; if (m[p]) last = y; if (last >= 0 && last - y < g[p]) { g[p] = last - y; if (gi) gi[p] = last; } } }
    for (let y = 0; y < h; y++) {
      const o = y * w; let k = -1;
      for (let x = 0; x < w; x++) { if (g[o + x] >= INF) continue; f[x] = g[o + x] * g[o + x]; let s = -INF; while (k >= 0) { const q = v[k]; s = (f[x] + x * x - f[q] - q * q) / (2 * (x - q)); if (s <= z[k]) { k--; s = -INF; } else break; } v[++k] = x; z[k] = k ? s : -INF; z[k + 1] = INF; }
      if (k < 0) { for (let x = 0; x < w; x++) d[o + x] = 1e9; continue; }
      for (let x = 0, j = 0; x < w; x++) { while (z[j + 1] < x) j++; const q = v[j]; d[o + x] = sqrt((x - q) ** 2 + f[q]); if (idx) idx[o + x] = gi[o + q] * w + q; }
    }
    return { d, idx };
  }
  const not = m => Uint8Array.from(m, v => v ? 0 : 1);
  const dilate = (m, w, h, r) => { const d = edt(m, w, h).d; return Uint8Array.from(d, v => v <= r ? 1 : 0); };
  const erode = (m, w, h, r) => { const d = edt(not(m), w, h).d; return Uint8Array.from(d, v => v > r ? 1 : 0); };
  const open = (m, w, h, r) => { const o = dilate(erode(m, w, h, r), w, h, r); for (let i = 0; i < o.length; i++) o[i] &= m[i]; return o; };
  function thin(m, w, h, maxIt) { // Zhang-Suen, só as passagens precisas para traços finos
    m = Uint8Array.from(m); let L = []; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (m[y * w + x]) L.push(y * w + x);
    for (let ch = true, it = 0; ch && it < maxIt; it++) { ch = false; for (let s = 0; s < 2; s++) { const del = []; for (const p of L) { if (!m[p]) continue; const a = m[p - w], b = m[p - w + 1], c = m[p + 1], d = m[p + w + 1], e = m[p + w], f = m[p + w - 1], g = m[p - 1], i = m[p - w - 1], B = a + b + c + d + e + f + g + i; if (B < 2 || B > 6) continue; const A = (!a && b) + (!b && c) + (!c && d) + (!d && e) + (!e && f) + (!f && g) + (!g && i) + (!i && a); if (A !== 1) continue; if (s ? (a && c && g) || (a && e && g) : (a && c && e) || (c && e && g)) continue; del.push(p); } for (const p of del) m[p] = 0; if (del.length) ch = true; } L = L.filter(p => m[p]); }
    return m;
  }
  // tudo o que for mais fino do que `mm` passa a ter essa largura
  function thicken(m, w, h, r) {
    const inner = edt(not(m), w, h).d, sk = thin(m, w, h, ceil(r) + 3), c = new Uint8Array(m.length); for (let i = 0; i < c.length; i++) c[i] = sk[i] && inner[i] < r + 0.5 ? 1 : 0;
    const d = dilate(c, w, h, r); for (let i = 0; i < d.length; i++) d[i] |= m[i];
    return d;
  }
  function capsule(m, w, h, ax, ay, bx, by, r) { const x0 = max(1, floor(min(ax, bx) - r)), x1 = min(w - 2, ceil(max(ax, bx) + r)), y0 = max(1, floor(min(ay, by) - r)), y1 = min(h - 2, ceil(max(ay, by) + r)), vx = bx - ax, vy = by - ay, q = vx * vx + vy * vy || 1; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const t = max(0, min(1, ((x - ax) * vx + (y - ay) * vy) / q)); if (hypot(x - ax - t * vx, y - ay - t * vy) <= r) m[y * w + x] = 1; } }
  // junta ilhas pelo caminho mais curto; as pequenas e afastadas são retiradas
  function connect(m, w, h, p, bw, smallMM2, farMM) {
    const { l, n, area } = Imagem.labels(m, w, h), bridges = []; if (n < 2) return { bridges, dropped: 0 };
    const { d, idx } = edt(m, w, h, true), E = new Map();
    const test = (a, b) => { const A = l[idx[a]], B = l[idx[b]]; if (A === B) return; const k = A < B ? A * (n + 1) + B : B * (n + 1) + A, i = idx[a], j = idx[b], c = hypot(i % w - j % w, floor(i / w) - floor(j / w)), e = E.get(k); if (!e || c < e.c) E.set(k, { c, i, j, A, B }); };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = y * w + x; if (x + 1 < w) test(q, q + 1); if (y + 1 < h) test(q, q + w); }
    const up = Int32Array.from({ length: n + 1 }, (_, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    let T = []; for (const e of [...E.values()].sort((a, b) => a.c - b.c)) { const a = root(e.A), b = root(e.B); if (a !== b) { up[a] = b; T.push(e); } }
    const big = area.indexOf(max(...area)), gone = new Uint8Array(n + 1); let dropped = 0;
    for (let ch = true; ch;) { ch = false; const deg = new Int32Array(n + 1); T.forEach(e => { deg[e.A]++; deg[e.B]++; }); T = T.filter(e => { const leaf = deg[e.A] === 1 && e.A !== big ? e.A : deg[e.B] === 1 && e.B !== big ? e.B : 0; if (leaf && e.c * p > farMM && area[leaf] * p * p < smallMM2) { gone[leaf] = 1; deg[e.A]--; deg[e.B]--; dropped++; ch = true; return false; } return true; }); }
    for (let i = 0; i < m.length; i++) if (gone[l[i]]) m[i] = 0;
    for (const e of T) { bridges.push({ mm: e.c * p }); capsule(m, w, h, e.i % w, floor(e.i / w), e.j % w, floor(e.j / w), bw / 2 / p); }
    return { bridges, dropped };
  }

  /* desenho: {lab:Int8Array (-1 = vazio, senão cor), soft: Float32Array 0..1 (contorno fino), w, h}. o: {size: maior largura em mm, maxH}. Devolve grelha em mm já imprimível. */
  async function shape(src, o) {
    const { lab, w: w0, h: h0, K } = src; let x0 = w0, x1 = -1, y0 = h0, y1 = -1; for (let y = 0; y < h0; y++) for (let x = 0; x < w0; x++) if (lab[y * w0 + x] >= 0) { x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y); }
    if (x1 < 0) return null; x1++; y1++;
    const W = o.size, s = W / (x1 - x0), H = s * (y1 - y0), p = max(0.12, sqrt(W * H / 1.4e6)), M = 5, w = ceil(W / p) + 2 * M, h = ceil(H / p) + 2 * M, n = w * h;
    // cada cor é reamostrada em separado e ganha a mais forte: contornos limpos mesmo com imagens pequenas
    const best = new Float32Array(n), L = new Int8Array(n).fill(-1), all = new Float32Array(n);
    for (let c = src.soft ? -1 : 0; c < K; c++) {
      let any = c < 0; const f = c < 0 ? src.soft : new Float32Array(w0 * h0); if (c >= 0) for (let i = 0; i < f.length; i++) if (lab[i] === c) { f[i] = 1; any = true; } if (!any) continue;
      const g = Imagem.blur(f, w0, h0, c < 0 ? min(1.2, 0.05 / s) : min(1.2, max(0.5, 0.12 / s))), at = (x, y) => x < 0 || y < 0 || x >= w0 || y >= h0 ? 0 : g[y * w0 + x];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = (x - M + 0.5) * p / s + x0 - 0.5, v = (y - M + 0.5) * p / s + y0 - 0.5, i = floor(u), j = floor(v), a = u - i, b = v - j, t = (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b, q = y * w + x; if (c < 0 || !src.soft) all[q] += t; if (c >= 0 && t > best[q]) { best[q] = t; L[q] = c; } }
      await tick();
    }
    let m = Uint8Array.from(all, v => v > 0.5 ? 1 : 0);
    // fecha fendas e furos que o bico não faz
    { const c = erode(dilate(m, w, h, 0.25 / p), w, h, 0.25 / p); for (let i = 0; i < n; i++) m[i] |= c[i]; const v = not(m), q = Imagem.labels(v, w, h); for (let i = 0; i < n; i++) if (v[i] && q.area[q.l[i]] * p * p < 1.5) m[i] = 1; }
    // traços finos: em vez de desaparecerem, passam a ter a largura mínima que se imprime
    { const q = Imagem.labels(m, w, h); for (let i = 0; i < n; i++) if (m[i] && q.area[q.l[i]] * p * p < 0.25) m[i] = 0; m = thicken(m, w, h, 0.45 / p); const c = erode(dilate(m, w, h, 0.2 / p), w, h, 0.2 / p); for (let i = 0; i < n; i++) m[i] |= c[i]; } await tick();
    m = open(m, w, h, 0.42 / p); await tick();
    const c = connect(m, w, h, p, 3, 12, 6); await tick(); if (!m.some(v => v)) return null;
    // cores: nada mais fino do que uma linha de impressão
    const known = new Uint8Array(n); for (let k = 0; k < K; k++) { const a = new Uint8Array(n); let any = false; for (let i = 0; i < n; i++) if (m[i] && L[i] === k && all[i] > 0.5) { a[i] = 1; any = true; } if (!any) continue; const q = open(a, w, h, 0.2 / p), z = Imagem.labels(q, w, h); for (let i = 0; i < n; i++) if (q[i] && z.area[z.l[i]] * p * p > 0.8) known[i] = 1; }
    if (known.some(v => v)) {
      const { idx } = edt(known, w, h, true), near = new Int8Array(n), lines = []; for (let i = 0; i < n; i++) near[i] = m[i] ? L[idx[i]] : -1;
      // uma linha fina tem a mesma cor dos dois lados e fica, com a largura de um traço do bico; uma orla entre duas cores diferentes não
      for (let k = 0; k < K; k++) { const a = new Uint8Array(n); let any = false; for (let i = 0; i < n; i++) if (m[i] && L[i] === k && !known[i] && all[i] > 0.5) { a[i] = 1; any = true; } if (!any) continue; const z = Imagem.labels(a, w, h), side = Array.from({ length: K }, () => new Int32Array(z.n + 1)); for (let i = 0; i < n; i++) if (a[i]) side[near[i]][z.l[i]]++;
        const ok = new Uint8Array(z.n + 1); let some = false; for (let c = 1; c <= z.n; c++) if (z.area[c] * p * p > 0.12) { let t = 0, b = 0; for (let q = 0; q < K; q++) if (q !== k) { t += side[q][c]; b = max(b, side[q][c]); } if (t && b > 0.9 * t) { ok[c] = 1; some = true; } } if (!some) continue; for (let i = 0; i < n; i++) if (a[i] && !ok[z.l[i]]) a[i] = 0; lines.push({ k, d: thicken(a, w, h, 0.24 / p) }); await tick(); }
      const dark = k => src.pal ? src.pal[k].lab[0] : k; lines.sort((a, b) => dark(b.k) - dark(a.k)); // onde se cruzam ganha a mais escura
      for (const { k, d } of lines) for (let i = 0; i < n; i++) if (d[i]) near[i] = k; for (let i = 0; i < n; i++) L[i] = m[i] ? near[i] : -1;
    } else for (let i = 0; i < n; i++) L[i] = m[i] ? max(0, L[i]) : -1;
    const solid = open(m, w, h, 1.1 / p); // onde uma corda pode ficar bem presa
    let sx = 0, sy = 0, a = 0; for (let i = 0; i < n; i++) if (m[i]) { sx += i % w; sy += floor(i / w); a++; }
    const area = new Float32Array(K); for (let i = 0; i < n; i++) if (m[i]) area[L[i]] += p * p;
    return { m, L, solid, w, h, p, M, W, H, K, area, bridges: c.bridges, dropped: c.dropped, cx: (sx / a - M + 0.5) * p - W / 2, cy: H / 2 - (sy / a - M + 0.5) * p };
  }

  // ================= moldura =================
  function rounded(C, r) { // polígono convexo (anti-horário) aumentado de r, com cantos redondos
    const out = [], n = C.length; for (let i = 0; i < n; i++) { const a = C[(i + n - 1) % n], b = C[i], c = C[(i + 1) % n], t0 = atan2(b[1] - a[1], b[0] - a[0]) - PI / 2; let t1 = atan2(c[1] - b[1], c[0] - b[0]) - PI / 2; while (t1 < t0) t1 += 2 * PI; const k = max(2, ceil((t1 - t0) / (3 * PI / 180))); for (let j = 0; j <= k; j++) { const t = t0 + (t1 - t0) * j / k; out.push([b[0] + r * cos(t), b[1] + r * sin(t)]); } } return out;
  }
  function frame(o) { // {shape,W,H,bar} -> {outer, inner, grow(d)}
    const { W, H, bar } = o; let outer, inner, grow;
    if (o.shape === 'circulo') { const e = d => Array.from({ length: 180 }, (_, i) => [(W / 2 + d) * cos(i * PI / 90), (H / 2 + d) * sin(i * PI / 90)]); outer = e(0); inner = e(-bar); grow = e; }
    else {
      const r = min(W, H) * (o.shape === 'losango' ? 0.055 : 0.05), ri = r * 0.45;
      if (o.shape === 'losango') { const a = W / 2 - r, b = H / 2 - r, q = a * b / hypot(a, b), k = (q + r - bar - ri) / q, C = f => [[a * f, 0], [0, b * f], [-a * f, 0], [0, -b * f]]; outer = rounded(C(1), r); inner = rounded(C(k), ri); grow = d => rounded(C(1), r + d); }
      else { const C = d => { const a = W / 2 - d, b = H / 2 - d; return [[a, -b], [a, b], [-a, b], [-a, -b]]; }; outer = rounded(C(r), r); inner = rounded(C(bar + ri), ri); grow = d => rounded(C(r), r + d); }
    }
    return { outer, inner, grow };
  }
  // primeira interseção do raio (o,d) com um polígono convexo que contém o
  function hit(P, ox, oy, dx, dy) { let best = 1e9; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const ex = P[i][0] - P[j][0], ey = P[i][1] - P[j][1], q = dx * ey - dy * ex; if (abs(q) < 1e-12) continue; const t = ((P[j][0] - ox) * ey - (P[j][1] - oy) * ex) / q, u = ((P[j][0] - ox) * dy - (P[j][1] - oy) * dx) / q; if (t > 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) best = min(best, t); } return best; }
  // pontos ao longo do aro: meio por distância, meio por ângulo, para não se amontoarem nos cantos afastados
  function along(P, n, phase, fx, fy) {
    const Q = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], k = max(1, ceil(hypot(b[0] - a[0], b[1] - a[1]))); for (let j = 0; j < k; j++) Q.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]); }
    const m = Q.length, D = [], G = []; let T = 0; for (let i = 0; i < m; i++) { const a = Q[i], b = Q[(i + 1) % m]; let g = atan2(b[1] - fy, b[0] - fx) - atan2(a[1] - fy, a[0] - fx); while (g > PI) g -= 2 * PI; while (g < -PI) g += 2 * PI; D.push(hypot(b[0] - a[0], b[1] - a[1])); G.push(abs(g)); T += D[i]; }
    const A = G.reduce((x, y) => x + y, 0), S = [0]; for (let i = 0; i < m; i++) S.push(S[i] + 0.5 * D[i] / T + 0.5 * G[i] / A);
    const out = []; for (let k = 0, i = 0; k < n; k++) { const t = (k + phase) / n * S[m]; while (i < m - 1 && S[i + 1] < t) i++; const a = Q[i], b = Q[(i + 1) % m], u = (t - S[i]) / (S[i + 1] - S[i] || 1); out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); } return out;
  }

  // ================= cordas =================
  /* Cada corda é uma linha reta: começa dentro da moldura, atravessa o ar e só acaba dentro do desenho. */
  function levels(o) {
    const hs = o.sl * LH, top = lay(o.td - o.cl * LH - 0.6), z2 = lay(top - hs); let z = [z2];
    if (o.levels === 2) { const z1 = lay(max(1.2, (o.td - hs) * 0.25)); if (z2 - z1 - hs >= 0.8 - 1e-6) z = [z1, z2]; }
    return { z, hs };
  }
  function strings(sh, fr, o) {
    const { z } = levels(o), ox = o.ox || 0, oy = o.oy || 0, fx = sh.cx + ox, fy = sh.cy + oy, out = []; let lost = 0, crowded = 0;
    const px = (x, y) => { const X = floor((x - ox + sh.W / 2) / sh.p + sh.M), Y = floor((sh.H / 2 - (y - oy)) / sh.p + sh.M); return X < 0 || Y < 0 || X >= sh.w || Y >= sh.h ? -1 : Y * sh.w + X; };
    const nl = z.length, per = round(o.n / nl);
    z.forEach((z0, li) => {
      let prev = null, first = null; const L = [];
      for (const P of along(fr.inner, per, 0.5 * li + 0.25, fx, fy)) {
        const D = hypot(P[0] - fx, P[1] - fy), ux = (P[0] - fx) / D, uy = (P[1] - fy) / D; // de dentro para fora
        const bar = hit(fr.outer, fx, fy, ux, uy) - D, out0 = min(bar - 1.2, 9); // fica 1,2 mm antes da face de fora: não se vê
        // da moldura para dentro: primeira zona maciça com pelo menos 2,2 mm
        let t = D, run = 0, enter = -1, end = -1, air = 0, span = 0, st = 0.1;
        for (; t > -D; t -= st) { const q = px(fx + ux * t, fy + uy * t), s = q >= 0 && sh.solid[q]; if (q >= 0 && sh.m[q]) air = 0; else { air += st; span = max(span, air); } if (s) { run += st; if (run >= 2.2 && enter < 0) enter = t + run; if (enter >= 0 && run >= 6) { end = t; break; } } else if (enter >= 0) { end = t + st; break; } else run = 0; }
        if (enter < 0) { lost++; continue; } if (end < -D * 0.98) { lost++; continue; }
        if (enter < 0.5 && end < 0) { /* passa do centro: só aceita se não cruzar as vizinhas */ if (enter < -0.5) { lost++; continue; } }
        L.push({ a: [P[0] + ux * out0, P[1] + uy * out0], b: [fx + ux * end, fy + uy * end], e: [fx + ux * enter, fy + uy * enter], f: P, span, z: z0, li, ux, uy, t0: enter, t1: end, th: atan2(uy, ux) });
      }
      // todas apontam ao mesmo centro: perto dele colam-se. Cada uma acaba onde ainda há folga para as vizinhas;
      // se nem com 2,5 mm de fixação houver folga, sai
      const gap = o.sw + 0.15, ang = (p, q) => { let d = abs(p.th - q.th); return min(d, 2 * PI - d); }, room = (p, q) => gap / max(1e-6, sin(min(PI / 2, ang(p, q)))), keep = [];
      const fits = (p, q) => { const t = room(p, q); return t <= p.t0 - 2.5 && t <= q.t0 - 2.5; };
      for (const s of L) { if (keep.length && !fits(s, keep[keep.length - 1])) { crowded++; continue; } keep.push(s); }
      if (keep.length > 2 && !fits(keep[0], keep[keep.length - 1])) { keep.pop(); crowded++; }
      if (keep.length > 1) keep.forEach((s, i) => { const t = max(s.t1, room(s, keep[(i + 1) % keep.length]), room(s, keep[(i + keep.length - 1) % keep.length])); s.b = [fx + s.ux * t, fy + s.uy * t]; });
      out.push(...keep);
    });
    return { list: out, lost, crowded, z, hs: o.sl * LH };
  }
  // quanto o fio é esticado entre o bico (Ø 0,4) e a peça: 1 = sai com a grossura do bico, sem puxar
  const lineArea = (w, flow) => flow * LH * (w - LH * (1 - PI / 4)), draw_ = (w, flow) => lineArea(w, flow) / (PI * NOZ * NOZ / 4);

  // ================= contornos e malhas =================
  function rdp(P, eps) { const n = P.length; if (n < 8) return P; const keep = new Uint8Array(n); const cut = (a, b) => { const st = [[a, b]]; while (st.length) { const [i, j] = st.pop(), A = P[i], B = P[j % n], vx = B[0] - A[0], vy = B[1] - A[1], q = hypot(vx, vy); let md = eps, mi = -1; for (let k = i + 1; k < j; k++) { const d = q > 1e-9 ? abs((P[k][0] - A[0]) * vy - (P[k][1] - A[1]) * vx) / q : hypot(P[k][0] - A[0], P[k][1] - A[1]); if (d > md) { md = d; mi = k; } } if (mi > 0) { keep[mi] = 1; st.push([i, mi], [mi, j]); } } }; const h = n >> 1; keep[0] = keep[h] = 1; cut(0, h); cut(h, n); return P.filter((_, i) => keep[i]); }
  function outline(m, sh, eps) {
    const { w, h, p, M, W, H } = sh, F = Imagem.blur(m, w, h, 1.1), th = 0.5, nx = new Map(), pt = new Map();
    const key = (x, y, v) => (y * w + x) * 2 + v, V = (x, y, v) => { const k = key(x, y, v); if (!pt.has(k)) { const a = F[y * w + x], b = v ? F[(y + 1) * w + x] : F[y * w + x + 1], t = max(0.02, min(0.98, (th - a) / (b - a))); pt.set(k, [(x + (v ? 0 : t) - M + 0.5) * p - W / 2, H / 2 - (y + (v ? t : 0) - M + 0.5) * p]); } return k; };
    const seg = (a, b) => nx.set(b, a);
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      const a = F[y * w + x] > th, b = F[y * w + x + 1] > th, c = F[(y + 1) * w + x + 1] > th, d = F[(y + 1) * w + x] > th, s = a | b << 1 | c << 2 | d << 3; if (!s || s === 15) continue;
      const T = () => V(x, y, 0), R = () => V(x + 1, y, 1), B = () => V(x, y + 1, 0), L = () => V(x, y, 1);
      switch (s) { // interior sempre à esquerda (com Y para cima)
        case 1: seg(T(), L()); break; case 2: seg(R(), T()); break; case 3: seg(R(), L()); break; case 4: seg(B(), R()); break; case 6: seg(B(), T()); break; case 7: seg(B(), L()); break;
        case 8: seg(L(), B()); break; case 9: seg(T(), B()); break; case 11: seg(R(), B()); break; case 12: seg(L(), R()); break; case 13: seg(T(), R()); break; case 14: seg(L(), T()); break;
        case 5: seg(T(), R()); seg(B(), L()); break; case 10: seg(R(), B()); seg(L(), T()); break;
      }
    }
    const out = []; while (nx.size) { const s = nx.keys().next().value; let k = s; const P = []; while (nx.has(k)) { P.push(pt.get(k)); const q = nx.get(k); nx.delete(k); k = q; } if (P.length > 2) { const q = rdp(P, eps); if (q.length > 2) out.push(q); } }
    return out;
  }
  // prisma vertical; map troca eixos (para a base, extrudida ao longo de Y)
  function prism(rings, z0, z1, map = (x, y, z) => [x, y, z]) {
    const v = [], t = []; let n = 0, extra = 0; const ids = rings.map(r => r.map(q => { v.push(...map(q[0], q[1], z0), ...map(q[0], q[1], z1)); return n++; }));
    const g = libtess.gluEnum, G = new libtess.GluTesselator(), cur = [];
    G.gluTessCallback(g.GLU_TESS_VERTEX_DATA, d => cur.push(d)); G.gluTessCallback(g.GLU_TESS_BEGIN, () => {}); G.gluTessCallback(g.GLU_TESS_EDGE_FLAG, () => {}); G.gluTessCallback(g.GLU_TESS_ERROR, e => { throw Error('triangulação ' + e); });
    G.gluTessCallback(g.GLU_TESS_COMBINE, c => { extra++; v.push(...map(c[0], c[1], z0), ...map(c[0], c[1], z1)); return n++; });
    G.gluTessProperty(g.GLU_TESS_WINDING_RULE, libtess.windingRule.GLU_TESS_WINDING_ODD); G.gluTessNormal(0, 0, 1);
    G.gluTessBeginPolygon(); rings.forEach((r, k) => { G.gluTessBeginContour(); r.forEach((q, i) => G.gluTessVertex([q[0], q[1], 0], ids[k][i])); G.gluTessEndContour(); }); G.gluTessEndPolygon();
    for (let i = 0; i < cur.length; i += 3) { const [a, b, c] = [cur[i], cur[i + 1], cur[i + 2]]; t.push(2 * a + 1, 2 * b + 1, 2 * c + 1, 2 * a, 2 * c, 2 * b); }
    for (const r of ids) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; t.push(2 * a, 2 * b, 2 * b + 1, 2 * a, 2 * b + 1, 2 * a + 1); }
    return { v, t, extra };
  }
  function join(L) { const v = [], t = []; let extra = 0; for (const a of L) { const o = v.length / 3; for (const x of a.v) v.push(x); for (const i of a.t) t.push(i + o); extra += a.extra || 0; } return { v, t, extra }; }
  function bar(a, b, w, z0, z1) { const l = hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l * w / 2, ny = (b[0] - a[0]) / l * w / 2, P = [[a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]], v = []; for (const q of P) v.push(q[0], q[1], z0, q[0], q[1], z1); const t = [1, 3, 5, 1, 5, 7, 0, 4, 2, 0, 6, 4]; for (let i = 0; i < 4; i++) { const p = i, q = (i + 1) % 4; t.push(2 * p, 2 * q, 2 * q + 1, 2 * p, 2 * q + 1, 2 * p + 1); } return { v, t, extra: 0 }; }
  function check(me) { const E = new Map(), nv = me.v.length / 3; let vol = 0, bad = 0; for (let i = 0; i < me.t.length; i += 3) { const q = [me.t[i], me.t[i + 1], me.t[i + 2]], c = q.map(j => [me.v[3 * j], me.v[3 * j + 1], me.v[3 * j + 2]]); for (let k = 0; k < 3; k++) { const key = q[k] * nv + q[(k + 1) % 3]; E.set(key, (E.get(key) || 0) + 1); } vol += (c[0][0] * (c[1][1] * c[2][2] - c[1][2] * c[2][1]) - c[0][1] * (c[1][0] * c[2][2] - c[1][2] * c[2][0]) + c[0][2] * (c[1][0] * c[2][1] - c[1][1] * c[2][0])) / 6; } for (const [k, c] of E) if (c !== 1 || E.get(k % nv * nv + floor(k / nv)) !== 1) bad++; return { closed: !bad && !me.extra && vol > 0, vol, bad }; }

  // base com ranhura: o bico inferior da moldura entra até ao vértice de dentro
  function stand(fr, o) {
    const low = P => min(...P.map(q => q[1])), sink = min(30, low(fr.inner) - low(fr.outer)), hB = r2(sink + 6), wB = min(250, max(70, o.W * (o.shape === 'losango' ? 0.68 : 0.72))), dB = max(40, round(o.H * 0.2)), sl = 6, slot = o.fd + 0.35;
    const G = fr.grow(0.25), y0 = low(fr.outer), env = x => { let m = 1e9; for (let i = 0, j = G.length - 1; i < G.length; j = i++) { const a = G[j], b = G[i]; if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) m = min(m, a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])); } return m - y0 + 6; };
    const T = [[-wB / 2, 0], [wB / 2, 0], [wB / 2 - sl, hB], [-wB / 2 + sl, hB]], N = [[-wB / 2, 0], [wB / 2, 0]], k = 160; for (let i = 0; i <= k; i++) { const x = (wB / 2 - sl) * (1 - 2 * i / k); N.push([x, max(2, min(hB, env(x)))]); }
    const up = (x, y, z) => [x, -z, y]; // perfil XZ, extrudido em Y
    // o miolo entra 0,05 mm nas paredes para as três partes se fundirem
    const mesh = join([prism([T], -dB / 2, -slot / 2, up), prism([N], -slot / 2 - 0.05, slot / 2 + 0.05, up), prism([T], slot / 2, dB / 2, up)]);
    return { mesh, wB, dB, hB, sink, slot };
  }

  // ================= peça completa =================
  /* o: medidas; o.fil: {frame, strings, map:[cor -> filamento]} (0..n-1) */
  function build(sh, o) {
    const fr = frame(o), st = strings(sh, fr, o), move = R => R.map(r => r.map(q => [q[0] + (o.ox || 0), q[1] + (o.oy || 0)])), parts = [], F = o.fil;
    const solid = (m, z0, z1) => { let a, R; for (const e of [0.03, 0.01, 0]) { R = move(outline(m, sh, e)); if (!R.length) return null; a = prism(R, z0, z1); a.c = check(a); if (a.c.closed) break; } a.rings = R; return a; };
    const add = (name, a, fil, set) => { if (a) parts.push({ name, a, fil, set, c: a.c || check(a) }); return a; };
    add('Moldura', prism([fr.outer, fr.inner.slice().reverse()], 0, o.fd), F.frame);
    const body = add('Corpo do desenho', solid(sh.m, 0, o.td), F.frame), cols = [];
    const nf = max(...F.map) + 1; for (let f = 0; f < nf; f++) { const m = new Uint8Array(sh.m.length); let any = false; for (let i = 0; i < m.length; i++) if (sh.m[i] && F.map[sh.L[i]] === f) { m[i] = 1; any = true; } if (!any) continue; const a = solid(m, r2(o.td - o.cl * LH), o.td); if (!a) continue; cols.push({ f, rings: a.rings }); if (f !== F.frame) add('Cor ' + (f + 1), a, f); }
    if (st.list.length) for (const l of cords(st.hs, o)) add(l.name, join(st.list.map(s => bar(s.a, s.b, o.sw, r2(s.z + l.z0), r2(s.z + l.z1)))), F.strings, l.set);
    const base = o.base ? stand(fr, o) : null;
    return { fr, st, parts, cols, body, base, o, sh };
  }
  // A 1.ª passagem vai no ar, devagar e de ponta a ponta num só traço; as seguintes assentam nela e podem ir menos devagar.
  // A deteção de saliências fica desligada só aqui: com ela o Bambu parte a corda na borda do desenho, onde mais custa.
  const upper = v => min(60, round(v * 2.5));
  function cords(hs, o) {
    const set = v => ({ print_flow_ratio: o.flow, outer_wall_line_width: o.sw, inner_wall_line_width: o.sw, wall_loops: 1, detect_overhang_wall: 0, enable_overhang_speed: 0, outer_wall_speed: v, inner_wall_speed: v, small_perimeter_speed: v, gap_infill_speed: v, sparse_infill_speed: v, internal_solid_infill_speed: v, top_surface_speed: v, bridge_speed: v });
    return [{ name: 'Cordas, 1.ª passagem', z0: 0, z1: LH, set: set(o.v) }, { name: 'Cordas, reforço', z0: LH, z1: hs, set: set(upper(o.v)) }];
  }

  // lugar da peça e da torre de purga na mesa
  function place(fr, o, tower) {
    const T = 46, g = 4, W = o.W, H = o.H, sx = max(0, BED / 2 - W / 2 - 3), sy = max(0, BED / 2 - H / 2 - 3); if (!tower) return { x: 128, y: 128, tower: null };
    const inside = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > y !== P[j][1] > y && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; }, G = fr.grow(g);
    for (const [dx, dy] of [[0, 0], [sx, 0], [0, -sy], [sx, -sy]]) for (const [cx, cy] of [[4, BED - 4 - T], [BED - 4 - T, BED - 4 - T]]) {
      let ok = true; for (let i = 0; i <= 8 && ok; i++) for (let j = 0; j <= 8; j++) if (inside(G, cx + T * i / 8 - 128 - dx, cy + T * j / 8 - 128 - dy)) { ok = false; break; }
      if (ok) for (const q of G) { const X = q[0] + 128 + dx, Y = q[1] + 128 + dy; if (X > cx && X < cx + T && Y > cy && Y < cy + T) { ok = false; break; } }
      if (ok) return { x: 128 + dx, y: 128 + dy, tower: [cx + 5, cy + 5] };
    }
    return { x: 128, y: 128, tower: null };
  }

  /* peça de teste: duas barras com cordas de 90 mm em 5 fluxos; os pontos na barra dizem qual é */
  function testPiece(o) {
    const S = 90, B = 9, D = 6, FL = [1, 1.15, 1.3, 1.45, 1.6], pitch = 16, L = FL.length * pitch + 4, hs = o.sl * LH, z = 2.4, parts = [], rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], g = [];
    for (const s of [-1, 1]) g.push(prism([rect(s < 0 ? -S / 2 - B : S / 2, -L / 2, s < 0 ? -S / 2 : S / 2 + B, L / 2)], 0, D));
    FL.forEach((_, i) => { for (let k = 0; k <= i; k++) { const y = L / 2 - 2 - pitch * (i + 0.5) + (k - i / 2) * 2.4; g.push(prism([rect(-S / 2 - B + 3, y - 0.7, -S / 2 - B + 6, y + 0.7)], D - 0.2, D + 0.8)); } });
    // o Bambu funde as paredes de partes com as mesmas velocidades e usa só o fluxo da primeira: por isso cada grupo tem uma velocidade interior (sem uso) diferente
    parts.push({ name: 'Barras', a: join(g), fil: 0 });
    FL.forEach((f, i) => { const y = L / 2 - 2 - pitch * (i + 0.5), b = l => join([-4, 0, 4].map(d => bar([-S / 2 - B + 1.5, y + d], [S / 2 + B - 1.5, y + d], o.sw, r2(z + l.z0), r2(z + l.z1)))); for (const l of cords(hs, { ...o, flow: f })) parts.push({ name: `${round(f * 100)} %: ${l.name}`, a: b(l), fil: 1, set: { ...l.set, inner_wall_speed: l.set.inner_wall_speed + i, gap_infill_speed: l.set.gap_infill_speed + i } }); });
    return parts;
  }

  // ================= 3MF =================
  function bytes() { const enc = new TextEncoder(), P = []; let n = 0; return { push(...s) { for (const t of s) { const b = enc.encode(t); P.push(b); n += b.length; } }, all() { const u = new Uint8Array(n); let o = 0; for (const p of P) { u.set(p, o); o += p.length; } return u; } }; }
  function meshXml(id, a, x) { const f = v => String(round(v * 1e4) / 1e4); x.push(`<object id="${id}" type="model"><mesh><vertices>\n`); let s = []; for (let i = 0; i < a.v.length; i += 3) { s.push(`<vertex x="${f(a.v[i])}" y="${f(a.v[i + 1])}" z="${f(a.v[i + 2])}"/>`); if (s.length > 2e4) { x.push(s.join('\n')); s = ['']; } } x.push(s.join('\n'), '\n</vertices><triangles>\n'); s = []; for (let i = 0; i < a.t.length; i += 3) { s.push(`<triangle v1="${a.t[i]}" v2="${a.t[i + 1]}" v3="${a.t[i + 2]}"/>`); if (s.length > 2e4) { x.push(s.join('\n')); s = ['']; } } x.push(s.join('\n'), '\n</triangles></mesh></object>\n'); }
  const lum = c => { const v = parseInt(c.slice(1), 16); return 0.299 * (v >> 16) + 0.587 * (v >> 8 & 255) + 0.114 * (v & 255); };
  // purga: mais quando se passa de escuro para claro
  const flush = (a, b) => { const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16), d = hypot((x >> 16) - (y >> 16), (x >> 8 & 255) - (y >> 8 & 255), (x & 255) - (y & 255)); return round(min(650, 130 + d * 0.55 + max(0, lum(b) - lum(a)) * 1.35)); };
  /* o: {title, objects:[{name, plate, x, y, parts:[{name,a,fil,set}], set, ranges}], colors, tower, thumb, plates:[nome]} */
  async function write3MF(o) {
    const x = bytes(), md = (k, v) => `<metadata key="${k}" value="${v}"/>\n`, H1 = '<?xml version="1.0" encoding="UTF-8"?>\n', title = o.title.replace(/[<>&"]/g, ''), N = o.colors.length, S = structuredClone(window.P2S_CONFIG);
    x.push(`${H1}<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">\n<metadata name="Application">BambuStudio-${S.version}</metadata>\n<metadata name="BambuStudio:3mfVersion">1</metadata>\n<metadata name="Title">${title}</metadata>\n<resources>\n`);
    let id = 1, cfg = '', build = '', ranges = '';
    o.objects.forEach((b, bi) => {
      let ps = ''; const ids = [];
      for (const p of b.parts) { meshXml(id, p.a, x); ids.push(id); ps += `<part id="${id}" subtype="normal_part">\n${md('name', p.name)}${md('matrix', '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1')}${md('extruder', p.fil + 1)}${Object.entries(p.set || {}).map(([k, v]) => md(k, Array.isArray(S[k]) ? S[k].map(() => v).join(',') : v)).join('')}</part>\n`; id++; }
      b.id = id++; x.push(`<object id="${b.id}" name="${b.name}" type="model"><components>${ids.map(i => `<component objectid="${i}"/>`).join('')}</components></object>\n`);
      build += `<item objectid="${b.id}" transform="1 0 0 0 1 0 0 0 1 ${b.x + (b.plate - 1) * BED * 1.2} ${b.y} 0" printable="1"/>\n`;
      cfg += `<object id="${b.id}">\n${md('name', b.name)}${md('extruder', b.parts[0].fil + 1)}${Object.entries(b.set || {}).map(([k, v]) => md(k, v)).join('')}${ps}</object>\n`;
      if (b.ranges) ranges += `<object id="${bi + 1}">\n${b.ranges.map(([a, c, set]) => `<range min_z="${a}" max_z="${c}">\n<option opt_key="extruder">0</option>\n<option opt_key="layer_height">${LH}</option>\n${Object.entries(set).map(([k, v]) => `<option opt_key="${k}">${v}</option>\n`).join('')}</range>\n`).join('')}</object>\n`;
    });
    x.push(`</resources>\n<build>\n${build}</build>\n</model>\n`);
    o.plates.forEach((nm, i) => { cfg += `<plate>\n${md('plater_id', i + 1)}${md('plater_name', nm)}${md('locked', 'false')}${!i && o.thumb ? md('thumbnail_file', 'Metadata/plate_1.png') : ''}` + o.objects.filter(b => b.plate === i + 1).map(b => `<model_instance>\n${md('object_id', b.id)}${md('instance_id', 0)}</model_instance>\n`).join('') + '</plate>\n'; });
    for (const [k, n] of Object.entries(window.P2S_PER_FIL)) S[k] = S[k].slice(0, n * N);
    S.filament_colour = o.colors; S.filament_multi_colour = o.colors; S.filament_colour_type = o.colors.map(() => '1'); S.flush_volumes_matrix = o.colors.flatMap((a, i) => o.colors.map((b, j) => i === j ? '0' : String(flush(a, b))));
    S.inherits_group = S.inherits_group.slice(0, N + 1).concat(S.inherits_group.slice(-1)); S.enable_prime_tower = o.tower ? '1' : '0'; const t = o.tower || [15, 220]; S.wipe_tower_x = o.plates.map(() => String(t[0])); S.wipe_tower_y = o.plates.map(() => String(t[1]));
    S.different_settings_to_system = ['brim_type;enable_prime_tower;sparse_infill_pattern;wall_generator;wall_loops', ...o.colors.map(() => ''), 'wipe'];
    const z = new JSZip();
    z.file('[Content_Types].xml', H1 + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="png" ContentType="image/png"/></Types>');
    z.file('_rels/.rels', H1 + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>' + (o.thumb ? '<Relationship Target="/Metadata/plate_1.png" Id="rel-2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail"/>' : '') + '</Relationships>');
    z.file('3D/3dmodel.model', x.all()); z.file('Metadata/model_settings.config', `${H1}<config>\n${cfg}</config>\n`); z.file('Metadata/project_settings.config', JSON.stringify(S, null, 1));
    if (ranges) z.file('Metadata/layer_config_ranges.xml', `${H1}<objects>\n${ranges}</objects>\n`); if (o.thumb) z.file('Metadata/plate_1.png', o.thumb);
    return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  }
  // só os filamentos usados entram no projeto, pela ordem da lista
  function pack(objects, colors) { const used = [...new Set(objects.flatMap(b => b.parts.map(p => p.fil)))].sort((a, b) => a - b); return { objects: objects.map(b => ({ ...b, parts: b.parts.map(p => ({ ...p, fil: used.indexOf(p.fil) })) })), colors: used.map(i => colors[i]) }; }
  function project(B, colors, title, thumb) {
    const { o, fr, st } = B, multi = new Set(B.parts.map(p => p.fil)).size > 1, pl = place(fr, o, multi);
    // 0,4 mm maciços por baixo de cada nível, para as cordas assentarem em chão e não em enchimento
    const ranges = st.z.map(z => [r2(z - 0.4), z, { sparse_infill_density: '100%' }]);
    const objs = [{ name: 'String art', plate: 1, x: pl.x, y: pl.y, parts: B.parts, ranges }]; if (B.base) objs.push({ name: 'Base', plate: 2, x: 128, y: 128, parts: [{ name: 'Base', a: B.base.mesh, fil: o.fil.frame }] });
    return write3MF({ title, thumb, tower: pl.tower, plates: B.base ? ['String art', 'Base'] : ['String art'], ...pack(objs, colors) });
  }
  function testProject(o, colors) { return write3MF({ title: 'Teste das cordas', tower: colors.length > 1 ? [25, 200] : null, plates: ['Teste das cordas'], objects: [{ name: 'Teste das cordas', plate: 1, x: 128, y: 100, parts: testPiece(o).map(p => ({ ...p, fil: min(p.fil, colors.length - 1) })), ranges: [[2, 2.4, { sparse_infill_density: '100%' }]] }], colors }); }

  window.Motor = { LH, edt, tick, shape, frame, strings, levels, build, check, stand, place, project, testProject, draw: draw_, lineArea };
})();
