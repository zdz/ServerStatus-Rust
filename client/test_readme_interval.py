import os
import re
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


class ReadmeIntervalTest(unittest.TestCase):
    def test_readme_documents_interval_with_code_default(self):
        readme = read(os.path.join(ROOT, "README.md"))
        code = read(os.path.join(HERE, "stat_client.py"))

        m = re.search(r'add_option\("--interval".*?default=(\d+)', code, re.S)
        self.assertIsNotNone(m, "--interval option not found in stat_client.py")
        default = m.group(1)

        self.assertIn("--interval", readme,
                      "README does not document --interval")
        self.assertRegex(readme, r"--interval[^\n]*默认\s*" + default,
                         "README interval default does not match stat_client.py")


if __name__ == "__main__":
    unittest.main()
