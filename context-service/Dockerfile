# -------------------------------------------------------------
# Etapa 1: Construccion (Build)
# -------------------------------------------------------------
FROM node:22-alpine AS builder
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.34.8 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm run build

# -------------------------------------------------------------
# Etapa 2: Produccion
# -------------------------------------------------------------
FROM node:22-alpine
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.34.8 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --prod --frozen-lockfile

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma7.config.ts ./prisma7.config.ts

CMD ["pnpm", "run", "start:prod"]
