// 五套校验的顺序执行器：本地推送前钩子与 GitHub Actions 共用同一入口。
// 用法：node tests/run_all.mjs（或 npm test）
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = dirname(fileURLToPath(import.meta.url));
const root = join(__dir, '..');

const SUITES = [
  ['诗卷结构校验', 'pack_schema_test.mjs'],
  ['名作收录测试', 'anthology_test.mjs'],
  ['舆图标注测试', 'mapview_test.mjs'],
  ['前端本地校验', 'frontend_test.mjs'],
  ['手机适配守卫', 'mobile_test.mjs'],
  ['启动冒烟', 'e2e_smoke.mjs'],
];

const failed = [];
const t0 = Date.now();
for (const [label, file] of SUITES) {
  process.stdout.write('\n▶ ' + label + '（tests/' + file + '）\n');
  const r = spawnSync(process.execPath, [join(__dir, file)], { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) failed.push({ label, file, status: r.status, signal: r.signal });
}

const secs = ((Date.now() - t0) / 1000).toFixed(1);
if (failed.length) {
  process.stdout.write('\n✖ 校验未通过（' + failed.length + '/' + SUITES.length + '，用时 ' + secs + 's）\n');
  for (const f of failed) process.stdout.write('  · ' + f.label + '（tests/' + f.file + '）退出码 ' + (f.status ?? f.signal) + '\n');
  process.exit(1);
}
process.stdout.write('\n✔ 全部 ' + SUITES.length + ' 套校验通过（用时 ' + secs + 's）\n');
