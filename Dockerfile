FROM node:26-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci
COPY prisma.config.ts tsconfig.json ./
COPY src ./src
COPY test*.mjs ./
EXPOSE 13010
CMD ["npm", "start"]
