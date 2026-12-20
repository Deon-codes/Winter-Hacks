"""Development HTTP adapter for the repository's existing Lambda handler."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys

from datetime import datetime
from math import isfinite
import json
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import urlopen


sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from aeroguard.api.handler import lambda_handler


def hourly(url, variable, params, start):
    query = urlencode({**params, "hourly": variable, "timeformat": "unixtime",
                       "timezone": "GMT", "forecast_days": 3})
    with urlopen(url + "?" + query, timeout=15) as response:
        data = json.load(response)["hourly"]
    samples = dict(zip(data["time"], data[variable], strict=True))
    # Keep both feeds on the same UTC timeline as the plan reference time.
    hour, seconds = divmod(start.timestamp(), 3600)
    result = []
    for i in range(25):
        t = int(hour + i) * 3600
        a = samples[t]
        b = samples[t + 3600] if seconds else a
        if not (isfinite(a) and isfinite(b)):
            raise ValueError("Missing hourly value")
        result.append(a + (b - a) * seconds / 3600)
    return result


def forecast(query):
    params = parse_qs(query)
    lat, lon = float(params["lat"][0]), float(params["lon"][0])
    stamp = params["start"][0]
    start = datetime.fromisoformat(stamp)
    if start.tzinfo is None or not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise ValueError("Invalid time or coordinates")
    location = {"latitude": lat, "longitude": lon}
    try:
        temp = hourly("https://api.open-meteo.com/v1/forecast", "temperature_2m", location, start)
        pm = hourly("https://air-quality-api.open-meteo.com/v1/air-quality", "pm2_5", location, start)
    except (OSError, KeyError, TypeError, ValueError) as exc:
        raise RuntimeError("Open-Meteo forecast unavailable or incomplete. Retry later.") from exc
    return {"start": stamp, "interval_minutes": 60, "outdoor_temp_c": temp,
            "outdoor_pm25_ugm3": pm, "metadata": {"source": "Open-Meteo / CAMS"}}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlsplit(self.path)
        if url.path != "/forecast":
            if not (url.path.startswith("/solutions") or url.path == "/preferences"):
                return self.send_error(404)
            response = lambda_handler({
                "httpMethod": "GET",
                "path": self.path,
                "queryStringParameters": {k: v[0] for k, v in parse_qs(url.query).items()},
                "body": None,
            })
            payload = response["body"].encode("utf-8")
            self.send_response(response["statusCode"])
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        try:
            body, status = forecast(url.query), 200
        except (KeyError, ValueError):
            body, status = {"error": {"message": "Check coordinates and start time."}}, 400
        except RuntimeError as exc:
            body, status = {"error": {"message": str(exc)}}, 502
        payload = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def log_request(self, code="-", size="-"):
        self.log_message("%s %s %s", self.command, self.path.split("?")[0], code)


    def do_POST(self):
        path = urlsplit(self.path).path
        if path not in (
            "/plan",
            "/simulate",
            "/validate",
            "/chat",
            "/chat/context",
            "/simulate/affordability",
            "/preferences",
        ):
            return self.send_error(404)
        size = int(self.headers.get("Content-Length", 0))
        if not 0 < size <= 1024 * 1024:
            return self.send_error(400)
        response = lambda_handler({
            "httpMethod": "POST",
            "path": path,
            "body": self.rfile.read(size).decode("utf-8"),
        })
        payload = response["body"].encode("utf-8")
        self.send_response(response["statusCode"])
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    with ThreadingHTTPServer((args.host, args.port), Handler) as server:
        print(f"http://{args.host}:{server.server_port}", flush=True)
        server.serve_forever()
