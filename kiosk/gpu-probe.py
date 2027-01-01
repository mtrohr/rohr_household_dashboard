#!/usr/bin/env python3
"""Tries GPU settings on the kiosk one by one and reports what Chromium did with each.

Usage: sudo python3 gpu-probe.py
Takes about three minutes. The screen restarts several times. Your settings come back at the end.
"""

import base64
import json
import os
import shutil
import socket
import struct
import subprocess
import sys
import time
import urllib.request

CONF = "/etc/family-hub-kiosk.conf"
PORT = 9222

# (name, extra Chromium flags, PAN_MESA_DEBUG)
VARIANTS = [
    ("current", "", ""),
    ("ignore blocklist", "--ignore-gpu-blocklist", ""),
    ("blocklist + GLES", "--ignore-gpu-blocklist --use-angle=gles", ""),
    ("Mesa gl3", "--ignore-gpu-blocklist", "gl3"),
    ("Mesa gl3 + GLES", "--ignore-gpu-blocklist --use-angle=gles", "gl3"),
]


def recv_exact(sock, n):
    data = b""
    while len(data) < n:
        part = sock.recv(n - len(data))
        if not part:
            raise OSError("connection closed")
        data += part
    return data


def devtools_call(ws_url, method):
    """One request over the DevTools WebSocket, standard library only."""
    host_port, path = ws_url[len("ws://") :].split("/", 1)
    host, port = host_port.split(":")
    with socket.create_connection((host, int(port)), timeout=20) as sock:
        key = base64.b64encode(os.urandom(16)).decode()
        sock.sendall(
            f"GET /{path} HTTP/1.1\r\nHost: {host_port}\r\nUpgrade: websocket\r\n"
            f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n".encode()
        )
        head = b""
        while not head.endswith(b"\r\n\r\n"):
            head += recv_exact(sock, 1)
        if b" 101 " not in head.split(b"\r\n")[0]:
            raise OSError(head.split(b"\r\n")[0].decode())
        payload = json.dumps({"id": 1, "method": method}).encode()
        mask = os.urandom(4)
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        sock.sendall(bytes([0x81, 0x80 | len(payload)]) + mask + masked)
        message = b""
        while True:
            first, second = recv_exact(sock, 2)
            length = second & 0x7F
            if length == 126:
                length = struct.unpack(">H", recv_exact(sock, 2))[0]
            elif length == 127:
                length = struct.unpack(">Q", recv_exact(sock, 8))[0]
            message += recv_exact(sock, length)
            if first & 0x80:
                reply = json.loads(message)
                if reply.get("id") == 1:
                    return reply["result"]
                message = b""


def gpu_status(port=PORT, wait=90):
    deadline = time.time() + wait
    while True:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/json/version", timeout=5) as res:
                ws_url = json.load(res)["webSocketDebuggerUrl"]
            break
        except (OSError, ValueError):
            if time.time() > deadline:
                raise
            time.sleep(2)
    time.sleep(12)  # Let the GPU process settle, or fail and fall back.
    return devtools_call(ws_url, "SystemInfo.getInfo")["gpu"]


def report(gpu):
    status = gpu.get("featureStatus", {})
    for name in ("gpu_compositing", "rasterization", "opengl"):
        print(f"  {name}: {status.get(name, '?')}")
    aux = gpu.get("auxAttributes", {})
    print(f"  renderer: {aux.get('glRenderer') or '?'}")
    print(f"  version: {aux.get('glVersion') or '?'}")


def es_version(mesa_debug):
    if not shutil.which("eglinfo"):
        return "eglinfo not installed"
    env = {**os.environ, "PAN_MESA_DEBUG": mesa_debug}
    out = subprocess.run(["eglinfo", "-B", "-p", "gbm"], env=env, capture_output=True, text=True)
    lines = [line for line in out.stdout.splitlines() if line.startswith("OpenGL ES profile version")]
    return lines[0].split(":", 1)[1].strip() if lines else "none"


def write_conf(original, flags, mesa_debug):
    lines = [
        line
        for line in original.splitlines()
        if not line.startswith(("CHROMIUM_FLAGS=", "PAN_MESA_DEBUG="))
    ]
    old = next((l.split("=", 1)[1] for l in original.splitlines() if l.startswith("CHROMIUM_FLAGS=")), "")
    old = old.strip().strip("\"'")
    debug = f"--remote-debugging-port={PORT} --enable-logging=stderr"
    lines.append(f"CHROMIUM_FLAGS={' '.join(x for x in (old, flags, debug) if x)}")
    if mesa_debug:
        lines.append(f"PAN_MESA_DEBUG={mesa_debug}")
    with open(CONF, "w") as f:
        f.write("\n".join(lines) + "\n")


def restart():
    subprocess.run(["systemctl", "restart", "family-hub-kiosk"], check=True)


def log_errors(since):
    out = subprocess.run(
        ["journalctl", "-u", "family-hub-kiosk", "--since", f"@{since}", "--no-pager", "-o", "cat"],
        capture_output=True,
        text=True,
    ).stdout
    words = ("ERROR:gpu", "ERROR:ui/gl", "ERROR:gl_", "angle", "egl", "gles", "gpu process")
    seen = []
    for line in out.splitlines():
        if any(w.lower() in line.lower() for w in words):
            short = line.split("] ", 1)[-1][:160]
            if short not in seen:
                seen.append(short)
    for line in seen[:6]:
        print(f"  log: {line}")


def main():
    if os.geteuid() != 0:
        sys.exit("Run with sudo.")
    with open(CONF) as f:
        original = f.read()
    print(f"OpenGL ES, normal: {es_version('')}")
    print(f"OpenGL ES, with gl3: {es_version('gl3')}")
    try:
        for name, flags, mesa_debug in VARIANTS:
            print(f"\n== {name}", flush=True)
            write_conf(original, flags, mesa_debug)
            since = int(time.time())
            restart()
            try:
                report(gpu_status())
            except (OSError, ValueError, KeyError) as error:
                print(f"  no answer from Chromium: {error}")
            log_errors(since)
    finally:
        with open(CONF, "w") as f:
            f.write(original)
        restart()
        print("\nYour settings are back.")


if __name__ == "__main__":
    main()
