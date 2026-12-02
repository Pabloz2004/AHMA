"""AHMA AI diagnosis service (Python 3, standard library HTTP server).

One operation: POST /diagnose with {"applianceModel": str, "symptom": str}
returns {"probableCause": str, "recommendedStep": str, "safetyCritical": bool}.
It listens on 127.0.0.1 only. AI_MODE=stub (default) answers from a fixed table;
AI_MODE=live asks the Anthropic API.
"""

import json
import os
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from live import LiveProviderError, live_diagnosis  # noqa: E402
from stub_table import stub_diagnosis  # noqa: E402

# Demo and test aids of stub mode only: these phrases simulate a slow or broken AI provider,
# so that exception E.2 of AHMA-05 can be shown and tested without a live service.
SIMULATE_TIMEOUT = "simulate timeout"
SIMULATE_OUTAGE = "simulate outage"
TIMEOUT_DELAY_SECONDS = 11

MAX_BODY = 16 * 1024
MAX_SYMPTOM = 1000
MAX_MODEL = 200


def load_env_file(path: Path) -> None:
    """Reads KEY=VALUE lines from the repository's .env without overriding real environment variables."""
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def ai_mode() -> str:
    return "live" if os.environ.get("AI_MODE", "stub").strip().lower() == "live" else "stub"


def diagnose(appliance_model: str, symptom: str) -> dict:
    if ai_mode() == "live":
        return live_diagnosis(appliance_model, symptom)
    return stub_diagnosis(appliance_model, symptom)


class Handler(BaseHTTPRequestHandler):
    server_version = "AHMA-AI"
    sys_version = ""

    def _send(self, status: int, body: dict) -> None:
        data = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            # The caller stopped waiting (for example after its 10-second timeout).
            pass

    def do_GET(self) -> None:  # noqa: N802
        if self.path == "/health":
            self._send(200, {"status": "ok", "mode": ai_mode()})
        else:
            self._send(404, {"error": "not found"})

    def do_POST(self) -> None:  # noqa: N802
        if self.path != "/diagnose":
            self._send(404, {"error": "not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = -1
        if length <= 0 or length > MAX_BODY:
            self._send(400, {"error": "invalid request"})
            return
        try:
            body = json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            self._send(400, {"error": "invalid request"})
            return
        model = body.get("applianceModel") if isinstance(body, dict) else None
        symptom = body.get("symptom") if isinstance(body, dict) else None
        if not isinstance(model, str) or not isinstance(symptom, str) or not symptom.strip():
            self._send(400, {"error": "invalid request"})
            return
        if ai_mode() == "stub" and SIMULATE_OUTAGE in symptom.lower():
            self._send(503, {"error": "provider unavailable"})
            return
        if ai_mode() == "stub" and SIMULATE_TIMEOUT in symptom.lower():
            time.sleep(TIMEOUT_DELAY_SECONDS)
        try:
            result = diagnose(model[:MAX_MODEL], symptom[:MAX_SYMPTOM])
        except LiveProviderError as error:
            sys.stderr.write(f"[ai-service] provider unavailable: {error}\n")
            self._send(502, {"error": "provider unavailable"})
            return
        self._send(200, result)

    def log_message(self, format: str, *args) -> None:  # noqa: A002
        # Requests are not logged: symptoms are the homeowner's text.
        return


def main() -> None:
    load_env_file(Path(__file__).resolve().parent.parent / ".env")
    port = int(os.environ.get("AI_SERVICE_PORT", "8001"))
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"AHMA AI service listening on http://127.0.0.1:{port} (mode: {ai_mode()})", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
