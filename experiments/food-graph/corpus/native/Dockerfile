# Match the native driver to the archive format. Keep Explorer's own UI.
FROM ghcr.io/ladybugdb/explorer@sha256:a30468bde88833671f3c2b9ea1ac7d7012cc6c98f243a7746257bb62f884c9c3
USER root
RUN npm install --prefix /tmp/driver --ignore-scripts --no-audit --no-fund @ladybugdb/core@0.23.1 \
    && cp /tmp/driver/node_modules/@ladybugdb/core-linux-$(node -p process.arch)/lbugjs.node /tmp/driver/node_modules/@ladybugdb/core/ \
    && cp -R /tmp/driver/node_modules/@ladybugdb/core/. /home/node/app/node_modules/@ladybugdb/core/ \
    && node -e "require('node:assert').strictEqual(require('@ladybugdb/core').VERSION, '0.23.1')" \
    && rm -rf /tmp/driver
USER node
COPY --chown=node:node food-query.mjs src/food-query.mjs
COPY configure.cjs ./
RUN node configure.cjs && NODE_OPTIONS=--max-old-space-size=4096 npm run build
