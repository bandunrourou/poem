// 轻量舆图渲染：复用 assets/maps 的无字底图 + 兰勃特投影，绘制隋唐城邑名称、诗境点位与游踪线
const PROJ = {
  lon0: 100, n: 0.613718806622866, F: 1.947512242481974, rho0: 1.30459767519567,
  xmin: -1.082107977489403, ymax: 0.8189805476402694, scale: 1252.4171583466687
};
const MAP_W = 2600, MAP_H = 1831;
const BASE_W = 760;            // 默认聚焦宽度（覆盖中原与江南主要城邑）
const SVGNS = 'http://www.w3.org/2000/svg';
const PAPER = '#f6f1e7';
const CINNABAR = '#b23a2e';
const TEAL = '#4a8f7b';
const GOLD = '#b08d57';
const INK = '#5a4a3a';

let geoCache = null;
function loadGeo() {
  if (!geoCache) {
    geoCache = fetch('./assets/maps/geo_data.json')
      .then(r => r.json())
      .catch(() => null);
  }
  return geoCache;
}

export function project(lon, lat) {
  const rad = Math.PI / 180;
  const rho = PROJ.F / Math.pow(Math.tan(Math.PI / 4 + (lat * rad) / 2), PROJ.n);
  const theta = PROJ.n * (lon - PROJ.lon0) * rad;
  const X = rho * Math.sin(theta);
  const Y = PROJ.rho0 - rho * Math.cos(theta);
  return { x: (X - PROJ.xmin) * PROJ.scale, y: (PROJ.ymax - Y) * PROJ.scale };
}

export async function createMapView(container) {
  container.innerHTML = '<div class="map-hint">舆图载入中…</div>';
  let svg = null;
  let overlay = null;
  let vb = { x: 0, y: 0, w: MAP_W, h: MAP_H };
  let period = 'suitang';
  let geo = null;
  let lastDraw = null;
  let labelTick = 0;

  function applyViewBox() {
    if (svg) svg.setAttribute('viewBox', vb.x + ' ' + vb.y + ' ' + vb.w + ' ' + vb.h);
  }

  function el(tag, attrs) {
    const n = document.createElementNS(SVGNS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }

  function addTitle(node, text) {
    const t = el('title', {});
    t.textContent = text;
    node.appendChild(t);
  }

  function addText(parent, text, x, y, size, color, bold, anchor) {
    const t = el('text', {
      x, y, 'text-anchor': anchor || 'middle',
      'font-size': size,
      'font-family': 'Songti SC, Noto Serif SC, SimSun, serif',
      'font-weight': bold ? 'bold' : 'normal',
      fill: color,
      stroke: PAPER,
      'stroke-width': Math.max(2, size * 0.25),
      'stroke-linejoin': 'round',
      'paint-order': 'stroke fill'
    });
    t.textContent = text;
    parent.appendChild(t);
    return t;
  }

  // 避让式标注：优先放置高优先级地名，避免文字重叠
  function placeLabel(parent, cx, cy, text, size, color, bold, boxes, minX, minY, maxX, maxY) {
    const w = text.length * size * 1.14 + size * 0.8;
    const h = size * 1.42;
    const off = size * 0.7;
    const candidates = [
      { x: cx + off, y: cy + size * 0.34, anchor: 'start', bx: cx + off * 0.8 },
      { x: cx - off, y: cy + size * 0.34, anchor: 'end', bx: cx - off * 0.8 - w },
      { x: cx, y: cy - size * 0.65, anchor: 'middle', bx: cx - w / 2 },
      { x: cx, y: cy + size * 1.3, anchor: 'middle', bx: cx - w / 2 }
    ];
    for (const c of candidates) {
      const box = { x: c.bx, y: c.y - size, w, h };
      if (box.x < minX || box.x + box.w > maxX || box.y < minY || box.y + box.h > maxY) continue;
      const hit = boxes.some(b =>
        box.x < b.x + b.w + size * 0.3 && box.x + box.w + size * 0.3 > b.x &&
        box.y < b.y + b.h + size * 0.2 && box.y + box.h + size * 0.2 > b.y
      );
      if (!hit) {
        boxes.push(box);
        return addText(parent, text, c.x, c.y, size, color, bold, c.anchor);
      }
    }
    return null;
  }

  function renderOverlay() {
    if (!overlay || !lastDraw) return;
    const { acts, currentIndex, opts } = lastDraw;
    const cleared = new Set((opts && opts.cleared) || []);
    const s = Math.max(0.55, Math.min(1.5, vb.w / BASE_W)); // 随缩放调节标注尺寸，放大后显示更多城名
    const minX = vb.x, minY = vb.y, maxX = vb.x + vb.w, maxY = vb.y + vb.h;
    overlay.innerHTML = '';
    const pts = acts.map(a => project(a.lon, a.lat));
    const boxes = [];

    // 游踪线：两城均已点亮则为朱砂实线，否则青绿虚线
    for (let i = 0; i < acts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const done = cleared.has(acts[i].actNo) && cleared.has(acts[i + 1].actNo);
      overlay.appendChild(el('line', {
        x1: a.x, y1: a.y, x2: b.x, y2: b.y,
        stroke: done ? CINNABAR : TEAL,
        'stroke-width': (done ? 3.2 : 1.8) * s,
        'stroke-dasharray': done ? '0' : (7 * s + ' ' + 5 * s),
        'stroke-linecap': 'round', opacity: done ? 0.85 : 0.5
      }));
    }

    // 诗境城市：完成挑战即点亮（朱砂实点 + 赭金光晕），未点亮为空心待挑战
    acts.forEach((a, i) => {
      const p = pts[i];
      const lit = cleared.has(a.actNo);
      const isCur = i === currentIndex;
      const g = el('g', { class: 'poem-site' + (lit ? ' lit' : '') + (isCur ? ' current' : '') });
      const tip = '第 ' + a.actNo + ' 幕《' + a.title + '》· ' + (a.placeName || '') + (lit ? '（已点亮）' : '（待挑战）');
      if (lit) {
        g.appendChild(el('circle', { cx: p.x, cy: p.y, r: 15 * s, fill: GOLD, opacity: 0.3 }));
        g.appendChild(el('circle', { cx: p.x, cy: p.y, r: 11 * s, fill: 'none', stroke: GOLD, 'stroke-width': 1.8 * s, opacity: 0.9 }));
      } else if (isCur) {
        g.appendChild(el('circle', { cx: p.x, cy: p.y, r: 13 * s, fill: 'none', stroke: CINNABAR, 'stroke-width': 1.6 * s, 'stroke-dasharray': (4 * s + ' ' + 3 * s), opacity: 0.85 }));
      }
      g.appendChild(el('circle', {
        cx: p.x, cy: p.y, r: (lit || isCur ? 8.5 : 6.5) * s,
        fill: lit ? CINNABAR : PAPER,
        stroke: lit || isCur ? CINNABAR : '#c98a7e',
        'stroke-width': (lit || isCur ? 2.6 : 1.8) * s
      }));
      const num = el('text', {
        x: p.x, y: p.y + 3.4 * s, 'text-anchor': 'middle',
        'font-size': (lit || isCur ? 9.5 : 8) * s, 'font-weight': 'bold',
        fill: lit ? '#fffdf8' : (isCur ? CINNABAR : '#a6746b')
      });
      num.textContent = a.actNo;
      g.appendChild(num);
      const label = placeLabel(g, p.x, p.y, a.placeName || a.title, (lit || isCur ? 17 : 14) * s,
        lit || isCur ? CINNABAR : INK, lit || isCur, boxes, minX, minY, maxX, maxY);
      if (label) addTitle(label, tip);
      addTitle(g, tip);
      overlay.appendChild(g);
    });

    // 其他城邑：按时期从 geo_data.json 读取；与诗境城市重合者不再重复标注
    const settlements = geo && Array.isArray(geo.settlements)
      ? geo.settlements.filter(x => x.periods && x.periods.includes(period))
      : [];
    const rank = { capital: 3, city: 2, port: 1, commandery: 1, fort: 1, site: 0, landmark: 0, clan: 0 };
    const items = settlements.map(x => Object.assign({ pt: project(x.lon, x.lat) }, x))
      .filter(x => pts.every(p => Math.hypot(p.x - x.pt.x, p.y - x.pt.y) > 18))
      .sort((a, b) => (rank[b.kind] || 0) - (rank[a.kind] || 0) || a.name.length - b.name.length);

    for (const x of items) {
      const isCapital = x.kind === 'capital';
      const tip = x.name + (x.modern ? '（今' + x.modern + '）' : '');
      const dot = el('circle', {
        cx: x.pt.x, cy: x.pt.y, r: (isCapital ? 3.4 : 2.3) * s,
        fill: isCapital ? TEAL : '#7a7365',
        stroke: PAPER, 'stroke-width': 1.2 * s, opacity: 0.9
      });
      addTitle(dot, tip);
      overlay.appendChild(dot);
      const t = placeLabel(overlay, x.pt.x, x.pt.y, x.name, (isCapital ? 15 : 13) * s,
        isCapital ? '#3d6b5c' : '#5a4a3a', isCapital, boxes, minX, minY, maxX, maxY);
      if (t) addTitle(t, tip);
    }
  }

  function enableInteract() {
    if (!svg) return;
    let dragging = false, lastX = 0, lastY = 0;
    svg.style.cursor = 'grab';
    svg.addEventListener('mousedown', (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; svg.style.cursor = 'grabbing'; });
    window.addEventListener('mouseup', () => { dragging = false; if (svg) svg.style.cursor = 'grab'; });
    window.addEventListener('mousemove', (e) => {
      if (!dragging || !svg) return;
      const rect = svg.getBoundingClientRect();
      const dx = (e.clientX - lastX) * (vb.w / rect.width);
      const dy = (e.clientY - lastY) * (vb.h / rect.height);
      vb.x -= dx; vb.y -= dy;
      lastX = e.clientX; lastY = e.clientY;
      applyViewBox();
    });
    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      const px = vb.x + (e.clientX - rect.left) * (vb.w / rect.width);
      const py = vb.y + (e.clientY - rect.top) * (vb.h / rect.height);
      const factor = e.deltaY < 0 ? 0.85 : 1.18;
      const nw = Math.max(220, Math.min(MAP_W, vb.w * factor));
      const nh = nw * (MAP_H / MAP_W);
      vb.x = px - (px - vb.x) * (nw / vb.w);
      vb.y = py - (py - vb.y) * (nh / vb.h);
      vb.w = nw; vb.h = nh;
      applyViewBox();
      const tick = ++labelTick;
      requestAnimationFrame(() => { if (tick === labelTick) renderOverlay(); });
    }, { passive: false });
  }

  async function load(p) {
    try {
      period = p || 'suitang';
      const [txt, geoData] = await Promise.all([
        fetch('./assets/maps/' + period + '_clean.svg').then(r => r.text()),
        loadGeo()
      ]);
      geo = geoData;
      container.innerHTML = '<div class="map-scroll"></div>';
      const scroll = container.querySelector('.map-scroll');
      scroll.innerHTML = txt;
      svg = scroll.querySelector('svg');
      svg.removeAttribute('width'); svg.removeAttribute('height');
      svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
      svg.style.width = '100%';
      svg.style.height = '100%';
      vb = { x: 0, y: 0, w: MAP_W, h: MAP_H };
      applyViewBox();
      overlay = document.createElementNS(SVGNS, 'g');
      overlay.setAttribute('id', 'shiyun-overlay');
      svg.appendChild(overlay);
      enableInteract();
    } catch (e) {
      container.innerHTML = '<div class="map-hint">舆图资产未就绪</div>';
      svg = null; overlay = null;
    }
  }

  function draw(acts, currentIndex, opts) {
    lastDraw = { acts, currentIndex, opts };
    // 当前幕聚焦（限制在底图范围内）
    const pts = acts.map(a => project(a.lon, a.lat));
    if (currentIndex >= 0 && pts[currentIndex]) {
      const p = pts[currentIndex];
      const w = BASE_W, h = w * (MAP_H / MAP_W);
      vb = {
        x: Math.max(0, Math.min(MAP_W - w, p.x - w / 2)),
        y: Math.max(0, Math.min(MAP_H - h, p.y - h / 2)),
        w, h
      };
      applyViewBox();
    }
    renderOverlay();
  }

  return { load, draw };
}
