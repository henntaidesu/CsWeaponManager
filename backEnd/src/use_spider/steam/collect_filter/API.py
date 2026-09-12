"""
Steam collect_filter Spider V2 API 模块
完整 URL 格式: /backENDV2/src/use_spider/steam/collect_filter/<endpoint>
"""
from flask import Blueprint
from .units.collect_filter_handler import CollectFilterHandler

collect_filter_spider_blueprint = Blueprint('steam_collect_filter_spider', __name__)

collect_filter_spider_blueprint.route('/collect_filter/syncFilters', methods=['POST'])(CollectFilterHandler.sync_filters)
collect_filter_spider_blueprint.route('/collect_filter/updateProgress', methods=['POST'])(CollectFilterHandler.update_progress)
