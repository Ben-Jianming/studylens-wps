"""On-demand local translation for WebViews without a WebAssembly runtime.

Bound only to an installation-specific IPv4 loopback port. No file server, account,
history, document path, cloud service or URL parameters. Model weights stay in
the helper bundle. Images are accepted only by the optional PDF recognition route.
"""
import base64
import binascii
import concurrent.futures
import hmac
import importlib.util
import json
import select
import functools
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from collections import defaultdict

ROOT = Path(__file__).resolve().parent
DOMAINS = frozenset(['db', 'os', 'java', 'math', 'general', 'exam'])
LIMIT = 64 * 1024
IMAGE_LIMIT = 8 * 1024 * 1024
vision_slot = threading.BoundedSemaphore(1)
QUALITY_TIMEOUT = 2.5
LIFE = 180
lock = threading.Lock()
cached = None
last_run = 0
PANE = '/v1/reader'
POST_PATHS = ('/v1/translate','/v1/word','/v1/read-image',PANE)
reader_lock = threading.Lock()
reader_serial = 0
has_reader = os.environ.get('STUDYLENS_PANE') == '1'


def valid_reader(msg):
    # A pane can only request the current WPS view. Writer can also supply
    # small glyph rectangles from Window.GetPoint. Never accept window IDs,
    # file names, images or URLs here.
    def number(x, low, high):
        return type(x) is int and low <= x <= high
    if not isinstance(msg, dict) or not isinstance(msg.get('session'), str) or not re.fullmatch(
            r'[a-z0-9-]{6,52}', msg['session']):
        return False
    op = msg.get('op')
    base = {'session','op'}
    if op in ('close','clear'):
        return set(msg) == base
    if op in ('watch','find','wordPoint','wordFind'):
        return (set(msg) == base | {'doc','host','width','delay','known'}
                and msg['host'] in ('wps','wpp','pdf') and number(msg['doc'], 0, 4294967295)
                and (not op.startswith('word') or msg['host']=='wps')
                and number(msg['width'], 180, 4096) and number(msg['delay'], 180, 1600)
                and number(msg['known'], 0, 2147483647))
    if op in ('mark','wordMark'):
        def valid_indexes(items, length):
            return isinstance(items,list) and len(items)<=length and all(number(k,0,2399) for k in items)
        if not (number(msg.get('ticket'),1,2147483647) and valid_indexes(msg.get('strong'),20)
                and isinstance(msg.get('hint'),str) and len(msg['hint'])<=32
                and not re.search(r'[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]',msg['hint'])):
            return False
        if op == 'mark':
            return (set(msg) == base | {'ticket','ids','strong','hint'}
                    and valid_indexes(msg['ids'],128) and bool(msg['ids'])
                    and set(msg['strong']).issubset(msg['ids']))
        boxes=msg.get('boxes')
        return (set(msg) == base | {'ticket','boxes','strong','hint'}
                and isinstance(boxes,list) and 1<=len(boxes)<=72
                and all(isinstance(r,list) and len(r)==4 and number(r[0],-65536,65536)
                        and number(r[1],-65536,65536) and number(r[2],1,1024)
                        and number(r[3],4,140) for r in boxes)
                and all(k<len(boxes) for k in msg['strong']))
    return False


def reader_call(msg):
    """Private, framed child-to-parent pipe. No additional listening socket."""
    global reader_serial
    if not has_reader:
        return {'state':'unavailable'}
    with reader_lock:
        reader_serial += 1
        request = dict(msg, serial=reader_serial)
        try:
            sys.stdout.buffer.write(json.dumps(request,ensure_ascii=True).encode('ascii')+b'\n')
            sys.stdout.buffer.flush()
            deadline = time.monotonic()+1.4
            while time.monotonic()<deadline:
                if not select.select([sys.stdin.buffer],[],[],max(0,deadline-time.monotonic()))[0]:
                    break
                reply=json.loads(sys.stdin.buffer.readline(65536))
                if isinstance(reply,dict) and reply.pop('serial',None)==reader_serial:
                    return reply
        except (OSError,ValueError):
            pass
        return {'state':'delayed'}


@functools.lru_cache(maxsize=160)
def dictionary(word):
    """Fixed, signed CoreServices reader. No query appears in a process name."""
    try:
        answer = subprocess.run([str(ROOT.parent/'Helpers'/'StudyLensDictionary')],
                                input=word.encode('utf-8'), stdout=subprocess.PIPE,
                                stderr=subprocess.DEVNULL, timeout=2, check=True)
        result = json.loads(answer.stdout)
        if isinstance(result, dict) and isinstance(result.get('zh'), str) and result['zh']:
            return {'zh':result['zh'][:130], 'ipa':str(result.get('ipa',''))[:60]}
    except (OSError, subprocess.SubprocessError, ValueError):
        pass
    return {}


def translate(lines, subjects):
    global cached, last_run
    groups = defaultdict(list)
    for i, subject in enumerate(subjects):
        groups[subject].append(i)
    results = [''] * len(lines)
    with lock:
        if cached is None:
            spec = importlib.util.spec_from_file_location('engine', ROOT/'Offline'/'engine.py')
            engine = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(engine)
            cached = (engine, engine.load())
        engine, args = cached
        try:
            for subject, positions in groups.items():
                values = engine.translate(*args, [lines[i] for i in positions], subject)
                for i, value in zip(positions, values):
                    results[i] = value
        finally:
            last_run = time.monotonic()
    return results


def valid(msg):
    if not isinstance(msg, dict) or set(msg) != {'lines', 'subjects'}:
        return False
    lines, tags = msg['lines'], msg['subjects']
    return (isinstance(lines, list) and isinstance(tags, list) and 0 < len(lines) == len(tags) <= 16
            and all(isinstance(x, str) and x.strip() and len(x) <= 600 and '\x00' not in x for x in lines)
            and sum(map(len, lines)) <= 4096
            and all(isinstance(x, str) and x in DOMAINS for x in tags))


def read_image(msg):
    if (not isinstance(msg,dict) or set(msg) != {'image'} or not isinstance(msg['image'],str)
            or not 16 <= len(msg['image']) <= IMAGE_LIMIT):
        return 400, None
    if not vision_slot.acquire(False):
        return 429, None
    try:
        image = base64.b64decode(msg['image'],validate=True)
        if not image.startswith((b'\x89PNG\r\n\x1a\n',b'\xff\xd8\xff',b'BM',b'II*\x00',b'MM\x00*',b'RIFF')):
            return 400, None
        helper = str(ROOT.parent/'Helpers'/'StudyLensReadImage')
        def recognize(flags, timeout):
            return subprocess.run([helper, *flags], input=image, stdout=subprocess.PIPE,
                                  stderr=subprocess.DEVNULL, timeout=timeout, check=True)
        # First use of a particular Vision model can take nearly a minute.
        # Bound the high-quality attempt and reap its process before fallback.
        try:
            result = recognize([], QUALITY_TIMEOUT)
        except subprocess.TimeoutExpired:
            result = recognize(['--fast'], 8)
        lines = json.loads(result.stdout)
        if isinstance(lines,list) and len(lines)<=160 and all(isinstance(s,str) and len(s)<=600 for s in lines):
            return 200, {'lines':lines}
        return 422, None
    except (ValueError,binascii.Error):
        return 400, None
    except (OSError,subprocess.SubprocessError):
        return 422, None
    finally:
        vision_slot.release()


class LocalHTTPServer(HTTPServer):
    address_family = socket.AF_INET
    allow_reuse_address = False
    request_queue_size = 12

    def __init__(self, conf):
        self.conf = conf
        self.active = threading.BoundedSemaphore(8)
        self.workers = concurrent.futures.ThreadPoolExecutor(max_workers=4)
        super().__init__(('127.0.0.1', conf['port']), Request)
        self.timeout = 1.0

    def server_bind(self):
        # HTTPServer normally looks up a reverse DNS name during bind. Omit it.
        self.socket.bind(self.server_address)
        self.server_name, self.server_port = self.socket.getsockname()
        self.local = '127.0.0.1:' + str(self.server_port)

    def process_request(self, req, address):
        if address[0] != '127.0.0.1' or not self.active.acquire(False):
            self.shutdown_request(req)
            return
        req.settimeout(3.0)

        def work():
            try:
                self.finish_request(req, address)
            except Exception:
                pass
            finally:
                self.shutdown_request(req)
                self.active.release()
        self.workers.submit(work)

    def handle_error(self, request, client_address):
        pass

    def server_close(self):
        super().server_close()
        self.workers.shutdown(wait=False, cancel_futures=True)


class Request(BaseHTTPRequestHandler):
    server_version = 'StudyLens'
    sys_version = ''

    def log_message(self, *args):
        pass

    def send_error(self, code, *args, **kwargs):
        self.response(code, None, False)

    def origin_ok(self):
        return (self.headers.get_all('Host') == [self.server.local] and
                self.headers.get_all('Origin') in (['null'], ['file://']) and
                self.headers.get('Sec-Fetch-Site') != 'same-site' and
                not self.headers.get('Transfer-Encoding'))

    def response(self, code, msg=None, cors=True):
        body = b'' if msg is None else json.dumps(msg, ensure_ascii=True).encode('ascii')
        self.send_response(code)
        if cors:
            self.send_header('Access-Control-Allow-Origin', self.headers.get('Origin', 'null'))
            self.send_header('Vary', 'Origin')
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type, X-StudyLens')
        self.send_header('Cache-Control', 'no-store, private')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Connection', 'close')
        self.end_headers()
        if body:
            self.wfile.write(body)
        self.close_connection = True

    def do_OPTIONS(self):
        if not self.origin_ok() or self.path not in ('/v1/ready', *POST_PATHS):
            return self.response(403, cors=False)
        return self.response(204)

    def do_GET(self):
        if not self.origin_ok() or self.path != '/v1/ready' or self.headers.get('X-StudyLens') != 'check':
            return self.response(403, cors=False)
        return self.response(200, {'engine': 'studylens', 'proof': self.server.conf['proof'], 'imageReader': True, 'reader': has_reader})

    def do_POST(self):
        if not self.origin_ok() or self.path not in POST_PATHS:
            return self.response(403, cors=False)
        if not hmac.compare_digest(self.headers.get('X-StudyLens', '').encode(), self.server.conf['key'].encode()):
            return self.response(403)
        if self.headers.get_content_type() != 'application/json' or len(self.headers.get_all('Content-Length', [])) != 1:
            return self.response(400)
        try:
            count = int(self.headers['Content-Length'])
            if not 0 < count <= (IMAGE_LIMIT + 64 if self.path=='/v1/read-image' else LIMIT):
                return self.response(413)
            msg = json.loads(self.rfile.read(count).decode('utf-8'))
            if self.path == PANE:
                if not valid_reader(msg):
                    return self.response(400)
                return self.response(200, reader_call(msg))
            if self.path=='/v1/read-image':
                code, result=read_image(msg)
                return self.response(code,result)
            if self.path == '/v1/word':
                if (not isinstance(msg, dict) or set(msg) != {'word'} or not isinstance(msg['word'],str)
                   or not re.fullmatch(r"[A-Za-z][A-Za-z'’-]{0,79}",msg['word'])):
                    return self.response(400)
                return self.response(200,dictionary(msg['word']))
            if not valid(msg):
                return self.response(400)
        except Exception:
            return self.response(400)
        try:
            results = translate(msg['lines'], msg['subjects'])
        except Exception:
            return self.response(503)
        return self.response(200, {'lines': results})


def serve(conf, watch=True):
    global cached
    parent = os.getppid()
    with LocalHTTPServer(conf) as server:
        while not watch or os.getppid() == parent:
            server.handle_request()
            if cached is not None and last_run and time.monotonic() - last_run > LIFE:
                if lock.acquire(False):
                    try:
                        if time.monotonic() - last_run > LIFE:
                            cached = None
                            dictionary.cache_clear()
                    finally:
                        lock.release()


if __name__ == '__main__':
    cfg = json.loads((Path.home() / 'Library/Application Support/StudyLens for WPS/link.json').read_text(encoding='utf-8'))
    serve(cfg)
