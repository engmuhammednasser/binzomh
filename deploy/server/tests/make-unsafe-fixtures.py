#!/usr/bin/env python3
"""Build non-destructive malicious release archives for binzomah-deploy.

Usage: python3 make-unsafe-fixtures.py <good-release.tar.gz> <out-dir>
Every fixture copies the good release and adds or alters one thing that the
deploy script must refuse before writing anything outside its temp dir.
Paths that try to escape point at a canary under the out dir, never at a
real system file.
"""
import io, os, sys, tarfile

good, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
canary = os.path.join(os.path.abspath(out), 'CANARY-escaped')
COMMIT = b'commit=' + b'1' * 40 + b'\n'


def members():
    with tarfile.open(good, 'r:gz') as src:
        for m in src.getmembers():
            yield m, (src.extractfile(m).read() if m.isfile() else None)


def build(name, mutate, release=COMMIT, fmt=tarfile.GNU_FORMAT):
    path = os.path.join(out, name + '.tar.gz')
    with tarfile.open(path, 'w:gz', format=fmt) as dst:
        for m, data in members():
            if m.name == 'RELEASE':
                if release is None:
                    continue
                data, m.size = release, len(release)
            dst.addfile(m, io.BytesIO(data) if data is not None else None)
        mutate(dst)
    return path


def add_file(dst, name, data=b'x'):
    info = tarfile.TarInfo(name)
    info.size = len(data)
    dst.addfile(info, io.BytesIO(data))


def add_link(dst, name, target, kind):
    info = tarfile.TarInfo(name)
    info.type, info.linkname = kind, target
    dst.addfile(info)


class Zeros(io.RawIOBase):
    def __init__(self, n): self.left = n
    def readable(self): return True
    def readinto(self, b):
        n = min(len(b), self.left); b[:n] = bytes(n); self.left -= n; return n


def bomb(dst):
    info = tarfile.TarInfo('.output/zeros.bin')
    info.size = 1100 * 1024 * 1024
    dst.addfile(info, io.BufferedReader(Zeros(info.size), 1 << 20))


fixtures = {
    'absolute-path': lambda d: add_file(d, canary),
    'parent-traversal': lambda d: add_file(d, '../../CANARY-escaped'),
    'nested-traversal': lambda d: add_file(d, 'tools/../../CANARY-escaped'),
    'symlink-to-file': lambda d: add_link(d, 'tools/passwd', '/etc/passwd', tarfile.SYMTYPE),
    'symlink-dir-escape': lambda d: add_link(d, 'tools/out', '/', tarfile.SYMTYPE),
    'hardlink-to-etc': lambda d: add_link(d, 'tools/shadow', '/etc/shadow', tarfile.LNKTYPE),
    'char-device': lambda d: d.addfile(_dev()),
    'fifo': lambda d: d.addfile(_fifo()),
    'newline-in-name': lambda d: add_file(d, 'tools/a\n-rw-r--r-- root/root 1 x RELEASE'),
    'unexpected-top-level': lambda d: add_file(d, 'evil.sh', b'#!/bin/sh\nid\n'),
    'dot-component': lambda d: add_file(d, './tools/x'),
    'decompression-bomb': bomb,
}


def _dev():
    i = tarfile.TarInfo('tools/dev'); i.type = tarfile.CHRTYPE; i.devmajor, i.devminor = 1, 3; return i


def _fifo():
    i = tarfile.TarInfo('tools/fifo'); i.type = tarfile.FIFOTYPE; return i


for name, mutate in fixtures.items():
    print(build(name, mutate))
print(build('missing-release', lambda d: None, release=None))
print(build('bad-commit', lambda d: None, release=b'commit=deadbeef\n'))
print(build('injected-commit', lambda d: None, release=b'commit=$(id)' + b'1' * 35 + b'\n'))
with open(os.path.join(out, 'not-gzip.tar.gz'), 'wb') as f:
    f.write(os.urandom(4096))
print(os.path.join(out, 'not-gzip.tar.gz'))
