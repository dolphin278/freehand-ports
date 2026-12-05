"""Generates data/ (40 incident reports, ~2k tokens each) and hidden/truth.json. Deterministic (seed 7)."""
import json, random, sys, os
R = random.Random(7)
OUT = sys.argv[1]
CATS = ["config-change", "capacity", "dependency-outage", "bad-deploy", "hardware", "human-error"]
SVC = ["billing-api", "search-index", "auth-gateway", "checkout", "notifier", "ledger", "media-proxy", "report-runner", "session-store", "geo-lookup"]
VENDOR = ["Northwind CDN", "Tessera Pay", "Brightline DNS", "Orbit SMS", "Kestrel Auth", "Helio Maps"]
PARAM = ["max_connections", "request_timeout_ms", "cache_ttl_s", "retry_budget", "pool_size", "queue_depth"]
HW = ["NVMe drive", "memory module", "top-of-rack switch port", "RAID controller", "network card"]
TOOL = ["db-reset", "purge-cache", "drop-partition", "rotate-keys", "rebuild-index"]
THING = ["the live session table", "all customer export jobs", "the primary search shard", "the active rate-limit counters"]

def hhmm(m): return f"{(m // 60) % 24:02d}:{m % 60:02d}"

def confirmed(c, s):
    t = hhmm(R.randint(0, 1400)); n = R.randint(2, 98)
    return {
     "config-change": [f"After the review meeting the group agreed that a configuration push to {s} at {t} had changed {R.choice(PARAM)} from {R.randint(5,50)} to {R.randint(100,900)}; the incident began when that value reached production.",
                       f"What actually happened is mundane: somebody's settings change for {s} went out at {t}, altering {R.choice(PARAM)}, and nothing else in the system differed before and after it."],
     "capacity": [f"In the end the cause was headroom. {s} reached its connection ceiling after traffic had grown {n}% over the quarter while nothing was scaled to match.",
                  f"The conclusion the team signed off on is that {s} simply ran out of capacity: load kept climbing ({n}% since spring) and the fleet size stayed the same."],
     "dependency-outage": [f"The trigger was upstream. {R.choice(VENDOR)} suffered a regional outage and every call from {s} timed out until their status page went green.",
                           f"We eventually established that the fault was not ours: a third-party provider, {R.choice(VENDOR)}, was down, and {s} was only reporting what it saw."],
     "bad-deploy": [f"The release of {s} shipped that day contained a regression in its request parser; rolling back to the previous build made the errors stop within minutes.",
                    f"Bisecting the changes showed that build {R.randint(100,999)} of {s} introduced the defect, and reverting that build cleared the incident."],
     "hardware": [f"A failing {R.choice(HW)} on host {s}-{R.randint(1,40)} was corrupting writes; swapping the part ended the incident.",
                  f"The physical layer was to blame: a degraded {R.choice(HW)} behind {s} produced intermittent faults until the datacenter team replaced it."],
     "human-error": [f"An engineer ran {R.choice(TOOL)} against production instead of staging, which removed {R.choice(THING)} for {s}.",
                     f"The operator meant to work in the staging environment, but the command ({R.choice(TOOL)}) hit production for {s} and wiped {R.choice(THING)}."],
    }[c][R.randint(0, 1)]

def herring(c, s):
    return {
     "config-change": f"Early on someone suspected a recent settings change to {s}, but the audit log showed no change in the previous week, so that was ruled out.",
     "capacity": f"The first theory was that {s} had simply run out of capacity; the dashboards showed utilisation under 40%, which ruled it out.",
     "dependency-outage": f"We checked whether a vendor such as {R.choice(VENDOR)} was having an outage; their status history was clean, so we dropped that idea.",
     "bad-deploy": f"A deploy of {s} had gone out earlier in the day and drew suspicion, but it was byte-identical to the previous build and was cleared.",
     "hardware": f"Hardware was considered, since a host behind {s} had alerted once last month, but the hardware diagnostics came back healthy.",
     "human-error": f"For a while the team wondered whether an operator mistake was involved; the shell history for the on-call engineers showed nothing relevant.",
    }[c]

FILL = ["The on-call engineer was paged and acknowledged within a few minutes, then opened a bridge call that grew to {n} people.",
        "Support relayed that customers were seeing errors on {s} and a handful of enterprise accounts had escalated.",
        "A parallel thread in the chat room speculated about unrelated alerts; those were later confirmed to be noise from a monitoring migration.",
        "The status page was updated twice with generic wording while the cause was still unknown.",
        "A graph of p99 latency was shared and discussed at length; it showed the expected sawtooth and then a cliff.",
        "Someone asked whether the previous incident on {s} was related; the retro for that one had concluded it was unrelated.",
        "The incident commander asked for a summary every ten minutes and kept a running list of hypotheses."]
LOG = ["{t} WARN {s} upstream response slow ({n} ms)", "{t} INFO {s} health check ok", "{t} ERROR {s} request failed code={n}", "{t} INFO {s} retry scheduled attempt={a}", "{t} DEBUG {s} pool stats active={n} idle={a}"]

def report(i):
    c = CATS[R.randrange(6)]; s = R.choice(SVC)
    start = R.randint(0, 1300); dur = R.randint(12, 240); end = start + dur
    others = R.sample([x for x in CATS if x != c], 3)
    paras = [R.choice(FILL).format(n=R.randint(6, 40), s=s) for _ in range(5)]
    paras.insert(R.randint(1, 4), herring(others[0], s)); paras.insert(R.randint(2, 6), herring(others[1], s))
    paras.insert(R.randint(3, 8), confirmed(c, s)); paras.insert(R.randint(5, 9), herring(others[2], s))
    tl = []
    for k in range(14):
        m = start - 10 + k * (dur // 12 + 3)
        tl.append(f"- {hhmm(m)} {R.choice(FILL).format(n=R.randint(6,40), s=s)[:96]}")
    tl.insert(2, f"- {hhmm(start)} customer-visible impact begins")
    tl.insert(len(tl) - 2, f"- {hhmm(end)} service fully mitigated, impact ends")
    logs = "\n".join(R.choice(LOG).format(t=hhmm(start - 30 + k * 2), s=s, n=R.randint(1, 900), a=R.randint(1, 9)) for k in range(70))
    body = f"# Incident INC-{i:03d}: {s} degradation\n\nService: {s}\nSeverity: SEV{R.randint(1,3)}\n\n## Timeline\n\n" + "\n".join(tl) + "\n\n## Narrative\n\n" + "\n\n".join(paras * 2 if False else paras) + "\n\n## Raw log excerpt\n\n```\n" + logs + "\n```\n\n## Follow-ups\n\n" + "\n".join(f"- {R.choice(FILL).format(n=R.randint(2,9), s=s)}" for _ in range(6)) + "\n"
    # pad with two more rounds of discussion so each report is long, but with no further cause statements
    pad = "\n\n## Discussion notes\n\n" + "\n\n".join(R.choice(FILL).format(n=R.randint(6, 40), s=s) + " " + R.choice(FILL).format(n=R.randint(6, 40), s=s) + " " + R.choice(FILL).format(n=R.randint(6, 40), s=s) for _ in range(14)) + "\n"
    return f"inc-{i:03d}", body + pad, {"category": c, "impact_minutes": dur}

os.makedirs(f"{OUT}/data", exist_ok=True)
truth = {}
for i in range(1, 41):
    name, text, t = report(i)
    open(f"{OUT}/data/{name}.md", "w").write(text); truth[name] = t
json.dump(truth, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "truth.json"), "w"), indent=1)
