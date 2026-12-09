#!/usr/bin/env bash
# 설치본 실행 점검 (macOS): dmg 열기 → 앱 복사 → 임시 사용자 폴더로 실행 → 내장 서버가 200 + 앱 제목으로 답하는지 → 끄고 정리
# 하나라도 실패하면 0이 아닌 코드로 끝남. 사용: launch-check.sh <dmg> [결과 폴더]
set -euo pipefail
dmg=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
out=$(mkdir -p "${2:-launch-check}" && cd "${2:-launch-check}" && pwd)
title="임용 2차 AI 코치"
work=$(mktemp -d)
mnt="$work/mnt"
ud="$work/user-data"
app="$work/Imyong Coach.app"
pid=""

fail() { echo "✗ $*" >&2; exit 1; }
cleanup() {
  [ -n "$pid" ] && kill "$pid" 2>/dev/null || true
  pkill -f "$app" 2>/dev/null || true
  hdiutil detach "$mnt" -quiet 2>/dev/null || true
  cp "$ud/server.log" "$out/server.log" 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT

echo "· dmg 열기: $dmg"
hdiutil attach "$dmg" -nobrowse -readonly -mountpoint "$mnt" -quiet
cp -R "$mnt/Imyong Coach.app" "$work/"
hdiutil detach "$mnt" -quiet

echo "· 실행 (사용자 폴더 $ud)"
"$app/Contents/MacOS/Imyong Coach" --user-data-dir="$ud" >"$out/app.log" 2>&1 &
pid=$!

# 포트는 앱이 3210~3214 중 빈 곳을 고르고, 내장 서버 기록(server.log)에 적힘
port=""
for _ in $(seq 1 120); do
  kill -0 "$pid" 2>/dev/null || fail "앱이 바로 꺼졌어요 (app.log 확인)"
  port=$(grep -oE '127\.0\.0\.1:[0-9]+' "$ud/server.log" 2>/dev/null | head -1 | cut -d: -f2 || true)
  [ -n "$port" ] && [ "$(curl -s -o "$out/page.html" -w '%{http_code}' --max-time 3 "http://127.0.0.1:$port/" || true)" = 200 ] && break
  sleep 1
done
[ -f "$out/page.html" ] && grep -q "<title>$title</title>" "$out/page.html" || fail "120초 안에 http://127.0.0.1:${port:-?}/ 가 200 + '$title'로 답하지 않았어요"
echo "✓ http://127.0.0.1:$port/ → 200, <title>$title</title>"

sleep 3
screencapture -x "$out/window.png" 2>/dev/null || echo "· 화면 사진은 건너뜀 (화면 기록 권한 없음)"
kill "$pid"
for _ in $(seq 1 20); do kill -0 "$pid" 2>/dev/null || break; sleep 0.5; done
kill -0 "$pid" 2>/dev/null && fail "앱이 종료되지 않았어요"
pid=""
echo "✓ 실행 점검 통과"
