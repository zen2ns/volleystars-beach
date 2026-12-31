# Tiny local web server for testing (no Node or Python needed). Serves only this game, only to this PC.
param([int]$Port = 8123, [switch]$Open)
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$types = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.css'='text/css; charset=utf-8'; '.json'='application/json'; '.png'='image/png'; '.jpg'='image/jpeg'; '.svg'='image/svg+xml'; '.glb'='model/gltf-binary' }
$l = $null
foreach ($try in $Port..($Port + 20)) {          # the port may be taken, so move on to the next one
  $l = New-Object Net.HttpListener
  $l.Prefixes.Add("http://localhost:$try/")
  try { $l.Start(); $Port = $try; break } catch { $l = $null }
}
if (-not $l) { Write-Host "No free port found."; exit 1 }
Write-Host "Beach volleyball is running at http://localhost:$Port/  (Ctrl+C to stop)"
if ($Open) { Start-Process "http://localhost:$Port/" }
while ($l.IsListening) {
  $c = $l.GetContext()
  try {
    $rel = [Uri]::UnescapeDataString($c.Request.Url.AbsolutePath).TrimStart('/')
    if ($rel -eq '' -or $rel.EndsWith('/')) { $rel += 'index.html' }
    $f = [IO.Path]::GetFullPath((Join-Path $root $rel))
    if ($f.StartsWith($root + '\') -and [IO.File]::Exists($f)) {
      $b = [IO.File]::ReadAllBytes($f)
      $t = $types[[IO.Path]::GetExtension($f).ToLower()]
      if (-not $t) { $t = 'application/octet-stream' }
      $c.Response.ContentType = $t
      $c.Response.Headers.Add('Cache-Control', 'no-store')
      $c.Response.ContentLength64 = $b.Length
      $c.Response.OutputStream.Write($b, 0, $b.Length)
    } else { $c.Response.StatusCode = 404 }
  } catch { Write-Host "error: $_" } finally { try { $c.Response.Close() } catch {} }
}
