"""Bounded subprocess transport; no daemon survives the owning client."""
from __future__ import annotations

import json
import os
import queue
import subprocess
import sys
import threading
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]


def child_environment() -> dict:
    env = dict(os.environ)
    old = env.get("PYTHONPATH", "")
    env["PYTHONPATH"] = str(PROJECT_ROOT) + (os.pathsep + old if old else "")
    env["PYTHONUNBUFFERED"] = "1"
    return env


class ServiceClient:
    def __init__(self, instance_path: Path, timeout: float = 10.0):
        self.instance_path = Path(instance_path).resolve()
        self.timeout = timeout
        self.process = None
        self.pid = None
        self._messages = queue.Queue()
        self._thread = None

    def __enter__(self):
        self.start()
        return self

    def start(self):
        if self.process is not None:
            raise RuntimeError("Client already started")
        self._messages = queue.Queue()
        self.process = subprocess.Popen(
            [sys.executable, "-m", "blackout.service", str(self.instance_path)],
            cwd=PROJECT_ROOT, env=child_environment(), stdin=subprocess.PIPE,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, bufsize=1,
        )
        self.pid = self.process.pid
        process, messages = self.process, self._messages

        def read_stdout():
            try:
                for line in process.stdout:
                    messages.put(line)
            finally:
                messages.put(None)

        self._thread = threading.Thread(target=read_stdout, daemon=True)
        self._thread.start()
        try:
            hello = self._receive()
            if hello.get("ready") is not True or hello.get("pid") != self.pid:
                raise RuntimeError("Invalid child readiness response")
        except Exception:
            self._abort()
            raise
        return self

    def _receive(self):
        try:
            line = self._messages.get(timeout=self.timeout)
        except queue.Empty as exc:
            raise RuntimeError("Service response timed out") from exc
        if line is None:
            raise RuntimeError("Service terminated without a response")
        try:
            response = json.loads(line)
        except json.JSONDecodeError as exc:
            raise RuntimeError("Invalid service JSON") from exc
        if not isinstance(response, dict):
            raise RuntimeError("Invalid service response")
        return response

    def request(self, action: str, **payload) -> dict:
        if self.process is None or self.process.poll() is not None:
            raise RuntimeError("Service is not running")
        try:
            self.process.stdin.write(json.dumps({"action": action, **payload}, ensure_ascii=False) + "\n")
            self.process.stdin.flush()
            response = self._receive()
            if response.get("ok") is not False and (
                response.get("ok") is not True or not isinstance(response.get("result"), dict)
            ):
                raise RuntimeError("Invalid service response envelope")
        except (RuntimeError, OSError, ValueError) as exc:
            # A timed-out action may have committed. Its outcome is unknown;
            # never auto-retry or consume its late reply as a different action.
            self._abort()
            raise RuntimeError(f"Transport closed; action outcome unknown: {exc}") from exc
        if response.get("ok") is False:
            raise RuntimeError(response.get("error", "Service request failed"))
        return response["result"]

    def _release(self, process):
        for stream in (process.stdin, process.stdout, process.stderr):
            if stream is not None:
                stream.close()
        if self._thread is not None:
            self._thread.join(timeout=1)
        self.process = None

    def _abort(self):
        process = self.process
        if process is None:
            return
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=3)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=3)
        self._release(process)

    def close(self):
        process = self.process
        if process is None:
            return
        if process.poll() is None:
            try:
                self.request("shutdown")
                process.wait(timeout=3)
            except Exception:
                self._abort()
                return
        self._release(process)

    def __exit__(self, *_):
        self.close()


def run_worker(instance: Path) -> dict:
    completed = subprocess.run(
        [sys.executable, "-m", "blackout.worker", str(Path(instance).resolve())],
        cwd=PROJECT_ROOT, env=child_environment(), capture_output=True, text=True,
        timeout=15, check=False,
    )
    try:
        result = json.loads(completed.stdout)
    except json.JSONDecodeError as exc:
        raise RuntimeError("Worker did not return a JSON result") from exc
    if completed.returncode != 0 or result.get("ok") is not True:
        raise RuntimeError(result.get("error", "Worker failed"))
    return result
