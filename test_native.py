"""Real local process test (no Spotify/Apple requests or Chrome installation)."""
import json, os, shutil, signal, socket, struct, subprocess, sys, tempfile, time, unittest
from pathlib import Path
from unittest.mock import patch
import install_native

ROOT=Path(__file__).resolve().parent
ID='a'*32
ORIGIN='chrome-extension://'+ID+'/'

class Native(unittest.TestCase):
    def test_install_manifest(self):
        with tempfile.TemporaryDirectory(prefix='KOMCA install test ') as d:
            home=Path(d); project=home/'project with spaces'; project.mkdir()
            python=project/'.venv-headless/bin/python';python.parent.mkdir(parents=True);python.symlink_to(sys.executable)
            with patch.object(install_native,'ROOT',project):
                with self.assertRaises(ValueError): install_native.install('invalid',home)
                p=install_native.install(ID,home,platform_name='darwin');m=json.loads(p.read_text())
                self.assertEqual(m['allowed_origins'],[ORIGIN]);self.assertEqual(m['type'],'stdio');self.assertEqual(m['name'],'com.komca.evidence_engine')
                launcher=Path(m['path']);self.assertTrue(os.access(launcher,os.X_OK));self.assertIn("'"+str(python)+"'",launcher.read_text())
                self.assertEqual((home/'.komca-evidence/native-origin.txt').read_text().strip(),ORIGIN)
                self.assertEqual(install_native.install(ID,home,platform_name='darwin'),p)
    def test_windows_manifest_registration(self):
        with tempfile.TemporaryDirectory(prefix='KOMCA Windows install test ') as d:
            home=Path(d);project=home/'project with spaces';project.mkdir()
            python=project/'.venv-headless/Scripts/python.exe';python.parent.mkdir(parents=True);python.write_bytes(b'fake')
            def build(_python,data):
                host=data/'komca-native-host.exe';host.write_bytes(b'fake');return host
            with patch.object(install_native,'ROOT',project), patch.object(install_native,'build_windows_host',side_effect=build) as built, patch.object(install_native,'register_windows_host') as registered:
                manifest=install_native.install(ID,home,platform_name='win32')
                info=json.loads(manifest.read_text())
                self.assertEqual(info['path'],str(home/'.komca-evidence/komca-native-host.exe'))
                self.assertEqual(info['allowed_origins'],[ORIGIN])
                self.assertEqual((home/'.komca-evidence/native-root.txt').read_text().strip(),str(project))
                built.assert_called_once_with(python,home/'.komca-evidence')
                registered.assert_called_once_with(manifest)
    def test_detached_engine(self):
        sock=socket.socket()
        try: sock.bind(('127.0.0.1',18765))
        finally:sock.close()
        with tempfile.TemporaryDirectory() as d:
            p=Path(d); data=p/'data';data.mkdir();(data/'native-origin.txt').write_text(ORIGIN)
            shutil.copy(ROOT/'native_host.py',p);shutil.copy(ROOT/'process_lock.py',p)
            # Wrapper records child PID for test cleanup only; runs real HTTP engine.
            (p/'headless_engine.py').write_text('import os,runpy,pathlib\npathlib.Path(os.environ["KOMCA_DATA_DIR"],"test.pid").write_text(str(os.getpid()))\nrunpy.run_path('+repr(str(ROOT/'headless_engine.py'))+',run_name="__main__")\n')
            env={**os.environ,'KOMCA_DATA_DIR':str(data)}
            def call(message,origin=ORIGIN):
                body=json.dumps(message).encode(); result=subprocess.run([sys.executable,str(p/'native_host.py'),origin],input=struct.pack('=I',len(body))+body,capture_output=True,env=env,timeout=30,check=True)
                n,=struct.unpack('=I',result.stdout[:4]);self.assertEqual(n,len(result.stdout)-4);return json.loads(result.stdout[4:])
            try:
                self.assertFalse(call({'action':'status'})['ready'])
                self.assertFalse(call({'action':'start','command':'untrusted'})['ok'])
                self.assertFalse(call({'action':'start'},'chrome-extension://'+'b'*32+'/')['ok'])
                self.assertFalse((data/'test.pid').exists())
                first=call({'action':'start'});self.assertTrue(first['ready'],first);self.assertTrue(first['health']['ok']);self.assertEqual(first['token'],(data/'engine-token.txt').read_text())
                pid=(data/'test.pid').read_text();second=call({'action':'status'});self.assertTrue(second['ready']);self.assertEqual(second['token'],first['token'])
                self.assertEqual(call({'action':'start'})['token'],first['token']);self.assertEqual((data/'test.pid').read_text(),pid)
                self.assertNotIn(first['token'],(data/'engine.log').read_text());self.assertEqual((data/'engine.log').stat().st_mode&0o777,0o600)
            finally:
                if (data/'test.pid').exists():
                    try:os.kill(int((data/'test.pid').read_text()),signal.SIGTERM)
                    except ProcessLookupError:pass
                    time.sleep(.2)

if __name__=='__main__':unittest.main(verbosity=2)
