# DevLoop

**把写过的代码变成下一次能接着做的进度、能讲明白的练习、能找回来的笔记。**

本机运行的开发者工作台，支持 Windows 和 WSL 仓库。只要有一个本地 Git 仓库就能开始。第一次打开会提供独立的 `cache-lab` 示例。不开通模型服务也可以体验。

![DevLoop 工作台，左侧为项目信息，右侧为待复习题和关联笔记](docs/images/overview.jpg)

[快速启动](#快速启动) · [三分钟演示](#三分钟演示) · [模型与数据](#模型与数据) · [评测](#评测) · [代码导航](#代码导航)

## 一天里怎么用

| 什么时候 | 在哪里做 | 得到什么 |
| --- | --- | --- |
| 早上继续开发 | 工作台 → 上次进度 → 复制上下文 | 刚刚核过的分支、最近提交、进度和下一步。旧记录只给待核对提示 |
| 写完一处改动 | 代码变更 → 选择文件 → 复盘 | 选本地模板或发送给 DeepSeek 出题。先写自己的推理，再看参考思路和差异原文 |
| 遇到值得保留的经验 | 保存为笔记，或按 `N` | 保存到当前项目或个人通用库，可以补充截图、文字 PDF、TXT 或 Markdown |
| 记不清解决办法 | `Ctrl K` 快速搜索，或进知识库 | 本地检索。也可只把搜索词发给模型，调整建议词，再选定笔记提问 |
| 准备收工 | 记录进度 → 从改动起草 | 预览差异，确认后生成草稿。修订结论、写下一步并附测试结果，自己决定是否保存 |

## 快速启动

首次安装需要 Git、[uv](https://docs.astral.sh/uv/getting-started/installation/) 和带 npm 的 [Node.js](https://nodejs.org/) 22.12+。仓库固定使用 Python 3.12，uv 可按需安装。第一次下载包括离线 OCR 组件，需要联网和一定磁盘空间。

**Windows** 下解压源码或克隆仓库，双击根目录的 [Start-DevLoop.cmd](Start-DevLoop.cmd)。等浏览器打开 [127.0.0.1:7168](http://127.0.0.1:7168)。首次启动会安装依赖、构建页面，后续直接启动。运行中再次双击会打开已有实例。

**从源码运行** 时在仓库根目录依次执行以下命令。Windows PowerShell 里如果脚本策略阻止 `npm`，把它写成 `npm.cmd`。

```sh
uv sync --frozen
cd web
npm ci --no-audit --no-fund
npm run build
cd ..
uv run --frozen python -m devloop
```

- 关闭浏览器标签页后服务仍会运行。在「设置 → 停止服务」确认退出，或在启动终端按 `Ctrl+C`。
- `--port 7170` 可换端口。`--home <独立目录>` 指定数据目录。`--no-demo` 跳过首次示例安装。`--no-browser` 禁止自动打开页面。两个独立实例请使用不同端口和数据目录。
- 在左侧「接入项目」选择受信任的 Git 根目录。Windows 可粘贴 `D:\projects\my-app`，默认 WSL 可直接填 `/home/me/projects/my-app`，指定发行版可填 `\\wsl.localhost\Ubuntu\home\me\projects\my-app`。WSL 内也需安装 Git。
- 切换回页面、手动刷新或在可见且没有弹窗时每两分钟重读本机数据。没有后台模型轮询。
- 改过前端源码需重新运行 `npm run build`。开发时可在 `web` 目录另开终端运行 `npm run dev` 监听构建，然后刷新同一个后端页面。后端代码修改后重启服务。
- `Ctrl B` 折叠侧栏，`R` 选改动，`Ctrl Enter` 提交当前表单，`?` 查帮助。向模型发送的表单也支持该提交快捷键。

## 三分钟演示

1. 打开自带的 `cache-lab`。商品原价 100 元，更新到 80 元后，为什么还有用户看到 100 元？
2. 在「概览 → 未提交的改动」点击「运行价格对照实验」。两次实验分别显示 100 和 80。这里真正运行了[随应用分发的内存示例](devloop/showcase.py)。演练入口不会导入接入仓库中的业务代码。
3. 点击「复盘改动」并检查 `cache.py` 的新增行。可以选本地复盘，或明确发送这份差异请 DeepSeek 出题。在练习页用自己的话作答，再自评或请求点评。下次练习时间由 FSRS 根据作答评分安排。
4. 将思路存为笔记。按 `Ctrl K` 搜索 `pop`，打开笔记，再通过「回看复盘」回到原题。知识库支持逐条选择提问资料，模型引用必须能回到某条所选笔记的原句。
5. 在独立练习仓库中保存一条进度，然后在编辑器里改变一个已跟踪文件，回到应用刷新。确认「待核对」出现。此时复制上下文和只读 MCP 都会跳过失效进度。旧内容保留在「进度记录」，可以人工核对并创建新版本。

| 代码变更 · 深色 | 复盘和相关笔记 | 知识库 |
| --- | --- | --- |
| [![差异预览](docs/images/changes.jpg)](docs/images/changes.jpg) | [![复盘教练](docs/images/lesson.jpg)](docs/images/lesson.jpg) | [![知识库](docs/images/library.jpg)](docs/images/library.jpg) |

以上为干净安装、无模型密钥时的真实截图。示例仓库包含四次提交和一处未提交修改。样例生成后可随时移除，移除项目会清除它在应用里的进度、复盘和项目笔记，保留原仓库文件与通用笔记。

## 模型与数据

DeepSeek 从启动进程读取 `DEEPSEEK_API_KEY`，修改环境变量后重启服务。可选 `DEEPSEEK_MODEL`，默认 `deepseek-flash`。请确认账户能使用该模型。实际接口为 `https://api.deepseek.com/chat/completions`。界面上方的 DeepSeek 标志表示已读取密钥，不代表网络、权限或余额已经通过验证。

**没有密钥也能使用** Git 工作台、手动记录、文件导入、知识检索、本地出题、自评与复习。模型调用会消耗额度。模型不可用时显示错误，可以手动选择本地方式。

| 由你发起的操作 | 发送给 DeepSeek 的业务数据 |
| --- | --- |
| 起草进度、出题 | 勾选的相对文件路径、预览中的差异，最多 8 份，差异合计 32,000 个字符 |
| 点评 | 原题、保存的差异和本次回答 |
| 扩展搜索 | 当前输入的搜索词。笔记仍在本机检索 |
| 笔记问答 | 问题、所选笔记的标题及各自正文前 3,500 个字符，最多 5 条 |

- 复盘和草稿需要核对引用路径及原句是否出现在新增或删除行。问答核对笔记版本和所引原文。没有引用时返回资料不足。引用匹配只证明原句存在，判断可能有误，例如模型可能自行假设函数参数是整数。保留人工核对，绝不自动执行模型建议。
- 复盘会在本地保存所选补丁，草稿在确认前不写入进度。通用搜索和笔记问答结果不会自动入库。复制内容交给外部客户端前请自行审阅。
- 工作区比较已跟踪文件相对 HEAD 的合并差异。无首个提交时读取暂存区。未跟踪只统计 Git 状态条目，不读正文。子模块、二进制文件、依赖锁文件、常见密钥文件等不做文本复盘。掩码是启发式的，发送前务必查看预览，只接入可信且有权处理的资料。
- 版本指纹覆盖分支、HEAD、Git 状态和已跟踪文本差异。未跟踪文件内容变化、二进制文件的所有细节及外部服务变化无法可靠识别。「版本一致」不表示测试通过。预览按最近 30 个提交、最多 100 份文本差异、单文件 16,000 字符、合计 200,000 字符截断。单条 Git 命令输出超过 12 MB 会中止。
- 导入单文件上限 8 MB。图片用本机 OCR 提取文字，文字 PDF 最多前 40 页，扫描 PDF 可改用目标页截图。单条笔记最多 60,000 字符。只保留确认后的正文，来源链接不自动抓取。JUnit XML 导入解析现有报告，不替你执行测试。

### 存储与恢复

默认数据目录为 Windows 的 `%LOCALAPPDATA%\DevLoop`，其他系统通常为 `~/.local/share/DevLoop`。可通过 `DEVLOOP_HOME` 或 `--home` 修改。SQLite、原始示例 Git 仓库、备份和本机路径都应保留在公开源码目录之外。本机数据库和备份未加密，请妥善保管。

「设置 → 创建备份」会将当前 SQLite 记录保存到数据目录的 `backups/<时间和标识>/workspace.sqlite3`。备份后可复制到受保护的其他位置。Git 仓库和浏览器偏好不在这份备份里。

恢复时先停掉 DevLoop 和对应 MCP。将备份的 `workspace.sqlite3` 复制到**新的空目录**，用 `--home` 指向该目录启动并核对项目和笔记。保留原数据目录，避免误覆盖。恢复记录仍指向原来的仓库路径。

### 接入 AI 编程工具

在「设置 → MCP 只读接入」复制当前项目的 TOML，确认解释器、工作目录和项目范围，再手动添加到可信客户端。应用不会更改全局配置。默认通过标准输入输出通信，没有单独的 MCP 网络端口。

| 工具 | 可读范围 |
| --- | --- |
| `get_project_context` | 指定项目当前 Git 状态和版本一致的最近进度 |
| `search_knowledge` | 仅该项目的笔记片段，最多 10 条，排除通用库和其他项目 |
| `list_reviews` | 该项目已到期的问题，不含答案和补丁 |

项目 ID 在进程启动时绑定。SQLite 使用 `mode=ro` 和 `query_only` 双重限制。MCP 客户端能读取返回内容，接入前请核实客户端的数据处理方式。该服务面向单人可信本机，回环地址和页面会话标识无法隔离同一台电脑上的其他恶意本地进程。不要公开转发本地端口。

## 评测

在源码根目录运行，不需要真实 API 密钥。

```sh
uv sync --frozen
uv run --frozen ruff check devloop scripts tests
uv run --frozen ruff format --check devloop scripts tests
uv run --frozen python -m pytest -q
uv run --frozen python -m scripts.eval_retrieval
cd web
npm ci --no-audit --no-fund
npm test
npm run build
```

测试用临时 Git 仓库、隔离 SQLite 和真实 MCP 标准输入输出客户端。默认通过模拟 HTTP 响应复验缺少确认、引用不符、密钥被拒、限流、服务异常和超时。默认跳过付费实测。要在 Windows PowerShell 中调用真实模型，可在配置好密钥后单独执行以下命令。它只发送测试文件内构造的样例。

```powershell
$env:DEVLOOP_LIVE = '1'
try { uv run --frozen python -m pytest tests/test_live.py -q -s }
finally { Remove-Item Env:DEVLOOP_LIVE -ErrorAction SilentlyContinue }
```

[固定小样本](examples/retrieval.json)含 24 条自造开发笔记，35 条有指定目标的问题和 5 条无关问题。每题指定一个目标。下表是[本地评测脚本](scripts/eval_retrieval.py)的结果，不能代表真实用户准确率。

| 方法 | 首条命中 | 前三条命中 | MRR@3 |
| --- | ---: | ---: | ---: |
| 整句子串匹配 | 4/35 | 5/35 | 0.129 |
| SQLite FTS5 加中文二字切分、字段加权 BM25 | 30/35 | 31/35 | 0.871 |

MRR@3 对前三个位置分别计 1、1/2 和 1/3，未命中计 0，再对有目标的问题取平均。无关问题另计，5 个里有 3 个返回空列表。单个词片段相同可能误召回。

另取前 3 条都没命中的 4 个问题，向 DeepSeek 请求检索词。[保留的一次真实返回](examples/expanded.json)在本地重放时找回其中 2 个。例如“改完商品后为什么还拿到老价格”经改写后能匹配缓存失效。页面切换后的旧响应问题依然没有找到对应笔记。这里仅统计这 4 个失败案例的重试，没有将它们混算为全量效果。

## 代码导航

| 入口 | 对应职责 |
| --- | --- |
| [启动与网页](devloop/__main__.py) · [API](devloop/api.py) | 单机服务，页面会话、来源校验、请求大小限制、写请求幂等 |
| [Git 读取](devloop/repository.py) · [进度](devloop/projects.py) | `scan` 获取状态和差异，`selection` 核对版本与预览，`save_record` 再确认 |
| [模型](devloop/ai.py) · [复盘](devloop/reviews.py) | DeepSeek JSON、结构校验、引文核验、FSRS 排期与作答并发保护 |
| [知识](devloop/knowledge.py) · [导入](devloop/imports.py) | 本机切词、索引与检索，图片、PDF、文本和报告解析 |
| [数据库](devloop/database.py) · [MCP](devloop/mcp_server.py) | SQLite 读写边界、备份、指定项目的只读工具 |
| [前端](web/src/main.tsx) · [工作台](web/src/project.tsx) · [练习](web/src/coach.tsx) · [知识库](web/src/library.tsx) | React + TypeScript，页面路由、预览、作答和回看 |

本地 API 以 `/api/v1/` 开头，采用统一的 `code / message / data` 响应。读操作要求页面会话标识，写操作额外使用 `Idempotency-Key`。成功结果的重放缓存仅限当前服务进程、最近 240 个受缓存保护的写操作。重启不保留该缓存。列表按 `page`、`pageSize` 分页，默认 20，上限 100。

### 复用与参考

- 模型接入采用 [DeepSeek JSON Output](https://api-docs.deepseek.com/zh-cn/guides/json_mode/) 和 Pydantic。检索复用 [SQLite FTS5](https://www.sqlite.org/fts5.html)。练习调度、模型工具接入分别复用 [py-fsrs](https://github.com/open-spaced-repetition/py-fsrs) 与 [MCP Python SDK](https://github.com/modelcontextprotocol/python-sdk)。图片与文档提取使用 [RapidOCR](https://github.com/RapidAI/RapidOCR) 和 [pypdf](https://github.com/py-pdf/pypdf)。
- 工作流参考 [dev-recap](https://github.com/sheikharfaz/agent-memory-kit/blob/main/.agent/skills/dev-recap/recap_log.py)、[learn-my-code](https://github.com/nightandweather/learn-my-code/blob/main/skills/learn-my-code/SKILL.md)、[Loom 的代码关联记忆](https://github.com/ClickHouse/loom/blob/main/docs/use-cases/memory-linked-to-code.md) 与 [Haystack 查询扩展](https://github.com/deepset-ai/haystack/blob/main/docs-website/versioned_docs/version-2.27/pipeline-components/query/queryexpander.mdx)。这些资料用于比较思路，运行时没有加载外部 Skill。
- 视觉与交互参考 [Linear 工作区改版](https://linear.app/now/behind-the-latest-design-refresh)、[Vercel 导航调整](https://vercel.com/changelog/dashboard-navigation-redesign-rollout)、[GitHub Desktop 提交历史](https://docs.github.com/en/desktop/making-changes-in-a-branch/viewing-the-branch-history-in-github-desktop) 和 [Raycast 搜索栏](https://manual.raycast.com/search-bar)。键盘命令面板、对话框与图标使用 [cmdk](https://github.com/pacocoursey/cmdk)、[Radix](https://www.radix-ui.com/primitives) 和 [Lucide](https://lucide.dev/)。
