// 手机端适配的静态守卫：竖屏单列布局、dvh 高度、安全区、触控尺寸与舆图手势的关键规则不可回退
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = dirname(fileURLToPath(import.meta.url));
const root = join(__dir, '..');
const css = readFileSync(join(root, 'styles/theme.css'), 'utf-8');
const html = readFileSync(join(root, 'index.html'), 'utf-8');
const mainJs = readFileSync(join(root, 'src/main.js'), 'utf-8');
const mapJs = readFileSync(join(root, 'src/mapview.js'), 'utf-8');

let ok = true;
function check(name, cond) {
  console.log((cond ? 'PASS ' : 'FAIL ') + name);
  ok = ok && cond;
}

// 取出手机竖屏媒体查询块（配对大括号），后续断言都限定在该块内
function mediaBlock(source, head) {
  const start = source.indexOf(head);
  if (start < 0) return '';
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(open, i + 1);
    }
  }
  return '';
}
const phone = mediaBlock(css, '@media (max-width: 640px)');
const landscape = mediaBlock(css, '@media (orientation: landscape) and (max-height: 520px)');

check('index.html 声明 viewport-fit=cover（刘海屏满屏）', /viewport-fit=cover/.test(html));
check('#app 高度使用 dvh，避免手机地址栏遮挡页脚', /height:\s*100dvh/.test(css));
check('存在手机竖屏媒体查询块', phone.length > 500);
check('竖屏幕卷改单列（.act-layout 纵向 flex）', /\.act-layout\s*\{[^}]*flex-direction:\s*column/.test(phone));
check('竖屏舆图给定高度且不撑破页面', /\.map-box\s*\{[^}]*height:\s*30dvh/.test(phone));
check('竖屏幕序单行横向滑动', /\.progress\s*\{[^}]*flex-wrap:\s*nowrap/.test(phone));
check('竖屏朗读控件离开诗文叠加层（static + 排序）', /\.speak-btn\s*\{[^}]*position:\s*static/.test(phone) && /\.speak-rate\s*\{[^}]*position:\s*static/.test(phone));
check('竖屏封面改为「画在上、文在下」不裁切', /\.cover-art\s*\{[^}]*position:\s*static/.test(phone));
check('竖屏顶栏只留「诗云」二字', /\.brand-tail\s*\{\s*display:\s*none/.test(phone) && /class="brand-tail"/.test(mainJs));
check('触控尺寸：按钮最小高度 ≥40px', /\.btn\s*\{[^}]*min-height:\s*40px/.test(phone));
check('安全区内边距覆盖顶栏与页脚', /env\(safe-area-inset-top\)/.test(phone) && /env\(safe-area-inset-bottom\)/.test(phone));
check('触屏设备不保留:hover 悬停态', /@media \(hover:\s*none\)/.test(css));
check('手机横屏恢复左右分栏', /grid-template-columns:\s*42% 1fr/.test(landscape));
check('舆图容器禁用手势默认滚动（touch-action）', /touch-action:\s*none/.test(phone) || /svg\.style\.touchAction = 'none'/.test(mapJs));
check('舆图支持指针事件单指平移', /pointerdown/.test(mapJs) && /pointermove/.test(mapJs));
check('舆图支持双指捏合缩放', /pinchStart/.test(mapJs) && /pointers\.size === 2/.test(mapJs));
check('打开幕卷时把当前幕序号滚到可视中间', /scrollLeft \+= \(dr\.left - pr\.left\)/.test(mainJs));

console.log(ok ? '=== 手机适配 ALL PASS ===' : '=== 手机适配 FAILED ===');
process.exit(ok ? 0 : 1);
