"""
系统设置 - 登录设置模块
提供登录验证配置的查询、保存和验证功能
（从 login_settings.py 移植，ConfigModel → Date_base 原生 SQL）
"""
from flask import jsonify, request
from src.units.log import Log
from src.db_manager.database import DatabaseManager
from src.units import access_guard
import hashlib
import hmac
import os
import threading
import time
import traceback

# scrypt 参数（n=2^14, r=8, p=1 约需 16MB 内存）
_SCRYPT_N, _SCRYPT_R, _SCRYPT_P, _SCRYPT_DKLEN = 2 ** 14, 8, 1, 32

# 登录失败节流：同一来源连续失败 5 次锁 5 分钟（进程内字典）
_FAIL_LIMIT = 5
_LOCK_SECONDS = 300
_fail_lock = threading.Lock()
_fail_records = {}  # client_key -> [连续失败次数, 锁定截止时间]


class SystemSettingsLogin:
    """系统设置登录类 - 登录验证配置"""

    @staticmethod
    def _get_config_value(db, key1, key2, default_value=None):
        """从config表获取配置值"""
        results = db.execute_query("SELECT value FROM config WHERE key1 = ? AND key2 = ?", (key1, key2))
        if results:
            return results[0][0]
        return default_value

    @staticmethod
    def _set_config_value(db, key1, key2, value, data_name=None):
        """设置config表配置值（存在则更新，不存在则插入）"""
        results = db.execute_query("SELECT dataID FROM config WHERE key1 = ? AND key2 = ?", (key1, key2))
        if results:
            if data_name:
                db.execute_update("UPDATE config SET value = ?, dataName = ? WHERE key1 = ? AND key2 = ?",
                                  (value, data_name, key1, key2))
            else:
                db.execute_update("UPDATE config SET value = ? WHERE key1 = ? AND key2 = ?", (value, key1, key2))
        else:
            db.execute_update("INSERT INTO config (key1, key2, value, dataName, status) VALUES (?, ?, ?, ?, '1')",
                              (key1, key2, value, data_name or ''))

    @staticmethod
    def _hash_password(password):
        """scrypt 哈希（随机盐），格式 scrypt$<salt_hex>$<hash_hex>"""
        salt = os.urandom(16)
        digest = hashlib.scrypt(password.encode(), salt=salt, n=_SCRYPT_N, r=_SCRYPT_R, p=_SCRYPT_P, dklen=_SCRYPT_DKLEN)
        return f"scrypt${salt.hex()}${digest.hex()}"

    @staticmethod
    def _verify_password(password, hashed):
        """验证密码；兼容旧版不加盐的 MD5。返回 (是否通过, 是否需要升级为 scrypt)"""
        if not password or not hashed:
            return False, False
        if hashed.startswith('scrypt$'):
            try:
                _, salt_hex, hash_hex = hashed.split('$', 2)
                digest = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt_hex),
                                        n=_SCRYPT_N, r=_SCRYPT_R, p=_SCRYPT_P, dklen=len(bytes.fromhex(hash_hex)))
            except (ValueError, TypeError):
                return False, False
            return hmac.compare_digest(digest.hex(), hash_hex), False
        # 旧格式：32 位 MD5 十六进制
        ok = hmac.compare_digest(hashlib.md5(password.encode()).hexdigest(), hashed)
        return ok, ok

    @staticmethod
    def _check_password(db, password):
        """校验密码是否与已保存的一致；旧 MD5 哈希校验通过后自动升级为 scrypt"""
        stored = SystemSettingsLogin._get_config_value(db, 'user', 'password', '')
        ok, need_upgrade = SystemSettingsLogin._verify_password(password, stored)
        if ok and need_upgrade:
            try:
                SystemSettingsLogin._set_config_value(db, 'user', 'password',
                                                      SystemSettingsLogin._hash_password(password), '登录密码')
                Log().write_log("登录密码哈希已从 MD5 升级为 scrypt", 'info')
            except Exception as e:
                Log().write_log(f"升级登录密码哈希失败: {e}", 'error')
        return ok

    @staticmethod
    def _client_key():
        """节流用的来源标识：经 9003 / Vite 代理转发时取代理写入的真实地址"""
        addr = request.remote_addr or ''
        if access_guard.is_loopback_addr(addr):
            forwarded = request.headers.get('X-Real-IP') or \
                (request.headers.get('X-Forwarded-For') or '').split(',')[-1].strip()
            if forwarded:
                return forwarded
        return addr

    @staticmethod
    def _locked_seconds(key):
        """该来源还要锁多少秒（0 表示未锁定）"""
        with _fail_lock:
            record = _fail_records.get(key)
            if record and record[1] > time.time():
                return int(record[1] - time.time()) + 1
            return 0

    @staticmethod
    def _record_failure(key):
        with _fail_lock:
            record = _fail_records.get(key)
            if not record or (record[1] and record[1] <= time.time()):
                record = [0, 0]
            record[0] += 1
            if record[0] >= _FAIL_LIMIT:
                record[1] = time.time() + _LOCK_SECONDS
            _fail_records[key] = record

    @staticmethod
    def _record_success(key):
        with _fail_lock:
            _fail_records.pop(key, None)

    @staticmethod
    def _locked_response(seconds):
        return jsonify({
            'success': False,
            'message': f'密码错误次数过多，请 {seconds} 秒后再试'
        }), 429

    @staticmethod
    def get_settings():
        """获取登录设置"""
        try:
            db = DatabaseManager()

            enable_login_value = SystemSettingsLogin._get_config_value(db, 'user', 'login', '0')
            enable_login = enable_login_value == '1'

            username = SystemSettingsLogin._get_config_value(db, 'user', 'username', '')

            external_access_value = SystemSettingsLogin._get_config_value(db, 'user', 'external_access', '0')
            allow_external_access = external_access_value == '1'

            return jsonify({
                'success': True,
                'data': {
                    'enableLogin': enable_login,
                    'username': username,
                    'password': '',
                    'allowExternalAccess': allow_external_access,
                    # 前端路由守卫以此判断是否已登录（会话在服务端校验，不再信任 localStorage）
                    'sessionValid': access_guard.request_has_session(request)
                },
                'message': '获取登录设置成功'
            }), 200

        except Exception as e:
            Log().write_log(f"获取登录设置失败: {str(e)}", 'error')
            Log().write_log(traceback.format_exc(), 'error')
            return jsonify({
                'success': False,
                'message': '获取登录设置失败，详情请查看后端日志'
            }), 500

    @staticmethod
    def save_settings():
        """保存登录设置"""
        try:
            data = request.get_json()

            enable_login = data.get('enableLogin', False)
            username = data.get('username', '')
            password = data.get('password', '')
            allow_external_access = data.get('allowExternalAccess', False)
            current_password = data.get('currentPassword', '')

            db = DatabaseManager()
            login_on = SystemSettingsLogin._get_config_value(db, 'user', 'login', '0') == '1'
            stored_username = SystemSettingsLogin._get_config_value(db, 'user', 'username', '') or ''
            has_password = bool(SystemSettingsLogin._get_config_value(db, 'user', 'password', ''))
            external_on = SystemSettingsLogin._get_config_value(db, 'user', 'external_access', '0') == '1'

            if enable_login:
                if not username:
                    return jsonify({
                        'success': False,
                        'message': '启用登录验证时，用户名不能为空'
                    }), 400

                # 已设置过密码时留空表示不修改
                if not password and not (login_on and has_password):
                    return jsonify({
                        'success': False,
                        'message': '启用登录验证时，密码不能为空'
                    }), 400

            # 已开启登录时，改用户名 / 改密码 / 关闭登录 / 改外网开关都要先验证当前密码
            security_change = (not enable_login or bool(password)
                               or (bool(username) and username != stored_username)
                               or bool(allow_external_access) != external_on)
            if login_on and security_change:
                client = SystemSettingsLogin._client_key()
                locked = SystemSettingsLogin._locked_seconds(client)
                if locked:
                    return SystemSettingsLogin._locked_response(locked)
                if not SystemSettingsLogin._check_password(db, current_password):
                    SystemSettingsLogin._record_failure(client)
                    Log().write_log(f"保存登录设置被拒绝: 当前密码错误 - 来源 {client}", 'warning')
                    return jsonify({
                        'success': False,
                        'message': '当前密码错误'
                    }), 403
                SystemSettingsLogin._record_success(client)

            SystemSettingsLogin._set_config_value(db, 'user', 'login', '1' if enable_login else '0', '登录验证开关')

            if username:
                SystemSettingsLogin._set_config_value(db, 'user', 'username', username, '登录用户名')

            if password:
                hashed_password = SystemSettingsLogin._hash_password(password)
                SystemSettingsLogin._set_config_value(db, 'user', 'password', hashed_password, '登录密码')
                # 改密码后让所有旧会话失效
                access_guard.rotate_session_secret(db)

            SystemSettingsLogin._set_config_value(db, 'user', 'external_access', '1' if allow_external_access else '0', '外网访问开关')
            access_guard.invalidate_settings_cache()

            Log().write_log(f"登录设置已保存: enableLogin={enable_login}, username={username}, allowExternalAccess={allow_external_access}", 'info')

            response = jsonify({
                'success': True,
                'message': '登录设置保存成功'
            })
            # 能保存设置说明当前操作者已获授权；开启登录时直接给他发会话，免得保存后立刻被踢回登录页
            if enable_login:
                access_guard.set_session_cookie(response, access_guard.create_session_token())
            return response, 200

        except Exception as e:
            Log().write_log(f"保存登录设置失败: {str(e)}", 'error')
            Log().write_log(traceback.format_exc(), 'error')
            return jsonify({
                'success': False,
                'message': '保存登录设置失败，详情请查看后端日志'
            }), 500

    @staticmethod
    def verify_login():
        """验证登录"""
        try:
            data = request.get_json()
            username = data.get('username', '')
            password = data.get('password', '')

            if not username or not password:
                return jsonify({
                    'success': False,
                    'message': '用户名和密码不能为空'
                }), 400

            db = DatabaseManager()

            enable_login_value = SystemSettingsLogin._get_config_value(db, 'user', 'login', '0')
            if enable_login_value != '1':
                return jsonify({
                    'success': False,
                    'message': '登录验证未启用'
                }), 403

            client = SystemSettingsLogin._client_key()
            locked = SystemSettingsLogin._locked_seconds(client)
            if locked:
                return SystemSettingsLogin._locked_response(locked)

            stored_username = SystemSettingsLogin._get_config_value(db, 'user', 'username', '')

            if username != stored_username:
                SystemSettingsLogin._record_failure(client)
                Log().write_log(f"登录失败: 用户名错误 - {username} - 来源 {client}", 'warning')
                return jsonify({
                    'success': False,
                    'message': '用户名或密码错误'
                }), 401

            if not SystemSettingsLogin._check_password(db, password):
                SystemSettingsLogin._record_failure(client)
                Log().write_log(f"登录失败: 密码错误 - 用户: {username} - 来源 {client}", 'warning')
                return jsonify({
                    'success': False,
                    'message': '用户名或密码错误'
                }), 401

            SystemSettingsLogin._record_success(client)
            Log().write_log(f"登录成功: {username}", 'info')

            response = jsonify({
                'success': True,
                'message': '登录成功'
            })
            access_guard.set_session_cookie(response, access_guard.create_session_token())
            return response, 200

        except Exception as e:
            Log().write_log(f"登录验证失败: {str(e)}", 'error')
            Log().write_log(traceback.format_exc(), 'error')
            return jsonify({
                'success': False,
                'message': '登录验证失败，详情请查看后端日志'
            }), 500

    @staticmethod
    def logout():
        """退出登录：清除会话 cookie"""
        response = jsonify({'success': True, 'message': '已退出登录'})
        access_guard.clear_session_cookie(response)
        return response, 200
