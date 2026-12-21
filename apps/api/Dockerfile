FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY packages/contracts/package.json packages/contracts/

FROM dependencies AS build
RUN npm ci --workspace @relay/api --workspace @relay/contracts --include-workspace-root
COPY tsconfig.base.json ./
COPY apps/api/tsconfig.json apps/api/
COPY apps/api/src apps/api/src
COPY packages/contracts/tsconfig.json packages/contracts/
COPY packages/contracts/src packages/contracts/src
RUN npm run build -w @relay/contracts && npm run build -w @relay/api

FROM dependencies AS production-dependencies
RUN npm ci --workspace @relay/api --workspace @relay/contracts --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production RELAY_DATA_DIR=/data PORT=3000
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY --from=production-dependencies /app/apps/api ./apps/api
COPY --from=production-dependencies /app/packages/contracts ./packages/contracts
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/packages/contracts/dist ./packages/contracts/dist
RUN mkdir /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3000
CMD ["node", "apps/api/dist/main.js"]
