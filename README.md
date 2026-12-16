# game-guide-agent（游戏攻略折扣助手）

游戏攻略问答 + Steam 实时折扣查询助手，在「原神小助手」Agent 开发课程 Demo（Bun + TypeScript + Hono + SQLite + DeepSeek）基础上改造，保留登录、SSE 流式回答、H5 / PWA 手机界面和 Railway 免费云部署。

课程原视频：[Bilibili](https://www.bilibili.com/video/BV1MGnB63Eib/)

## 功能

- **攻略问答**：DeepSeek Agent + 项目内置的精选攻略知识库（`guides` 表，覆盖原神、艾尔登法环、杀戮尖塔2、饥荒、GTA5、维多利亚3、黑神话悟空等）。回答攻略问题前先调用 `search_guides` 检索内置库，命中时标注「来自内置攻略库」，未命中时用模型通用知识回答并提示以当前版本为准。
- **Steam 实时折扣**：H5 底部「Steam 折扣」页签可看当前 Steam 国区热销折扣榜，或按游戏名搜索当前价格和折扣；聊天里问「XX 现在打折吗」也会调用 `get_steam_discounts` 查实时数据，回答标注数据来源。Steam 接口结果在服务端内存缓存（折扣榜 10 分钟、搜索 5 分钟），页面可点「刷新」强制更新。
- **数据来源说明**：折扣只调用 Steam 官方公开接口（`featuredcategories`、`storesearch`，国区 CNY、简体中文），不抓取小黑盒等第三方 App 的私有接口，也不覆盖 Epic / PS / Xbox / Switch 折扣；攻略库内容为项目自带的通用攻略摘要，不搬运第三方受版权保护的内容。

## 准备

1. 安装 [Bun](https://bun.sh)。
2. 安装依赖：

   ```bash
   bun install
   ```

3. 复制 `.env.example` 为 `.env`，填入 DeepSeek API Key 和 `BETTER_AUTH_SECRET`。

## 运行

服务端：

```bash
bun start
```

客户端另开一个终端：

```bash
bun run client
```

先输入 `login` 或 `register`。`register` 要 name、email、password。`login` 要 email、password。密码至少 8 位。

登录后直接说话会新建聊天。`/chats` 看已有聊天，`/use 聊天id` 接上，`/new` 换一个，`exit` 退出。

用户、登录 token 和聊天记录在项目根目录的 `agent.sqlite`。服务端重启后要重新登录，聊天还在。每一轮的用户消息、工具调用、查库结果和最终回复各占一行，追加到项目根目录的 `log.txt`。

## 手机 / Web 界面（H5 + PWA）

除了命令行客户端，服务端还自带一个手机可用的网页版（`public/`，带 PWA 清单和 Service Worker，可“添加到主屏幕”）。

### 一键启动（面试演示用）

在项目目录打开 PowerShell：

```powershell
.\start-demo.ps1
```

不想用 PowerShell 也可以双击 `start-demo.cmd`。脚本会启动服务并打印访问地址：

- 本机：`http://localhost:3000`
- 手机（同一 Wi-Fi，或手机开热点给笔记本连）：脚本会列出 `http://<电脑IP>:3000`
- 停止：`.\start-demo.ps1 -Stop`

### 出门演示怎么办

不买服务器也能演示，推荐顺序：

1. **手机开热点 + 带笔记本**（最稳）：手机开热点，笔记本连上热点后运行 `.\start-demo.ps1`，用脚本打印的 WLAN 地址在手机浏览器打开。服务跑在笔记本上，笔记本能联网调 DeepSeek 即可。
2. **线上面试共享屏幕**：直接演示 `http://localhost:3000`。桌面 Chrome 里 `localhost` 属于安全上下文，可以点“安装到桌面”演示 PWA。
3. **真的需要一个公网链接**：`.\start-demo.ps1 -Public` 会调用 Cloudflare 免费临时隧道（`D:\bun\cloudflared.exe`，免账号、HTTPS），成功后打印 `https://xxxx.trycloudflare.com`。注意 Cloudflare 对临时隧道限流时会返回 429，过一会儿重试即可。其他免账号隧道实测不适合本项目：tunnelmole 整包转发不支持 SSE 流式；localtunnel 有访问密码拦截页且客户端不稳定；localhost.run / serveo / pinggy 需要先配置密钥或账号。用 cpolar / natapp / ngrok 等需要注册的隧道时，把域名写进 `.env` 的 `TRUSTED_ORIGINS`（逗号分隔，支持 `https://*.xxx.com` 通配）。

补充说明：

- 同一 Wi-Fi 下用 `http://<IP>:3000` 能正常注册、登录、流式聊天；但 PWA 的“安装到主屏幕”和 Service Worker 只在 HTTPS 或 localhost 下生效。想在安卓手机上用 http 局域网地址演示安装：Chrome 打开 `chrome://flags`，搜索 `Insecure origins treated as secure`，填入 `http://<电脑IP>:3000` 并重启浏览器。
- 网页复用原来的登录体系和 SSE 流式回答：`GET /` 网页；`GET /chats`、`GET /chats/:id/messages` 会话列表与历史（只返回 user / assistant 正文）；`POST /messages`、`POST /chats/:id/messages` 发消息（SSE 事件：`chat` → `token`… → `done`）；`GET /api/discounts?keyword=游戏名` 查 Steam 折扣（不填 keyword 返回当前折扣榜，`refresh=1` 强制刷新缓存）。
- 演示账号：`webdemo@example.com` / `12345678`（昵称“面试演示”）、`demo@example.com` / `12345678`。数据都在 `agent.sqlite`，删掉这个文件即重置。

## 免费云部署（Railway，不带笔记本也能演示）

仓库根目录带了 `Dockerfile`，可以部署到 Railway 免费计划（$0/月，不需要买服务器、不需要绑卡），手机直接用 `https://<服务名>.up.railway.app` 访问。

> 说明：Render 的免费实例现在对新账号也会强制弹出绑卡验证（$1 预授权），所以改用 Railway；`render.yaml` 仅作备用保留。

步骤：

1. 把本仓库推到你的 GitHub。
2. 用 GitHub 账号登录 Railway，安装 Railway GitHub App 并只授权这个仓库。
3. 在 Railway 新建项目 → 选择 GitHub 仓库 → 选 `genshin-agent`，Railway 会自动识别根目录的 `Dockerfile` 并分配一个 `https://<服务名>.up.railway.app` 域名。
4. 在服务的 Variables 里填：
   - `DEEPSEEK_API_KEY`：你的 DeepSeek Key
   - `BETTER_AUTH_SECRET`：随机长字符串（至少 32 位，例如 `openssl rand -hex 32`）
   - `BETTER_AUTH_URL`：上一步拿到的公网域名，必须写完整 `https://<服务名>.up.railway.app`，否则登录回调会失败
   保存后 Railway 会自动重新部署。
5. 部署完成后访问该域名即可注册 / 登录；演示账号 `webdemo@example.com` / `12345678` 可以作为初始数据在注册页手动创建。

免费计划的限制（面试演示够用，别当正式服务）：

- 5～10 分钟没有出站流量会休眠，下次打开自动唤醒（冷启动几秒到十几秒）；面试前提前点开一次唤醒即可。
- 每次部署每月额度 $5，1 个项目 3 个服务，单服务上限 1 vCPU / 0.5 GB 内存。
- 没有持久磁盘：服务重新部署 / 重建容器后 `agent.sqlite` 会回到初始状态（账号和聊天记录清空，内置攻略种子数据会自动重建）。面试前注册好演示账号，或者现场注册。
- 想更新线上版本：把新代码推到 GitHub，Railway 会自动重新部署；改了域名或环境变量也要确认 `BETTER_AUTH_URL` 同步更新。

## 手稿

第 1 节到目前最新一节的 Excalidraw 手稿在仓库根目录的 `drawings/`。

第 1 到第 5 节，以及生产缺口那一份，来自 Obsidian 库 `orbitproxy/Excalidraw`。最后一份服务端和客户端手稿在课程目录 `drafts/genshin-gap/server-client.excalidraw`。

| 文件 | 来源 | 内容 |
|---|---|---|
| `drawings/lesson-1.excalidraw` | `agent-dev-lesson-1.excalidraw` | 第 1 节 |
| `drawings/lesson-2.excalidraw` | `agent-dev-lesson-2.excalidraw` | 第 2 节 |
| `drawings/lesson-3.excalidraw` | `agent-dev-lesson-3.excalidraw` | 第 3 节。这一节只画了开场的「01 课程目标」 |
| `drawings/lesson-4.excalidraw` | `agent-dev-lesson-4 5.excalidraw` | 第 4 节 |
| `drawings/lesson-5.excalidraw` | `agent-dev-lesson-5 3.excalidraw` | 第 5 节 |
| `drawings/genshin-agent-gap.excalidraw` | `genshin-agent-gap 12.excalidraw` | 离生产闭环还差什么 |
| `drawings/server-client.excalidraw` | `drafts/genshin-gap/server-client.excalidraw` | 服务端和客户端。两种架构、SSE、一次对话怎么走、每个文件做什么 |
| `drawings/persistence.excalidraw` | `persistence 2.excalidraw` | 持久化。内存和硬盘、SQLite、Drizzle |
| `drawings/sampling.excalidraw` | `sampling 4.excalidraw` | 采样和思考。温度、草稿、档位 |

用 VS Code 的 Excalidraw 插件打开，步骤和截图见 [drawings/README.md](drawings/README.md)。

## 目录结构

```
src/
├── index.ts                # 启动 HTTP 服务
├── client.ts               # 测试客户端：注册、登录、发消息
├── db/                     # SQLite 和 Drizzle 表
├── http/                   # 路由、JSON、SSE
├── auth/                   # Better Auth：用户和登录 token
├── chats/                  # 聊天、消息，以及一轮对话
├── agents/                 # 回答方式
│   ├── chat.ts             #   普通对话：调一次模型就结束
│   └── tool-agent.ts       #   Agent：模型要用工具就执行，直到它直接回答
├── models/
│   └── deepseek.ts         # 模型客户端：调用 DeepSeek
├── prompts/
│   └── system.ts           # 系统提示词（攻略 + Steam 折扣规则）
├── services/
│   └── steam.ts            # Steam 官方公开接口封装 + 内存缓存
├── tools/
│   ├── index.ts            # 工具注册：汇总所有工具，按名字执行
│   ├── search-guides.ts    # 查内置攻略知识库
│   └── get-steam-discounts.ts # 查 Steam 实时折扣与价格
└── utils/
    └── logger.ts           # 写 log.txt
```

新加工具：在 `tools/` 里加一个文件，导出 `definition` 和 `run`，再登记到 `tools/index.ts`。
