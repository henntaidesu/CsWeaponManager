"""
开发者工具 ADB 模块
提供 ADB 设备管理、证书管理和 Shell 命令执行功能
（从 adb_tools.py 移植）
"""
from flask import jsonify, request
from src.units.log import Log
import ipaddress
import traceback


# Shell 接口允许执行的命令（整条命令精确匹配）。
# 前端目前没有任何地方调用 shell 接口（证书安装 / 校验都在后端内部拼命令），所以白名单为空，
# 即该接口拒绝一切命令；以后前端确需某条命令时，把完整命令原样加到这里。
SHELL_COMMAND_WHITELIST = frozenset()

# connect 只允许连本机与私有网段（局域网模拟器 / 手机）
_ALLOWED_ADB_NETWORKS = tuple(ipaddress.ip_network(n) for n in (
    '127.0.0.0/8', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'))


def is_shell_command_allowed(command):
    return isinstance(command, str) and command.strip() in SHELL_COMMAND_WHITELIST


def _require_cert_pem(data):
    """从请求里取要安装/校验的 CA 证书内容（PEM）。调用方负责提供，这里不再内置任何固定证书。"""
    cert_pem = (data or {}).get('cert_pem')
    if not isinstance(cert_pem, str) or 'BEGIN CERTIFICATE' not in cert_pem:
        return None
    return cert_pem


def validate_adb_address(address):
    """
    校验 connect 的目标地址：host[:port]，host 只能是 localhost / 127.x / 私有网段 IPv4，端口为 1-65535 的数字。
    返回规范化后的 'host:port'，不合法返回 None。
    """
    if not isinstance(address, str):
        return None
    address = address.strip()
    host, sep, port = address.rpartition(':')
    if not sep:
        host, port = address, '5555'
    if not port.isdigit() or not 1 <= int(port) <= 65535:
        return None
    if host.lower() == 'localhost':
        return f"127.0.0.1:{int(port)}"
    try:
        ip = ipaddress.IPv4Address(host)
    except ValueError:
        return None
    if not any(ip in net for net in _ALLOWED_ADB_NETWORKS):
        return None
    return f"{ip}:{int(port)}"


# 全局ADB管理器实例（避免每次请求都创建新实例导致连接断开）
_global_adb_manager = None


def get_adb_manager():
    """获取全局ADB管理器实例"""
    global _global_adb_manager
    if _global_adb_manager is None:
        from src.units.ADB import ADBManager
        _global_adb_manager = ADBManager()
        _global_adb_manager.connect()
    return _global_adb_manager


class DevToolsAdb:
    """开发者工具 ADB 类 - 设备管理 + 证书管理 + Shell"""

    @staticmethod
    def scan_lan_devices():
        """扫描局域网内的ADB设备"""
        try:
            from src.units.ADB import ADBManager

            data = request.get_json() or {}
            # 限制扫描参数，避免被用来长时间占满线程
            timeout = min(max(float(data.get('timeout', 0.5)), 0.1), 3.0)
            max_workers = min(max(int(data.get('max_workers', 50)), 1), 100)

            Log().write_log(f"开始扫描局域网ADB设备，超时: {timeout}s", 'info')

            discovered = ADBManager.scan_lan_devices(timeout=timeout, max_workers=max_workers)

            if discovered:
                Log().write_log(f"扫描完成，发现 {len(discovered)} 个设备: {discovered}", 'info')
                return jsonify({
                    'success': True,
                    'data': discovered,
                    'message': f'发现 {len(discovered)} 个设备'
                }), 200
            else:
                return jsonify({
                    'success': True,
                    'data': [],
                    'message': '未发现任何设备'
                }), 200

        except Exception as e:
            Log().write_log(f"扫描局域网设备失败: {str(e)}", 'error')
            Log().write_log(traceback.format_exc(), 'error')
            return jsonify({
                'success': False,
                'message': f'扫描失败: {str(e)}'
            }), 500

    @staticmethod
    def connect_device():
        """连接到指定地址的设备"""
        try:
            data = request.get_json() or {}
            address = data.get('address')

            if not address:
                return jsonify({
                    'success': False,
                    'message': '设备地址不能为空'
                }), 400

            normalized = validate_adb_address(address)
            if not normalized:
                Log().write_log(f"拒绝连接 ADB 设备（地址不在允许范围）: {address}", 'warning')
                return jsonify({
                    'success': False,
                    'message': '只允许连接本机（127.0.0.1 / localhost）或局域网私有地址，端口须为数字'
                }), 400
            address = normalized

            adb = get_adb_manager()

            if adb.connect_device(address):
                Log().write_log(f"成功连接到设备: {address}", 'info')
                return jsonify({
                    'success': True,
                    'message': f'已连接到设备: {address}'
                }), 200
            else:
                return jsonify({
                    'success': False,
                    'message': f'连接设备失败: {address}'
                }), 500

        except Exception as e:
            Log().write_log(f"连接设备失败: {str(e)}", 'error')
            return jsonify({
                'success': False,
                'message': f'连接失败: {str(e)}'
            }), 500

    @staticmethod
    def get_devices():
        """获取所有已连接的ADB设备"""
        try:
            auto_scan = request.args.get('auto_scan', 'false').lower() == 'true'

            adb = get_adb_manager()

            devices = adb.get_devices(auto_scan=auto_scan)

            if not devices:
                return jsonify({
                    'success': True,
                    'data': [],
                    'message': '未找到任何设备'
                }), 200

            device_list = []
            for device_dict in devices:
                serial = device_dict.get('serial')
                state = device_dict.get('state', 'unknown')

                if state == 'device' and adb.device and adb.device_address == serial:
                    try:
                        device_info = adb.get_device_info()
                        device_list.append(device_info)
                    except Exception as e:
                        Log().write_log(f"获取设备 {serial} 信息失败: {str(e)}", 'warning')
                        device_list.append({
                            'serial': serial,
                            'connection': serial,
                            'android_version': '未知',
                            'model': '未知',
                            'sdk_version': '未知',
                            'is_root': False
                        })
                else:
                    device_list.append({
                        'serial': serial,
                        'connection': serial,
                        'android_version': '未连接',
                        'model': '未连接',
                        'sdk_version': '未知',
                        'is_root': False
                    })

            return jsonify({
                'success': True,
                'data': device_list,
                'message': f'找到 {len(device_list)} 个设备'
            }), 200

        except ImportError as e:
            Log().write_log(f"导入ADB模块失败: {str(e)}", 'error')
            return jsonify({
                'success': False,
                'message': '系统缺少必要的依赖库，请安装 pure-python-adb: pip install pure-python-adb'
            }), 500
        except Exception as e:
            Log().write_log(f"获取ADB设备列表失败: {str(e)}", 'error')
            Log().write_log(traceback.format_exc(), 'error')
            return jsonify({
                'success': False,
                'message': f'获取设备列表失败: {str(e)}'
            }), 500

    @staticmethod
    def disconnect_device():
        """断开当前设备连接"""
        try:
            adb = get_adb_manager()

            if adb.disconnect():
                return jsonify({
                    'success': True,
                    'message': '设备已断开连接'
                }), 200
            else:
                return jsonify({
                    'success': False,
                    'message': '断开连接失败'
                }), 500

        except Exception as e:
            Log().write_log(f"断开设备连接失败: {str(e)}", 'error')
            return jsonify({
                'success': False,
                'message': f'断开连接失败: {str(e)}'
            }), 500

    @staticmethod
    def get_device_info(serial):
        """获取指定设备的详细信息"""
        try:
            adb = get_adb_manager()

            if not adb.select_device(serial):
                return jsonify({
                    'success': False,
                    'message': f'未找到设备: {serial}'
                }), 404

            device_info = adb.get_device_info()

            return jsonify({
                'success': True,
                'data': device_info,
                'message': '获取设备信息成功'
            }), 200

        except Exception as e:
            Log().write_log(f"获取设备信息失败: {str(e)}", 'error')
            return jsonify({
                'success': False,
                'message': f'获取设备信息失败: {str(e)}'
            }), 500

    @staticmethod
    def check_cert_status():
        """检查抓包 CA 证书安装状态"""
        try:
            data = request.get_json()
            serial = data.get('serial')

            if not serial:
                return jsonify({
                    'success': False,
                    'message': '设备序列号不能为空'
                }), 400

            cert_pem = _require_cert_pem(data)
            if not cert_pem:
                return jsonify({
                    'success': False,
                    'message': '缺少要校验的 CA 证书内容（cert_pem）'
                }), 400

            from src.units.ADB import CertManager

            adb = get_adb_manager()

            if not adb.select_device(serial):
                return jsonify({
                    'success': False,
                    'message': f'未找到设备: {serial}'
                }), 404

            cert_manager = CertManager(cert_pem, adb)

            is_installed = cert_manager.check_cert_installed()
            cert_info = cert_manager.get_cert_info()

            return jsonify({
                'success': True,
                'data': {
                    'installed': is_installed,
                    'cert_info': cert_info
                },
                'message': '证书已安装' if is_installed else '证书未安装'
            }), 200

        except Exception as e:
            Log().write_log(f"检查证书状态失败: {str(e)}", 'error')
            Log().write_log(traceback.format_exc(), 'error')
            return jsonify({
                'success': False,
                'message': f'检查证书状态失败: {str(e)}'
            }), 500

    @staticmethod
    def install_cert():
        """安装抓包 CA 证书到设备"""
        try:
            data = request.get_json()
            serial = data.get('serial')
            force = data.get('force', False)

            if not serial:
                return jsonify({
                    'success': False,
                    'message': '设备序列号不能为空'
                }), 400

            cert_pem = _require_cert_pem(data)
            if not cert_pem:
                return jsonify({
                    'success': False,
                    'message': '缺少要安装的 CA 证书内容（cert_pem）'
                }), 400

            from src.units.ADB import CertManager

            adb = get_adb_manager()

            # 先断开连接
            adb.disconnect()

            # 重新连接设备
            if not adb.connect_device(serial):
                return jsonify({
                    'success': False,
                    'message': f'无法连接到设备: {serial}'
                }), 500

            # 检查root权限
            if not adb.is_root():
                return jsonify({
                    'success': False,
                    'message': '设备没有root权限，无法安装系统证书'
                }), 403

            cert_manager = CertManager(cert_pem, adb)

            Log().write_log(f"开始安装抓包 CA 证书到设备: {serial}, force={force}", 'info')

            success = cert_manager.install_cert(force=force)

            if success:
                Log().write_log(f"抓包 CA 证书安装成功: {serial}，准备重新连接", 'info')

                adb.disconnect()

                return jsonify({
                    'success': True,
                    'message': '证书安装成功！请重启模拟器/设备以使证书生效，然后重新连接设备'
                }), 200
            else:
                Log().write_log(f"抓包 CA 证书安装失败: {serial}", 'error')

                error_msg = '证书安装失败，请查看控制台日志获取详细信息。'

                try:
                    with open('log/' + __import__('datetime').datetime.now().strftime('%Y-%m-%d') + '_backEnd.log', 'r', encoding='utf-8') as f:
                        recent_logs = f.readlines()[-50:]
                        if any('已修改' in line and 'fstab' in line for line in recent_logs):
                            error_msg = '已修改fstab文件以禁用dm-verity。请手动重启设备，重启完成后重新连接并再次安装证书。'
                except:
                    pass

                return jsonify({
                    'success': False,
                    'message': error_msg
                }), 500

        except Exception as e:
            Log().write_log(f"安装证书失败: {str(e)}", 'error')
            Log().write_log(traceback.format_exc(), 'error')
            return jsonify({
                'success': False,
                'message': f'安装证书失败: {str(e)}'
            }), 500

    @staticmethod
    def uninstall_cert():
        """卸载抓包 CA 证书"""
        try:
            data = request.get_json()
            serial = data.get('serial')

            if not serial:
                return jsonify({
                    'success': False,
                    'message': '设备序列号不能为空'
                }), 400

            cert_pem = _require_cert_pem(data)
            if not cert_pem:
                return jsonify({
                    'success': False,
                    'message': '缺少要卸载的 CA 证书内容（cert_pem）'
                }), 400

            from src.units.ADB import CertManager

            adb = get_adb_manager()

            if not adb.select_device(serial):
                return jsonify({
                    'success': False,
                    'message': f'未找到设备: {serial}'
                }), 404

            if not adb.is_root():
                return jsonify({
                    'success': False,
                    'message': '设备没有root权限，无法卸载系统证书'
                }), 403

            cert_manager = CertManager(cert_pem, adb)

            Log().write_log(f"开始卸载抓包 CA 证书: {serial}", 'info')

            success = cert_manager.uninstall_cert()

            if success:
                Log().write_log(f"抓包 CA 证书卸载成功: {serial}", 'info')
                return jsonify({
                    'success': True,
                    'message': '证书卸载成功'
                }), 200
            else:
                Log().write_log(f"抓包 CA 证书卸载失败: {serial}", 'error')
                return jsonify({
                    'success': False,
                    'message': '证书卸载失败，请查看日志获取详细信息'
                }), 500

        except Exception as e:
            Log().write_log(f"卸载证书失败: {str(e)}", 'error')
            Log().write_log(traceback.format_exc(), 'error')
            return jsonify({
                'success': False,
                'message': f'卸载证书失败: {str(e)}'
            }), 500

    @staticmethod
    def get_cert_info():
        """获取抓包 CA 证书信息（调试用，cert_pem 作为查询参数传入）"""
        try:
            cert_pem = _require_cert_pem(request.args)
            if not cert_pem:
                return jsonify({
                    'success': False,
                    'message': '缺少 CA 证书内容（cert_pem）'
                }), 400

            from src.units.ADB import CertManager

            cert_manager = CertManager(cert_pem)
            cert_info = cert_manager.get_cert_info()

            return jsonify({
                'success': True,
                'data': cert_info,
                'message': '获取证书信息成功'
            }), 200

        except Exception as e:
            Log().write_log(f"获取证书信息失败: {str(e)}", 'error')
            return jsonify({
                'success': False,
                'message': f'获取证书信息失败: {str(e)}'
            }), 500

    @staticmethod
    def execute_shell(serial):
        """在设备上执行shell命令"""
        try:
            data = request.get_json() or {}
            command = data.get('command')

            if not command:
                return jsonify({
                    'success': False,
                    'message': '命令不能为空'
                }), 400

            if not is_shell_command_allowed(command):
                Log().write_log(f"拒绝执行不在白名单内的 ADB shell 命令: {str(command)[:200]}", 'warning')
                return jsonify({
                    'success': False,
                    'message': '该命令不在允许执行的列表中'
                }), 403

            from src.units.ADB import ADBManager

            adb = ADBManager()

            if not adb.connect():
                return jsonify({
                    'success': False,
                    'message': 'ADB服务器连接失败'
                }), 500

            if not adb.select_device(serial):
                return jsonify({
                    'success': False,
                    'message': f'未找到设备: {serial}'
                }), 404

            success, output = adb.execute_shell(command)

            if success:
                return jsonify({
                    'success': True,
                    'data': {
                        'output': output
                    },
                    'message': '命令执行成功'
                }), 200
            else:
                return jsonify({
                    'success': False,
                    'message': f'命令执行失败: {output}'
                }), 500

        except Exception as e:
            Log().write_log(f"执行shell命令失败: {str(e)}", 'error')
            return jsonify({
                'success': False,
                'message': f'执行命令失败: {str(e)}'
            }), 500

    @staticmethod
    def verify_cert():
        """验证证书安装情况（调试用）"""
        try:
            data = request.get_json()
            serial = data.get('serial')

            if not serial:
                return jsonify({
                    'success': False,
                    'message': '设备序列号不能为空'
                }), 400

            cert_pem = _require_cert_pem(data)
            if not cert_pem:
                return jsonify({
                    'success': False,
                    'message': '缺少要校验的 CA 证书内容（cert_pem）'
                }), 400

            from src.units.ADB import ADBManager, CertManager

            adb = ADBManager()

            if not adb.connect():
                return jsonify({
                    'success': False,
                    'message': 'ADB服务器连接失败'
                }), 500

            if not adb.select_device(serial):
                return jsonify({
                    'success': False,
                    'message': f'未找到设备: {serial}'
                }), 404

            cert_manager = CertManager(cert_pem, adb)
            cert_hash = cert_manager._calculate_cert_hash()
            cert_filename = f"{cert_hash}.0"

            cert_locations = [
                "/system/etc/security/cacerts/",
                "/apex/com.android.conscrypt/cacerts/",
                "/data/misc/user/0/cacerts-added/",
            ]

            verification_result = {
                "cert_hash": cert_hash,
                "cert_filename": cert_filename,
                "locations": []
            }

            for location in cert_locations:
                cert_path = f"{location}{cert_filename}"
                success, result = adb.execute_shell(f"ls -la {cert_path}")

                location_info = {
                    "path": cert_path,
                    "exists": success and "No such file" not in result,
                    "details": result.strip() if success else ""
                }

                verification_result["locations"].append(location_info)

            success, result = adb.execute_shell("ls /system/etc/security/cacerts/ | head -10")
            verification_result["system_certs_sample"] = result.strip() if success else ""

            for location_info in verification_result["locations"]:
                if location_info["exists"]:
                    cert_path = location_info["path"]
                    success, content = adb.execute_shell(f"head -3 {cert_path}")
                    location_info["content_preview"] = content.strip() if success else ""

            return jsonify({
                'success': True,
                'data': verification_result,
                'message': '证书验证完成'
            }), 200

        except Exception as e:
            Log().write_log(f"验证证书失败: {str(e)}", 'error')
            Log().write_log(traceback.format_exc(), 'error')
            return jsonify({
                'success': False,
                'message': f'验证失败: {str(e)}'
            }), 500
