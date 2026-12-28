// API client + 在线/离线降级适配（REQ-API-07/08, REQ-NF-02-03）
import { verify as localVerify, gradeAnswer, scoreAct } from './localverify.js';

// 只有从本机（127.0.0.1 / localhost）打开时才默认连本机仓颉后端；
// 部署到 GitHub Pages 等远端静态托管时默认离线判分，避免无效探测与混合内容报错。
const IS_LOCAL_HOST = /^(localhost|127(?:\.\d+){3}|\[::1\]|::1)$/i.test(
  (typeof location !== 'undefined' && location.hostname) || ''
);
const API_BASE = (typeof window !== 'undefined' && window.SHIYUN_API_BASE)
  || (IS_LOCAL_HOST ? 'http://127.0.0.1:18080' : '');

export function createApi() {
  const state = { online: false };
  const packCache = new Map();   // poetId -> 诗卷包
  let tolCache = null;           // tolerance.json 只取一次
  let indexCache = null;         // 诗卷索引

  async function loadPack(poetId) {
    const id = poetId || 'libai';
    if (packCache.has(id)) return packCache.get(id);
    const r = await fetch('./data/poets/' + encodeURIComponent(id) + '.json');
    if (!r.ok) throw new Error('诗卷未找到：' + id);
    const pack = await r.json();
    packCache.set(id, pack);
    return pack;
  }

  async function loadTol() {
    if (tolCache) return tolCache;
    const r = await fetch('./data/tolerance.json');
    if (!r.ok) throw new Error('tolerance.json 未找到');
    tolCache = await r.json();
    return tolCache;
  }

  async function loadIndex() {
    if (indexCache) return indexCache;
    const r = await fetch('./data/poets/index.json');
    if (!r.ok) throw new Error('index.json 未找到');
    indexCache = await r.json();
    return indexCache;
  }

  async function probe() {
    if (!API_BASE) { state.online = false; return false; }
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 800);
      const r = await fetch(API_BASE + '/api/v1/health', { signal: ctrl.signal });
      clearTimeout(timer);
      state.online = r.ok;
    } catch (e) {
      state.online = false;
    }
    return state.online;
  }

  async function get(path) {
    const r = await fetch(API_BASE + path);
    const j = await r.json();
    if (j.code !== 'OK') throw new Error(j.message || j.code);
    return j.data;
  }

  async function post(path, body) {
    const r = await fetch(API_BASE + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(body)
    });
    const j = await r.json();
    if (j.code !== 'OK') throw new Error(j.message || j.code);
    return j.data;
  }

  // 任何在线请求失败（网络不通、后端没有该卷、返回码异常）都回落到本地静态包。
  async function tryOnline(fn) {
    if (!state.online) return { ok: false };
    try {
      return { ok: true, data: await fn() };
    } catch (e) {
      state.online = false;
      return { ok: false };
    }
  }

  return {
    isOnline() { return state.online; },
    setOnline(v) { state.online = !!v; },
    probe,

    async getPoets() {
      const on = await tryOnline(() => get('/api/v1/poets'));
      if (on.ok) return on.data;
      const idx = await loadIndex();
      return {
        poets: idx.packs.map(p => ({
          poetId: p.poetId, name: p.name, dynasty: p.dynasty, era: p.era,
          mapPeriod: p.mapPeriod, actCount: p.actCount
        }))
      };
    },

    async getActs(poetId) {
      const on = await tryOnline(() => get('/api/v1/poets/' + poetId + '/acts'));
      if (on.ok) return on.data;
      const pack = await loadPack(poetId);
      const acts = pack.acts.map(a => ({ actNo: a.actNo, actId: a.actId, title: a.title, year: a.year, yearLabel: a.yearLabel, era: a.era, mapPeriod: a.mapPeriod, placeName: a.place.placeName, lat: a.place.lat, lon: a.place.lon }));
      return { poetId, packVersion: pack.meta.packVersion, acts };
    },

    async getActDetail(poetId, actNo) {
      const on = await tryOnline(() => get('/api/v1/poets/' + poetId + '/acts/' + actNo));
      if (on.ok) return on.data;
      const pack = await loadPack(poetId);
      const a = pack.acts.find(x => x.actNo === actNo);
      if (!a) throw new Error('幕不存在：' + actNo);
      const rest = Object.assign({}, a);
      delete rest.questions;
      rest.questionsAvailable = !!(a.questions && a.questions.length);
      return rest;
    },

    async getQuestions(actId) {
      const on = await tryOnline(() => get('/api/v1/acts/' + actId + '/questions'));
      if (on.ok) return on.data;
      const poetId = pickPoetFromActId(actId);
      const pack = await loadPack(poetId);
      const a = pack.acts.find(x => x.actId === actId);
      const qs = (a && (a.questions || [])).map(q => ({ questionId: q.questionId, type: q.type, stem: q.stem, options: q.options, source: q.source, maxScore: q.maxScore }));
      if (qs.length === 0) throw new Error('本幕练习暂缺');
      return { actId, questions: qs };
    },

    async verify(poetId, actId, text, inputMode) {
      const mode = inputMode || 'keyboard';
      const on = await tryOnline(() => post('/api/v1/recitations/verify', { poetId, actId, inputMode: mode, text }));
      if (on.ok) return on.data;
      const pack = await loadPack(poetId);
      const tol = await loadTol();
      const a = pack.acts.find(x => x.actId === actId);
      if (!text || text.length === 0) throw new Error('请检查背诵内容（为空）');
      return localVerify(a.poemText, text, tol);
    },

    async grade(poetId, actId, questionId, answer, attemptSeq) {
      const seq = attemptSeq || 1;
      const on = await tryOnline(() => post('/api/v1/answers/grade', { poetId, actId, questionId, answer, attemptSeq: seq }));
      if (on.ok) return on.data;
      const pack = await loadPack(poetId);
      const a = pack.acts.find(x => x.actId === actId);
      const q = a.questions.find(x => x.questionId === questionId);
      return gradeAnswer(q, answer);
    },

    async score(poetId, actId, reciteAccuracy, quizDetail) {
      // 仅按阅读计分（教材非必背作品，reciteAccuracy 为 null）时离线计分，避免后端按背诵权重折算
      if (reciteAccuracy !== null) {
        const on = await tryOnline(() => post('/api/v1/acts/' + actId + '/score', { poetId, actId, reciteAccuracy, quizDetail }));
        if (on.ok) return on.data;
      }
      const pack = await loadPack(poetId);
      const tol = await loadTol();
      const a = pack.acts.find(x => x.actId === actId);
      return scoreAct(reciteAccuracy, quizDetail, tol, a);
    }
  };
}

// actId 规则：<poetId>-NN
function pickPoetFromActId(actId) {
  const m = /^(.+)-\d+$/.exec(String(actId || ''));
  return m ? m[1] : 'libai';
}
