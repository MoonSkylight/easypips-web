#!/usr/bin/env sh
# One-command self-host: ./start.sh  (own server/VPS, no Render needed)
set -e
cd "$(dirname "$0")"
pip install -r requirements.txt
exec python api_pro.py
