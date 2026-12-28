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
  let localData = null;

  async function loadLocal() {
    if (localData) return localData;
    const [pack, tol] = await Promise.all([
      fetch('./data/poets/libai.json').then(r => r.json()),
      fetch('./data/tolerance.json').then(r => r.json())
    ]);
    localData = { pack, tol };
    return localData;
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

  function isNetErr(e) {
    return e && (e.name === 'TypeError' || e.name === 'AbortError');
  }

  return {
    isOnline() { return state.online; },
    setOnline(v) { state.online = !!v; },
    probe,

    async getPoets() {
      if (state.online) {
        try { return await get('/api/v1/poets'); } catch (e) { if (!isNetErr(e)) throw e; state.online = false; }
      }
      const { pack } = await loadLocal();
      const m = pack.meta;
      return { poets: [{ poetId: m.poetId, name: m.name, dynasty: m.dynasty, era: m.era, mapPeriod: m.mapPeriod, intro: m.intro, actCount: pack.acts.length }] };
    },

    async getActs(poetId) {
      if (state.online) {
        try { return await get('/api/v1/poets/' + poetId + '/acts'); } catch (e) { if (!isNetErr(e)) throw e; state.online = false; }
      }
      const { pack } = await loadLocal();
      const acts = pack.acts.map(a => ({ actNo: a.actNo, actId: a.actId, title: a.title, year: a.year, yearLabel: a.yearLabel, era: a.era, mapPeriod: a.mapPeriod, placeName: a.place.placeName, lat: a.place.lat, lon: a.place.lon }));
      return { poetId, packVersion: pack.meta.packVersion, acts };
    },

    async getActDetail(poetId, actNo) {
      if (state.online) {
        try { return await get('/api/v1/poets/' + poetId + '/acts/' + actNo); } catch (e) { if (!isNetErr(e)) throw e; state.online = false; }
      }
      const { pack } = await loadLocal();
      const a = pack.acts.find(x => x.actNo === actNo);
      const rest = Object.assign({}, a);
      delete rest.questions;
      rest.questionsAvailable = !!(a.questions && a.questions.length);
      return rest;
    },

    async getQuestions(actId) {
      if (state.online) {
        try { return await get('/api/v1/acts/' + actId + '/questions'); } catch (e) { if (!isNetErr(e)) throw e; state.online = false; }
      }
      const { pack } = await loadLocal();
      const a = pack.acts.find(x => x.actId === actId);
      const qs = (a.questions || []).map(q => ({ questionId: q.questionId, type: q.type, stem: q.stem, options: q.options, source: q.source, maxScore: q.maxScore }));
      if (qs.length === 0) throw new Error('本幕练习暂缺');
      return { actId, questions: qs };
    },

    async verify(poetId, actId, text, inputMode) {
      const mode = inputMode || 'keyboard';
      if (state.online) {
        try { return await post('/api/v1/recitations/verify', { poetId, actId, inputMode: mode, text }); } catch (e) { if (!isNetErr(e)) throw e; state.online = false; }
      }
      const { pack, tol } = await loadLocal();
      const a = pack.acts.find(x => x.actId === actId);
      if (!text || text.length === 0) throw new Error('请检查背诵内容（为空）');
      return localVerify(a.poemText, text, tol);
    },

    async grade(poetId, actId, questionId, answer, attemptSeq) {
      const seq = attemptSeq || 1;
      if (state.online) {
        try { return await post('/api/v1/answers/grade', { poetId, actId, questionId, answer, attemptSeq: seq }); } catch (e) { if (!isNetErr(e)) throw e; state.online = false; }
      }
      const { pack } = await loadLocal();
      const a = pack.acts.find(x => x.actId === actId);
      const q = a.questions.find(x => x.questionId === questionId);
      return gradeAnswer(q, answer);
    },

    async score(poetId, actId, reciteAccuracy, quizDetail) {
      if (state.online) {
        try { return await post('/api/v1/acts/' + actId + '/score', { poetId, actId, reciteAccuracy, quizDetail }); } catch (e) { if (!isNetErr(e)) throw e; state.online = false; }
      }
      const { pack, tol } = await loadLocal();
      const a = pack.acts.find(x => x.actId === actId);
      return scoreAct(reciteAccuracy, quizDetail, tol, a);
    }
  };
}