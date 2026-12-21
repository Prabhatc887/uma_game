#!/bin/zsh
set -e
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
export BYTE_BATTLE_OPEN=1
exec node tunnel.js
