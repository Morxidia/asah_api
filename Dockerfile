FROM node:26-slim

WORKDIR /app

COPY package*.json ./
COPY prisma ./prisma
RUN npm ci

COPY prisma.config.ts tsconfig.json ./
COPY src ./src

ENV PORT=3010
EXPOSE 3010

CMD ["npm", "start"]
