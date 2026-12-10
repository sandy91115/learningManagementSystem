FROM node:22-alpine AS builder
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps/learning-service ./apps/learning-service
RUN pnpm install --filter @lokshala/learning-service... --no-frozen-lockfile
RUN pnpm --filter @lokshala/contracts --filter @lokshala/common run build
RUN pnpm --filter @lokshala/learning-service run prisma:generate
RUN pnpm --filter @lokshala/learning-service run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
COPY --from=builder /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/learning-service/package.json ./apps/learning-service/package.json
COPY --from=builder /app/apps/learning-service/dist ./apps/learning-service/dist
COPY --from=builder /app/apps/learning-service/generated ./apps/learning-service/generated
RUN pnpm install --filter @lokshala/learning-service... --prod --no-frozen-lockfile
EXPOSE 50053
CMD ["node", "apps/learning-service/dist/main.js"]