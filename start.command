#!/bin/zsh
cd "${0:A:h}"
SHOP_NODE="$(command -v node)"
if [[ -z "$SHOP_NODE" ]]; then
  print 'Node.js 24.13 or newer is needed to run this shop.'
  read -k 1 '?Press any key to close...'
  exit 1
fi
"$SHOP_NODE" --env-file-if-exists=.env server.mjs
