"""summarize.py: one row per run in results/, from the committed .err (runner log), .out and .grade files only.
A run 'pruned' if the runner logged at least one applied memory edit; the edit text is the runner's own record."""
import glob, json, os, re
rows = []
for err in sorted(glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), "results", "*.err"))):
    name = os.path.basename(err)[:-4]
    lines = open(err).read().splitlines()
    ctx = [int(m.group(1)) for m in (re.search(r"context (\d+)", l) for l in lines) if m]
    edits = [l.split("memory edits applied: ")[1].split(" | ")[0] for l in lines if "memory edits applied" in l]
    out = json.loads(open(err[:-4] + ".out").read().splitlines()[-1])
    grade = open(err[:-4] + ".grade").read().strip().splitlines()[-1]
    rows.append((name, ctx[0], max(ctx), ctx[-1], edits, grade, out.get("num_turns")))
print("| run | context at start | max | at end | memory edits the model made | grader | turns |\n| --- | --- | --- | --- | --- | --- | --- |")
for n, c0, cm, ce, e, g, t in rows:
    print(f"| {n} | {c0:,} | {cm:,} | {ce:,} | {'; '.join(e) or 'none'} | {g} | {t} |")
