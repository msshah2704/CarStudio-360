ARG TOOLCHAIN=node:26.13.1-bookworm-slim
FROM ${TOOLCHAIN} AS deps
WORKDIR /studio
RUN if ! command -v pnpm > /dev/null; then npm install --global pnpm@10.24.0; fi
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/catalogue/package.json apps/catalogue/package.json
COPY apps/gateway/package.json apps/gateway/package.json
COPY apps/identity/package.json apps/identity/package.json
COPY apps/inventory/package.json apps/inventory/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/runtime/package.json packages/runtime/package.json
COPY packages/ui/package.json packages/ui/package.json
COPY packages/validation/package.json packages/validation/package.json
RUN pnpm install --frozen-lockfile --ignore-scripts --prefer-offline
FROM deps AS build
ARG SERVICE
COPY packages ./packages
COPY apps/${SERVICE} ./apps/${SERVICE}
ENV NEXT_TELEMETRY_DISABLED=1
ENV GATEWAY_URL=http://gateway:3100
RUN pnpm --filter @studio/${SERVICE} build
FROM node:26.13.1-bookworm-slim AS runtime
ARG SERVICE
ARG VERSION=local
ENV SERVICE=${SERVICE} VERSION=${VERSION} NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 BIND=0.0.0.0
WORKDIR /studio
COPY --from=build /studio/node_modules ./node_modules
COPY --from=build /studio/apps/${SERVICE} ./apps/${SERVICE}
COPY --from=build /studio/packages ./packages
COPY infrastructure/production/preflight.mjs ./infrastructure/production/preflight.mjs
USER node
CMD ["sh","-c","node infrastructure/production/preflight.mjs && cd apps/$SERVICE && if [ $SERVICE = web ]; then exec node ../../node_modules/next/dist/bin/next start -H 0.0.0.0; elif [ $SERVICE = worker ]; then exec node dist/apps/worker/main.js; else exec node dist/apps/$SERVICE/main.js; fi"]
