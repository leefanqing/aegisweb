#!/usr/bin/env python3
"""Serve AegisWeb Site A on :8080 and Site B on :8081 (loopback HTTP,
allowed for local development by MVP §3.3), with CORS open on public
agent artifacts so a browser on one origin can fetch the peer manifest.
Usage: python3 tools/serve.py   (run from the aegisweb-release/ directory)
"""
import functools
import http.server
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class CORSHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def log_message(self, fmt, *args):
        pass


def serve(port, directory):
    handler = functools.partial(CORSHandler, directory=str(directory))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    print(f"serving {directory} on http://localhost:{port}")
    return httpd


if __name__ == "__main__":
    serve(8080, ROOT / "veripulse")
    serve(8081, ROOT / "alpharadar")
    print("Press Ctrl-C to stop.")
    try:
        threading.Event().wait()
    except KeyboardInterrupt:
        print("stopped.")
