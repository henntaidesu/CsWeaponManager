import sys
import os
import re
from src.units.log import Log, err2
from src.db_manager.database import DatabaseManager


# 单引号字符串字面量（支持 '' 转义）
_QUOTED_RE = re.compile(r"'(?:[^']|'')*'")
# 独立的 'None' 字面量：前后不能紧挨引号或单词字符，避免误改 ''None'' 这类字符串内部内容
_NONE_LITERAL_RE = re.compile(r"(?<![\w'])'None'(?![\w'])")


def _sql_brief(sql, limit=200):
    """
    出错时用于写日志的 SQL 摘要：
    - 引号内长度超过 8 的值打码（避免把 cookie/token 等凭据 JSON 写进日志）
    - 压缩空白并截断到 limit 个字符
    """
    def _mask(m):
        text = m.group(0)
        if len(text) - 2 <= 8:
            return text
        return f"'***({len(text) - 2})'"
    try:
        brief = _QUOTED_RE.sub(_mask, str(sql))
        brief = ' '.join(brief.split())
    except Exception:
        return '<SQL 无法解析>'
    if len(brief) > limit:
        brief = brief[:limit] + '...'
    return brief


class Date_base:

    def __init__(self):
        self.db = DatabaseManager()
        self.database_name = os.path.basename(self.db.db_path).replace('.db', '')
        self.print_log = Log()
    
    def get_database_name(self):
        return self.database_name

    def insert(self, sql):
        try:
            # 调用方用 f-string 把 Python None 拼成了 'None'，这里只替换独立的 'None' 字面量为 NULL
            sql = _NONE_LITERAL_RE.sub("NULL", sql)
            self.db.execute_insert(sql)
            return True
        except Exception as e:
            error_str = str(e).upper()
            if "PRIMARY" in error_str or "UNIQUE" in error_str:
                self.print_log.write_log(f"重复数据 {_sql_brief(sql)}", 'warning')
                return '重复数据'
            elif "timed out" in str(e).lower():
                self.print_log.write_log("连接数据库超时", 'error')
                return 'timed out'
            else:
                err2(e)
                self.print_log.write_log(f"错误 {_sql_brief(sql)}", 'warning')
                return False

    def update(self, sql):
        try:
            self.db.execute_update(sql)
            return True
        except Exception as e:
            err2(e)
            if "timed out" in str(e).lower():
                self.print_log.write_log("连接数据库超时", 'error')
            else:
                self.print_log.write_log(_sql_brief(sql), 'error')
            return False

    def select(self, sql):
        try:
            result = self.db.execute_query(sql)
            return True, result
        except Exception as e:
            err2(e)
            if "timed out" in str(e).lower():
                self.print_log.write_log("连接数据库超时", 'error')
            else:
                self.print_log.write_log(_sql_brief(sql), 'error')
            return False, None

    def delete(self, sql):
        try:
            # 只执行一次，返回受影响行数（原先先 query 再 update，DELETE 会执行两次）
            return self.db.execute_update(sql)
        except Exception as e:
            err2(e)
            if "timed out" in str(e).lower():
                self.print_log.write_log(f"连接数据库超时", 'error')
            self.print_log.write_log(_sql_brief(sql), 'error')
            return None

    def system_sql(self, sql):
        try:
            self.db.execute_update(sql)
        except Exception as e:
            err2(e)
            if "timed out" in str(e).lower():
                self.print_log.write_log(f"连接数据库超时", 'error')
            self.print_log.write_log(_sql_brief(sql), 'error')
    
    def execute_query(self, sql, params=()):
        """执行查询语句（支持参数化查询）"""
        try:
            result = self.db.execute_query(sql, params)
            return result
        except Exception as e:
            err2(e)
            if "timed out" in str(e).lower():
                self.print_log.write_log("连接数据库超时", 'error')
            else:
                self.print_log.write_log(_sql_brief(sql), 'error')
            return None