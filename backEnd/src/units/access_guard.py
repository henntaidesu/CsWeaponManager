"""
访问控制：Host/Origin 校验 + 登录会话

- 9001 / 9002 只给本机用：只接受 Host 为回环名的请求（防 DNS rebinding），
  拒绝来自其他网站的跨站请求（防 CSRF）。
- 9003 是唯一对外的入口：开启登录验证后，/api 与 /spider 需要有效会话；
  未开启登录验证时，只允许本机访问。
- 会话令牌 = 过期时间 + HMAC 签名，密钥存在 config 表里，重启后会话仍有效；
  修改登录密码时轮换密钥，旧会话全部失效。
"""
import hashlib
import hmac
import secrets
import threading
import time
from urllib.parse import urlsplit

SESSION_COOKIE = 'cswm_session'
SESSION_MAX_AGE = 24 * 60 * 60

_LOOPBACK_HOSTNAMES = {'localhost', '127.0.0.1', '::1'}
_LOOPBACK_ADDRS = {'127.0.0.1', '::1', '::ffff:127.0.0.1'}

_settings_lock = threading.RLock()  # _load_settings 持锁时会调 rotate_session_secret，必须可重入
_settings_cache = {'loaded_at': 0.0, 'login': False, 'external': False, 'secret': None}
_SETTINGS_TTL = 3


def _hostname(host_or_url):
    """从 'host:port' 或 'scheme://host:port' 里取出小写主机名"""
    if not host_or_url:
        return ''
    if '://' not in host_or_url:
        host_or_url = '//' + host_or_url
    try:
        return (urlsplit(host_or_url).hostname or '').lower()
    except ValueError:
        return ''


def is_loopback_host(host):
    return _hostname(host) in _LOOPBACK_HOSTNAMES


def is_loopback_addr(addr):
    return (addr or '') in _LOOPBACK_ADDRS


def is_cross_site(request):
    """浏览器发来的跨站请求（其他网站上的页面发起）"""
    if request.headers.get('Sec-Fetch-Site', '').lower() == 'cross-site':
        return True
    origin = request.headers.get('Origin')
    if origin is None:
        return False
    # Origin 必须与本次请求的 Host 完全同源（含端口）；'null' 等异常值一律视为跨站
    try:
        parts = urlsplit(origin)
    except ValueError:
        return True
    return not parts.netloc or parts.netloc.lower() != (request.host or '').lower()


def check_local_service(request):
    """9001 / 9002 的前置校验；返回 None 表示放行，否则返回 (提示, 状态码)"""
    if not is_loopback_host(request.host):
        return '拒绝访问：该服务只允许通过本机地址访问', 403
    origin = request.headers.get('Origin')
    if origin is not None and not is_loopback_host(origin):
        return '拒绝访问：不允许跨站请求', 403
    if request.headers.get('Sec-Fetch-Site', '').lower() == 'cross-site':
        return '拒绝访问：不允许跨站请求', 403
    return None


# ---------------------------------------------------------------- 设置读取

def _read_config(db, key2, default=None):
    rows = db.execute_query("SELECT value FROM config WHERE key1 = ? AND key2 = ?", ('user', key2))
    return rows[0][0] if rows else default


def _load_settings(force=False):
    now = time.time()
    with _settings_lock:
        if not force and now - _settings_cache['loaded_at'] < _SETTINGS_TTL:
            return dict(_settings_cache)
        try:
            from src.db_manager.database import DatabaseManager
            db = DatabaseManager()
            _settings_cache['login'] = _read_config(db, 'login', '0') == '1'
            _settings_cache['external'] = _read_config(db, 'external_access', '0') == '1'
            secret = _read_config(db, 'session_secret')
            if not secret:
                secret = rotate_session_secret(db)
            _settings_cache['secret'] = secret
            _settings_cache['loaded_at'] = now
        except Exception:
            # 数据库暂不可用（例如迁移中）时沿用上一次读到的值；从未读到过则按「开启登录」处理，宁可拒绝
            if _settings_cache['loaded_at'] == 0:
                _settings_cache['login'] = True
        return dict(_settings_cache)


def invalidate_settings_cache():
    with _settings_lock:
        _settings_cache['loaded_at'] = 0.0


def login_enabled():
    return _load_settings()['login']


def external_access_enabled():
    return _load_settings()['external']


def rotate_session_secret(db=None):
    """生成新的会话密钥并写入 config 表（旧会话全部失效）"""
    from src.db_manager.database import DatabaseManager
    db = db or DatabaseManager()
    secret = secrets.token_hex(32)
    rows = db.execute_query("SELECT dataID FROM config WHERE key1 = ? AND key2 = ?", ('user', 'session_secret'))
    if rows:
        db.execute_update("UPDATE config SET value = ? WHERE key1 = ? AND key2 = ?", (secret, 'user', 'session_secret'))
    else:
        db.execute_update(
            "INSERT INTO config (key1, key2, value, dataName, status) VALUES (?, ?, ?, ?, ?)",
            ('user', 'session_secret', secret, '登录会话签名密钥', '1'))
    with _settings_lock:
        _settings_cache['secret'] = secret
    return secret


# ---------------------------------------------------------------- 会话令牌

def _sign(secret, expires):
    return hmac.new(secret.encode(), str(expires).encode(), hashlib.sha256).hexdigest()


def create_session_token():
    secret = _load_settings(force=True)['secret']
    expires = int(time.time()) + SESSION_MAX_AGE
    return f"{expires}.{_sign(secret, expires)}"


def is_valid_session(token):
    if not token or '.' not in token:
        return False
    expires_str, sig = token.split('.', 1)
    if not expires_str.isdigit() or int(expires_str) < time.time():
        return False
    secret = _load_settings()['secret']
    if not secret:
        return False
    return hmac.compare_digest(sig, _sign(secret, int(expires_str)))


def request_has_session(request):
    return is_valid_session(request.cookies.get(SESSION_COOKIE))


def set_session_cookie(response, token):
    response.set_cookie(SESSION_COOKIE, token, max_age=SESSION_MAX_AGE,
                        httponly=True, samesite='Strict', path='/')
    return response


def clear_session_cookie(response):
    response.delete_cookie(SESSION_COOKIE, path='/', samesite='Strict')
    return response


# ---------------------------------------------------------------- 9003 入口校验

# 不需要登录就能访问的接口（登录页本身要用到的，以及更新重启时的健康检查）
_PUBLIC_API_SUFFIXES = (
    '/system_settings/units/login/getSettings',
    '/system_settings/units/login/verify',
    '/system_settings/units/login/logout',
    '/backENDV2/health',
)
_PUBLIC_SPIDER_PATHS = ('health',)


def check_web_request(request, kind, path):
    """
    9003 上 /api、/spider 请求的校验。kind 为 'api' 或 'spider'，path 为去掉前缀后的路径。
    返回 None 表示放行，否则返回 (提示, 状态码)。
    """
    if is_cross_site(request):
        return '拒绝访问：不允许跨站请求', 403

    is_public = (kind == 'api' and path.endswith(_PUBLIC_API_SUFFIXES)) or \
                (kind == 'spider' and path.strip('/') in _PUBLIC_SPIDER_PATHS)
    local = is_loopback_addr(request.remote_addr) and is_loopback_host(request.host)

    if login_enabled():
        if is_public or request_has_session(request):
            return None
        return '未登录或登录已过期，请重新登录', 401

    # 未开启登录验证：只允许本机直接访问
    if local:
        return None
    return '外网访问需要先在「系统设置」中开启登录验证', 403
