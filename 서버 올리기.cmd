@echo off
chcp 65001 >nul
title 엔트리링크 서버 올리기
if not exist "%~dp0server\easy.ps1" goto unzip
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server\easy.ps1"
goto end
:unzip
echo.
echo  ZIP 파일 안에서 바로 실행했어요. 먼저 "모두 압축 풀기"를 한 뒤, 푼 폴더에서 다시 실행해 주세요.
:end
echo.
pause
