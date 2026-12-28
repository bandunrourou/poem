// 舆图城邑标注与「点亮城市」规则测试（DOM 桩，无需浏览器）
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMapView, project } from '../src/mapview.js';

const __dir = dirname(fileURLToPath(import.meta.url));
const root = join(__dir, '..');

function makeNode(tag = 'div') {
  const node = {
    tagName: tag,
    _attrs: {},
    children: [],
    textContent: '',
    style: {},
    setAttribute(k, v) { this._attrs[k] = String(v); },
    getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; },
    removeAttribute(k) { delete this._attrs[k]; },
    appendChild(c) { this.children.push(c); return c; },
    addEventListener() {},
    set innerHTML(v) { this.children.length = 0; this._html = String(v); },
    get innerHTML() { return this._html || ''; },
    querySelector(sel) {
      if (sel === 'svg') return this.children.find(c => c.tagName === 'svg') || null;
      return null;
    }
  };
  return node;
}

const svg = makeNode('svg');
const scroll = makeNode('div');
scroll.appendChild(svg);
scroll.innerHTML = '';
const container = makeNode('div');
container.appendChild(scroll);
container.innerHTML = '<div class="map-scroll"></div>';
// 模拟 innerHTML 重置后仍保留场景所需的 scroll / svg 节点
const origContainerSet = Object.getOwnPropertyDescriptor(container, 'innerHTML').set;
Object.defineProperty(container, 'innerHTML', {
  get() { return container._html || ''; },
  set(v) { origContainerSet.call(container, v); container.children.push(scroll); }
});
const origScrollSet = Object.getOwnPropertyDescriptor(scroll, 'innerHTML').set;
Object.defineProperty(scroll, 'innerHTML', {
  get() { return scroll._html || ''; },
  set(v) { origScrollSet.call(scroll, v); scroll.children.push(svg); }
});
container.querySelector = (sel) => sel === '.map-scroll' ? scroll : null;

const svgText = readFileSync(join(root, 'assets/maps/suitang_clean.svg'), 'utf-8');
const geoText = readFileSync(join(root, 'assets/maps/geo_data.json'), 'utf-8');
globalThis.document = {
  createElementNS(_ns, tag) { return makeNode(tag); },
  createElement(tag) { return makeNode(tag); }
};
globalThis.window = { addEventListener() {} };
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.endsWith('.svg')) return { ok: true, text: async () => svgText };
  if (u.endsWith('geo_data.json')) return { ok: true, json: async () => JSON.parse(geoText) };
  throw new Error('unexpected fetch: ' + u);
};

const acts = [
  { actNo: 1, actId: 'libai-01', title: '望庐山瀑布', placeName: '庐山', lon: 115.99, lat: 29.55 },
  { actNo: 2, actId: 'libai-02', title: '静夜思', placeName: '扬州', lon: 119.42, lat: 32.39 },
  { actNo: 3, actId: 'libai-03', title: '早发白帝城', placeName: '白帝城（奉节）', lon: 109.57, lat: 31.02 }
];

let ok = true;
function check(name, cond) { console.log((cond ? 'PASS ' : 'FAIL ') + name); ok = ok && cond; }
function walk(node, out = []) {
  out.push(node);
  for (const c of node.children) walk(c, out);
  return out;
}

const mv = await createMapView(container);
await mv.load('suitang');
mv.draw(acts, 1, { cleared: [1] });

const overlay = svg.children.find(c => c._attrs.id === 'shiyun-overlay');
const nodes = walk(overlay);
const labels = nodes.filter(n => n.tagName === 'text').map(n => n.textContent);
const sites = nodes.filter(n => n.tagName === 'g' && (n._attrs.class || '').includes('poem-site'));

check('显示隋唐其他城邑名称（长安/洛阳/成都/广州番禺）',
  ['长安', '洛阳', '成都', '番禺'].every(name => labels.includes(name)));
check('显示诗境城市名称（庐山/扬州/白帝城（奉节））',
  ['庐山', '扬州', '白帝城（奉节）'].every(name => labels.includes(name)));
check('不在地图上直接绘制诗名标签', !labels.includes('望庐山瀑布') && !labels.includes('静夜思'));
check('完成第1幕仅点亮庐山', sites.filter(g => (g._attrs.class || '').includes('lit')).length === 1
  && sites[0]._attrs.class.includes('lit') && !sites[1]._attrs.class.includes('lit'));
check('第2幕标记为本幕待挑战', sites[1]._attrs.class.includes('current'));

mv.draw(acts, 2, { cleared: [1, 2] });
const nodes2 = walk(overlay);
const sites2 = nodes2.filter(n => n.tagName === 'g' && (n._attrs.class || '').includes('poem-site'));
check('完成两幕后点亮两座城市', sites2.filter(g => (g._attrs.class || '').includes('lit')).length === 2);
check('已点亮城市之间有朱砂虚线', nodes2.some(n => n.tagName === 'line' && n._attrs.stroke === '#b23a2e'
  && n._attrs['stroke-dasharray'] && n._attrs['stroke-dasharray'] !== '0'));

// —— 相近点位的轻微错开：王维的长安、渭城、辋川在默认缩放下仅相距 4~12 像素 ——
const nearActs = [
  { actNo: 1, actId: 'wangwei-01', title: '九月九日忆山东兄弟', placeName: '长安', lon: 108.94, lat: 34.27 },
  { actNo: 2, actId: 'wangwei-07', title: '送元二使安西', placeName: '渭城（咸阳）', lon: 108.71, lat: 34.33 },
  { actNo: 3, actId: 'wangwei-09', title: '山居秋暝', placeName: '辋川（今陕西蓝田）', lon: 109.32, lat: 34.15 }
];
mv.draw(nearActs, 0, { cleared: [1, 2] });
const nodes3 = walk(overlay);
const sites3 = nodes3.filter(n => n.tagName === 'g' && (n._attrs.class || '').includes('poem-site'));
const centers = sites3.map(g => {
  const cs = g.children.filter(c => c.tagName === 'circle');
  const main = cs[cs.length - 1];
  return { x: Number(main._attrs.cx), y: Number(main._attrs.cy) };
});
const raw = nearActs.map(a => project(a.lon, a.lat));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const rawGaps = [[0, 1], [0, 2], [1, 2]].map(([i, j]) => dist(raw[i], raw[j]));
const gaps = [[0, 1], [0, 2], [1, 2]].map(([i, j]) => dist(centers[i], centers[j]));
const shifts = centers.map((c, i) => dist(c, raw[i]));

check('长安/渭城/辋川原始投影确实挤在十来个像素内（4~12px）',
  rawGaps.every(d => d > 3 && d < 12));
check('相近点位已轻微错开：两两中心间距 ≥ 11px',
  gaps.every(d => d >= 11));
check('错开幅度轻微：单点位移不超过 10px，地理关系不乱',
  shifts.every(d => d <= 10));
check('错开后三个地名仍全部标出', ['长安', '渭城', '辋川']
  .every(name => walk(overlay).some(n => n.tagName === 'text' && String(n.textContent).includes(name))));

console.log(ok ? '=== 舆图标注测试 ALL PASS ===' : '=== SOME FAILED ===');
process.exit(ok ? 0 : 1);
