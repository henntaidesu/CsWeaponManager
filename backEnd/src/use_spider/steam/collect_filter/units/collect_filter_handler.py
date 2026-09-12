"""
Steam 采集筛选项处理模块
提供 Spider 所需的筛选项同步与采集进度写入接口
"""
from datetime import datetime

from flask import jsonify, request
from src.db_manager.steam.model.steam_collect_filter import SteamCollectFilterModel


class CollectFilterHandler:

    @staticmethod
    def sync_filters():
        """
        同步 Steam 市场筛选项列表（来自 /market/appfilters/730）
        已存在的只刷新名称，不动采集进度
        """
        try:
            data = request.get_json()
            if not data or 'filters' not in data:
                return jsonify({'success': False, 'error': '请求数据格式错误，需要filters字段'}), 400

            filters = data['filters']
            if not isinstance(filters, list):
                return jsonify({'success': False, 'error': 'filters字段必须是数组'}), 400

            result = SteamCollectFilterModel.sync_filters(filters)
            return jsonify({
                'success': True,
                'message': f"同步完成：新增 {result['inserted']} 项，更新 {result['updated']} 项",
                'data': result
            }), 200
        except Exception as e:
            print(f"同步Steam筛选项失败: {e}")
            import traceback
            print(f"错误堆栈: {traceback.format_exc()}")
            return jsonify({'success': False, 'error': f'服务器错误: {str(e)}'}), 500

    @staticmethod
    def update_progress():
        """更新单个筛选项的采集进度（Spider 采完一个筛选就写一次）"""
        try:
            data = request.get_json() or {}
            tag = data.get('tag')
            if not tag:
                return jsonify({'success': False, 'error': '缺少tag字段'}), 400

            status = data.get('status') or SteamCollectFilterModel.STATUS_PENDING
            finished_at = data.get('finished_at')
            if status == SteamCollectFilterModel.STATUS_DONE and not finished_at:
                finished_at = datetime.now().strftime('%Y-%m-%d %H:%M:%S')

            ok = SteamCollectFilterModel.update_progress(
                tag=tag,
                status=status,
                total_count=int(data.get('total_count') or 0),
                fetched_count=int(data.get('fetched_count') or 0),
                finished_at=finished_at
            )
            return jsonify({'success': ok, 'message': '进度已更新' if ok else '未找到该筛选项'}), 200
        except Exception as e:
            print(f"更新Steam筛选项进度失败: {e}")
            import traceback
            print(f"错误堆栈: {traceback.format_exc()}")
            return jsonify({'success': False, 'error': f'服务器错误: {str(e)}'}), 500
