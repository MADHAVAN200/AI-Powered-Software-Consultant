FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
RUN npm_config_nodedir=/usr/local npm_config_build_from_source=true npm ci --foreground-scripts && node -e "require('sqlite3')"
COPY . .
RUN npm run build
RUN npm prune --omit=dev

FROM node:24-bookworm-slim
ENV NODE_ENV=production PORT=8080 HOST=0.0.0.0 APP_ROOT=/app
WORKDIR /app
COPY --from=build --chown=node:node /app/.output ./.output
# SQLite is a native dependency; retain the Linux-built module at runtime.
COPY --from=build --chown=node:node /app/node_modules ./node_modules
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 8080
CMD ["node", ".output/server/index.mjs"]
