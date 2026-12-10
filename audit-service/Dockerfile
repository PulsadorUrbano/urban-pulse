FROM node:22-alpine AS base
WORKDIR /app
ENV COREPACK_HOME=/opt/corepack
RUN apk add --no-cache openssl \
    && corepack enable \
    && corepack prepare pnpm@10.34.8 --activate

FROM base AS builder
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json tsconfig.build.json nest-cli.json prisma7.config.ts ./
COPY prisma ./prisma
COPY src ./src
RUN pnpm run build

# La migración usa el CLI de Prisma y no necesita privilegios de root.
FROM builder AS migrator
USER node
ENTRYPOINT ["pnpm", "run", "migrate:deploy"]

FROM base AS runtime
ENV NODE_ENV=production
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --prod --frozen-lockfile
COPY --from=builder /app/dist ./dist
USER node
EXPOSE 3001
CMD ["node", "dist/main.js"]
