# 诗云 · 诗人诗境舆图

> 一位诗人，一叶诗卷，次第读诗；循其行年，迹之舆图。

**在线试玩：<https://bandunrourou.github.io/poem/>**（GitHub Pages，纯静态托管，离线判分）

《诗云》是一款**古诗文学习游戏**。以诗人为主线，按其创作时间顺序编排「幕」，每幕一首诗，定位到该诗创作朝代的真实历史地理舆图上；玩家逐幕**读诗（全文/背景/讲解）→ 背诵（语音或键盘）→ 阅读理解（选择/判断）→ 评分结业**。现已收录 6 个时代、**194 位诗人 / 497 幕**（含唐宋八大家、先秦诸子、教材文言文卷与名篇补幕）。

本作复用《寻姓：九州迁徙录》的**七时期水墨大地图资产**与**章节式卷轴**骨架，将「择姓经营」改造为「择诗人读诗」；前端采用原生 **JavaScript + CSS + HTML**（零构建、无打包），后端为**仓颉（Cangjie）**服务（源码不入本仓库，见「本地开发」）。

进入游戏先呈现**三页独立卷首**（支持**鼠标滚轮上下切换**、页脚「上一页 / 下一页」及顶栏品牌返回卷首一）：

- **卷首一 · 封面**：水墨封面（`assets/cover.svg`）、题字与「展卷启程 / 续卷 / 玩法介绍 / 玩法指南」。
- **卷首二 · 玩法介绍**：一幕四境（读诗 → 背诵 → 阅读理解 → 评分结业）、特色说明与三步上手引导。
- **卷首三 · 择诗人**：时代选择行（先秦、秦汉、魏晋、隋唐、宋元、明清），下方显示该时期的**诗人名片**（`data/eras.json`），194 张名片全部可展卷。
- **名作一览**：每张诗人名片提供「名作一览」弹窗，可切换「全部作品 / 仅看教材篇目」；作品集见 `data/poets/anthology.json`，覆盖 6 个时代 194 位诗人共 **499 首**（其中统编版中小学教材收录 **280 首**）。

幕卷舆图按当前时期显示 `geo_data.json` 中的**各城邑名称**（避让排布、悬停可看今地名），并叠加诗境点位与游踪线；**每完成一首诗的挑战，即点亮对应城市**（朱砂实点 + 赭金光晕），亮灯状态随存档持久保留。

全站采用**固定视口无滚动条布局**：字号与间距随视口高度自适应，幕卷诗文区以「背景 / 讲解 / 注释 / 释文」分页切换，所有页面一屏呈现。

## 内容规模

- 时代六卷：**先秦 16 卷 43 幕 · 秦汉 12 卷 28 幕 · 魏晋 24 卷 50 幕 · 隋唐 51 卷 171 幕 · 宋元 54 卷 141 幕 · 明清 37 卷 64 幕**，合计 **194 卷 497 幕**。
- 每幕一首（篇）诗，按创作年代升序编号（`actId = <poetId>-NN`）；同城多幕在舆图上合并为一点，圆点内以「1/6/9」小字标出幕次。
- 每幕含：诗全文、创作背景（年号 + 公元纪年 + 诗人当时岁数 + 前后史事 + 当时心境）、赏析讲解、注释、释文、创作地舆图定位、朗读（Web Speech API，可切 0.75×/0.86×/1.1× 三档语速并记住选择）、理解题。
- 卷首三提供**诗人检索**（按姓名、朝代、生卒或简介关键词即时筛选）与**全站进度**（累加各卷存档，显示已点亮幕数 / 总幕数 / 收录诗人总数）。
- 教材口径：统编版小学 112 首 + 初中 85 首 + 高中必修/选择性必修古诗词已逐篇比对入库；必背作品在标题行标红底白字「背诵」并按「背诵 × 权重 + 阅读理解 × 权重」计分，非必背作品只考阅读理解（阅读理解权重 100%）。

## 技术栈

| 层 | 选型 |
|---|---|
| 前端 | 原生 ES Module（无框架、无打包）+ 内联 SVG 舆图 + localStorage 存档 |
| 后端 | 仓颉 Cangjie 1.0.6 + stdx 1.0.6.1（HTTP/JSON/文件），提供内容查询、背诵校验、阅读判分、评分结算 API ——**本地可选，源码不在本仓库** |
| 数据 | 诗卷包 JSON（`data/poets/<poetId>.json`，每卷一位诗人、按年代升序多幕）+ 诗卷索引（`data/poets/index.json`）+ 容错配置（`data/tolerance.json`）+ 时代诗人名录（`data/eras.json`）+ 名作集（`data/poets/anthology.json`）+ 诗人总目（`data/poets/roster.json`），前后端内容同源 |
| 地图资产 | 七时期 `assets/maps/*_clean.svg` + 兰勃特等角圆锥投影 |
| 应用化 | `manifest.json`（`display: standalone`）+ `sw.js`（离线兜底），可安装为桌面/主屏应用 |

## 在线游玩与部署

仓库根目录本身就是站点根：

- 线上地址：<https://bandunrourou.github.io/poem/>（分支 `main`，目录 `/ (root)`，`.nojekyll` 跳过 Jekyll 处理）。
- 全部引用均为相对路径（`./`），放在子路径下也可直接托管。
- Pages 为 HTTPS，满足 PWA 安装与 Service Worker 的安全上下文要求：在页面里点地址栏右侧「安装」，或手机「添加到主屏幕」，启动即**无地址栏窗口**。

## 本地开发

前端零构建，任意静态服务器即可：

```bash
# 在仓库根目录
python -m http.server 8080 --bind 127.0.0.1
# 浏览器访问 http://127.0.0.1:8080/
```

Windows 下也可双击 `启动游戏.bat`：会自动拉起静态服务并以**应用模式全屏**（`--app=` + `--start-fullscreen`，无地址栏、无工具栏、无标题栏与窗口图标）打开 Chrome 或 Edge；`F11` 可切回窗口模式，`Alt+F4` 退出。

后端（仓颉）源码位于本地工程的 `server/` 目录，**不随本仓库发布**。启动后端后，从 `127.0.0.1`/`localhost` 打开页面会自动探测 `http://127.0.0.1:18080`：可达即**在线**（走后端判分），不可达即**离线模式**（`src/localverify.js` 本地判分，规则与后端同源，`tests/frontend_test.mjs` 验证一致性）。从 Pages 打开默认**不探测**本机后端（HTTPS 访问本机 HTTP 会被混合内容拦截），确有需要可用 `window.SHIYUN_API_BASE` 显式指定。

成绩与点亮进度存于浏览器 localStorage，因此**本地存档与线上存档互不相通**。

## 目录结构

```
poem/
├─ index.html / package.json / styles/theme.css   # 站点入口与主题
├─ manifest.json            # Web App Manifest（display: standalone，无地址栏的应用窗口）
├─ sw.js                    # Service Worker（安装条件 + 离线兜底）
├─ .nojekyll                # GitHub Pages 跳过 Jekyll 处理
├─ src/                     # 前端 ES Module
│  ├─ main.js               # 状态机与视图（卷首一→卷首二→卷首三→幕卷→背诵→答题→评分→总评）
│  ├─ api.js                # API client + 在线/离线降级
│  ├─ localverify.js        # 本地背诵校验/判分（与后端同源规则，离线兜底）
│  ├─ mapview.js            # 舆图渲染（底图 + 投影 + 游踪线 + 点亮）
│  └─ storage.js            # localStorage 存档 + 内存降级
├─ assets/cover.svg         # 卷首页水墨封面插画
├─ assets/icons/            # PWA 图标 32/180/192/512 + maskable（朱砂「诗」印）
├─ assets/maps/             # 七幅底图 *_clean.svg（先秦合并上古/商周两幅，共六时代）+ geo_data.json + era_places.json
├─ data/                    # poets/<poetId>.json（194 卷）、poets/index.json、poets/anthology.json、poets/roster.json、tolerance.json、eras.json
├─ tests/                   # 诗卷结构、名作收录、舆图标注、前端本地校验、启动冒烟（node 直跑）
│  └─ run_all.mjs           # 五套校验统一入口（npm test / pre-push / CI 共用）
├─ .githooks/pre-push       # 本地推送前守卫（git config core.hooksPath .githooks 启用）
└─ .github/workflows/ci.yml # 云端数据 CI（push / pull_request / 手动触发）
```

## 后端 API（概览，本地可选）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/health` | 健康检查 |
| GET | `/api/v1/poets` | 诗人列表 |
| GET | `/api/v1/poets/{poetId}/acts` | 诗幕序列 |
| GET | `/api/v1/poets/{poetId}/acts/{actNo}` | 单幕详情（诗全文/背景/讲解） |
| GET | `/api/v1/acts/{actId}/questions` | 本幕题目（作答前脱敏） |
| POST | `/api/v1/recitations/verify` | 背诵校验（音近/多音/错 1~2 字容错） |
| POST | `/api/v1/answers/grade` | 阅读判分 + 解析 |
| POST | `/api/v1/acts/{actId}/score` | 单幕评分（背诵×权重 + 阅读×权重） |

统一包络：`{code, message, data, requestId}`，`code="OK"` 成功，错误为 `E-*` 业务码。

## 验证结果

`node tests/<file>.mjs` 直接运行，无浏览器依赖（`e2e_smoke` 为 DOM 桩冒烟）；也可 `npm test` 一次跑完五套（统一入口 `tests/run_all.mjs`，任一失败即以非零码退出并列出失败项）：

- 诗卷结构 `tests/pack_schema_test.mjs`：**778 项全通过**（actNo 连续、actId 规范、年份非递减、字段与 `libai.json` 同构、坐标范围、题号与选项、index 的 actCount 与包一致）。
- 名作收录 `tests/anthology_test.mjs`：**7/7 通过**（194 位诗人均有名作条目、499 首、教材 280 首）。
- 舆图标注与点亮 `tests/mapview_test.mjs`：**11/11 通过**（城邑标注、点亮、朱砂虚线游踪、相近点位轻微错开）。
- 前端本地校验一致性 `tests/frontend_test.mjs`：**5/5 通过**（离线口径与后端一致）。
- 启动流程冒烟 `tests/e2e_smoke.mjs`：**29/29 通过**（卷首页分页、滚轮切换、引导与名作弹窗、6 个时代切换、诗人检索、离线降级）。

## 数据 CI（推送前自动校验）

数据全部是 JSON + 前端脚本，写错一个年份、漏一个 `questionId`、名片和 `actCount` 对不上，页面照样能打开但会静默出错。因此校验挂在两道闸门上：

- **云端**：`.github/workflows/ci.yml`，`push` 到 `main`、`pull_request`、手动 `workflow_dispatch` 均触发；`ubuntu-latest` + Node 22，五套测试各占一个 step，哪套红了 GitHub 上直接可见。
- **本地**：`.githooks/pre-push`，推送动作发生在本机时先跑同一入口，失败就中止 `push`。启用一次即可（每个克隆各一遍）：

```bash
git config core.hooksPath .githooks   # 只需一次
npm test                              # 想手动跑时用这条
```

紧急情况可 `git push --no-verify` 跳过本地钩子，但云端 CI 仍会记录失败。

## 合规与版权

- 诗原文据《全唐诗》通行本（公版）；背景与讲解为编者整理；题目取材公开中小学语文试题并**改写/自编**，来源已标注，见 `data/poets/libai.json` 各题 `source`/`sourceNote`。
- 地图不绘行政/国界/历史疆界，仅自然地理与城邑点位。







