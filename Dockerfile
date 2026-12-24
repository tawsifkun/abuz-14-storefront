FROM node:26.15.1-bookworm-slim
ENV NODE_ENV=production ABUZ14_HOST=0.0.0.0
WORKDIR /app
COPY --chown=node:node package.json server.mjs catalog.json ./
COPY --chown=node:node lib ./lib
COPY --chown=node:node migrations ./migrations
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node tests ./tests
COPY --chown=node:node dist ./dist
COPY --chown=node:node assets ./assets
RUN node scripts/build.mjs && mkdir -p /var/lib/abuz14 && chown node:node /var/lib/abuz14
USER node
EXPOSE 10000
ENV PORT=10000 ABUZ14_DB=/var/lib/abuz14/shop.sqlite ABUZ14_BACKUPS=/var/lib/abuz14/backups
CMD ["node", "server.mjs"]
