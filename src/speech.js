// 朗读：Web Speech API（speechSynthesis）+ 操作系统自带语音包
// 零依赖、零构建；不支持时上层隐藏按钮。

const synth = typeof window !== 'undefined' && window.speechSynthesis ? window.speechSynthesis : null;
const Utter = typeof window !== 'undefined' ? (window.SpeechSynthesisUtterance || null) : null;

let queue = [];            // 待读片段
let cursor = 0;
let speaking = false;      // 整体是否在朗读
let token = 0;             // 递增令牌，用于丢弃过期的回调
let handlers = {};
let cachedVoice = null;
let rate = 0.86; // 语速，可由界面调节并持久保存

export function isSpeechSupported() {
  return !!(synth && Utter);
}

export function isSpeaking() {
  return speaking;
}

/** 设置朗读语速（0.5–1.6），返回生效值 */
export function setRate(r) {
  const v = Math.min(1.6, Math.max(0.5, Number(r) || 0.86));
  rate = v;
  return v;
}

export function getRate() {
  return rate;
}

// ---------- 选择系统语音包 ----------
function pickVoice() {
  if (!synth) return null;
  if (cachedVoice) return cachedVoice;
  const list = synth.getVoices() || [];
  if (!list.length) return null;
  const zh = list.filter(v => /^zh/i.test(v.lang || ''));
  if (!zh.length) return null;
  const prefer = /Xiaoxiao|Xiaoyi|Yunxi|Yunyang|Huihui|Yaoyao|Kangkang|Ting-?Ting|Mei-?Jia|female|女/i;
  const score = v => (/^zh[-_]CN/i.test(v.lang || '') ? 30 : 0)
    + (v.localService ? 10 : 0)
    + (v.default ? 6 : 0)
    + (prefer.test(v.name || '') ? 4 : 0);
  cachedVoice = zh.slice().sort((a, b) => score(b) - score(a))[0];
  return cachedVoice;
}

if (synth) {
  // 语音列表在部分内核里是异步就绪的
  synth.addEventListener?.('voiceschanged', () => { cachedVoice = null; });
}

// ---------- 长诗切段（避免内核在长句中途截断） ----------
function splitLine(line) {
  return String(line || '')
    .split(/(?<=[，。！？；、：,])/)
    .map(s => s.trim())
    .filter(Boolean);
}

function buildSegments(lines, maxLen = 56) {
  const pieces = [];
  for (const line of lines) pieces.push(...splitLine(line));
  const segs = [];
  let buf = '';
  for (const p of pieces) {
    if (!buf) { buf = p; continue; }
    if ((buf + p).length <= maxLen) buf += p;
    else { segs.push(buf); buf = p; }
  }
  if (buf) segs.push(buf);
  return segs.length ? segs : [String(lines.join(''))];
}

function notify(state) {
  try { handlers.onState && handlers.onState(state); } catch (e) { /* noop */ }
}

function speakNext(myToken) {
  if (myToken !== token) return;
  if (cursor >= queue.length) { finish(myToken); return; }
  const u = new Utter(queue[cursor++]);
  const v = pickVoice();
  if (v) u.voice = v;
  u.lang = 'zh-CN';
  u.rate = rate;   // 默认略慢，便于跟读
  u.pitch = 1.02;
  u.volume = 1;
  u.onend = () => speakNext(myToken);
  u.onerror = () => { if (myToken === token) finish(myToken); };
  try { synth.speak(u); } catch (e) { finish(myToken); }
  if (synth.paused) { try { synth.resume(); } catch (e) { /* noop */ } }
}

function finish(myToken) {
  if (myToken !== token) return;
  speaking = false;
  queue = [];
  cursor = 0;
  notify(false);
}

/**
 * 开始朗读若干行诗句。
 * @param {string[]} lines 诗句行
 * @param {{title?: string, onState?: (speaking:boolean)=>void}} opts
 */
export function speak(lines, opts = {}) {
  if (!isSpeechSupported() || !lines || !lines.length) return false;
  stop(true);
  token += 1;
  const myToken = token;
  handlers = opts;
  if (opts.rate) setRate(opts.rate);
  queue = buildSegments(lines);
  cursor = 0;
  speaking = true;
  if (!pickVoice()) cachedVoice = null; // 触发一次重新获取
  try { synth.cancel(); } catch (e) { /* noop */ }
  notify(true);
  // 起点延后一帧，规避部分内核在 cancel 后立即 speak 被吞掉
  setTimeout(() => speakNext(myToken), 40);
  return true;
}

/** 停止朗读；silent 为内部调用（不回调 onState） */
export function stop(silent = false) {
  token += 1;
  queue = [];
  cursor = 0;
  const was = speaking;
  speaking = false;
  if (synth) { try { synth.cancel(); } catch (e) { /* noop */ } }
  if (was && !silent) notify(false);
}

/** 切换：正在读则停，否则从头读 */
export function toggleSpeech(lines, opts = {}) {
  if (speaking) { stop(); return false; }
  return speak(lines, opts);
}
