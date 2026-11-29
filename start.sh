#!/usr/bin/env bash
# Serve DevOps Quest at http://localhost:8572
cd "$(dirname "$0")" && python3 build.py && echo "Open http://localhost:8572" && python3 -m http.server 8572 --directory _site
