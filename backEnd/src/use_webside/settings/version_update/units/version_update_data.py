"""
VersionUpdate Data 模块
提供版本更新和文档查看的端点
"""
import os
import sys
import hashlib
import requests
import json
import time
from flask import jsonify, request, Response, stream_with_context, send_file

# GitHub 仓库配置
GITHUB_REPO = 'henntaidesu/CsWeaponManager'
GITHUB_API_URL = f'https://api.github.com/repos/{GITHUB_REPO}/releases/latest'
# 更新包只认官方仓库 Release 里这个名字的资产；下载地址由服务端自己查，不接受前端传入
UPDATE_ASSET_NAME = 'CsWeaponManager.zip'
UPDATE_ASSET_URL_PREFIX = f'https://github.com/{GITHUB_REPO}/releases/download/'


def _find_update_asset(release_data):
    """从 Release 数据里找官方更新包；找不到返回 None（不回退到源码包 zipball）"""
    for asset in release_data.get('assets', []):
        url = asset.get('browser_download_url', '')
        if asset.get('name') == UPDATE_ASSET_NAME and url.startswith(UPDATE_ASSET_URL_PREFIX):
            return asset
    return None


def _sha256_of(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()


def _update_paths():
    base_dir = _get_base_dir()
    zip_path = os.path.join(base_dir, UPDATE_ASSET_NAME)
    return zip_path, zip_path + '.part', zip_path + '.sha256'


def _verified_local_update():
    """本地更新包存在且与下载时校验通过记录的 SHA256 一致才算有效（防半截文件、被替换的文件）"""
    zip_path, _, sha_path = _update_paths()
    if not (os.path.isfile(zip_path) and os.path.isfile(sha_path)):
        return False
    try:
        with open(sha_path, 'r', encoding='utf-8') as f:
            expected = f.read().strip().lower()
        return bool(expected) and _sha256_of(zip_path) == expected
    except OSError:
        return False


def _get_base_dir():
    """获取程序运行的基础目录（项目根目录）"""
    if getattr(sys, 'frozen', False):
        return os.path.dirname(sys.executable)
    else:
        # 从当前文件向上 7 级到项目根目录
        # units/ → version_update/ → settings/ → use_webside/ → src/ → backEnd/ → 项目根
        base = os.path.dirname(os.path.abspath(__file__))
        for _ in range(6):
            base = os.path.dirname(base)
        return base


def _update_bat_env():
    """启动 update.bat 用的环境变量：去掉 PyInstaller 引导程序留下的 _PYI_*

    不去掉的话 update.bat 重新拉起的 backEnd.exe 会继承它们，把自己当成旧进程的子进程，
    直接去用旧进程的解压目录（runtime\\backEnd\\_MEI...）——而 update.bat 停服务后会把那个目录
    连同 runtime 一起删掉，新进程就报「Failed to load Python DLL」起不来（见 src/units/meipass_lock.py）。
    """
    return {k: v for k, v in os.environ.items() if not k.upper().startswith('_PYI_')}


def _get_documents_dir():
    """获取 Documents 目录路径"""
    return os.path.join(_get_base_dir(), 'Documents')


def _compare_versions(current, latest):
    """比较两个语义化版本号，返回 True 表示 latest 更新"""
    def parse_version(v):
        v = v.lstrip('v')
        return [int(x) for x in v.split('.')]
    try:
        return parse_version(latest) > parse_version(current)
    except (ValueError, AttributeError):
        return False


def _format_file_size(size_bytes):
    """格式化文件大小"""
    size = size_bytes
    for unit in ['B', 'KB', 'MB', 'GB']:
        if size < 1024.0:
            return f"{size:.1f} {unit}"
        size /= 1024.0
    return f"{size:.1f} TB"


def _scan_directory(path, base_path):
    """递归扫描目录，返回文件树结构"""
    items = []
    try:
        entries = os.listdir(path)
        for entry in sorted(entries):
            if entry.startswith('.') or entry.lower() in ['imges', 'images']:
                continue
            full_path = os.path.join(path, entry)
            relative_path = os.path.relpath(full_path, base_path)
            if os.path.isdir(full_path):
                children = _scan_directory(full_path, base_path)
                if children:
                    items.append({
                        'name': entry,
                        'type': 'directory',
                        'path': relative_path.replace('\\', '/'),
                        'children': children
                    })
            elif entry.endswith('.md'):
                items.append({
                    'name': entry,
                    'type': 'file',
                    'path': relative_path.replace('\\', '/')
                })
    except Exception as e:
        print(f"扫描目录失败: {path}, 错误: {str(e)}")
    return items


class VersionUpdateData:

    @staticmethod
    def get_document_tree():
        """获取 Documents 目录的文件树结构"""
        try:
            docs_dir = _get_documents_dir()
            if not os.path.exists(docs_dir):
                return jsonify({'success': False, 'error': 'Documents 目录不存在'}), 404
            tree = _scan_directory(docs_dir, docs_dir)
            return jsonify({'success': True, 'data': tree})
        except Exception as e:
            return jsonify({'success': False, 'error': str(e)}), 500

    @staticmethod
    def get_document_file():
        """读取指定的 markdown 文件内容"""
        try:
            file_path = request.args.get('path', '')
            if not file_path:
                return jsonify({'success': False, 'error': '未指定文件路径'}), 400
            if '..' in file_path or file_path.startswith('/') or file_path.startswith('\\'):
                return jsonify({'success': False, 'error': '无效的文件路径'}), 400

            docs_dir = _get_documents_dir()
            full_path = os.path.normpath(os.path.join(docs_dir, file_path))
            if not full_path.startswith(os.path.normpath(docs_dir)):
                return jsonify({'success': False, 'error': '无权访问该文件'}), 403
            if not os.path.exists(full_path):
                return jsonify({'success': False, 'error': '文件不存在'}), 404
            if not os.path.isfile(full_path):
                return jsonify({'success': False, 'error': '指定路径不是文件'}), 400

            with open(full_path, 'r', encoding='utf-8') as f:
                content = f.read()
            return jsonify({'success': True, 'data': {'path': file_path, 'content': content}})
        except Exception as e:
            return jsonify({'success': False, 'error': str(e)}), 500

    @staticmethod
    def get_document_image():
        """获取文档中的图片"""
        try:
            file_path = request.args.get('path', '')
            if not file_path:
                return jsonify({'success': False, 'error': '未指定图片路径'}), 400
            if '..' in file_path or file_path.startswith('/') or file_path.startswith('\\'):
                return jsonify({'success': False, 'error': '无效的图片路径'}), 400

            docs_dir = _get_documents_dir()
            full_path = os.path.normpath(os.path.join(docs_dir, file_path))
            if not full_path.startswith(os.path.normpath(docs_dir)):
                return jsonify({'success': False, 'error': '无权访问该文件'}), 403
            if not os.path.exists(full_path):
                return jsonify({'success': False, 'error': '图片不存在'}), 404
            if not os.path.isfile(full_path):
                return jsonify({'success': False, 'error': '指定路径不是文件'}), 400

            allowed_extensions = ['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.bmp']
            file_ext = os.path.splitext(full_path)[1].lower()
            if file_ext not in allowed_extensions:
                return jsonify({'success': False, 'error': '不支持的图片格式'}), 400

            return send_file(full_path, mimetype=f'image/{file_ext[1:]}')
        except Exception as e:
            return jsonify({'success': False, 'error': str(e)}), 500

    @staticmethod
    def get_current_version():
        """获取当前版本号"""
        try:
            from backEnd import CURRENT_VERSION
            return jsonify({'success': True, 'data': {'version': CURRENT_VERSION}})
        except Exception as e:
            return jsonify({'success': False, 'error': str(e)}), 500

    @staticmethod
    def check_update():
        """通过 GitHub Releases 检查是否有新版本"""
        try:
            from backEnd import CURRENT_VERSION
            current_version = CURRENT_VERSION

            headers = {'Accept': 'application/vnd.github.v3+json'}
            response = requests.get(GITHUB_API_URL, headers=headers, timeout=15)

            if response.status_code == 200:
                release_data = response.json()
                latest_version = release_data.get('tag_name', '').lstrip('v')
                has_update = _compare_versions(current_version, latest_version)

                published_at = release_data.get('published_at', '')
                release_date = published_at[:10] if published_at else ''

                body = release_data.get('body', '') or ''
                changelog = [line.strip() for line in body.split('\n') if line.strip()]

                download_url = ''
                file_size = ''
                asset = _find_update_asset(release_data)
                if asset:
                    download_url = asset.get('browser_download_url', '')
                    file_size = _format_file_size(asset.get('size', 0))

                return jsonify({
                    'success': True,
                    'has_update': has_update,
                    'data': {
                        'current_version': current_version,
                        'latest_version': latest_version,
                        'release_date': release_date,
                        'file_size': file_size,
                        'changelog': changelog,
                        'download_url': download_url
                    }
                })

            elif response.status_code == 404:
                return jsonify({
                    'success': True,
                    'has_update': False,
                    'data': {
                        'current_version': current_version,
                        'latest_version': current_version,
                        'message': '暂无发布版本'
                    }
                })
            else:
                return jsonify({
                    'success': False,
                    'error': f'GitHub API 响应异常: {response.status_code}'
                }), response.status_code

        except requests.exceptions.ConnectionError:
            return jsonify({'success': False, 'error': '无法连接到 GitHub，请检查网络连接或代理设置'}), 503
        except requests.exceptions.Timeout:
            return jsonify({'success': False, 'error': '连接 GitHub 超时，请检查网络连接或代理设置'}), 504
        except Exception as e:
            return jsonify({'success': False, 'error': str(e)}), 500

    @staticmethod
    def download_update():
        """从 GitHub 下载更新包到本地（SSE 流式返回下载进度）

        下载地址由服务端重新向 GitHub 查询（只认官方仓库的 CsWeaponManager.zip），忽略前端传入的地址；
        先写 .part，校验 SHA256（GitHub 资产摘要）和大小通过后才改名为正式更新包，并记录摘要供 apply 前复核。
        """
        def generate():
            zip_path, part_path, sha_path = _update_paths()
            try:
                rel = requests.get(GITHUB_API_URL, headers={'Accept': 'application/vnd.github.v3+json'}, timeout=15)
                if rel.status_code != 200:
                    yield f"data: {json.dumps({'type': 'error', 'error': f'获取发布信息失败，HTTP 状态码: {rel.status_code}'})}\n\n"
                    return
                asset = _find_update_asset(rel.json())
                if not asset:
                    yield f"data: {json.dumps({'type': 'error', 'error': f'最新发布中没有 {UPDATE_ASSET_NAME}，无可用更新包'})}\n\n"
                    return

                expected_size = int(asset.get('size') or 0)
                digest = (asset.get('digest') or '').lower()
                expected_sha256 = digest[len('sha256:'):] if digest.startswith('sha256:') else ''

                # 旧的（可能未校验的）更新包和记录先清掉
                for p in (zip_path, part_path, sha_path):
                    if os.path.exists(p):
                        os.remove(p)

                resp = requests.get(
                    asset['browser_download_url'],
                    stream=True,
                    timeout=300,
                    headers={'Accept': 'application/octet-stream'}
                )

                if resp.status_code != 200:
                    yield f"data: {json.dumps({'type': 'error', 'error': f'下载失败，HTTP 状态码: {resp.status_code}'})}\n\n"
                    return

                total = int(resp.headers.get('content-length', 0)) or expected_size
                downloaded = 0
                start_time = time.time()
                last_report_time = start_time
                sha256 = hashlib.sha256()

                with open(part_path, 'wb') as f:
                    for chunk in resp.iter_content(chunk_size=65536):
                        if chunk:
                            f.write(chunk)
                            sha256.update(chunk)
                            downloaded += len(chunk)
                            now = time.time()
                            if now - last_report_time >= 0.3 or downloaded == total:
                                elapsed = now - start_time
                                speed = downloaded / elapsed if elapsed > 0 else 0
                                progress = int(downloaded * 100 / total) if total > 0 else 0
                                yield f"data: {json.dumps({'type': 'progress', 'downloaded': downloaded, 'total': total, 'progress': progress, 'speed': _format_file_size(int(speed)) + '/s'})}\n\n"
                                last_report_time = now

                actual_sha256 = sha256.hexdigest()
                if expected_size and downloaded != expected_size:
                    yield f"data: {json.dumps({'type': 'error', 'error': f'更新包不完整（{downloaded}/{expected_size} 字节），已删除，请重新下载'})}\n\n"
                    return
                if expected_sha256 and actual_sha256 != expected_sha256:
                    yield f"data: {json.dumps({'type': 'error', 'error': '更新包 SHA256 校验失败，可能被篡改或损坏，已删除'})}\n\n"
                    return

                os.replace(part_path, zip_path)
                with open(sha_path, 'w', encoding='utf-8') as f:
                    f.write(actual_sha256)

                yield f"data: {json.dumps({'type': 'complete', 'file_size': _format_file_size(downloaded), 'sha256': actual_sha256, 'verified': bool(expected_sha256)})}\n\n"

            except requests.exceptions.ConnectionError:
                yield f"data: {json.dumps({'type': 'error', 'error': '无法连接到 GitHub，请检查网络连接或代理设置'})}\n\n"
            except Exception as e:
                yield f"data: {json.dumps({'type': 'error', 'error': str(e)})}\n\n"
            finally:
                # 没走到改名这一步的半截文件一律删掉
                if os.path.exists(part_path):
                    try:
                        os.remove(part_path)
                    except OSError:
                        pass

        return Response(stream_with_context(generate()), mimetype='text/event-stream', headers={
            'Cache-Control': 'no-cache',
            'X-Accel-Buffering': 'no'
        })

    @staticmethod
    def check_local_update():
        """检查本地是否存在已下载且校验通过的更新包"""
        try:
            zip_path, _, _ = _update_paths()
            if _verified_local_update():
                file_size = os.path.getsize(zip_path)
                return jsonify({'success': True, 'data': {'exists': True, 'file_size': _format_file_size(file_size)}})
            else:
                return jsonify({'success': True, 'data': {'exists': False}})
        except Exception as e:
            return jsonify({'success': False, 'error': str(e)}), 500

    @staticmethod
    def apply_update():
        """调用 update.bat 执行更新"""
        try:
            import subprocess
            base_dir = _get_base_dir()
            update_bat = os.path.join(base_dir, 'update.bat')
            update_zip = os.path.join(base_dir, 'CsWeaponManager.zip')

            if not os.path.exists(update_zip):
                return jsonify({'success': False, 'error': '更新包不存在，请先下载更新'}), 400
            if not _verified_local_update():
                return jsonify({'success': False, 'error': '更新包未通过校验（可能不完整或被替换），请重新下载'}), 400
            if not os.path.exists(update_bat):
                return jsonify({'success': False, 'error': 'update.bat 不存在'}), 400

            subprocess.Popen(
                ['cmd.exe', '/c', 'start', '', update_bat],
                cwd=base_dir,
                env=_update_bat_env(),
                creationflags=subprocess.CREATE_NEW_CONSOLE
            )
            return jsonify({'success': True, 'message': '更新程序已启动'})
        except Exception as e:
            return jsonify({'success': False, 'error': str(e)}), 500

    @staticmethod
    def restart_system():
        """调用 update.bat 重启系统（不检查更新包是否存在）"""
        try:
            import subprocess
            base_dir = _get_base_dir()
            update_bat = os.path.join(base_dir, 'update.bat')

            if not os.path.exists(update_bat):
                return jsonify({'success': False, 'error': 'update.bat 不存在'}), 400

            # restart 参数：只停服务再启动，不需要更新包（不带参数时 update.bat 找不到更新包会直接退出，重启不生效）
            subprocess.Popen(
                ['cmd.exe', '/c', 'start', '', update_bat, 'restart'],
                cwd=base_dir,
                env=_update_bat_env(),
                creationflags=subprocess.CREATE_NEW_CONSOLE
            )
            return jsonify({'success': True, 'message': '系统重启程序已启动'})
        except Exception as e:
            return jsonify({'success': False, 'error': str(e)}), 500
