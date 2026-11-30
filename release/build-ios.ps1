$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    npm run build
    if ($LASTEXITCODE) { throw 'Web build failed.' }
    npx cap sync ios
    if ($LASTEXITCODE) { throw 'Capacitor sync failed.' }
    $stage = Join-Path $env:TEMP ('wfuniform-eas-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $stage | Out-Null
    robocopy ios/App (Join-Path $stage 'ios') /E /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw 'Could not stage the Xcode target.' }
    foreach ($file in @('app.json', 'eas.json', 'package.json', 'package-lock.json', '.easignore')) {
        Copy-Item -LiteralPath $file -Destination $stage
    }
    Copy-Item -LiteralPath .eas -Destination $stage -Recurse
    Set-Location $stage
    $previousNoVcs = $env:EAS_NO_VCS
    try {
        $env:EAS_NO_VCS = '1'
        npx --yes eas-cli build -p ios --profile production
        if ($LASTEXITCODE) { throw 'EAS production build failed.' }
    } finally { $env:EAS_NO_VCS = $previousNoVcs }
} finally { Pop-Location }
