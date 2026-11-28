FROM node:24-alpine
WORKDIR /app
COPY . .
ENV NODE_ENV=production PORT=8099 HOST=0.0.0.0 DATA_DIR=/data
CMD ["node", "server.mjs"]
