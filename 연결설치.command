#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
 # Use the ID of the extension actually loaded in Chrome.
ID="${1:-}"
if [[ ! "$ID" =~ ^[a-p]{32}$ ]]; then echo '사용법: bash 연결설치.command <Chrome 확장 프로그램 ID> · chrome://extensions/ 또는 관리 화면 설치 명령에서 ID 확인' >&2; exit 1; fi
if [ ! -x .venv-headless/bin/python ]; then python3 -m venv .venv-headless; fi
.venv-headless/bin/python -m pip install -r requirements-headless.txt
.venv-headless/bin/python -m playwright install chromium
.venv-headless/bin/python install_native.py "$ID"
