param(
  [string]$HostAlias = "render205",
  [string]$RemoteRoot = "/home/n33384/dsh-rc-workhub"
)

# Build a clean tarball of this repo and install it into the isolated 32197
# (gih-d-32197 / render205) DSH web instance. Never references a desktop profile.
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$scratch = Join-Path $repo ".scratch"
New-Item -ItemType Directory -Force -Path $scratch | Out-Null
$tgz = Join-Path $scratch "mission-tower.tgz"
if (Test-Path $tgz) { Remove-Item -Force $tgz }
Push-Location $repo
try {
  & tar.exe -czf $tgz --exclude=.git --exclude=.scratch --exclude=node_modules --exclude=test --exclude="*.db" --exclude="*.db-wal" --exclude="*.db-shm" .
  if ($LASTEXITCODE -ne 0) { throw "tar failed" }
} finally { Pop-Location }
& scp $tgz "${HostAlias}:${RemoteRoot}/mission-tower.tgz"
if ($LASTEXITCODE -ne 0) { throw "scp failed" }
$remoteCmd = "rm -rf '$RemoteRoot/mission-tower-plugin' && mkdir -p '$RemoteRoot/mission-tower-plugin' && tar -xzf '$RemoteRoot/mission-tower.tgz' -C '$RemoteRoot/mission-tower-plugin' && rm -f '$RemoteRoot/mission-tower.tgz' && bash '$RemoteRoot/mission-tower-plugin/deploy/install-test-instance.sh'"
& ssh $HostAlias $remoteCmd
if ($LASTEXITCODE -ne 0) { throw "remote install failed" }
