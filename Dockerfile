FROM node:24-slim
WORKDIR /app
COPY package.json ./
COPY src ./src
RUN mkdir data && chown node data
USER node
CMD ["node","--no-warnings","src/index.js"]
