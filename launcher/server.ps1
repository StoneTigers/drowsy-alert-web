# 깨어있개 로컬 서버: Node 설치 없이 윈도우 기본 PowerShell로 app 폴더를 http://localhost 에 띄운다.
# (카메라는 https 또는 localhost에서만 되므로 파일을 바로 여는 대신 이렇게 띄운다)
param([string]$Lang = '')
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'app'))
if (-not (Test-Path -LiteralPath (Join-Path $root 'index.html'))) {
  Write-Host "app 폴더를 찾을 수 없어요: $root" -ForegroundColor Red
  exit 1
}

$mime = @{
  '.html' = 'text/html; charset=utf-8'
  '.js'   = 'text/javascript; charset=utf-8'
  '.mjs'  = 'text/javascript; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.wasm' = 'application/wasm'
  '.task' = 'application/octet-stream'
  '.png'  = 'image/png'
  '.svg'  = 'image/svg+xml'
  '.ico'  = 'image/x-icon'
}

$listener = $null
$port = 0
foreach ($p in 8765..8785) {
  $l = New-Object System.Net.HttpListener
  $l.Prefixes.Add("http://localhost:$p/")
  try { $l.Start(); $listener = $l; $port = $p; break } catch { $l.Close() }
}
if (-not $listener) {
  Write-Host '서버를 켤 수 없어요 (포트 8765~8785가 모두 사용 중).' -ForegroundColor Red
  exit 1
}

$url = "http://localhost:$port/"
if ($Lang) { $url += "?lang=$Lang" }
Write-Host ''
if ($Lang -eq 'ja') {
  Write-Host '  めざまし犬 起動中' -ForegroundColor Green
  Write-Host "  アドレス: $url"
  Write-Host '  ブラウザが開かないときは、上のアドレスを Chrome に貼り付けてください。'
  Write-Host '  終了するときは、このウィンドウを閉じてください。'
} else {
  Write-Host '  깨어있개 실행 중' -ForegroundColor Green
  Write-Host "  주소: $url"
  Write-Host '  브라우저가 안 열리면 위 주소를 크롬에 붙여 넣으세요.'
  Write-Host '  끝내려면 이 창을 닫으세요.'
}
Write-Host ''
Start-Process $url

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $res = $ctx.Response
  try {
    $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath)
    if ($path.EndsWith('/')) { $path += 'index.html' }
    $full = [IO.Path]::GetFullPath((Join-Path $root $path.TrimStart('/')))
    if ($full.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $full -PathType Leaf)) {
      $ext = [IO.Path]::GetExtension($full).ToLower()
      if ($mime.ContainsKey($ext)) { $res.ContentType = $mime[$ext] } else { $res.ContentType = 'application/octet-stream' }
      $bytes = [IO.File]::ReadAllBytes($full)
    } else {
      $res.StatusCode = 404
      $bytes = [Text.Encoding]::UTF8.GetBytes('Not found')
    }
    $res.Headers['Cache-Control'] = 'no-cache'
    $res.ContentLength64 = $bytes.Length
    $res.OutputStream.Write($bytes, 0, $bytes.Length)
  } catch {
    Write-Host "요청 처리 오류: $_" -ForegroundColor Yellow
  } finally {
    $res.Close()
  }
}
