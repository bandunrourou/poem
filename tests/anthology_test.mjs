// 名作收录测试：校验 eras.json 中每位诗人的作品集完整性、教材标注与原文
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = dirname(fileURLToPath(import.meta.url));
const root = join(__dir, '..');
const eras = JSON.parse(readFileSync(join(root, 'data/eras.json'), 'utf-8'));
const anth = JSON.parse(readFileSync(join(root, 'data/poets/anthology.json'), 'utf-8'));

let ok = true;
function check(name, cond, detail) { console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); ok = ok && cond; }

const byPoet = new Map();
for (const e of anth.eras) for (const p of e.poets || []) byPoet.set(p.name, { era: e.id, works: p.works || [] });
const allPoets = eras.eras.flatMap(e => e.poets.map(p => p.name));
const totalWorks = [...byPoet.values()].reduce((s, x) => s + x.works.length, 0);
const tbWorks = [...byPoet.values()].reduce((s, x) => s + x.works.filter(w => w.textbook).length, 0);

check(' eras.json 中全部诗人均有作品收录', allPoets.every(n => byPoet.has(n) && byPoet.get(n).works.length > 0),
  '诗人 ' + allPoets.length + ' 位，作品 ' + totalWorks + ' 首，教材 ' + tbWorks + ' 首');
check('作品总量不少于 120 首、教材收录不少于 90 首', totalWorks >= 120 && tbWorks >= 90);
check('每首作品含标题、体裁与原文行', [...byPoet.values()].every(x => x.works.every(w =>
  w.title && w.form && Array.isArray(w.lines) && w.lines.length > 0 && w.lines.every(l => typeof l === 'string' && l.length > 0))));
check('节选作品均标注 excerpt', [...byPoet.values()].every(x => x.works.every(w => w.title.includes('节选') || !w.excerpt)));
check('教材优先：李白/杜甫/苏轼收录数均≥14', ['李白', '杜甫', '苏轼'].every(n => (byPoet.get(n)?.works.length || 0) >= 14));
check('李白包含首批三幕诗作', ['望庐山瀑布', '静夜思', '早发白帝城'].every(t =>
  byPoet.get('李白').works.some(w => w.title === t)));
check('屈原含《离骚》《国殇》，陶渊明含《饮酒》《归园田居》',
  ['离骚（节选）', '九歌·国殇'].every(t => byPoet.get('屈原').works.some(w => w.title === t)) &&
  ['饮酒（其五）', '归园田居（其一）'].every(t => byPoet.get('陶渊明').works.some(w => w.title === t)));

console.log(ok ? '=== 名作收录测试 ALL PASS ===' : '=== SOME FAILED ===');
process.exit(ok ? 0 : 1);
