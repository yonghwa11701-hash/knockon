from readonly import refusal

def test_reads_pass():
    for q in ["MATCH (n:Lot) RETURN count(n)",
              "MATCH (c:Control) WHERE c.name = 'Change control' RETURN c",   # keyword inside a string
              "MATCH (n) WHERE n.note = 'a;b' RETURN n",                       # ; inside a string
              "MATCH (n) RETURN n.sid AS `set`",                               # keyword as a quoted alias
              "MATCH (n) RETURN n;"]:                                          # one trailing ;
        assert refusal(q) is None, q

def test_writes_and_calls_refused():
    for q in ["CREATE (n:X)", "MATCH (n) SET n.a = 1", "MATCH (n) DETACH DELETE n", "call db.history()",
              "MATCH (n) RETURN n; MATCH (m) DELETE m", "MATCH (n) RETURN n; MATCH (m) RETURN m",
              "MATCH (n) WHERE n.a = 'x' CREATE (m)", "MATCH (n) WHERE n.a = 'unclosed RETURN n", "", None]:
        assert refusal(q), q
