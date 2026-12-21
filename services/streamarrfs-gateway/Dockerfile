FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8787
COPY --chown=node:node server.mjs server.mjs
USER node
EXPOSE 8787
CMD ["node", "server.mjs"]
