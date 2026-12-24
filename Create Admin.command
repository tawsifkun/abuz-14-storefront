#!/bin/zsh
cd "${0:A:h}"
SHOP_NODE="$(command -v node)"
"$SHOP_NODE" --env-file-if-exists=.env scripts/create-admin.mjs
read -k 1 '?Press any key to close...'
