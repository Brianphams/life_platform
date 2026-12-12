FROM node:22-alpine
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/package.json
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm ci
COPY packages/contracts packages/contracts
COPY apps/api apps/api
RUN npm run build -w @talentflow/contracts && npm run build -w @talentflow/api
ENV NODE_ENV=production
EXPOSE 3001
CMD ["npm", "run", "start", "-w", "@talentflow/api"]
