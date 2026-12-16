# game-guide-agent（游戏攻略折扣助手）

游戏攻略问答 + Steam 实时折扣查询助手，基于 Bun + TypeScript + Hono + SQLite + DeepSeek Agent，支持登录、SSE 流式回答、H5 / PWA 手机界面和 Railway 免费云部署。

## 功能

- **攻略问答**：DeepSeek Agent + 项目内置的精选攻略知识库（`guides` 表，覆盖艾尔登法环、杀戮尖塔2、饥荒、GTA5、维多利亚3、黑神话：悟空等多个热门游戏）。回答攻略问题前先调用 `search_guides` 检索内置库，命中时标注「来自内置攻略库」，未命中时用模型通用知识回答并提示以当前版本为准。
- **Steam 实时折扣**：H5 底部「Steam 折扣」页签可看当前 Steam 国区热销折扣榜，或按游戏名搜索当前价格和折扣；聊天里问「XX 现在打折吗」也会调用 `get_steam_discounts` 查实时数据，回答标注数据来源。Steam 接口结果在服务端内存缓存（折扣榜 10 分钟、搜索 5 分钟），页面可点「刷新」强制更新。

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
