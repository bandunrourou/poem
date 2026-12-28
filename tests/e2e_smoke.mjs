// 前端启动流程 DOM 桩冒烟：加载 main.js，执行 boot()，验证卷首页与引导交互（离线自动降级，无需后端）
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = dirname(fileURLToPath(import.meta.url));
const root = join(__dir, '..');

// 李白收录数按数据实时计算，避免后续补幕时写死数字
const _anth = JSON.parse(readFileSync(join(root, 'data/poets/anthology.json'), 'utf8'));
const _libai = _anth.eras.flatMap(e => e.poets).find(p => p.name === '李白');
const LIBAI_TOTAL = _libai.works.length;
const LIBAI_TB = _libai.works.filter(w => w.textbook).length;

function parseEls(html) {
  const out = [];
  const re = /<([a-z][a-z0-9-]*)\b([^>]*)>/gi;
  let m;
  while ((m = re.exec(html))) {
    const attrs = {};
    const are = /([a-zA-Z0-9_:-]+)="([^"]*)"/g;
    let a;
    while ((a = are.exec(m[2]))) attrs[a[1]] = a[2];
    out.push(makeEl(attrs));
  }
  return out;
}

function makeEl(attrs = {}) {
  const listeners = {};
  const el = {
    _html: '',
    _parsed: [],
    _attrs: Object.assign({}, attrs),
    _children: [],
    get id() { return this._attrs.id || ''; },
    set id(v) { this._attrs.id = String(v); },
    set innerHTML(v) { this._html = String(v); this._parsed = parseEls(this._html); },
    get innerHTML() { return this._html; },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
    querySelectorAll(sel) {
      if (sel === 'svg') return [];
      return this._parsed.filter(e => match(e, sel));
    },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener() {},
    click() { (listeners.click || []).forEach(fn => fn()); },
    dispatch(type, ev = {}) { (listeners[type] || []).forEach(fn => fn(ev)); },
    remove() {
      const i = appEl._children.indexOf(el);
      if (i >= 0) appEl._children.splice(i, 1);
    },
    getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; },
    setAttribute(k, v) { this._attrs[k] = v; },
    removeAttribute(k) { delete this._attrs[k]; },
    appendChild(child) { this._children.push(child); },
    focus() {},
    classList: { add() {}, remove() {} },
    style: {}
  };
  return el;
}

function match(el, sel) {
  if (sel.startsWith('#')) return el._attrs.id === sel.slice(1);
  const parts = sel.match(/\[([a-zA-Z0-9_:-]+)(?:="([^"]*)")?\]/g) || [];
  if (!parts.length || parts.join('') !== sel) return false;
  return parts.every(part => {
    const m = /^\[([a-zA-Z0-9_:-]+)(?:="([^"]*)")?\]$/.exec(part);
    return m[2] === undefined ? (m[1] in el._attrs) : (el._attrs[m[1]] === m[2]);
  });
}

const appEl = makeEl({ id: 'app' });
globalThis.document = {
  getElementById(id) {
    if (id === 'app') return appEl;
    return appEl._children.find(c => c._attrs.id === id) || null;
  },
  querySelector() { return null; },
  querySelectorAll() { return []; },
  createElementNS() { return makeEl(); },
  createElement(tag) { return makeEl({ tag }); },
  addEventListener() {}
};
globalThis.window = {};
globalThis.sessionStorage = { getItem() { return null; }, setItem() {} };
// localStorage 桩：播种一份“第 1、2 幕已点亮、第 3 幕待挑战”的李白存档，供回看序号测试
const _ls = {};
globalThis.localStorage = {
  getItem(k) { return k in _ls ? _ls[k] : null; },
  setItem(k, v) { _ls[k] = String(v); },
  removeItem(k) { delete _ls[k]; }
};
_ls['shiyun.save.v1.libai'] = JSON.stringify({
  poetId: 'libai', currentActNo: 3, cleared: false, updatedAt: '2026-01-01T00:00:00.000Z',
  acts: [
    { actNo: 1, cleared: true, firstScore: 92, reciteBest: 96 },
    { actNo: 2, cleared: true, firstScore: 88, reciteBest: 91 },
    { actNo: 3, cleared: false, firstScore: 0, reciteBest: 0 }
  ]
});
globalThis.confirm = () => false;
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes('/api/v1/health')) throw new Error('backend offline');
  if (u.startsWith('./data/')) {
    const text = readFileSync(join(root, u.slice(2)), 'utf-8');
    return { ok: true, json: async () => JSON.parse(text), text: async () => text };
  }
  if (u.startsWith('./assets/maps/')) {
    return { ok: true, text: async () => '' };
  }
  throw new Error('unexpected fetch: ' + u);
};

await import('../src/main.js');
await new Promise(r => setTimeout(r, 300));

const html = appEl._html || '';
let ok = true;
function check(name, cond) { console.log((cond ? 'PASS ' : 'FAIL ') + name); ok = ok && cond; }

check('首屏为卷首一独立封面页', html.includes('cover-hero') && html.includes('cover-art') && html.includes('卷首一'));
check('封面引用游戏封面图', html.includes('./assets/cover.svg'));
check('含标题与展卷入口', html.includes('诗云') && html.includes('展卷启程') && html.includes('玩法指南'));
check('卷首一不含玩法介绍内容/篇目预览', !html.includes('how-grid') && !html.includes('how-card') && !html.includes('首卷篇目'));
check('卷首页不再显示离线模式徽标', !html.includes('离线模式'));

// 模拟点击「玩法指南」→ 引导弹窗 → 下一步 → 关闭
const guideBtn = appEl.querySelector('[data-act="guide"]');
check('存在玩法指南按钮', !!guideBtn);
if (guideBtn) guideBtn.click();
const overlay = document.getElementById('guide-overlay');
check('引导弹窗已打开', !!overlay && overlay.innerHTML.includes('从一叶诗卷开始'));
if (overlay) {
  const next = overlay.querySelector('[data-act="guide-next"]');
  if (next) next.click();
  check('引导可翻页', overlay.innerHTML.includes('背诵与答题怎么玩'));
  const close = overlay.querySelector('[data-act="guide-close"]');
  if (close) close.click();
  check('引导可关闭', !document.getElementById('guide-overlay'));
}

// 卷首一 → 卷首二（玩法介绍独立页，已去掉首卷篇目）
const toHow = appEl.querySelector('[data-act="to-how"]');
if (toHow) toHow.click();
check('卷首二独立页含玩法介绍与新手引导',
  appEl.innerHTML.includes('卷首二') && appEl.innerHTML.includes('展卷读诗')
  && appEl.innerHTML.includes('背诵默写') && appEl.innerHTML.includes('阅读理解')
  && appEl.innerHTML.includes('评分结业') && appEl.innerHTML.includes('新手引导'));
check('卷首二已去掉首卷篇目', !appEl.innerHTML.includes('首卷篇目'));

// 卷首二 → 卷首三（时代选择 + 诗人名片）
const toBook = appEl.querySelector('[data-act="start"]');
if (toBook) toBook.click();
check('卷首三含时代选择行', appEl.innerHTML.includes('era-bar')
  && ['先秦', '秦汉', '魏晋', '隋唐', '宋元', '明清'].every(t => appEl.innerHTML.includes(t)));
check('隋唐默认显示李白名片与展卷按钮', appEl.innerHTML.includes('李白') && !!appEl.querySelector('[data-act="start"]'));

// 切换时代 → 显示该时期诗人名片
const preqin = appEl.querySelector('[data-act="era"][data-era="preqin"]');
if (preqin) preqin.click();
check('切到先秦显示诗经与屈原名片', appEl.innerHTML.includes('诗经·国风') && appEl.innerHTML.includes('屈原') && appEl.querySelectorAll('[data-act="start"][data-poetid]').length >= 3);
const suitang = appEl.querySelector('[data-act="era"][data-era="suitang"]');
if (suitang) suitang.click();
check('切回隋唐恢复李白展卷', appEl.innerHTML.includes('李白') && !!appEl.querySelector('[data-act="start"]'));
check('诗人名片显示收录数与教材数', appEl.innerHTML.includes('收录 ' + LIBAI_TOTAL + ' 首（教材 ' + LIBAI_TB + ' 首）'));

// 名作一览弹窗：查看李白全部作品、筛选教材篇目、关闭
const worksBtn = appEl.querySelector('[data-act="works"][data-poet="李白"]');
check('存在名作一览按钮', !!worksBtn);
if (worksBtn) worksBtn.click();
const worksOv = document.getElementById('works-overlay');
check('名作一览弹窗打开并列出作品', !!worksOv && worksOv.innerHTML.includes('静夜思')
  && worksOv.innerHTML.includes('将进酒') && worksOv.innerHTML.includes('共 ' + LIBAI_TOTAL + ' 首'));
if (worksOv) {
  const onlyTb = worksOv.querySelector('[data-act="works-filter"][data-filter="textbook"]');
  if (onlyTb) onlyTb.click();
  check('可按教材篇目筛选', worksOv.innerHTML.includes('仅看教材篇目（' + LIBAI_TB + '）'));
  const close = worksOv.querySelector('[data-act="works-close"]');
  if (close) close.click();
  check('名作一览可关闭', !document.getElementById('works-overlay'));
}

// 鼠标滚轮切换卷首三页（含防抖）
const wheel = (dy) => appEl.dispatch('wheel', { deltaY: dy, preventDefault() {} });
await new Promise(r => setTimeout(r, 700));
wheel(-120);
check('滚轮向上从卷首三回到卷首二', appEl.innerHTML.includes('卷首二') && appEl.innerHTML.includes('玩法介绍'));
await new Promise(r => setTimeout(r, 700));
wheel(-120);
check('滚轮向上从卷首二回到卷首一', appEl.innerHTML.includes('卷首一') && appEl.innerHTML.includes('cover-hero'));
await new Promise(r => setTimeout(r, 700));
wheel(120);
check('滚轮向下从卷首一到卷首二', appEl.innerHTML.includes('卷首二') && appEl.innerHTML.includes('how-grid'));
await new Promise(r => setTimeout(r, 700));
wheel(120);
check('滚轮向下从卷首二到卷首三', appEl.innerHTML.includes('卷首三') && appEl.innerHTML.includes('era-bar'));

// 已点亮的幕：按左上角序号回看（只读浏览），可返回当前进度
const openLibai = appEl.querySelector('[data-act="start"][data-poetid="libai"]');
check('卷首三可展卷李白', !!openLibai);
if (openLibai) openLibai.click();
await new Promise(r => setTimeout(r, 600));
check('进度点标出已点亮的幕（可点序号）',
  appEl.innerHTML.includes('dot lit') && appEl.innerHTML.includes('data-goto="1"')
  && !appEl.innerHTML.includes('data-goto="2"'));
const dotBack = appEl.querySelector('[data-goto="1"]');
if (dotBack) dotBack.click();
await new Promise(r => setTimeout(r, 600));
check('点已点亮序号进入回看态（无挑战按钮）',
  appEl.innerHTML.includes('data-act="back-progress"') && !appEl.innerHTML.includes('id="challenge"'));
const backProgress = appEl.querySelector('[data-act="back-progress"]');
check('回看态给出返回进度按钮', !!backProgress && appEl.innerHTML.includes('返回第 3 幕'));
if (backProgress) backProgress.click();
await new Promise(r => setTimeout(r, 600));
check('返回进度回到待挑战的第 3 幕', appEl.innerHTML.includes('开始挑战') && !appEl.innerHTML.includes('back-progress'));

console.log(ok ? '=== 启动冒烟 PASS ===' : '=== 启动冒烟 FAIL ===');
process.exit(ok ? 0 : 1);

