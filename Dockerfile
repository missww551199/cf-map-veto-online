# CF MAP VETO ONLINE · zero-dependency Node server
FROM node:22-alpine

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

WORKDIR /app

# Runtime files only (no npm install needed: the server uses Node built-ins)
COPY package.json ./
COPY server.mjs game-rules.mjs ./
COPY index.html styles.css app.js maps.js ./
COPY assets ./assets

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT}/healthz >/dev/null 2>&1 || exit 1

CMD ["node", "server.mjs"]
