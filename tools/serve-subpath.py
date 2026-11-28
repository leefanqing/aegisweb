#!/usr/bin/env python3
"""Serve a directory tree on ONE port with CORS open (GitHub Pages subpath
simulation): e.g. python3 tools/serve-subpath.py hub/aegisweb-sim 8090
serves http://127.0.0.1:8090/aegisweb/veripulse/ and
http://127.0.0.1:8090/aegisweb/alpharadar/ from one origin, exactly like a
GitHub Pages project site. Run from anywhere; Ctrl-C to stop.
"""
import functools
import http.server
import sys
from pathlib import Path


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


if __name__ == "__main__":
    directory = Path(sys.argv[1]).resolve()
    port = int(sys.argv[2]) if len(sys.argv) > 2 else 8090
    handler = functools.partial(CORSHandler, directory=str(directory))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    print(f"serving {directory} on http://127.0.0.1:{port} (Ctrl-C to stop)")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("stopped.")
