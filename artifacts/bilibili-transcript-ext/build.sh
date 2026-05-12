#!/usr/bin/env bash
# Build script wrapper — delegates to build.js (requires Node.js)
set -e
cd "$(dirname "$0")"
node build.js
