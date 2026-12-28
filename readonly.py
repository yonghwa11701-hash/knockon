"""One read-only check for every agent-written Cypher query (query.py, tracer.py, reviewer.py).

Refuses write and procedure keywords (CALL can reach history, changes and graph management) and more than one
statement. Quoted strings and comments are blanked first, so a value such as 'Change control' or 'a;b' is not refused.
"""
import re

WRITE = re.compile(r"\b(CREATE|MERGE|SET|DELETE|DETACH|REMOVE|LOAD|COMMIT|CHANGE|DROP|CALL|SUBMIT|FOREACH)\b", re.I)
_STRINGS = re.compile(r"'(?:[^'\\]|\\.)*'|\"(?:[^\"\\]|\\.)*\"|`[^`]*`|//[^\n]*|/\*.*?\*/", re.S)


def refusal(q) -> str | None:
    """None if the query may run, otherwise the reason it is refused."""
    if not isinstance(q, str) or not q.strip():
        return "empty query"
    code = _STRINGS.sub("''", q)
    if code.count("'") % 2 or code.count('"') % 2:
        return "unbalanced quotes"
    if WRITE.search(code):
        return "read-only: write and CALL keywords are refused"
    if ";" in code.rstrip().rstrip(";"):
        return "one statement only"
    return None
