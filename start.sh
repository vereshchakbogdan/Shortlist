#!/bin/sh
# Hosts mount the data disk as root. Take it over, then run the app as an ordinary user.
set -e
if [ "$(id -u)" = 0 ]; then
  data="${RAILWAY_VOLUME_MOUNT_PATH:-$DATA_DIR}"
  mkdir -p "$data"
  chown -R node:node "$data"
  exec setpriv --reuid=node --regid=node --init-groups node server/index.ts
fi
exec node server/index.ts
