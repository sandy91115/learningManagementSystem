FROM node:22-alpine AS builder
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps/commerce-service ./apps/commerce-service
RUN pnpm install --filter @lokshala/commerce-service... --no-frozen-lockfile
RUN pnpm --filter @lokshala/contracts --filter @lokshala/common run build
RUN pnpm --filter @lokshala/commerce-service run prisma:generate
RUN pnpm --filter @lokshala/commerce-service run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
COPY --from=builder /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/commerce-service/package.json ./apps/commerce-service/package.json
COPY --from=builder /app/apps/commerce-service/dist ./apps/commerce-service/dist
COPY --from=builder /app/apps/commerce-service/generated ./apps/commerce-service/generated
RUN pnpm install --filter @lokshala/commerce-service... --prod --no-frozen-lockfile
EXPOSE 50054
CMD ["node", "apps/commerce-service/dist/main.js"]