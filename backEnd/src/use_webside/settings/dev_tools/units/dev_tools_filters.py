"""
开发者工具筛选数据模块
提供 Steam 账号列表、悠悠有品/BUFF 配置账号列表的查询功能
"""
from flask import jsonify, request
from src.units.log import Log
from src.db_manager.database import DatabaseManager
import json


class DevToolsFilters:
    """开发者工具筛选类 - 提供 Steam 账号数据与按 key1/key2 的配置账号数据"""

    @staticmethod
    def get_config_accounts():
        """获取指定 key1、key2 的配置账号列表（用于悠悠有品/BUFF 映射下拉框）
        请求参数: key1（必填，如 youpin / buff）, key2（可选，默认 config）
        返回: data 为 [{ dataID, dataName, steamID }, ...]
        """
        try:
            key1 = request.args.get('key1', '').strip()
            key2 = request.args.get('key2', 'config').strip() or 'config'
            if not key1:
                return jsonify({
                    'success': False,
                    'error': '缺少参数 key1（如 youpin、buff）'
                }), 400
            db = DatabaseManager()
            sql = """
                SELECT dataID, dataName, value, steamID
                FROM config
                WHERE key1 = ? AND key2 = ?
                ORDER BY dataID
            """
            results = db.execute_query(sql, (key1, key2))
            accounts = []
            if results:
                for row in results:
                    data_id = row[0]
                    data_name = row[1] if row[1] else ''
                    value_json = row[2] if len(row) > 2 else None
                    steam_id = row[3] if len(row) > 3 and row[3] else None
                    if not steam_id and value_json:
                        try:
                            config_data = json.loads(value_json)
                            steam_id = (
                                config_data.get('steamID')
                                or config_data.get('steamId')
                                or config_data.get('yyyp_steamId')
                                or ''
                            )
                        except Exception:
                            steam_id = ''
                    if not steam_id:
                        steam_id = ''
                    if not data_name:
                        data_name = steam_id or str(data_id)
                    accounts.append({
                        'dataID': data_id,
                        'dataName': data_name,
                        'steamID': steam_id
                    })
            return jsonify({'success': True, 'data': accounts}), 200
        except Exception as e:
            Log().write_log(f"查询配置账号列表失败: {str(e)}", 'error')
            return jsonify({
                'success': False,
                'error': f'查询失败: {str(e)}'
            }), 500

    @staticmethod
    def get_steam_accounts():
        """获取所有 Steam 账号配置（key1='steam' AND key2='config'）"""
        try:
            classid_filter = request.args.get('classid', '')

            db = DatabaseManager()

            steam_config_sql = """
            SELECT dataID, dataName, value, steamID
            FROM config
            WHERE key1 = 'steam' AND key2 = 'config'
            ORDER BY dataID
            """

            results = db.execute_query(steam_config_sql, ())

            steam_ids = []

            if results:
                for row in results:
                    data_id = row[0]
                    data_name = row[1] if row[1] else None
                    value_json = row[2] if len(row) > 2 else None
                    steam_id_from_field = row[3] if len(row) > 3 else None

                    steam_id = steam_id_from_field
                    if not steam_id and value_json:
                        try:
                            config_data = json.loads(value_json)
                            steam_id = config_data.get('steamID')
                        except:
                            pass

                    if not steam_id:
                        continue

                    if not data_name:
                        data_name = steam_id

                    # steamID 来自 config 表（可被用户写入），classid 来自请求参数，都要参数化
                    if classid_filter:
                        count_sql = """
                        SELECT COUNT(*)
                        FROM steam_inventory
                        WHERE data_user = ? AND if_inventory = '1' AND classid = ?
                        """
                        count_params = (steam_id, classid_filter)
                    else:
                        count_sql = """
                        SELECT COUNT(*)
                        FROM steam_inventory
                        WHERE data_user = ? AND if_inventory = '1'
                        """
                        count_params = (steam_id,)

                    count_result = db.execute_query(count_sql, count_params)
                    item_count = count_result[0][0] if count_result else 0

                    steam_ids.append({
                        'dataID': data_id,
                        'dataName': data_name,
                        'steamID': steam_id,
                        'item_count': item_count
                    })

            return jsonify({
                'success': True,
                'data': steam_ids
            }), 200

        except Exception as e:
            Log().write_log(f"查询Steam账号列表失败: {str(e)}", 'error')
            return jsonify({
                'success': False,
                'error': f'查询失败: {str(e)}'
            }), 500
