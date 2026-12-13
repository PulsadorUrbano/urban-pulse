param([string]$Source = (Join-Path $PSScriptRoot '../docs/c4/c4.md'))
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$Source = (Resolve-Path -LiteralPath $Source).Path
$outDir = Split-Path $Source
$markdown = [IO.File]::ReadAllText($Source)
$blocks = [regex]::Matches($markdown, '(?s)```mermaid\s*\r?\n(.*?)```')
if ($blocks.Count -ne 3) { throw 'Expected exactly three Mermaid diagrams.' }
$script:ink = '#17324D'
function Brush([string]$color) { return [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml($color)) }
function Text([string]$value, [float]$x, [float]$y, [float]$w, [float]$h, [float]$size = 22, [string]$color = '#17324D', [switch]$Center) {
    $font = [Drawing.Font]::new('Segoe UI', $size, [Drawing.FontStyle]::Regular, [Drawing.GraphicsUnit]::Pixel)
    $brush = Brush $color
    $format = [Drawing.StringFormat]::new()
    $format.LineAlignment = [Drawing.StringAlignment]::Center
    if ($Center) { $format.Alignment = [Drawing.StringAlignment]::Center }
    $rectangle = [Drawing.RectangleF]::new($x,$y,$w,$h)
    $measured = $script:g.MeasureString($value, $font, [Drawing.SizeF]::new($w,10000), $format)
    if ($measured.Height -gt $h + 3) { throw "Text does not fit: $value" }
    $script:g.DrawString($value,$font,$brush,$rectangle,$format)
    $font.Dispose(); $brush.Dispose(); $format.Dispose()
}
function Canvas([int]$width,[int]$height,[string]$title,[string]$subtitle) {
    $script:bitmap = [Drawing.Bitmap]::new($width,$height)
    $script:g = [Drawing.Graphics]::FromImage($script:bitmap)
    $script:g.Clear([Drawing.Color]::White)
    $script:g.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $script:g.TextRenderingHint = [Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    Text $title 45 20 ($width-90) 70 38
    Text $subtitle 45 95 ($width-90) 55 22
}
function Box([string]$label,[float]$x,[float]$y,[float]$w,[float]$h,[string]$kind='internal') {
    $fill = '#EAF3FC'; $stroke = '#24669F'
    if ($kind -eq 'external') { $fill='#F0F2F4'; $stroke='#627383' }
    if ($kind -eq 'proposed') { $fill='#FFF6E5'; $stroke='#A56908' }
    $b=Brush $fill; $p=[Drawing.Pen]::new([Drawing.ColorTranslator]::FromHtml($stroke),2)
    if ($kind -eq 'proposed') { $p.DashStyle=[Drawing.Drawing2D.DashStyle]::Dash }
    $script:g.FillRectangle($b,$x,$y,$w,$h); $script:g.DrawRectangle($p,$x,$y,$w,$h)
    Text $label ($x+12) ($y+8) ($w-24) ($h-16) 23 $script:ink -Center
    $b.Dispose();$p.Dispose()
}
function Boundary([string]$label,[float]$x,[float]$y,[float]$w,[float]$h,[switch]$Proposed) {
    $p=[Drawing.Pen]::new([Drawing.ColorTranslator]::FromHtml('#9CAFC0'),2)
    $p.DashStyle=[Drawing.Drawing2D.DashStyle]::Dash
    $script:g.DrawRectangle($p,$x,$y,$w,$h)
    Text $label ($x+16) ($y+4) ($w-32) 42 21
    $p.Dispose()
}
function Arrow([object[]]$coords,[bool]$proposed=$false,[string]$number='',[float]$badgeX=0,[float]$badgeY=0,[switch]$Reply) {
    $color=if($proposed){'#A56908'}else{'#376581'}
    $p=[Drawing.Pen]::new([Drawing.ColorTranslator]::FromHtml($color),3)
    if($proposed -or $Reply){$p.DashStyle=[Drawing.Drawing2D.DashStyle]::Dash}
    $points=[Drawing.PointF[]]@($coords | ForEach-Object { [Drawing.PointF]::new([float]$_[0],[float]$_[1]) })
    $p.CustomEndCap=[Drawing.Drawing2D.AdjustableArrowCap]::new(5,6)
    $script:g.DrawLines($p,$points)
    if($number){
        $b=Brush '#FFFFFF';$script:g.FillEllipse($b,$badgeX-18,$badgeY-18,36,36);$b.Dispose()
        Text $number ($badgeX-18) ($badgeY-18) 36 36 20 $color -Center
    }
    $p.Dispose()
}
function Save([string]$name) {
    $script:bitmap.Save((Join-Path $outDir $name),[Drawing.Imaging.ImageFormat]::Png)
    $script:g.Dispose();$script:bitmap.Dispose()
    Write-Output $name
}
function FlowData([string]$code) {
    $nodes=@{};$edges=@()
    foreach($line in ($code -split '\r?\n')){
        if($line -match '^\s*(\w+)\[(?:\()?"([^"]+)"(?:\))?\]'){$nodes[$Matches[1]]=$Matches[2]}
        if($line -match '^\s*(\w+)\s+(-->|-\.->)\|([^|]+)\|\s*(\w+)'){
            $edges+=@{From=$Matches[1];Proposed=($Matches[2] -eq '-.->');Label=$Matches[3];To=$Matches[4]}
        }
    }
    return @{Nodes=$nodes;Edges=$edges}
}
function Key($edges,[float]$x,[float]$y,[float]$width,[float]$rowHeight) {
    Text 'Relaciones numeradas' $x ($y-65) $width 50 28
    for($i=0;$i -lt $edges.Count;$i++){
        $edge=$edges[$i];$color=if($edge.Proposed){'#925C06'}else{$script:ink}
        Text ("{0}. {1} > {2}" -f ($i+1),$edge.From,$edge.To) $x ($y+$i*$rowHeight) $width 32 19 $color
        Text $edge.Label $x ($y+$i*$rowHeight+32) $width ($rowHeight-35) 22 $color
    }
}

# Layouts identify nodes by Mermaid ID; labels and relationships come from the Markdown.
$context=FlowData $blocks[0].Groups[1].Value
if($context.Nodes.Count -ne 6 -or $context.Edges.Count -ne 5){throw 'Context diagram changed: update the layout before rendering.'}
Canvas 1900 1100 'Urban Pulse | C4 nivel 1' 'Contexto del sistema. Línea discontinua: integración propuesta.'
$positions=@{ciudadano=@(180,200,440,110);personal=@(880,200,600,110);app=@(560,470,620,130);aws=@(80,830,480,120);aemet=@(710,830,450,120);abiertos=@(1310,830,480,120)}
$routes=@(@(@(400,310),@(400,400),@(700,400),@(700,470)),@(@(1180,310),@(1180,400),@(1040,400),@(1040,470)),@(@(650,600),@(650,700),@(320,700),@(320,830)),@(@(870,600),@(870,730),@(935,730),@(935,830)),@(@(1080,600),@(1080,680),@(1550,680),@(1550,830)))
$badges=@(@(400,365),@(1180,365),@(480,700),@(935,730),@(1330,680))
for($i=0;$i -lt $context.Edges.Count;$i++){Arrow $routes[$i] $context.Edges[$i].Proposed ([string]($i+1)) $badges[$i][0] $badges[$i][1]}
foreach($id in $positions.Keys){$r=$positions[$id];$kind=if($id -in @('aws','aemet','abiertos')){'external'}else{'internal'};Box $context.Nodes[$id] $r[0] $r[1] $r[2] $r[3] $kind}
$contextLabels=@(for($i=0;$i -lt $context.Edges.Count;$i++){('{0}. {1}' -f ($i+1),$context.Edges[$i].Label)})
Text ($contextLabels[0..2] -join '     ') 100 990 1700 35 21 -Center
Text ($contextLabels[3..4] -join '     ') 100 1030 1700 35 21 '#925C06' -Center
Save '261204-lvl1.png'

$containers=FlowData $blocks[1].Groups[1].Value
if($containers.Nodes.Count -ne 15 -or $containers.Edges.Count -ne 17){throw 'Container diagram changed: update the layout before rendering.'}
Canvas 2650 2000 'Urban Pulse | C4 nivel 2' 'Contenedores y servicios gestionados. Azul: existente. Ámbar y línea discontinua: propuesto.'
Boundary 'Urban Pulse' 40 345 1120 1280
Boundary 'Contexto externo: propuesto' 65 1160 415 430 -Proposed
Boundary 'Auditoría: propuesta' 685 890 450 700 -Proposed
Boundary 'Proveedor externo AWS' 1195 345 375 780
$positions=@{ciudadano=@(85,185,360,110);personal=@(700,185,400,110);movil=@(85,415,360,110);web=@(700,415,400,110);api=@(370,650,410,120);db=@(170,915,380,125);context=@(100,1230,345,110);contextdb=@(100,1450,345,110);broker=@(740,970,340,110);audit=@(740,1230,340,110);auditdb=@(740,1450,340,110);s3=@(1220,915,325,125);cdn=@(1220,415,325,110);aemet=@(80,1760,365,110);abiertos=@(560,1760,430,110)}
$routes=@(
    @(@(265,295),@(265,415)),
    @(@(900,295),@(900,415)),
    @(@(265,525),@(265,585),@(465,585),@(465,650)),
    @(@(900,525),@(900,585),@(680,585),@(680,650)),
    @(@(450,770),@(450,840),@(360,840),@(360,915)),
    @(@(780,710),@(1180,710),@(1180,975),@(1220,975)),
    @(@(445,450),@(520,450),@(520,330),@(1380,330),@(1380,415)),
    @(@(1100,470),@(1220,470)),
    @(@(1380,525),@(1380,915)),
    @(@(370,710),@(50,710),@(50,1125),@(270,1125),@(270,1230)),
    @(@(270,1340),@(270,1450)),
    @(@(175,1340),@(175,1390),@(30,1390),@(30,1700),@(260,1700),@(260,1760)),
    @(@(365,1340),@(490,1340),@(490,1690),@(775,1690),@(775,1760)),
    @(@(680,770),@(680,850),@(910,850),@(910,970)),
    @(@(910,1080),@(910,1230)),
    @(@(910,1340),@(910,1450)),
    @(@(1100,495),@(1145,495),@(1145,1285),@(1080,1285))
)
# The source has seventeen relationships; fail rather than silently omit any new edge.
if($containers.Edges.Count -ne $routes.Count){throw "Expected $($routes.Count) relationships, got $($containers.Edges.Count)"}
$expected=@('ciudadano:movil','personal:web','movil:api','web:api','api:db','api:s3','movil:cdn','web:cdn','cdn:s3','api:context','context:contextdb','context:aemet','context:abiertos','api:broker','broker:audit','audit:auditdb','web:audit')
for($i=0;$i -lt $expected.Count;$i++){if(($containers.Edges[$i].From+':'+$containers.Edges[$i].To) -ne $expected[$i]){throw 'Relationship order changed: update the layout before rendering.'}}
$badges=@(@(265,355),@(900,355),@(350,585),@(800,585),@(360,840),@(1040,710),@(800,330),@(1160,470),@(1380,760),@(50,1000),@(270,1390),@(30,1570),@(490,1570),@(790,850),@(910,1150),@(910,1390),@(1145,1160))
for($i=0;$i -lt $containers.Edges.Count;$i++){Arrow $routes[$i] $containers.Edges[$i].Proposed ([string]($i+1)) $badges[$i][0] $badges[$i][1]}
foreach($id in $positions.Keys){$r=$positions[$id];$kind=if($id -in @('context','contextdb','broker','audit','auditdb')){'proposed'}elseif($id -in @('aemet','abiertos','s3','cdn')){'external'}else{'internal'};Box $containers.Nodes[$id] $r[0] $r[1] $r[2] $r[3] $kind}
Key $containers.Edges 1640 245 950 93
Text 'La outbox es una tabla de la base principal. El publicador forma parte del backend.' 65 1895 1500 45 23
Text 'Prisma es una librería interna. El panel de auditoría se integra en el frontend web.' 65 1940 1500 40 23
Save '261204-lvl2.png'

$sequence=$blocks[2].Groups[1].Value
$participants=[ordered]@{}
$events=@()
foreach($line in ($sequence -split '\r?\n')){
    $line=$line.Trim()
    if($line -match '^participant (\w+) as (.+)$'){$participants[$Matches[1]]=$Matches[2]}
    elseif($line -match '^(\w+)(->>|-->>)(\w+): (.+)$'){$events+=@{Kind='message';From=$Matches[1];To=$Matches[3];Label=$Matches[4];Return=($Matches[2] -eq '-->>')}}
    elseif($line -match '^opt (.+)$'){$events+=@{Kind='opt';Label=$Matches[1]}}
    elseif($line -match '^Note over ([^:]+): (.+)$'){$events+=@{Kind='note';Label=$Matches[2]}}
    elseif($line -eq 'end'){$events+=@{Kind='end'}}
}
$height=360+$events.Count*95+190
Canvas 2400 $height 'Urban Pulse | Crear una incidencia y añadir fotos' 'Secuencia de solicitudes existentes. Las fotos se envían después de crear la incidencia.'
$xs=@{};$i=0
foreach($id in $participants.Keys){$xs[$id]=250+$i*470;$i++}
$lifepen=[Drawing.Pen]::new([Drawing.ColorTranslator]::FromHtml('#BDC9D4'),2);$lifepen.DashStyle=[Drawing.Drawing2D.DashStyle]::Dash
foreach($id in $participants.Keys){$x=$xs[$id];Box $participants[$id] ($x-185) 180 370 95;$script:g.DrawLine($lifepen,[float]$x,275,[float]$x,($height-190))}
$lifepen.Dispose()
$y=330;$counter=0;$frames=[Collections.Generic.Stack[object]]::new()
foreach($event in $events){
    switch($event.Kind){
        'message' {
            $counter++;$from=$xs[$event.From];$to=$xs[$event.To]
            if($from -eq $to){
                Arrow @(@($from,$y),@(($from+150),$y),@(($from+150),($y+45)),@($from,($y+45)))
                Text ("$counter. "+$event.Label) ($from+165) ($y-15) 700 75 22
            }else{
                Arrow @(@($from,($y+45)),@($to,($y+45))) -Reply:$event.Return
                $left=[Math]::Min($from,$to);$width=[Math]::Abs($to-$from)
                Text ("$counter. "+$event.Label) ($left+15) ($y-25) ($width-30) 65 22 -Center
            }
        }
        'opt' { $frames.Push(@{Y=$y;Label=$event.Label});Text ('OPCIONAL: '+$event.Label) 55 ($y-15) 2200 55 22 '#925C06' }
        'note' { Box $event.Label 530 ($y-15) 1100 65 'external' }
        'end' {
            if($frames.Count -eq 0){throw 'Unbalanced optional frame'}
            $frame=$frames.Pop();$p=[Drawing.Pen]::new([Drawing.ColorTranslator]::FromHtml('#C4AA75'),2);$p.DashStyle=[Drawing.Drawing2D.DashStyle]::Dash
            $inset=40+$frames.Count*20;$script:g.DrawRectangle($p,$inset,[float]($frame.Y-20),(2400-2*$inset),[float]($y-$frame.Y+50));$p.Dispose()
        }
    }
    $y+=95
}
if($frames.Count){throw 'Unclosed optional frame'}
Text 'Si falla la subida, la incidencia permanece creada. S3 y PostgreSQL no comparten una transacción.' 60 ($height-140) 2280 50 25 -Center
Text 'El backend intenta limpiar objetos y conciliar los resultados inciertos antes de decidir su borrado.' 60 ($height-85) 2280 45 23 -Center
Save '261204-dynamic-reportar-incidencias.png'
