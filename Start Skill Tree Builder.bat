@echo off
rem Opens Skill Tree Builder in Microsoft Edge (falls back to the default browser).
rem No installation, internet connection or server is required.
set "APP=%~dp0index.html"
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if exist "%EDGE%" (
  start "" "%EDGE%" "%APP%"
) else (
  start "" "%APP%"
)
