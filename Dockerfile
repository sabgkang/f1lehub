FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json LICENSE ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY public ./public
COPY setup ./setup
RUN mkdir -p /data && chown node:node /data
USER node
ENV NODE_ENV=production DATA_DIR=/data PORT=9000 HOST=0.0.0.0
EXPOSE 9000
CMD ["node", "src/server.js"]
