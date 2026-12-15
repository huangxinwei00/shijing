# 《诗经》静态学习网站实现计划（V2 完整版）

## 目标描述

基于现有仓库（第一版单页原型，已包含 305 篇繁简对齐底本与 10 篇精读），构建一个**零前端构建步骤、纯静态部署、支持 PWA 离线使用**的《诗经》深度学习与研究网站。

目标用户覆盖**自学成年人/诗词爱好者**、**个人背诵打卡用户**与**古典文学研读者**。站点保留古典雅致的宣纸墨色美学与移动端优先响应式体验，扩展至全部 305 篇（附六笙诗）的注音、字词注释、白话译文、赏析、公版古注对照、名物图谱、全文检索、以“章”为单位的 SM-2 间隔重复复习及 Web Speech 朗读能力。

> [!IMPORTANT]
> **与现有第一版仓库的衔接策略**
> 1. 现有 `data/poems/book.js` 中已按章、按字对齐的 305 篇繁简原文与分章结果将作为核心底本资产保留，由 `tools/` 脚本转换为结构化 JSON。
> 2. 现有 `data/annotations/study.js` 中 10 篇人工精读将无损迁移为 `reviewed: true` 的高质量数据，其余 295 篇由多子代理分批生成初稿并标记 `reviewed: false`（页面展示“AI 初稿待校对”提示）。
> 3. 现有 `js/storage.js` 的 Web Locks 跨标签页合并、损坏自动备份与 `shijing-v1` 数据结构将升级为 `shijing-v2`，支持首次加载时自动、无损迁移旧用户的收藏、笔记与学习进度。

---

## 核心设计决策汇总

| 维度 | 已确认方案 |
| :--- | :--- |
| **内容覆盖** | 全部 305 篇（国风、小雅、大雅、周颂/鲁颂/商颂）+ 六笙诗单列 |
| **字形与底本** | 繁体为底本，脚本预生成简体；网站默认简体，支持一键切繁体 |
| **注音标准** | 现代普通话读音，通假字/破读按主流教材（附例外词典覆写，不采朱熹叶音） |
| **古注来源** | 公版《毛诗序》、毛传、郑笺（Kanripo `KR1c0004`）与朱熹《诗经集传》（`KR1c0015`） |
| **现代译注** | 现有 10 篇保留为已校对；其余 295 篇由子代理分批生成初稿（`reviewed: false`） |
| **名物图谱** | 按草、木、鸟、兽、虫鱼、器物分类，文字索引为主，预留 `image` 字段后续配古画 |
| **复习体系** | 以“章”为复习单位，简化 SM-2 算法（忘了/模糊/记得/熟练四档） |
| **架构与路由** | 零前端构建，原生 HTML/CSS/ESM JS；多页面 + 查询参数；标准 JSON + `fetch` 按需加载 |
| **数据预处理** | `tools/` 目录存放 Node.js 脚本（`pinyin-pro`、`opencc-js` 等），产物 JSON 提交入库 |
| **离线与部署** | PWA（`manifest.json` + `sw.js`），零外部 CDN/字体依赖；适配任意静态托管 |
| **视觉风格** | 古典雅致（宣纸米白底、墨色正文、朱红点缀），宋体/楷体系统字体栈，支持暗色模式与竖排古籍模式，移动端优先 |
| **开源协议** | 代码 MIT；数据（含古注整理与 AI 译注）CC BY-SA 4.0，在“关于”页完整署名 |

---

## 整体架构

```mermaid
flowchart LR
  subgraph BuildTime["离线数据管线 (tools/ - Node.js)"]
    SRC1["现有 book.js / study.js"] --> PIPE["build-data.mjs"]
    SRC2["Kanripo KR1c0004 / KR1c0015"] --> PIPE
    SRC3["AI 初稿 JSON (305篇)"] --> PIPE
    SRC4["破读/多音字例外词典"] --> PIPE
    PIPE --> OUT1["data/index.json (总目录)"]
    PIPE --> OUT2["data/poems/{001..305}.json (按篇详档)"]
    PIPE --> OUT3["data/search-index.json (倒排/全文索引)"]
    PIPE --> OUT4["data/glossary.json (名物图谱)"]
  end

  subgraph Runtime["纯静态站点 (零构建 / ESM / PWA)"]
    SW["sw.js (离线缓存)"] <--> PAGES["多页面入口\nindex / poem / review / glossary / search / study / about"]
    PAGES --> MODS["js/ 模块\nstore / sm2 / reader / tts / recite / search / ui"]
    MODS <--> LS["localStorage (shijing-v2)\n+ Web Locks 并发保护"]
    MODS --> OUT1
    MODS --> OUT2
    MODS --> OUT3
    MODS --> OUT4
  end
```

---

## 目录结构规划

```text
ShiJing/
├── index.html                  # 首页：每日一诗、快速复习入口、风雅颂分类全览
├── poem.html                   # 阅读与背诵页 (?id=001&ch=0&mode=read|recite)
├── review.html                 # 间隔重复复习页（今日待复习队列、SM-2 评分）
├── glossary.html               # 名物图谱页（草木鸟兽虫鱼器物分类筛选与详情）
├── search.html                 # 全文搜索页（篇名、诗句、注释、古注，繁简混输）
├── study.html                  # 我的学习页（进度统计、收藏、笔记、数据导入导出与备份恢复）
├── about.html                  # 版本、底本来源、CC BY-SA 4.0 & MIT 协议说明
├── manifest.json               # PWA Web App Manifest
├── sw.js                       # Service Worker（静态壳缓存 + 按需/全书离线下载）
├── LICENSE                     # MIT 代码许可
├── DATA_LICENSE.md             # CC BY-SA 4.0 数据许可与底本署名
├── IMPLEMENTATION_PLAN.md      # 本实现计划
│
├── assets/
│   ├── icons/                  # PWA 图标 (192/512 PNG & SVG)
│   └── images/                 # 现有 seal.svg / lake.svg（保留复用）
│
├── css/
│   ├── tokens.css              # 设计变量：宣纸亮色/墨韵暗色主题、字体栈、字号间距
│   ├── base.css                # 全局基础样式、顶栏导航、响应式栅格、无障碍焦点
│   ├── reader.css              # 阅读页样式（注音 ruby、词注气泡、古注分栏、竖排古籍模式）
│   └── components.css          # 卡片、抽屉、复习卡片、进度条、名物标签、AI待校对徽章
│
├── js/
│   ├── core/
│   │   ├── data.js             # JSON fetch 封装、内存缓存、按篇加载与离线预下载
│   │   ├── store.js            # localStorage(shijing-v2) 持久化、v1迁移、Web Locks、备份恢复
│   │   ├── sm2.js              # 简化 SM-2 间隔重复算法（章级调度）
│   │   ├── prefs.js            # 全局偏好（繁简、暗色、拼音开关、竖排、字号）与 DOM 同步
│   │   └── pwa.js              # Service Worker 注册、离线缓存全书进度控制
│   ├── ui/
│   │   ├── shell.js            # 公共页眉、页脚、导航高亮、繁简/暗色快捷切换
│   │   └── toast.js            # 轻量提示与告警横幅
│   ├── pages/
│   │   ├── home.js             # 首页：每日一诗（按日期确定性轮换）、风雅颂筛选
│   │   ├── poem.js             # 阅读页：正文渲染、词注弹窗、译文赏析、古注折叠/分栏
│   │   ├── recite.js           # 背诵模式：逐句遮挡、首字提示、填空自测、默写编辑距离比对
│   │   ├── tts.js              # Web Speech API 朗读（逐句同步高亮、语速/音色选择）
│   │   ├── review.js           # 今日复习队列、翻转自测、四档评分提交
│   │   ├── glossary.js         # 名物分类浏览、关键词过滤、关联篇目跳转
│   │   ├── search.js           # 客户端全文检索（繁简归一化、高亮命中片段）
│   │   └── study.js            # 学习统计仪表盘、笔记管理、导入导出、备份下载
│
├── data/
│   ├── index.json              # 305 篇轻量目录（id、篇名繁简、大类、分卷、章数、首句、reviewed、主题）
│   ├── shengshi.json           # 六首笙诗独立说明
│   ├── glossary.json           # 名物图谱总表
│   ├── search-index.json       # 全文搜索精简索引
│   └── poems/
│       ├── 001.json            # 单篇完整数据（001 ~ 305）
│       └── ...
│
├── tools/                      # 仅离线构建数据时运行，不参与前端运行
│   ├── package.json            # 依赖：pinyin-pro、opencc-js
│   ├── dictionaries/
│   │   └── readings.json       # 诗经专用破读/通假字注音覆写表（如 說→yuè、參差→cēn cī）
│   ├── raw/                    # 原始抓取/导入缓存（Kanripo 文本、AI 初稿草稿，可按需 gitignore）
│   ├── fetch-kanripo.mjs       # 拉取并解析 Kanripo KR1c0004/KR1c0015 古注
│   ├── migrate-v1.mjs          # 从现有 data/poems/book.js 与 study.js 导出基础结构
│   ├── build-data.mjs          # 合并原文+注音+古注+译注，生成 data/*.json 与搜索/名物索引
│   └── validate-data.mjs       # 校验 305 篇完整性、繁简字长一致、拼音长度、词注定位、名物引用
│
└── tests/
    ├── sm2.test.mjs            # Node 内置 test runner：验证 SM-2 调度与边界条件
    ├── store.test.mjs          # 验证 v1→v2 迁移、损坏恢复与导入校验
    ├── recite.test.mjs         # 验证默写编辑距离与繁简等价比对
    └── browser.py              # Playwright 端到端测试（多页面跳转、离线模式、移动端布局）
```

---

## 核心数据结构设计

### 1. 单篇详档：`data/poems/001.json`

```json
{
  "id": "001",
  "num": 1,
  "category": "国风",
  "section": "周南",
  "title": { "t": "關雎", "s": "关雎" },
  "reviewed": true,
  "source": { "wiki": true, "wikisource": "關雎" },
  "background": { "t": "...", "s": "..." },
  "appreciation": { "t": "...", "s": "..." },
  "prefaces": {
    "maoXu": { "t": "《關雎》，后妃之德也……", "s": "《关雎》，后妃之德也……" }
  },
  "chapters": [
    {
      "index": 0,
      "lines": [
        {
          "t": "關關雎鳩，在河之洲。",
          "s": "关关雎鸠，在河之洲。",
          "pinyin": ["guān", "guān", "jū", "jiū", "", "zài", "hé", "zhī", "zhōu", ""]
        }
      ],
      "notes": [
        {
          "word": { "t": "關關", "s": "关关" },
          "lineIndex": 0,
          "start": 0,
          "length": 2,
          "pinyin": "guān guān",
          "meaning": { "t": "雌雄水鳥應和鳴叫之聲。", "s": "雌雄水鸟应和鸣叫之声。" }
        }
      ],
      "translation": { "t": "...", "s": "..." },
      "classicalNotes": {
        "maoZhuan": { "t": "興也。關關，和聲也。雎鳩，王雎也……", "s": "..." },
        "zhengJian": { "t": "摯之言至也……", "s": "..." },
        "zhuXi": { "t": "興也。關關，雌雄相應之和聲也……", "s": "..." }
      }
    }
  ],
  "glossaryIds": ["jujiu", "xingcai"]
}
```

> [!NOTE]
> `pinyin` 数组与 `t` / `s` 逐字符一一对应（标点对应空字符串 `""`），前端即可直接渲染 `<ruby>` 标签，无需在浏览器运行注音库；且在 `tools/dictionaries/readings.json` 中可随时修正任意篇、任意句的特殊读音。

### 2. 名物图谱：`data/glossary.json`

```json
[
  {
    "id": "xingcai",
    "category": "草",
    "name": { "t": "荇菜", "s": "荇菜" },
    "pinyin": "xìng cài",
    "modernName": "荇菜（睡菜科荇菜属，Nymphoides peltata）",
    "summary": "多年生水生草本，叶浮水面如睡莲，花黄色，古人常采其嫩茎叶为蔬。",
    "image": null,
    "occurrences": [
      { "poemId": "001", "chapterIndex": 1, "quote": "参差荇菜，左右流之。" }
    ]
  }
]
```

### 3. 本地存储：`localStorage['shijing-v2']`

继承 V1 的安全机制（Web Locks + 自动损坏备份 `broken` / `before-import` / `conflict`），扩展章节级 SM-2 状态：

```json
{
  "version": 2,
  "prefs": {
    "trad": false,
    "dark": false,
    "vertical": false,
    "showPinyin": true,
    "fontSize": "md"
  },
  "items": {
    "001": {
      "star": true,
      "note": "首章以鸟鸣起兴...",
      "state": 1,
      "pos": 0,
      "practicePos": 0,
      "updatedAt": 1734140000000
    }
  },
  "srs": {
    "001:0": {
      "reps": 2,
      "interval": 6,
      "ease": 2.5,
      "due": "2026-12-20",
      "lastGrade": 3
    }
  }
}
```

---

## 分阶段实施计划

### 阶段一：数据管线与古注底本建设（`tools/`）
1. 初始化 `tools/package.json`，安装 `pinyin-pro` 与 `opencc-js`。
2. 编写 `tools/migrate-v1.mjs`：从现有 `data/poems/book.js` 与 `data/annotations/study.js` 提取 305 篇繁简原文与 10 篇精读作为初始底本。
3. 编写 `tools/dictionaries/readings.json`：整理《诗经》高频通假字、破读字与多音词表（如 `參差`、`說`、`樂`、`好`、`思`、`施`、`假`、`委蛇`、`于嗟` 等），在注音阶段优先匹配覆写。
4. 编写 `tools/fetch-kanripo.mjs`：拉取公版 Kanripo `KR1c0004`（毛诗序、毛传、郑笺）与 `KR1c0015`（朱熹《诗经集传》），按篇名与章节清洗切分，输出对齐后的古注 JSON（对切分异常的篇目输出告警清单便于人工复核）。
5. 编写 `tools/build-data.mjs` 与 `tools/validate-data.mjs`：生成 `data/index.json`、`data/poems/{001..305}.json`、`data/glossary.json`、`data/search-index.json`，并严格校验：
   - 305 篇数量与编号连续性
   - 每句繁简字数与 `pinyin` 数组长度一致
   - 每条 `notes` 的 `start/length` 精确命中原文子串
   - 所有 `glossaryIds` 引用有效

### 阶段二：305 篇 AI 译注初稿批量生成
1. 设计统一提示词与输出 Schema（每篇含背景、赏析、逐章白话译文、重点字词注释与名物提取）。
2. 将其余 295 篇按卷分组（约 10–15 篇一组，共 ~20 批），使用子代理并行生成结构化初稿存入 `tools/raw/ai-drafts/`，统一标记 `reviewed: false`。
3. 汇总全部名物词条，去重归一化为 `草、木、鸟、兽、虫鱼、器物` 六大类，生成 `data/glossary.json`。
4. 运行 `tools/build-data.mjs` 与 `tools/validate-data.mjs` 全量构建并修复所有校验报错。

### 阶段三：前端基础层与视觉系统（`css/` + `js/core/`）
1. 编写 `css/tokens.css`、`base.css`、`reader.css`、`components.css`：
   - 宣纸亮色（`#F7F3EA` 背景、`#26231F` 墨色、`#9E3428` 朱红）与墨韵暗色主题
   - 系统衬线字体栈（Songti SC / STSong / Noto Serif CJK / SimSun）与楷体引用，零外链字体
   - 移动端优先断点，阅读页支持横排与竖排古籍模式（`writing-mode: vertical-rl`）
2. 编写 `js/core/store.js`：复用 V1 的 Web Locks 与备份机制，加入 `shijing-v1` → `shijing-v2` 自动迁移和 `srs` 字段校验。
3. 编写 `js/core/sm2.js`：实现以“章”为单位的简化 SM-2 调度算法（0=忘了重置，1=模糊小幅缩短，2=记得正常增长，3=熟练加速增长）。
4. 编写 `js/core/data.js`、`prefs.js`、`ui/shell.js`、`ui/toast.js`。

### 阶段四：多页面功能实现
1. **首页 (`index.html` + `home.js`)**：每日一诗卡片（基于日期哈希确定性推荐 + 换一首）、今日待复习计数快捷入口、风/雅/颂与分卷筛选、快速搜索框、六笙诗入口。
2. **阅读与背诵页 (`poem.html` + `poem.js` + `recite.js` + `tts.js`)**：
   - 顶部工具栏：拼音开关、繁简切换、竖排切换、暗色切换、朗读播放/暂停/语速、加入复习计划、收藏。
   - 正文区：`<ruby>` 注音、带下划线的注释词（悬停/点击弹出气泡）、`AI 初稿待校对` 提示徽章。
   - 解读区：按章展示白话译文、赏析、以及可折叠/分栏对比的**古注对照**（毛诗序、毛传、郑笺、朱熹集传）。
   - 背诵模式 Tab：逐句遮挡、首字提示、填空自测、默写对比（复用 V1 编辑距离算法，接受繁简双字形）。
   - 朗读模块：封装 `window.speechSynthesis`，优先匹配中文语音包，支持逐句高亮滚动，不支持时优雅隐藏并提示。
3. **间隔重复复习页 (`review.html` + `review.js`)**：展示今日到期章节队列与新学队列，支持口头背诵/首字提示翻转核对原文，点击“忘了/模糊/记得/熟练”更新下次复习日期。
4. **名物图谱页 (`glossary.html` + `glossary.js`)**：六大分类标签筛选、搜索过滤、词条卡片（预留古画展示位）、点击跳转至出现诗篇对应章节。
5. **全文搜索页 (`search.html` + `search.js`)**：加载 `search-index.json`，支持篇名、诗句、注释、古注检索，繁简混输归一化，高亮命中文本并直达对应章。
6. **我的学习页 (`study.html` + `study.js`)**：已读/已背/复习掌握度统计、收藏列表、个人笔记汇总、JSON 导入导出、自动备份（`broken`/`before-import`/`conflict`）下载、一键离线缓存全书开关。
7. **关于页 (`about.html`)**：底本说明、Kanripo/维基文库/chinese-poetry 署名、MIT 与 CC BY-SA 4.0 协议展示。

### 阶段五：PWA 离线化与全量验证
1. 编写 `manifest.json`、`sw.js` 与 `js/core/pwa.js`：
   - 预缓存核心 HTML/CSS/JS 与 `index.json`
   - 运行时对 `data/poems/*.json` 采用 Stale-While-Revalidate / Cache-First
   - 在“我的学习”页提供“下载全书数据供离线使用”按钮（批量缓存 305 篇 JSON 与索引，显示进度条）。
2. 编写并运行自动化测试与端到端测试。

---

## 验证计划

### 自动化测试
1. **数据完整性校验**：
   ```powershell
   node tools/validate-data.mjs
   ```
   验证 305 篇全部存在、繁简字长与拼音数组严格对齐、词注范围无越界、古注与名物引用合法。
2. **核心逻辑单元测试（Node 内置测试运行器）**：
   ```powershell
   node --test tests/sm2.test.mjs tests/store.test.mjs tests/recite.test.mjs
   ```
   覆盖 SM-2 四档评分间隔计算、V1→V2 本地存储无损迁移与损坏恢复、默写编辑距离比对。
3. **浏览器端到端测试（Playwright）**：
   在本地静态服务器下运行 `python tests/browser.py`，验证：
   - 7 个页面的正常渲染与零控制台报错
   - 阅读页拼音开关、词注弹窗、古注分栏/折叠、繁简切换、竖排模式、暗色模式
   - 背诵遮挡/填空/默写与 SM-2 复习队列完整流转
   - 全文搜索繁简混输命中、名物图谱跳转
   - Service Worker 注册与离线（Offline）状态下正常打开已缓存页面
   - 桌面端与移动端（375px）无横向溢出

### 人工核验清单
- 启动本地静态服务（如 `python -m http.server 8080`）后在浏览器抽查《关雎》《桃夭》《氓》《七月》《鹿鸣》《生民》《清庙》等跨风雅颂篇目的排版、注音破读、古注对照与竖排滚动。
- 实测 Chrome/Edge 桌面与移动端的 Web Speech TTS 朗读效果及“添加到主屏幕”离线打开体验。
- 实测导入导出 JSON 备份，以及旧版 `shijing-v1` 数据迁移后的收藏与笔记完整性。
