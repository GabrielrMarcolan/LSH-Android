@echo off
setlocal EnableExtensions
pushd "%~dp0.." || exit /b 1

rem 0.12.0: puts a STABLE phone build on GitHub Releases. Every phone's LSH app
rem looks at releases/latest when it opens and offers the newer APK by itself.
rem Build the APK first (README-DEV.md, "Building the APK on Windows"): it must
rem be teste\LSH-Android-X.Y.Z.apk, X.Y.Z being expo.version in app.json.
rem A test build is NOT made with this script: use gh release create --prerelease.
rem Optional: release-notes.txt in the android-app folder becomes the release's text.
rem Needs the GitHub CLI (https://cli.github.com), logged in: gh auth login

set "REPO=GabrielrMarcolan/LSH-Android"
set "VERSION="
for /f "usebackq delims=" %%V in (`powershell -NoProfile -Command "(Get-Content -Raw -Encoding UTF8 'app.json' | ConvertFrom-Json).expo.version"`) do set "VERSION=%%V"
if not defined VERSION (
    echo ERROR: could not read expo.version from app.json.
    goto :failed
)
echo %VERSION%| findstr /r /x "[0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*" >nul || (
    echo ERROR: expo.version "%VERSION%" is not X.Y.Z.
    goto :failed
)
set "APK=teste\LSH-Android-%VERSION%.apk"
if not exist "%APK%" (
    echo ERROR: %APK% is missing. Build the APK first ^(README-DEV.md^).
    goto :failed
)

rem The file NAME proves nothing: ask the APK itself (aapt2 dump badging) for its package and version.
set "AAPT2="
for /f "usebackq delims=" %%A in (`powershell -NoProfile -Command "$roots=@($env:ANDROID_HOME,$env:ANDROID_SDK_ROOT,'C:\Android\Sdk') | Where-Object { $_ }; $roots | ForEach-Object { Join-Path $_ 'build-tools' } | Where-Object { Test-Path $_ } | ForEach-Object { Get-ChildItem $_ -Directory } | Sort-Object { [version]($_.Name -replace '[^0-9.].*','') } -Descending | ForEach-Object { Join-Path $_.FullName 'aapt2.exe' } | Where-Object { Test-Path $_ } | Select-Object -First 1"`) do set "AAPT2=%%A"
if not defined AAPT2 (
    echo ERROR: aapt2.exe not found under ANDROID_HOME / ANDROID_SDK_ROOT / C:\Android\Sdkuild-tools. Cannot check the APK.
    goto :failed
)
"%AAPT2%" dump badging "%APK%" > "%TEMP%\lsh-badging.txt" 2>nul
findstr /c:"package: name='com.lsh.databank'" "%TEMP%\lsh-badging.txt" >nul || (
    echo ERROR: %APK% is not the LSH app ^(package com.lsh.databank^).
    goto :failed
)
findstr /c:"versionName='%VERSION%'" "%TEMP%\lsh-badging.txt" >nul || (
    echo ERROR: %APK% does not have versionName %VERSION%.
    goto :failed
)
del "%TEMP%\lsh-badging.txt" >nul 2>nul

if defined LSH_RELEASE_DRY_RUN goto :ready
where gh >nul 2>nul || (
    echo ERROR: the GitHub CLI ^(gh^) is not installed: https://cli.github.com
    goto :failed
)
gh auth status >nul 2>nul || (
    echo ERROR: log in to GitHub first: gh auth login
    goto :failed
)
gh release view "v%VERSION%" --repo "%REPO%" >nul 2>nul && (
    echo ERROR: the release v%VERSION% already exists: https://github.com/%REPO%/releases/tag/v%VERSION%
    goto :failed
)

:ready
echo.
echo LSH Android %VERSION% goes to https://github.com/%REPO%/releases
echo   %APK%
echo Every phone's LSH app offers it by itself the next time it opens.
echo.
echo REMINDER: Publish the PC release first if this one needs a newer LSH on the GM's PC.
choice /c YN /m "Publish it"
if errorlevel 2 (
    echo Not published.
    popd
    exit /b 1
)

set "GH=gh"
if defined LSH_RELEASE_DRY_RUN set "GH=echo gh"
rem (the asset is uploaded as LSH-Android-X.Y.Z.apk: the name the app looks for)
if exist "release-notes.txt" (
    %GH% release create "v%VERSION%" "%APK%#LSH-Android-%VERSION%.apk" --repo "%REPO%" --target main --title "LSH Android %VERSION%" --latest --notes-file "release-notes.txt" || goto :failed
) else (
    %GH% release create "v%VERSION%" "%APK%#LSH-Android-%VERSION%.apk" --repo "%REPO%" --target main --title "LSH Android %VERSION%" --latest --notes "Baixe e instale LSH-Android-%VERSION%.apk." || goto :failed
)
echo DONE: LSH Android %VERSION% is on GitHub Releases.
popd
exit /b 0

:failed
echo RELEASE NOT PUBLISHED.
popd
exit /b 1
