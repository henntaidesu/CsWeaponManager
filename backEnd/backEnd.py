import threading

# onefile 的解压目录挂久了会被系统清理掏空（见 src/units/meipass_lock.py），所以占住它排在其余 import 之前；
# 清上次的残留必须在占住之后，它靠「活着的实例都占着文件」来分辨死活。开发态三个函数都什么也不做。
import sys
from src.units.meipass_lock import bundle_in_place, lock_bundle, sweep_stale
_bundle_locked = lock_bundle()
_bundle_swept = sweep_stale()

from flask import Flask, jsonify, request
from flask_cors import CORS

from src.db_manager import init_database
from src.db_manager.migration_gate import migration_gate
from src.db_manager.database import DatabaseManager
from src.units.auto_process.task_scheduler import get_scheduler

from src.API import backendV2_blueprint
from src.web_server import run_web_server
from src.units.log import logger
from src.units.access_guard import check_local_service

_meipass = getattr(sys, '_MEIPASS', '')
if _bundle_locked:
    logger.write_log(f"已占住解压目录里的 {_bundle_locked} 个文件，系统清理删不掉：{_meipass}", "info")
if not bundle_in_place():
    logger.write_log(f"解压目录没落在 exe 旁边的 runtime\\backEnd 里，而是跟着当前工作目录跑了：{_meipass}"
                     " —— 多半是升级 PyInstaller 后 _PYI_ARCHIVE_FILE 没了，见 src/units/meipass_lock.py", "warning")
if _bundle_swept:
    logger.write_log(f"已清掉 {_bundle_swept} 份上次没退干净留下的解压目录", "info")

# 当前版本号
CURRENT_VERSION = '2.8.0'

# 后端 API 应用 (端口 9001)
app = Flask(__name__)
# 9001 只给本机用（前端经 9003 / Vite 代理同源访问，Spider 走服务端直连），不需要对其他网站开放跨域
CORS(app, origins=['http://localhost:9003', 'http://127.0.0.1:9003'], supports_credentials=True)


@app.before_request
def _local_only():
    """只接受本机地址访问，拒绝跨站请求（防 DNS rebinding / CSRF）"""
    denied = check_local_service(request)
    if denied:
        return jsonify({'success': False, 'error': denied[0], 'message': denied[0]}), denied[1]
    return None


@app.teardown_request
def _close_db_connection(exc):
    """请求结束时关闭本线程的数据库连接（MySQL 模式下否则每个请求线程都会留下一条连接）"""
    try:
        DatabaseManager().close_thread_connection()
    except Exception:
        pass

# 数据库迁移期间仍然放行的接口：迁移本身，以及只读的引导配置
# （getDbConfig 直连基础 SQLite，不经过被占用的后端，前端靠它显示维护状态）
# 按 Flask endpoint 精确匹配（蓝图名逐层拼接 + 视图函数名），不再用 URL 子串匹配，
# 否则任意路径里带上 'getDbConfig' 之类字样（或查询串）就能绕过闸门
_MIGRATION_ALLOWED_PATHS = frozenset(
    'backendV2_src.web_display.settings_v2.database_manager_v2.' + name
    for name in ('migrate_to_mysql', 'migrate_to_sqlite', 'get_db_config')
)


@app.before_request
def _pause_during_migration():
    """数据库迁移期间暂停一切其他操作，避免打到还没准备好的目标库"""
    if not migration_gate.is_active():
        return None
    if request.endpoint in _MIGRATION_ALLOWED_PATHS:
        return None

    status = migration_gate.status()
    response = jsonify({
        'error': f"系统正在迁移数据库（{status['note']}），已暂停所有其他操作，请等待迁移完成",
        'migrating': status,
    })
    response.status_code = 503
    response.headers['Retry-After'] = '30'
    return response


def blankEndApi():
    # 初始化数据库（单进程，初始化一次即可）
    if not init_database():
        print("❌ 数据库初始化失败，程序退出")
        return

    # v2 API
    app.register_blueprint(backendV2_blueprint, url_prefix='/backENDV2')  # Home V2 API（逐层传递）

    # 启动 Web 页面服务线程 (端口 9003)
    web_thread = threading.Thread(target=run_web_server, name='WebServer', daemon=True)
    web_thread.start()

    # 启动任务调度器
    scheduler = get_scheduler()
    scheduler.start()
    print("✅ 任务调度器已启动")

    # 启动后端 API (主线程, 端口 9001)
    # 多线程模式下必须关闭 reloader，否则进程自我重启会导致 Web 线程被重建
    # 只监听本机：对外访问统一走 9003（带登录校验）
    app.run(debug=False, port=9001, host='127.0.0.1', threaded=True, use_reloader=False)


if __name__ == '__main__':
    blankEndApi()