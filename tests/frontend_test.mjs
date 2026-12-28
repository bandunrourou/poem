// 前端本地校验一致性测试：离线口径应与后端一致
import { verify, gradeAnswer, scoreAct } from '../src/localverify.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dir = dirname(fileURLToPath(import.meta.url));
const root = join(__dir, '..');
const pack = JSON.parse(readFileSync(join(root, 'data/poets/libai.json'), 'utf-8'));
const tol = JSON.parse(readFileSync(join(root, 'data/tolerance.json'), 'utf-8'));

let ok = true;
function check(name, cond, detail) {
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : ''));
  ok = ok && cond;
}

// 幕序按年代先后，故按诗题取幕，不依赖 actId 固定对应哪一首
const findAct = (t) => pack.acts.find(a => a.title === t);
const act1 = findAct('望庐山瀑布');
const act2 = findAct('静夜思');

// 正确
let r = verify(act1.poemText, '日照香炉生紫烟遥看瀑布挂前川飞流直下三千尺疑是银河落九天', tol);
check('本地verify正确 acc=100 passed', r.passed === true && r.accuracy === 100, 'acc=' + r.accuracy);

// 音近错1字 霜->双
r = verify(act2.poemText, '床前明月光疑是地上双举头望明月低头思故乡', tol);
check('本地verify音近错1字 passed crit=0', r.passed === true && r.criticalErrors === 0, 'crit=' + r.criticalErrors);

// 错3字非音近 不通过
r = verify(act2.poemText, '床前明日光疑是地上霜举头望明夜低头思故里', tol);
check('本地verify错3字 不通过 crit=3', r.passed === false && r.criticalErrors === 3, 'crit=' + r.criticalErrors);

// 判分
const q1 = act1.questions.find(q => q.questionId === 'q-' + act1.actId + '-1');
const g = gradeAnswer(q1, 'B');
check('gradeAnswer 选B correct', g.correct === true, JSON.stringify(g));

// 评分
const sc = scoreAct(100, [{ score: 10, maxScore: 10 }, { score: 10, maxScore: 10 }], tol, act1);
check('scoreAct 满分100 优秀', sc.score === 100 && sc.grade === '优秀', 'score=' + sc.score);

console.log(ok ? '=== 前端本地校验 ALL PASS ===' : '=== SOME FAILED ===');
process.exit(ok ? 0 : 1);