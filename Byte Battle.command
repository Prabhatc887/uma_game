#!/bin/zsh
set -e
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
export BYTE_BATTLE_OPEN=1
printf '\n  BYTE BATTLE  /  UMA Arcade\n\n'
printf '  1   Host on this Wi-Fi or local network\n'
printf '  2   Host online with a temporary public Cloudflare link\n\n'
printf 'Choose 1 or 2 and press Return [1] '
read -r choice
case "$choice" in
  1|"") PORT=0 exec node server.js ;;
  2) exec node tunnel.js ;;
  *) printf 'No game started.\n' ;;
esac
