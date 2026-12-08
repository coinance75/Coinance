# syntax=docker/dockerfile:1

# ==============================================================================
# Stage 1: Build Frontend (Vite) & Verify Backend TypeScript Startup (Node 24)
# ==============================================================================
FROM node:24-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

ARG VITE_SUPABASE_URL=""
ARG VITE_SUPABASE_ANON_KEY=""
ARG VITE_APK_DOWNLOAD_URL=""
ARG VITE_APK_VERSION=""
ARG VITE_PLAY_STORE_URL=""
ARG VITE_APP_STORE_URL=""

ENV VITE_SUPABASE_URL=${VITE_SUPABASE_URL} \
    VITE_SUPABASE_ANON_KEY=${VITE_SUPABASE_ANON_KEY} \
    VITE_APK_DOWNLOAD_URL=${VITE_APK_DOWNLOAD_URL} \
    VITE_APK_VERSION=${VITE_APK_VERSION} \
    VITE_PLAY_STORE_URL=${VITE_PLAY_STORE_URL} \
    VITE_APP_STORE_URL=${VITE_APP_STORE_URL}

RUN npm run build

# Verify backend TypeScript typecheck (if configured) and Node 24 native startup
RUN if [ -f tsconfig.backend.json ]; then npx tsc --noEmit -p tsconfig.backend.json; fi && \
    PORT=18080 HOST=127.0.0.1 NODE_ENV=production STATIC_DIR=/app/dist node backend/src/server.ts & \
    SERVER_PID=$!; \
    READY=0; \
    for i in $(seq 1 20); do \
      if node -e "fetch('http://127.0.0.1:18080/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"; then \
        READY=1; \
        break; \
      fi; \
      sleep 0.5; \
    done; \
    kill "$SERVER_PID" 2>/dev/null || true; \
    wait "$SERVER_PID" 2>/dev/null || true; \
    test "$READY" -eq 1

# ==============================================================================
# Stage 2: Minimal Non-Root Production Runtime (Node 24 Alpine)
# ==============================================================================
FROM node:24-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0 \
    STATIC_DIR=/app/dist

COPY --from=builder --chown=node:node /app/package.json ./package.json
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/public/downloads ./public/downloads
COPY --from=builder --chown=node:node /app/backend ./backend
COPY --from=builder --chown=node:node /app/infra/schema.sql ./infra/schema.sql

USER node

EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "backend/src/server.ts"]
