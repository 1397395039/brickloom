# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS base

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0

RUN corepack enable && corepack prepare pnpm@11.20.0 --activate

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json .oxlintrc.json ./
COPY packages/spec/package.json ./packages/spec/package.json
COPY packages/compiler/package.json ./packages/compiler/package.json
COPY packages/bricks/package.json ./packages/bricks/package.json
COPY packages/mcp-server/package.json ./packages/mcp-server/package.json
COPY apps/agent-server/package.json ./apps/agent-server/package.json
COPY apps/studio/package.json ./apps/studio/package.json

RUN pnpm install --frozen-lockfile

COPY packages ./packages
COPY apps ./apps

RUN pnpm build

ENV NODE_ENV=production
ENV PORT=8787
ENV BRICK_SERVE_STUDIO=1

VOLUME ["/app/apps/agent-server/data"]
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8787/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "apps/agent-server/dist/index.js"]
