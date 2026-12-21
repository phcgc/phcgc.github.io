// Small playable board for the hero. It plays by itself until someone aims.
{
  const hero = document.querySelector('.hero'), board = document.getElementById('board');
  const cv = document.getElementById('sky'), ctx = cv.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  const COLORS = ['#22e6ff', '#ff3db8', '#ffaa2b', '#7dff4a'];
  const N = 15, C = 7, TAU = Math.PI * 2;
  let W = 0, H = 0, bx = 0, by = 0, s = 1, sprites = [], stars = [], text = {};
  let grid, angle = -1, target = null, color = 0, next = 1, shot = null;
  let bits = [], rings = [], wait = 0.8, lastInput = -1e9, last = 0, raf = 0, visible = true;

  const pick = n => Math.floor(Math.random() * n);
  const inside = (r, c) => r >= 0 && c >= 0 && r < N && c < N;
  const depth = (r, c) => Math.min(r, c, N - 1 - r, N - 1 - c);
  const around = (r, c) => [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].filter(p => inside(...p));

  function fill() {
    grid = Array.from({ length: N }, () => Array(N).fill(-1));
    for (let d = 0; d < 3; d++)
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        if (depth(r, c) !== d) continue;
        const held = d === 0 || around(r, c).some(([a, b]) => depth(a, b) < d && grid[a][b] >= 0);
        if (!held || Math.random() > [1, 0.62, 0.4][d]) continue;
        const near = around(r, c).map(([a, b]) => grid[a][b]).filter(v => v >= 0);
        grid[r][c] = near.length && Math.random() < 0.42 ? near[pick(near.length)] : pick(4);
      }
  }

  // Follow a shot from the core to the cell where it sticks.
  function trace(a) {
    const dx = Math.cos(a), dy = Math.sin(a);
    let cell = null, end = 0;
    for (let t = 1; t < N; t += 0.08) {
      const x = C + dx * t, y = C + dy * t, r = Math.round(y), c = Math.round(x);
      if (!inside(r, c) || grid[r][c] >= 0) break;
      cell = [r, c]; end = t;
      if (around(r, c).some(([p, q]) => grid[p][q] >= 0 && Math.hypot(q - x, p - y) < 0.92)) break;
    }
    return { cell, end };
  }

  function group(r, c, col) {
    const seen = new Set([r * N + c]), todo = [[r, c]];
    while (todo.length) for (const [a, b] of around(...todo.pop()))
      if (grid[a][b] === col && !seen.has(a * N + b)) { seen.add(a * N + b); todo.push([a, b]); }
    return [...seen].map(k => [Math.floor(k / N), k % N]);
  }

  function loose() {
    const seen = new Set(), todo = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++)
      if (depth(r, c) === 0 && grid[r][c] >= 0) { seen.add(r * N + c); todo.push([r, c]); }
    while (todo.length) for (const [a, b] of around(...todo.pop()))
      if (grid[a][b] >= 0 && !seen.has(a * N + b)) { seen.add(a * N + b); todo.push([a, b]); }
    const out = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++)
      if (grid[r][c] >= 0 && !seen.has(r * N + c)) out.push([r, c]);
    return out;
  }

  const px = c => bx + (c + 0.5) * s, py = r => by + (r + 0.5) * s;

  function fling([r, c], col) {
    const a = Math.atan2(r - C, c - C) + (Math.random() - 0.5) * 0.5, v = s * (9 + Math.random() * 9);
    bits.push({ x: px(c), y: py(r), vx: Math.cos(a) * v, vy: Math.sin(a) * v, col, size: 1, life: 1.2, max: 1.2 });
  }

  function land() {
    const [r, c] = shot.cell, col = shot.col;
    grid[r][c] = col; shot = null;
    const hit = group(r, c, col);
    if (hit.length >= 3) {
      for (const [a, b] of hit) {
        grid[a][b] = -1; fling([a, b], col);
        for (let i = 0; i < 4; i++) {
          const q = Math.random() * TAU, v = s * (2 + Math.random() * 5);
          bits.push({ x: px(b), y: py(a), vx: Math.cos(q) * v, vy: Math.sin(q) * v, col, size: 0.28, life: 0.6, max: 0.6 });
        }
      }
      rings.push({ x: px(c), y: py(r), col, t: 0 });
      for (const p of loose()) { const k = grid[p[0]][p[1]]; grid[p[0]][p[1]] = -1; fling(p, k); }
    }
    const left = grid.flat().filter(v => v >= 0).length;
    if (left < 26 || left > 125 || depth(r, c) >= C - 1) fill();
    wait = 0.55;
  }

  function fire() {
    if (shot) return;
    const { cell, end } = trace(angle);
    if (!cell) { fill(); return; }
    shot = { a: angle, end, cell, col: color, t: 1 };
    color = next; next = pick(4); target = null;
    wake();
  }

  function bestAngle() {
    let best = Math.random() * TAU, top = 0;
    for (let i = 0; i < 90; i++) {
      const a = i / 90 * TAU, { cell } = trace(a);
      if (!cell) continue;
      const n = group(cell[0], cell[1], color).length + Math.random() * 0.8;
      if (n > top) { top = n; best = a; }
    }
    return best;
  }

  function orb(x, y, col, k = 1, alpha = 1) {
    const d = s * 1.9 * k;
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprites[col], x - d / 2, y - d / 2, d, d);
    ctx.globalAlpha = 1;
  }

  function frame(inset, width) {
    ctx.lineWidth = width * s; ctx.strokeStyle = 'rgba(184,196,255,.09)';
    ctx.beginPath(); ctx.roundRect(bx + inset * s, by + inset * s, (N - 2 * inset) * s, (N - 2 * inset) * s, s * 0.7); ctx.stroke();
  }

  function draw(now) {
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = '#dde6ff'; ctx.lineWidth = 1.2;
    const mx = px(C), my = py(C);
    for (const p of stars) {
      if (p.x * W > text.l && p.x * W < text.r && p.y * H > text.t && p.y * H < text.b) continue;
      ctx.globalAlpha = p.o; ctx.beginPath(); ctx.moveTo(p.x * W, p.y * H);
      const a = Math.atan2(p.y * H - my, p.x * W - mx);
      ctx.lineTo(p.x * W + Math.cos(a) * p.l, p.y * H + Math.sin(a) * p.l); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(7,9,20,.72)'; ctx.fillRect(bx, by, N * s, N * s);
    frame(3.4, 0.9); frame(5, 0.6);
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (grid[r][c] >= 0) orb(px(c), py(r), grid[r][c]);

    ctx.strokeStyle = 'rgba(232,236,255,.65)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(mx, my, s * 1.45, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#e8ecff';
    const spin = calm.matches ? 0 : now / 2600;
    for (let i = 0; i < 9; i++) {
      const a = spin + i / 9 * TAU;
      ctx.beginPath(); ctx.arc(mx + Math.cos(a) * s * 1.85, my + Math.sin(a) * s * 1.85, s * 0.08, 0, TAU); ctx.fill();
    }
    if (!shot) {
      const { cell, end } = trace(angle);
      ctx.strokeStyle = ctx.fillStyle = COLORS[color];
      ctx.lineWidth = Math.max(1.5, s * 0.09); ctx.setLineDash([s * 0.18, s * 0.22]);
      ctx.beginPath(); ctx.moveTo(mx + Math.cos(angle) * s * 0.7, my + Math.sin(angle) * s * 0.7);
      ctx.lineTo(mx + Math.cos(angle) * s * Math.max(0.7, end - 0.5), my + Math.sin(angle) * s * Math.max(0.7, end - 0.5)); ctx.stroke();
      if (cell) { ctx.beginPath(); ctx.arc(px(cell[1]), py(cell[0]), s * 0.42, 0, TAU); ctx.stroke(); }
      ctx.setLineDash([]);
    }
    orb(mx, my, color, 1.15);
    orb(mx + s * 1.03, my + s * 1.03, next, 0.45);
    if (shot) orb(mx + Math.cos(shot.a) * shot.t * s, my + Math.sin(shot.a) * shot.t * s, shot.col);
    for (const g of rings) {
      ctx.globalAlpha = 1 - g.t; ctx.strokeStyle = COLORS[g.col]; ctx.lineWidth = s * 0.35 * (1 - g.t);
      ctx.beginPath(); ctx.arc(g.x, g.y, s * (0.6 + g.t * 3.4), 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
    }
    for (const b of bits) orb(b.x, b.y, b.col, b.size, Math.min(1, b.life / b.max * 1.6));
  }

  function step(now) {
    raf = 0;
    const dt = Math.min(0.04, (now - last) / 1000 || 0.016); last = now;
    const auto = !calm.matches && now - lastInput > 7000;
    if (shot) { shot.t += dt * 17; if (shot.t >= shot.end) land(); }
    else if (auto) {
      if (target === null) target = bestAngle();
      const d = Math.atan2(Math.sin(target - angle), Math.cos(target - angle));
      angle += Math.sign(d) * Math.min(Math.abs(d), dt * 2.8);
      if (Math.abs(d) < 0.01 && (wait -= dt) <= 0) fire();
    }
    for (const b of bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; }
    bits = bits.filter(b => b.life > 0);
    for (const g of rings) g.t += dt * 1.8;
    rings = rings.filter(g => g.t < 1);
    draw(now);
    if (visible && (!calm.matches || shot || bits.length || rings.length)) wake();
  }
  const wake = () => { if (!raf) raf = requestAnimationFrame(step); };

  function size() {
    const h = hero.getBoundingClientRect(), b = board.getBoundingClientRect();
    const d = Math.min(2, devicePixelRatio || 1);
    W = h.width; H = h.height; bx = b.left - h.left; by = b.top - h.top; s = b.width / N;
    const t = hero.querySelector('.text').getBoundingClientRect();
    text = { l: t.left - h.left - 20, r: t.right - h.left + 10, t: t.top - h.top - 20, b: t.bottom - h.top + 20 };
    cv.width = Math.round(W * d); cv.height = Math.round(H * d); ctx.setTransform(d, 0, 0, d, 0, 0);
    const q = Math.ceil(s * 1.9 * d * 1.15);
    sprites = COLORS.map(col => {
      const o = document.createElement('canvas'); o.width = o.height = q;
      const g = o.getContext('2d'), m = q / 2, r = q / 1.9 * 0.47;
      let f = g.createRadialGradient(m, m, r * 0.8, m, m, m);
      f.addColorStop(0, col + '88'); f.addColorStop(1, col + '00'); g.fillStyle = f; g.fillRect(0, 0, q, q);
      g.fillStyle = col; g.beginPath(); g.arc(m, m, r, 0, TAU); g.fill();
      f = g.createRadialGradient(m - r * 0.3, m - r * 0.35, r * 0.1, m, m, r);
      f.addColorStop(0, 'rgba(255,255,255,.75)'); f.addColorStop(0.35, 'rgba(255,255,255,.12)');
      f.addColorStop(0.6, 'rgba(10,13,30,0)'); f.addColorStop(1, 'rgba(10,13,30,.42)');
      g.fillStyle = f; g.beginPath(); g.arc(m, m, r, 0, TAU); g.fill();
      return o;
    });
    draw(last);
  }

  function aim(e) {
    const b = board.getBoundingClientRect();
    angle = Math.atan2(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2);
    lastInput = performance.now(); target = null; wake();
  }
  board.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') aim(e); });
  board.addEventListener('click', e => { if (e.detail) aim(e); lastInput = performance.now(); fire(); });
  board.addEventListener('keydown', e => {
    const d = { ArrowLeft: -0.09, ArrowRight: 0.09 }[e.key];
    if (d) { e.preventDefault(); angle += d; lastInput = performance.now(); target = null; wake(); }
  });

  stars = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), l: 5 + Math.random() * 12, o: 0.15 + Math.random() * 0.5 }));
  fill();
  const ro = new ResizeObserver(size); ro.observe(hero); ro.observe(board);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) wake(); }); io.observe(hero);
}
// Offer the visitor's own language when the page is in another one.
{
  const bar = document.querySelector('.suggest'), here = document.documentElement.lang.slice(0, 2);
  const want = (navigator.languages || [navigator.language]).map(l => l.slice(0, 2)).find(l => ['pt', 'en', 'es'].includes(l)) || 'en';
  if (want !== here) {
    const [text, href] = { pt: ['Ver esta página em português', '/'], en: ['View this page in English', '/en/'], es: ['Ver esta página en español', '/es/'] }[want];
    const a = document.createElement('a');
    a.href = href; a.lang = want; a.textContent = text;
    bar.append(a); bar.hidden = false;
  }
}
