#!/bin/bash
# Выкладка android-приложения: собрать подписанный релиз и положить его на сервер рядом
# с загрузками (/opt/sport/uploads/app), откуда его раздаёт бэкенд (/api/v1/app/android).
#
# Отдельно от deploy.sh: двоичным файлам не место в git, а deploy.sh ходит через git.
# Бэкенд с ручкой версии должен быть выкачен раньше — иначе раздавать APK некому.
#
#   ./publish.sh                     — выложить; minVersionCode остаётся прежним
#   MIN_VERSION_CODE=3 ./publish.sh  — заодно потребовать обновления от версий ниже 3
#
# Перед выкладкой поднимите versionCode и versionName в app/build.gradle.kts: по versionCode
# установленные копии узнают, что вышла новая версия.
set -euo pipefail
cd "$(dirname "$0")"

SERVER="${SERVER:-hetzner}"
REMOTE_DIR="${REMOTE_DIR:-/opt/sport/uploads/app}"
SITE="${SITE:-https://sport-app.duckdns.org}"

echo ">> Собираю релиз..."
./gradlew -q assembleRelease

APK=app/build/outputs/apk/release/app-release.apk
META=app/build/outputs/apk/release/output-metadata.json
if [ ! -f "$APK" ]; then
  echo "Нет $APK: релиз собран без подписи. Ключ настраивается в ~/.gradle/gradle.properties (README)." >&2
  exit 1
fi

read -r CODE NAME < <(python3 -c "import json; e=json.load(open('$META'))['elements'][0]; print(e['versionCode'], e['versionName'])")
FILE="sportapp-$NAME.apk"

CURRENT=$(ssh "$SERVER" "cat $REMOTE_DIR/android.json 2>/dev/null || echo '{}'")
read -r CURRENT_CODE CURRENT_MIN < <(echo "$CURRENT" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d.get('versionCode', 0), d.get('minVersionCode', 0))")

# Та же версия второй раз — почти всегда забытый versionCode: установленные копии её не заметят.
if [ "$CODE" -le "$CURRENT_CODE" ] && [ -z "${FORCE:-}" ]; then
  echo "На сервере уже versionCode $CURRENT_CODE, а собран $CODE. Поднимите versionCode в app/build.gradle.kts (или FORCE=1)." >&2
  exit 1
fi
MIN="${MIN_VERSION_CODE:-$CURRENT_MIN}"

echo ">> Выкладываю $FILE (versionCode $CODE, minVersionCode $MIN)..."
ssh "$SERVER" "mkdir -p $REMOTE_DIR"
scp -q "$APK" "$SERVER:$REMOTE_DIR/$FILE.part"
# Сначала файл, потом описание: пока новый APK не лёг целиком, ручка версии отдаёт прежний.
ssh "$SERVER" "mv $REMOTE_DIR/$FILE.part $REMOTE_DIR/$FILE && \
  echo '{\"versionCode\":$CODE,\"versionName\":\"$NAME\",\"minVersionCode\":$MIN,\"file\":\"$FILE\"}' > $REMOTE_DIR/android.json.part && \
  mv $REMOTE_DIR/android.json.part $REMOTE_DIR/android.json"

echo ">> Что теперь отдаёт сайт:"
curl -fsS "$SITE/api/v1/app/android"
echo
