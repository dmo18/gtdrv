# Build context MUST be the repo root, because the server imports
# ../src/core/billing/catalog.js:
#   docker build -f server/Dockerfile -t purchase-server .
FROM node:22.23.5-slim
ENV NODE_ENV=production
WORKDIR /app
# No npm install: node built-ins only.
COPY --chown=node:node server/ ./server/
COPY --chown=node:node src/core/billing/catalog.js ./src/core/billing/catalog.js
USER node
WORKDIR /app/server
EXPOSE 8080
CMD ["node","index.js"]
