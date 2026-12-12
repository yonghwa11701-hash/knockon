"""Read-only Cypher CLI for the headless agent: python query.py "MATCH ... RETURN ..." """
import sys
from turingdb import TuringDB
from readonly import refusal
q = " ".join(sys.argv[1:])
if (why := refusal(q)):
    sys.exit(f"Refused: {why}.")
db = TuringDB(host="localhost", port=6666); db.set_graph("petrochem_ops")
try:
    df = db.query(q)
except Exception as e:
    sys.exit(f"Query error: {e}")
if df is None or len(df) == 0:
    print("(0 rows)"); sys.exit()
print(df.head(200).to_csv(index=False, sep="|"), end="")
print(f"({len(df)} rows{', first 200 shown, add LIMIT or aggregate' if len(df) > 200 else ''})")
