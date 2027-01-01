@echo off
setlocal EnableExtensions DisableDelayedExpansion
title Nimoo - Windows x64 build
pushd "%~dp0" || exit /b 1
set "STEP=checking the extracted project"
if not exist "package-lock.json" goto fail
if not exist "src-tauri\Cargo.lock" goto fail
echo Nimoo - Windows x64 release
echo Missing build tools will be requested through WinGet.
echo Approve Windows installer prompts if you want to continue.
echo The first build needs internet and several GB of free disk space.
echo.
set "PATH=%USERPROFILE%\.cargo\bin;%ProgramW6432%\nodejs;%PATH%"
set "STEP=installing Node.js LTS"
echo [1/6] Checking Node.js and npm...
call :nodeok
if not errorlevel 1 goto nodeReady
call :install OpenJS.NodeJS.LTS
if errorlevel 1 goto fail
call :nodeok
if errorlevel 1 goto fail
:nodeReady
node --version
set "STEP=installing Visual Studio C++ Build Tools and Windows SDK"
echo [2/6] Checking the Microsoft compiler and Windows SDK...
call :cppok
if not errorlevel 1 goto cppReady
call :winget
if errorlevel 1 goto fail
winget install --id Microsoft.VisualStudio.2022.BuildTools --exact --source winget --override "--wait --passive --norestart --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
if errorlevel 1 goto cppHelp
call :cppok
if errorlevel 1 goto cppHelp
:cppReady
echo [3/6] Checking Rust...
set "STEP=installing Rust stable for Windows x64"
where rustup.exe >nul 2>&1
if not errorlevel 1 goto rustReady
call :install Rustlang.Rustup
if errorlevel 1 goto fail
:rustReady
set "RUSTUP_TOOLCHAIN=stable-x86_64-pc-windows-msvc"
rustup toolchain install stable-x86_64-pc-windows-msvc --profile minimal
if errorlevel 1 goto fail
cargo --version
if errorlevel 1 goto fail
echo [4/6] Installing project dependencies...
set "STEP=installing npm dependencies"
call npm.cmd ci --include=optional --no-audit --no-fund
if errorlevel 1 goto fail
echo [5/6] Running prayer tests...
set "STEP=running prayer tests"
call npm.cmd test
if errorlevel 1 goto fail
echo [6/6] Building Nimoo.exe - first build may take several minutes...
set "STEP=building the release with Tauri and Cargo"
set "CARGO_TARGET_DIR=%CD%\src-tauri\target"
set "RELEASE=%CARGO_TARGET_DIR%\x86_64-pc-windows-msvc\release"
call npm.cmd run tauri build -- --no-bundle --target x86_64-pc-windows-msvc -- --locked
if errorlevel 1 goto fail
if not exist "%RELEASE%\nimoo.exe" goto fail
set "STEP=copying the EXE. Quit any running copy of Nimoo and retry"
if not exist "release\" mkdir "release"
copy /Y "%RELEASE%\nimoo.exe" "release\Nimoo.exe" >nul
if errorlevel 1 goto fail
if not exist "%RELEASE%\WebView2Loader.dll" goto success
copy /Y "%RELEASE%\WebView2Loader.dll" "release\WebView2Loader.dll" >nul
if errorlevel 1 goto fail
:success
echo.
echo SUCCESS - "%CD%\release\Nimoo.exe"
echo Keep any DLL in the release folder beside the EXE.
start "" explorer.exe "%CD%\release"
popd
pause
exit /b 0

:nodeok
where npm.cmd >nul 2>&1 || exit /b 1
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" >nul 2>&1
exit /b %errorlevel%

:cppok
set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
if not exist "%VSWHERE%" exit /b 1
"%VSWHERE%" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath | findstr /r "." >nul
if errorlevel 1 exit /b 1
for /d %%K in ("%ProgramFiles(x86)%\Windows Kits\10\Include\10.*") do if exist "%%~fK\um\Windows.h" exit /b 0
if defined WindowsSdkDir exit /b 0
exit /b 1

:winget
where winget.exe >nul 2>&1
if not errorlevel 1 exit /b 0
echo Install or update App Installer from Microsoft Store for WinGet, then retry.
exit /b 1

:install
call :winget
if errorlevel 1 exit /b 1
winget install --id "%~1" --exact --source winget
exit /b %errorlevel%

:cppHelp
echo In Visual Studio Installer, select Modify and add Desktop development with C++.
echo Include the MSVC x64 compiler and a Windows 10 or 11 SDK.
:fail
echo.
echo Build stopped while %STEP%.
echo Check the error above. If Windows needs a restart, restart and rerun this file.
popd
pause
exit /b 1
