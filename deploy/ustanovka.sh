#!/bin/sh
# Ставит бота расходов на Ubuntu x86-64 и включает автообновление. Повторный запуск безопасен: ключи и записи сохраняются.
#   curl -fsSL https://raw.githubusercontent.com/haykdoc/Kto_komy_skolko/main/deploy/ustanovka.sh | sh
main(){
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
[ "$(id -u)" = 0 ] || { echo "Войдите как root и повторите."; exit 1; }
V=v24.24.0; S=e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17
G=${G:-https://raw.githubusercontent.com/haykdoc/Kto_komy_skolko/main/deploy}
T=$(mktemp -d) || exit 1; trap 'rm -rf "$T"' EXIT
get(){ curl -fsSL --retry 5 --retry-all-errors --retry-delay 3 -o "$T/$1" "$2" || { echo "Не скачалось: $2. Повторите команду."; exit 1; }; }
for f in bot bot.service obnovit obnovlenie.service obnovlenie.timer; do get $f "$G/$f"; done
if ! [ -x /opt/node/bin/node ]; then
  get node.tar.xz https://nodejs.org/dist/$V/node-$V-linux-x64.tar.xz
  echo "$S  $T/node.tar.xz" | sha256sum -c >/dev/null || { echo "Node скачался с ошибкой. Повторите команду."; exit 1; }
  mkdir -p /opt/node && tar xJf "$T/node.tar.xz" -C /opt/node --strip-components=1 || exit 1
fi
id raschet >/dev/null 2>&1 || useradd -r -s /usr/sbin/nologin raschet
install -m 755 "$T/bot" /usr/local/bin/bot
install -m 755 "$T/obnovit" /usr/local/sbin/bot-obnovit
install -m 644 "$T/bot.service" /etc/systemd/system/bot-rashody.service
install -m 644 "$T/obnovlenie.service" /etc/systemd/system/bot-obnovlenie.service
install -m 644 "$T/obnovlenie.timer" /etc/systemd/system/bot-obnovlenie.timer
systemctl daemon-reload
systemctl enable -q bot-obnovlenie.timer
echo "Ставлю бота, это около минуты..."
rm -f /var/lib/bot-obnovlenie/etag
systemctl start bot-obnovlenie
systemctl start bot-obnovlenie.timer
v=$(cut -c1-7 /opt/bot-rashody/VERSION 2>/dev/null)
if [ -z "$v" ]; then echo "Установка не удалась. Пришлите снимок:"; journalctl -u bot-obnovlenie -n 15 --no-pager -o cat; exit 1; fi
echo "Готово, версия $v. Дальше бот обновляется сам."
grep -q '^TELEGRAM_TOKEN=.' /etc/bot-rashody.env 2>/dev/null || echo "Теперь введите: bot"
}
main
