#!/bin/sh
set -eu

scenario=/src/smoke/scenarios/${1:-basic}.txt
out=/out/$(date +%Y%m%d-%H%M%S)-gnome${2:-51}-${1:-basic}
mkdir -p "$out"
echo "artifacts: smoke/out/${out#/out/}"
uuid=search-light@icedman.github.com
driver=smoke-driver@search-light.test
ext_dir=$HOME/.local/share/gnome-shell/extensions

mkdir -p "$ext_dir/$uuid" "$ext_dir/$driver"
tar -C /src --exclude=.git --exclude=.review --exclude=smoke -cf - . | tar -C "$ext_dir/$uuid" -xf -
glib-compile-schemas "$ext_dir/$uuid/schemas"
cp /src/smoke/driver/* "$ext_dir/$driver/"
mkdir -p "$HOME/.local/share/applications"
cp /src/smoke/apps/* "$HOME/.local/share/applications/"

export XDG_RUNTIME_DIR=/tmp/xdg
mkdir -m 700 -p "$XDG_RUNTIME_DIR"
dbus-daemon --session --fork --address=unix:path=/tmp/system_bus
export DBUS_SYSTEM_BUS_ADDRESS=unix:path=/tmp/system_bus
export SMOKE_OUT=$out SMOKE_SCENARIO=$scenario
monitors=$(sed -n '1s/^# monitors: //p' "$scenario")
monitor_args=$(for i in $(seq "${monitors:-1}"); do printf ' --virtual-monitor 1280x800'; done)

status=0
dbus-run-session -- sh -c "
  gsettings set org.gnome.shell enabled-extensions \"['$driver', '$uuid']\"
  gsettings set org.gnome.desktop.peripherals.keyboard repeat false
  gsettings set org.gnome.desktop.interface enable-hot-corners false
  exec timeout 60 gnome-shell --headless --wayland --no-x11$monitor_args
" > "$out/shell.log" 2>&1 || status=$?

errors=$(grep -nE "extensions/$uuid/|non-existent keybinding \"external-grab|Unable to grab accelerator|convert command is deprecated" "$out/shell.log" || true)

if [ ! -f "$out/result.json" ]; then
  echo "FAIL: no result, gnome-shell exited with status $status"
  grep -nE 'JS ERROR|CRITICAL|dumped|Error|abort' "$out/shell.log" | tail -20
  exit 1
fi

jq -r '.steps[] | "\(if .ok then "ok  " else "FAIL" end) \(.step)\(if .ok then "" else "\n     \(.detail)" end)"' "$out/result.json"

if [ -n "$errors" ]; then
  echo "FAIL: shell log mentions the extension:"
  echo "$errors" | head -20
  exit 1
fi
jq -e .ok "$out/result.json" > /dev/null
