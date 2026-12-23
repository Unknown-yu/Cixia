"""Build a desktop ZIP. Upload only on explicit --draft with a signed Android build."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[1]
REPO = 'Unknown-yu/Cixia'
CERT = '51bc854fb277a71081f6ce1c0fa7c61d905afa632832533c4613ad2c95b93074'


def run(*args):
    return subprocess.check_output(args, cwd=ROOT).decode('utf-8', 'replace').strip()


def require(ok, reason):
    if not ok:
        raise SystemExit(reason)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--draft', action='store_true')
    parser.add_argument('--notes', type=Path)
    args = parser.parse_args()
    version = json.loads((ROOT / 'package.json').read_text('utf-8'))['version']
    require(re.fullmatch(r'\d+\.\d+\.\d+', version), 'Invalid version')
    tag = 'v' + version
    manifest = ET.parse(ROOT / 'android/AndroidManifest.xml').getroot()
    require(manifest.get('{http://schemas.android.com/apk/res/android}versionName') == version,
            'Android version mismatch')
    core = (ROOT / 'public/js/core.js').read_text('utf-8')
    require(f"App.version = '{version}'" in core, 'UI version mismatch')
    names = run('git', 'ls-files', '-z', '--', 'public', 'src', 'README.md', 'LICENSE',
                'server.mjs', 'package.json', '启动电脑版.bat').strip('\0').split('\0')
    require({'public/index.html', 'server.mjs', 'src/state.mjs', '启动电脑版.bat'} <= set(names),
            'Missing runtime files')
    out = ROOT / 'dist' / 'packages' / tag
    out.mkdir(parents=True, exist_ok=True)
    archive = out / f'CiXia-PC-{version}.zip'
    for name in names:
        path = ROOT / name
        require(path.is_file() and not path.is_symlink() and ROOT in path.resolve().parents,
                f'Unexpected path: {name}')
        if name.endswith(('.mjs', '.js')):
            run('node', '--check', name)
    with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as z:
        for name in names:
            z.write(ROOT / name, name)
    with zipfile.ZipFile(archive) as z:
        require(z.testzip() is None, 'ZIP check failed')
    files = [archive]
    if args.draft:
        require(args.notes and args.notes.is_file(), 'Provide --notes')
        require(not run('git', 'status', '--porcelain'), 'Commit changes before publishing')
        head = run('git', 'rev-parse', 'HEAD')
        require(run('git', 'rev-parse', tag + '^{commit}') == head, 'Local tag mismatch')
        remote = run('git', 'ls-remote', 'https://github.com/' + REPO + '.git',
                     'refs/tags/' + tag, 'refs/tags/' + tag + '^{}')
        require(remote and remote.splitlines()[-1].split()[0] == head, 'Remote tag mismatch')
        apk = ROOT / 'dist' / f'CiXia-{version}.apk'
        sdk = Path(os.environ['ANDROID_SDK_ROOT']) / 'build-tools' / '36.0.0'
        signer = sdk / ('apksigner.bat' if os.name == 'nt' else 'apksigner')
        require(CERT in run(signer, 'verify', '--print-certs', apk).lower(), 'Certificate mismatch')
        aapt = sdk / ('aapt.exe' if os.name == 'nt' else 'aapt')
        require(f"versionName='{version}'" in run(aapt, 'dump', 'badging', apk), 'APK mismatch')
        files.append(apk)
    sums = out / 'SHA256SUMS.txt'
    sums.write_text(''.join(hashlib.sha256(f.read_bytes()).hexdigest() + '  ' + f.name + '\n'
                            for f in files), encoding='utf-8')
    print(archive)
    if args.draft:
        print(run('gh', 'release', 'create', tag, '--repo', REPO, '--verify-tag', '--draft',
                  '--title', '词匣 ' + tag, '--notes-file', args.notes.resolve(), *files, sums))


if __name__ == '__main__':
    main()
