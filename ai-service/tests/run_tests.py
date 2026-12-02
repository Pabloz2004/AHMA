"""Runs the AI service tests and, when a path is given, writes each test's result as JSON."""

import json
import sys
import unittest
from pathlib import Path


class RecordingResult(unittest.TextTestResult):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.outcomes = []

    def addSuccess(self, test):  # noqa: N802
        super().addSuccess(test)
        self.outcomes.append((test, "passed"))

    def addFailure(self, test, err):  # noqa: N802
        super().addFailure(test, err)
        self.outcomes.append((test, "failed"))

    def addError(self, test, err):  # noqa: N802
        super().addError(test, err)
        self.outcomes.append((test, "failed"))

    def addSkip(self, test, reason):  # noqa: N802
        super().addSkip(test, reason)
        self.outcomes.append((test, "skipped"))


def main() -> int:
    suite = unittest.defaultTestLoader.discover(str(Path(__file__).resolve().parent))
    runner = unittest.TextTestRunner(verbosity=2, resultclass=RecordingResult)
    result = runner.run(suite)
    if len(sys.argv) > 1:
        rows = [{"name": test._testMethodName, "status": status} for test, status in result.outcomes]
        Path(sys.argv[1]).parent.mkdir(parents=True, exist_ok=True)
        Path(sys.argv[1]).write_text(json.dumps(rows, indent=2), encoding="utf-8")
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    sys.exit(main())
