# Lokshala LMS — Microservices Platform

Re-architecture of the Laravel 13 **Lokshala** LMS (`C:\xampp\htdocs\lms` — 41 models, 29 canonical RBAC permissions) as independent NestJS microservices + a modern Angular 21 LTS SPA.

## Stack
- **Frontend:** Angular 21 LTS (standalone components, Signals, strict TypeScript), Tailwind CSS v4
- **Backend:** 6 independent NestJS 12 apps (`api-gateway` + 5 domain microservices) following SOLID ports & adapters
- **ORM & Storage:** Prisma ORM 6 with **database-per-service** PostgreSQL 18 isolation (`lms_auth`, `lms_course`, `lms_learning`, `lms_commerce`, `lms_engagement`)
- **Service Communication:** gRPC (`packages/contracts/proto/*.proto`) for synchronous internal calls + RabbitMQ (`lms.events` topic exchange with per-queue DLQs) for asynchronous domain events
- **Caching & Security:** Redis 7 (rate limiting, stateful device session cache, RBAC cache, OAuth PKCE `state` & single-use exchange codes), `scrypt` password hashing, rotating refresh tokens, Google & Meta (Facebook) OAuth 2.0 (PKCE S256), SHA-256 scoped REST API v1 tokens (`id|secret`), security headers middleware

## Workspace Layout
```text
apps/
  api-gateway/          # HTTP :3000 — REST v1, Swagger (/api/docs), guards, rate limiter
  auth-service/         # gRPC :50051 — DB: lms_auth (Phase 1 COMPLETE)
  course-service/       # gRPC :50052 — DB: lms_course (Schema + gRPC/RMQ scaffold)
  learning-service/     # gRPC :50053 — DB: lms_learning (Schema + gRPC/RMQ scaffold)
  commerce-service/     # gRPC :50054 — DB: lms_commerce (Schema + gRPC/RMQ scaffold)
  engagement-service/   # gRPC :50055 — DB: lms_engagement (Schema + gRPC/RMQ scaffold)
  web/                  # Angular 21 LTS SPA :4200
packages/
  contracts/            # .proto definitions, TS DTOs, 29 RBAC permissions, RabbitMQ events
  common/               # SOLID ports, Redis/RabbitMQ/scrypt adapters, errors, security headers
scripts/
  init-databases.sql    # Creates all 5 isolated PostgreSQL databases
docker-compose.yml      # Postgres 18, Redis 7, RabbitMQ 3.13 (+ optional `services` profile)
```

## Quick Start (Local Development)

1. **Copy environment template and update PostgreSQL credentials (and optional Google/Meta OAuth keys):**
   ```powershell
   Copy-Item .env.example .env
   ```
2. **Start infrastructure:**
   - With Docker Desktop running:
     ```powershell
     pnpm infra:up
     ```
   - Or if using your locally installed PostgreSQL 18 service, create the 5 databases once (and still run Redis + RabbitMQ via `docker compose up -d redis rabbitmq`):
     ```powershell
     psql -U postgres -f scripts/init-databases.sql
     ```
3. **Install dependencies, generate Prisma clients, push schemas, and seed RBAC + Super Admin:**
   ```powershell
   pnpm install
   pnpm build:packages
   pnpm prisma:generate
   pnpm prisma:push
   pnpm prisma:seed
   ```
   *(Default seeded admin comes from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` in `.env`.)*
4. **Run Phase 1 stack (`auth-service`, `api-gateway`, `web`):**
   ```powershell
   pnpm dev:phase1
   ```
   Or start all 6 backend microservices together:
   ```powershell
   pnpm dev:all-backend
   ```
5. **URLs:**
   - Angular UI: http://localhost:4200
   - REST API Gateway: http://localhost:3000/api/v1
   - Health Mesh Probe: http://localhost:3000/api/v1/health
   - Swagger API Docs: http://localhost:3000/api/docs
   - RabbitMQ Management UI: http://localhost:15672 (`guest` / `guest`)

## Google & Meta OAuth 2.0 Setup
- **Google:** Add callback URI `http://localhost:3000/api/v1/auth/google/callback`, then set `GOOGLE_OAUTH_ENABLED=true`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET` in `.env`.
- **Meta (Facebook):** Add callback URI `http://localhost:3000/api/v1/auth/meta/callback`, enable `public_profile` and `email` scopes, then set `META_OAUTH_ENABLED=true`, `META_APP_ID`, and `META_APP_SECRET` in `.env`.
- Redis must be running when initiating OAuth sign-in because PKCE `code_verifier`, CSRF `state`, and the 60-second single-use SPA exchange code are stored in Redis.
