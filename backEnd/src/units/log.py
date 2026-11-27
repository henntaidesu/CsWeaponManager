import logging
import re
import threading
from datetime import datetime, timedelta
from src.units.now_time import today, now_time
from src.units.read_conf import read_conf
import sys
import os


# 日志类型 -> 标准 logging 级别（调用方大小写混用，统一先转小写再查表）
# 'i' 是历史约定：即使配置级别较高也强制写入 info
_TYPE_LEVELS = {
    'debug': logging.DEBUG,
    'info': logging.INFO,
    'i': logging.INFO,
    'warning': logging.WARNING,
    'warn': logging.WARNING,
    'error': logging.ERROR,
    'critical': logging.CRITICAL,
}

# conf.ini [LogLevel] level -> 写入文件的最低级别
# 历史行为：level=error 时 warning 也会写入，因此 error 对应 WARNING
_CONF_THRESHOLDS = {
    'debug': logging.DEBUG,
    'info': logging.INFO,
    'warning': logging.WARNING,
    'error': logging.WARNING,
    'critical': logging.CRITICAL,
}

_LOG_FILE_RE = re.compile(r'^(\d{4}-\d{2}-\d{2})_backEnd\.log$')


class _DailyFileHandler(logging.FileHandler):
    """按天切换的文件处理器：文件名保持 YYYY-MM-DD_backEnd.log，只保留最近 keep_days 天"""

    def __init__(self, log_dir, keep_days):
        self.log_dir = log_dir
        self.keep_days = keep_days
        self.day = today()
        super().__init__(self._path(self.day), encoding='utf-8', delay=True)
        self._cleanup()

    def _path(self, day):
        return os.path.join(self.log_dir, f"{day}_backEnd.log")

    def _cleanup(self):
        """删除超过保留天数的旧日志文件"""
        if not self.keep_days or self.keep_days <= 0:
            return
        cutoff = datetime.now().date() - timedelta(days=self.keep_days)
        try:
            for name in os.listdir(self.log_dir):
                m = _LOG_FILE_RE.match(name)
                if not m:
                    continue
                try:
                    file_day = datetime.strptime(m.group(1), '%Y-%m-%d').date()
                except ValueError:
                    continue
                if file_day < cutoff:
                    try:
                        os.remove(os.path.join(self.log_dir, name))
                    except OSError:
                        pass
        except OSError:
            pass

    def emit(self, record):
        # Handler.handle 已持有处理器锁，这里切换文件是线程安全的
        day = today()
        if day != self.day:
            self.day = day
            if self.stream:
                try:
                    self.stream.close()
                finally:
                    self.stream = None
            self.baseFilename = os.path.abspath(self._path(day))
            self._cleanup()
        super().emit(record)


_logger_lock = threading.Lock()
_shared_logger = None


def _get_shared_logger(log_dir):
    """进程内只初始化一次 logger，避免每个 Log() 实例重复创建 FileHandler 造成句柄泄漏"""
    global _shared_logger
    if _shared_logger is not None:
        return _shared_logger
    with _logger_lock:
        if _shared_logger is not None:
            return _shared_logger
        try:
            keep_days = int(read_conf().config.get('LogLevel', 'sometime', fallback='14'))
        except (TypeError, ValueError):
            keep_days = 14
        logger = logging.getLogger("my_logger")
        logger.setLevel(logging.DEBUG)
        logger.propagate = False
        for handler in logger.handlers[:]:
            logger.removeHandler(handler)
            try:
                handler.close()
            except Exception:
                pass
        file_handler = _DailyFileHandler(log_dir, keep_days)
        file_handler.setLevel(logging.DEBUG)
        console_handler = logging.StreamHandler()
        console_handler.setLevel(logging.INFO)
        formatter = logging.Formatter('%(asctime)s - %(levelname)s - %(message)s', datefmt='%Y-%m-%d %H:%M:%S')
        file_handler.setFormatter(formatter)
        console_handler.setFormatter(formatter)
        logger.addHandler(file_handler)
        logger.addHandler(console_handler)
        _shared_logger = logger
        return logger


class Log:
    def __init__(self):
        self.day = today()
        self.logger = self.setup_logger()
        self.confing = read_conf()
        self.log_level = self.confing.log_level()

    def _get_log_dir(self):
        """获取日志目录路径（兼容 exe 打包）"""
        if getattr(sys, 'frozen', False):
            # 打包后的 exe，使用 exe 所在目录
            base_path = os.path.dirname(sys.executable)
        else:
            # 开发环境，使用 backEnd 目录
            base_path = os.path.dirname(os.path.dirname(__file__))
        
        log_dir = os.path.join(base_path, 'log')
        
        # 自动创建 log 目录
        if not os.path.exists(log_dir):
            os.makedirs(log_dir)
            print(f"📁 已创建日志目录: {log_dir}")
        
        return log_dir

    def setup_logger(self):
        # 共享同一个 logger 和处理器（按天切换文件由 _DailyFileHandler 负责）
        return _get_shared_logger(self._get_log_dir())

    def write_log(self, text, log_type):
        # 调用方大小写混用（'ERROR' / 'error' / 'I'），统一转小写后按标准级别过滤
        log_type = str(log_type).lower()
        level = _TYPE_LEVELS.get(log_type, logging.INFO)
        threshold = _CONF_THRESHOLDS.get(str(self.log_level or '').lower(), logging.WARNING)
        if log_type == 'i' or level >= threshold:
            self.logger.log(level, text)
        elif level == logging.INFO:
            # 低于配置级别的 info 只打印到控制台，不写文件（保持原有行为）
            print(f"{now_time()} - INFO - {text}")


logger = Log()


def err1(e):
    logger.write_log(f"Err Message:,{str(e)}", "error")
    logger.write_log(f"Err Type:, {type(e).__name__}", "error")
    _, _, tb = sys.exc_info()
    logger.write_log(f"Err Local:, {tb.tb_frame.f_code.co_filename}, {tb.tb_lineno}", "error")
    logger.write_log(e, "error")


def err2(e):
    logger.write_log(f"Err Message:,{str(e)}", "error")
    logger.write_log(f"Err Type:, {type(e).__name__}", "error")
    _, _, tb = sys.exc_info()
    logger.write_log(f"Err Local:, {tb.tb_frame.f_code.co_filename}, {tb.tb_lineno}", "error")


def err3(e):
    pass
