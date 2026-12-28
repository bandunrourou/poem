// 本地校验兜底：与后端 recite.cj / score.cj 同源规则（离线降级，REQ-NF-02-03）
const PUNCT = "，。！？、；：“”‘’（）《》〈〉…—·「」『』【】,.!?;:\"'()[]{}<>/\\| \u3000\n\r\t";

export function stripPunct(s) {
  let r = '';
  for (const ch of s) {
    if (!PUNCT.includes(ch)) r += ch;
  }
  return r;
}

function equiv(a, b, phon) {
  if (a === b) return true;
  if (phon[a] && phon[a] === b) return true;
  if (phon[b] && phon[b] === a) return true;
  return false;
}

export function editDistance(std, inp, phon) {
  const n = std.length, m = inp.length, w = m + 1;
  const dp = new Array((n + 1) * w).fill(0);
  for (let i = 0; i <= n; i++) dp[i * w] = i;
  for (let j = 0; j <= m; j++) dp[j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = equiv(std[i - 1], inp[j - 1], phon) ? 0 : 1;
      let v = dp[(i - 1) * w + j] + 1;
      const ins = dp[i * w + (j - 1)] + 1;
      if (ins < v) v = ins;
      const sub = dp[(i - 1) * w + (j - 1)] + cost;
      if (sub < v) v = sub;
      dp[i * w + j] = v;
    }
  }
  return dp[n * w + m];
}

function lcsLen(a, b) {
  const n = a.length, m = b.length, w = m + 1;
  const dp = new Array((n + 1) * w).fill(0);
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      if (a[i - 1] === b[j - 1]) dp[i * w + j] = dp[(i - 1) * w + (j - 1)] + 1;
      else dp[i * w + j] = Math.max(dp[(i - 1) * w + j], dp[i * w + (j - 1)]);
    }
  }
  return dp[n * w + m];
}

export function gradeOf(acc, th) {
  if (acc >= th['优秀']) return '优秀';
  if (acc >= th['良好']) return '良好';
  if (acc >= th['及格']) return '及格';
  return '不及格';
}

export function verify(poemText, inputText, tol) {
  const phon = tol.phoneticDict || {};
  const std = Array.from(stripPunct(poemText.join('')));
  const inp = Array.from(stripPunct(inputText));
  const crit = editDistance(std, inp, phon);
  const denom = Math.max(std.length, inp.length);
  let acc = 100;
  if (denom > 0) acc = Math.max(0, Math.round((1 - crit / denom) * 100));
  const passed = crit <= tol.toleranceMax;
  const th = tol.gradeThreshold;
  const lineFeedback = poemText.map((line, idx) => {
    const lr = Array.from(stripPunct(line));
    let rate = 1;
    if (lr.length > 0) rate = lcsLen(lr, inp) / lr.length;
    return { line: idx + 1, matchRate: Math.round(rate * 100) / 100, ok: rate >= 0.9 };
  });
  return {
    passed, accuracy: acc, grade: gradeOf(acc, th), criticalErrors: crit,
    inputMode: 'keyboard', diff: [], lineFeedback,
    configSnapshot: { toleranceMax: tol.toleranceMax, dictVersion: tol.dictVersion || '2026.1', gradeThreshold: 'default-v1' }
  };
}

export function gradeAnswer(question, answer) {
  const correct = answer === question.answer;
  return {
    questionId: question.questionId, correct,
    score: correct ? question.maxScore : 0, maxScore: question.maxScore,
    correctAnswer: question.answer, analysis: question.analysis
  };
}

export function scoreAct(reciteAccuracy, quizDetail, tol, act) {
  // reciteAccuracy 为 null：教材非必背作品，只按阅读理解计分
  const noRecite = reciteAccuracy === null || reciteAccuracy === undefined;
  const wr = noRecite ? 0 : tol.weights.recite, wc = noRecite ? 1 : tol.weights.quiz;
  const rec = noRecite ? 0 : reciteAccuracy;
  let sum = 0, max = 0;
  for (const q of quizDetail) { sum += q.score; max += q.maxScore; }
  const quizRaw = max > 0 ? Math.round((sum * 100) / max) : 100;
  let total = Math.round(rec * wr + quizRaw * wc);
  total = Math.max(0, Math.min(100, total));
  return {
    actId: act.actId, score: total, grade: gradeOf(total, tol.gradeThreshold),
    breakdown: {
      recite: { raw: rec, weight: wr, weighted: rec * wr },
      quiz: { raw: quizRaw, weight: wc, weighted: quizRaw * wc }
    },
    summary: {
      keyPoint: act.appreciation || '',
      famousLines: act.poemText && act.poemText.length ? [act.poemText[act.poemText.length - 1]] : [],
      pitfalls: []
    },
    incomplete: max === 0
  };
}