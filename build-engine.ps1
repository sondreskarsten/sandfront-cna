# Run from PowerShell with Rust, wasm-bindgen-cli and both npm installs ready.
$ErrorActionPreference = 'Stop'
function Invoke-SandfrontBuildStep {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed with exit code $LASTEXITCODE" }
}

Push-Location -LiteralPath $PSScriptRoot
$settings = @('CARGO_PROFILE_RELEASE_OPT_LEVEL','CARGO_PROFILE_RELEASE_CODEGEN_UNITS',
              'CARGO_PROFILE_RELEASE_DEBUG','CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS')
$previous = @{}
foreach ($name in $settings) { $previous[$name] = [Environment]::GetEnvironmentVariable($name) }
try {
    $cargoHome = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $HOME '.cargo' }
    $env:CARGO_PROFILE_RELEASE_OPT_LEVEL = 's'
    $env:CARGO_PROFILE_RELEASE_CODEGEN_UNITS = '16'
    $env:CARGO_PROFILE_RELEASE_DEBUG = 'false'
    $env:CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS = "--remap-path-prefix=$cargoHome=cargo --remap-path-prefix=$PWD=engine"
    Invoke-SandfrontBuildStep 'cargo' @('build','--locked','--release','--target','wasm32-unknown-unknown','-p','cna-web')
    Invoke-SandfrontBuildStep 'wasm-bindgen' @('--target','web','--out-dir','land/src/pkg','target/wasm32-unknown-unknown/release/cna_web.wasm')
    Invoke-SandfrontBuildStep 'npm.cmd' @('--prefix','land','run','build')
    Invoke-SandfrontBuildStep 'node' @('bundle.mjs')
    Invoke-SandfrontBuildStep 'node' @('theatre3d/build.mjs')
} finally {
    foreach ($name in $settings) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') }
    Pop-Location
}
