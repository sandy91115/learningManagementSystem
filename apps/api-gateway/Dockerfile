FROM node:22-alpine AS builder
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps/api-gateway ./apps/api-gateway
RUN pnpm install --filter @lokshala/api-gateway... --no-frozen-lockfile
RUN pnpm --filter @lokshala/contracts --filter @lokshala/common run build
RUN pnpm --filter @lokshala/api-gateway run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
COPY --from=builder /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/api-gateway/package.json ./apps/api-gateway/package.json
COPY --from=builder /app/apps/api-gateway/dist ./apps/api-gateway/dist
RUN pnpm install --filter @lokshala/api-gateway... --prod --no-frozen-lockfile
EXPOSE 3000
CMD ["node", "apps/api-gateway/dist/main.js"]
