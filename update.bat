@echo off
chcp 65001 >nul 2>&1
setlocal EnableDelayedExpansion

:: 用法：update.bat           解压同目录下的 CsWeaponManager.zip 完成更新并重启服务
::       update.bat restart   只重启服务（「重启系统」按钮走这里）

:: 清除从 backEnd.exe 继承的 PyInstaller 引导变量：不清的话，最后由 start_all.bat 重新拉起的
:: backEnd.exe 会把自己当成旧进程的子进程，去用旧进程的解压目录（runtime\backEnd\_MEI...），
:: 而那个目录在更新过程中会被删掉，新进程就报 "Failed to load Python DLL" 起不来
set _PYI_ARCHIVE_FILE=
set _PYI_APPLICATION_HOME_DIR=
set _PYI_PARENT_PROCESS_LEVEL=

:: 安装目录为脚本所在目录
set "INSTALL_DIR=%~dp0"
if "%INSTALL_DIR:~-1%"=="\" set "INSTALL_DIR=%INSTALL_DIR:~0,-1%"

:: 更新包里也有 update.bat，解压时会覆盖它；cmd 是边执行边按偏移读脚本的，被覆盖后会从错位处继续执行。
:: 所以先把自己复制成 _update_runner.bat 再交给副本执行（不用 call，控制权直接转走，原文件不再被读取）
if /I not "%~nx0"=="_update_runner.bat" (
    copy /Y "%~f0" "%INSTALL_DIR%\_update_runner.bat" >nul
    "%INSTALL_DIR%\_update_runner.bat" %*
)

set "MODE=%~1"
set "ZIP_FILE=%INSTALL_DIR%\CsWeaponManager.zip"
set "TMP_DIR=%INSTALL_DIR%\_update_tmp"
set "BAK_DIR=%INSTALL_DIR%\_backup_old"

echo ============================================================
if /I "%MODE%"=="restart" (
    echo   CS Weapon Manager - 重启服务
) else (
    echo   CS Weapon Manager - 版本更新工具
)
echo ============================================================
echo.
echo [信息] 安装目录: "%INSTALL_DIR%"
echo.

if /I "%MODE%"=="restart" (
    call :stop_services
    goto :start_services
)

:: ============================================
:: 第一步：解压到临时目录并检查（这一步失败不影响正在运行的旧版本）
:: ============================================
if not exist "%ZIP_FILE%" (
    echo [错误] 未找到更新包 CsWeaponManager.zip，请将它放到安装目录下。
    pause
    exit /b 1
)

echo [步骤 1/4] 解压更新包到临时目录...
if exist "%TMP_DIR%" rmdir /s /q "%TMP_DIR%"
:: 路径通过环境变量传给 PowerShell，避免安装路径里的引号、括号等字符破坏命令
set "CSWM_ZIP=%ZIP_FILE%"
set "CSWM_TMP=%TMP_DIR%"
powershell -NoProfile -ExecutionPolicy Bypass -Command "Expand-Archive -LiteralPath $env:CSWM_ZIP -DestinationPath $env:CSWM_TMP -Force"
if errorlevel 1 (
    echo [错误] 解压失败，更新包可能已损坏。旧版本未做任何改动。
    if exist "%TMP_DIR%" rmdir /s /q "%TMP_DIR%"
    pause
    exit /b 1
)
if not exist "%TMP_DIR%\backEnd.exe" goto :bad_package
if not exist "%TMP_DIR%\Spider.exe" goto :bad_package
echo   - 更新包完整
echo.

:: ============================================
:: 第二步：停止服务
:: ============================================
echo [步骤 2/4] 停止正在运行的服务...
call :stop_services
echo.

:: ============================================
:: 第三步：替换文件（旧文件先移到 _backup_old，任何一步失败都整体回滚）
:: 只替换更新包里有的文件，数据库（含 -wal/-shm）、数据库备份、日志、证书、设备信息等一律不动
:: ============================================
echo [步骤 3/4] 替换程序文件...
if exist "%BAK_DIR%" rmdir /s /q "%BAK_DIR%"
mkdir "%BAK_DIR%"
set "FAILED="

for /f "delims=" %%I in ('dir /b /a "%TMP_DIR%"') do (
    if not defined FAILED call :install_item "%%I"
)

:: 新版本不再需要的旧文件（共用的抓包证书私钥、已合并进 backEnd 的 WebServer）
if not defined FAILED (
    for %%N in (cswm.p12 WebServer.exe) do (
        if exist "%INSTALL_DIR%\%%N" move /Y "%INSTALL_DIR%\%%N" "%BAK_DIR%\%%N" >nul
    )
)

if defined FAILED goto :rollback

:: 旧进程的解压目录（runtime\*\_MEI...）随旧版本一起清掉
if exist "%INSTALL_DIR%\runtime" rmdir /s /q "%INSTALL_DIR%\runtime" 2>nul

rmdir /s /q "%TMP_DIR%" 2>nul
del /F /Q "%ZIP_FILE%" 2>nul
del /F /Q "%ZIP_FILE%.sha256" 2>nul
echo   - 替换完成（旧版本文件保留在 _backup_old\，下次更新时清理）
echo.

:start_services
:: ============================================
:: 第四步：启动服务
:: ============================================
echo [步骤 4/4] 启动服务...
if exist "%INSTALL_DIR%\start_all.bat" (
    cd /d "%INSTALL_DIR%"
    call "%INSTALL_DIR%\start_all.bat"
) else (
    echo [警告] 未找到 start_all.bat，请手动启动服务。
    pause
)
exit /b 0


:: ------------------------------------------------------------
:install_item
:: 把临时目录里的一项（文件或文件夹）装进安装目录
set "ITEM=%~1"
:: 用户已有的配置与日志目录保留，不被更新包里的默认值覆盖
if /I "%ITEM%"=="conf.ini" if exist "%INSTALL_DIR%\conf.ini" exit /b 0
if /I "%ITEM%"=="log" if exist "%INSTALL_DIR%\log\" exit /b 0
if /I "%ITEM%"=="logs" if exist "%INSTALL_DIR%\logs\" exit /b 0

if exist "%INSTALL_DIR%\%ITEM%" (
    move /Y "%INSTALL_DIR%\%ITEM%" "%BAK_DIR%\%ITEM%" >nul 2>&1
    if errorlevel 1 (
        echo [错误] 无法移走旧文件: %ITEM%（可能仍被占用）
        set "FAILED=1"
        exit /b 1
    )
)
move /Y "%TMP_DIR%\%ITEM%" "%INSTALL_DIR%\%ITEM%" >nul 2>&1
if errorlevel 1 (
    echo [错误] 无法写入新文件: %ITEM%
    set "FAILED=1"
    exit /b 1
)
echo   - %ITEM%
exit /b 0


:: ------------------------------------------------------------
:rollback
echo.
echo [错误] 替换失败，正在恢复旧版本...
for /f "delims=" %%I in ('dir /b /a "%BAK_DIR%"') do (
    if exist "%INSTALL_DIR%\%%I\" (
        rmdir /s /q "%INSTALL_DIR%\%%I" 2>nul
    ) else if exist "%INSTALL_DIR%\%%I" (
        del /F /Q "%INSTALL_DIR%\%%I" 2>nul
    )
    move /Y "%BAK_DIR%\%%I" "%INSTALL_DIR%\%%I" >nul 2>&1
)
if exist "%TMP_DIR%" rmdir /s /q "%TMP_DIR%"
echo   - 已恢复旧版本，正在重新启动旧版本服务...
echo.
goto :start_services


:: ------------------------------------------------------------
:bad_package
echo [错误] 更新包内容不完整（缺少 backEnd.exe 或 Spider.exe），旧版本未做任何改动。
rmdir /s /q "%TMP_DIR%" 2>nul
pause
exit /b 1


:: ------------------------------------------------------------
:stop_services
tasklist /FI "IMAGENAME eq backEnd.exe" 2>nul | find /I "backEnd.exe" >nul
if not errorlevel 1 (
    echo   - 正在停止 backEnd.exe...
    taskkill /F /IM backEnd.exe >nul 2>&1
)
tasklist /FI "IMAGENAME eq Spider.exe" 2>nul | find /I "Spider.exe" >nul
if not errorlevel 1 (
    echo   - 正在停止 Spider.exe...
    taskkill /F /IM Spider.exe >nul 2>&1
)
:: 等进程完全退出、释放文件句柄
timeout /t 3 /nobreak >nul
echo   - 服务已停止
exit /b 0
