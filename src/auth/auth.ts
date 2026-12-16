import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { bearer } from "better-auth/plugins";
import { networkInterfaces } from "node:os";
import { db } from "../db";
import { schema } from "../db/schema";

const secret = process.env.BETTER_AUTH_SECRET;
if (!secret) throw new Error("缺少 BETTER_AUTH_SECRET");

// 本地用 .env 里的 BETTER_AUTH_URL；Render 会自动提供 RENDER_EXTERNAL_URL（https://xxx.onrender.com）
const baseURL = process.env.BETTER_AUTH_URL ?? process.env.RENDER_EXTERNAL_URL ?? "http://127.0.0.1:3000";
// 内网地址或临时公网隧道地址：逗号分隔，启动时通过环境变量传入。
const extraOrigins = (process.env.TRUSTED_ORIGINS ?? "")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);

// 免费临时公网隧道的域名（演示用，Better Auth 支持通配来源）：
// 出门用手机流量访问时，页面 Origin 会变成隧道域名，不信任会被 403 拦住。
// 实测隧道里只有 Cloudflare 快速隧道能同时满足免账号、HTTPS、SSE 流式；
// 用 cpolar / natapp / ngrok 等其他隧道时，把域名写进 .env 的 TRUSTED_ORIGINS。
const tunnelOrigins = ["https://*.trycloudflare.com"];

// 自动信任本机所有局域网 IP（手机同一 Wi-Fi 直接访问时 Origin 是 http://192.168.x.x:3000）
const port = (() => {
  try {
    return new URL(baseURL).port || "3000";
  } catch {
    return "3000";
  }
})();
const lanOrigins: string[] = [];
for (const list of Object.values(networkInterfaces())) {
  for (const info of list ?? []) {
    if (info.family === "IPv4" && !info.internal) lanOrigins.push(`http://${info.address}:${port}`);
  }
}

export const auth = betterAuth({
  secret,
  baseURL,
  trustedOrigins: [baseURL, "http://localhost:3000", ...lanOrigins, ...tunnelOrigins, ...extraOrigins],
  database: drizzleAdapter(db, { provider: "sqlite", schema }),
  emailAndPassword: { enabled: true },
  plugins: [bearer()],
  databaseHooks: {
    session: {
      create: {
        after: async (row) => {
          console.log(`用户 ${row.userId} 登录`);
        },
      },
    },
  },
});
