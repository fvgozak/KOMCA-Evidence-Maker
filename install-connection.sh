#!/bin/sh
set -eu
cd "$(dirname "$0")"
ID="${1:-}"
case "$ID" in
  *[!a-p]*|'') echo 'Usage: sh install-connection.sh <32-character Chrome extension ID>' >&2; exit 1 ;;
esac
if [ "${#ID}" -ne 32 ]; then echo 'Chrome extension ID must be 32 characters.' >&2; exit 1; fi
if [ ! -x .venv-headless/bin/python ]; then python3 -m venv .venv-headless; fi
.venv-headless/bin/python -m pip install -r requirements-headless.txt
.venv-headless/bin/python -m playwright install chromium
.venv-headless/bin/python install_native.py "$ID"
