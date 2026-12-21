FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070 AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production

FROM base AS build
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --omit=dev --no-fund --no-audit && ./node_modules/.bin/prisma generate

FROM base AS runtime
COPY --from=build /app/node_modules ./node_modules
COPY package.json server.js local.mjs ./
COPY prisma ./prisma
COPY src ./src
USER node
EXPOSE 3000
CMD ["node","server.js"]
