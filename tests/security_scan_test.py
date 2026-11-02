import importlib.util
import pathlib
import unittest

path = pathlib.Path(__file__).resolve().parents[1] / 'scripts' / 'security_scan.py'
spec = importlib.util.spec_from_file_location('security_scan', path)
scanner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(scanner)


class RedactedScanTests(unittest.TestCase):
    def test_credentials_report_only_metadata(self):
        sample = ('DATABASE_URL=postgresql://account:unusual-credential@remote.invalid/database\n'
                  'MAIL_PASS=unusual-mail-credential\nJWT_SECRET=unusual-signing-credential\n').encode()
        findings = scanner.findings(sample, 'config', 'working-tree')
        self.assertEqual(len(findings), 3)
        self.assertNotIn('unusual', str(findings))
        self.assertEqual({entry['category'] for entry in findings}, {'url-credentials', 'secret-assignment'})

    def test_route_constants_are_not_credentials(self):
        sample = b"RESET_PASSWORD: '/auth/reset-password',\nFORGOT_PASSWORD: '/auth/forgot-password',\n"
        self.assertEqual(scanner.findings(sample, 'api.ts', 'working-tree'), [])

    def test_documented_fixtures_and_local_disposable_database_are_not_secrets(self):
        sample = b'JWT_SECRET=fixture-only-secret\nDATABASE_URL=postgresql://account:local-password@127.0.0.1:5432/security_test\n'
        self.assertEqual(scanner.findings(sample, 'config', 'working-tree'), [])


if __name__ == '__main__':
    unittest.main()
