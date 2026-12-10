FROM node:22-alpine AS builder
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps/engagement-service ./apps/engagement-service
RUN pnpm install --filter @lokshala/engagement-service... --no-frozen-lockfile
RUN pnpm --filter @lokshala/contracts --filter @lokshala/common run build
RUN pnpm --filter @lokshala/engagement-service run prisma:generate
RUN pnpm --filter @lokshala/engagement-service run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
COPY --from=builder /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/engagement-service/package.json ./apps/engagement-service/package.json
COPY --from=builder /app/apps/engagement-service/dist ./apps/engagement-service/dist
COPY --from=builder /app/apps/engagement-service/generated ./apps/engagement-service/generated
RUN pnpm install --filter @lokshala/engagement-service... --prod --no-frozen-lockfile
EXPOSE 50055
CMD ["node", "apps/engagement-service/dist/main.js"]