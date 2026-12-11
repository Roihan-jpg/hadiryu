"""Provision private inference identity and encryption key on the VPS, never in the release image."""
import os
import pathlib
import shutil
import subprocess


def run(*args):
    subprocess.run(args, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def prepare(root):
    if root.is_symlink() or (root.exists() and any(entry.is_symlink() for entry in root.rglob("*"))):
        raise RuntimeError("Symlink in credentials directory")
    root.mkdir(parents=True, exist_ok=True)
    root.chmod(0o755)
    ca, private, server = (root / name for name in ("ca", "private", "server"))
    for folder in (ca, private, server):
        folder.mkdir(exist_ok=True)
    marker = ca / "ca.pem"
    if not marker.exists():
        if any(any(folder.iterdir()) for folder in (ca, private, server)):
            raise RuntimeError("Incomplete credentials: restore backup before preparing again")
        run("openssl", "req", "-x509", "-newkey", "rsa:3072", "-nodes", "-sha256", "-days", "730",
            "-subj", "/CN=HadirYu private inference", "-keyout", str(ca / "ca.key"), "-out", str(marker))
        for name, purpose in (("server", "serverAuth"), ("client", "clientAuth")):
            run("openssl", "req", "-newkey", "rsa:3072", "-nodes", "-subj", "/CN=" + name,
                "-keyout", str(ca / (name + ".key")), "-out", str(ca / (name + ".csr")))
            extension = ca / (name + ".ext")
            extension.write_text("basicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=" + purpose
                                 + ("\nsubjectAltName=IP:127.0.0.1" if name == "server" else "") + "\n")
            run("openssl", "x509", "-req", "-in", str(ca / (name + ".csr")), "-CA", str(marker),
                "-CAkey", str(ca / "ca.key"), "-CAcreateserial", "-days", "365", "-sha256", "-extfile", str(extension),
                "-out", str(ca / (name + ".pem")))
        for folder, names in ((private, ("ca.pem", "client.pem", "client.key")), (server, ("ca.pem", "server.pem", "server.key", "client.pem"))):
            for name in names:
                shutil.copyfile(ca / name, folder / name)
    for folder, uid, names in ((private, 1000, ("ca.pem", "client.pem", "client.key")), (server, 10001, ("ca.pem", "server.pem", "server.key", "client.pem"))):
        for name in names:
            path = folder / name
            if not path.is_file():
                raise RuntimeError("Incomplete credentials: restore backup; never reset the encryption key")
            path.chmod(0o600)
            os.chown(path, uid, uid)
        run("openssl", "x509", "-checkend", "86400", "-noout", "-in", str(folder / ("client.pem" if uid == 1000 else "server.pem")))
        os.chown(folder, uid, uid)
        folder.chmod(0o700)
    ca.chmod(0o700)
    for entry in ca.iterdir():
        entry.chmod(0o600)
    key = root / "template.key"
    if not key.exists():
        with key.open("xb") as output:
            output.write(os.urandom(32))
    if len(key.read_bytes()) != 32:
        raise RuntimeError("Invalid encryption key; restore backup")
    key.chmod(0o600)
    os.chown(key, 1000, 1000)


if __name__ == "__main__":
    prepare(pathlib.Path("/output"))
    print("Private credentials prepared; encryption key retained if already present")
