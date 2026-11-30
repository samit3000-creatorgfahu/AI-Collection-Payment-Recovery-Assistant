#!/bin/sh
set -eu

base="$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)"
url='http://127.0.0.1:5173/'

if [ ! -f "$base/dist/index.html" ]; then
  printf '%s\n' 'לא נמצאה גרסה מוכנה. יש להריץ npm ci ואז npm run build.'
  exit 1
fi

if curl --fail --silent "$url" | grep -q '<title>Vicarius | מחלקת פיננסים</title>'; then
  open "$url"
  exit 0
fi

if ! command -v python3 >/dev/null; then
  printf '%s\n' 'Python 3 נדרש להפעלה המהירה. ניתן להפעיל גם באמצעות npm ci ואז npm run dev.'
  exit 1
fi

python3 -m http.server --bind 127.0.0.1 --directory "$base/dist" 5173 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
trap 'exit 130' INT TERM

i=0
while [ "$i" -lt 25 ]; do
  if ! kill -0 "$server" 2>/dev/null; then
    printf '%s\n' 'שרת Vicarius לא עלה. בדקו שפורט 5173 פנוי.'
    exit 1
  fi
  if curl --fail --silent "$url" | grep -q '<title>Vicarius | מחלקת פיננסים</title>'; then
    open "$url"
    printf '%s\n' "Vicarius זמין בכתובת $url" 'לסיום ההפעלה לחצו Ctrl+C.'
    wait "$server"
    exit 0
  fi
  sleep 0.2
  i=$((i + 1))
done
printf '%s\n' 'שרת Vicarius לא הגיב בזמן.'
exit 1
