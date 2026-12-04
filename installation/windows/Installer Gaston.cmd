@echo off
rem Lance l installeur de Gaston (PowerShell) sans changer les reglages de securite du PC.
chcp 65001 >nul
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer-gaston.ps1"
