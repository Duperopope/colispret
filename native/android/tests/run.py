#!/usr/bin/env python3
import pathlib,subprocess,tempfile,xml.etree.ElementTree as ET
root=pathlib.Path(__file__).resolve().parents[1]
manifest=ET.parse(root/'AndroidManifest.xml').getroot()
assert not manifest.findall('uses-permission')
android='{http://schemas.android.com/apk/res/android}'
assert manifest.find('application').get(android+'allowBackup')=='false'
java=(root/'src/fr/colispret/app/MainActivity.java').read_text()
assert 'addJavascriptInterface' not in java
assert "frame-src 'none'" in java and "worker-src 'none'" in java
assert 'request.isForMainFrame() && request.hasGesture()' in java
with tempfile.TemporaryDirectory() as folder:
 subprocess.run(['javac','--release','8','-d',folder,str(root/'src/fr/colispret/app/LocalPolicy.java'),str(root/'tests/PolicyTest.java')],check=True)
 subprocess.run(['java','-cp',folder,'PolicyTest'],check=True)
subprocess.run(['node',str(root/'tests/bridge.test.mjs')],check=True)
print('Manifest: no permissions, backup disabled; security boundaries checked')
