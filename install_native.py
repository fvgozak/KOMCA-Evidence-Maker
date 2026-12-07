#!/usr/bin/env python3
"""Install a per-user Google Chrome native host, bound to one extension ID."""
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
NAME = 'com.komca.evidence_engine'


def write_private(path, content, mode=0o600):
    temp = path.with_name(path.name + '.tmp')
    fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, mode)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            f.write(content)
        os.replace(temp, path)
    finally:
        if temp.exists():
            temp.unlink()


def build_windows_host(python, data):
    """Chrome needs an executable host on Windows, not a .bat or .py path."""
    subprocess.run([
        str(python), '-m', 'PyInstaller', '--onefile', '--console', '--noconfirm',
        '--name', 'komca-native-host', '--distpath', str(data),
        '--workpath', str(data / 'pyinstaller-build'), '--specpath', str(data),
        str(ROOT / 'native_host.py'),
    ], check=True)
    host = data / 'komca-native-host.exe'
    if not host.is_file():
        raise RuntimeError('Windows Native Messaging 실행 파일을 만들지 못했습니다.')
    return host


def register_windows_host(manifest):
    import winreg
    key = 'Software\\Google\\Chrome\\NativeMessagingHosts\\' + NAME
    with winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, key, 0, winreg.KEY_SET_VALUE) as handle:
        winreg.SetValueEx(handle, '', 0, winreg.REG_SZ, str(manifest))


def install(extension_id, home=None, platform_name=None):
    if not re.fullmatch(r'[a-p]{32}', extension_id):
        raise ValueError('Chrome 확장 프로그램 ID가 올바르지 않습니다.')
    platform_name = sys.platform if platform_name is None else platform_name
    if platform_name not in ('darwin', 'win32'):
        raise ValueError('현재는 macOS와 Windows의 Google Chrome만 지원합니다.')
    home = Path.home() if home is None else Path(home)
    data = home / '.komca-evidence'
    data.mkdir(mode=0o700, parents=True, exist_ok=True)
    origin = 'chrome-extension://' + extension_id + '/'

    if platform_name == 'win32':
        python = ROOT / '.venv-headless' / 'Scripts' / 'python.exe'
        if not python.is_file():
            raise ValueError('install-connection.bat으로 가상환경을 먼저 설치하세요.')
        host = build_windows_host(python, data)
        write_private(data / 'native-root.txt', str(ROOT) + '\n')
        manifest = data / (NAME + '.json')
    else:
        python = ROOT / '.venv-headless' / 'bin' / 'python'
        if not python.is_file():
            raise ValueError('install-connection.sh로 가상환경을 먼저 설치하세요.')
        hosts = home / 'Library/Application Support/Google/Chrome/NativeMessagingHosts'
        hosts.mkdir(parents=True, exist_ok=True)
        host = data / 'native-host.command'
        write_private(host, '#!/bin/sh\nexec ' + shlex.quote(str(python)) + ' '
                      + shlex.quote(str(ROOT / 'native_host.py')) + ' "$@"\n', 0o700)
        manifest = hosts / (NAME + '.json')

    write_private(data / 'native-origin.txt', origin + '\n')
    info = {'name': NAME, 'description': 'KOMCA local collector launcher',
            'path': str(host), 'type': 'stdio', 'allowed_origins': [origin]}
    write_private(manifest, json.dumps(info, ensure_ascii=False, indent=2) + '\n')
    if platform_name == 'win32':
        register_windows_host(manifest)
    return manifest


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('Usage: install-connection.sh / install-connection.bat <Chrome extension ID>')
    print('연결 등록 완료:', install(sys.argv[1]))
    print('이제 Chrome 확장 프로그램을 새로고침하세요. 터미널을 닫아도 됩니다.')
