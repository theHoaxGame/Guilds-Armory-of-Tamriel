FROM node:24-alpine

WORKDIR /app

COPY server.js server.test.js style.css README.md COMMUNITY_GUIDELINES.md PROJECT_OVERVIEW.md ./
COPY public ./public

ENV HOST=0.0.0.0
ENV PORT=3000

RUN mkdir -p /data && chown -R node:node /app /data

USER node
EXPOSE 3000
VOLUME ["/data"]

CMD ["node", "server.js"]
