import { listen } from "./http/server";

// 本地默认 3000；Render 等云平台会通过 PORT 环境变量指定端口
listen(Number(process.env.PORT) || 3000);
