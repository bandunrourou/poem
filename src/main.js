// 诗云前端主应用：状态机 + 视图渲染（卷首页→诗册→幕卷→背诵→答题→评分→总评）
import { createApi } from './api.js';
import { createStorage } from './storage.js';
import { createMapView } from './mapview.js';
import { isSpeechSupported, toggleSpeech, stop as stopSpeech, isSpeaking, setRate, getRate } from './speech.js';

const api = createApi();
const storage = createStorage();
const app = document.getElementById('app');
// 当前诗卷：由卷首三名片传入，展卷时切换
let POET_ID = 'libai';

const state = {
  screen: 'loading',
  online: false,
  poets: [],
  poet: null,
  acts: [],
  actIndex: 0,
  detail: null,
  questions: [],
  unlocked: false,
  recite: null,
  reciteBest: 0,
  quizAnswers: {},
  quizResults: null,
  actScore: null,
  actScores: {},
  mapView: null,
  voice: null,
  save: null,
  guideOpen: false,
  guideStep: 0,
  eraCatalog: null,
  anthology: null,
  eraId: 'suitang',
  actTab: 'background',
  worksOpen: false,
  worksPoet: '',
  worksFilter: 'all',
  browse: false
};

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

// 舆图图例中的城邑按本幕所属时代显示（mapPeriod → 时代名）
const MAP_PERIOD_LABEL = {
  shanggu: '上古', shangzhou: '先秦', qinhan: '秦汉', weijin: '魏晋',
  suitang: '隋唐', songyuan: '宋元', ming: '明清'
};

function mapPeriodLabel(mapPeriod) {
  return MAP_PERIOD_LABEL[mapPeriod] || '九州';
}

// 教材必背判定：名作一览中“作者 + 同名作品”的 textbook 含“必背”者，幕卷标题行标“背诵”
function normTitle(t) {
  return String(t || '')
    .replace(/节选/g, '')
    .replace(/[《》〈〉【】·・\s（）()［］\[\]]/g, '');
}

function reciteKey(name, title) {
  return String(name || '') + '|' + normTitle(title);
}

let RECITE_SET = null;
function reciteRequired(d) {
  if (!d) return false;
  if (!RECITE_SET && state.anthology) {
    const set = new Set();
    for (const e of state.anthology.eras || []) {
      for (const p of e.poets || []) {
        for (const w of p.works || []) {
          if (!/必背/.test(String(w.textbook || ''))) continue;
          set.add(reciteKey(p.name, w.title));
          set.add('|' + normTitle(w.title)); // 作者署名不同（如《木兰诗》署名北朝民歌）时按篇名兜底
        }
      }
    }
    RECITE_SET = set;
  }
  return RECITE_SET ? (RECITE_SET.has(reciteKey(d.author, d.title)) || RECITE_SET.has('|' + normTitle(d.title))) : false;
}

function saveState() {
  const actsProgress = state.acts.map((a, i) => {
    const prev = (state.save && state.save.acts && state.save.acts.find(x => x.actNo === a.actNo)) || {};
    const isCur = i === state.actIndex;
    const cleared = isCur ? !!state.actScore : !!prev.cleared;
    return {
      actNo: a.actNo,
      reciteBest: isCur ? Math.max(state.reciteBest, prev.reciteBest || 0) : (prev.reciteBest || 0),
      firstScore: isCur && state.actScore ? state.actScore.score : (prev.firstScore || 0),
      cleared
    };
  });
  state.save = {
    poetId: POET_ID,
    currentActNo: state.acts[state.actIndex] ? state.acts[state.actIndex].actNo : 1,
    cleared: state.acts.every((a, i) => (actsProgress[i] && actsProgress[i].cleared)),
    updatedAt: new Date().toISOString(),
    acts: actsProgress
  };
  storage.set(POET_ID, state.save);
}

function hasProgress() {
  return !!(state.save && state.save.acts && state.save.acts.some(a => a.cleared || a.reciteBest));
}

function litActNos() {
  return (state.save && state.save.acts ? state.save.acts : []).filter(a => a.cleared).map(a => a.actNo);
}

function topbar(title, extraBtn) {
  return '<div class="topbar">'
    + '<button class="brand brand-link" data-act="home" title="返回卷首页">诗云 · 诗人诗境舆图</button>'
    + '<div class="tb-mid">' + esc(title || '') + '</div>'
    + '<div class="tb-right"><button class="tb-guide" data-act="guide">玩法指南</button>'
    + (extraBtn || '') + '</div></div>';
}

function bindCommon() {
  stopSpeech(); // 换屏即停读，避免旧幕继续朗读
  const homeBtn = app.querySelector('[data-act="home"]');
  if (homeBtn) homeBtn.addEventListener('click', renderHomeCover);
  const guideBtn = app.querySelector('[data-act="guide"]');
  if (guideBtn) guideBtn.addEventListener('click', () => showGuide(0));
  const bookBtn = app.querySelector('[data-act="to-book"]');
  if (bookBtn) bookBtn.addEventListener('click', renderPoemBook);
  const prevBtn = app.querySelector('[data-act="page-prev"]');
  if (prevBtn) prevBtn.addEventListener('click', () => {
    if (state.screen === 'home-how') renderHomeCover();
    else if (state.screen === 'poem-book') renderHomeHow();
  });
  const nextBtn = app.querySelector('[data-act="page-next"]');
  if (nextBtn) nextBtn.addEventListener('click', () => {
    if (state.screen === 'home-cover') renderHomeHow();
    else if (state.screen === 'home-how') renderPoemBook();
  });
}

function pageNav(label, index, total) {
  return '<div class="page-nav">'
    + (index > 1 ? '<button class="btn btn-ghost" data-act="page-prev">← 上一页</button>' : '<span class="pn-space"></span>')
    + '<span class="pn-label" title="鼠标滚轮可切换卷首页">' + esc(label) + ' · ' + index + ' / ' + total + ' <small class="pn-wheel">滚轮翻页</small></span>'
    + (index < total ? '<button class="btn btn-ghost" data-act="page-next">下一页 →</button>' : '<span class="pn-space"></span>')
    + '</div>';
}

// 卷首三页支持鼠标滚轮前后切换（仅卷首页生效，不干扰幕卷舆图缩放）
let wheelLock = 0;
let wheelAccum = 0;
function bindPageWheel() {
  const pages = ['home-cover', 'home-how', 'poem-book'];
  const renderers = [renderHomeCover, renderHomeHow, renderPoemBook];
  app.addEventListener('wheel', (e) => {
    if (state.guideOpen || state.worksOpen) return;
    const idx = pages.indexOf(state.screen);
    if (idx < 0) return;
    // 诗人名片区可滚动时，滚轮优先滚名片；滚到边界才翻页
    const list = e.target && e.target.closest ? e.target.closest('.cards') : null;
    if (list && list.scrollHeight > list.clientHeight + 1) {
      const dy = e.deltaY || 0;
      const atTop = list.scrollTop <= 0;
      const atBottom = list.scrollTop + list.clientHeight >= list.scrollHeight - 1;
      if (dy && !(dy < 0 && atTop) && !(dy > 0 && atBottom)) return;
    }
    if (e.preventDefault) e.preventDefault();
    const now = Date.now();
    if (now - wheelLock < 650) return;
    wheelAccum += (e.deltaY || 0);
    if (Math.abs(wheelAccum) < 16) return;
    const dir = wheelAccum > 0 ? 1 : -1;
    wheelAccum = 0;
    const next = idx + dir;
    if (next < 0 || next >= pages.length) return;
    wheelLock = now;
    renderers[next]();
  }, { passive: false });
}

// ---------- 卷首页（封面 / 玩法介绍 / 新手引导） ----------
const HOW_STEPS = [
  { no: '01', mark: '读', title: '展卷读诗', desc: '按诗人行年次第展开每一幕。左览隋唐舆图与各城邑名称，定位创作地；右读诗全文、背景、讲解与注释。' },
  { no: '02', mark: '诵', title: '背诵默写', desc: '键盘默写或语音朗读，标点可省。系统逐句比对，音近字与少量错字宽容放行，并可反复重背。' },
  { no: '03', mark: '悟', title: '阅读理解', desc: '单选与判断题考察诗意、意象与背景，提交后即刻呈现正确答案与解析。' },
  { no: '04', mark: '评', title: '评分结业', desc: '背诵与阅读按权重合成单幕得分，附卷末钩沉；每完成一首诗即点亮舆图上一座城市，三幕读毕可查看总评。' }
];

const GUIDE_PAGES = [
  {
    kicker: '引导 1 / 3 · 卷首',
    title: '从一叶诗卷开始',
    body: '《诗云》卷首分三页：卷首一为封面，卷首二为玩法介绍，卷首三可选择时代与诗人名片。首期开放隋唐·李白，按创作年代排列 3 幕诗境；点「展卷」即可从第一幕开始，已有进度时可点「续卷」。',
    tips: ['阅读幕卷时，可先通读背景与讲解，再点「开始挑战」', '舆图显示隋唐各城邑名称，支持拖拽平移、滚轮缩放；悬停点位可看今地名', '完成一幕挑战即点亮对应城市（朱砂实点配赭金光晕），已点亮城市间以实线相连']
  },
  {
    kicker: '引导 2 / 3 · 挑战与容错',
    title: '背诵与答题怎么玩',
    body: '背诵页支持键盘输入；若浏览器支持语音识别，也可点「语音输入」朗读（首次使用会征求同意）。无需输入标点，系统会自动去除标点与空白后逐句校验。',
    tips: ['容错规则允许音近字与 1~2 处实质错字，具体阈值见「背诵校验」反馈', '背诵通过后进入阅读理解，全部作答后提交，可查看逐题解析', '未通过背诵可修改后再次提交，保留最佳成绩']
  },
  {
    kicker: '引导 3 / 3 · 成绩与离线',
    title: '结算、存档与离线',
    body: '单幕得分 = 背诵正确率 × 权重 + 阅读得分 × 权重，卷末给出要旨与名句。进度自动保存在本机浏览器，重新打开游戏仍可「续卷」。',
    tips: ['后端服务可达时走进服务端判分，否则自动使用同源的本地校验', '后端未启动也可离线游玩，阅读与键盘背诵均完整可用', '想从头再来，清除浏览器中本站点的存储数据即可']
  }
];

// ---------- 卷首一：游戏封面（独立一页） ----------
function renderHomeCover() {
  state.screen = 'home-cover';
  const p = state.poet;
  const count = state.acts.length || (p ? p.actCount : 3);
  const resumeNo = state.save && state.save.currentActNo ? state.save.currentActNo : 1;
  const resumed = hasProgress();

  const cta = '<button class="btn btn-primary btn-lg" data-act="start">展卷启程</button>'
    + (resumed ? '<button class="btn btn-lg" data-act="resume">续卷 · 第 ' + resumeNo + ' 幕</button>' : '')
    + '<button class="btn btn-lg" data-act="to-how">玩法介绍</button>';

  app.innerHTML = topbar('')
    + '<div class="screen home-cover">'
    + '<section class="cover-hero">'
    + '<img class="cover-art" src="./assets/cover.svg" alt="诗云游戏封面：水墨远山、明月、瀑布与孤舟">'
    + '<div class="cover-veil"></div>'
    + '<div class="cover-content">'
    + '<div class="cover-kicker">古诗文学习游戏 · 卷首一</div>'
    + '<div class="cover-title"><span class="cover-title-main">诗云</span><span class="cover-seal">诗<br>境</span></div>'
    + '<p class="cover-tagline">一位诗人，一叶诗卷，次第读诗；循其行年，迹之舆图。</p>'
    + '<p class="cover-sub">首卷 · ' + esc(p ? p.name : '李白') + '｜' + esc(p ? p.dynasty : '唐（盛唐）') + '｜' + count + ' 幕诗境</p>'
    + '<div class="cover-actions">' + cta + '</div>'
    + '</div>'
    + '<div class="cover-foot">展卷读诗 · 背诵以记 · 答题以悟 · 循迹九州</div>'
    + '</section>'
    + pageNav('卷首一', 1, 3)
    + '</div>';

  bindCommon();
  app.querySelectorAll('[data-act]').forEach(btn => {
    const act = btn.getAttribute('data-act');
    if (act === 'start') btn.addEventListener('click', renderPoemBook);
    else if (act === 'to-how') btn.addEventListener('click', renderHomeHow);
    else if (act === 'resume') btn.addEventListener('click', () => startPoet(resumeNo - 1));
  });
}

// ---------- 卷首二：玩法介绍与新手引导（独立一页，无篇目预览） ----------
function renderHomeHow() {
  state.screen = 'home-how';
  const steps = HOW_STEPS.map(s =>
    '<div class="how-card"><div class="how-head"><span class="how-no">' + s.no + '</span>'
    + '<span class="how-mark">' + s.mark + '</span></div>'
    + '<h3>' + s.title + '</h3><p>' + esc(s.desc) + '</p></div>'
  ).join('');

  const features = [
    { t: '循年游踪', d: '隋唐舆图显示各城邑名称，完成一幕即点亮一座城市，诗与地相互印证。' },
    { t: '音近容错', d: '逐句反馈正确率与错字提示，背诵更从容。' },
    { t: '离线可玩', d: '在线走服务端判分，离线自动切换本地同源校验。' }
  ].map(f => '<div class="feature"><span class="feature-dot"></span><b>' + f.t + '</b><span>' + f.d + '</span></div>').join('');

  app.innerHTML = topbar('')
    + '<div class="screen home-how">'
    + '<div class="home-how-inner">'
    + '<section class="home-section">'
    + '<div class="sec-head"><h2>玩法介绍</h2><span>一幕四境，循序而进</span></div>'
    + '<div class="how-grid">' + steps + '</div>'
    + '<div class="feature-row">' + features + '</div>'
    + '</section>'
    + '<section class="home-section guide-teaser">'
    + '<div class="sec-head"><h2>新手引导</h2><span>三步上手</span></div>'
    + '<ol class="guide-list">'
    + '<li>点「展卷启程」，在卷首三选择时代与诗人，进入按年代编排的第一幕，先看舆图与诗篇讲解。</li>'
    + '<li>点「开始挑战」，教材必背篇目依次完成背诵（键盘或语音）与阅读理解；其余篇目直接进入阅读理解。</li>'
    + '<li>查看单幕评分与卷末钩沉，继续下一幕；进度自动保存，随时可以续卷。</li>'
    + '</ol>'
    + '<div class="actions"><button class="btn btn-primary" data-act="start">去择诗人</button></div>'
    + '</section>'
    + '</div>'
    + '<footer class="home-foot">诗原文据《全唐诗》通行本（公版）· 地图仅绘自然地理与城邑点位</footer>'
    + pageNav('卷首二', 2, 3)
    + '</div>';

  bindCommon();
  const startBtn = app.querySelector('[data-act="start"]');
  if (startBtn) startBtn.addEventListener('click', renderPoemBook);
}

function showGuide(step) {
  state.guideOpen = true;
  state.guideStep = Math.max(0, Math.min(GUIDE_PAGES.length - 1, step || 0));
  renderGuide();
}

function closeGuide() {
  state.guideOpen = false;
  const ov = document.getElementById('guide-overlay');
  if (ov && ov.remove) ov.remove();
}

// ---------- 名作一览（按诗人展示全部收录作品，优先教材篇目） ----------
function anthologyMap() {
  const map = {};
  const eras = (state.anthology && state.anthology.eras) || [];
  for (const e of eras) {
    for (const p of e.poets || []) {
      map[p.name] = { era: e.name, works: p.works || [] };
    }
  }
  return map;
}

function showWorks(poetName, filter) {
  state.worksOpen = true;
  state.worksPoet = poetName;
  state.worksFilter = filter || 'all';
  renderWorks();
}

function closeWorks() {
  state.worksOpen = false;
  const ov = document.getElementById('works-overlay');
  if (ov && ov.remove) ov.remove();
}

function renderWorks() {
  if (!state.worksOpen) return;
  const info = anthologyMap()[state.worksPoet] || { era: '', works: [] };
  const all = info.works;
  const tbCount = all.filter(w => w.textbook).length;
  const list = state.worksFilter === 'textbook' ? all.filter(w => w.textbook) : all;
  const items = list.length
    ? list.map((w, i) => '<div class="work-item">'
      + '<div class="work-head"><b>' + (i + 1) + '. ' + esc(w.title) + '</b>'
      + '<span class="work-form">' + esc(w.form || '') + '</span>'
      + (w.textbook ? '<span class="work-tb">' + esc(w.textbook) + '</span>' : '')
      + (w.excerpt ? '<span class="work-ex">节选</span>' : '')
      + '</div>'
      + '<div class="work-lines">' + (w.lines || []).map(esc).join('<br>') + '</div>'
      + (w.note ? '<div class="work-note">' + esc(w.note) + '</div>' : '')
      + '</div>').join('')
    : '<p class="hint">该诗人暂无教材收录篇目，可切换「全部作品」浏览。</p>';

  const html = '<div class="works-mask" data-act="works-close"></div>'
    + '<div class="works-dialog" role="dialog" aria-modal="true" aria-label="名作一览">'
    + '<div class="works-top"><div><span class="works-kicker">名作一览 · ' + esc(info.era) + '</span>'
    + '<h3>' + esc(state.worksPoet) + ' <small>共 ' + all.length + ' 首 · 教材收录 ' + tbCount + ' 首</small></h3></div>'
    + '<button class="guide-x" data-act="works-close" aria-label="关闭">×</button></div>'
    + '<div class="works-toolbar">'
    + '<button class="era-tab' + (state.worksFilter === 'all' ? ' active' : '') + '" data-act="works-filter" data-filter="all">全部作品（' + all.length + '）</button>'
    + '<button class="era-tab' + (state.worksFilter === 'textbook' ? ' active' : '') + '" data-act="works-filter" data-filter="textbook">仅看教材篇目（' + tbCount + '）</button>'
    + '<button class="btn btn-ghost" data-act="works-close">关闭</button>'
    + '</div>'
    + '<div class="works-body">' + items + '</div>'
    + '</div>';

  let ov = document.getElementById('works-overlay');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'works-overlay';
    ov.className = 'works-overlay';
    app.appendChild(ov);
  }
  ov.innerHTML = html;
  ov.querySelectorAll('[data-act]').forEach(el => {
    el.addEventListener('click', () => {
      const a = el.getAttribute('data-act');
      if (a === 'works-close') closeWorks();
      else if (a === 'works-filter') showWorks(state.worksPoet, el.getAttribute('data-filter'));
    });
  });
}

function renderGuide() {
  if (!state.guideOpen) return;
  const g = GUIDE_PAGES[state.guideStep];
  const isFirst = state.guideStep === 0;
  const isLast = state.guideStep === GUIDE_PAGES.length - 1;
  const html = '<div class="guide-mask" data-act="guide-close"></div>'
    + '<div class="guide-dialog" role="dialog" aria-modal="true" aria-label="新手引导">'
    + '<div class="guide-top"><span>' + g.kicker + '</span><button class="guide-x" data-act="guide-close" aria-label="关闭">×</button></div>'
    + '<h3>' + g.title + '</h3><p class="guide-body">' + esc(g.body) + '</p>'
    + '<ul class="guide-tips">' + g.tips.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>'
    + '<div class="guide-dots">' + GUIDE_PAGES.map((_, i) =>
      '<span class="gdot' + (i === state.guideStep ? ' active' : '') + '"></span>').join('') + '</div>'
    + '<div class="guide-actions">'
    + (isFirst ? '' : '<button class="btn" data-act="guide-prev">上一步</button>')
    + (isLast
      ? '<button class="btn btn-primary" data-act="guide-start">知道了，去展卷</button>'
      : '<button class="btn btn-primary" data-act="guide-next">下一步</button>')
    + '<button class="btn btn-ghost" data-act="guide-close">跳过</button>'
    + '</div></div>';

  let ov = document.getElementById('guide-overlay');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'guide-overlay';
    ov.className = 'guide-overlay';
    app.appendChild(ov);
  }
  ov.innerHTML = html;
  ov.querySelectorAll('[data-act]').forEach(el => {
    el.addEventListener('click', () => {
      const a = el.getAttribute('data-act');
      if (a === 'guide-close') closeGuide();
      else if (a === 'guide-next') showGuide(state.guideStep + 1);
      else if (a === 'guide-prev') showGuide(state.guideStep - 1);
      else if (a === 'guide-start') { closeGuide(); renderPoemBook(); }
    });
  });
}

// ---------- 卷首三：择时代与诗人名片（独立一页） ----------
function renderPoemBook() {
  state.screen = 'poem-book';
  const eras = (state.eraCatalog && state.eraCatalog.eras) || [];
  const era = eras.find(e => e.id === state.eraId) || eras[0] || null;
  const eraTabs = eras.map(e =>
    '<button class="era-tab' + (era && e.id === era.id ? ' active' : '') + '" data-act="era" data-era="' + esc(e.id) + '">'
    + esc(e.name) + '</button>'
  ).join('');
  const eraNote = era
    ? '<div class="era-note"><b>' + esc(era.name) + '</b><span>' + esc(era.years) + '</span><span>' + esc(era.intro) + '</span></div>'
    : '';

  const list = era
    ? era.poets
    : state.poets.map(p => ({ name: p.name, title: p.dynasty, years: p.dynasty, intro: p.intro, status: 'available', poetId: p.poetId, actCount: p.actCount }));
  const worksInfo = anthologyMap();
  let cards = '';
  for (const p of list) {
    const avail = p.status === 'available' && !!p.poetId;
    const w = worksInfo[p.name] || { works: [] };
    const tb = w.works.filter(x => x.textbook).length;
    const meta = w.works.length
      ? '收录 ' + w.works.length + ' 首（教材 ' + tb + ' 首）'
      : (avail ? '篇目 · ' + (p.actCount || state.acts.length || 3) + ' 首' : '诗卷筹备中');
    const hay = [p.name, p.title, p.years, p.dynasty, p.intro].filter(Boolean).join(' ');
    cards += '<div class="poet-card' + (avail ? ' available' : ' upcoming') + '" data-hay="' + esc(hay) + '">'
      + '<div class="pc-head"><div class="pc-name">' + esc(p.name) + '</div>'
      + '<div class="pc-seal">' + esc(p.title || '诗人') + '</div></div>'
      + '<div class="pc-dyn">' + esc(p.years || '') + '</div>'
      + '<div class="pc-intro">' + esc(p.intro) + '</div>'
      + '<div class="pc-meta">' + meta + '</div>'
      + '<div class="pc-actions">'
      + (avail ? '<button class="btn btn-primary" data-act="start" data-poetid="' + esc(p.poetId) + '">展卷</button>' : '<button class="btn" disabled>敬请期待</button>')
      + (w.works.length ? '<button class="btn btn-ghost" data-act="works" data-poet="' + esc(p.name) + '">名作一览</button>' : '')
      + '</div></div>';
  }
  const stat = globalProgress(eras);
  app.innerHTML = topbar('')
    + '<div class="screen poem-book">'
    + '<p class="lead">择时代、择诗人，展其诗卷；按其行年次第读诗，背诵以记，答题以悟，循迹于九州舆图。</p>'
    + '<div class="era-bar" role="tablist" aria-label="选择时代">' + eraTabs
    + '<input class="poet-filter" id="poet-filter" type="search" placeholder="检索诗人、朝代或关键词" aria-label="检索诗人" value="' + esc(state.filter || '') + '">'
    + '</div>'
    + eraNote
    + '<div class="book-stat">全站已点亮 <b>' + stat.lit + '</b> / ' + stat.total + ' 幕 · 收录诗人 <b>' + stat.poets + '</b> 位</div>'
    + '<div class="cards">' + cards + '</div>'
    + pageNav('卷首三', 3, 3)
    + '</div>';
  bindCommon();
  app.querySelectorAll('[data-act]').forEach(btn => {
    btn.addEventListener('click', () => {
      const act = btn.getAttribute('data-act');
      if (act === 'start') startPoet(0, btn.getAttribute('data-poetid'));
      else if (act === 'era') { state.eraId = btn.getAttribute('data-era'); renderPoemBook(); }
      else if (act === 'works') showWorks(btn.getAttribute('data-poet'));
    });
  });
  const filter = app.querySelector('#poet-filter');
  if (filter) {
    const applyFilter = () => {
      const q = filter.value.trim().toLowerCase();
      state.filter = q;
      let shown = 0;
      app.querySelectorAll('.poet-card').forEach(c => {
        const hit = !q || (c.getAttribute('data-hay') || '').toLowerCase().includes(q);
        c.style.display = hit ? '' : 'none';
        if (hit) shown += 1;
      });
      const st = app.querySelector('.book-stat');
      if (st) st.innerHTML = (q ? '筛选出 <b>' + shown + '</b> 位诗人' : '全站已点亮 <b>' + stat.lit + '</b> / ' + stat.total + ' 幕 · 收录诗人 <b>' + stat.poets + '</b> 位');
    };
    filter.addEventListener('input', applyFilter);
    if (state.filter) applyFilter();
  }
}

// 全站进度：累加各卷存档中已点亮的幕数
function globalProgress(eras) {
  let total = 0;
  let poets = 0;
  for (const e of eras) {
    for (const p of (e.poets || [])) {
      poets += 1;
      total += p.actCount || 0;
    }
  }
  if (!total) total = (state.poets || []).reduce((n, p) => n + (p.actCount || 0), 0);
  let lit = 0;
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith('shiyun.save.v1.')) continue;
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      const s = JSON.parse(raw);
      if (s && Array.isArray(s.acts)) lit += s.acts.filter(a => a && a.cleared).length;
      else if (s && s.cleared && typeof s.cleared === 'object') lit += Object.keys(s.cleared).length;
    }
  } catch (err) { /* ignore */ }
  return { lit, total, poets };
}

// ---------- 切换诗卷：换诗人名片时清空上一卷的幕与进度 ----------
function poetMetaById(id) {
  const eras = (state.eraCatalog && state.eraCatalog.eras) || [];
  for (const e of eras) {
    for (const p of (e.poets || [])) {
      if (p.poetId === id) return p;
    }
  }
  return (state.poets || []).find(p => p.poetId === id) || null;
}

function switchPoet(id) {
  POET_ID = id;
  const meta = poetMetaById(id);
  state.poet = meta
    ? { poetId: id, name: meta.name, dynasty: meta.dynasty || meta.years, actCount: meta.actCount }
    : { poetId: id, name: id, actCount: 3 };
  state.acts = [];
  state.actIndex = 0;
  state.detail = null;
  state.questions = [];
  state.unlocked = false;
  state.recite = null;
  state.reciteBest = 0;
  state.quizAnswers = {};
  state.quizResults = null;
  state.actScore = null;
  state.actScores = {};
  state.actTab = 'background';
  state.save = storage.get(id);
}

// ---------- 进入某幕 ----------
async function startPoet(idx, poetIdParam) {
  const id = poetIdParam || POET_ID;
  try {
    if (id !== POET_ID || !state.acts.length) {
      switchPoet(id);
      const r = await api.getActs(id);
      state.acts = r.acts;
    }
    state.actIndex = Math.max(0, Math.min(idx, state.acts.length - 1));
    await enterAct();
  } catch (e) { app.innerHTML = topbar('错误') + '<div class="screen"><p class="err">' + esc(e.message) + '</p></div>'; }
}

async function enterAct(browse) {
  const act = state.acts[state.actIndex];
  state.browse = !!browse;
  state.detail = await api.getActDetail(POET_ID, act.actNo);
  try { const q = await api.getQuestions(act.actId); state.questions = q.questions; }
  catch (e) { state.questions = []; }
  state.unlocked = false;
  state.recite = null;
  state.reciteBest = (state.save && state.save.acts && (state.save.acts.find(x => x.actNo === act.actNo) || {}).reciteBest) || 0;
  state.quizAnswers = {};
  state.quizResults = null;
  state.actScore = null;
  renderAct();
}

// 当前进度所在幕：第一处未点亮的幕；全部点亮则停在最后一幕
function progressIndex() {
  const lit = new Set(litActNos());
  const i = state.acts.findIndex(a => !lit.has(a.actNo));
  return i >= 0 ? i : Math.max(0, state.acts.length - 1);
}

// 回看已点亮的幕：只读浏览，不发新挑战、不改动进度
function browseAct(i) {
  const target = state.acts[i];
  if (!target) return;
  if (!litActNos().includes(target.actNo)) return;
  state.actIndex = i;
  enterAct(i !== progressIndex());
}

// ---------- 幕卷页 ----------
// 朗读按钮的抽象线描图标：喇叭（静读）/ 喇叭＋双竖线（朗读中，可点击停读）
const ICON_SPEAK = '<svg viewBox="0 0 24 24" aria-hidden="true">'
  + '<path d="M11 4.8 6.9 8.4H4v7.2h2.9L11 19.2z"/>'
  + '<path class="wv w1" d="M14.7 9.2c1 .9 1 4.7 0 5.6"/>'
  + '<path class="wv w2" d="M17.5 6.8c2 1.8 2 8.6 0 10.4"/>'
  + '</svg>';
const ICON_SPEAKING = '<svg viewBox="0 0 24 24" aria-hidden="true">'
  + '<path d="M11 4.8 6.9 8.4H4v7.2h2.9L11 19.2z"/>'
  + '<path d="M14.9 9.4v5.2"/>'
  + '<path d="M18.3 9.4v5.2"/>'
  + '</svg>';

function applySpeakState(on) {
  const btn = app.querySelector('#speak-btn');
  if (!btn) return;
  btn.classList.toggle('speaking', !!on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.title = on ? '停止朗读' : '朗读本诗';
  btn.setAttribute('aria-label', btn.title);
  btn.innerHTML = on ? ICON_SPEAKING : ICON_SPEAK;
}

function toggleActSpeech() {
  const d = state.detail;
  if (!d) return;
  toggleSpeech(d.poemText || [], { title: d.title, onState: applySpeakState });
  applySpeakState(isSpeaking());
}

// 朗读语速：三档循环，记住用户上次选择
const RATE_KEY = 'shiyun.speech.rate.v1';
const RATES = [0.75, 0.86, 1.1];
function initRate() {
  try {
    const v = Number(localStorage.getItem(RATE_KEY));
    if (v) setRate(v);
  } catch (e) { /* ignore */ }
}
function speakRateLabel() {
  return String(Number(getRate().toFixed(2))) + '×';
}
function cycleRate() {
  const cur = getRate();
  const i = RATES.findIndex(r => Math.abs(r - cur) < 0.01);
  const next = RATES[(i < 0 ? 0 : i + 1) % RATES.length];
  setRate(next);
  try { localStorage.setItem(RATE_KEY, String(next)); } catch (e) { /* ignore */ }
  const btn = app.querySelector('#speak-rate');
  if (btn) btn.textContent = speakRateLabel();
  const d = state.detail;
  if (d && isSpeaking()) {
    stopSpeech(true);
    toggleSpeech(d.poemText || [], { title: d.title, onState: applySpeakState });
    applySpeakState(true);
  }
}
initRate();

function renderAct() {
  state.screen = 'act';
  const d = state.detail;
  const idx = state.actIndex;
  const poem = (d.poemText || []).map(l => '<div class="poem-line">' + esc(l) + '</div>').join('');
  const glos = (d.glossary || []).map(g => '<li><b>' + esc(g.word) + '</b>（' + esc(g.reading) + '）：' + esc(g.meaning) + '</li>').join('');
  const litSet = new Set(litActNos());
  const curNo = state.acts[progressIndex()] ? state.acts[progressIndex()].actNo : 1;
  const progress = state.acts.map((a, i) => {
    const lit = litSet.has(a.actNo);
    const cls = 'dot' + (i === idx ? ' active' : '') + (lit ? ' lit' : '');
    return '<span class="' + cls + '"'
      + (lit ? ' data-goto="' + i + '" role="button" tabindex="0" title="回看第 ' + a.actNo + ' 幕"' : '')
      + '>' + a.actNo + '</span>';
  }).join('');
  const needRecite = reciteRequired(d);
  app.innerHTML = topbar('第 ' + d.actNo + ' 幕 · ' + d.title, '<button class="tb-guide" data-act="to-book">返回卷首</button>')
    + '<div class="screen act">'
    + '<div class="progress">' + progress + '</div>'
    + '<div class="act-layout">'
    + '<div class="map-panel"><div id="map" class="map-box"></div>'
    + '<div class="map-legend">'
    + '<span><i class="lg-dot lit"></i>已点亮城市</span>'
    + '<span><i class="lg-dot cur"></i>本幕待挑战</span>'
    + '<span><i class="lg-dot city"></i>' + esc(mapPeriodLabel(d.mapPeriod)) + '城邑</span>'
    + '</div>'
    + '</div>'
    + '<div class="text-panel">'
    + '<div class="act-title">' + esc(d.title) + ' <span class="by">' + esc(d.author) + '</span>'
    + (needRecite ? '<span class="recite-badge">背诵</span>' : '') + '</div>'
    + '<div class="poem-wrap"><div class="poem">' + poem + '</div>'
    + (isSpeechSupported()
      ? '<button class="speak-rate" id="speak-rate" data-act="rate" title="切换朗读语速">' + speakRateLabel() + '</button>'
        + '<button class="speak-btn" id="speak-btn" data-act="speak" title="朗读本诗" aria-label="朗读本诗" aria-pressed="false">' + ICON_SPEAK + '</button>'
      : '')
    + '</div>'
    + '<div class="act-tabs">'
    + '<button class="act-tab' + (state.actTab === 'background' ? ' active' : '') + '" data-tab="background">背景</button>'
    + '<button class="act-tab' + (state.actTab === 'appreciation' ? ' active' : '') + '" data-tab="appreciation">讲解</button>'
    + '<button class="act-tab' + (state.actTab === 'glossary' ? ' active' : '') + '" data-tab="glossary">注释</button>'
    + '<button class="act-tab' + (state.actTab === 'translation' ? ' active' : '') + '" data-tab="translation">释文</button>'
    + '</div>'
    + '<div class="act-info" data-tab="background"' + (state.actTab === 'background' ? '' : ' style="display:none"') + '><h4>背景</h4><p>' + esc(d.background) + '</p></div>'
    + '<div class="act-info" data-tab="appreciation"' + (state.actTab === 'appreciation' ? '' : ' style="display:none"') + '><h4>讲解</h4><p>' + esc(d.appreciation) + '</p></div>'
    + '<div class="act-info" data-tab="glossary"' + (state.actTab === 'glossary' ? '' : ' style="display:none"') + '><h4>注释</h4><ul class="glossary">' + glos + '</ul></div>'
    + '<div class="act-info tx" data-tab="translation"' + (state.actTab === 'translation' ? '' : ' style="display:none"') + '><h4>释文</h4>'
    + ((d.translation && d.translation.length)
      ? d.translation.map(l => '<p>' + esc(l) + '</p>').join('')
      : '<p class="hint">释文整理中。</p>')
    + '</div>'
    + '<div class="actions">'
    + (state.browse
      ? '<button class="btn btn-primary" data-act="back-progress">返回第 ' + curNo + ' 幕</button>'
      : (state.unlocked ? '' : '<button class="btn btn-primary" data-act="unlock">开始挑战</button>')
        + '<div id="challenge" class="challenge' + (state.unlocked ? '' : ' hidden') + '">'
        + (needRecite ? '<button class="btn" data-act="recite">背诵</button>' : '')
        + '<button class="btn" data-act="quiz"' + (state.questions.length ? '' : ' disabled') + '>阅读理解' + (state.questions.length ? '' : '（本幕暂缺）') + '</button>'
        + '</div>')
    + '</div></div></div></div>';

  bindCommon();
  bindActEvents();

  // 地图
  const mapBox = document.getElementById('map');
  if (mapBox) {
    createMapView(mapBox).then(mv => {
      state.mapView = mv;
      return mv.load(d.mapPeriod).then(() => mv.draw(state.acts, idx, { cleared: litActNos() }));
    }).catch(() => {});
  }
}

function bindActEvents() {
  app.querySelectorAll('[data-act]').forEach(btn => {
    const a = btn.getAttribute('data-act');
    if (a === 'unlock') btn.addEventListener('click', () => {
      // 非教材必背篇目：跳过背诵环节，直接进入阅读理解
      if (!reciteRequired(state.detail) && state.questions.length) { renderQuiz(); return; }
      state.unlocked = true; renderAct();
    });
    else if (a === 'recite') btn.addEventListener('click', () => renderRecite());
    else if (a === 'quiz') btn.addEventListener('click', () => renderQuiz());
    else if (a === 'speak') btn.addEventListener('click', () => toggleActSpeech());
    else if (a === 'rate') btn.addEventListener('click', () => cycleRate());
    else if (a === 'back-progress') btn.addEventListener('click', () => { state.actIndex = progressIndex(); enterAct(); });
  });
  // 已点亮的幕：点序号回看（只读浏览）
  app.querySelectorAll('[data-goto]').forEach(el => {
    const go = () => browseAct(Number(el.getAttribute('data-goto')));
    el.addEventListener('click', go);
    el.addEventListener('keydown', ev => {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(); }
    });
  });
  app.querySelectorAll('.act-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      state.actTab = btn.getAttribute('data-tab');
      app.querySelectorAll('.act-tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      app.querySelectorAll('.act-info').forEach(sec => {
        sec.style.display = sec.getAttribute('data-tab') === state.actTab ? '' : 'none';
      });
    });
  });
}

// ---------- 背诵页 ----------
function renderRecite() {
  state.screen = 'recite';
  const d = state.detail;
  app.innerHTML = topbar('背诵 · ' + d.title)
    + '<div class="screen recite">'
    + '<div class="taskbar"><button class="btn btn-ghost" data-act="back-act">返回幕卷</button>'
    + '<span class="hint">请默写《' + esc(d.title) + '》，可仅键盘输入，标点可省。</span></div>'
    + '<textarea id="recite-input" class="recite-input" placeholder="在此输入背诵内容…"></textarea>'
    + '<div class="actions">'
    + '<button class="btn btn-primary" data-act="submit-recite">提交校验</button>'
    + '<button class="btn" id="voice-btn" data-act="voice">语音输入</button>'
    + '</div>'
    + '<div id="recite-feedback" class="feedback"></div>'
    + '</div>';
  bindCommon();
  app.querySelector('[data-act="back-act"]').addEventListener('click', () => renderAct());
  app.querySelector('[data-act="submit-recite"]').addEventListener('click', submitRecite);
  const vbtn = app.querySelector('#voice-btn');
  if (!getVoiceCtor()) { vbtn.style.display = 'none'; }
  else vbtn.addEventListener('click', startVoice);
  if (state.recite) renderReciteFeedback(state.recite);
}

function getVoiceCtor() {
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function startVoice() {
  const Ctor = getVoiceCtor();
  if (!Ctor) return;
  const consent = sessionStorage.getItem('shiyun.voice.consent');
  if (consent !== '1') {
    const ok = window.confirm('语音输入将调用浏览器语音识别服务，仅用于把你朗读的诗句转为文字用于背诵校验；不录音上传到本游戏服务器。是否同意使用？');
    if (!ok) return;
    sessionStorage.setItem('shiyun.voice.consent', '1');
  }
  try {
    const rec = new Ctor();
    rec.lang = 'zh-CN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    const btn = app.querySelector('#voice-btn');
    if (btn) btn.textContent = '聆听中…';
    rec.onresult = (ev) => {
      const text = ev.results[0][0].transcript;
      const ta = app.querySelector('#recite-input');
      if (ta) ta.value = (ta.value + text);
      if (btn) btn.textContent = '语音输入';
    };
    rec.onerror = () => { if (btn) btn.textContent = '语音输入'; };
    rec.onend = () => { if (btn) btn.textContent = '语音输入'; };
    rec.start();
  } catch (e) { /* 降级到键盘 */ }
}

async function submitRecite() {
  const ta = app.querySelector('#recite-input');
  const text = ta ? ta.value : '';
  const fb = document.getElementById('recite-feedback');
  fb.innerHTML = '<p class="hint">校验中…</p>';
  try {
    const r = await api.verify(POET_ID, state.detail.actId, text, 'keyboard');
    state.recite = r;
    if (r.passed && r.accuracy > state.reciteBest) state.reciteBest = r.accuracy;
    saveState();
    renderReciteFeedback(r);
  } catch (e) {
    fb.innerHTML = '<p class="err">' + esc(e.message) + '</p>';
  }
}

function renderReciteFeedback(r) {
  const fb = document.getElementById('recite-feedback');
  if (!fb) return;
  const cls = r.passed ? 'ok' : 'bad';
  let lines = (r.lineFeedback || []).map((l, i) => '<span class="lf ' + (l.ok ? 'lf-ok' : 'lf-bad') + '">第' + (i + 1) + '句 ' + Math.round(l.matchRate * 100) + '%</span>').join('');
  let diffs = (r.diff || []).map(d => '<li>第' + (d.pos + 1) + '字：应为「' + esc(d.expected) + '」实际「' + esc(d.actual) + '」（' + esc(d.kind) + (d.tolerated ? '·已放行' : '') + '）</li>').join('');
  fb.innerHTML = '<div class="verdict ' + cls + '">'
    + (r.passed ? '✓ 通过' : '✗ 未通过') + ' · 正确率 ' + r.accuracy + '% · 等级 ' + esc(r.grade)
    + '（实质错误 ' + r.criticalErrors + ' 字，容错上限 ' + r.configSnapshot.toleranceMax + '）</div>'
    + '<div class="lfs">' + lines + '</div>'
    + (diffs ? '<ul class="diffs">' + diffs + '</ul>' : '')
    + (r.passed
      ? '<div class="actions">' + (state.questions.length ? '<button class="btn btn-primary" data-act="go-quiz">去答题</button>' : '<button class="btn btn-primary" data-act="go-score">本幕完成</button>') + '</div>'
      : '<div class="hint">可修改后再次提交（保留最佳成绩 ' + state.reciteBest + '%）。</div>');
  const gq = fb.querySelector('[data-act="go-quiz"]');
  if (gq) gq.addEventListener('click', () => renderQuiz());
  const gs = fb.querySelector('[data-act="go-score"]');
  if (gs) gs.addEventListener('click', () => finishAct());
}

// ---------- 答题页 ----------
function renderQuiz() {
  state.screen = 'quiz';
  const d = state.detail;
  let html = '<div class="taskbar"><button class="btn btn-ghost" data-act="back-act">返回幕卷</button>'
    + '<span class="hint">阅读理解：共 ' + state.questions.length + ' 题</span></div>'
    + '<div class="quiz-list">';
  state.questions.forEach((q, qi) => {
    const opts = q.options.map(o => {
      const sel = state.quizAnswers[q.questionId] === o.key ? ' sel' : '';
      return '<button class="option' + sel + '" data-q="' + q.questionId + '" data-k="' + o.key + '">' + o.key + '. ' + esc(o.text) + '</button>';
    }).join('');
    const typeName = q.type === 'judge' ? '判断题' : '单选题';
    html += '<div class="qcard"><div class="qtype">' + typeName + ' · 来源：' + esc(q.source) + '</div>'
      + '<div class="qstem">' + (qi + 1) + '. ' + esc(q.stem) + '</div>'
      + '<div class="options">' + opts + '</div></div>';
  });
  html += '</div><div class="actions"><button class="btn btn-primary" data-act="submit-quiz">提交答案</button></div>';
  html += '<div id="quiz-feedback" class="feedback"></div>';
  app.innerHTML = topbar('阅读理解 · ' + d.title) + '<div class="screen quiz">' + html + '</div>';

  bindCommon();
  app.querySelector('[data-act="back-act"]').addEventListener('click', () => renderAct());
  app.querySelectorAll('.option').forEach(o => {
    o.addEventListener('click', () => {
      const qid = o.getAttribute('data-q');
      state.quizAnswers[qid] = o.getAttribute('data-k');
      app.querySelectorAll('.option[data-q="' + qid + '"]').forEach(x => x.classList.remove('sel'));
      o.classList.add('sel');
    });
  });
  app.querySelector('[data-act="submit-quiz"]').addEventListener('click', submitQuiz);
  if (state.quizResults) renderQuizFeedback();
}

async function submitQuiz() {
  const fb = document.getElementById('quiz-feedback');
  if (Object.keys(state.quizAnswers).length < state.questions.length) {
    fb.innerHTML = '<p class="err">请先答完全部题目。</p>';
    return;
  }
  fb.innerHTML = '<p class="hint">判分中…</p>';
  const results = [];
  for (const q of state.questions) {
    const ans = state.quizAnswers[q.questionId];
    const r = await api.grade(POET_ID, state.detail.actId, q.questionId, ans, 1);
    results.push(Object.assign({ questionId: q.questionId, stem: q.stem, chosen: ans }, r));
  }
  state.quizResults = results;
  renderQuizFeedback();
}

function renderQuizFeedback() {
  const fb = document.getElementById('quiz-feedback');
  if (!fb || !state.quizResults) return;
  const items = state.quizResults.map((r, i) => {
    const ok = r.correct;
    return '<div class="qres ' + (ok ? 'ok' : 'bad') + '">'
      + (ok ? '✓' : '✗') + ' 第' + (i + 1) + '题：你的答案 ' + esc(r.chosen) + '，正确答案 ' + esc(r.correctAnswer) + '<br>'
      + '<span class="analysis">解析：' + esc(r.analysis) + '</span></div>';
  }).join('');
  fb.innerHTML = '<div class="quiz-summary">答题结果</div>' + items
    + '<div class="actions"><button class="btn btn-primary" data-act="go-score">本幕完成 · 查看评分</button></div>';
  fb.querySelector('[data-act="go-score"]').addEventListener('click', finishAct);
}

// ---------- 评分 / 总评 ----------
async function finishAct() {
  // 教材必背作品计背诵 + 阅读；其余作品仅按阅读理解计分（reciteAccuracy 传 null）
  const reciteAcc = reciteRequired(state.detail) ? (state.recite ? state.recite.accuracy : state.reciteBest) : null;
  const quizDetail = (state.quizResults || []).map(r => ({ questionId: r.questionId, correct: r.correct, score: r.score, maxScore: r.maxScore }));
  try {
    const sc = await api.score(POET_ID, state.detail.actId, reciteAcc, quizDetail);
    state.actScore = sc;
    state.actScores[state.detail.actNo] = sc;
    saveState();
    renderScore(sc);
  } catch (e) { app.innerHTML = topbar('评分') + '<div class="screen"><p class="err">' + esc(e.message) + '</p></div>'; }
}

function renderScore(sc) {
  state.screen = 'score';
  const d = state.detail;
  const bd = sc.breakdown;
  const isLast = state.actIndex >= state.acts.length - 1;
  const pct = w => (Math.round(w * 1000) / 10) + '%';
  app.innerHTML = topbar('评分 · ' + d.title)
    + '<div class="screen score">'
    + '<div class="score-card">'
    + '<div class="score-num">' + sc.score + '<span class="score-grade">' + esc(sc.grade) + '</span></div>'
    + '<div class="breakdown">'
    + (bd.recite && bd.recite.weight > 0
      ? '<div>背诵 ' + bd.recite.raw + ' × ' + pct(bd.recite.weight) + ' = ' + (Math.round(bd.recite.weighted * 10) / 10) + '</div>'
      : '')
    + '<div>阅读 ' + bd.quiz.raw + ' × ' + pct(bd.quiz.weight) + ' = ' + (Math.round(bd.quiz.weighted * 10) / 10) + '</div>'
    + '</div></div>'
    + '<div class="section"><h4>卷末钩沉</h4>'
    + '<p><b>要旨：</b>' + esc(sc.summary.keyPoint) + '</p>'
    + '<p><b>名句：</b>' + (sc.summary.famousLines || []).map(esc).join(' ／ ') + '</p>'
    + '</div>'
    + '<div class="actions">'
    + (isLast ? '<button class="btn btn-primary" data-act="summary">查看总评</button>'
      : '<button class="btn btn-primary" data-act="next">进入下一幕</button>')
    + '<button class="btn btn-ghost" data-act="back-book">返回诗册</button>'
    + '</div></div>';
  bindCommon();
  app.querySelector('[data-act="back-book"]').addEventListener('click', renderPoemBook);
  const nx = app.querySelector('[data-act="next"]');
  if (nx) nx.addEventListener('click', () => { state.actIndex += 1; enterAct(); });
  const sm = app.querySelector('[data-act="summary"]');
  if (sm) sm.addEventListener('click', renderSummary);
}

function renderSummary() {
  state.screen = 'summary';
  const entries = state.acts.map(a => ({ title: a.title, score: (state.actScores[a.actNo] || {}).score || 0, grade: (state.actScores[a.actNo] || {}).grade || '—' }));
  const scored = entries.filter(e => e.score > 0);
  const avg = scored.length ? Math.round(scored.reduce((s, e) => s + e.score, 0) / scored.length) : 0;
  let grade = '不及格';
  if (avg >= 95) grade = '优秀'; else if (avg >= 85) grade = '良好'; else if (avg >= 70) grade = '及格';
  const rows = entries.map(e => '<tr><td>' + esc(e.title) + '</td><td>' + e.score + '</td><td>' + esc(e.grade) + '</td></tr>').join('');
  const advice = avg >= 90 ? '综合表现优秀，可尝试默写名句、体会浪漫主义气象。' : (avg >= 70 ? '已基本掌握，针对易错字与诗句理解再作巩固。' : '建议重读讲解、分段背诵后再来挑战。');
  app.innerHTML = topbar('总评')
    + '<div class="screen summary">'
    + '<div class="score-card"><div class="score-num">' + avg + '<span class="score-grade">' + grade + '</span></div>'
    + '<div class="hint">《' + esc(state.poet ? state.poet.name : '李白') + '》诗卷总评</div></div>'
    + '<table class="summary-table"><thead><tr><th>篇目</th><th>评分</th><th>等级</th></tr></thead><tbody>' + rows + '</tbody></table>'
    + '<div class="section"><h4>复习建议</h4><p>' + esc(advice) + '</p></div>'
    + '<div class="actions"><button class="btn btn-primary" data-act="back-book">返回诗册</button></div></div>';
  bindCommon();
  app.querySelector('[data-act="back-book"]').addEventListener('click', renderPoemBook);
}

// ---------- 启动 ----------
async function boot() {
  app.innerHTML = '<div class="boot">诗云载入中…</div>';
  state.online = await api.probe();
  state.save = storage.get(POET_ID);
  const r = await api.getPoets();
  state.poets = r.poets;
  state.poet = state.poets.find(p => p.poetId === POET_ID) || state.poets[0];
  try { const a = await api.getActs(POET_ID); state.acts = a.acts; }
  catch (e) { state.acts = []; }
  try { state.eraCatalog = await fetch('./data/eras.json').then(r => r.json()); }
  catch (e) { state.eraCatalog = null; }
  try { state.anthology = await fetch('./data/poets/anthology.json').then(r => r.json()); }
  catch (e) { state.anthology = null; }
  renderHomeCover();
}

bindPageWheel();
boot();
