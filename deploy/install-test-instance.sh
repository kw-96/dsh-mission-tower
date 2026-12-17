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
EXPERIENCE_PORT="${MT_EXPERIENCE_PORT:-19393}"
OBSERVATION_MS="${MT_OBSERVATION_MS:-5000}"

log() { printf '[mission-tower-deploy] %s\n' "$*"; }
die() { printf '[mission-tower-deploy] error: %s\n' "$*" >&2; exit 1; }

[ -f "$PLUGIN_SRC/package.json" ] || die "找不到插件源码：$PLUGIN_SRC"
[ -x "$NODE" ] || die "找不到隔离 Node：$NODE"
[ -f "$DSH_BIN" ] || die "找不到隔离 DSH：$DSH_BIN"
[ -d "$PROFILE" ] || die "找不到隔离 web profile：$PROFILE（拒绝操作桌面实例）"

mkdir -p "$BACKUP"
for f in package.json pnpm-lock.yaml cordis.patch.yml cordis.yml; do
  [ -f "$PROFILE/$f" ] && cp -p "$PROFILE/$f" "$BACKUP/profile-$f"
done
[ -f "$HOME_DIR/cordis.patch.yml" ] && cp -p "$HOME_DIR/cordis.patch.yml" "$BACKUP/home-cordis.patch.yml" || true
log "已备份 profile 配置到 $BACKUP"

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
INSTALLED="$PROFILE/node_modules/dsh-mission-tower"
rm -rf "$INSTALLED"
mkdir -p "$INSTALLED"
cp -a "$PLUGIN_SRC/." "$INSTALLED/"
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

# Append (or refresh) a marked config block in the profile patch layer. The block
# is removed and rewritten inside markers so workhub/user settings stay untouched.
"$NODE" -e '
  const fs = require("node:fs");
  const root = process.argv[1], pluginSrc = process.argv[2], port = Number(process.argv[3]), obs = Number(process.argv[4]);
  const file = root + "/home/profiles/web/cordis.patch.yml";
  let text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "[]\n";
  const start = "# >>> dsh-mission-tower test config >>>", end = "# <<< dsh-mission-tower test config <<<";
  text = text.replace(new RegExp("\\n?" + start.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&") + "[\\s\\S]*?" + end.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&") + "\\n?", "g"), "\n").trimEnd();
  if (text.trim() === "[]") text = "";
  const cfg = {
    stateDir: root + "/home/mission-tower",
    autoTick: true,
    tickIntervalMs: 1500,
    worker: { adapter: "acp", isolation: "same-user", nodePath: root + "/node/bin/node", dshBin: root + "/app/node_modules/@deepseek-ai/dsh/lib/bin.js", dshHome: root + "/home/mission-tower/worker-home", timeoutMs: 180000, startupTimeoutMs: 30000 },
    forge: { defaultProvider: "local" },
    experience: { host: "127.0.0.1", port },
    release: { observationWindowMs: obs, rollbackOnGuardrail: true },
  };
  text += "\n" + start + "\n- id: dsh-mission-tower\n  name: dsh-mission-tower\n  config:\n" + Object.entries(cfg).map(([k, v]) => "    " + k + ": " + JSON.stringify(v)).join("\n") + "\n" + end + "\n";
  fs.writeFileSync(file, text);
  console.log("profile config updated: dsh-mission-tower");
' "$ROOT" "$PLUGIN_SRC" "$EXPERIENCE_PORT" "$OBSERVATION_MS"

RC_SCRIPT=""
for candidate in "$ROOT/install-dsh-rc.sh" "$HOME/install-dsh-rc.sh" "$(dirname "$ROOT")/install-dsh-rc.sh"; do
  if [ -x "$candidate" ]; then RC_SCRIPT="$candidate"; break; fi
done
if [ -n "$RC_SCRIPT" ]; then
  log "重启隔离 DSH 实例（不修改其他 profile）"
  DSH_VERSION="$("$NODE" -e "process.stdout.write(require('$ROOT/app/node_modules/@deepseek-ai/dsh/package.json').version)")" "$RC_SCRIPT" restart
else
  die "未找到隔离实例的 install-dsh-rc.sh；请手动重启隔离 web 实例"
fi

log "部署完成；访问地址："
grep -o 'http://[^ ]*index[^ ]*\|http://[^ ]*?token=[A-Za-z0-9_-]*' "$ROOT/logs/web.log" | tail -2 || true
log "日志：$ROOT/logs/web.log"
