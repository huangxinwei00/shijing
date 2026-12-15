# 白话译注初稿

每个 JSON 包含一批篇目，顶层以三位篇号为键。每篇使用 background 和 appreciation 记录背景与赏析，按原文章序写入 chapters。每章包含 translation 和 notes，词注字段为 word、meaning，可选 pinyin。word 必须逐字出现在本章某一诗句中。

先读原文与可核验的传统注解。保留有争议的解读，用措辞明确区分古注的说法和从诗句直接读出的内容。白话转述覆盖完整章，不添加原文未支持的史实，不复制现代出版物的译注。不能确定的训诂存疑，不补造出处。

node tools/build-data.mjs 会生成站点 JSON，仅把现有十篇精读标作 reviewed。篇目有可用初稿时显示待校对状态。node tools/validate-data.mjs --complete-drafts 会检查是否还有原文篇待撰。
