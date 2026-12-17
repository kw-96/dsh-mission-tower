param(
  [string]$HostAlias = "render205",
  [string]$RemoteRoot = "/home/n33384/dsh-rc-workhub"
)

# Build a clean tarball of this repo and install it into the isolated 32197
# (gih-d-32197 / render205) DSH web instance. Never references a desktop profile.
$ErrorActionPreference = "Stop"
if ($HostAlias -notmatch '^[A-Za-z0-9_.@:-]+$' -or $HostAlias.StartsWith('-')) { throw "HostAlias contains invalid characters" }
if ($RemoteRoot -notmatch '^[A-Za-z0-9_./@-]+$') { throw "RemoteRoot contains unsafe characters" }
$rootQuoted = "'" + $RemoteRoot + "'"
$repo = Split-Path -Parent $PSScriptRoot
$scratch = Join-Path $repo ".scratch"
New-Item -ItemType Directory -Force -Path $scratch | Out-Null
$tgz = Join-Path $scratch "mission-tower.tgz"
if (Test-Path $tgz) { Remove-Item -Force $tgz }
Push-Location $repo
try {
  & tar.exe -czf $tgz --exclude=.git --exclude=.scratch --exclude=node_modules --exclude=test --exclude=logs --exclude=.codegraph --exclude=".env" --exclude=".env.*" --exclude=".credentials*" --exclude="*.pem" --exclude="*.key" --exclude="*.db" --exclude="*.db-wal" --exclude="*.db-shm" .
  if ($LASTEXITCODE -ne 0) { throw "tar failed" }
} finally { Pop-Location }
& scp $tgz "${HostAlias}:${RemoteRoot}/mission-tower.tgz"
if ($LASTEXITCODE -ne 0) { throw "scp failed" }
$remoteCmd = 'set -eu; root={0}; stage="$root/mission-tower-plugin.staging.$$"; rm -rf "$stage" && mkdir -p "$stage" && tar -xzf "$root/mission-tower.tgz" -C "$stage" && rm -f "$root/mission-tower.tgz" && test -f "$stage/package.json" && rm -rf "$root/mission-tower-plugin.prev" && if [ -d "$root/mission-tower-plugin" ]; then mv "$root/mission-tower-plugin" "$root/mission-tower-plugin.prev"; fi && mv "$stage" "$root/mission-tower-plugin" && bash "$root/mission-tower-plugin/deploy/install-test-instance.sh"' -f $rootQuoted
& ssh $HostAlias $remoteCmd
if ($LASTEXITCODE -ne 0) { throw "remote install failed" }
