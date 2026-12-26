#!/usr/bin/env zsh
if [[ -f "$HOME/.lzshrc" ]]; then
  . "$HOME/.lzshrc"
fi
set -euo pipefail

appimage_dir="$HOME/Applications"
setopt nullglob
appimages=("$appimage_dir"/OpenBot-*.AppImage)

if ((${#appimages} == 0)); then
  printf 'OpenBot AppImage not found in %s\n' "$appimage_dir" >&2
  exit 1
fi

latest_appimage=$(printf '%s\n' "${appimages[@]}" | sort -V | tail -n 1)
exec "$latest_appimage" "$@"
