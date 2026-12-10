FROM node:22-alpine AS builder
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps/auth-service ./apps/auth-service
RUN pnpm install --filter @lokshala/auth-service... --no-frozen-lockfile
RUN pnpm --filter @lokshala/contracts --filter @lokshala/common run build
RUN pnpm --filter @lokshala/auth-service run prisma:generate
RUN pnpm --filter @lokshala/auth-service run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
COPY --from=builder /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/auth-service/package.json ./apps/auth-service/package.json
COPY --from=builder /app/apps/auth-service/dist ./apps/auth-service/dist
COPY --from=builder /app/apps/auth-service/generated ./apps/auth-service/generated
COPY --from=builder /app/apps/auth-service/prisma ./apps/auth-service/prisma
RUN pnpm install --filter @lokshala/auth-service... --prod --no-frozen-lockfile
EXPOSE 50051
CMD ["node", "apps/auth-service/dist/main.js"]
