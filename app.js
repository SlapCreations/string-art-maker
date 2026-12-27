(function () {
  const $ = i => document.getElementById(i), { max, min, round, floor } = Math, cv = $('cv'), cx = cv.getContext('2d'), nf = (x, d = 1) => x.toLocaleString('pt-PT', { maximumFractionDigits: d, minimumFractionDigits: d });
  const num = (i, a, b) => { const v = parseFloat(String($(i).value).replace(',', '.')); return max(a, min(b, isFinite(v) ? v : a)); }, val = i => num(i, +$(i).min, +$(i).max);
  let A = null, B = null, sh = null, name = 'String_Art', shape = 'losango', view = 'peca', brush = null, run = 0, timer = 0, st = null, fit = null, manual = false, saving = false, why = '';
  let pal = null, colors = ['#c62833', '#ffffff'], frameF = 0, strF = 1, seed = null, cache = {};
  const CTL = ['cut', 'tol', 'w', 'h', 'aro', 'fd', 'base', 'size', 'oy', 'ox', 'td', 'cl', 'nf', 'n', 'levels', 'v', 'flow', 'sw', 'sl'], REC = { n: 80, levels: '2', v: 10, flow: 130, sw: '0.5', sl: '4' };

  // ---------- histórico ----------
  let hist = [], pos = -1; const get = i => $(i).type === 'checkbox' ? $(i).checked : $(i).value;
  const snap = () => ({ A, seed, shape, pal, colors: colors.slice(), frameF, strF, name, manual, v: Object.fromEntries(CTL.map(i => [i, get(i)])) }), key = s => JSON.stringify([s.shape, s.colors, s.frameF, s.strF, s.v]);
  function commit() { if (!A) return; const n = snap(), o = hist[pos]; if (o && o.A === n.A && o.seed === n.seed && o.pal === n.pal && key(o) === key(n)) return; hist = hist.slice(max(0, pos - 58), pos + 1); hist.push(n); pos = hist.length - 1; labels(); }
  function go(d) { const h = hist[pos + d]; if (!h || st) return; clearTimeout(timer); pos += d; if (h.A !== A) cache = {}; ({ A, seed, shape, pal, frameF, strF, name, manual } = h); colors = h.colors.slice(); for (const i of CTL) if ($(i).type === 'checkbox') $(i).checked = h.v[i]; else $(i).value = h.v[i]; fils(); labels(); update(); }

  // ---------- imagem ----------
  async function load(file) { if (!file) return; const u = URL.createObjectURL(file), im = new Image(); im.src = u; try { await im.decode(); } catch { say('Não consegui abrir esta imagem. Experimenta JPG ou PNG.', 1); URL.revokeObjectURL(u); return; } say(''); name = 'StringArt_' + (file.name || 'imagem').replace(/\.[^.]+$/, '').normalize('NFD').replace(/[^\w-]+/g, '_').slice(0, 40); await setImage(im); URL.revokeObjectURL(u); }
  async function setImage(im) {
    const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, s = min(3, 1400 / max(iw, ih)), c = document.createElement('canvas'); c.width = max(8, round(iw * s)); c.height = max(8, round(ih * s)); const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); const d = x.getImageData(0, 0, c.width, c.height), a = new Uint8Array(c.width * c.height); for (let i = 0; i < a.length; i++) { const t = a[i] = d.data[4 * i + 3]; if (t < 255) { for (let k = 0; k < 3; k++) d.data[4 * i + k] = t < 8 ? 255 : d.data[4 * i + k]; d.data[4 * i + 3] = 255; } }
    A = { w: c.width, h: c.height, rgba: d.data, alpha: a, lab: Cores.toLab(d.data) }; seed = new Uint8Array(a.length); cache = {}; pal = null; brush = null; manual = false; view = 'peca'; $('cut').value = 'auto'; $('oy').value = $('ox').value = 0;
    $('empty').hidden = true; cv.hidden = false; $('tools').hidden = false; await update(true); commit();
  }
  const o = () => ({ shape, W: val('w'), H: val('h'), bar: val('aro'), fd: max(val('fd'), 0), base: $('base').checked, size: val('size'), ox: val('ox'), oy: val('oy'), td: round(val('td') * 5) / 5, cl: round(val('cl')), n: val('n'), levels: +$('levels').value, v: val('v'), flow: val('flow') / 100, sw: +$('sw').value, sl: +$('sl').value });
  // maior largura que deixa pelo menos 14 mm de corda à volta do desenho
  function autoSize() {
    const { x0, x1, y0, y1 } = cache.box, q = o(), P = Motor.frame(q).inner, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, E = [], step = max(1, floor((y1 - y0) / 80));
    for (let y = y0; y < y1; y += step) { let a = -1, b = -1; for (let x = x0; x < x1; x++) if (cache.m[y * A.w + x]) { if (a < 0) a = x; b = x + 1; } if (a >= 0) E.push([(a - mx) / (x1 - x0), (my - y) / (x1 - x0)], [(b - mx) / (x1 - x0), (my - y) / (x1 - x0)]); }
    const inside = (x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > y !== P[j][1] > y && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
    let s = floor(q.W * 0.68); for (; s > 30; s--) if (E.every(([u, v]) => { const l = Math.hypot(u, v) || 1; return inside(u * s + u / l * 14, v * s + v / l * 14); })) break; $('size').value = s; $('ox').value = $('oy').value = 0;
  }
  const later = (ms = 150) => { clearTimeout(timer); timer = setTimeout(() => update(), ms); };
  async function update(fresh) {
    if (!A) return; const me = ++run; $('busy').hidden = false; if (!saving && $('msg').textContent) say(''); labels(); await new Promise(r => setTimeout(r, 15)); if (me !== run) return;
    try {
      const ck = [$('cut').value, $('tol').value].join(); if (cache.ck !== ck || cache.seed !== seed) { const c = Cores.cut(A, $('cut').value, +$('tol').value, seed); cache = { ck, seed, m: c.m, soft: c.soft, used: c.used }; let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1; for (let i = 0; i < c.m.length; i++) if (c.m[i]) { const x = i % A.w, y = floor(i / A.w); x0 = min(x0, x); x1 = max(x1, x + 1); y0 = min(y0, y); y1 = max(y1, y + 1); } cache.box = { x0, x1, y0, y1 }; }
      if (cache.box.x1 < 0) { B = sh = null; done(); return true; }
      if (!pal) { const f = Cores.filaments(A, cache.m, +$('nf').value); if (f) { pal = f.pal; colors = f.colors; frameF = f.frame; strF = f.strings; fils(); } }
      if (fresh) autoSize(); const q = o(), sk = q.size; await Motor.tick(); if (me !== run) return;
      if (cache.sk !== sk || cache.pal !== pal) { const s = await Motor.shape({ lab: Cores.assign(A, cache.m, pal), soft: cache.soft, pal, w: A.w, h: A.h, K: pal.length }, q); if (me !== run) return; sh = cache.sh = s; cache.sk = sk; cache.pal = pal; } else sh = cache.sh;
      q.fil = { frame: frameF, strings: strF, map: pal.map((_, i) => i) }; B = sh ? Motor.build(sh, q) : null;
    } catch (e) { console.error(e); B = null; say('Não consegui calcular a peça: ' + e.message, 1); }
    done(); return true;
  }
  // recalcula com o que está nos controlos agora, sem usar peças antigas
  async function current() { do clearTimeout(timer); while (!await update()); }
  function done() { $('busy').hidden = true; labels(); report(); paint(); }

  // ---------- verificação ----------
  function meter() { const q = o(), r = Motor.draw(q.sw, q.flow); $('mk').style.left = max(1, min(99, 50 + (r - 0.95) * 75)) + '%'; const bad = r < 0.55 ? 'no' : r < 0.72 || r > 1.4 ? 'av' : 'ok', d = 2 * Math.sqrt(Motor.lineArea(q.sw, q.flow) / Math.PI); const t = r < 0.55 ? 'O fio sai muito esticado e pode partir. Aumenta o filamento.' : r < 0.72 ? 'O fio sai um pouco esticado. Mais filamento dá mais segurança.' : r > 1.4 ? 'Há filamento a mais: as cordas podem descair e engrossar.' : 'O fio sai quase sem ser esticado.'; $('mt').textContent = `${t} Cada passagem deita um fio de ${nf(d, 2)} mm.`; return { bad, t, r }; }
  function report() {
    const u = $('chk'), v = $('verd'), m = meter(); u.innerHTML = ''; $('facts').innerHTML = ''; if (!$('msg').classList.contains('err')) $('warn').textContent = '';
    if (!B) { v.textContent = A ? 'Não ficou desenho nenhum. Muda o recorte ou usa o pincel.' : 'À espera de uma imagem.'; v.style.color = ''; why = A ? v.textContent : ''; $('go').disabled = !A; return; }
    const { o: q, st: S } = B, R = [], add = (k, t) => { const l = document.createElement('li'); l.className = k; const b = document.createElement('b'); b.textContent = k === 'ok' ? '✓' : k === 'av' ? '!' : '✕'; const s = document.createElement('span'); s.textContent = t; l.append(b, s); u.append(l); R.push(k); if (k === 'no') why += (why ? '. ' : '') + t; }; why = '';
    const span = S.list.reduce((a, s) => max(a, s.span), 0), pl = Motor.place(B.fr, q, new Set(B.parts.map(p => p.fil)).size > 1), multi = new Set(B.parts.map(p => p.fil)).size > 1;
    // o desenho não pode tocar na moldura
    const P = B.fr.inner; let mind = 1e9; for (const r of B.body.rings) for (const p of r) for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[j], b = P[i], vx = b[0] - a[0], vy = b[1] - a[1], l = Math.hypot(vx, vy); if (l > 1e-9) mind = min(mind, ((vx * (p[1] - a[1]) - vy * (p[0] - a[0])) / l)); }
    add(mind > 5 ? 'ok' : 'no', mind > 5 ? 'O desenho cabe dentro da moldura' : 'O desenho toca na moldura: diminui a largura do desenho');
    const badM = B.parts.filter(p => !p.c.closed); add(badM.length ? 'no' : 'ok', badM.length ? 'Malha aberta em: ' + badM.map(p => p.name).join(', ') : 'Malhas fechadas');
    add(S.list.length < 8 ? 'no' : 'ok', `${S.list.length} cordas, presas nas duas pontas e sem suportes`);
    if (S.crowded) add('ok', `${S.crowded} cordas retiradas por ficarem coladas às vizinhas`); if (S.lost) add(S.lost > 6 ? 'av' : 'ok', `${S.lost} cordas retiradas por não encontrarem onde prender`);
    add(span > 130 ? 'no' : span > 95 ? 'av' : 'ok', `Maior vão no ar: ${nf(span, 0)} mm${span > 95 ? '. Aumenta o desenho ou diminui a moldura' : ''}`);
    add(m.bad === 'no' ? 'av' : m.bad, m.t); add(q.v <= 25 ? 'ok' : 'av', q.v <= 25 ? `Cordas a ${nf(q.v, 0)} mm/s: devagar, como deve ser` : `Cordas a ${nf(q.v, 0)} mm/s: depressa demais, podem soltar-se`);
    if (q.levels === 2 && S.z.length === 1) add('av', 'O desenho é fino demais para dois níveis de cordas: ficou só um'); if (q.fd < S.z[S.z.length - 1] + S.hs + 0.6) add('no', 'O aro é mais baixo do que as cordas: aumenta a espessura do aro');
    if (B.sh.bridges.length) add('av', `${B.sh.bridges.length} partes soltas do desenho foram unidas com pontes de 3 mm`); if (B.sh.dropped) add('av', `${B.sh.dropped} pontos pequenos e afastados foram retirados`);
    if (multi && !pl.tower) add('av', 'Não sobra espaço para a torre de purga. Com uma moldura mais pequena já cabe');
    const no = R.includes('no'), av = R.includes('av'); v.textContent = no ? 'Não imprimir ainda' : av ? 'Imprimível, com avisos' : 'Pronto a imprimir'; v.style.color = no ? 'var(--red)' : av ? 'var(--yel)' : '#3fb950'; $('go').disabled = false;
    const len = S.list.reduce((a, s) => a + Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1]), 0);
    for (const [a, b] of [['Moldura', `${nf(q.W, 0)} × ${nf(q.H, 0)} mm`], ['Desenho', `${nf(B.sh.W, 0)} × ${nf(B.sh.H, 0)} mm`], ['Cordas', String(S.list.length)], ['Corda ao todo', nf(len / 1000, 1) + ' m']]) { const d = document.createElement('div'), t = document.createElement('dt'), e = document.createElement('dd'); t.textContent = a; e.textContent = b; d.append(t, e); $('facts').append(d); }
  }

  // ---------- vista ----------
  const path = (c, R) => { c.beginPath(); for (const r of R) { r.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.closePath(); } };
  const shade = (h, f) => { const v = parseInt(h.slice(1), 16), g = x => max(0, min(255, round(f < 0 ? x * (1 + f) : x + (255 - x) * f))); return `rgb(${g(v >> 16)},${g(v >> 8 & 255)},${g(v & 255)})`; };
  function scene(c, k, tx, ty, wall) { // desenha a peça de frente; k = píxeis por mm
    const { o: q, fr, st: S, cols, body, base } = B, F = colors[q.fil.frame]; c.setTransform(k, 0, 0, -k, tx, ty); c.lineJoin = c.lineCap = 'round';
    if (wall) { c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 5 * k; c.shadowOffsetX = 2.5 * k; c.shadowOffsetY = 3 * k; path(c, [fr.outer, fr.inner.slice().reverse()]); c.fillStyle = F; c.fill('evenodd'); c.restore(); }
    c.save(); c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = 1.2 * k; c.shadowOffsetX = 0.8 * k; c.shadowOffsetY = k; c.strokeStyle = colors[q.fil.strings]; c.lineWidth = max(q.sw, 1.1 / k); c.beginPath(); for (const s of S.list) { c.moveTo(s.f[0], s.f[1]); c.lineTo(s.b[0], s.b[1]); } c.stroke(); c.restore();
    c.save(); c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = 2.5 * k; c.shadowOffsetX = 1.2 * k; c.shadowOffsetY = 1.6 * k; path(c, body.rings); c.fillStyle = F; c.fill('evenodd'); c.restore(); for (const l of cols) { path(c, l.rings); c.fillStyle = colors[l.f]; c.fill('evenodd'); }
    path(c, [fr.outer, fr.inner.slice().reverse()]); c.fillStyle = F; c.fill('evenodd'); c.lineWidth = 0.5; c.strokeStyle = shade(F, 0.3); path(c, [fr.outer]); c.stroke(); c.strokeStyle = shade(F, -0.4); path(c, [fr.inner]); c.stroke();
    if (base) { const y = Math.min(...fr.outer.map(p => p[1])) - 6, W = base.wB / 2; path(c, [[[-W, y], [W, y], [W - 6, y + base.hB], [-W + 6, y + base.hB]]]); c.fillStyle = shade(F, -0.12); c.fill(); c.strokeStyle = shade(F, 0.25); c.lineWidth = 0.5; c.beginPath(); c.moveTo(-W + 6, y + base.hB); c.lineTo(W - 6, y + base.hB); c.stroke(); }
  }
  function paint() {
    if (!A) return; const box = $('cvw').getBoundingClientRect(), dpr = window.devicePixelRatio || 1, P = view === 'peca' && B, W = P ? max(B.o.W, B.base ? B.base.wB : 0) + 24 : A.w, H = P ? B.o.H + 24 + (B.base ? 6 : 0) : A.h, s = min((box.width - 16) / W, (box.height - 16) / H);
    cv.width = max(1, round(W * s * dpr)); cv.height = max(1, round(H * s * dpr)); cv.style.width = W * s + 'px'; cv.style.height = H * s + 'px'; const k = s * dpr; cx.setTransform(1, 0, 0, 1, 0, 0);
    if (P) { cx.fillStyle = '#8f969d'; cx.fillRect(0, 0, cv.width, cv.height); scene(cx, k, cv.width / 2, (B.o.H / 2 + 12) * k, true); }
    else { const c = document.createElement('canvas'); c.width = A.w; c.height = A.h; const d = new ImageData(new Uint8ClampedArray(A.rgba), A.w, A.h), M = cache.m; if (M) for (let i = 0; i < M.length; i++) if (!M[i]) { d.data[4 * i] = d.data[4 * i] * 0.25 + 170; d.data[4 * i + 1] = d.data[4 * i + 1] * 0.25 + 60; d.data[4 * i + 2] = d.data[4 * i + 2] * 0.25 + 60; } c.getContext('2d').putImageData(d, 0, 0); cx.setTransform(k, 0, 0, k, 0, 0); cx.imageSmoothingQuality = 'high'; cx.drawImage(c, 0, 0); fit = (x, y) => [x / s, y / s]; fit.r = 1 / s; }
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  // ---------- pincéis ----------
  cv.addEventListener('pointerdown', e => { if (!brush || !A || view !== 'foto' || !fit) return; e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch {} seed = seed.slice(); st = { v: brush === 'keep' ? 1 : 2, x: e.offsetX, y: e.offsetY }; stamp(e.offsetX, e.offsetY); });
  cv.addEventListener('pointermove', e => { if (st) stamp(e.offsetX, e.offsetY); });
  const end = () => { if (!st) return; st = null; commit(); later(40); }; cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  function stamp(x, y) { const r = +$('bs').value / 2; cx.strokeStyle = brush === 'keep' ? '#3fb950' : '#e5342b'; cx.lineWidth = 2 * r; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(st.x, st.y); cx.lineTo(x + 0.01, y); cx.stroke(); const [ax, ay] = fit(st.x, st.y), [bx, by] = fit(x, y), R = max(0.7, r * fit.r), n = max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / max(0.5, R / 2))); for (let i = 0; i <= n; i++) { const X = ax + (bx - ax) * i / n, Y = ay + (by - ay) * i / n; for (let v = max(0, floor(Y - R)); v <= min(A.h - 1, Y + R + 1); v++) for (let u = max(0, floor(X - R)); u <= min(A.w - 1, X + R + 1); u++) if (Math.hypot(u + 0.5 - X, v + 0.5 - Y) <= R) seed[v * A.w + u] = st.v; } st.x = x; st.y = y; }

  // ---------- controlos ----------
  function fils() {
    const b = $('fils'); b.innerHTML = ''; colors.forEach((c, i) => { const d = document.createElement('div'), n = document.createElement('input'), s = document.createElement('span'); n.type = 'color'; n.value = c; n.setAttribute('aria-label', `Cor do filamento ${i + 1}`); n.oninput = () => { colors[i] = n.value; paint(); }; n.onchange = commit; s.textContent = `Filamento ${i + 1}`; d.append(n, s); b.append(d); });
    for (const [id, v] of [['ff', frameF], ['fs', strF]]) { const s = $(id); s.innerHTML = ''; colors.forEach((_, i) => s.add(new Option(`Filamento ${i + 1}`, i))); s.value = v; }
  }
  function labels() {
    for (const [i, u] of [['tol', ''], ['size', ' mm'], ['oy', ' mm'], ['ox', ' mm'], ['n', ''], ['v', ' mm/s'], ['flow', ' %']]) $(i + '_o').textContent = $(i).value + u; const c = $('cut').value; $('tolw').hidden = !(c === 'liso' || c === 'auto' && cache.used === 'liso'); meter();
    if (A && cache.used) $('note').textContent = { alfa: 'A imagem já tem o fundo transparente.', liso: 'O fundo de uma só cor foi retirado.', foto: 'Reconheci uma fotografia. Confirma o recorte em «Imagem e recorte».', tudo: 'A imagem é usada inteira.' }[cache.used];
    for (const b of document.querySelectorAll('[data-s]')) b.setAttribute('aria-pressed', b.dataset.s === shape); for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', b.dataset.view === view); for (const b of document.querySelectorAll('[data-b]')) b.setAttribute('aria-pressed', b.dataset.b === brush);
    $('undo').disabled = pos < 1; $('redo').disabled = pos >= hist.length - 1; cv.classList.toggle('brush', !!brush && view === 'foto'); $('thint').textContent = brush === 'keep' ? 'Pinta zonas do desenho que ficaram de fora.' : brush === 'drop' ? 'Pinta zonas do fundo que ficaram dentro.' : view === 'foto' ? 'A vermelho está o fundo que vai ser retirado.' : 'Se o recorte falhar, corrige com os pincéis.';
  }
  document.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { shape = b.dataset.s; if (cache.box && !manual) autoSize(); labels(); commit(); later(0); });
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { view = b.dataset.view; if (view === 'peca') brush = null; labels(); paint(); });
  document.querySelectorAll('[data-b]').forEach(b => b.onclick = () => { brush = brush === b.dataset.b ? null : b.dataset.b; if (brush) view = 'foto'; labels(); paint(); });
  $('undo').onclick = () => go(-1); $('redo').onclick = () => go(1); addEventListener('keydown', e => { if (!(e.metaKey || e.ctrlKey) || e.altKey) return; const k = e.key.toLowerCase(); if (k === 'z') { e.preventDefault(); go(e.shiftKey ? 1 : -1); } else if (k === 'y') { e.preventDefault(); go(1); } });
  for (const i of CTL) { const x = $(i), t = x.type; if (t === 'range' || t === 'number') x.oninput = () => { if (i === 'size') manual = true; labels(); later(t === 'number' ? 450 : 150); }; x.onchange = () => { if (t === 'number') x.value = round(val(i) * 100) / 100; if (i === 'nf') pal = null; labels(); if (i === 'nf') update().then(commit); else { commit(); later(0); } }; }
  $('ff').onchange = () => { frameF = +$('ff').value; commit(); later(0); }; $('fs').onchange = () => { strF = +$('fs').value; commit(); later(0); };
  $('fit').onclick = () => { if (cache.box) { manual = false; autoSize(); labels(); commit(); later(0); } }; $('rec').onclick = () => { for (const [i, v] of Object.entries(REC)) $(i).value = v; labels(); commit(); later(0); };
  document.querySelectorAll('.file-in').forEach(f => f.onchange = () => { if (f.files[0]) load(f.files[0]); f.value = ''; });
  addEventListener('dragover', e => { e.preventDefault(); $('cvw').classList.add('over'); }); addEventListener('dragleave', e => { if (!e.relatedTarget) $('cvw').classList.remove('over'); }); addEventListener('drop', e => { e.preventDefault(); $('cvw').classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) load(f); });
  addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])][0]; if (f) load(f); }); addEventListener('resize', () => paint()); $('f').onsubmit = e => e.preventDefault();
  function say(t, err) { $('msg').textContent = t; $('msg').className = err ? 'err' : ''; if (err) $('warn').textContent = t; }
  function save(data, fn, more = '') { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([data], { type: 'model/3mf' })); a.href = u; a.download = fn; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); say(`Guardado: ${fn}${more}`); }
  function thumb() { const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'), k = 480 / (max(B.o.W, B.o.H) + 12); scene(x, k, 256, 256 - 3 * k, false); return Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]), q => q.charCodeAt(0)); }
  const make3MF = () => Motor.project(B, colors, name, thumb()), makeTest = () => Motor.testProject(o(), colors.length > 1 && frameF !== strF ? [colors[frameF], colors[strF]] : [colors[frameF]]);
  const out = (b, f, fn) => async () => { b.disabled = true; say('A preparar o ficheiro…'); await Motor.tick(); try { save(await f(), fn()); } catch (e) { console.error(e); say('Não consegui criar o ficheiro: ' + e.message, 1); } b.disabled = false; };
  $('go').onclick = async () => {
    if (saving) return; saving = true; $('go').disabled = true; say('A preparar o ficheiro com as medidas atuais…');
    try {
      await current(); if (!B || why) { say('Não descarreguei: ' + (why || 'não há peça') + '.', 1); return; }
      const D = B, d = new Date(), z = x => String(x).padStart(2, '0'), W = round(D.sh.W), H = round(D.sh.H), data = await make3MF();
      save(data, `${name}_${D.o.W}x${D.o.H}_desenho${W}_${z(d.getHours())}h${z(d.getMinutes())}m${z(d.getSeconds())}.3mf`, `. Moldura ${nf(D.o.W, 0)} × ${nf(D.o.H, 0)} mm, desenho ${W} × ${H} mm.`);
    } catch (e) { console.error(e); say('Não consegui criar o ficheiro: ' + e.message, 1); } finally { saving = false; $('go').disabled = !A; }
  }; $('gotest').onclick = out($('gotest'), makeTest, () => 'Teste_das_cordas.3mf');
  fils(); labels(); window.App = { load, make3MF, makeTest, update, state: () => ({ A, B, sh, pal, colors, cache }) };
})();
