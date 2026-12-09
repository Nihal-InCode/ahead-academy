#!/bin/sh
set -e

echo "=================================================="
echo "🚀 Ahead Academy Backend Starting..."
echo "Node: $(node -v)"
echo "Python: $(python3 --version 2>&1)"
echo "Port: ${PORT:-8080}"
echo "DB Path: ${ATTENDANCE_DB_PATH:-/app/attendance.db}"
echo "=================================================="

# Ensure persistent database directory exists with full read/write permissions
if [ -n "$ATTENDANCE_DB_PATH" ]; then
    DB_DIR=$(dirname "$ATTENDANCE_DB_PATH")
    if [ ! -d "$DB_DIR" ]; then
        echo "[Startup] Creating database directory: $DB_DIR"
        mkdir -p "$DB_DIR"
    fi
    chmod 777 "$DB_DIR" 2>/dev/null || true
    if [ -f "$ATTENDANCE_DB_PATH" ]; then
        chmod 666 "$ATTENDANCE_DB_PATH" 2>/dev/null || true
    fi
fi

# Ensure bundled db is writable
chmod 666 /app/attendance.db 2>/dev/null || true

node backend/server.js &
API_PID=$!

BOT_PID=""
if [ -n "${TELEGRAM_BOT_TOKEN:-}" ] && [ -n "${ADMIN_CHAT_ID:-}" ]; then
    node index.cjs &
    BOT_PID=$!
    echo "Telegram database backup bot started."
else
    echo "Telegram backup bot disabled. Set TELEGRAM_BOT_TOKEN and ADMIN_CHAT_ID to enable it."
fi

cleanup() {
    kill "$API_PID" 2>/dev/null || true
    if [ -n "$BOT_PID" ]; then
        kill "$BOT_PID" 2>/dev/null || true
    fi
    wait "$API_PID" 2>/dev/null || true
    if [ -n "$BOT_PID" ]; then
        wait "$BOT_PID" 2>/dev/null || true
    fi
}
trap cleanup INT TERM

while kill -0 "$API_PID" 2>/dev/null; do
    if [ -n "$BOT_PID" ] && ! kill -0 "$BOT_PID" 2>/dev/null; then
        echo "Telegram backup bot stopped unexpectedly. Restarting service."
        cleanup
        exit 1
    fi
    sleep 2
done

echo "Web API stopped unexpectedly. Stopping service."
cleanup
exit 1
