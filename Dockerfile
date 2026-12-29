FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
RUN npm ci --ignore-scripts
COPY src ./src
RUN npm run build
FROM node:22-bookworm-slim
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules/three/build ./node_modules/three/build
COPY --from=build /app/node_modules/three/examples/jsm ./node_modules/three/examples/jsm
COPY examples ./examples
ENV NODE_ENV=production YTRA_BIND_HOST=0.0.0.0 YTRA_GALLERY_PORT=4173
EXPOSE 4173
USER node
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD node -e "fetch('http://127.0.0.1:4173/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","examples/serve-gallery.mjs"]
