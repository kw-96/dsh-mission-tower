#!/usr/bin/env bash
# Install dsh-mission-tower into the isolated 32197 DSH web instance.
# Never touches a desktop profile. Run on the test machine after copying this
# repository tree to $ROOT/mission-tower-plugin.
set -euo pipefail

ROOT="${DSH_RC_ROOT:-$HOME/dsh-rc-workhub}"
PLUGIN_SRC="${MT_PLUGIN_SRC:-$ROOT/mission-tower-plugin}"
NODE="$ROOT/node/bin/node"
DSH_BIN="$ROOT/app/node_modules/@deepseek-ai/dsh/lib/bin.js"
PNPM="$ROOT/tools/node_modules/.bin/pnpm"
HOME_DIR="$ROOT/home"
PROFILE="$HOME_DIR/profiles/web"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$ROOT/backups/mission-tower-$STAMP"

log() { printf '[mission-tower-deploy] %s\n' "$*"; }
die() { printf '[mission-tower-deploy] error: %s\n' "$*" >&2; exit 1; }

[ -f "$PLUGIN_SRC/package.json" ] || die "找不到插件源码：$PLUGIN_SRC"
[ -x "$NODE" ] || die "找不到隔离 Node：$NODE"
[ -f "$DSH_BIN" ] || die "找不到隔离 DSH：$DSH_BIN"
[ -d "$PROFILE" ] || die "找不到隔离 web profile：$PROFILE（拒绝操作桌面实例）"

mkdir -p "$ROOT/logs"
mkdir -p "$BACKUP"
for f in package.json pnpm-lock.yaml cordis.patch.yml cordis.yml; do
  [ -f "$PROFILE/$f" ] && cp -p "$PROFILE/$f" "$BACKUP/profile-$f"
done
[ -f "$HOME_DIR/cordis.patch.yml" ] && cp -p "$HOME_DIR/cordis.patch.yml" "$BACKUP/home-cordis.patch.yml" || true
log "已备份 profile 配置到 $BACKUP"
INSTALLED="$PROFILE/node_modules/dsh-mission-tower"
if [ -d "$INSTALLED" ]; then cp -a "$INSTALLED" "$BACKUP/installed"; fi

restore_on_error() {
  code=$?
  if [ "$code" -ne 0 ] && [ "${RESTORE_ACTIVE:-0}" = "1" ]; then
    RESTORE_ACTIVE=0
    log "部署失败，正在恢复备份并重启旧版本"
    for f in package.json pnpm-lock.yaml cordis.patch.yml cordis.yml; do
      if [ -f "$BACKUP/profile-$f" ]; then cp -p "$BACKUP/profile-$f" "$PROFILE/$f" || true; fi
    done
    if [ -d "$BACKUP/installed" ]; then rm -rf "$INSTALLED" && cp -a "$BACKUP/installed" "$INSTALLED"; fi
    find_rc=""
    for candidate in "$ROOT/install-dsh-rc.sh" "$HOME/install-dsh-rc.sh" "$(dirname "$ROOT")/install-dsh-rc.sh"; do
      if [ -x "$candidate" ]; then find_rc="$candidate"; break; fi
    done
    if [ -n "$find_rc" ]; then
      DSH_HOME="$HOME_DIR" PATH="$ROOT/node/bin:$ROOT/tools/node_modules/.bin:$PATH" DSH_VERSION="$("$NODE" -e "process.stdout.write(require('$ROOT/app/node_modules/@deepseek-ai/dsh/package.json').version)")" "$find_rc" restart >>"$LOG" 2>&1 || true
    fi
  fi
  exit $code
}
RESTORE_ACTIVE=1
trap restore_on_error EXIT

export DSH_HOME="$HOME_DIR"
export PATH="$ROOT/node/bin:$ROOT/tools/node_modules/.bin:$PATH"
log "安装插件到隔离 web profile（file:$PLUGIN_SRC）"
LOG="$ROOT/logs/mission-tower-install.log"
if ! "$NODE" "$DSH_BIN" plugin --profile web add "file:$PLUGIN_SRC" >>"$LOG" 2>&1; then
  log "dsh plugin add 失败，尝试 pnpm fallback（日志：$LOG）"
  ( cd "$PROFILE" && PATH="$ROOT/node/bin:$ROOT/tools/node_modules/.bin:$PATH" npm_config_cache="$ROOT/npm-cache" "$PNPM" add "file:$PLUGIN_SRC" >>"$LOG" 2>&1 ) || die "插件安装失败"
fi

# pnpm treats an unchanged "file:" dependency spec as up to date and may leave
# the previous snapshot in node_modules. Refresh the installed copy from this
# exact source tree so a redeploy never runs stale code.
[ "$PLUGIN_SRC" != "$INSTALLED" ] || die "插件源码目录与安装目录相同，拒绝覆盖"
rm -rf "$INSTALLED"
mkdir -p "$INSTALLED"
for item in index.js client.js cordis.patch.yml icon.svg package.json README.md LICENSE src locale docs scripts; do
  if [ -e "$PLUGIN_SRC/$item" ]; then cp -a "$PLUGIN_SRC/$item" "$INSTALLED/"; fi
done
log "已同步最新插件副本到 $INSTALLED"

# Ensure the bundle is selected without touching other plugins (e.g. dsh-workhub).
"$NODE" -e '
  const fs = require("node:fs");
  const file = process.argv[1];
  const pkg = JSON.parse(fs.readFileSync(file, "utf8"));
  pkg.dsh = pkg.dsh || {}; pkg.dsh.profile = pkg.dsh.profile || {};
  const bundles = pkg.dsh.profile.bundles = pkg.dsh.profile.bundles || [];
  if (!bundles.includes("dsh-mission-tower")) { bundles.push("dsh-mission-tower"); fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n"); console.log("added dsh-mission-tower bundle"); }
' "$PROFILE/package.json"

# Zero-config: Mission Tower auto-detects Node/DSH, stateDir, Worker home and a free
# loopback probe port. Remove the old marked config block from previous deployments
# so nothing needs manual YAML; unrelated profile settings stay untouched.
"$NODE" -e '
  const fs = require("node:fs");
  const root = process.argv[1];
  const file = root + "/home/profiles/web/cordis.patch.yml";
  if (!fs.existsSync(file)) process.exit(0);
  let text = fs.readFileSync(file, "utf8");
  const start = "# >>> dsh-mission-tower test config >>>", end = "# <<< dsh-mission-tower test config <<<";
  const escapedStart = start.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapedEnd = end.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const next = text.replace(new RegExp("\\n?" + escapedStart + "[\\s\\S]*?" + escapedEnd + "\\n?", "g"), "\n").trimEnd() + "\n";
  if (next !== text) { fs.writeFileSync(file, next.trim() ? next : "[]\n"); console.log("zero-config: removed old mission-tower config block"); }
' "$ROOT"
log "零配置模式：无需手写 Mission Tower YAML，自动检测 DSH/Node/目录与可用探针端口"

RC_SCRIPT=""
for candidate in "$ROOT/install-dsh-rc.sh" "$HOME/install-dsh-rc.sh" "$(dirname "$ROOT")/install-dsh-rc.sh"; do
  if [ -x "$candidate" ]; then RC_SCRIPT="$candidate"; break; fi
done
if [ -n "$RC_SCRIPT" ]; then
  log "重启隔离 DSH 实例（不修改其他 profile）"
  STAMP_FILE="$ROOT/logs/.mission-tower-deploy-stamp"
  touch "$STAMP_FILE"
  DSH_VERSION="$("$NODE" -e "process.stdout.write(require('$ROOT/app/node_modules/@deepseek-ai/dsh/package.json').version)")" "$RC_SCRIPT" restart
  HEALTHY=0
  for _ in $(seq 1 30); do
    if [ -f "$ROOT/logs/web.log" ] && [ "$ROOT/logs/web.log" -nt "$STAMP_FILE" ] && grep -q 'dsh web: listening' "$ROOT/logs/web.log"; then HEALTHY=1; break; fi
    sleep 1
  done
  [ "$HEALTHY" = "1" ] || die "重启后未观察到新的 DSH listening 日志"
  rm -f "$STAMP_FILE"
else
  die "未找到隔离实例的 install-dsh-rc.sh；请手动重启隔离 web 实例"
fi

log "部署完成；访问地址（启动 token 仅保存在权限受控的日志中）："
grep -o 'http://[^ ]*' "$ROOT/logs/web.log" | tail -1 | sed 's/?token=.*//' || true
log "日志：$ROOT/logs/web.log"
RESTORE_ACTIVE=0
