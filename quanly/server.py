#!/usr/bin/env python3
"""Trang quản lý Literati. Chỉ chạy trên máy này; ghi vào data/, images/, posts.js rồi đăng bằng git."""
import hashlib, json, os, re, subprocess, sys, tempfile, threading, time, urllib.request, webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PORT = int(os.environ.get('LITERATI_PORT', 8787))
ADDRESS = f'http://localhost:{PORT}'
FILES = {'library': ('data/library.js', 'library', dict), 'posts': ('posts.js', 'blogPosts', list), 'plants': ('data/plants.js', 'plants', list)}
MAX_UPLOAD = 40 * 1024 * 1024
lock = threading.Lock()


class Problem(Exception):
    def __init__(self, message, code=400):
        super().__init__(message)
        self.code = code


def fingerprint(name):
    path = ROOT / FILES[name][0]
    return hashlib.sha256(path.read_bytes()).hexdigest() if path.exists() else ''


def git(*args, timeout=30):
    env = {**os.environ, 'GIT_TERMINAL_PROMPT': '0', 'GIT_SSH_COMMAND': 'ssh -o BatchMode=yes'}
    try:
        return subprocess.run(['git', '-c', 'core.quotepath=off', *args], cwd=ROOT, env=env, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        raise Problem('Git không phản hồi. Kiểm tra mạng rồi thử lại.', 502)


def site_paths():
    """Những file thuộc về website. File lạ để trong thư mục (zip, ảnh chụp màn hình) không bị đăng theo."""
    paths = {p.name for pattern in ('*.html', '*.js', '*.css', '*.command') for p in ROOT.glob(pattern)}
    paths |= {'data', 'images', 'quanly/server.py', 'quanly/index.html', 'quanly/admin.js', 'quanly/admin.css', 'quanly/owner.js'}
    text = ''.join((ROOT / FILES[n][0]).read_text('utf8') for n in FILES if (ROOT / FILES[n][0]).exists())
    for value in re.findall(r'"([^"\n]+\.(?:jpe?g|png|webp|gif))"', text, re.I):
        target = (ROOT / value).resolve()
        if ROOT in target.parents and target.is_file():
            paths.add(str(target.relative_to(ROOT)))
    tracked = git('ls-files', '-z').stdout.split('\0')
    paths |= {p for p in tracked if p and not (ROOT / p).exists()}  # file đã xoá
    return sorted(p for p in paths if not (ROOT / p).is_dir() or any((ROOT / p).iterdir()))


def pending():
    out = git('status', '--porcelain', '-z', '--no-renames', '-uall', '--', *[f':(literal){p}' for p in site_paths()]).stdout
    return [entry[3:] for entry in out.split('\0') if entry]


def unpushed():
    result = git('rev-list', '--count', '@{u}..HEAD')
    return int(result.stdout or 0) if result.returncode == 0 else 0


def publish():
    branch = git('branch', '--show-current').stdout.strip()
    if branch != 'main':
        raise Problem(f'Đang ở nhánh "{branch}", không phải main, nên chưa đăng.')
    files = pending()
    if files:
        specs = [f':(literal){p}' for p in files]
        for command in (['add', '-A', '--', *specs], ['commit', '-m', 'Cập nhật nội dung từ trang quản lý', '--', *specs]):
            result = git(*command)
            if result.returncode:
                raise Problem('Git báo lỗi khi lưu thay đổi:\n' + (result.stderr or result.stdout).strip(), 500)
    elif not unpushed():
        return {'message': 'Không có gì mới để đăng.'}
    result = git('push', 'origin', 'main', timeout=180)
    if result.returncode:
        if 'fetch first' in result.stderr or 'non-fast-forward' in result.stderr:
            raise Problem('Bản trên GitHub có thay đổi mà máy này chưa có, nên chưa đăng được. Thay đổi của bạn vẫn còn nguyên trên máy.', 409)
        raise Problem('Chưa gửi được lên GitHub. Thay đổi của bạn vẫn còn nguyên trên máy.\n' + result.stderr.strip(), 502)
    return {'message': 'Đã gửi lên GitHub. Website thường cập nhật sau vài phút.'}


def save(body):
    name, data = body.get('file'), body.get('data')
    if name not in FILES or not isinstance(data, FILES[name][2]):
        raise Problem('Dữ liệu không hợp lệ.')
    path, variable, _ = FILES[name]
    with lock:
        if body.get('base') != fingerprint(name):
            raise Problem('Nội dung đã được sửa ở nơi khác. Tải lại trang rồi làm lại thay đổi này.', 409)
        target = ROOT / path
        target.parent.mkdir(exist_ok=True)
        temporary = target.with_suffix('.tmp')
        temporary.write_text(f'const {variable} = {json.dumps(data, ensure_ascii=False, indent=2)};\n', 'utf8')
        os.replace(temporary, target)
        return {'hash': fingerprint(name)}


def store_image(raw, name):
    if not raw.startswith(b'\xff\xd8\xff'):
        raise Problem('Ảnh không hợp lệ.')
    slug = re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')[:60] or 'anh'
    folder = ROOT / 'images'
    folder.mkdir(exist_ok=True)
    path = folder / f'{slug}-{hashlib.sha256(raw).hexdigest()[:8]}.jpg'
    path.write_bytes(raw)
    return {'path': str(path.relative_to(ROOT))}


def convert(raw):
    """Đổi ảnh trình duyệt không đọc được (HEIC từ iPhone) sang JPEG bằng công cụ có sẵn của macOS."""
    with tempfile.TemporaryDirectory() as folder:
        source, output = Path(folder, 'source'), Path(folder, 'output.jpg')
        source.write_bytes(raw)
        try:
            result = subprocess.run(['sips', '-s', 'format', 'jpeg', str(source), '--out', str(output)], capture_output=True, timeout=60)
        except (OSError, subprocess.TimeoutExpired):
            result = None
        if not result or result.returncode or not output.exists():
            raise Problem('Không đọc được ảnh này. Thử ảnh JPG hoặc PNG nhé.')
        return output.read_bytes()


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, *args):
        pass

    def reply(self, payload, code=200):
        raw = payload if isinstance(payload, bytes) else json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'image/jpeg' if isinstance(payload, bytes) else 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def trusted(self):
        # Chặn website khác gọi vào trang quản lý qua trình duyệt.
        return self.headers.get('Host') == f'localhost:{PORT}' and (self.command != 'POST' or self.headers.get('Origin') == ADDRESS)

    def handle_api(self, action):
        try:
            self.reply(action())
        except Problem as error:
            self.reply({'error': str(error)}, error.code)
        except Exception as error:
            print('Lỗi:', repr(error), file=sys.stderr)
            self.reply({'error': f'Có lỗi: {error}'}, 500)

    def do_GET(self):
        path = self.path.split('?')[0]
        if not self.trusted() or '/.' in self.translate_path(path)[len(str(ROOT)):]:
            return self.send_error(404)
        if path == '/api/state':
            return self.handle_api(lambda: {'app': 'literati', 'hashes': {n: fingerprint(n) for n in FILES}, 'pending': pending(), 'unpushed': unpushed()})
        super().do_GET()

    def do_HEAD(self):
        self.send_error(405)

    def do_POST(self):
        length = int(self.headers.get('Content-Length') or 0)
        if not self.trusted():
            self.close_connection = True
            return self.send_error(403)
        if length > MAX_UPLOAD:
            self.close_connection = True
            return self.reply({'error': 'Ảnh quá lớn (tối đa 40 MB).'}, 413)
        raw = self.rfile.read(length)
        path = self.path.split('?')[0]
        def locked_publish():
            with lock:
                return publish()
        actions = {
            '/api/save': lambda: save(json.loads(raw)),
            '/api/image': lambda: store_image(raw, self.headers.get('X-Name', '')),
            '/api/convert': lambda: convert(raw),
            '/api/publish': locked_publish,
        }
        if path not in actions:
            return self.send_error(404)
        self.handle_api(actions[path])


def main():
    page = f'{ADDRESS}/index.html'
    opening = '--no-open' not in sys.argv
    try:
        server = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    except OSError:
        try:
            running = json.load(urllib.request.urlopen(f'{ADDRESS}/api/state', timeout=5)).get('app') == 'literati'
        except Exception:
            running = False
        if not running:
            sys.exit(f'Cổng {PORT} đang bị chương trình khác dùng. Đóng chương trình đó rồi thử lại.')
        print('Trang quản lý đang chạy sẵn.')
        if opening:
            webbrowser.open(page)
        return
    print(f'Trang quản lý Literati: {page}\nGiữ cửa sổ này mở khi đang dùng. Xong thì đóng lại.')
    if opening:
        threading.Timer(.4, webbrowser.open, [page]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
