[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string]$ProjectPath,

    [Parameter(Mandatory)]
    [string]$PackageDirectory
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $ProjectPath -PathType Leaf)) {
    throw "Project file not found: $ProjectPath"
}
if (-not (Test-Path -LiteralPath $PackageDirectory -PathType Container)) {
    throw "Package directory not found: $PackageDirectory"
}

$project = (Resolve-Path -LiteralPath $ProjectPath).Path
$directory = (Resolve-Path -LiteralPath $PackageDirectory).Path

$evaluation = & dotnet msbuild $project -nologo -property:Configuration=Release '-getProperty:TargetFramework,TargetFrameworks' 2>&1
if ($LASTEXITCODE -ne 0) {
    throw "Failed to evaluate target frameworks for '$project' (dotnet msbuild exit code $LASTEXITCODE):`n$($evaluation -join "`n")"
}
try {
    $properties = ($evaluation -join "`n" | ConvertFrom-Json -ErrorAction Stop).Properties
    $targetFramework = [string]$properties.TargetFramework
    $targetFrameworks = [string]$properties.TargetFrameworks
}
catch {
    throw "Could not read evaluated target frameworks for '$project': $($_.Exception.Message)"
}

$frameworkList = @($targetFrameworks -split ';' | ForEach-Object { $_.Trim() } | Where-Object { $_ })
if ($frameworkList.Count -gt 1) {
    throw "Multiple target frameworks are not supported: $targetFrameworks"
}
if ($frameworkList.Count -eq 1) {
    $framework = $frameworkList[0]
    if (-not [string]::IsNullOrWhiteSpace($targetFramework) -and $targetFramework.Trim() -ine $framework) {
        throw "Conflicting TargetFramework '$targetFramework' and TargetFrameworks '$targetFrameworks'."
    }
}
else {
    $framework = $targetFramework.Trim()
}

$supportedFrameworks = @('net462', 'net471', 'net48')
if ($framework -inotIn $supportedFrameworks) {
    throw "Unsupported or missing target framework '$framework'. Supported frameworks: $($supportedFrameworks -join ', ')."
}
$framework = $framework.ToLowerInvariant()

$packages = @(Get-ChildItem -LiteralPath $directory -File | Where-Object { $_.Extension -ieq '.nupkg' })
if ($packages.Count -ne 1) {
    throw "Expected exactly one .nupkg in '$directory'; found $($packages.Count)."
}
$packagePath = $packages[0].FullName
$expectedPaths = @("lib/$framework/SparkCode.API.dll", "plugins/$framework/SparkCode.API.dll")

try {
    $archive = [System.IO.Compression.ZipFile]::OpenRead($packagePath)
    try {
        $matches = @($archive.Entries | Where-Object { $expectedPaths -ccontains $_.FullName })
        if ($matches.Count -eq 0) {
            throw "Package does not contain $($expectedPaths -join ' or ')."
        }
        foreach ($entry in $matches) {
            if (@($matches | Where-Object { $_.FullName -ceq $entry.FullName }).Count -gt 1) {
                throw "Package contains duplicate entry '$($entry.FullName)'."
            }
            $stream = $entry.Open()
            try {
                $stream.CopyTo([System.IO.Stream]::Null)
            }
            finally {
                $stream.Dispose()
            }
        }
    }
    finally {
        $archive.Dispose()
    }
}
catch {
    throw "Invalid package '$packagePath': $($_.Exception.Message)"
}

Write-Host "Verified package '$packagePath' for $framework."
