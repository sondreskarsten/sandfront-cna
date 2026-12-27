"""Refresh the R binding ledger. Never infer a game result from source or trace counts."""
from collections import Counter, defaultdict
from pathlib import Path
import csv

d = Path(__file__).resolve().parent
previous = d.parent / "2026-12-26-functions"
repo = d.parents[1]


def rows(path):
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def indexed(path):
    table = rows(path)
    mapping = {row["name"]: row for row in table}
    assert len(mapping) == len(table), path
    return mapping


def text(path):
    return [s.split("|") for s in path.read_text(encoding="utf-8-sig").splitlines()
            if s and not s.startswith("#")]


def group(data, value, names):
    for name in names.split():
        assert name not in data, name
        data[name] = value


old = indexed(previous / "functions.csv")
pending = (d / "bindings.tmp").exists()
assert pending == (d / "changes.tmp").exists(), "Refresh inventory.R and changes.R together"
bindings = indexed(d / ("bindings.tmp" if pending else "functions.csv"))
changes = indexed(d / "changes.tmp") if pending else bindings
assert old.keys() <= bindings.keys() == changes.keys()
areas = {k: (code, panel) for k, code, panel, _ in text(previous / "areas.txt")}
areas["sheets"] = ("", "")  # No verified equivalent of the seventeen linked log sheets.
routes = {}
for area, names in text(d / "routes.txt"):
    group(routes, area, names)
assert routes.keys() == bindings.keys() - old.keys()
evidence = {}
for status, ref, names in text(d / "evidence.txt"):
    assert status in ("sampled", "partial")
    group(evidence, (status, ref), names)
assert evidence.keys() <= bindings.keys()

steps = defaultdict(list)
for row in rows(d / "steps.csv"):
    steps[row["action"]].append(row["step"] + "/" + row["who"])
assert steps.keys() == {name.split("$")[1] for name in bindings if name.startswith("random_orders$")}
traces = {}
for mode in ("land", "combined"):
    trace = indexed(d / ("played-" + mode + ".csv"))
    assert trace.keys() <= bindings.keys() and all(int(x["entries"]) > 0 for x in trace.values())
    traces[mode] = trace

variants = (repo / "crates/cna-game/src/order.rs").read_text(encoding="utf-8")
for name, entry in bindings.items():
    if name in old:
        before = old[name]
        assert before["site"].split(":")[0] == entry["site"].split(":")[0]
        area, code, panel = (before[key] for key in ("area", "review", "surface"))
        entry["earlier_status"] = before["status"]
    else:
        area = routes[name]
        code, panel = areas[area]
    if entry["alias"]:
        assert bindings[entry["alias"]]["site"] == entry["site"]
    if panel:
        assert (repo / "land/src" / (panel + ".svelte")).is_file(), panel
    if "/" in code:
        crate, file = code.split("/", 1)
        folder = {"g": "game", "s": "support", "r": "rules"}[crate]
        assert (repo / ("crates/cna-" + folder) / "src" / (file + ".rs")).is_file(), code
    elif code and not code.endswith(".js"):
        assert code in variants, code
    elif code:
        assert (repo / code).is_file(), code
    if pending:
        entry.update(changes[name])
    entry.update(area=area, review=code, surface=panel)
    entry["step"] = " / ".join(steps.get(name.removeprefix("random_orders$"), []))
    for mode, trace in traces.items():
        entry["R_" + mode] = trace.get(name, {}).get("entries", "")
    entry["status"], entry["evidence"] = evidence.get(name, ("unknown", ""))

for key in ["role", "status", "since293eaaf", "sinceDe6548a"]:
    print(key, Counter(r[key] for r in bindings.values()))
print("bindings cited in R tests", sum(bool(r["direct_test"]) for r in bindings.values()))
print("step rows", sum(map(len, steps.values())), "actions", len(steps))
print("binding sites", len({x["site"] for x in bindings.values()}))
observed = traces["land"].keys() | traces["combined"].keys()
print("land, combined, union", *(len(t) for t in traces.values()), len(observed))
print("unseen", len(bindings) - len(observed))
print("unseen changes since de6548a", sorted(k for k in bindings.keys() - observed
                                             if changes[k]["sinceDe6548a"] != "same"))
fields = ("name site role alias status evidence sinceDe6548a since293eaaf earlier_status "
          "area review surface step cases direct_test R_land R_combined R_idle R_unplayed dependencies")
with (d / "functions.csv").open("w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=fields.split(), lineterminator="\n")
    w.writeheader()
    w.writerows(sorted(bindings.values(), key=lambda r: (r["site"].split(":")[0],
                                                         *map(int, r["site"].split(":")[1:]), r["name"])))
if pending:
    for name in ("bindings.tmp", "changes.tmp"):
        (d / name).unlink()
