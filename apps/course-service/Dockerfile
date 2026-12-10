FROM node:22-alpine AS builder
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps/course-service ./apps/course-service
RUN pnpm install --filter @lokshala/course-service... --no-frozen-lockfile
RUN pnpm --filter @lokshala/contracts --filter @lokshala/common run build
RUN pnpm --filter @lokshala/course-service run prisma:generate
RUN pnpm --filter @lokshala/course-service run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
COPY --from=builder /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/course-service/package.json ./apps/course-service/package.json
COPY --from=builder /app/apps/course-service/dist ./apps/course-service/dist
COPY --from=builder /app/apps/course-service/generated ./apps/course-service/generated
RUN pnpm install --filter @lokshala/course-service... --prod --no-frozen-lockfile
EXPOSE 50052
CMD ["node", "apps/course-service/dist/main.js"]