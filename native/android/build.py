#!/usr/bin/env python3
"""Compile a local or connected APK with installed Android SDK tools; no dependency downloads."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent
ANDROID = '{http://schemas.android.com/apk/res/android}'
ET.register_namespace('android', ANDROID[1:-1])

def run(*args):
    subprocess.run([str(x) for x in args], check=True)

def build(dist, sdk, output, debug, connected=False):
    tools = sdk / 'build-tools/35.0.0'
    platform = sdk / 'platforms/android-35/android.jar'
    for file in (platform, tools/'aapt2', tools/'d8', tools/'zipalign', tools/'apksigner'):
        if not file.is_file(): raise ValueError(f'SDK 35 missing tool: {file.name}')
    if not (dist/'index.html').is_file(): raise ValueError('Dist must contain index.html')
    for tool in ('javac','jar','keytool'):
        if not shutil.which(tool): raise ValueError(f'JDK tool missing: {tool}')
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='compile-', dir=output) as temporary:
        work = Path(temporary)
        assets = work/'assets'; packaged = assets/'colispret'; packaged.mkdir(parents=True)
        hashes = {}
        allowed = {'.html','.js','.mjs','.css','.svg','.png','.ico','.woff','.woff2','.ttf','.json','.webmanifest','.txt','.webp','.jpg','.jpeg'}
        for source in sorted(dist.rglob('*')):
            if source.is_symlink(): raise ValueError('Symlinks not allowed in dist')
            relative = source.relative_to(dist)
            if not source.is_file() or source.suffix not in allowed or any(part.startswith('.') for part in relative.parts): continue
            if source.name in ('sw.js','service-worker.js'): continue
            if source.stat().st_size > 40 * 1024 * 1024: raise ValueError('Packaged file exceeds 40 MiB')
            target = packaged/relative; target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
            hashes[str(relative)] = hashlib.sha256(source.read_bytes()).hexdigest()
        shutil.copyfile(ROOT/'native-bridge.js', assets/'native-bridge.js')
        res = work/'res'; shutil.copytree(ROOT/'res', res)
        icon = dist/'icon-192.png'
        if not icon.is_file(): icon = dist/'public/icon-192.png'
        if not icon.is_file(): raise ValueError('Missing icon-192.png')
        (res/'mipmap-mdpi').mkdir(); shutil.copyfile(icon, res/'mipmap-mdpi/ic_launcher.png')
        manifest = ET.parse(ROOT/'AndroidManifest.xml')
        if connected:
            # Distinct application ID; no migration or replacement of local APK's data.
            manifest.getroot().set('package', 'fr.colispret.app.team.debug' if debug else 'fr.colispret.app.team')
            manifest.getroot().set(ANDROID+'versionCode', '1')
            manifest.getroot().set(ANDROID+'versionName', '2.0.0-test' if debug else '2.0.0')
            manifest.getroot().find('application').set(ANDROID+'label', 'ColisPrêt Équipe · test' if debug else 'ColisPrêt Équipe')
            manifest.getroot().insert(1, ET.Element('uses-permission', {ANDROID+'name':'android.permission.INTERNET'}))
        elif debug:
            manifest.getroot().set('package', 'fr.colispret.app.debug')
            manifest.getroot().find('application').set(ANDROID+'label', 'ColisPrêt · test')
        manifest.write(work/'AndroidManifest.xml', encoding='utf-8', xml_declaration=True)
        run(tools/'aapt2','compile','--dir',res,'-o',work/'resources.zip')
        run(tools/'aapt2','link','-o',work/'base.apk','-I',platform,'--manifest',work/'AndroidManifest.xml','-A',assets,work/'resources.zip')
        classes=work/'classes'; classes.mkdir()
        sources=sorted((ROOT/'src').rglob('*.java'))
        run('javac','--release','8','-encoding','UTF-8','-classpath',platform,'-d',classes,*sources)
        run('jar','cf',work/'classes.jar','-C',classes,'.')
        dex=work/'dex'; dex.mkdir()
        run(tools/'d8','--min-api','26','--lib',platform,'--output',dex,work/'classes.jar')
        with zipfile.ZipFile(work/'base.apk','a',zipfile.ZIP_DEFLATED) as archive:
            for file in sorted(dex.glob('*.dex')):
                info=zipfile.ZipInfo(file.name,(2020,1,1,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED
                archive.writestr(info,file.read_bytes())
        stem='colispret-team' if connected else 'colispret'
        unsigned=output/(stem+'-unsigned.apk')
        run(tools/'zipalign','-f','-p','4',work/'base.apk',unsigned)
        result=unsigned
        if debug:
            key=output/'throwaway-test-only.p12'
            if not key.exists():
                run('keytool','-genkeypair','-keystore',key,'-storetype','PKCS12','-alias','test-only','-keyalg','RSA','-keysize','2048','-validity','30','-dname','CN=ColisPret local test only','-storepass','local-test-only','-keypass','local-test-only')
            result=output/(stem+'-test.apk')
            run(tools/'apksigner','sign','--ks',key,'--ks-key-alias','test-only','--ks-pass','pass:local-test-only','--out',result,unsigned)
            run(tools/'apksigner','verify','--verbose',result)
        run(tools/'zipalign','-c','-p','4',result)
        (output/'web-assets-sha256.json').write_text(json.dumps(hashes,indent=2,sort_keys=True)+'\n')
        print(result)
        print('SHA256',hashlib.sha256(result.read_bytes()).hexdigest())

if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist',type=Path,required=True)
    parser.add_argument('--sdk',type=Path,default=Path(os.environ.get('ANDROID_HOME') or os.environ.get('ANDROID_SDK_ROOT') or str(Path.home()/'Android/Sdk')))
    parser.add_argument('--output',type=Path,default=ROOT/'.build')
    parser.add_argument('--debug-sign',action='store_true',help='Create a disposable test-only key in output, separate application ID')
    parser.add_argument('--connected',action='store_true',help='Use a separate application ID and connect to the ColisPrêt API')
    args=parser.parse_args();build(args.dist.resolve(),args.sdk.resolve(),args.output.resolve(),args.debug_sign,args.connected)
