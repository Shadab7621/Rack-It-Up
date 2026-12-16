import time

from engine.analyzers.attack_paths import analyze_attack_paths
from engine.graph import build_graph
from engine.schema import ParsedResource


def test_dense_graph_finishes_fast():
    n = 14
    res = [ParsedResource(address=f"aws_security_group.s{i}", type="aws_security_group", name=f"s{i}", actions=["create"],
                          attributes={}, references={}) for i in range(n)]
    res.append(ParsedResource(address="aws_db_instance.db", type="aws_db_instance", name="db", actions=["create"],
                              attributes={}, references={}))
    g = build_graph(res)
    g.add_node("internet")
    for i in range(n):
        g.add_edge("internet", f"aws_security_group.s{i}")
        g.add_edge(f"aws_security_group.s{i}", "aws_db_instance.db")
        for j in range(n):
            if i != j:
                g.add_edge(f"aws_security_group.s{i}", f"aws_security_group.s{j}")
    t = time.time()
    findings = analyze_attack_paths(g, res)
    assert time.time() - t < 5
    assert findings
