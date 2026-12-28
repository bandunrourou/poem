// 舆图城邑标注与「点亮城市」规则测试（DOM 桩，无需浏览器）
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMapView } from '../src/mapview.js';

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
check('已点亮城市之间有朱砂实线', nodes2.some(n => n.tagName === 'line' && n._attrs.stroke === '#b23a2e'
  && n._attrs['stroke-dasharray'] === '0'));

console.log(ok ? '=== 舆图标注测试 ALL PASS ===' : '=== SOME FAILED ===');
process.exit(ok ? 0 : 1);
