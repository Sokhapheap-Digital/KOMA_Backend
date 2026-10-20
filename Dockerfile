FROM node:20-alpine AS builder
WORKDIR /app

# Install dependencies
COPY package.json package-lock.json tsconfig.json ./
RUN npm install

# Copy source
COPY src ./src
COPY .env.example ./

# Build TypeScript
RUN npm run build

# Production image
FROM node:20-alpine
WORKDIR /app

# Copy built files
COPY --from=builder /app/dist ./dist
COPY package.json ./

# Install only production dependencies (no dev deps)
RUN npm install --omit=dev && npm cache clean --force

EXPOSE 8000
CMD ["node", "dist/index.js"]
