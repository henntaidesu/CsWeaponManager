"""
数据源操作模块
提供数据源的连接测试、数据采集、启用/禁用切换功能
"""
from flask import jsonify, request
from src.units.log import Log
from src.db_manager.database import DatabaseManager
import time
import random
from datetime import datetime
import json
import re


# ---------------------------------------------------------------- 凭据打码
# 列表接口返回的 config 里，凭据类字段只给打码值；前端原样提交打码值时保存处保留原值
MASK_PREFIX = '******'
_MASKED_RE = re.compile(r'^\*{6}.{0,4}$', re.S)
_SENSITIVE_KEYWORDS = ('cookie', 'token', 'password', 'sessionid', 'authorization', 'secret', 'api_key', 'apikey')
_SENSITIVE_EXACT = {'sk'}


def is_sensitive_key(key):
    """按字段名判断是否凭据类字段（悠悠的 yyyp_ 前缀忽略；*Method 这类取值方式字段除外）"""
    k = str(key or '').lower()
    if k.startswith('yyyp_'):
        k = k[5:]
    if k.endswith('method'):
        return False
    return k in _SENSITIVE_EXACT or any(word in k for word in _SENSITIVE_KEYWORDS)


def mask_secret(value):
    """打码为 ******后4位；短值只给 ******"""
    s = str(value)
    return MASK_PREFIX + (s[-4:] if len(s) > 8 else '')


def is_masked(value):
    return isinstance(value, str) and bool(_MASKED_RE.match(value))


def mask_config(config):
    """返回打码后的 config 副本（只处理非空字符串值）"""
    if not isinstance(config, dict):
        return config
    return {k: (mask_secret(v) if is_sensitive_key(k) and isinstance(v, str) and v else v)
            for k, v in config.items()}


def restore_masked(new_config, old_config):
    """
    新提交的 config 里仍是打码值的字段，换回数据库里的原值。
    优先取同名字段；没有同名字段（前端换了字段名，例如 cookie → baseCookies）时，
    按「打码后相同」在原凭据里找唯一匹配；都找不到就丢弃该字段，避免把打码值写进库。
    """
    if not isinstance(new_config, dict):
        return new_config
    old_config = old_config if isinstance(old_config, dict) else {}
    merged = {}
    for key, value in new_config.items():
        if not is_masked(value):
            merged[key] = value
            continue
        old_value = old_config.get(key)
        if isinstance(old_value, str) and old_value and mask_secret(old_value) == value:
            merged[key] = old_value
            continue
        candidates = {v for k, v in old_config.items()
                      if is_sensitive_key(k) and isinstance(v, str) and v and mask_secret(v) == value}
        if len(candidates) == 1:
            merged[key] = candidates.pop()
        else:
            Log().write_log(f"数据源保存：字段 {key} 为打码值且找不到原值，已忽略该字段", 'warning')
    return merged


class DataSourceOps:
    """数据源操作类 - 提供测试、采集、切换功能"""

    @staticmethod
    def test_connection():
        """测试数据源连接"""
        try:
            data = request.get_json()

            datasource_type = data.get('type', '')
            api_url = data.get('apiUrl', '')

            if not api_url:
                return jsonify({
                    'success': False,
                    'message': 'API地址不能为空'
                }), 400

            # 模拟连接测试
            time.sleep(1)

            return jsonify({
                'success': True,
                'message': '连接测试成功',
                'data': {
                    'latency': '150ms',
                    'status': 'online'
                }
            }), 200

        except Exception as e:
            Log().write_log(f"测试数据源连接失败: {str(e)}", 'error')
            return jsonify({
                'success': False,
                'message': '连接测试失败，详情请查看后端日志'
            }), 500

    @staticmethod
    def collect_data_source(data_id):
        """启动数据源采集"""
        try:
            data = request.get_json()

            # 验证数据源是否存在且启用
            db = DatabaseManager()
            result = db.execute_query("SELECT dataName, status FROM config WHERE dataID = ? LIMIT 1", (data_id,))

            if not result:
                return jsonify({
                    'success': False,
                    'message': '数据源不存在'
                }), 404

            data_name = result[0][0]
            status = result[0][1]

            if status != '1':
                return jsonify({
                    'success': False,
                    'message': '数据源未启用，无法采集'
                }), 400

            Log().write_log(f"开始采集数据源: {data_name} (ID: {data_id})", 'info')

            # 模拟采集
            time.sleep(2)
            collected_count = random.randint(50, 500)

            Log().write_log(f"采集完成: {data_name}, 采集到 {collected_count} 条数据", 'info')

            return jsonify({
                'success': True,
                'message': f'数据源 {data_name} 采集完成',
                'data': {
                    'dataSourceId': data_id,
                    'dataSourceName': data_name,
                    'count': collected_count,
                    'startTime': datetime.now().isoformat(),
                    'status': 'completed'
                }
            }), 200

        except Exception as e:
            Log().write_log(f"采集数据源失败: {str(e)}", 'error')
            return jsonify({
                'success': False,
                'message': '采集失败，详情请查看后端日志'
            }), 500

    @staticmethod
    def toggle_data_source(data_id):
        """切换数据源启用状态"""
        try:
            data = request.get_json()
            enabled = data.get('enabled', True)
            status = '1' if enabled else '0'

            DatabaseManager().execute_update("UPDATE config SET status = ? WHERE dataID = ?", (status, data_id))

            return jsonify({
                'success': True,
                'message': f'数据源已{"启用" if enabled else "禁用"}'
            }), 200

        except Exception as e:
            Log().write_log(f"切换数据源状态失败: {str(e)}", 'error')
            return jsonify({
                'success': False,
                'message': '服务器错误，详情请查看后端日志'
            }), 500

    @staticmethod
    def pause_data_source():
        """按平台类型 + steamID 暂停数据源（供 Spider 在账号需要重新登录时回调）。"""
        try:
            data = request.get_json() or {}
            source_type = str(data.get("type") or "").strip()
            steam_id = str(data.get("steamID") or "").strip()
            reason = str(data.get("reason") or "").strip()
            if not source_type or not steam_id:
                return jsonify({
                    'success': False,
                    'message': 'type 和 steamID 不能为空'
                }), 400

            db = DatabaseManager()
            rows = db.execute_query(
                "SELECT dataID, dataName FROM config WHERE key1 = ? AND key2 = 'config' AND steamID = ? ORDER BY dataID DESC LIMIT 1",
                (source_type, steam_id),
            )
            if not rows:
                return jsonify({
                    'success': False,
                    'message': f'未找到 type={source_type}, steamID={steam_id} 的数据源'
                }), 404

            data_id, data_name = rows[0]
            db.execute_update("UPDATE config SET status = '0' WHERE dataID = ?", (int(data_id),))

            Log().write_log(
                f"数据源已自动暂停: {data_name} (ID: {data_id}, type: {source_type}, steamID: {steam_id})，原因: {reason or '未提供'}",
                'warning'
            )
            return jsonify({
                'success': True,
                'message': f'数据源 {data_name} 已暂停',
                'data': {'dataID': data_id, 'steamID': steam_id}
            }), 200
        except Exception as e:
            Log().write_log(f"暂停数据源失败: {str(e)}", 'error')
            return jsonify({
                'success': False,
                'message': '服务器错误，详情请查看后端日志'
            }), 500

    @staticmethod
    def update_c5_access_token():
        """按 steamID 更新 C5 数据源 config 中的 x_access_token。"""
        try:
            data = request.get_json() or {}
            steam_id = str(data.get("steamID") or "").strip()
            access_token = str(data.get("accessToken") or "").strip()
            if not steam_id or not access_token:
                return jsonify({
                    'success': False,
                    'message': 'steamID 和 accessToken 不能为空'
                }), 400

            db = DatabaseManager()
            rows = db.execute_query(
                "SELECT dataID, value FROM config WHERE key1 = 'c5game' AND key2 = 'config' AND steamID = ? ORDER BY dataID DESC LIMIT 1",
                (steam_id,),
            )
            if not rows:
                return jsonify({
                    'success': False,
                    'message': f'未找到 steamID={steam_id} 的 C5 数据源'
                }), 404

            data_id, value = rows[0]
            try:
                config = json.loads(value or "{}")
                if not isinstance(config, dict):
                    config = {}
            except Exception:
                config = {}

            config["x_access_token"] = access_token
            # 参数化写入：MySQL 会把字面量里的 \" 当转义吃掉，导致嵌套 JSON 损坏
            db.execute_update(
                "UPDATE config SET value = ? WHERE dataID = ? AND key2 = 'config'",
                (json.dumps(config, ensure_ascii=False), int(data_id)),
            )

            return jsonify({
                'success': True,
                'message': 'C5 accessToken 更新成功',
                'data': {'dataID': data_id, 'steamID': steam_id}
            }), 200
        except Exception as e:
            Log().write_log(f"更新 C5 accessToken 失败: {str(e)}", 'error')
            return jsonify({
                'success': False,
                'message': '服务器错误，详情请查看后端日志'
            }), 500
