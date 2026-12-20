FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production

FROM base AS build
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --omit=dev --no-fund --no-audit && ./node_modules/.bin/prisma generate

FROM base AS runtime
COPY --from=build /app/node_modules ./node_modules
COPY package.json server.js ./
COPY src ./src
USER node
EXPOSE 3000
CMD ["node","server.js"]
