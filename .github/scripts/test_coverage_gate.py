import contextlib
import io
import os
import unittest
from unittest import mock

import coverage_gate as gate


ROOT = "src/assemblies/SparkCode/"
FILE = ROOT + "Context.cs"
OTHER = "src/assemblies/SparkCode.Tests/Context.cs"


def report(classes, sources=""):
    return f"<coverage><sources>{sources}</sources><packages><package><classes>{classes}</classes></package></packages></coverage>"


def cls(filename, lines):
    entries = "".join(f'<line number="{number}" hits="{hits}"/>' for number, hits in lines)
    return f'<class filename="{filename}"><lines>{entries}</lines></class>'


class CoverageGateTests(unittest.TestCase):
    def test_windows_checkout_paths_and_duplicate_lines(self):
        body = report(
            cls(r"C:\work\base\src\assemblies\SparkCode\Context.cs", [(1, 0), (2, 1)])
            + cls(r"D:\checkout\current\src\assemblies\SparkCode\Context.cs", [(1, 3)])
            + cls(r"C:\work\src\assemblies\SparkCode.Tests\Context.cs", [(9, 0)])
            + cls(r"C:\work\src\assemblies\SparkCode\obj\Auto.g.cs", [(1, 0)])
        )
        self.assertEqual(gate.parse_report(body, [FILE, OTHER], "fixture"), {FILE: {1: True, 2: True}})

    def test_relative_path_and_source(self):
        body = report(cls("Context.cs", [(3, 0)]),
                      r"<source>C:\base\src\assemblies\SparkCode</source>")
        self.assertEqual(gate.parse_report(body, [FILE, OTHER], "fixture"), {FILE: {3: False}})

    def test_outside_source_does_not_map_to_production_basename(self):
        body = report(cls("Context.cs", [(3, 0)]),
                      r"<source>C:\base\src\assemblies\SparkCode.Tests</source>")
        with self.assertRaisesRegex(gate.CoverageError, "No production"):
            gate.parse_report(body, [FILE], "fixture")

    def test_ambiguous_and_unknown_mapping_rejected(self):
        for filename, tracked in [("Context.cs", [FILE, OTHER]), ("missing.cs", [FILE])]:
            with self.subTest(filename=filename), self.assertRaises(gate.CoverageError):
                gate.parse_report(report(cls(filename, [(1, 0)])), tracked, "fixture")

    def test_bad_reports_and_invalid_counts(self):
        cases = [
            "", "<broken", "<other/>", "<coverage/>",
            report(cls(FILE, [])),
            report(cls(FILE, [(0, 1)])),
            report(cls(FILE, [(1, -1)])),
            report(cls(FILE, [(1, "1.5")])),
            '<coverage lines-covered="2" lines-valid="1"/>',
            '<coverage lines-covered="0"/>',
            report('<class><lines><line number="1" hits="1"/></lines></class>'),
        ]
        for body in cases:
            with self.subTest(body=body), self.assertRaises(gate.CoverageError):
                gate.parse_report(body, [FILE], "fixture")

    def test_strict_ratios_and_patch_boundary(self):
        base = {FILE: {1: True, 2: True, 3: False}}
        current = {FILE: {1: True, 2: True, 3: True, 4: True, 5: False, 6: False}}
        ok, summary = gate.evaluate(base, current, {FILE: {1, 2, 3, 4, 5, 99}})
        self.assertTrue(ok)
        self.assertIn("4/5 (80.00%)", summary)
        self.assertIn(f"`{FILE}:5`", summary)
        current[FILE][4] = False
        ok, summary = gate.evaluate(base, current, {FILE: {1, 2, 3, 4, 5}})
        self.assertFalse(ok)
        self.assertIn("3/5 (60.00%)", summary)
        self.assertIn("FAIL", summary)

    def test_no_rounding_acceptance(self):
        base = {FILE: {n: n <= 8001 for n in range(1, 10001)}}
        current = {FILE: {n: n <= 8000 for n in range(1, 10001)}}
        ok, summary = gate.evaluate(base, current, {})
        self.assertFalse(ok)
        self.assertIn("no changed executable lines", summary)

    def test_summary_shows_delta_in_percentage_points(self):
        base = {FILE: {1: True, 2: True, 3: True, 4: False}}
        current = {FILE: {1: True, 2: False}}
        ok, summary = gate.evaluate(base, current, {})
        self.assertFalse(ok)
        self.assertIn("Overall coverage delta: -25.00 percentage points", summary)

    def test_missing_mapping_fails_but_deletion_and_nonexecutable_changes_pass(self):
        coverage = {FILE: {1: True}}
        with self.assertRaisesRegex(gate.CoverageError, "Missing current coverage"):
            gate.evaluate(coverage, coverage, {ROOT + "New.cs": {1}})
        self.assertTrue(gate.evaluate(coverage, coverage, {})[0])
        self.assertTrue(gate.evaluate(coverage, coverage, {FILE: {7}})[0])

    def test_generated_and_test_paths(self):
        for path in ["obj/x.cs", "bin/x.cs", "Properties/AssemblyInfo.cs",
                     "x.g.cs", "x.g.i.cs", "x.generated.cs", "x.Designer.cs",
                     "Tests/Test.cs", "Other.Tests/Test.cs"]:
            with self.subTest(path=path):
                self.assertFalse(gate.production(ROOT + path))
        self.assertFalse(gate.production("src/assemblies/SparkCode.Tests/Foo.cs"))
        self.assertTrue(gate.production(FILE))

    @mock.patch.object(gate, "git")
    def test_diff_added_lines_ignore_deletions_and_other_files(self, git):
        deleted = ROOT + "Deleted.cs"
        git.side_effect = [
            (FILE + "\0" + deleted + "\0" + ROOT + "obj/Generated.cs\0").encode(),
            b"@@ -1,2 +1,3 @@\n@@ -12,0 +14 @@\n@@ -16,2 +17,0 @@\n",
            b"@@ -1,2 +0,0 @@\n",
        ]
        self.assertEqual(gate.changed_lines(".", "abcd"), {FILE: {1, 2, 3, 14}})

    @mock.patch.dict(os.environ, {}, clear=True)
    @mock.patch.object(gate, "git", side_effect=gate.CoverageError("bad SHA"))
    def test_main_reports_errors(self, _git):
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            status = gate.main(["--base-report", "base", "--current-report", "current",
                                "--base-sha", "abcd", "--repo", "."])
        self.assertEqual(status, 1)
        self.assertIn("bad SHA", output.getvalue())

    @mock.patch.dict(os.environ, {"GITHUB_STEP_SUMMARY": "summary"}, clear=True)
    @mock.patch.object(gate, "changed_lines", return_value={})
    @mock.patch.object(gate, "tracked_sources", return_value=[FILE])
    @mock.patch.object(gate, "read_report", return_value={FILE: {1: True}})
    @mock.patch.object(gate, "git", return_value=b"abcd\n")
    def test_main_writes_summary(self, *_):
        output = mock.mock_open()
        with mock.patch("builtins.open", output), contextlib.redirect_stdout(io.StringIO()):
            status = gate.main(["--base-report", "base", "--current-report", "current",
                                "--base-sha", "abcd", "--repo", "."])
        self.assertEqual(status, 0)
        self.assertIn("Coverage gate", output().write.call_args.args[0])


if __name__ == "__main__":
    unittest.main()
