@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ============================================================
echo  Dau Anh AI Master Branded Photo - dang khoi dong...
echo ============================================================

where py >nul 2>nul
if %errorlevel%==0 (
    set PYCMD=py -3
) else (
    set PYCMD=python
)

set USE_VENV=1
if not exist venv (
    echo Lan dau chay: dang tao moi truong Python rieng cho app...
    %PYCMD% -m venv venv 2>nul
    if errorlevel 1 set USE_VENV=0
)

if "%USE_VENV%"=="1" if exist venv\Scripts\activate.bat (
    call venv\Scripts\activate.bat
) else (
    echo Khong tao duoc moi truong rieng ^(venv^) - se cai thu vien truc tiep vao Python hien co.
    set PY_RUN=%PYCMD%
)

if not defined PY_RUN set PY_RUN=python

echo Dang kiem tra / cai thu vien can thiet...
%PY_RUN% -m pip install -q -r requirements.txt
if errorlevel 1 (
    echo.
    echo LOI: khong cai duoc thu vien. Kiem tra ket noi mang roi thu lai.
    pause
    exit /b 1
)

%PY_RUN% app.py

pause
