#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

export PORT="${PORT:-3000}"
export NODE_ENV="production"

echo "=================================================="
echo "  Kast-Pack v1.0.0 — Minecraft Modpack Manager"
echo "=================================================="
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo "[Ошибка] Node.js не найден в системе."
  echo "Установите Node.js LTS (v20 или v22): https://nodejs.org/"
  exit 1
fi

if [ ! -f "node_modules/express/package.json" ]; then
  echo "[1/2] Установка зависимостей (только при первом запуске)..."
  npm install
fi

if [ ! -f "dist/index.html" ] || [ ! -f "dist-server/server.mjs" ]; then
  echo "[2/2] Сборка Kast-Pack для локального запуска..."
  npm run build:portable
fi

echo "Сервер запускается на http://localhost:${PORT}"
echo "Нажмите Ctrl+C для остановки."
echo ""

(
  for _ in $(seq 1 40); do
    if curl -sf "http://127.0.0.1:${PORT}/api/capabilities" >/dev/null 2>&1; then
      if command -v xdg-open >/dev/null 2>&1; then
        xdg-open "http://localhost:${PORT}" >/dev/null 2>&1 || true
      elif command -v open >/dev/null 2>&1; then
        open "http://localhost:${PORT}" >/dev/null 2>&1 || true
      fi
      break
    fi
    sleep 0.5
  done
) &

exec node dist-server/server.mjs
