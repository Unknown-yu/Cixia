# 词匣 · CiXia

> 本地优先的英语单词查询与复习工具：**电脑端 Node 服务 + 安卓 WebView 壳，同一套界面、同一份数据**。
> 查词即入库，词库里的词会以「高亮 + 分组 + 抽查 + 短文」的方式反复出现。

[下载最新版](https://github.com/Unknown-yu/Cixia/releases/latest) · [版本记录](releases/) · [贡献指南](CONTRIBUTING.md) · [反馈问题](https://github.com/Unknown-yu/Cixia/issues/new/choose) · [MIT](LICENSE)

**下载安装**　安卓选择 `CiXia-版本号.apk`，电脑选择 `CiXia-PC-版本号.zip`。GitHub 自动生成的 Source code 是开发用源码。升级前请先导出词库备份。

**Quick start**　[Download the latest release](https://github.com/Unknown-yu/Cixia/releases/latest). Install the APK on Android. For desktop, extract the PC ZIP, install Node.js 18 or newer, and run `node server.mjs` in the extracted folder. Open <http://127.0.0.1:5178>. Windows users can also launch `启动电脑版.bat`. No npm install is needed.

## 简介 · About

**中文**

词匣是一个本地优先的英语单词工具，核心是「关注度法则」：每个词带一个权重——查一次 +1；复习时**忘记 +2、模糊 +1、认识 −1、熟练 −2**。越没记牢的词关注度越高、出现越频繁（抽查、分组、AI 短文）；记住的词自动降频，节奏跟着遗忘曲线走。

查过的词自动入库。AI 用你自己的词写 120–160 词短文，把**原词（实心底）、词形变化（虚线）、派生词（点线）** 分三层标出，点一下看释义。分组页按拼写、读音、释义、词根词缀聚类。可选内置四级/六级/考研词库，也可自建空白库导入词表。

电脑与安卓共用一套界面、一份数据，同 WiFi 一键同步，不依赖账号或云。

**English**

CiXia is a local-first vocabulary app built around one rule: **attention weight**. Every word carries a weight—looking it up adds 1; in review, *Forgotten +2, Vague +1, Known −1, Fluent −2*. The shakier a word, the heavier it gets, so it resurfaces more often in quizzes, clusters, and AI passages; words you know fade back on their own.

Looked-up words enter your library automatically. The AI writes a 120–160 word passage from your own words, marking **base forms, inflections, and derivatives** in three layers—tap for meaning. A grouping view clusters words by spelling, sound, sense, and shared roots, with affix explanations. Start from built-in CET-4/6 or postgraduate decks, or an empty deck of your own.

Desktop and Android share one UI and one dataset, syncing over your LAN—no account, no cloud.

## 它能做什么

| 需求 | 实现 |
|---|---|
| 用词库里的词组成短文阅读 | 阅读页「AI 生成短文」：自动挑高关注度的词、生成 120–160 词短文，词形变化也算命中 |
| 把形近/音近/义近义反/同根词集中记忆 | 「分组」页自动聚类：形近、音近、义近/义反、同根词缀（含前缀/词根/后缀讲解）、易混辨析 |
| 查词入词库，查一次权数 +1 | 顶栏搜索；已存在则关注度 +1，不存在则联网抓取后入库；权数越高越常出现在短文与抽查里 |
| 搜得到：中文、拼错、最近查过 | 输入「放弃」直接给 abandon / give up；拼错 `abrest` 也能命中 abreast；空着点输入框列出最近查过的词 |
| 短文可读可查 | 短文里**每个单词都能点**：库内词出「关注度 +1 / 查看详情」，库外词出「加入词库」；是否加关注度由你按键决定 |
| 短文一键翻译 | 阅读页「翻译全文」，逐段给中文译文，可随时隐藏 |
| 哪里查的返回哪里 | 从阅读/分组/复习/我 页查词，词条页顶部显示「‹ 阅读」等，点一下原路返回 |
| 文中区分库内词 | 三层高亮：**实心底 = 原词**、**虚线 = 词形变化**、**点线 = 派生词**（如 ambiguity ↔ ambiguous） |
| 多个词库并行 | 内置 **四级 4534 / 六级 2220 / 考研 5392** 词库，也可自建空白词库；词库页顶部一点即切换，单词、关注度、熟练度互相独立 |
| 复习要有激励 | 复习页四档：**忘记 +2 / 模糊 +1 / 认识 −1 / 熟练 −2**。越不熟的词关注度越高、抽得越勤；记牢了自动降频 |
| 预留升级空间 | 无构建步骤、模块化 JS；加功能只需新增文件 + 一行 `<script>`；`docs/设计.md` 写了扩展姿势 |
| 随时能问到 AI | 点右上角「AI 助教」打开对话框，带着当前词和词库上下文对话（DeepSeek） |
| 桌面小组件 | 安卓桌面 4×2 组件：显示词 + 音标 + 词性释义，**每 30 分钟自动换**，出现概率按关注度加权；右下角「↻ 换一个」手动换，`≡` 切到可上下滑的词列表 |
| 安卓设备自动同步 | 手机与平板可通过同一 Wi-Fi 或手机热点直连。双方首次配对后，同时打开词匣即可双向合并 |
| 按关注度找词 | 首页查看关注度，按关注度、字母、最近查询或最近添加排序。宽屏下可对照列表阅读完整词条 |
| 手机之间传词库 | 「我 → 数据 → **分享给另一台手机**」导出词库文件，微信/QQ/蓝牙/快传发给对方，对方「导入备份」即可；不需要电脑 |

## 截图

| 词库 | 词条 |
|---|---|
| ![词库](docs/screenshots/library.png) | ![词条](docs/screenshots/word.png) |

| 分组 | 阅读（三层高亮） |
|---|---|
| ![分组](docs/screenshots/groups.png) | ![阅读](docs/screenshots/reading.png) |


## 快速开始（电脑版）

需要 **Node.js 18+**。

```bash
# Windows 可双击 启动电脑版.bat（会开浏览器到 http://127.0.0.1:5178）
# Windows、macOS 和 Linux 均可在项目根目录执行
node server.mjs
```

首次打开浏览器访问 <http://127.0.0.1:5178>，会提示载入内置示例词包（654 词）。
想换词库：**词库页顶部的「全部单词 ▾」** 点开即可切到内置的四级/六级/考研，或「＋ 新词库」建一个空白的（再导入自己的词表）。
数据保存在 `data/vocab-state.json`，每天自动备份到 `data/backups/`。

## 安卓版

- 安装 `CiXia-<version>.apk`（从 [Releases](https://github.com/Unknown-yu/cixia/releases) 下载）；
- 手机端数据保存在 App 私有目录。电脑和安卓都升级至 v0.8.0 后，按下面的步骤配对。旧版安卓同步时可能只显示 HTTP 426。

### 局域网同步

#### 安卓设备互同步（v0.8.0）

两台安卓设备均安装相同版本，接入允许设备互访的 Wi-Fi，也可以让其中一台开热点供另一台接入。无需启动电脑或登录账号。

1. 两台设备都打开「我 → 安卓设备互同步 → 配对新设备」。在两分钟内核对另一台屏幕上的本机识别码，在双方分别选择对方并确认。只配对自己信任的设备。
2. 配对成功后，让两端的词匣保持在前台即可自动双向合并。日常无需停留在同步页。输入、复习和弹窗期间会暂缓合并。切到后台停止直连，回到前台继续。
3. 同步范围包括所有词库、短文、查词和复习记录。设备设置、AI 密钥和配对记录保留在本机。单端删除的词可能在合并后重新出现。检测到不同的词库替换序号时，需要双方在「我」页确认。重要整理前建议导出备份。
4. 在任一端解除配对即可阻止继续交换，另一端的记录可单独移除。找不到对方时请检查两个应用是否都在前台、是否连接同一网络，以及路由器是否开启了客户端隔离。

热点下，设备发现后若首选方向未能连通，另一端会尝试反向连接。也可在其中一台上点「立即重试」。若仍失败，请记录两端「安卓设备互同步」中的具体提示。升级自 0.5.0 测试版时，请在两端使用新版应用重新配对。

安卓直连使用 UDP 5179 发现设备、TCP 5179 双向 TLS 传输，配对时核对的识别码来自证书指纹。局域网内可见设备发现广播，词库只与双方确认的设备交换。单端每次传输的词库上限为 32 MiB。

#### 安卓与电脑同步

1. 在电脑本机打开 <http://127.0.0.1:5178>，进入「我 → 局域网同步」，点击「配对新设备」。
2. 在同一局域网打开安卓词匣的「我 → 与电脑同步」。选择名称相同的电脑，输入电脑显示的 6 位配对码。配对码两分钟内有效，用过一次或连续输错五次后需要重新生成。
3. 配对完成后，点击「一键合并词库」。两端保留各自设置，合并所有词库、短文和学习记录。若曾替换词库，先确认是否要重新合入旧词。
4. 只想保留一端的数据时，展开「单向覆盖」。选择「电脑 → 手机」或「手机 → 电脑」，核对设备、增减词数和学习记录后再确认。覆盖电脑前会自动创建备份，可在「我 → 数据 → 从备份恢复」中查看。

电脑换地址后，手机会尝试自动找回。若查找失败，请确认电脑服务仍在运行，两台设备处于同一可信网络，并允许词匣在专用网络通信。自动发现使用 UDP 5178，数据传输默认使用 TCP 5178。网络禁止广播时，可在「配对或改地址」填写电脑显示的地址，点击「验证新地址」。首次连接仍需配对码。

配对后电脑可以在「我」页解除授权。手机端的「忘记」只移除这台手机上的配对记录。传输中断时先核对两端内容，再重试。重试覆盖会重新要求确认。

### 桌面小组件（安卓）

长按桌面空白处 →「小组件」→ 找到「词匣 · 每日单词」→ 拖到桌面（4×2）。

- **卡片**：词 + 音标 + 词性释义 + 关注度；右上角 `≡` 切到列表，`↻ 换一个` 立刻换词；
- **列表**：可上下滑动的一屏词表，`↻ 换一批` 重抽；
- 每 **30 分钟**自动换一个词，**出现概率按关注度加权**（关注度 5 的词约为关注度 1 的 5 倍，且 2 小时内不重复）；
- 点卡片/点某一行 → 打开 App 并直接落到该词条。

> 安卓小组件收不到「长按」手势（长按被系统用于移动/调整大小），所以切换卡片/列表用的是角上的 `≡` / `▤` 按钮。

### 手机之间传词库（不需要电脑）

1. 甲机「我 → 数据 → **分享给另一台手机**」→ 选微信/QQ/蓝牙/快传发给乙机；
2. 乙机收到 `cixia-词库-YYYY-MM-DD.json`，点开用「词匣」打开，或进 App「**导入备份**」选这个文件。

导出的是完整状态（多词库、短文、关注度都在内），导入会整体替换本机数据。

## iPhone / iPad（PWA）

不用装包，桌面版跑起来就能「装」：

1. iPhone 连上**和电脑相同的 WiFi**；
2. 在电脑本机的「我 → 局域网同步」点击「配对新设备」。用 Safari 打开电脑显示的局域网地址，输入配对码。
3. 点底部「分享」→「添加到主屏幕」。独立窗口如未共享浏览器的配对状态，再获取一个新码即可。

浏览器直接读写电脑词库，使用时需保持电脑服务在线。局域网 HTTP 地址变化或浏览器清除 Cookie 后，需要重新配对。

> 这是 PWA，不是 App Store 应用。要做真正上架的 iOS App 需要 macOS + Xcode + 开发者账号（99 美元/年），
> 现有代码是纯静态前端 + 本地服务，套一层 WKWebView 即可，但要另起一个 Xcode 工程。

## 自己构建 APK

在 Windows 上使用仅含英文和数字的工作路径（例如 D:\src\Cixia）。部分版本的 aapt2 在中文目录下无法读取资源。首次构建请自设至少 6 位的测试口令。需要 **JDK 21** + **Android SDK**（`platform-tools`、`platforms;android-34`、`build-tools;36.0.0`）。

```powershell
# SDK / JDK 用参数或环境变量指定（不指定则用本机默认路径）
$env:ANDROID_SDK_ROOT = "$env:LOCALAPPDATA\Android\Sdk"
$env:JAVA_HOME        = "C:\Program Files\Microsoft\jdk-21"
$secret = Read-Host 'Local signing password' -AsSecureString
$env:CIXIA_KS_PASS = [Net.NetworkCredential]::new('', $secret).Password
try { powershell -NoProfile -File android\build.ps1 }
finally { Remove-Item Env:CIXIA_KS_PASS }
# 产物：dist\CiXia-<version>.apk
```

> 首次构建会自动生成签名密钥 `android/cihexia.keystore`（口令走 `CIXIA_KS_PASS`，本机可使用 Windows DPAPI 加密的口令文件）。
> **它已在 `.gitignore` 里，不要提交**；丢了就无法覆盖升级已安装的 App。

## 数据与隐私

- 所有词库、笔记、复习记录都在本地：电脑是 `data/vocab-state.json`，手机是 App 私有存储；
- 在线查词会发送查询内容，使用 AI 时会向 DeepSeek 发送相应上下文。检查更新会访问 GitHub。仅在可信网络中使用局域网同步。配对控制设备访问权限，局域网 HTTP 传输未加密，请勿将服务端口暴露到公网；
- `data/`、`tmp/`、`dist/`、签名密钥都不在仓库里。

## 目录结构

```
server.mjs            电脑端 HTTP 服务（静态页 + /api/state /api/sync /api/ai /api/update …）
src/state.mjs         状态读写、每日备份、合并策略
src/pairing.mjs       设备发现、临时配对码和授权
src/sync.mjs          词库预览与同步
public/               前端（无构建，classic script）
  index.html
  css/app.css
  js/core.js          存储 / 网络 / 路由 / 版本检查
  js/library.js       词库导航、排序和宽屏词条
  js/light.js         启动和触控光影
  js/android-peers.js 安卓设备配对界面和前台合并
  js/sync*.js         设备重连、变更预览与配对界面
  js/forms.js         词形变化 + 派生词匹配
  js/affixes.js       前缀 / 后缀 / 词根表
  js/groups.js        五种分组算法
  js/lookup.js        有道 / dictionaryapi 解析
  js/pages.js         各页面渲染
  js/ai.js            AI 助教抽屉
  js/starter.js       内置示例词包
  js/decks-data.js    内置词库（四级/六级/考研，按需加载）
android/              WebView 壳（Java）+ build.ps1（无 Gradle 打包）
docs/设计.md           架构、数据模型、扩展指南
```

## 版本更新

「我 → 关于 → 检查更新」会读本仓库最新的 Release：有新版就显示版本号、更新说明和「打开发布页下载」。

[查看最新版本](https://github.com/Unknown-yu/Cixia/releases/latest) · [全部发布记录](https://github.com/Unknown-yu/Cixia/releases)

源码历史从 v0.1.5 开始。v0.1.0 至 v0.1.4 仅留存安装包。历史标签根据本地提交与发布资料补建，指向对应的源码快照。历史安装包未重新编译，v0.2.2 的两份文档与源码快照有差异。分发包的校验值见 [releases](releases/)。

## 许可与数据来源

项目代码采用 [MIT](LICENSE) 许可，© 2026 Unknown-yu。

内置词表和示例词包是生成数据。现有档案未完整记录上游来源及授权范围，不能据代码许可推定第三方数据的授权。欢迎提交可核实的来源和许可说明。
