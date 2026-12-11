import os
import pathlib
import tempfile
import unittest
from prepare import prepare


class CredentialsTest(unittest.TestCase):
    def test_repeat_retains_key_and_client_identity_with_restricted_owners(self):
        with tempfile.TemporaryDirectory() as path:
            root = pathlib.Path(path)
            prepare(root)
            key = (root / "template.key").read_bytes()
            client = (root / "private/client.pem").read_bytes()
            prepare(root)
            self.assertEqual(key, (root / "template.key").read_bytes())
            self.assertEqual(client, (root / "private/client.pem").read_bytes())
            self.assertEqual((root / "template.key").stat().st_mode & 0o777, 0o600)
            self.assertEqual((root / "private/client.key").stat().st_uid, 1000)
            self.assertEqual((root / "server/server.key").stat().st_uid, 10001)
            self.assertFalse((root / "server/client.key").exists())

    def test_symlinks_and_incomplete_credentials_never_replace_existing_material(self):
        with tempfile.TemporaryDirectory() as path:
            root = pathlib.Path(path)
            outside = root / "outside"
            outside.write_bytes(b"x" * 32)
            state = root / "state"
            state.mkdir()
            (state / "template.key").symlink_to(outside)
            with self.assertRaises(RuntimeError):
                prepare(state)
            self.assertEqual(outside.read_bytes(), b"x" * 32)
        with tempfile.TemporaryDirectory() as path:
            root = pathlib.Path(path)
            prepare(root)
            key = (root / "template.key").read_bytes()
            (root / "private/client.key").unlink()
            with self.assertRaises(RuntimeError):
                prepare(root)
            self.assertEqual((root / "template.key").read_bytes(), key)


if __name__ == "__main__":
    unittest.main()
