from action.post_pr_comment import collect_tf_text

B = 'resource "aws_s3_bucket" "{n}" {{\n  bucket = "{n}"\n}}\n'


def test_recurses_and_root_wins(tmp_path):
    (tmp_path / "main.tf").write_text(B.format(n="a"))
    (tmp_path / "provider.tf").write_text('provider "aws" {}\n')
    (tmp_path / "modules" / "m").mkdir(parents=True)
    (tmp_path / "modules" / "m" / "main.tf").write_text(B.format(n="b"))
    (tmp_path / "copy").mkdir()
    (tmp_path / "copy" / "main.tf").write_text(B.format(n="a"))  # same declaration as root: skipped
    (tmp_path / ".terraform").mkdir()
    (tmp_path / ".terraform" / "x.tf").write_text(B.format(n="z"))
    out = collect_tf_text(tmp_path)
    assert out.count('resource "aws_s3_bucket" "a"') == 1
    assert '"b"' in out and '"z"' not in out and "provider" not in out
