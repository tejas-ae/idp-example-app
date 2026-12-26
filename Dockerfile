# The digest fixes the base image, so a commit always builds from the same one.
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
WORKDIR /app
# The lock file fixes every package as well. None of them may run a program while it is installed.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY server.mjs .
# The platform starts every app as this user anyway. Here it is the same on your machine.
USER 10001:10001
EXPOSE 8080
CMD ["node", "server.mjs"]
