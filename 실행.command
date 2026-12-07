#!/bin/bash
set -e
cd "$(dirname "$0")"
if [ ! -x .venv-headless/bin/python ]; then python3 -m venv .venv-headless; fi
.venv-headless/bin/python -m pip install -r requirements-headless.txt
.venv-headless/bin/python -m playwright install chromium
exec .venv-headless/bin/python headless_engine.py
