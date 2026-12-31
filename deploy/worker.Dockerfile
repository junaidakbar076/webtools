FROM node:20-alpine
WORKDIR /app
COPY worker/server.mjs ./worker/server.mjs
RUN npm install --omit=dev --no-save ws@8.18.0
EXPOSE 8787
CMD ["node", "worker/server.mjs"]
