# -*- coding: utf-8 -*-
"""
Steam 市场筛选项表模型

存放从 Steam /market/appfilters/730 同步下来的筛选维度（收藏品、武器、类型等），
并记录每一项的采集进度——已采完的不必再采第二次。
"""

from typing import Dict, Any, List
from ...base_model import BaseModel


class SteamCollectFilterModel(BaseModel):
    """Steam 市场筛选项与采集进度表"""

    STATUS_PENDING = 'pending'
    STATUS_DONE = 'done'

    @classmethod
    def get_table_name(cls) -> str:
        return "steam_collect_filter"

    @classmethod
    def get_fields(cls) -> Dict[str, Dict[str, Any]]:
        return {
            'tag': {
                'type': 'TEXT',
                'primary_key': True,
                'not_null': True,
                'default': None
            },
            # 筛选维度：ItemSet(收藏品) / Weapon(武器) / Type(类型) / StickerCapsule(印花收藏品) ...
            'facet': {
                'type': 'TEXT',
                'not_null': True,
                'default': None
            },
            # Steam 返回的本地化名称，如「炙热沙城 II 收藏品」
            'name': {
                'type': 'TEXT',
                'not_null': False,
                'default': None
            },
            # pending / done
            'status': {
                'type': 'TEXT',
                'not_null': False,
                'default': None
            },
            # Steam 报告的该筛选下条目总数
            'total_count': {
                'type': 'INTEGER',
                'not_null': False,
                'default': None
            },
            # 实际采集到的条数
            'fetched_count': {
                'type': 'INTEGER',
                'not_null': False,
                'default': None
            },
            'finished_at': {
                'type': 'TEXT',
                'not_null': False,
                'default': None
            }
        }

    @classmethod
    def get_indexes(cls) -> List[Dict[str, Any]]:
        return [
            {'name': 'idx_scf_facet', 'columns': ['facet']},
            {'name': 'idx_scf_status', 'columns': ['status']},
        ]

    @classmethod
    def sync_filters(cls, filters: List[Dict[str, Any]]) -> Dict[str, int]:
        """
        同步筛选项列表：已存在的只更新名称（保留采集进度），不存在的插入为 pending。
        :param filters: [{'facet': 'ItemSet', 'tag': 'tag_set_dust_2', 'name': '炙热沙城 II 收藏品'}, ...]
        :return: {'inserted': n, 'updated': n}
        """
        inserted = 0
        updated = 0
        db = cls().db
        table = cls.get_table_name()

        for item in filters:
            tag = item.get('tag')
            facet = item.get('facet')
            if not tag or not facet:
                continue
            name = item.get('name') or ''

            exists = db.execute_query(f'SELECT 1 FROM {table} WHERE [tag] = ?', (tag,))
            if exists:
                # 只刷新名称与维度，绝不动 status/进度，否则已采完的会被重置
                db.execute_update(
                    f'UPDATE {table} SET [facet] = ?, [name] = ? WHERE [tag] = ?',
                    (facet, name, tag)
                )
                updated += 1
            else:
                db.execute_insert(
                    f'''INSERT INTO {table} ([tag], [facet], [name], [status], [total_count], [fetched_count])
                        VALUES (?, ?, ?, ?, 0, 0)''',
                    (tag, facet, name, cls.STATUS_PENDING)
                )
                inserted += 1

        print(f"Steam筛选项同步完成: 新增 {inserted} 项, 更新 {updated} 项")
        return {'inserted': inserted, 'updated': updated}

    @classmethod
    def list_by_facet(cls, facet: str = None, status: str = None) -> List[Dict[str, Any]]:
        """按维度/状态列出筛选项"""
        table = cls.get_table_name()
        conditions = []
        params = []

        if facet:
            conditions.append('[facet] = ?')
            params.append(facet)
        if status:
            conditions.append('[status] = ?')
            params.append(status)

        where = f"WHERE {' AND '.join(conditions)}" if conditions else ''
        rows = cls().db.execute_query(
            f'''SELECT [tag], [facet], [name], [status], [total_count], [fetched_count], [finished_at]
                FROM {table} {where} ORDER BY [facet] ASC, [name] ASC''',
            tuple(params)
        )

        return [{
            'tag': r[0], 'facet': r[1], 'name': r[2],
            'status': r[3] or cls.STATUS_PENDING,
            'total_count': r[4] or 0,
            'fetched_count': r[5] or 0,
            'finished_at': r[6] or ''
        } for r in rows]

    @classmethod
    def update_progress(cls, tag: str, status: str, total_count: int = 0,
                        fetched_count: int = 0, finished_at: str = None) -> bool:
        """更新某个筛选项的采集进度"""
        if not tag:
            return False

        affected = cls().db.execute_update(
            f'''UPDATE {cls.get_table_name()}
                SET [status] = ?, [total_count] = ?, [fetched_count] = ?, [finished_at] = ?
                WHERE [tag] = ?''',
            (status, total_count, fetched_count, finished_at or '', tag)
        )
        return affected > 0

    @classmethod
    def reset_status(cls, tags: List[str] = None) -> int:
        """把指定筛选项（不传则全部）重置为 pending，用于强制重采"""
        table = cls.get_table_name()
        db = cls().db

        if tags:
            placeholders = ','.join(['?'] * len(tags))
            return db.execute_update(
                f'''UPDATE {table} SET [status] = ?, [fetched_count] = 0, [finished_at] = ''
                    WHERE [tag] IN ({placeholders})''',
                tuple([cls.STATUS_PENDING] + list(tags))
            )
        return db.execute_update(
            f"UPDATE {table} SET [status] = ?, [fetched_count] = 0, [finished_at] = ''",
            (cls.STATUS_PENDING,)
        )
