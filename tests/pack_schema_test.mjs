// 诗卷包结构校验：data/poets/*.json 必须与 libai.json 同构（字段、编号、坐标、题目答案）
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'data', 'poets');
const META_KEYS = ['poetId', 'name', 'reading', 'dynasty', 'era', 'mapPeriod', 'birthYear', 'deathYear', 'intro', 'packVersion', 'sourceNote'];
const ACT_KEYS = ['actNo', 'actId', 'title', 'author', 'year', 'yearLabel', 'era', 'mapPeriod', 'poemText', 'background', 'appreciation', 'translation', 'glossary', 'place', 'trajectory', 'questions'];

let pass = 0;
let fail = 0;
const ok = (name) => { pass++; console.log('PASS ' + name); };
const bad = (name, msg) => { fail++; console.log('FAIL ' + name + '  ' + msg); };

// 只校验诗卷包，跳过索引、名作全录与诗人总目
const files = readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'index.json' && f !== 'anthology.json' && f !== 'roster.json');
const index = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'));
const indexIds = index.packs.map(p => p.poetId);

function missingKeys(obj, keys) {
  return keys.filter(k => obj[k] === undefined || obj[k] === null || obj[k] === '');
}
function hasBadChar(s) {
  return /[\ufffdï]/.test(String(s));
}

for (const f of files) {
  const poetId = f.replace(/\.json$/, '');
  let pack;
  try { pack = JSON.parse(readFileSync(join(dir, f), 'utf8')); } catch (e) { bad(f, 'JSON 解析失败 ' + e.message); continue; }

  const m = pack.meta || {};
  const mk = missingKeys(m, META_KEYS);
  if (mk.length) bad(f, 'meta 缺字段 ' + mk.join(','));
  else if (m.poetId !== poetId) bad(f, 'meta.poetId 与文件名不一致');
  else ok(f + ' meta 完整');

  if (!pack.eraMap || !pack.eraMap[m.era] || pack.eraMap[m.era].mapPeriod !== m.mapPeriod) bad(f, 'eraMap 与 meta.era/mapPeriod 不一致');
  else ok(f + ' eraMap 一致');

  if (!Array.isArray(pack.acts) || pack.acts.length === 0) { bad(f, 'acts 为空'); continue; }

  let actOk = true;
  pack.acts.forEach((a, i) => {
    const ak = missingKeys(a, ACT_KEYS);
    if (ak.length) { bad(f, '第' + (i + 1) + '幕缺字段 ' + ak.join(',')); actOk = false; return; }
    if (a.actNo !== i + 1) { bad(f, 'actNo 非连续'); actOk = false; }
    if (a.actId !== poetId + '-' + String(i + 1).padStart(2, '0')) { bad(f, 'actId 命名不符 ' + a.actId); actOk = false; }
    if (typeof a.year !== 'number' || Number.isNaN(a.year)) { bad(f, '第' + (i + 1) + '幕 year 非数字'); actOk = false; }
    if (i > 0 && !(a.year >= pack.acts[i - 1].year)) { bad(f, '第' + (i + 1) + '幕未按年代先后排序（' + pack.acts[i - 1].year + ' → ' + a.year + '）'); actOk = false; }
    if (a.era !== m.era || a.mapPeriod !== m.mapPeriod) { bad(f, '第' + a.actNo + '幕 era/mapPeriod 与 meta 不一致'); actOk = false; }
    if (!Array.isArray(a.poemText) || a.poemText.length === 0 || a.poemText.some(l => !l.trim())) { bad(f, '第' + a.actNo + '幕 poemText 为空行'); actOk = false; }
    if (String(a.background).length < 20 || String(a.appreciation).length < 20) { bad(f, '第' + a.actNo + '幕背景/讲解过短'); actOk = false; }
    if (hasBadChar(a.title) || hasBadChar(a.background) || hasBadChar(a.appreciation) || a.poemText.some(hasBadChar)) { bad(f, '第' + a.actNo + '幕含乱码字符'); actOk = false; }
    if (!Array.isArray(a.glossary) || a.glossary.length < 1) { bad(f, '第' + a.actNo + '幕 glossary 为空'); actOk = false; }
    else for (const g of a.glossary) {
      if (!g.word || !g.reading || !g.meaning) { bad(f, '第' + a.actNo + '幕 glossary 条目不全'); actOk = false; }
    }
    if (!Array.isArray(a.translation) || a.translation.length < 1 || a.translation.some(t => typeof t !== 'string' || !t.trim())) {
      bad(f, '第' + a.actNo + '幕 translation 为空或含空行'); actOk = false;
    } else if (Math.abs(a.translation.length - a.poemText.length) > 2) {
      bad(f, '第' + a.actNo + '幕 translation 行数与原文失衡（' + a.translation.length + '/' + a.poemText.length + '）'); actOk = false;
    }
    if (a.translation.some(hasBadChar)) { bad(f, '第' + a.actNo + '幕 translation 含乱码字符'); actOk = false; }
    const p = a.place || {};
    if (typeof p.placeName !== 'string' || !p.placeName) { bad(f, '第' + a.actNo + '幕 placeName 缺失'); actOk = false; }
    if (!(p.lat >= 15 && p.lat <= 55) || !(p.lon >= 70 && p.lon <= 140)) { bad(f, '第' + a.actNo + '幕坐标越界 ' + p.lat + ',' + p.lon); actOk = false; }
    if (!a.trajectory || a.trajectory.order !== i + 1) { bad(f, '第' + a.actNo + '幕 trajectory.order 不符'); actOk = false; }
    const expectPrev = i === 0 ? null : pack.acts[i - 1].actId;
    if (a.trajectory && a.trajectory.prevActId !== expectPrev) { bad(f, '第' + a.actNo + '幕 prevActId 断链'); actOk = false; }
    if (!Array.isArray(a.questions) || a.questions.length === 0) { bad(f, '第' + a.actNo + '幕无题目'); actOk = false; return; }
    a.questions.forEach((q, qi) => {
      const qid = 'q-' + a.actId + '-' + (qi + 1);
      if (q.questionId !== qid) { bad(f, '题目编号不符 ' + q.questionId + ' 期望 ' + qid); actOk = false; }
      if (!q.stem || !q.analysis) { bad(f, qid + ' 题干或解析为空'); actOk = false; }
      if (!Array.isArray(q.options) || q.options.length < 2) { bad(f, qid + ' 选项不足'); actOk = false; }
      else if (!q.options.some(o => o.key === q.answer)) { bad(f, qid + ' answer 不在选项中'); actOk = false; }
      if (q.type !== 'single' && q.type !== 'judge') { bad(f, qid + ' type 非法'); actOk = false; }
      if (typeof q.maxScore !== 'number' || q.maxScore <= 0) { bad(f, qid + ' maxScore 非法'); actOk = false; }
    });
  });
  if (actOk) ok(f + ' 全 ' + pack.acts.length + ' 幕结构通过');

  const meta = index.packs.find(p => p.poetId === poetId);
  if (!meta) bad(f, '未登记到 index.json');
  else if (meta.actCount !== pack.acts.length) bad(f, 'index 中 actCount 与包不一致');
  else ok(f + ' 与 index.json 登记一致');
}

for (const id of indexIds) {
  if (!files.includes(id + '.json')) bad('index.json', '登记了不存在的包 ' + id);
}
if (indexIds.length === new Set(indexIds).size && indexIds.every(id => files.includes(id + '.json'))) ok('index.json 与磁盘文件一一对应');

// 与基准卷 libai.json 的字段集必须完全一致
const base = JSON.parse(readFileSync(join(dir, 'libai.json'), 'utf8'));
const baseMetaKeys = Object.keys(base.meta).sort().join(',');
const baseActKeys = Object.keys(base.acts[0]).sort().join(',');
let same = true;
for (const f of files) {
  const p = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  if (Object.keys(p.meta).sort().join(',') !== baseMetaKeys) { bad(f, 'meta 字段集与 libai 不同'); same = false; }
  if (Object.keys(p.acts[0]).sort().join(',') !== baseActKeys) { bad(f, 'act 字段集与 libai 不同'); same = false; }
}
if (same) ok('全部诗卷字段集与 libai.json 同构');

console.log(fail === 0 ? '\n=== 诗卷结构校验 ALL PASS（' + pass + ' 项）===' : '\n=== 诗卷结构校验 ' + fail + ' 项 FAIL ===');
process.exit(fail === 0 ? 0 : 1);
