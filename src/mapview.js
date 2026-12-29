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

// 舆图只标古地名，去掉“（今××）”一类的今地备注
export function plainName(name) {
  return String(name == null ? '' : name)
    .replace(/（今[^）]*）/g, '')
    .replace(/\(今[^)]*\)/g, '')
    .trim();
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
  // 视窗比例跟随容器：手机竖屏、平板竖屏、宽屏桌面上都不裁掉两侧地名
  let viewAspect = MAP_W / MAP_H;
  const BASE_H = BASE_W * (MAP_H / MAP_W);

  function applyViewBox() {
    if (svg) svg.setAttribute('viewBox', vb.x + ' ' + vb.y + ' ' + vb.w + ' ' + vb.h);
  }

  // 容器宽高比（限制在不受极端窗口影响的范围内），用于让 viewBox 与容器同比例
  function containerAspect() {
    try {
      const r = container.getBoundingClientRect();
      if (r.width > 40 && r.height > 40) {
        return Math.min(2.6, Math.max(0.42, r.width / r.height));
      }
    } catch (e) { /* 无法度量时退回底图比例 */ }
    return MAP_W / MAP_H;
  }

  // 按容器比例算出「至少包含默认聚焦窗口」的视窗，避免 slice 裁切
  function fitWindow(aspect) {
    const a = aspect || viewAspect || (MAP_W / MAP_H);
    let w = Math.max(BASE_W, BASE_H * a);
    let h = w / a;
    if (h > MAP_H * 0.96) { h = MAP_H * 0.96; w = h * a; }
    if (w > MAP_W * 0.96) { w = MAP_W * 0.96; h = w / a; }
    return { w, h };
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
  function placeLabel(parent, cx, cy, text, size, color, bold, boxes, minX, minY, maxX, maxY, pad, force, skip) {
    const w = text.length * size * 1.14 + size * 0.8;
    const h = size * 1.42;
    const off = size * 0.7 + (pad || 0);
    const vpad = (pad || 0) * 0.6;
    const candidates = [
      { x: cx + off, y: cy + size * 0.34, anchor: 'start', bx: cx + off * 0.8 },
      { x: cx - off, y: cy + size * 0.34, anchor: 'end', bx: cx - off * 0.8 - w },
      { x: cx, y: cy - size * 0.65 - vpad, anchor: 'middle', bx: cx - w / 2 },
      { x: cx, y: cy + size * 1.3 + vpad, anchor: 'middle', bx: cx - w / 2 },
      { x: cx + off * 0.9, y: cy - size * 0.5 - vpad * 0.6, anchor: 'start', bx: cx + off * 0.8 },
      { x: cx - off * 0.9, y: cy - size * 0.5 - vpad * 0.6, anchor: 'end', bx: cx - off * 0.8 - w },
      { x: cx + off * 0.9, y: cy + size * 1.15 + vpad * 0.6, anchor: 'start', bx: cx + off * 0.8 },
      { x: cx - off * 0.9, y: cy + size * 1.15 + vpad * 0.6, anchor: 'end', bx: cx - off * 0.8 - w }
    ];
    const tryPlace = (cands) => {
      for (const c of cands) {
        const box = { x: c.bx, y: c.y - size, w, h };
        if (box.x < minX || box.x + box.w > maxX || box.y < minY || box.y + box.h > maxY) continue;
        const hit = boxes.some(b => b !== skip &&
          box.x < b.x + b.w + size * 0.3 && box.x + box.w + size * 0.3 > b.x &&
          box.y < b.y + b.h + size * 0.2 && box.y + box.h + size * 0.2 > b.y
        );
        if (!hit) {
          boxes.push(box);
          return addText(parent, text, c.x, c.y, size, color, bold, c.anchor);
        }
      }
      return null;
    };
    const near = tryPlace(candidates);
    if (near) return near;
    // 一圈放不下（如长安/渭城/辋川这类相近点位错开后仍挤）：再向外放一圈，宁可远一点也不丢地名
    const far = candidates.map(c => {
      const x = c.x + (c.x - cx) * 0.85;
      const y = c.y + (c.y - cy) * 0.85;
      const bx = c.anchor === 'middle' ? x - w / 2 : (c.anchor === 'start' ? x : x - w);
      return { x, y, anchor: c.anchor, bx };
    });
    const wider = tryPlace(far);
    if (wider) return wider;
    // 诗境合一点位：实在挤不下时仍在地点上方标出，避免点名缺失；其他城邑宁可省略
    if (!force) return null;
    const c0 = candidates[2];
    boxes.push({ x: c0.bx, y: c0.y - size, w, h });
    return addText(parent, text, c0.x, c0.y - size * 0.4, size, color, bold, c0.anchor);
  }

  // 轻微错开：不同地名在舆图上挤成一团（默认缩放下相距约十来个像素）时，
  // 沿连线方向把点位推开到最小间距，圆点、光晕与"1/6/9"字样不再互压。
  // 位移有上限，只做“轻微错开”，不改变各处的大致地理关系。
  // 当前 viewBox 下「一个屏幕像素 = 多少个图内单位」，用于把错开幅度换算成屏幕视觉大小
  function unitsPerPixel() {
    try {
      const rect = svg && svg.getBoundingClientRect ? svg.getBoundingClientRect() : null;
      if (rect && rect.width > 60) return vb.w / rect.width;
    } catch (e) { /* 无 DOM 度量时退回 1:1 */ }
    return 1;
  }

  function separateSites(groups, s, radii, k) {
    if (!groups || groups.length < 2) return;
    const scale = k > 0 ? k : 1;      // 每个屏幕像素对应的图内单位，保证错开幅度在任何缩放下都“轻微且可见”
    const maxShift = 9 * scale;
    const home = groups.map(g => ({ x: g.x, y: g.y }));
    // 目标间距：两圆点外径之和，且不小于 18 个屏幕像素（相当于两个 8px 半径的圆点仍留 2px 空隙）
    const gapOf = (i, j) => Math.max(18 * scale,
      (radii[i] || 6.8 * s) + (radii[j] || 6.8 * s) + 1.2 * s);
    const clamp = (g, i) => {
      const dx = g.x - home[i].x, dy = g.y - home[i].y;
      const d = Math.hypot(dx, dy);
      if (d > maxShift) {
        g.x = home[i].x + (dx / d) * maxShift;
        g.y = home[i].y + (dy / d) * maxShift;
      }
      g.x = Math.max(4 * s, Math.min(MAP_W - 4 * s, g.x));
      g.y = Math.max(4 * s, Math.min(MAP_H - 4 * s, g.y));
    };
    for (let pass = 0; pass < 6; pass++) {
      let moved = false;
      for (let i = 0; i < groups.length; i++) {
        for (let j = i + 1; j < groups.length; j++) {
          const A = groups[i], B = groups[j];
          const minGap = gapOf(i, j);
          let dx = B.x - A.x, dy = B.y - A.y;
          let d = Math.hypot(dx, dy);
          if (d >= minGap) continue;
          if (d < 0.01) { // 投影后完全重合的不同地名：按序号取一个固定方向，避免除零
            const ang = (i * 2.399963 + j * 0.7) % (Math.PI * 2);
            dx = Math.cos(ang); dy = Math.sin(ang); d = 1;
          }
          const need = (minGap - d) / 2 + 0.05;
          const ux = dx / d, uy = dy / d;
          A.x -= ux * need; A.y -= uy * need;
          B.x += ux * need; B.y += uy * need;
          clamp(A, i); clamp(B, j);
          moved = true;
        }
      }
      if (!moved) break;
    }
  }

  function renderOverlay() {
    if (!overlay || !lastDraw) return;
    const { acts, currentIndex, opts } = lastDraw;
    const cleared = new Set((opts && opts.cleared) || []);
    const s = Math.max(0.55, Math.min(1.5, vb.w / BASE_W)); // 随缩放调节标注尺寸，放大后显示更多城名
    const minX = vb.x, minY = vb.y, maxX = vb.x + vb.w, maxY = vb.y + vb.h;
    overlay.innerHTML = '';
    const rawPts = acts.map(a => project(a.lon, a.lat));
    const boxes = [];

    // 诗境城市：坐标重合（同一城邑）的多幕合并为一个点位，圆点内以“1/6/9”小字列出幕次
    const groups = [];
    acts.forEach((a, i) => {
      const p = rawPts[i];
      const nm = plainName(a.placeName) || plainName(a.title);
      // 归属判定：投影距离 3px 以内视为同一城邑（容许同城坐标的细微差异）
      let grp = groups.find(g => Math.hypot(g.x - p.x, g.y - p.y) < 3);
      if (!grp) { grp = { x: p.x, y: p.y, names: [], items: [] }; groups.push(grp); }
      grp.names.push(nm);
      grp.items.push({ a, i });
    });
    // 不同地名却挤在一处（如王维的长安/渭城/辋川）时轻微错开，圆点与光晕不再互压
    const radii = groups.map(g => {
      const multi = g.items.length > 1;
      const anyLit = g.items.some(it => cleared.has(it.a.actNo));
      const isCur = g.items.some(it => it.i === currentIndex);
      if (multi) return 11.5 * Math.max(1, s);       // “1/6/9”字样的合一点位
      return (anyLit ? 10 : (isCur ? 13 : 6.8)) * s;  // 含光晕外径的估算
    });
    separateSites(groups, s, radii, unitsPerPixel());
    const groupOf = new Map();
    groups.forEach(g => g.items.forEach(it => groupOf.set(it.i, g)));
    const pts = acts.map((a, i) => {
      const g = groupOf.get(i);
      return g ? { x: g.x, y: g.y } : rawPts[i];
    });

    // 游踪线：两城均已点亮则为朱砂虚线，否则青绿虚线
    for (let i = 0; i < acts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const done = cleared.has(acts[i].actNo) && cleared.has(acts[i + 1].actNo);
      overlay.appendChild(el('line', {
        x1: a.x, y1: a.y, x2: b.x, y2: b.y,
        stroke: done ? CINNABAR : TEAL,
        'stroke-width': (done ? 2.6 : 1.8) * s,
        'stroke-dasharray': done ? (6 * s + ' ' + 4.5 * s) : (7 * s + ' ' + 5 * s),
        'stroke-linecap': 'round', opacity: done ? 0.85 : 0.5
      }));
    }
    // 点位与地名的分层：地名统一画在点位之上，避免被相邻城邑的点压住
    const dotLayer = el('g', { class: 'site-dots' });
    const labelLayer = el('g', { class: 'site-labels' });
    overlay.appendChild(dotLayer);
    overlay.appendChild(labelLayer);
    const drawSite = (grp) => {
      const p = { x: grp.x, y: grp.y };
      const items = grp.items;
      const nums = items.map(it => it.a.actNo).sort((x, y) => x - y);
      const multi = nums.length > 1;
      const anyLit = items.some(it => cleared.has(it.a.actNo));
      const isCur = items.some(it => it.i === currentIndex);
      // 地名取组内出现次数最多的写法（“辋川鹿柴/辋川/辋川竹里馆”合并后显示“辋川”）
      const freq = new Map();
      grp.names.forEach(n => freq.set(n, (freq.get(n) || 0) + 1));
      grp.name = grp.names.slice().sort((x, y) => (freq.get(y) - freq.get(x)) || (x.length - y.length) || x.localeCompare(y))[0];
      const g = el('g', { class: 'poem-site' + (anyLit ? ' lit' : '') + (isCur ? ' current' : '') });
      const tip = items.map(it => '第 ' + it.a.actNo + ' 幕《' + it.a.title + '》'
        + (cleared.has(it.a.actNo) ? '（已点亮）' : '（待挑战）')).join('　');
      const chars = nums.join('/').length;
      // 合一点位的尺寸按“屏幕像素”稳住：放大舆图时点位不再缩小，字号仍可读
      const u = multi ? Math.max(1, s) : s;
      let r, fs, dy;
      if (multi) {
        // 多幕同城：字号随字数缩小，点位半径按文字实际宽度撑开（有上限）
        fs = (chars <= 3 ? 7 : chars <= 5 ? 6.4 : chars <= 7 ? 5.8 : 5.2) * u;
        r = Math.min(11.5 * u, chars * fs * 0.3 + 2.4 * u);
        const fit = (2 * r - 3.4 * u) / (chars * 0.56);
        if (fs > fit) fs = Math.max(4.4 * u, fit);
        dy = fs * 0.36;
      } else {
        r = (anyLit ? 6.5 : (isCur ? 8.5 : 6.5)) * s;
        fs = (anyLit ? 7 : (isCur ? 9.5 : 8)) * s;
        dy = (isCur ? 3.4 : 2.6) * s;
      }
      // 多幕点位加一圈纸色隔离环，避免与相邻城邑的点互相压住
      if (multi) {
        g.appendChild(el('circle', { cx: p.x, cy: p.y, r: r + 1.6 * u, fill: PAPER, stroke: '#e6d6b8', 'stroke-width': 0.8 * u, opacity: 0.95 }));
      }
      if (anyLit) {
        g.appendChild(el('circle', { cx: p.x, cy: p.y, r: r + 3.5 * u, fill: GOLD, opacity: 0.26 }));
        g.appendChild(el('circle', { cx: p.x, cy: p.y, r: r + 1.6 * u, fill: 'none', stroke: GOLD, 'stroke-width': 1.2 * u, opacity: 0.85 }));
      } else if (isCur) {
        g.appendChild(el('circle', { cx: p.x, cy: p.y, r: r + 4.5 * u, fill: 'none', stroke: CINNABAR, 'stroke-width': 1.6 * u, 'stroke-dasharray': (4 * u + ' ' + 3 * u), opacity: 0.85 }));
      }
      g.appendChild(el('circle', {
        cx: p.x, cy: p.y, r,
        fill: anyLit ? CINNABAR : PAPER,
        stroke: anyLit || isCur ? CINNABAR : '#c98a7e',
        'stroke-width': (anyLit ? 1.8 : (isCur ? 2.6 : 1.8)) * u
      }));
      const num = el('text', {
        x: p.x, y: p.y + dy, 'text-anchor': 'middle',
        'font-size': fs, 'font-weight': 'bold',
        fill: anyLit ? '#fffdf8' : (isCur ? CINNABAR : '#a6746b')
      });
      if (multi) {
        nums.forEach((n, k) => {
          const ts = el('tspan', {});
          const lit = cleared.has(n);
          ts.setAttribute('fill', anyLit
            ? (lit ? '#fffdf8' : '#f6d2c6')
            : (isCur ? CINNABAR : '#a6746b'));
          ts.setAttribute('opacity', anyLit && !lit ? '0.85' : '1');
          ts.textContent = (k ? '/' : '') + n;
          num.appendChild(ts);
        });
      } else {
        num.textContent = nums[0];
      }
      g.appendChild(num);
      addTitle(g, tip);
      dotLayer.appendChild(g);
      // 点位本身占位，后面的地名（含自己的）须避开
      const pad0 = 1.4 * s;
      const dotBox = { x: p.x - r - pad0, y: p.y - r - pad0, w: (r + pad0) * 2, h: (r + pad0) * 2 };
      boxes.push(dotBox);
      return { p, r, tip, name: grp.name, anyLit, isCur, multi, dotBox };
    };
    // 先画单幕点位，再画多幕合一点位，保证“1/6/9”字样不被相邻点位压住
    const sites = [];
    groups.filter(grp => grp.items.length === 1).forEach(grp => sites.push(drawSite(grp)));
    groups.filter(grp => grp.items.length > 1).forEach(grp => sites.push(drawSite(grp)));
    // 地名统一在点位之上排布，且避开所有点位
    sites.forEach(site => {
      const lsize = site.anyLit ? 13 : (site.isCur ? 17 : 14);
      const lcolor = site.anyLit ? '#5a4a3a' : (site.isCur ? CINNABAR : INK);
      const label = placeLabel(labelLayer, site.p.x, site.p.y, site.name, lsize * s,
        lcolor, site.isCur, boxes, minX, minY, maxX, maxY, Math.max(0, site.r - 5 * s), true, site.dotBox);
      if (label) addTitle(label, site.tip);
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
      const tip = plainName(x.name);
      const dot = el('circle', {
        cx: x.pt.x, cy: x.pt.y, r: (isCapital ? 3.4 : 2.3) * s,
        fill: isCapital ? TEAL : '#7a7365',
        stroke: PAPER, 'stroke-width': 1.2 * s, opacity: 0.9
      });
      addTitle(dot, tip);
      dotLayer.appendChild(dot);
      const t = placeLabel(labelLayer, x.pt.x, x.pt.y, x.name, (isCapital ? 15 : 13) * s,
        isCapital ? '#3d6b5c' : '#5a4a3a', isCapital, boxes, minX, minY, maxX, maxY);
      if (t) addTitle(t, tip);
    }
  }

  function enableInteract() {
    if (!svg) return;
    // 鼠标拖拽 + 滚轮缩放；手机单指平移 + 双指捏合缩放
    svg.style.cursor = 'grab';
    svg.style.touchAction = 'none';
    const pointers = new Map();      // pointerId -> { x, y }
    let pinchStart = null;           // { dist, w, cx, cy }
    let zoomTick = 0;

    const zoomRedraw = () => {
      const tick = ++zoomTick;
      requestAnimationFrame(() => { if (tick === zoomTick) renderOverlay(); });
    };
    // 以图内锚点缩放：锚点下的地理位置在缩放前后保持不动
    const zoomAt = (targetW, anchorX, anchorY) => {
      const a = viewAspect || (MAP_W / MAP_H);
      const nw = Math.max(220, Math.min(MAP_W, targetW));
      const nh = Math.min(MAP_H, nw / a);
      vb.x = anchorX - (anchorX - vb.x) * (nw / vb.w);
      vb.y = anchorY - (anchorY - vb.y) * (nh / vb.h);
      vb.w = nw; vb.h = nh;
      applyViewBox();
      zoomRedraw();
    };

    svg.addEventListener('pointerdown', (e) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (svg.setPointerCapture) { try { svg.setPointerCapture(e.pointerId); } catch (_) { /* 部分环境不支持捕获 */ } }
      if (pointers.size === 1) svg.style.cursor = 'grabbing';
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchStart = { dist: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)), w: vb.w, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      }
    });

    svg.addEventListener('pointermove', (e) => {
      if (!svg || !pointers.has(e.pointerId)) return;
      const prev = pointers.get(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const rect = svg.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      if (pointers.size === 1) {
        vb.x -= (e.clientX - prev.x) * (vb.w / rect.width);
        vb.y -= (e.clientY - prev.y) * (vb.h / rect.height);
        applyViewBox();
      } else if (pointers.size === 2 && pinchStart) {
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const anchorX = vb.x + (pinchStart.cx - rect.left) * (vb.w / rect.width);
        const anchorY = vb.y + (pinchStart.cy - rect.top) * (vb.h / rect.height);
        zoomAt(pinchStart.w * (pinchStart.dist / Math.max(24, dist)), anchorX, anchorY);
      }
    });

    const release = (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      if (svg && svg.releasePointerCapture) { try { svg.releasePointerCapture(e.pointerId); } catch (_) { /* 已释放 */ } }
      if (pointers.size < 2) pinchStart = null;
      if (pointers.size === 0 && svg) svg.style.cursor = 'grab';
    };
    svg.addEventListener('pointerup', release);
    svg.addEventListener('pointercancel', release);

    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      const px = vb.x + (e.clientX - rect.left) * (vb.w / rect.width);
      const py = vb.y + (e.clientY - rect.top) * (vb.h / rect.height);
      const factor = e.deltaY < 0 ? 0.85 : 1.18;
      zoomAt(vb.w * factor, px, py);
    }, { passive: false });

    // 旋转屏幕 / 改变窗口尺寸后重新贴合容器比例（只按比例变化重绘，避免抖动）
    if (typeof ResizeObserver !== 'undefined') {
      let lastAspect = viewAspect;
      const ro = new ResizeObserver(() => {
        const a = containerAspect();
        if (Math.abs(a - lastAspect) / lastAspect < 0.07) return;
        lastAspect = a;
        if (lastDraw && lastDraw.currentIndex >= 0) {
          draw(lastDraw.acts, lastDraw.currentIndex, lastDraw.opts);
        }
      });
      ro.observe(container);
    }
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
      viewAspect = containerAspect();
      const fit = fitWindow(viewAspect);
      const w = fit.w, h = fit.h;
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
