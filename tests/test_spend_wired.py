"""spend_guard is wired into the pipeline; advisory findings never reach the AI or the verifier."""
from pathlib import Path

from action.post_pr_comment import collect_py_files
from engine.pipeline import analyze_hcl, analyze_plan
from engine.schema import ADVISORY_RULES
from engine.verifier import _build_verification

APP = '''
from fastapi import FastAPI
import openai
app = FastAPI()

@app.post("/chat")
def chat(q: str):
    return openai.chat.completions.create(model="gpt-4o", messages=[{"role": "user", "content": q}])
'''
TF = 'resource "aws_s3_bucket" "b" {\n  bucket = "x"\n}\n'


def test_py_sources_produce_finding():
    r = analyze_hcl(TF, py_sources={"app.py": APP})
    assert any(f.rule == "unthrottled-ai-endpoint" for f in r.findings)


def test_no_py_sources_unchanged():
    r = analyze_hcl(TF)
    assert all(f.rule != "unthrottled-ai-endpoint" for f in r.findings)


def test_syntax_error_file_skipped():
    r = analyze_hcl(TF, py_sources={"bad.py": "def (:", "app.py": APP})
    assert any(f.rule == "unthrottled-ai-endpoint" for f in r.findings)


def test_advisory_not_counted_in_verification():
    before = analyze_hcl(TF, py_sources={"app.py": APP})
    after = analyze_hcl(TF, py_sources={"app.py": APP})
    v = _build_verification(before, after)
    assert v.findings_before == len([f for f in before.findings if f.rule not in ADVISORY_RULES])
    assert v.findings_after == v.findings_before


def test_collect_py_files_skips_vendored(tmp_path: Path):
    (tmp_path / "app.py").write_text(APP)
    (tmp_path / "tests").mkdir(); (tmp_path / "tests" / "t.py").write_text(APP)
    (tmp_path / "node_modules").mkdir(); (tmp_path / "node_modules" / "x.py").write_text(APP)
    assert list(collect_py_files(tmp_path)) == ["app.py"]
