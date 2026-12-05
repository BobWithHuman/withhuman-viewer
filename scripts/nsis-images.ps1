# Makes the NSIS installer's header (150x57) and sidebar (164x314) bitmaps from icons/source.png.
# Windows only (System.Drawing). The bitmaps are committed; run it again when the icon changes.
# usage (from the repository root): pwsh scripts/nsis-images.ps1 icons/source.png icons
param([string]$Source, [string]$Out)
Add-Type -AssemblyName System.Drawing
# .NET resolves a relative path against the process's folder, not PowerShell's.
$Source = (Resolve-Path $Source).Path; $Out = (Resolve-Path $Out).Path
$src = [System.Drawing.Bitmap]::FromFile($Source)

function New-Canvas($w, $h) {
    $b = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
    $g = [System.Drawing.Graphics]::FromImage($b)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    return @($b, $g)
}

# Header: the wordmark alone (cropped out of the tile) on the header's white.
$b, $g = New-Canvas 150 57
$g.Clear([System.Drawing.Color]::White)
$crop = New-Object System.Drawing.Rectangle(112, 360, 800, 352)   # WITH HUMAN + its swoosh
$h = 45; $w = [int]($crop.Width * $h / $crop.Height)
$dst = New-Object System.Drawing.Rectangle([int]((150 - $w) / 2), [int]((57 - $h) / 2), $w, $h)
$g.DrawImage($src, $dst, $crop, [System.Drawing.GraphicsUnit]::Pixel)
# The tile's pale background around the letters becomes white: what is not blue is lifted to white.
for ($y = 0; $y -lt 57; $y++) {
    for ($x = 0; $x -lt 150; $x++) {
        $c = $b.GetPixel($x, $y)
        $blue = [math]::Max(0, [int]$c.B - [int]$c.R)          # how blue: 0 for the pale tile, ~180 for the letters
        $k = [math]::Min(1.0, $blue / 120.0)                    # 0 → white, 1 → as drawn
        $r = [int](255 - (255 - $c.R) * $k); $gg = [int](255 - (255 - $c.G) * $k); $bb = [int](255 - (255 - $c.B) * $k)
        $b.SetPixel($x, $y, [System.Drawing.Color]::FromArgb($r, $gg, $bb))
    }
}
$g.Dispose(); $b.Save((Join-Path $Out 'nsis-header.bmp'), [System.Drawing.Imaging.ImageFormat]::Bmp); $b.Dispose()

# Sidebar: the app's tile, with its own shadow, on a pale gradient of the tile's colours.
$b, $g = New-Canvas 164 314
$rect = New-Object System.Drawing.Rectangle(0, 0, 164, 314)
$top = [System.Drawing.Color]::FromArgb(0xF8, 0xFA, 0xFE); $bottom = [System.Drawing.Color]::FromArgb(0xDF, 0xE8, 0xFA)
$grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, $top, $bottom, [System.Drawing.Drawing2D.LinearGradientMode]::Vertical)
$g.FillRectangle($grad, $rect)
$size = 136
$g.DrawImage($src, (New-Object System.Drawing.Rectangle([int]((164 - $size) / 2), 72, $size, $size)))
$g.Dispose(); $b.Save((Join-Path $Out 'nsis-sidebar.bmp'), [System.Drawing.Imaging.ImageFormat]::Bmp); $b.Dispose()
$src.Dispose()
