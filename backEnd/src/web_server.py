"""
Web 页面服务 (端口 9003)

从原独立的 WebServer 合并而来：提供 WebSite/dist 静态页面 (SPA)，
并把 /api、/spider 请求分别代理到后端 (9001) 和爬虫服务 (9002)。
由 backEnd 在独立线程中启动。
"""
import os
import sys
import logging

import requests
from flask import Flask, send_from_directory, request, Response, jsonify

from src.units import access_guard

# 代理目标
BACKEND_URL = 'http://127.0.0.1:9001'
SPIDER_URL = 'http://127.0.0.1:9002'


def get_static_folder():
    """获取前端静态文件目录 (WebSite/dist)"""
    if getattr(sys, 'frozen', False):
        # 打包后: 前端资源经 --add-data 嵌入 exe，运行时解压到 sys._MEIPASS
        base_path = sys._MEIPASS
        return os.path.join(base_path, 'WebSite', 'dist')

    # 开发环境: 本文件位于 backEnd/src/，上溯三级到仓库根目录
    repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    return os.path.join(repo_root, 'WebSite', 'dist')


# 注意：不设置 static_folder / static_url_path，完全由自定义路由处理
web_app = Flask('web_server', static_folder=None, static_url_path=None)
# 前端与代理同源，不开放跨域（原先的 CORS(web_app) 会让任意网站读写全部接口）

# 转发给 9001/9002 时去掉的请求头：Host 由 requests 重新生成；Origin/Referer 已在这里校验过，
# 原样转发会让后端把外网访问时的局域网 Origin 当成跨站请求；其余是逐跳头，不应转发
_DROP_REQUEST_HEADERS = {'host', 'origin', 'referer', 'connection', 'keep-alive', 'transfer-encoding',
                         'te', 'trailer', 'upgrade', 'proxy-authorization', 'proxy-connection', 'content-length',
                         # 客户端自带的来源地址头不可信（可伪造来绕过登录失败节流），统一由代理重写
                         'x-real-ip', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto'}

# 只给 Spider 服务端直连用的接口，不经 9003 对外（返回完整的 CSQAQ ApiToken，前端用不到）
_INTERNAL_ONLY_API_SUFFIXES = ('/settings/data_source/csqaq/config',)


def _forward_headers():
    headers = {key: value for key, value in request.headers if key.lower() not in _DROP_REQUEST_HEADERS}
    headers['X-Real-IP'] = request.remote_addr or ''
    return headers


# 读超时（两次收到数据之间的最长间隔）。原来固定 30 秒，迁移/备份等长任务在前端显示失败、后台却还在跑
_CONNECT_TIMEOUT = 5
_READ_TIMEOUT = 300
_LONG_TASK_READ_TIMEOUT = 3600
_LONG_TASK_PATHS = ('migrateToMysql', 'migrateToSqlite', 'backupToMysql', 'executeSqlFile',
                    'database_manager/units/data/restore', 'database_manager/units/data/download',
                    'database_manager/units/data/backup',
                    'version_update/units/update/downloadUpdate', 'dev_tools/units/csqaq/fetchPriceHistory')


def _read_timeout(path):
    return _LONG_TASK_READ_TIMEOUT if any(key in path for key in _LONG_TASK_PATHS) else _READ_TIMEOUT


def _deny(kind, path):
    denied = access_guard.check_web_request(request, kind, path)
    if denied:
        return jsonify({'success': False, 'error': denied[0], 'message': denied[0]}), denied[1]
    return None
web_app.static_folder = get_static_folder()


@web_app.route('/api/<path:path>', methods=['GET', 'POST', 'PUT', 'DELETE', 'PATCH'])
def proxy_api(path):
    """代理 /api/* 请求到后端服务器 (9001)"""
    denied = _deny('api', path)
    if denied:
        return denied
    if path.rstrip('/').endswith(_INTERNAL_ONLY_API_SUFFIXES):
        return jsonify({'success': False, 'message': '该接口仅供内部服务使用'}), 403
    try:
        url = f'{BACKEND_URL}/{path}'

        # 一律流式转发：SSE 进度能实时到达前端，下载整库等大文件也不会整个读进内存
        resp = requests.request(
            method=request.method,
            url=url,
            headers=_forward_headers(),
            data=request.get_data(),
            params=request.args,
            allow_redirects=False,
            timeout=(_CONNECT_TIMEOUT, _read_timeout(path)),
            stream=True
        )

        # 返回响应
        excluded_headers = ['content-encoding', 'content-length', 'transfer-encoding', 'connection']
        headers = [(name, value) for name, value in resp.raw.headers.items()
                   if name.lower() not in excluded_headers]

        return Response(
            resp.iter_content(chunk_size=8192),
            resp.status_code,
            headers,
            direct_passthrough=True
        )
    except Exception as e:
        # 详细错误只打印在服务端，不回显给客户端（可能含内部地址等信息）
        print(f"API代理错误: {e}")
        return {'success': False, 'error': '后端服务暂时不可用，请稍后重试'}, 502


@web_app.route('/spider/<path:path>', methods=['GET', 'POST', 'PUT', 'DELETE', 'PATCH'])
def proxy_spider(path):
    """代理 /spider/* 请求到爬虫服务器 (9002)"""
    denied = _deny('spider', path)
    if denied:
        return denied
    try:
        url = f'{SPIDER_URL}/{path}'

        # 转发请求
        resp = requests.request(
            method=request.method,
            url=url,
            headers=_forward_headers(),
            data=request.get_data(),
            params=request.args,
            allow_redirects=False,
            timeout=(_CONNECT_TIMEOUT, _read_timeout(path)),
            stream=True  # 支持 SSE (Server-Sent Events)
        )

        # 返回响应
        excluded_headers = ['content-encoding', 'content-length', 'transfer-encoding', 'connection']
        headers = [(name, value) for name, value in resp.raw.headers.items()
                   if name.lower() not in excluded_headers]

        return Response(resp.iter_content(chunk_size=1024), resp.status_code, headers)
    except Exception as e:
        print(f"Spider代理错误: {e}")
        return {'success': False, 'error': 'Spider 服务暂时不可用，请稍后重试'}, 502


@web_app.route('/', defaults={'path': ''})
@web_app.route('/<path:path>')
def serve_static(path):
    """
    提供静态文件服务
    - 如果文件存在，返回文件
    - 如果文件不存在，返回 index.html（用于 SPA 前端路由）
    """
    # 如果是根路径，直接返回 index.html
    if path == '':
        return send_from_directory(web_app.static_folder, 'index.html')

    # 构建完整的文件路径
    static_file_path = os.path.join(web_app.static_folder, path)

    # 如果文件存在且是文件（不是目录），返回该文件
    if os.path.exists(static_file_path) and os.path.isfile(static_file_path):
        return send_from_directory(web_app.static_folder, path)

    # SPA fallback - 所有未匹配的路由返回 index.html（支持 /inventory、/settings 等前端路由）
    return send_from_directory(web_app.static_folder, 'index.html')


def run_web_server():
    """在独立线程中启动 Web 页面服务 (端口 9003)"""
    # 开发环境下若未构建前端 (dist 不存在)，则跳过，把 9003 让给 Vite 开发服务器
    if not os.path.exists(web_app.static_folder):
        print(f"⚠️  未找到前端构建目录，跳过 Web 页面服务: {web_app.static_folder}")
        return

    # 禁用 werkzeug 的 HTTP 请求日志
    logging.getLogger('werkzeug').setLevel(logging.ERROR)

    print("=" * 50)
    print("🌐 Web 页面服务已启动 (线程)")
    print(f"📁 静态文件目录: {os.path.abspath(web_app.static_folder)}")
    print(f"🔗 访问地址: http://localhost:9003")
    print(f"🔗 访问地址: http://127.0.0.1:9003")
    # 「外网访问」开关决定监听地址（改开关后需重启生效）；开了外网但没开登录验证时，外部请求会被 access_guard 拒绝
    host = '0.0.0.0' if access_guard.external_access_enabled() else '127.0.0.1'
    if host == '0.0.0.0':
        print("🔗 已开启外网访问，监听 0.0.0.0:9003")
        if not access_guard.login_enabled():
            print("⚠️  已开启外网访问但未开启登录验证：外部设备的接口请求将被拒绝，请在「系统设置」中开启登录验证")
    print("=" * 50)

    # 线程内运行，必须关闭 reloader（reloader 仅能在主线程工作）
    web_app.run(debug=False, port=9003, host=host, threaded=True, use_reloader=False)
