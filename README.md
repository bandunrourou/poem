# 诗云 · 诗人诗境舆图

> 一位诗人，一叶诗卷，次第读诗；循其行年，迹之舆图。

[在线试玩](https://bandunrourou.github.io/poem/) · [内容规模](#内容规模) · [本地运行](#本地运行) · [数据 CI](#质量保障)

![诗云封面](assets/cover.svg)

《诗云》是一款以**诗人行年**为主线的古诗文学习游戏。每一位诗人是一叶诗卷，其作品按创作年代排成「幕」；每一幕把诗还原到它诞生那一年的舆图上，玩家依次经历**读诗 → 背诵 → 阅读理解 → 评分结业**，通关即点亮那座城邑，诗与地彼此印证。

当前收录 **6 个时代 · 194 位诗人 · 497 幕**，另有 **499 首**名作条目（其中统编版中小学教材 **280 首**）。前端为零构建静态站，可直接托管在 GitHub Pages，离线也能完整游玩。

## 特性

- **一诗一幕，按年成卷**：幕次严格按创作年代升序编号（`actId = <poetId>-NN`），行年即章节。
- **舆图定位与点亮**：每幕标注创作地；同城多幕合并为一枚朱砂点，圈内以小字标出幕次（如「1/6/9」）；已点亮的城邑之间以朱砂虚线连成游踪；相距过近的点位会轻微错开，避免叠压。
- **按时代显示的图例**：图例随当前诗卷的时代切换（隋唐城邑 / 魏晋城邑 / 宋元城邑…），地名一律用当时称谓，不夹注今地名。
- **朗读**：诗文旁一枚喇叭按钮，调用 Web Speech API 的 `speechSynthesis`，使用操作系统自带语音包，不下载模型；语速可切 `0.75× / 0.86× / 1.1×` 三档并记住选择，换屏自动停读。
- **背诵与容错**：教材必背篇目标红底白字「背诵」，可按键盘默写或语音输入；逐句比对，音近字、多音字与少量错字宽容放行，可反复重背取最佳成绩。非必背篇目点「开始挑战」直接进入阅读理解。
- **评分口径清晰**：必背篇目按「背诵 × 权重 + 阅读理解 × 权重」合成单幕得分；只考阅读理解的篇目，阅读理解权重即为 100%。
- **进度可回看**：已点亮的幕可点左上角序号进入回看态（只读浏览，不再出题），随时返回当前进度；卷首二另有全站进度统计。
- **可安装应用**：`manifest.json` 声明 `display: standalone`，安装后启动即无地址栏、无工具栏；Service Worker 提供离线兜底。
- **固定视口一屏呈现**：无整页滚动条，字号与间距随视口高度自适应；幕卷诗文区以「背景 / 讲解 / 注释 / 释文」分页切换，答案区与按钮始终留足位置。

## 内容规模

| 时代 | 卷（诗人） | 幕（诗篇） |
|---|---:|---:|
| 先秦（含上古、商周） | 16 | 43 |
| 秦汉 | 12 | 28 |
| 魏晋 | 24 | 50 |
| 隋唐 | 51 | 171 |
| 宋元 | 54 | 141 |
| 明清 | 37 | 64 |
| **合计** | **194** | **497** |

- 每幕包含：诗文全文、创作背景（年号 + 公元纪年 + 诗人当时年岁 + 前后史事 + 当时心境）、赏析讲解、注释、释文、创作地定位、朗读、理解题（单选 / 判断，附解析与来源说明）。
- 名作集覆盖 194 位诗人共 499 首，可在诗人名片的「名作一览」中按「全部作品 / 仅看教材篇目」筛选。
- 教材口径：统编版小学、初中、高中必修与选择性必修的古诗文逐篇比对入库；文言文另立卷（如《论语》论学六则、《兰亭集序》《湖心亭看雪》等），与诗词同置于对应时代。

## 页面结构

进入游戏先呈现**两页卷首**，支持鼠标滚轮上下切换、页脚「上一页 / 下一页」与顶栏品牌返回：

1. **卷首一 · 封面**：水墨封面、题字、「展卷启程」，有存档时追加「续卷 · 第 N 幕」。
2. **卷首二 · 择诗人**：时代选择行 + 诗人检索框（按姓名、朝代、生卒或简介即时筛选）+ 全站进度，选择名片即展卷。

幕卷页顶栏提供「玩法指南」弹层与「返回卷首」；正文左侧为舆图，右侧为诗文与四页签（背景 / 讲解 / 注释 / 释文），底部进入背诵、答题、评分与卷末总评。

**手机端**（宽 ≤ 640px 竖屏）另作排布：封面改为「画在上、文在下」不裁切山水，顶栏只留「诗云」，时代行与检索框分行，幕卷改为上图下文单列（舆图固定约 30% 屏高），幕序单行横向滑动并自动把当前幕滚到中间，朗读控件移到诗文上方不压字，按钮触控高度不小于 40px，顶栏与页脚留出刘海屏与底部 Home 指示条的安全区；舆图在手机上支持单指平移、双指捏合缩放。横屏时恢复左右分栏。

## 技术栈

| 层 | 选型 |
|---|---|
| 前端 | 原生 ES Module + CSS + HTML，无框架、无打包、无运行时依赖 |
| 舆图 | 内联 SVG 底图 + 兰勃特等角圆锥投影，点位与游踪线由 `src/mapview.js` 计算 |
| 数据 | 纯 JSON（每位诗人一个卷包），前端直接按 `poetId` 取 `data/poets/<poetId>.json` |
| 存档 | `localStorage`（不可用时自动降级为内存存储） |
| 朗读 | Web Speech API（`speechSynthesis`），系统语音包 |
| 后端 | 仓颉 Cangjie 1.0.6 + stdx 1.0.6.1，提供内容查询、背诵校验、阅读判分与评分结算；**本地可选，源码不在本仓库** |
| 应用化 | `manifest.json` + `sw.js`（离线兜底） |
| 部署 | GitHub Pages（`main` 分支根目录，`.nojekyll`） |

## 目录结构

```
poem/
├─ index.html                # 站点入口
├─ manifest.json             # Web App Manifest（standalone，无地址栏）
├─ sw.js                     # Service Worker（安装条件 + 离线兜底）
├─ 启动游戏.bat              # Windows：起静态服务并以应用模式全屏打开
├─ styles/theme.css          # 主题（水墨纸色 + 朱砂）
├─ src/
│  ├─ main.js                # 状态机与视图：卷首一 → 卷首二 → 幕卷 → 背诵 → 答题 → 评分 → 总评
│  ├─ api.js                 # API client，在线探测与离线降级
│  ├─ localverify.js         # 本地背诵校验与判分（与后端同源规则）
│  ├─ mapview.js             # 舆图渲染：投影、点位避让、游踪线、点亮
│  ├─ speech.js              # 朗读封装（speechSynthesis）
│  └─ storage.js             # localStorage 存档 + 内存降级
├─ assets/
│  ├─ cover.svg              # 卷首水墨封面
│  ├─ icons/                 # PWA 图标 32/180/192/512 与 maskable
│  └─ maps/                  # 七幅底图 *_clean.svg（先秦合并上古/商周两幅，按六时代展示）+ geo_data.json + era_places.json
├─ data/
│  ├─ poets/index.json       # 卷包索引（194 条：poetId / era / actCount / file）
│  ├─ poets/roster.json      # 诗人总目（含规划中的诗人）
│  ├─ poets/anthology.json   # 名作集（499 首，280 首教材）
│  ├─ poets/<poetId>.json    # 单卷诗包：meta + acts[]（每幕含题）
│  ├─ eras.json              # 六时代与诗人名录
│  └─ tolerance.json         # 背诵容错配置
└─ tests/                    # 六套 node 校验 + run_all.mjs 统一入口
```

## 本地运行

前端零构建，任意静态服务器即可：

```bash
python -m http.server 8080 --bind 127.0.0.1
# 打开 http://127.0.0.1:8080/
```

Windows 也可双击 `启动游戏.bat`：自动起本地静态服务，并以应用模式全屏（`--app=` + `--start-fullscreen`，无地址栏、无工具栏、无标题栏）打开 Chrome 或 Edge；`F11` 切回窗口模式，`Alt+F4` 退出。

后端启动后，从 `127.0.0.1` / `localhost` 打开页面会自动探测 `http://127.0.0.1:18080`：可达即在线（走后端判分），不可达即离线（`src/localverify.js` 本地判分，规则与后端同源，由 `tests/frontend_test.mjs` 验证一致）。线上 Pages 默认不探测本机后端（HTTPS 页面访问本机 HTTP 属于混合内容，会被浏览器拦截），确有需要可显式指定 `window.SHIYUN_API_BASE`。

成绩与点亮进度存在浏览器 localStorage，因此**本地存档与线上存档互不相通**。

## 后端 API（本地可选）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/health` | 健康检查 |
| GET | `/api/v1/poets` | 诗人列表 |
| GET | `/api/v1/poets/{poetId}/acts` | 诗幕序列 |
| GET | `/api/v1/poets/{poetId}/acts/{actNo}` | 单幕详情 |
| GET | `/api/v1/acts/{actId}/questions` | 本幕题目（作答前脱敏） |
| POST | `/api/v1/recitations/verify` | 背诵校验（音近、多音、错 1~2 字容错） |
| POST | `/api/v1/answers/grade` | 阅读判分与解析 |
| POST | `/api/v1/acts/{actId}/score` | 单幕评分 |

统一包络 `{code, message, data, requestId}`，`code = "OK"` 为成功，错误为 `E-*` 业务码。

## 质量保障

数据全为 JSON 加原生脚本，年份写错、题号漏写、名片 `actCount` 与实际不符，页面照样打开却会静默出错。因此校验挂在三道闸门上：本地钩子、`npm test`、GitHub Actions。

运行：

```bash
npm test                          # 一次跑完六套，失败即非零退出并列出失败项
node tests/pack_schema_test.mjs   # 也可单跑某一套
```

| 套件 | 覆盖 | 结果 |
|---|---|---|
| `tests/pack_schema_test.mjs` | actNo 连续、actId 规范、年份非递减、字段与 `libai.json` 同构、坐标范围、题号与选项、索引 `actCount` 与实际一致 | 778 项全通过 |
| `tests/anthology_test.mjs` | 194 位诗人均有名作条目、499 首、教材 280 首、代表篇目抽查 | 7/7 |
| `tests/mapview_test.mjs` | 城邑标注、点亮、朱砂虚线游踪、相近点位错开 | 11/11 |
| `tests/frontend_test.mjs` | 离线判分与后端口径一致 | 5/5 |
| `tests/mobile_test.mjs` | 手机竖屏单列、`dvh` 高度、安全区内边距、触控尺寸、舆图指针手势规则不回退 | 17/17 |
| `tests/e2e_smoke.mjs` | 卷首两页、滚轮翻页、引导与名作弹窗、六时代切换、诗人检索、序号回看、离线降级 | 29/29 |

- **本地推前守卫**：`.githooks/pre-push`，跑同一入口，不通过就中止 `git push`。每个克隆启用一次：

  ```bash
  git config core.hooksPath .githooks
  ```

  紧急情况可 `git push --no-verify` 绕过，但云端仍会记录失败。

- **云端 CI**：`.github/workflows/ci.yml`，`push` 到 `main`、`pull_request`、手动 `workflow_dispatch` 触发；`ubuntu-latest` + Node 22，六套各占一个 step，哪套红了在 Actions 页面直接可见。

## 新增一卷的约定

写新诗人卷包时必须遵守（`pack_schema_test` 会逐项检查）：

- 卷包文件 `data/poets/<poetId>.json`，字段集与 `data/poets/libai.json` 完全一致，不增删字段。
- `actId = <poetId>-NN`，`actNo` 从 1 连续递增，`year` 非递减；首幕 `trajectory.prevActId` 为 `null`。
- 题目 id 形如 `q-<actId>-<序号>`；`translation` 行数与 `poemText` 相差不超过 2。
- 卷包自带 `eraMap`，且 `eraMap[meta.era].mapPeriod === meta.mapPeriod`。
- 同步更新 `data/poets/index.json`（新增条目、`actCount` 与实际幕数一致）、`data/eras.json` 的诗人名录与 `data/poets/anthology.json` 的名作条目。

## 部署

- **GitHub Pages**：仓库根目录即站点根，`main` 分支 `/ (root)`，`.nojekyll` 跳过 Jekyll；全部引用均为相对路径，放在子路径下也能正常托管。
- **镜像仓库**：<https://gitcode.com/bandun/poem>（仅作代码镜像，GitCode 的 Pages 目前不向个人命名空间开放）。

## 合规与版权

- 诗文本据《全唐诗》通行本等公版文献；创作背景、赏析讲解、注释、释文为编者整理撰写；题目取材公开中小学语文试题并改写或自编，来源标注在各题 `source` / `sourceNote`。
- 舆图不绘行政界、国界与历史疆界，仅绘自然地理与城邑点位。
- 代码以 [MIT](LICENSE) 许可发布；第三方教材篇目名称与出处归属各自权利人。
