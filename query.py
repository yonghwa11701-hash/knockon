"""Read-only Cypher CLI for the headless agent: python query.py "MATCH ... RETURN ..." """
import re, sys
from turingdb import TuringDB
# CALL is blocked too: procedures can reach history, changes and graph management, not just reads.
WRITE = re.compile(r"\b(CREATE|MERGE|SET|DELETE|DETACH|REMOVE|LOAD|COMMIT|CHANGE|DROP|CALL|SUBMIT)\b", re.I)
q = " ".join(sys.argv[1:])
if WRITE.search(q) or ";" in q:
    sys.exit("Refused: read-only, one query, no CALL.")
db = TuringDB(host="localhost", port=6666); db.set_graph("petrochem_ops")
try:
    df = db.query(q)
except Exception as e:
    sys.exit(f"Query error: {e}")
if df is None or len(df) == 0:
    print("(0 rows)"); sys.exit()
print(df.head(200).to_csv(index=False, sep="|"), end="")
print(f"({len(df)} rows{', first 200 shown, add LIMIT or aggregate' if len(df) > 200 else ''})")
