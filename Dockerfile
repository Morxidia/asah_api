FROM node:26-slim

WORKDIR /app

COPY package*.json ./
COPY prisma ./prisma
RUN npm ci

COPY prisma.config.ts tsconfig.json ./
COPY src ./src

ENV PORT=8888
EXPOSE 8888

CMD ["npm", "start"]
