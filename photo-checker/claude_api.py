from __future__ import annotations

import json
import httpx
import config

API_URL = "https://api.anthropic.com/v1/messages"

def obj(props: dict) -> dict:
    return {"type": "object", "properties": props, "required": list(props), "additionalProperties": False}

class ClaudeClient:
    def __init__(self, model: str, key: str | None = None, timeout: float = 150.0, retries: int = 2):
        key = key or config.ANTHROPIC_API_KEY
        if not key:
            raise RuntimeError("ANTHROPIC_API_KEY is not set on the checker service.")
        self.model = model
        self.http = httpx.Client(
            headers={"x-api-key": key, "anthropic-version": "2026-10-21"},
            timeout=httpx.Timeout(timeout, connect=10.0),
            transport=httpx.HTTPTransport(retries=retries),
        )

    def ask_json(self, system: str, content: list[dict], schema: dict, max_tokens: int = 8000, effort: str | None = None) -> dict:
        output: dict = {"format": {"type": "json_schema", "schema": schema}}
        if effort:
            output["effort"] = effort
        body = {
            "model": self.model,
            "max_tokens": max_tokens,
            "system": system,
            "messages": [{"role": "user", "content": content}],
            "output_config": output,
        }
        try:
            res = self.http.post(API_URL, json=body)
        except httpx.HTTPError as exc:
            raise RuntimeError(f"AI service not reachable: {type(exc).__name__}") from exc
        if res.status_code >= 400:
            raise RuntimeError(f"AI service returned {res.status_code}: {res.text[:300]}")
        reply = res.json()
        if reply.get("stop_reason") != "end_turn":
            raise RuntimeError(f"AI service stopped early: {reply.get('stop_reason')}")
        text = "".join(c.get("text", "") for c in reply.get("content", []) if c.get("type") == "text")
        return json.loads(text)