# 渲染云端（Render 等 Docker 平台）用的镜像
FROM oven/bun:1

WORKDIR /app

# 先装依赖（含 drizzle-kit：启动时要动态推表结构，不能省掉 devDependencies）
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY tsconfig.json ./
COPY src ./src
COPY public ./public

ENV NODE_ENV=production
ENV PORT=10000
EXPOSE 10000

CMD ["bun", "src/index.ts"]