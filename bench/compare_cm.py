"""compare_cm.py: claude-freehand-memory (arm cm) against claude-freehand (cf) and Claude Code's default (cb),
from results/results.jsonl. Per task: passes/trials, mean cost, mean wall time; totals are sums of per-task means
(the same convention as the README tables)."""
import json
from collections import defaultdict

rows = [json.loads(l) for l in open(__file__.rsplit("/", 1)[0] + "/results/results.jsonl") if l.strip()]
cells = defaultdict(list)
for r in rows:
    if r["arm"] in ("cb", "cf", "cm") and r.get("usage"):
        cells[(r["task"], r["arm"])].append(r)
tasks = sorted({t for t, a in cells if a == "cm"})
mean = lambda xs: sum(xs) / len(xs)


def cell(t, a):
    c = cells[(t, a)]
    return (sum(1 for r in c if r["pass"]), len(c), mean([r["usage"]["cost"] for r in c]), mean([r["secs"] for r in c]))


print("| task | pass cb / cf / cm | cost cb → cf → cm | time cb → cf → cm |\n| --- | --- | --- | --- |")
tot = {a: [0.0, 0.0] for a in ("cb", "cf", "cm")}
for t in tasks:
    cs = {a: cell(t, a) for a in tot}
    for a in tot:
        tot[a][0] += cs[a][2]
        tot[a][1] += cs[a][3]
    print(f"| {t} | " + " / ".join(f"{cs[a][0]}/{cs[a][1]}" for a in tot) + " | " + " → ".join(f"${cs[a][2]:.2f}" for a in tot) + " | " + " → ".join(f"{cs[a][3]:.0f} s" for a in tot) + " |")
print("| **total** | | " + " → ".join(f"**${tot[a][0]:.2f}**" for a in tot) + " | " + " → ".join(f"**{tot[a][1]:.0f} s**" for a in tot) + " |")
print(f"\ncm vs cf: cost {100*(tot['cm'][0]/tot['cf'][0]-1):+.0f}%, time {100*(tot['cm'][1]/tot['cf'][1]-1):+.0f}%;  cm vs cb: cost {100*(tot['cm'][0]/tot['cb'][0]-1):+.0f}%, time {100*(tot['cm'][1]/tot['cb'][1]-1):+.0f}%")
