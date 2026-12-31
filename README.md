# PaperPeek 🔎

**Read the paper. Get the point. Keep the essentials.**

PaperPeek 是一个面向科研人员的 Chrome 侧边栏扩展，帮助理解**当前的一篇 PDF 论文**，快速判断研究价值、向论文提问，并导出便于回顾与 AI 再利用的简短 Markdown 论文卡片。

> **[PaperPeek v0.1.7 预发布版](https://github.com/Housz/PaperPeek/releases/tag/v0.1.7)** · [下载 Chrome 安装包](https://github.com/Housz/PaperPeek/releases/download/v0.1.7/PaperPeek-v0.1.7-chrome.zip) · [SHA-256 校验文件](https://github.com/Housz/PaperPeek/releases/download/v0.1.7/SHA256SUMS.txt)

## Reading Loop（Issue #14 / #15）

可在「阅读设置」中开启「划词翻译时结合邻文」，也可以只对一段使用「结合邻文重译」。局部回答下方的「将本轮问答加入主草稿」会追加这一轮和原文引用，确认发送前可以编辑。详见[阅读指南](docs/user-guide.md#reader-workflow)。

v0.1.7 includes the opt-in **PaperPeek Reader**: a controllable PDF.js reading surface with page navigation, search, zoom, outline, text selection, evidence anchors, return-to-reading-position, local Ask/Translate discussions and Cite-to-main-draft. The original webpage/native PDF workflow remains available; PaperPeek does not silently take over every PDF. Reader/source tabs share an explicit reading session, while independently opened same-URL tabs remain isolated. See [Reading Loop design](docs/reading-loop.md), [reading experience](docs/reading-experience.md), and [verification](docs/verification.md).

Developer install: `npm ci` → `npm run check && npm test && npm run build`, then load `dist/` in a separate Chrome test profile.

**大文件与全文阅读（#18）** 支持最大 500 MiB 的 PDF，已取消 125,000 字符上限。概览和每次全文提问都会一次发送所有页面可提取的正文及页码，不分段、不截断。PDF 原文件和图片不会发送给模型。

配置 API Key 后，在侧边栏选择本地 PDF 会自动开始分析。长文档每次请求的用量和费用可能较高。服务商报告上下文超限时，插件会提示切换到支持更长上下文的模型，保留已加载的论文和提问草稿，等待手动重试。

## Current features (v0.1.7)

- **Markdown 与公式排版（修复 #7 / #16）**：AI 解读、Reader 局部问答/翻译、论文概览和 Paper Card 支持标题、粗体、列表、表格、代码及常见 LaTeX 公式；仍可查看/复制/保存原始 Markdown。
- **正式浏览器图标（完成 #11）**：使用用户已提供的侧眼纸张角色 PNG，包含 16/32/48/128px 透明图标，支持 Chrome 工具栏和扩展管理页。
- **本地公式渲染（#16）**：KaTeX JS/CSS/字体全部随扩展打包，不使用 CDN；超宽公式在内容区内横向滚动。

- **当前 AI 模型状态**：顶栏显示所选服务商及实际用于新请求的模型 ID（窄屏悬停查看完整 ID）

- 🔎 识别 Chrome 当前 PDF：arXiv、常见 HTTPS PDF、网页内嵌/下载链接及获授权的本地 file:// PDF；可重新检测、选择候选地址、粘贴 URL 或手动打开文件
- 🧠 PDF.js 提取分页正文，生成结构化中文论文概览
- 💬 面向当前论文的多轮问答；内置六类科研阅读提示词，强调术语首次出现时中文＋英文、证据和局限
- 🔗 概览中的关键实验发现，只有当短引文能够在对应 PDF 页中匹配时才显示已验证页码跳转
- 📝 自动生成精简 **Paper Card**，一键复制或下载 UTF-8 `.md`
- 📑 每个 Chrome 标签页有独立的临时工作区：切换标签或关闭再打开 Side Panel 后恢复已分析的论文、问答和输入草稿；关闭标签页即清除
- 🔑 无 PaperPeek 后端，按服务商分别配置模型和 API Key；OpenAI / DeepSeek 可同步官方模型列表，支持手动指定 ID 和自愿持久保存密钥
- 📌 右键选中文字 → Explain with PaperPeek（在原生 Chrome PDF Reader 中能否提供选区取决于浏览器行为）

**Session note:** 标签页关闭前，已完成的分析会保留在当前 Chrome 会话内。浏览器重启、扩展重新加载或更新会清除 `chrome.storage.session`；本功能不是永久文献归档。

**Known limitations:** 对登录/POST/blob 等来源无法保证直接获取；只支持有可提取文本的 PDF；双栏和 PDF 原文公式提取可能混乱；KaTeX 覆盖常见 LaTeX，但不保证支持所有自定义宏或专业宏包；普通问答中的页码是模型建议、**尚未做引文校验**；原生 PDF Viewer 无法由扩展精确高亮；不支持图表框选、OCR、多论文和知识库同步。API 可用性取决于用户密钥、所选模型和供应商政策。

## 下载与安装（GitHub Releases）

**安装包统一发布在 [GitHub Releases](https://github.com/Housz/PaperPeek/releases)，不再依赖聊天附件或有有效期的 Actions Artifact。**

在 Releases 页面选择**已经成功发布**的版本，下载 Assets 中的 `PaperPeek-vX.Y.Z-chrome.zip`（不要下载 GitHub 自动生成的 Source code ZIP）。源码版本可能先于安装包发布；若对应版本没有 ZIP 和 `SHA256SUMS.txt`，表示 GitHub Actions 发布尚未完成。解压后打开 `chrome://extensions` → 开启开发者模式 → **加载已解压的扩展程序** → 选择包含 `manifest.json` 的解压目录。可用随附 `SHA256SUMS.txt` 校验 ZIP。

已有解压安装的用户建议**在原安装目录内替换文件并刷新扩展**，不要先删除旧扩展，否则可能丢失本地模型配置。更新前先导出重要 Markdown，扩展重载会清理临时论文会话。

详细步骤：[用户指南](docs/user-guide.md) · [自动发布规范](docs/releasing.md)。

## 从源码开发与安装


需要 **Node.js 22.12+、npm、Chrome 116+**。

```bash
git clone https://github.com/Housz/PaperPeek.git
cd PaperPeek
npm install
npm run check
npm test
npm run build
```

打开 `chrome://extensions` → 开启**开发者模式** → **加载已解压的扩展程序** → 选择项目的 `dist/` 文件夹。

1. 点击 PaperPeek 图标，在侧边栏右上角设置中选择服务商、配置 API Key 和模型。
2. 对 **DeepSeek / OpenAI** 可刷新官方模型列表并测试模型；可选勾选“在此设备保存 Key”，默认只保存到浏览器会话。Gemini 暂为手动模型 ID。
   - 选择支持的 OpenAI 模型后，可在「推理强度」中保留「模型默认」，或选择低、中、高，部分模型还提供超高。切换模型时会恢复默认。保存后，概览、全文问答及 Reader 的讨论和翻译共用该设置。较高档位可能增加等待时间和费用。
3. 在 Chrome 中打开本地或在线 PDF；未识别时点击顶部**重新检测**，必要时从多候选中选择或粘贴 HTTPS PDF 地址，随后**分析**。本地 file:// 需在扩展详情中开启文件访问权限。
4. 在**概览 / 提问**中阅读和追问；讲解类问题由提问页的快捷入口发起。打开**卡片**复制 Markdown 或下载 `.md` 文件。
5. 解析失败时，可以点击**选择 PDF**手动选择文件。

详细说明见 [使用指南](docs/user-guide.md)。

## 文档导航

| 文档 | 用途 |
|---|---|
| [需求与验收](docs/requirements.md) | 产品范围、用户故事、MVP/非目标、验收标准 |
| [交互和 UI](docs/ui-design.md) | 信息架构、使用流程、状态与异常 |
| [技术架构](docs/architecture.md) | 模块划分、数据与网络流、引用校验 |
| [使用指南](docs/user-guide.md) | 安装、操作、排障 |
| [开发规范](docs/development.md) | 工程结构、约定、测试与交付流程 |
| [GitHub 发布规范](docs/releasing.md) | Release 自动构建、ZIP 安装、版本与校验要求 |
| [扩展图标素材](docs/branding/paperpeek-icon-assets.md) | 用户已确认 PNG 图标、Manifest 配置及测试规则 |
| [测试计划](docs/testing.md) | 自动化与手动验证矩阵 |
| [验证报告](docs/verification.md) | CI 结果、未覆盖的真实浏览器与 API 测试 |
| [PDF 支持矩阵](docs/pdf-support.md) | 文件、本地权限、嵌入 PDF、动态链接及限制 |
| [标签页工作区](docs/tab-sessions.md) | 会话恢复、切换标签、结果隔离、清理与限制 |
| [科研 Prompt 库](docs/prompts.md) | 双语术语、证据规范、内置模板和评估标准 |
| [安全与隐私](docs/security.md) | API Key、权限、PDF 和提示注入风险 |
| [路线图](docs/roadmap.md) | 版本边界、待验证能力 |
| [架构决策 ADR](docs/decisions/0001-extension-byok.md) | 为何先选择 Side Panel + BYOK |
| [AI 开发交接](AGENTS.md) | 接手约束和开发前检查清单 |
| [更新日志](CHANGELOG.md) | 版本历史 |

## Commands

```bash
npm run check  # TypeScript static check
npm test       # Vitest unit tests (mocked provider; no real keys)
npm run build  # outputs Chrome unpacked extension into dist/
npm run dev    # build watch mode; reload unpacked extension after updates
```

GitHub Actions 先运行 TypeScript、测试和打包检查；合并到 `main` 时，新的版本会由专门的发布工作流构建 ZIP 与 SHA-256 并发布到 **GitHub Releases**。已有版本不会被静默覆盖。**CI 不使用任何真实 API Key。**

## Privacy and keys

插件本地解析 PDF。用户触发分析/提问后，会将提取的论文文本发送给**用户选择的第三方模型 API**；PaperPeek 不运营自己的后端。各服务商的 API Key 分开保存：默认放在 `chrome.storage.session`，只有主动勾选“在此设备保存 Key”才写入 `chrome.storage.local`。**浏览器本地存储不等于安全保管库**；请使用有消费限额的独立密钥。不要将密钥提交到 GitHub、Issue、CI 日志或测试代码。

See [Security](docs/security.md) for threat model and disclosure procedure.

## Contributing

请先阅读 [CONTRIBUTING.md](CONTRIBUTING.md)、[AGENTS.md](AGENTS.md) 和 [技术架构](docs/architecture.md)。本仓库没有在本版本中声明开源许可证；提交外部贡献前应先确认许可策略。

## Issue #15 Reading Experience（v0.1.6）

Reader selections support local Ask/Translate and Cite-to-main-draft. Local discussions can be reopened from marked text or the directly accessible left navigation; intentionally saved records remain in this browser profile. Main paper analysis/chat remains transient. Translate is transient unless saved or followed by a question. Settings provides direct/Alt/Ctrl menu activation and current/new-tab Reader opening; native PDF + Side Panel analysis remains available. See [interaction and privacy details](docs/reading-experience.md), [ADR](docs/decisions/0003-local-reading-discussions.md), and [verification](docs/verification.md).
