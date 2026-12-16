import { Hono } from "hono";
import type { Context } from "hono";
import { serveStatic } from "hono/bun";
import { streamSSE } from "hono/streaming";
import { auth } from "../auth/auth";
import { listChats, listMessages, startChatTurn } from "../chats/store";
import { runTurn } from "../chats/turn";
import { searchSteamDiscounts } from "../services/steam";

type Env = { Variables: { userId: string } };

export const app = new Hono<Env>();

// 注册和登录走 Better Auth。必须写在鉴权中间件前面。
app.all("/api/auth/*", (c) => auth.handler(c.req.raw));

// ---------- H5 / PWA 静态资源（同源托管，不需要登录） ----------
// Service Worker 和 manifest 不能被长期缓存，否则手机上更新后还是旧版（必须注册在路由之前）
app.use("/sw.js", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-cache");
});
app.use("/manifest.webmanifest", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-cache");
});
app.get("/", serveStatic({ path: "./public/index.html" }));
app.get("/manifest.webmanifest", serveStatic({ path: "./public/manifest.webmanifest" }));
app.get("/sw.js", serveStatic({ path: "./public/sw.js" }));
app.use("/assets/*", serveStatic({ root: "./public" }));
app.use("/icons/*", serveStatic({ root: "./public" }));

// ---------- 需要登录的接口 ----------
async function requireAuth(c: Context<Env>, next: () => Promise<void>) {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: "未登录" }, 401);
  c.set("userId", session.user.id);
  await next();
}

// 只拦这几个接口；页面和静态资源放开
for (const path of ["/chats", "/chats/*", "/messages", "/api/discounts"]) {
  app.use(path, requireAuth);
}

app.get("/chats", (c) => {
  const userId = c.get("userId");
  const items = listChats(userId);
  console.log(`用户 ${userId} 查看聊天，共 ${items.length} 个`);
  return c.json({ chats: items });
});

// Steam 当前折扣查询：不填 keyword 返回热销折扣榜，填 keyword 按游戏名搜索；数据来自 Steam 官方公开接口
app.get("/api/discounts", async (c) => {
  const keyword = (c.req.query("keyword") ?? "").trim();
  const force = c.req.query("refresh") === "1";
  try {
    const result = await searchSteamDiscounts(keyword, force);
    return c.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Steam 接口访问失败";
    console.log(`查询 Steam 折扣失败：${message}`);
    return c.json({ error: "Steam 商店接口暂时不可用，请稍后再试" }, 502);
  }
});

// 给 H5/App 展示历史消息用：只返回 user / assistant 的正文
app.get("/chats/:id/messages", (c) => {
  const userId = c.get("userId");
  const chatId = c.req.param("id");
  const result = listMessages(userId, chatId);
  if (result === "forbidden") return c.json({ error: "这个聊天不属于当前用户" }, 403);
  if (result === null) return c.json({ error: "没有这个聊天" }, 404);
  return c.json(result);
});

app.post("/messages", (c) => messageTurn(c));
app.post("/chats/:id/messages", (c) => messageTurn(c, c.req.param("id")));

// 两条发消息的路由都进这里。没有 chatId 就是第一条消息，顺手建聊天；有 chatId 就接着这个聊天说。
// 响应不是一次性 JSON，而是 SSE：先推 chat，再推 token，最后 done。
// case 1：POST /messages { text: "艾尔登法环新手怎么开局" } → 新建聊天，客户端从第一条事件拿到 chatId。
// case 2：POST /chats/fb80…/messages { text: "那武器呢" } → 还是这个聊天，历史会一起带上。
async function messageTurn(c: Context<Env>, chatId?: string) {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "请求体不是 JSON" }, 400);
  }
  const text = typeof body === "object" && body !== null && "text" in body ? body.text : undefined;
  if (typeof text !== "string" || text.length === 0) return c.json({ error: "缺少 text" }, 400);

  const userId = c.get("userId");
  const started = startChatTurn(userId, chatId);
  if (!started.ok) {
    if (started.error === "forbidden") {
      console.log(`用户 ${userId} 拒绝访问聊天 ${chatId ?? ""}`);
      return c.json({ error: "这个聊天不属于当前用户" }, 403);
    }
    if (started.error === "busy") return c.json({ error: "这一轮还没结束" }, 409);
    return c.json({ error: "没有这个聊天" }, 404);
  }

  if (started.created) console.log(`用户 ${userId} 创建聊天 ${started.chat.id}`);
  console.log(`用户 ${userId} 聊天 ${started.chat.id} 收到消息：${text}`);
  const id = started.chat.id;
  return streamSSE(c, async (stream) => {
    await stream.writeSSE({ event: "chat", data: JSON.stringify({ chatId: id }) });
    await runTurn(userId, id, text, (event, data) => stream.writeSSE({ event, data: JSON.stringify(data) }));
  });
}

// 发消息走 SSE。查工具的那几秒没有 token，连接是静的。
function isMessagePost(req: Request) {
  if (req.method !== "POST") return false;
  const pathname = new URL(req.url).pathname;
  if (pathname === "/messages") return true;
  const parts = pathname.split("/");
  return parts.length === 4 && parts[1] === "chats" && parts[3] === "messages";
}

export function listen(port = 3000) {
  Bun.serve({
    port,
    // 0.0.0.0：局域网手机、内网穿透隧道都能访问
    hostname: "0.0.0.0",
    fetch(req, server) {
      // Bun 默认 10 秒没有字节就掐掉连接。客户端这条连接是登录留下来的，
      // fetch 会把同一个 POST 再发一次，服务端就新建第二个聊天，整轮再跑一遍。
      // 折扣接口需要等待 Steam 上游响应，也延长空闲超时，避免被 10 秒默认值掐断。
      if (isMessagePost(req) || new URL(req.url).pathname === "/api/discounts") server.timeout(req, 0);
      return app.fetch(req);
    },
  });
  console.log(`http://127.0.0.1:${port}`);
  console.log(`手机访问（同一 Wi-Fi）：http://<本机局域网IP>:${port}`);
}