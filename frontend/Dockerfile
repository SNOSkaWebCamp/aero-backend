FROM node:22-alpine

WORKDIR /app

ENV CI=true

RUN npm install -g pnpm

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

RUN pnpm install --frozen-lockfile --config.node-linker=hoisted

COPY . .

RUN chown -R node:node /app

USER node

EXPOSE 5173

CMD ["pnpm", "run", "dev", "--host"]
