#!/bin/bash
# macOS 本地演示。重复启动时复用已运行的服务，只停止本窗口创建的进程。
set -eu
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
root="$(cd "$(dirname "$0")/material-studio" && pwd)"
address="http://127.0.0.1:3100"
python="$root/backend/.venv/bin/python"
api_pid=""
web_pid=""
finish_studio() {
  trap - EXIT INT TERM HUP
  for pid in "$web_pid" "$api_pid"; do
    if [ -n "$pid" ]; then kill -TERM "$pid" 2>/dev/null || true; fi
  done
}
trap finish_studio EXIT
trap 'exit 0' INT TERM HUP
studio_ready() {
  curl --noproxy '*' -fs --max-time 2 "$1/api/studio/catalog" | grep -q '"templates"'
}
check_port() {
  if lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null; then
    echo "端口 $1 正被其他服务使用，请确认后再启动。"
    exit 1
  fi
}
await_studio() {
  for n in {1..80}; do
    if studio_ready "$1"; then return; fi
    if ! kill -0 "$2" 2>/dev/null; then break; fi
    sleep .25
  done
  echo "启动失败，请查看上方的错误信息。"
  exit 1
}
if [ ! -x "$python" ] || ! command -v node >/dev/null || [ ! -e "$root/frontend/node_modules/next/dist/bin/next" ]; then
  echo "启动所需的依赖不完整，请按 README 中「在 macOS 上运行」的步骤安装后重试。"
  exit 1
fi
if ! studio_ready "http://127.0.0.1:8000"; then
  check_port 8000
  (cd "$root/backend" && exec "$python" -m uvicorn api_server:app --host 127.0.0.1 --port 8000 --log-level warning --no-access-log) &
  api_pid=$!
  await_studio "http://127.0.0.1:8000" "$api_pid"
fi
if ! studio_ready "$address"; then
  check_port 3100
  cd "$root/frontend"
  if [ ! -f .next/BUILD_ID ]; then npm run build -- --webpack; fi
  node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3100 &
  web_pid=$!
  await_studio "$address" "$web_pid"
fi
echo "AIGC 素材工厂已就绪，请访问 $address/"
if [ "$#" = 0 ]; then open "$address/"; fi
if [ -n "$web_pid$api_pid" ]; then
  echo "演示时请保留此窗口，结束后按 Control + C 停止本窗口启动的服务。"
  wait
fi
