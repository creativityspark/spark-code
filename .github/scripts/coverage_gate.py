#!/usr/bin/env python3
"""Compare Cobertura line coverage and enforce coverage of changed C# lines."""

import argparse
import os
import posixpath
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path


SCOPE = "src/assemblies/SparkCode/"
HUNK = re.compile(r"^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@")
COUNT = re.compile(r"^[0-9]+$")


class CoverageError(Exception):
    pass


def git(repo, *args):
    try:
        return subprocess.run(
            ["git", "-C", str(repo), *args], check=True,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        ).stdout
    except (OSError, subprocess.CalledProcessError) as exc:
        detail = exc.stderr.decode("utf-8", "replace").strip() if isinstance(
            exc, subprocess.CalledProcessError
        ) else str(exc)
        raise CoverageError(f"Git failed: {detail}") from exc


def normalize(path):
    return posixpath.normpath(path.replace("\\", "/"))


def generated(path):
    parts = normalize(path).lower().split("/")
    name = parts[-1]
    return (
        "obj" in parts or "bin" in parts
        or (len(parts) >= 2 and parts[-2:] == ["properties", "assemblyinfo.cs"])
        or name.endswith((".g.cs", ".g.i.cs", ".generated.cs", ".designer.cs",
                          ".assemblyattributes.cs"))
        or name.startswith("temporarygeneratedfile_")
    )


def production(path):
    lower = path.lower()
    if not lower.startswith(SCOPE.lower()) or not lower.endswith(".cs") or generated(path):
        return False
    dirs = lower[len(SCOPE):].split("/")[:-1]
    return not any(part in ("test", "tests") or part.endswith(".tests") for part in dirs)


def tracked_sources(repo, revision):
    data = git(repo, "ls-tree", "-r", "-z", "--name-only", revision, "--", "src/assemblies")
    return [p.decode("utf-8", "surrogateescape") for p in data.split(b"\0") if p]


def source_path(filename, sources, tracked):
    """Resolve against the report's sources and the corresponding Git tree."""
    filename = normalize(filename)
    if generated(filename):
        return None
    candidates = [filename] + [normalize(source + "/" + filename) for source in sources]
    tracked_cs = [path for path in tracked if path.lower().endswith(".cs")]
    matches = set()
    suffix_matches = set()
    explicitly_production = False
    explicitly_outside = False
    for candidate in candidates:
        parts = candidate.split("/")
        lower = [part.lower() for part in parts]
        for i in range(len(parts) - 2):
            if lower[i:i + 2] == ["src", "assemblies"]:
                if lower[i + 2] != "sparkcode":
                    explicitly_outside = True
                    continue
                explicitly_production = True
                relative = "/".join(parts[i:])
                matches.update(p for p in tracked_cs if p.lower() == relative.lower())
        # Relative paths can be anchored by matching a unique suffix of the Git tree.
        if not candidate.startswith("/") and not re.match(r"^[A-Za-z]:/", candidate):
            suffix = candidate.lstrip("./").lower()
            suffix_matches.update(p for p in tracked_cs if p.lower() == suffix or p.lower().endswith("/" + suffix))
    if not matches and not explicitly_outside:
        matches = suffix_matches
    if len(matches) > 1:
        raise CoverageError(f"Ambiguous Cobertura filename: {filename}")
    if matches:
        path = matches.pop()
        return path if production(path) else None
    if explicitly_outside and not explicitly_production:
        return None
    raise CoverageError(f"Cannot map Cobertura filename to the Git tree: {filename}")


def number(value, description, minimum=0):
    if value is None or not COUNT.fullmatch(value):
        raise CoverageError(f"Invalid {description}: {value!r}")
    result = int(value)
    if result < minimum:
        raise CoverageError(f"Invalid {description}: {value!r}")
    return result


def parse_report(content, tracked, label):
    try:
        root = ET.fromstring(content)
    except (ET.ParseError, ValueError) as exc:
        raise CoverageError(f"Malformed Cobertura report {label}: {exc}") from exc
    if root.tag != "coverage":
        raise CoverageError(f"Not a Cobertura coverage report: {label}")
    for prefix in ("lines", "branches"):
        covered, valid = root.get(prefix + "-covered"), root.get(prefix + "-valid")
        if covered is not None or valid is not None:
            if number(covered, prefix + "-covered") > number(valid, prefix + "-valid"):
                raise CoverageError(f"Invalid {prefix} totals in {label}")
    sources = [normalize(s.text.strip()) for s in root.findall("./sources/source") if s.text and s.text.strip()]
    classes = root.findall("./packages/package/classes/class")
    if not classes:
        raise CoverageError(f"No classes in Cobertura report: {label}")
    result = {}
    for cls in classes:
        filename = cls.get("filename")
        if not filename or not filename.strip():
            raise CoverageError(f"Missing class filename in {label}")
        lines = cls.findall("./lines/line")
        path = source_path(filename.strip(), sources, tracked)
        for line in lines:
            line_number = number(line.get("number"), "line number", 1)
            hits = number(line.get("hits"), "line hits")
            if path is not None:
                file_lines = result.setdefault(path, {})
                file_lines[line_number] = file_lines.get(line_number, False) or hits > 0
    if not result:
        raise CoverageError(f"No production executable lines in Cobertura report: {label}")
    return result


def read_report(path, tracked):
    try:
        content = Path(path).read_bytes()
    except OSError as exc:
        raise CoverageError(f"Cannot read report {path}: {exc}") from exc
    return parse_report(content, tracked, str(path))


def changed_lines(repo, base):
    paths = git(repo, "diff", "--no-renames", "--name-only", "-z", "--diff-filter=ACMT",
                base, "HEAD", "--", SCOPE)
    result = {}
    for raw in paths.split(b"\0"):
        if not raw:
            continue
        path = raw.decode("utf-8", "surrogateescape")
        if not production(path):
            continue
        diff = git(repo, "diff", "--no-ext-diff", "--no-color", "--no-renames",
                   "--text", "--unified=0", base, "HEAD", "--", ":(literal)" + path)
        changed = set()
        for line in diff.decode("utf-8", "replace").splitlines():
            match = HUNK.match(line)
            if match:
                start = int(match.group(1))
                count = int(match.group(2)) if match.group(2) is not None else 1
                changed.update(range(start, start + count))
        if changed:
            result[path] = changed
    return result


def evaluate(base, current, changed):
    base_valid = sum(len(lines) for lines in base.values())
    base_covered = sum(sum(lines.values()) for lines in base.values())
    current_valid = sum(len(lines) for lines in current.values())
    current_covered = sum(sum(lines.values()) for lines in current.values())
    if not base_valid or not current_valid:
        raise CoverageError("Reports must contain production executable lines")
    missing = sorted(path for path in changed if path not in current)
    if missing:
        raise CoverageError("Missing current coverage source mapping for changed production files: "
                            + ", ".join(missing))
    uncovered = []
    patch_valid = patch_covered = 0
    for path, changed_numbers in sorted(changed.items()):
        lines = current[path]
        for line in sorted(changed_numbers & lines.keys()):
            patch_valid += 1
            if lines[line]:
                patch_covered += 1
            else:
                uncovered.append(f"{path}:{line}")
    overall_ok = current_covered * base_valid >= base_covered * current_valid
    patch_ok = patch_covered * 5 >= patch_valid * 4
    overall = f"{current_covered}/{current_valid} ({current_covered / current_valid:.2%})"
    previous = f"{base_covered}/{base_valid} ({base_covered / base_valid:.2%})"
    delta = (current_covered * base_valid - base_covered * current_valid) / (
        current_valid * base_valid
    ) * 100
    patch = (f"{patch_covered}/{patch_valid} ({patch_covered / patch_valid:.2%})"
             if patch_valid else "0/0 (no changed executable lines)")
    summary = [
        "## Coverage gate",
        f"- Base production line coverage: {previous}",
        f"- Current production line coverage: {overall} — {'PASS' if overall_ok else 'FAIL'}",
        f"- Overall coverage delta: {delta:+.2f} percentage points",
        f"- Patch coverage (minimum 80%): {patch} — {'PASS' if patch_ok else 'FAIL'}",
        "- Uncovered changed executable lines:",
    ]
    summary.extend(f"  - `{path}`" for path in uncovered) if uncovered else summary.append("  - None")
    return overall_ok and patch_ok, "\n".join(summary) + "\n"


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-report", required=True)
    parser.add_argument("--current-report", required=True)
    parser.add_argument("--base-sha", required=True)
    parser.add_argument("--repo", required=True)
    args = parser.parse_args(argv)
    try:
        if not re.fullmatch(r"[0-9a-fA-F]{4,64}", args.base_sha):
            raise CoverageError("Base SHA must be a hexadecimal commit ID")
        base_sha = git(args.repo, "rev-parse", "--verify", "--end-of-options",
                       args.base_sha + "^{commit}").decode("ascii").strip()
        base = read_report(args.base_report, tracked_sources(args.repo, base_sha))
        current = read_report(args.current_report, tracked_sources(args.repo, "HEAD"))
        ok, summary = evaluate(base, current, changed_lines(args.repo, base_sha))
    except CoverageError as exc:
        ok = False
        summary = f"## Coverage gate\n\n- FAIL: {exc}\n"
    print(summary, end="")
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        try:
            with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as output:
                output.write(summary)
        except OSError as exc:
            print(f"Cannot write GitHub step summary: {exc}", file=sys.stderr)
            return 1
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
