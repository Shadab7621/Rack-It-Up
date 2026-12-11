"""Unit tests for the spend_guard Python AST analyzer."""

from engine.analyzers.spend_guard import analyze_python_spend

UNTHROTTLED_APP = """
from fastapi import FastAPI
from google import genai

app = FastAPI()
client = genai.Client()

@app.post("/chat")
def chat(prompt: str):
    return client.interactions.create(model="gemini-4-hydrogen", input=prompt)
"""

CACHED_APP = """
from functools import lru_cache
from fastapi import FastAPI
from google import genai

app = FastAPI()
client = genai.Client()

@app.post("/chat")
@lru_cache(maxsize=128)
def chat(prompt: str):
    return client.interactions.create(model="gemini-4-hydrogen", input=prompt)
"""


def test_flags_unthrottled_ai_endpoint_and_ignores_cached():
    bad = analyze_python_spend(UNTHROTTLED_APP, filename="api/chat.py")
    assert len(bad) == 1
    assert bad[0].rule == "unthrottled-ai-endpoint"

    good = analyze_python_spend(CACHED_APP, filename="api/chat.py")
    assert good == []
