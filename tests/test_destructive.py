from engine.pipeline import analyze_plan


def _plan(actions, rtype="aws_db_instance", replace_paths=None):
    ch = {"actions": actions, "before": {"engine": "postgres"}, "after": None if actions == ["delete"] else {"engine": "postgres"}}
    if replace_paths:
        ch["replace_paths"] = replace_paths
    return {"resource_changes": [{"address": f"{rtype}.db", "type": rtype, "name": "db", "change": ch}], "configuration": {}}


def test_replacement_blocks():
    r = analyze_plan(_plan(["delete", "create"], replace_paths=[["identifier"]]))
    f = [x for x in r.findings if x.rule == "stateful-replacement"]
    assert f and "identifier" in f[0].why and r.verdict.decision == "block"


def test_pure_delete_flagged():
    r = analyze_plan(_plan(["delete"], "aws_s3_bucket"))
    assert any(x.rule == "stateful-deletion" for x in r.findings)


def test_in_place_update_and_stateless_ignored():
    destructive = {"stateful-replacement", "stateful-deletion"}
    assert not [f for f in analyze_plan(_plan(["update"])).findings if f.rule in destructive]
    assert not [f for f in analyze_plan(_plan(["delete", "create"], "aws_security_group")).findings if f.rule in destructive]


def test_ignore_rules_and_approved():
    cfg = "ignore_rules:\n  - stateful-replacement\n"
    assert not [x for x in analyze_plan(_plan(["delete", "create"]), config_yaml=cfg).findings if x.rule == "stateful-replacement"]
    r = analyze_plan(_plan(["delete", "create"]), config_yaml="approved: true\n")
    assert r.verdict.decision == "allow"


def test_unpriced_instance_type_warns_but_absent_does_not():
    def plan(attrs):
        return {"resource_changes": [{"address": "aws_instance.a", "type": "aws_instance", "name": "a",
                                      "change": {"actions": ["create"], "after": attrs}}], "configuration": {}}
    assert any(f.rule == "unpriced-resource" for f in analyze_plan(plan({"instance_type": "x9.weird"})).findings)
    assert not any(f.rule == "unpriced-resource" for f in analyze_plan(plan({"instance_type": "t3.micro"})).findings)
    assert not any(f.rule == "unpriced-resource" for f in analyze_plan(plan({})).findings)
