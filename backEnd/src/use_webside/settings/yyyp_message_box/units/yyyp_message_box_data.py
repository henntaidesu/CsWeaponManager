"""
YyypMessageBox Data 模块
提供悠悠有品消息盒子的数据查询端点
"""
from flask import jsonify, request
from src.db_manager.database import DatabaseManager


class YyypMessageBoxData:

    @staticmethod
    def get_message_data(page, limit):
        """获取消息列表数据（分页）"""
        try:
            db = DatabaseManager()
            offset = (page - 1) * limit

            sql_count = "SELECT COUNT(*) FROM yyyp_messagebox"
            result_count = db.execute_query(sql_count, ())
            total_count = result_count[0][0] if result_count else 0

            sql = f"""
            SELECT
                message_id,
                title,
                templateCode,
                imageType,
                readStatus,
                message_type,
                orderNo,
                showStyle,
                sentName,
                createTime,
                message_text,
                status,
                data_user
            FROM yyyp_messagebox
            ORDER BY createTime DESC
            LIMIT {limit} OFFSET {offset}
            """
            result = db.execute_query(sql, ())

            messages = []
            if result:
                for row in result:
                    messages.append({
                        'message_id': row[0],
                        'title': row[1],
                        'templateCode': row[2],
                        'imageType': row[3],
                        'readStatus': row[4],
                        'message_type': row[5],
                        'orderNo': row[6],
                        'showStyle': row[7],
                        'sentName': row[8],
                        'createTime': row[9],
                        'message_text': row[10],
                        'status': row[11],
                        'data_user': row[12]
                    })

            return jsonify({'success': True, 'data': messages, 'total': total_count}), 200

        except Exception as e:
            return jsonify({'success': False, 'message': str(e), 'data': [], 'total': 0}), 500

    @staticmethod
    def get_message_stats():
        """获取消息统计数据"""
        try:
            db = DatabaseManager()

            sql_total = "SELECT COUNT(*) FROM yyyp_messagebox"
            result_total = db.execute_query(sql_total, ())
            total_count = result_total[0][0] if result_total else 0

            sql_type = """
            SELECT message_type, COUNT(*) as count
            FROM yyyp_messagebox
            GROUP BY message_type
            """
            result_type = db.execute_query(sql_type, ())
            type_stats = {}
            if result_type:
                for row in result_type:
                    type_stats[str(row[0])] = row[1]

            sql_sent = """
            SELECT sentName, COUNT(*) as count
            FROM yyyp_messagebox
            WHERE sentName IS NOT NULL AND sentName != ''
            GROUP BY sentName
            ORDER BY count DESC
            """
            result_sent = db.execute_query(sql_sent, ())
            sent_stats = {}
            if result_sent:
                for row in result_sent:
                    sent_stats[row[0]] = row[1]

            sql_read = """
            SELECT readStatus, COUNT(*) as count
            FROM yyyp_messagebox
            GROUP BY readStatus
            """
            result_read = db.execute_query(sql_read, ())
            read_count = 0
            unread_count = 0
            if result_read:
                for row in result_read:
                    if row[0] == 1:
                        read_count = row[1]
                    elif row[0] == 0:
                        unread_count = row[1]

            return jsonify({
                'success': True,
                'data': {
                    'totalCount': total_count,
                    'typeStats': type_stats,
                    'sentStats': sent_stats,
                    'readCount': read_count,
                    'unreadCount': unread_count
                }
            }), 200

        except Exception as e:
            return jsonify({'success': False, 'message': str(e), 'data': {}}), 500

    @staticmethod
    def get_message_types():
        """获取所有消息类型（distinct sentName）"""
        try:
            db = DatabaseManager()
            sql = """
            SELECT DISTINCT sentName
            FROM yyyp_messagebox
            WHERE sentName IS NOT NULL AND sentName != ''
            ORDER BY sentName
            """
            result = db.execute_query(sql, ())

            types = []
            if result:
                for row in result:
                    if row[0]:
                        types.append(row[0])

            return jsonify({'success': True, 'data': types}), 200

        except Exception as e:
            return jsonify({'success': False, 'message': str(e), 'data': []}), 500

    @staticmethod
    def search_by_keyword():
        """根据关键词搜索消息"""
        try:
            data = request.get_json()
            keyword = data.get('keyword', '').strip()
            page = max(int(data.get('page', 1)), 1)
            page_size = max(int(data.get('page_size', 20)), 1)

            if not keyword:
                return jsonify({'success': False, 'message': '关键词不能为空', 'data': []}), 400

            like = f"%{keyword}%"
            kw_params = (like, like, like, like)
            offset = (page - 1) * page_size
            db = DatabaseManager()

            sql_count = f"""
            SELECT COUNT(*)
            FROM yyyp_messagebox
            WHERE title LIKE ?
               OR message_text LIKE ?
               OR orderNo LIKE ?
               OR sentName LIKE ?
            """
            result_count = db.execute_query(sql_count, kw_params)
            total_count = result_count[0][0] if result_count else 0

            sql = f"""
            SELECT
                message_id,
                title,
                templateCode,
                imageType,
                readStatus,
                message_type,
                orderNo,
                showStyle,
                sentName,
                createTime,
                message_text,
                status,
                data_user
            FROM yyyp_messagebox
            WHERE title LIKE ?
               OR message_text LIKE ?
               OR orderNo LIKE ?
               OR sentName LIKE ?
            ORDER BY createTime DESC
            LIMIT {page_size} OFFSET {offset}
            """
            result = db.execute_query(sql, kw_params)

            messages = []
            if result:
                for row in result:
                    messages.append({
                        'message_id': row[0],
                        'title': row[1],
                        'templateCode': row[2],
                        'imageType': row[3],
                        'readStatus': row[4],
                        'message_type': row[5],
                        'orderNo': row[6],
                        'showStyle': row[7],
                        'sentName': row[8],
                        'createTime': row[9],
                        'message_text': row[10],
                        'status': row[11],
                        'data_user': row[12]
                    })

            return jsonify({'success': True, 'data': messages, 'total': total_count}), 200

        except Exception as e:
            return jsonify({'success': False, 'message': str(e), 'data': []}), 500

    @staticmethod
    def search_by_time():
        """根据时间范围搜索消息"""
        try:
            data = request.get_json()
            start_date = data.get('start_date')
            end_date = data.get('end_date')
            page = max(int(data.get('page', 1)), 1)
            page_size = max(int(data.get('page_size', 20)), 1)

            if not start_date or not end_date:
                return jsonify({'success': False, 'message': '开始日期和结束日期不能为空', 'data': []}), 400

            date_params = (str(start_date), str(end_date))
            offset = (page - 1) * page_size
            db = DatabaseManager()

            sql_count = f"""
            SELECT COUNT(*)
            FROM yyyp_messagebox
            WHERE DATE(createTime) BETWEEN ? AND ?
            """
            result_count = db.execute_query(sql_count, date_params)
            total_count = result_count[0][0] if result_count else 0

            sql = f"""
            SELECT
                message_id,
                title,
                templateCode,
                imageType,
                readStatus,
                message_type,
                orderNo,
                showStyle,
                sentName,
                createTime,
                message_text,
                status,
                data_user
            FROM yyyp_messagebox
            WHERE DATE(createTime) BETWEEN ? AND ?
            ORDER BY createTime DESC
            LIMIT {page_size} OFFSET {offset}
            """
            result = db.execute_query(sql, date_params)

            messages = []
            if result:
                for row in result:
                    messages.append({
                        'message_id': row[0],
                        'title': row[1],
                        'templateCode': row[2],
                        'imageType': row[3],
                        'readStatus': row[4],
                        'message_type': row[5],
                        'orderNo': row[6],
                        'showStyle': row[7],
                        'sentName': row[8],
                        'createTime': row[9],
                        'message_text': row[10],
                        'status': row[11],
                        'data_user': row[12]
                    })

            return jsonify({'success': True, 'data': messages, 'total': total_count}), 200

        except Exception as e:
            return jsonify({'success': False, 'message': str(e), 'data': []}), 500

    @staticmethod
    def search_by_type():
        """根据消息类型（sentName）搜索"""
        try:
            data = request.get_json()
            message_types = data.get('message_types', [])
            page = max(int(data.get('page', 1)), 1)
            page_size = max(int(data.get('page_size', 20)), 1)

            if not message_types:
                return jsonify({'success': False, 'message': '消息类型不能为空', 'data': []}), 400

            if isinstance(message_types, str):
                message_types = [message_types]
            type_params = tuple(message_types)
            types_placeholders = ', '.join(['?'] * len(type_params))
            offset = (page - 1) * page_size
            db = DatabaseManager()

            sql_count = f"""
            SELECT COUNT(*)
            FROM yyyp_messagebox
            WHERE sentName IN ({types_placeholders})
            """
            result_count = db.execute_query(sql_count, type_params)
            total_count = result_count[0][0] if result_count else 0

            sql = f"""
            SELECT
                message_id,
                title,
                templateCode,
                imageType,
                readStatus,
                message_type,
                orderNo,
                showStyle,
                sentName,
                createTime,
                message_text,
                status,
                data_user
            FROM yyyp_messagebox
            WHERE sentName IN ({types_placeholders})
            ORDER BY createTime DESC
            LIMIT {page_size} OFFSET {offset}
            """
            result = db.execute_query(sql, type_params)

            messages = []
            if result:
                for row in result:
                    messages.append({
                        'message_id': row[0],
                        'title': row[1],
                        'templateCode': row[2],
                        'imageType': row[3],
                        'readStatus': row[4],
                        'message_type': row[5],
                        'orderNo': row[6],
                        'showStyle': row[7],
                        'sentName': row[8],
                        'createTime': row[9],
                        'message_text': row[10],
                        'status': row[11],
                        'data_user': row[12]
                    })

            return jsonify({'success': True, 'data': messages, 'total': total_count}), 200

        except Exception as e:
            return jsonify({'success': False, 'message': str(e), 'data': []}), 500
