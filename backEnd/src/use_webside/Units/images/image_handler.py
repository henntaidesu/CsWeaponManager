"""
武器图片读取处理器
迁移自 web_side/webSide/read_imges.py
"""
import os
import sys
from flask import send_file, jsonify
from pathlib import Path


def get_base_dir():
    """获取程序运行的基础目录"""
    if getattr(sys, 'frozen', False):
        # 打包后的可执行文件，返回 exe 所在目录
        return Path(sys.executable).parent
    else:
        # 开发环境，返回项目根目录
        return Path(__file__).resolve().parent.parent.parent.parent.parent

# 获取图片文件夹路径
BASE_DIR = get_base_dir()
WEAPON_IMGS_DIR = BASE_DIR / 'weapon_imgs'


def _safe_image_path(image_name):
    """把请求的图片名解析到 weapon_imgs 目录内；跳出目录（../、绝对路径）或不是 .png 时返回 None"""
    base = WEAPON_IMGS_DIR.resolve()
    try:
        path = (base / image_name).resolve()
    except (OSError, ValueError):
        return None
    if path.suffix.lower() != '.png' or not path.is_relative_to(base):
        return None
    return path


class ImageHandler:

    @staticmethod
    def get_weapon_image(image_name):
        """
        获取武器图片
        :param image_name: 图片文件名（包含.png后缀）
        :return: 图片文件或404错误
        """
        try:
            image_path = _safe_image_path(image_name)

            if image_path is None or not image_path.is_file():
                return jsonify({
                    'error': 'Image not found',
                    'message': f'图片 {image_name} 不存在'
                }), 404

            return send_file(
                image_path,
                mimetype='image/png',
                as_attachment=False,
                download_name=image_name
            )

        except Exception as e:
            return jsonify({
                'error': 'Internal server error',
                'message': str(e)
            }), 500

    @staticmethod
    def check_weapon_image(image_name):
        """
        检查武器图片是否存在
        :param image_name: 图片文件名（包含.png后缀）
        :return: JSON响应，包含exists字段
        """
        try:
            image_path = _safe_image_path(image_name)
            exists = image_path is not None and image_path.is_file()

            return jsonify({
                'exists': exists,
                'image_name': image_name,
                'path': None  # 不回显服务器上的绝对路径
            }), 200

        except Exception as e:
            return jsonify({
                'error': 'Internal server error',
                'message': str(e)
            }), 500
