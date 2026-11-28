@echo off
chcp 65001 >nul

setlocal

set "ENV_NAME=CSWM"
set "PY_VER=3.12"

:: 定位 conda 的 activate.bat（不依赖 conda init）
set "CONDA_ACT="
for /f "delims=" %%i in ('where conda 2^>nul') do (
    if not defined CONDA_ACT call :find_act "%%~dpi"
)
if not defined CONDA_ACT (
    for %%d in ("%USERPROFILE%\miniconda3" "%USERPROFILE%\anaconda3" "%USERPROFILE%\Miniconda3" "%USERPROFILE%\Anaconda3" "%LOCALAPPDATA%\miniconda3" "%LOCALAPPDATA%\anaconda3" "C:\ProgramData\miniconda3" "C:\ProgramData\anaconda3" "C:\miniconda3" "C:\anaconda3") do (
        if not defined CONDA_ACT if exist "%%~d\condabin\activate.bat" set "CONDA_ACT=%%~d\condabin\activate.bat"
    )
)
if not defined CONDA_ACT (
    echo [错误] 未找到 conda，请先安装 Miniconda/Anaconda
    pause
    exit /b 1
)

call "%CONDA_ACT%"
if errorlevel 1 (
    echo [错误] 初始化 conda 失败
    pause
    exit /b 1
)

:: 虚拟环境不存在则创建并安装依赖
call conda env list | findstr /b /c:"%ENV_NAME% " >nul
if errorlevel 1 (
    echo [信息] 未找到虚拟环境 %ENV_NAME%，正在创建...
    call conda create -y -n %ENV_NAME% python=%PY_VER%
    if errorlevel 1 (
        echo [错误] 创建虚拟环境失败
        pause
        exit /b 1
    )
    set "NEED_PIP=1"
)

call conda activate %ENV_NAME%
if errorlevel 1 (
    echo [错误] 激活虚拟环境 %ENV_NAME% 失败
    pause
    exit /b 1
)

:: 新建环境，或缺少 flask 时安装依赖
if not defined NEED_PIP (
    python -c "import flask, flask_cors" >nul 2>&1
    if errorlevel 1 set "NEED_PIP=1"
)
if defined NEED_PIP (
    echo [信息] 正在安装 Python 依赖...
    python -m pip install -r "%~dp0requirements.txt"
    if errorlevel 1 (
        echo [错误] 安装 Python 依赖失败
        pause
        exit /b 1
    )
)

cd /d "%~dp0backEnd"
start /b cmd /c "python backEnd.py"

cd /d "%~dp0Spider"
start /b cmd /c "python Spider.py"

cd /d "%~dp0WebSite"
if exist "package.json" (
    where npm >nul 2>&1
    if errorlevel 1 (
        echo [警告] 未找到 npm，请先安装 Node.js，已跳过前端启动
    ) else (
        if not exist "node_modules" (
            echo [信息] 未找到 node_modules，正在安装前端依赖...
            call npm install
        )
        start /b cmd /c "cd /d "%~dp0WebSite" && npm run dev"
    )
)

cd /d "%~dp0"
pause
goto :eof

:find_act
if exist "%~1activate.bat" set "CONDA_ACT=%~1activate.bat"
goto :eof
