#!/usr/bin/env python3
"""Run the bundled buddy-multimodal-generation CLI with a TLS 1.2 cap.

部分网络环境（中间设备/安全网关）会对 Python 默认的 TLS 1.3 ClientHello（含 ML-KEM 混合密钥共享）
直接 RST，表现为 requests 的 ConnectionResetError；改用 TLS 1.2 后握手正常（curl / openssl 默认协商
TLS 1.3 也能通，但其中间件兼容性不稳定）。这里在加载官方脚本前把 urllib3 的 SSLContext 上限设为
TLS 1.2，其余参数/鉴权/输出格式完全不变。

用法: python gen_client.py <buddy-multimodal-generation.py> <子命令与参数...>
"""
import runpy
import ssl
import sys
import urllib3.connection as _connection
import urllib3.util.ssl_ as _ssl_util

_original = _ssl_util.create_urllib3_context


def _tls12_context(*args, **kwargs):
    context = _original(*args, **kwargs)
    context.maximum_version = ssl.TLSVersion.TLSv1_2
    return context


_ssl_util.create_urllib3_context = _tls12_context
_connection.create_urllib3_context = _tls12_context

if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit("usage: gen_client.py <script.py> [args...]")
    target = sys.argv[1]
    sys.argv = sys.argv[1:]
    runpy.run_path(target, run_name="__main__")
