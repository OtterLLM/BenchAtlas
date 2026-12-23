"""Run BenchAtlas locally with Python 3.10 or later."""

import argparse
from pathlib import Path
from backend import api
from backend.server import server


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=19980)
    parser.add_argument("--database", type=Path, default=api.DEFAULT_DB)
    args = parser.parse_args()
    with server(args.host, args.port, args.database) as httpd:
        print(f"BenchAtlas · http://{args.host}:{httpd.server_port}", flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
