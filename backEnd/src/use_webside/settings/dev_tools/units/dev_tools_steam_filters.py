# -*- coding: utf-8 -*-
"""
开发者工具 Steam 采集筛选项模块
给前端下拉框提供筛选项列表与采集进度，并支持把已完成项重置为待采
"""
from flask import jsonify, request

from src.db_manager.steam.model.steam_collect_filter import SteamCollectFilterModel


class DevToolsSteamFilters:
    """Steam 采集筛选项查询"""

    @staticmethod
    def get_filters():
        """
        列出筛选项（供前端多选下拉使用）

        查询参数:
            facet: 筛选维度，默认 ItemSet（收藏品）；传 all 表示不限
            status: 可选，pending / done
        """
        try:
            facet = request.args.get('facet', 'ItemSet')
            status = request.args.get('status')
            if facet == 'all':
                facet = None

            items = SteamCollectFilterModel.list_by_facet(facet=facet, status=status)
            done = sum(1 for i in items if i['status'] == SteamCollectFilterModel.STATUS_DONE)

            return jsonify({
                'success': True,
                'data': items,
                'summary': {'total': len(items), 'done': done, 'pending': len(items) - done}
            }), 200
        except Exception as e:
            print(f"获取Steam筛选项失败: {e}")
            import traceback
            print(f"错误堆栈: {traceback.format_exc()}")
            return jsonify({'success': False, 'message': f'服务器错误: {str(e)}'}), 500

    @staticmethod
    def reset_filters():
        """把指定筛选项重置为待采（不传 tags 则全部重置），用于强制重采"""
        try:
            data = request.get_json(silent=True) or {}
            tags = data.get('tags')
            if tags is not None and not isinstance(tags, list):
                return jsonify({'success': False, 'message': 'tags 必须是数组'}), 400

            affected = SteamCollectFilterModel.reset_status(tags)
            return jsonify({'success': True, 'message': f'已重置 {affected} 项为待采'}), 200
        except Exception as e:
            print(f"重置Steam筛选项失败: {e}")
            import traceback
            print(f"错误堆栈: {traceback.format_exc()}")
            return jsonify({'success': False, 'message': f'服务器错误: {str(e)}'}), 500
