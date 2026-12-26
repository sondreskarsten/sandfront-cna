# Load the R inventory, keep lookup and live parity separate, check every route.
from pathlib import Path
import csv
from collections import Counter, defaultdict
from itertools import groupby

d = Path(__file__).resolve().parent
repo = d.parents[1]
def lines(name):
    for line in (d / name).read_text(encoding="utf-8-sig").splitlines():
        if line and not line.startswith("#"):
            yield line

def csv_rows(name):
    with (d / name).open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))

def verify_code(code):
    if "/" in code:
        crate, name = code.split("/", 1)
        path = "crates/cna-" + {"g":"game","r":"rules","s":"support"}[crate] + "/src/" + name + ".rs"
    else:
        path = code
    if not (repo / path).is_file():
        raise ValueError(f"Missing {path}")

def only(mapping, key, item):
    if key in mapping:
        raise ValueError(f"Duplicate {key}")
    mapping[key] = item

areas = {}
for line in lines("areas.txt"):
    area, code, panel, cue = line.split("|")
    verify_code(code)
    if not (repo / "land/src" / (panel+".svelte")).is_file():
        raise ValueError(panel)
    only(areas, area, (code, panel))
plan = defaultdict(list)
for row in csv_rows("steps.csv"):
    plan[row["action"]].append(row["step"] + "/" + row["who"])
orders = {}
for line in lines("actions.txt"):
    area, candidate, group = line.split("|")
    if "/" in candidate:
        verify_code(candidate)
    elif candidate not in (repo/"crates/cna-game/src/order.rs").read_text(encoding="utf-8"):
        raise ValueError(candidate)
    for name in group.split():
        only(orders, name, (area, candidate))
if plan.keys() != orders.keys():
    raise ValueError(plan.keys() ^ orders.keys())

# Runs refer to declarations in a single file, in source order. Check that every
# named boundary is encountered in the intended order.
domains = {}
for line in lines("routes.txt"):
    module, area, *changes = line.split()
    only(domains, module + ".R", [area, *[s.split("=") for s in changes]])
# Reapply review notes to the last frozen inventory when no R rebuild is pending.
pending = d / "bindings.tmp"
rows = csv_rows(pending.name if pending.exists() else "functions.csv")
def source(row):
    path, line, col = row["site"].split(":")
    return path, int(line), int(col)
rows.sort(key=source)
mapped = {}
for path, items in groupby(rows, key=lambda r: source(r)[0]):
    area, *changes = domains.pop(path)
    for row in items:
        name = row["name"]
        if changes and changes[0][0] == name:
            _, area = changes.pop(0)
        if name.startswith("setup_orders$"):
            dest = "setup"
        elif name.startswith("random_orders$"):
            dest = orders[name.split("$")[1]][0]
        else:
            dest = area
        only(mapped, name, dest)
    if changes:
        raise ValueError((path,changes))
if domains:
    raise ValueError(domains)
evidence = {}
for line in lines("evidence.txt"):
    status, ref, group = line.split("|")
    for name in group.split():
        if name not in mapped:
            raise ValueError(name)
        only(evidence, name, (status,ref))
# Entry counts describe R runtime reach only. They never promote a status.
runs = {}
for mode in ("land","combined"):
    trace = {}
    for item in csv_rows(f"played-{mode}.csv"):
        if item["name"] not in mapped or int(item["entries"]) <= 0:
            raise ValueError(item)
        only(trace, item["name"], item["entries"])
    runs[mode] = trace
for row in rows:
    name = row["name"]
    for mode, trace in runs.items():
        row["R_" + mode] = trace.get(name,"")
    direct = name.removeprefix("random_orders$")
    area, order = orders.get(direct,(mapped[name],""))
    row["area"] = area
    row["review"] = order or areas[area][0]
    row["surface"] = areas[area][1]
    row["step"] = " / ".join(plan.get(direct,[]))
    row["status"], row["evidence"] = evidence.get(name,("unknown",""))
    if name.startswith("random_orders$") and direct not in plan:
        raise ValueError(name)
print("bindings",Counter(row["role"] for row in rows))
print("status",Counter(row["status"] for row in rows))
print("named with direct R test calls",sum(bool(row["direct_test"]) for row in rows))
print("planned", len(plan), "action-only", sorted(plan.keys() - mapped.keys()))
with (d / "functions.csv").open("w",newline="",encoding="utf-8") as out:
    fields = "name site role alias status evidence area review surface step cases direct_test R_land R_combined R_idle R_unplayed dependencies".split()
    w = csv.DictWriter(out,fieldnames=fields,lineterminator="\n")
    w.writeheader()
    w.writerows(rows)
if pending.exists():
    pending.unlink()

def unobserved():
    yield "# R bindings outside the two played prefixes"
    yield ""
    missing = [r for r in rows if not r["R_land"] and not r["R_combined"]]
    total = len(rows) - len(missing)
    yield f"The two R prefixes together reached {total} of {len(rows)} runtime bindings. The following {len(missing)} did not run in either prefix. This is an R trace only. A binding can have a separate paired test even if the simulated player never calls it."
    yield ""
    for title, test in [
        ("Decision callbacks",lambda r:r["name"].startswith("random_orders$")),
        ("Setup callbacks",lambda r:r["name"].startswith("setup_orders$")),
        ("Planned action functions",lambda r:r["name"] in plan),
        ("Other functions",lambda r:r["role"]!="builder" and r["name"] not in plan)
    ]:
        subset = list(filter(test,missing))
        yield f"## {title} ({len(subset)})"
        yield ""
        if not subset:
            yield "All reached."
            yield ""
        for module, members in groupby(subset, key=lambda row:source(row)[0]):
            yield f"**{module}**"
            yield ""
            yield ", ".join("`" + row["name"] + "`" for row in members)
            yield ""

with (d / "unobserved.md").open("w",newline="",encoding="utf-8") as out:
    out.write("\n".join(unobserved()).rstrip()+"\n")
