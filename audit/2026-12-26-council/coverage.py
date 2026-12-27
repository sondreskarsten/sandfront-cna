"""Pinned audit of case inventories. Requires git, Python 3.10+ and base R."""
import argparse
import csv
import io
import json
import re
import subprocess
import tarfile
import tempfile
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GAME = "400a5429d3ecfbf40052ed7a9d37551f7f8858be"
RULES = "293eaaf86708ce81132a053bf2dec3045e32f530"
LIVING = "c8769224721feb252cef530a2099cb44efbd6f28"


def git(root, *args):
    return subprocess.check_output(["git", "-C", root, *args])


def snapshot(root, ref, *paths):
    """Read only the selected Git objects, never working tree edits."""
    data = git(root, "archive", "--format=tar", ref, "--", *paths)
    with tarfile.open(fileobj=io.BytesIO(data)) as files:
        return {f.name: files.extractfile(f).read() for f in files if f.isfile()}


def write_csv(path, rows):
    with path.open("w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=rows[0], lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def function_index(rscript, rda):
    # Base R can read this package data frame without installing its dependencies.
    script = """
load(commandArgs(TRUE)[1])
with(rule_coverage, write.table(
    data.frame(id, functions=vapply(functions, paste, "", collapse=" ")),
    sep="\\t", quote=FALSE, row.names=FALSE))
"""
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "rule_coverage.rda"
        path.write_bytes(rda)
        source = Path(tmp) / "index.R"
        source.write_text(script, encoding="utf-8")
        result = subprocess.check_output([rscript, "--vanilla", str(source), str(path)])
        return {row["id"]: row["functions"]
                for row in csv.DictReader(io.StringIO(result.decode()), delimiter="\t")}


def badges(living):
    states = {}
    for path, raw in sorted(living.items()):
        if not path.endswith(".md"):
            continue
        for n, line in enumerate(raw.decode().splitlines(), 1):
            badge = re.match(r"^\s{0,3}:::\s+(spi|spi-omit)\s+(.*?)\s*$", line)
            if not badge:
                continue
            for case in re.split(r"\s+(?:—|--)\s+", badge[2])[0].split():
                # CNA's checker gives a primary badge precedence (e.g. 11.0).
                if case in states and states[case][0] == "spi":
                    assert badge[1] != "spi", (path, n, case)
                    continue
                states[case] = (badge[1], f"{path}:{n}")
    assert set(states) == {x["id"] for x in json.loads(living["data/spi-cases.json"])["cases"]}
    return states


def source_index(game):
    # First tagged reference per file. Avoid cataloguing bare decimals such
    # as 1.25. A comment, a test and an inactive branch can all be hits.
    index = defaultdict(lambda: defaultdict(list))
    tags = re.compile(r'(?:§\s*|\b(?:cases?|charts?|rule|table|spi)\s+|["\x60])'
                      r'([1-9]\d?\.\d{1,2})(?!\d)', re.I)
    for path, raw in sorted(game.items()):
        if not path.endswith((".rs", ".svelte", ".ts", ".js", ".py", ".mjs")):
            continue
        if "/pkg/" in path:
            continue
        if re.search(r"/tests/|\.test\.|(^|/)test[-_]|/(golden|soak|fuzz|probes)\.rs$", path):
            area = "test_files"
        elif path.startswith("theatre3d/"):
            area = "theatre"
        elif path.startswith("land/"):
            area = "land_ui"
        elif path.startswith("crates/"):
            area = "rust"
        elif path == "land-orders.js":
            area = "bot"
        else:
            continue
        seen = set()
        for n, line in enumerate(raw.decode().splitlines(), 1):
            hits = set(tags.findall(line))
            if "//" in line or "/*" in line:
                comment = re.split(r"//|/\*", line, maxsplit=1)[1]
                hits.update(re.findall(r"\(([1-9]\d?\.\d{1,2})(?!\d)", comment))
            for case in hits - seen:
                seen.add(case)
                index[case][area].append(f"{path}:{n}")
    return index


BASE = "9b19b09fe7482d2dcd8eefc551e021f06f117833"


def history(out):
    log = git(ROOT, "log", "--reverse", "--format=@@%H%x09%s", "--name-only",
              BASE + ".." + GAME).decode()
    commits = []
    for entry in log.split("@@")[1:]:
        title, *files = entry.strip().splitlines()
        sha, subject = title.split("\t", 1)
        paths = [path for path in files if path]
        code = [p for p in paths if p.endswith((".js", ".mjs", ".ts", ".py", ".rs", ".svelte"))
                and not p.startswith(("land/dist/", "land/src/pkg/", "sim-data.js"))]
        tests = [p for p in code if re.search(r"test[-_.]|check-|/tests/|/probes\.rs$", p)]
        commits.append(dict(sha=sha, subject=subject, paths=len(paths),
                            source=" ".join(p for p in code if p not in tests),
                            separate_checks=" ".join(tests)))
    diffs = git(ROOT, "diff", "--name-only", BASE, GAME).decode().splitlines()
    assert len(commits) == 48 and len(diffs) == 359
    ledger = Path(__file__).with_name("changes.md").read_text(encoding="utf-8")
    assert re.findall(r"^\| \S+ \| ([a-f0-9]{8}) \|", ledger, re.M) == [
        row["sha"][:8] for row in commits
    ], "Change ledger differs from Git"
    write_csv(out / "commits.csv", commits)
    print(f"{len(commits)} commits, {len(diffs)} paths at endpoints")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("rules", type=Path)
    parser.add_argument("living", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--rscript", default="Rscript")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    history(args.out)
    rules = snapshot(args.rules, RULES, "data-raw/json", "data/rule_coverage.rda")
    living = snapshot(args.living, LIVING, "rules", "data")
    game = snapshot(ROOT, GAME, "crates", "land/src", "theatre3d/*.js", "theatre3d/test-*",
                    "test-*", "land-orders.js", "sandfront-rules", "vendor/cna/data",
                    "audit/dispositions.csv", "audit/limits.csv")
    package = function_index(args.rscript, rules["data/rule_coverage.rda"])
    cna = badges(living)
    source = source_index(game)
    local = {}
    raw = {}
    for files, index in ((game, local), (rules, raw)):
        for path, blob in files.items():
            if re.search(r"/(?:sandfront_)?rules_\d\d-\d\d\.json$", path):
                for row in json.loads(blob)["rules"]:
                    assert row["id"] not in index
                    index[row["id"]] = row
    assert raw.keys() == package.keys()
    ids = set(package) | set(cna) | set(local)
    rows = []
    for case in sorted(ids, key=lambda s: tuple(map(int, s.split(".")))):
        badge, citation = cna.get(case, ("", ""))
        state = "missing" if case not in local else "same" if raw.get(case) == local[case] else "different"
        rows.append(dict(case=case, r_registry=int(case in package), r_functions=package.get(case, ""),
                         game_reference=state, living=badge, living_source=citation,
                         **{area: " ".join(source[case][area])
                            for area in ("rust", "land_ui", "theatre", "bot", "test_files")}))
    write_csv(args.out / "cases.csv", rows)
    print(f"R {len(raw)}, named {sum(map(bool, package.values()))}, CNA {len(cna)}, "
          f"common {len(raw.keys() & cna.keys())}, union including game {len(rows)}")
    for col in ("game_reference", "living", "rust", "land_ui", "theatre", "bot", "test_files"):
        print(col, dict(Counter(row[col] if col in ("living", "game_reference") else bool(row[col])
                                for row in rows)))
    for path in ("dispositions", "limits"):
        ledger = list(csv.DictReader(io.StringIO(game[f"audit/{path}.csv"].decode())))
        print(path, dict(Counter(row.get("disposition", row.get("kind")) for row in ledger)))
    for prefix, repo, key in (("sandfront-rules/", rules, "data-raw/json/"),
                              ("vendor/cna/data/", living, "data/")):
        diff = []
        for path, blob in sorted(game.items()):
            if not (path.startswith(prefix) and path.endswith(".json")):
                continue
            source_path = key + path[len(prefix):].removeprefix("sandfront_")
            comparison = "no pair" if source_path not in repo else (
                "same" if json.loads(blob) == json.loads(repo[source_path]) else "different")
            diff.append(dict(game=path, reference=source_path, comparison=comparison))
        print(prefix, dict(Counter(row["comparison"] for row in diff)))
        write_csv(args.out / (prefix.split("/")[0] + ".csv"), diff)


if __name__ == "__main__":
    main()
