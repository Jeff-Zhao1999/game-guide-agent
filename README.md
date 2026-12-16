# genshin-agent

Agent 开发课程基础篇 Demo：原神小助手。

课程视频：[Bilibili](https://www.bilibili.com/video/BV1MGnB63Eib/)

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
- 网页复用原来的登录体系和 SSE 流式回答：`GET /` 网页；`GET /chats`、`GET /chats/:id/messages` 会话列表与历史（只返回 user / assistant 正文）；`POST /messages`、`POST /chats/:id/messages` 发消息（SSE 事件：`chat` → `token`… → `done`）。
- 演示账号：`webdemo@example.com` / `12345678`（昵称“面试演示”）、`demo@example.com` / `12345678`。数据都在 `agent.sqlite`，删掉这个文件即重置。

## 免费云部署（Render，不带笔记本也能演示）

仓库根目录带了 `Dockerfile` 和 `render.yaml`，可以部署到 Render 的 Free 实例（$0，不需要买服务器），手机直接用 `https://<服务名>.onrender.com` 访问。

步骤：

1. 把本仓库推到你的 GitHub。
2. 打开 Render 控制台 → New → Blueprint → 选择这个仓库，Render 会读取 `render.yaml`（Docker 运行、Free 套餐、新加坡节点）。
3. 按提示填环境变量：
   - `DEEPSEEK_API_KEY`：你的 DeepSeek Key
   - `BETTER_AUTH_SECRET`：蓝图里设置了自动生成，不用手填
4. 首次构建 3～5 分钟后得到 `https://<服务名>.onrender.com`。代码会自动读取 Render 提供的 `RENDER_EXTERNAL_URL` 作为登录站点地址，并把 `端口` 取自 `PORT` 环境变量，正常不用改任何配置。

免费套餐的限制（面试演示够用，别当正式服务）：

- 15 分钟没人访问会休眠，下次打开需要约 1 分钟冷启动；面试前提前点开一次唤醒即可。
- 没有持久磁盘：服务重启 / 重新部署后 `agent.sqlite` 会回到初始状态（账号和聊天记录清空，角色种子数据会自动重建）。面试前注册好演示账号，或者现场注册。
- 512 MB 内存、0.1 CPU，750 小时/月。
- 想更新线上版本：把新代码推到 GitHub，Render 会自动重新部署。

不用 Blueprint、手动建 Web Service 也可以：Runtime 选 Docker，Dockerfile Path 填 `./Dockerfile`，Instance Type 选 Free，Region 选 Singapore，环境变量同上（不要设置 `BETTER_AUTH_URL`）。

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
│   └── system.ts           # 系统提示词
├── tools/
│   ├── index.ts            # 工具注册：汇总所有工具，按名字执行
│   └── get-character.ts    # 查角色资料
└── utils/
    └── logger.ts           # 写 log.txt
```

新加工具：在 `tools/` 里加一个文件，导出 `definition` 和 `run`，再登记到 `tools/index.ts`。
