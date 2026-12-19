"""Exercise the actual local-only engine with an isolated socket. No WPS required."""
from pathlib import Path
from http.client import HTTPConnection
import importlib.util
import base64
import os
import json
import secrets
import socket
import threading
import time
import unittest
from unittest.mock import patch

engineFile = Path(os.environ.get('STUDYLENS_OUTPUT',Path(__file__).resolve().parents[1]/'StudyLensEngine.app')).resolve()/'Contents/Resources/Server.py'
spec = importlib.util.spec_from_file_location('native_engine_test', engineFile)
server = importlib.util.module_from_spec(spec)
spec.loader.exec_module(server)
conf = {'key':secrets.token_hex(32), 'proof':secrets.token_hex(32), 'port':0}
basic = {'Origin':'null','Content-Type':'application/json','X-StudyLens':conf['key']}

class LocalTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = server.LocalHTTPServer(conf)
        cls.port = cls.srv.server_port
        cls.thread = threading.Thread(target=cls.srv.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()
        cls.thread.join(3)

    def query(self, method='POST', path='/v1/translate', obj=None, **kwargs):
        client = HTTPConnection('127.0.0.1', self.port, timeout=16)
        try:
            client.request(method, path, None if obj is None else json.dumps(obj).encode(), {**basic,**kwargs})
            res = client.getresponse()
            data = res.read()
            return res.status, json.loads(data) if data else {}
        finally:
            client.close()

    def test_ready_and_preflight(self):
        ready = self.query('GET','/v1/ready',**{'X-StudyLens':'check'})
        self.assertEqual(ready[0],200)
        self.assertTrue(ready[1]['proof']==conf['proof'])
        self.assertNotIn('key',ready[1])
        self.assertEqual(self.query('OPTIONS')[0],204)
        self.assertEqual(self.srv.server_address[0],'127.0.0.1')

    def test_protected_content(self):
        for extra in [{'X-StudyLens':'bad'},{'Host':'example.org'},{'Origin':'https://example.org'}]:
            self.assertEqual(self.query(obj={'lines':['abc'],'subjects':['db']},**extra)[0],403)
        self.assertEqual(self.query(path='/v1/translate?anything')[0],403)
        self.assertEqual(self.query('GET','/')[0],403)
        for obj in [[],{}, {'lines':['a'],'subjects':['x']},{'lines':['a'*601],'subjects':['os']},{'lines':['a']*17,'subjects':['db']*17},{'lines':['b'],'subjects':[]}]:
            self.assertEqual(self.query(obj=obj)[0],400)

    def test_window_requests_are_local_paired_and_scoped(self):
        path='/v1/reader'
        base={'session':'sample-window-41'}
        request={**base,'op':'watch','width':285,'host':'pdf','doc':242,'known':0,'delay':430}
        word={**request,'op':'wordPoint','host':'wps'}
        mark={**base,'op':'mark','ticket':1,'ids':[1,2,3],'strong':[2],'hint':'外键'}
        boxes={**base,'op':'wordMark','ticket':2,'boxes':[[110,128,58,14]],'strong':[0],'hint':'临界区'}
        self.assertEqual(self.query('OPTIONS',path)[0],204)
        for h in [{'X-StudyLens':'bad'},{'Origin':'https://example.org'},{'Host':'elsewhere'}]:
            self.assertEqual(self.query(path=path,obj=request,**h)[0],403)
        with patch.object(server,'has_reader',False):
            for good in [request,{**request,'op':'find'},word,{**word,'op':'wordFind'},mark,boxes,
                         {**base,'op':'clear'},{**base,'op':'close'}]:
                self.assertEqual(self.query(path=path,obj=good),(200,{'state':'unavailable'}))
        for bad in [{},{**request,'host':'other'},{**word,'host':'pdf'},{**request,'doc':'notes.pdf'},
                    {**request,'width':0},{**request,'window':12},{**request,'delay':15},
                    {**request,'session':'../not-valid'},{**request,'doc':True},
                    {**mark,'strong':[6]},{**mark,'ids':list(range(129))},{**mark,'ids':[]},
                    {**mark,'hint':'a\nb'},{**mark,'hint':'a'*33},{**mark,'ticket':0},
                    {**boxes,'boxes':[[0,0,1800,900]]},{**boxes,'boxes':[[120,123,1.1,8]]},
                    {**boxes,'strong':[1]},{**boxes,'boxes':boxes['boxes']*73},
                    {**base,'op':'clear','path':'/tmp/file'}]:
            self.assertEqual(self.query(path=path,obj=bad)[0],400)

    def test_dictionary_and_invalid_input(self):
        path='/v1/word'
        self.assertEqual(self.query('OPTIONS',path)[0],204)
        self.assertEqual(self.query(path=path,obj={'word':'test'},**{'X-StudyLens':'bad'})[0],403)
        for item in [{'word':'many words'},{'word':123},{'word':'a'*81},{'word':'?'},{'word':'test','key':'other'}]:
            self.assertEqual(self.query(path=path,obj=item)[0],400)
        start=time.monotonic()
        status,output=self.query(path=path,obj={'word':'eventually'})
        self.assertEqual(status,200)
        self.assertIn('最终',output['zh'])
        self.assertRegex(output['ipa'],'^/.+/$')
        print('System dictionary lookup',round(1000*(time.monotonic()-start)),'ms',flush=True)

    def test_picture_input_is_bounded_and_local(self):
        path='/v1/read-image'
        self.assertEqual(self.query('OPTIONS',path)[0],204)
        self.assertEqual(self.query('GET','/v1/ready',**{'X-StudyLens':'check'})[1]['imageReader'],True)
        for header in [{'X-StudyLens':'bad'},{'Origin':'https://example.org'}]:
            self.assertEqual(self.query(path=path,obj={'image':'x'},**header)[0],403)
        self.assertEqual(self.query(path=path)[0],413)  # No request body
        for val in [{}, {'path':'/tmp/test.png'}, {'image':['no']}, {'image':'?'*20},
                    {'image':'data:image/png;base64,AA'}, {'image':base64.b64encode(b'not an image').decode()}]:
            self.assertEqual(self.query(path=path,obj=val)[0],400)
        self.assertEqual(self.query(path=path,obj={'image':base64.b64encode(b'\x89PNG\r\n\x1a\n'+bytes(80)).decode()})[0],422)
        # The regular text endpoint must still use its original small request limit.
        self.assertEqual(self.query(obj={'lines':['x'*70000], 'subjects':['general']})[0],413)

    @unittest.skipUnless(os.environ.get('STUDYLENS_SCAN_TEST'),'optional rendered test slide')
    def test_scan_of_practice_page(self):
        path=Path(os.environ['STUDYLENS_SCAN_TEST'])
        data=base64.b64encode(path.read_bytes()).decode('ascii')
        status,response=self.query(path='/v1/read-image',obj={'image':data})
        self.assertEqual(status,200)
        text=' '.join(response['lines'])
        self.assertIn('A foreign key references the primary key of another table.',text)
        self.assertIn('A primary key uniquely identifies each row in a table.',text)

    @unittest.skipUnless(os.environ.get('STUDYLENS_SCAN_TEST'),'optional rendered test slide')
    def test_image_fallback_after_high_quality_timeout(self):
        data=base64.b64encode(Path(os.environ['STUDYLENS_SCAN_TEST']).read_bytes()).decode('ascii')
        with patch.object(server, 'QUALITY_TIMEOUT', 0.0001):
            status,response=self.query(path='/v1/read-image',obj={'image':data})
        self.assertEqual(status,200)
        self.assertIn('A foreign key references the primary key of another table.',' '.join(response['lines']))

    def test_real_model_with_courses(self):
        rows = [
            ('db','A foreign key references the primary key of another table.',['外键','主键']),
            ('os','A process may enter the critical section only if it holds the lock.',['只有','临界区','进程','持有锁']),
            ('java','Method overloading allows different parameter lists.',['方法重载','参数列表']),
            ('math','Calculate the sample mean and the standard deviation.',['样本均值','标准差']),
            ('general','Which of the following statements is not necessarily true?',['不一定']),
            ('general','The library closes at five on Friday.',['图书馆','周五|星期五'])]
        for n in range(2):
            start=time.monotonic()
            status,output=self.query(obj={'lines':[r[1] for r in rows],'subjects':[r[0] for r in rows]})
            self.assertEqual(status,200)
            self.assertEqual(len(output['lines']),len(rows))
            print('Local batch',n+1,'duration',round(1000*(time.monotonic()-start)),'ms',flush=True)
            for record, result in zip(rows,output['lines']):
                if not n:print(record[0],result)
                for part in record[2]:self.assertRegex(result,part)

if __name__ == '__main__':
    unittest.main(verbosity=2)
