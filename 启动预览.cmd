@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo   2019 全球地震三维可视化 - 本地预览
echo   关闭本窗口即可停止服务
echo ============================================
where python >nul 2>nul
if %errorlevel%==0 (
  start "" http://127.0.0.1:8000/
  python -m http.server 8000
) else (
  where py >nul 2>nul
  if %errorlevel%==0 (
    start "" http://127.0.0.1:8000/
    py -m http.server 8000
  ) else (
    echo 没有找到 Python。请安装 Python 3，或用 VS Code 的 Live Server 插件打开 index.html。
    pause
  )
)
