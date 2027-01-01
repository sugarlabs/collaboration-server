FROM node:22-alpine

WORKDIR /usr/src/collaboration-server

COPY package*.json ./

RUN npm ci --omit=dev

COPY . .

EXPOSE 8080

CMD ["node", "server.js"]
