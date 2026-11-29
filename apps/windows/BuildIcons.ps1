$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$source = [Drawing.Image]::FromFile((Join-Path $root 'apps\shared\icon.png'))
function New-SquareBitmap([int]$size) {
    $bitmap = New-Object Drawing.Bitmap $size,$size
    $graphics = [Drawing.Graphics]::FromImage($bitmap)
    try {
        $graphics.Clear([Drawing.Color]::Black)
        $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $scale = [Math]::Min($size / $source.Width, $size / $source.Height)
        $width = [int][Math]::Round($source.Width * $scale)
        $height = [int][Math]::Round($source.Height * $scale)
        $graphics.DrawImage($source, [Drawing.Rectangle]::new([int](($size - $width) / 2),[int](($size - $height) / 2),$width,$height))
    } finally { $graphics.Dispose() }
    return $bitmap
}
try {
    $targets = @{'public\icons\app-192.png'=192;'public\icons\app-512.png'=512;'public\icons\apple-touch-icon.png'=180;'apps\android\res\drawable-nodpi\app_icon.png'=192}
    foreach ($relative in $targets.Keys) {
        $destination = Join-Path $root $relative
        New-Item -ItemType Directory -Force (Split-Path $destination -Parent) | Out-Null
        $bitmap = New-SquareBitmap $targets[$relative]
        try { $bitmap.Save($destination, [Drawing.Imaging.ImageFormat]::Png) } finally { $bitmap.Dispose() }
    }
    $sizes = @(16,24,32,48,64,128,256)
    $images = New-Object 'System.Collections.Generic.List[byte[]]'
    foreach ($size in $sizes) {
        $bitmap = New-SquareBitmap $size
        $stream = New-Object IO.MemoryStream
        try {
            if ($size -le 48) {
                # Native DIB entries for Explorer's small and desktop icon sizes.
                $writer = New-Object IO.BinaryWriter $stream
                $writer.Write([uint32]40); $writer.Write([int]$size); $writer.Write([int]($size*2))
                $writer.Write([uint16]1); $writer.Write([uint16]32)
                $writer.Write([uint32]0); $writer.Write([uint32]($size*$size*4))
                1..4 | ForEach-Object { $writer.Write([uint32]0) }
                for ($y=$size-1; $y -ge 0; $y--) {
                    for ($x=0; $x -lt $size; $x++) {
                        $pixel = $bitmap.GetPixel($x,$y)
                        $writer.Write([byte]$pixel.B); $writer.Write([byte]$pixel.G)
                        $writer.Write([byte]$pixel.R); $writer.Write([byte]$pixel.A)
                    }
                }
                $maskLength = [int]([Math]::Ceiling($size/32.0)*4*$size)
                $writer.Write((New-Object byte[] $maskLength))
                $writer.Flush()
            } else { $bitmap.Save($stream,[Drawing.Imaging.ImageFormat]::Png) }
            $images.Add($stream.ToArray())
        } finally { $stream.Dispose(); $bitmap.Dispose() }
    }
    $destinationStream = [IO.File]::Create((Join-Path $root 'build\app.ico'))
    $output = New-Object IO.BinaryWriter $destinationStream
    try {
        $output.Write([uint16]0); $output.Write([uint16]1); $output.Write([uint16]$sizes.Count)
        $offset = 6 + 16*$sizes.Count
        for ($i=0; $i -lt $sizes.Count; $i++) {
            $edge = if ($sizes[$i] -eq 256) {0} else {$sizes[$i]}
            $output.Write([byte]$edge); $output.Write([byte]$edge)
            $output.Write([byte]0); $output.Write([byte]0)
            $output.Write([uint16]1); $output.Write([uint16]32)
            $output.Write([uint32]$images[$i].Length); $output.Write([uint32]$offset)
            $offset += $images[$i].Length
        }
        foreach ($bytes in $images) { $output.Write($bytes) }
    } finally { $output.Dispose(); $destinationStream.Dispose() }
} finally { $source.Dispose() }
