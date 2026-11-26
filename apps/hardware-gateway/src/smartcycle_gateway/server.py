"""Credential-protected loopback control plane; never a public production HTTP server."""
import hmac
import json
import logging
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from .gateway import Gateway
from .protocol import MAX_FRAME, decode, _pairs
log = logging.getLogger(__name__)

def create_server(config, gateway):
    token = Path(config.token_file).read_text(encoding='utf-8').strip()
    if len(token) < 32 or any((c.isspace() for c in token)):
        raise ValueError('A private gateway token of at least 32 characters is required')

    class Handler(BaseHTTPRequestHandler):

        def log_message(self, *args):
            pass

        def reply(self, code, value):
            data = json.dumps(value).encode()
            self.send_response(code)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def dispatch(self):
            if self.headers.get('Origin') or self.headers.get('Host') != f'127.0.0.1:{self.server.server_port}':
                self.reply(403, {'error': 'origin_denied'})
                return
            supplied = self.headers.get('Authorization', '')
            if not hmac.compare_digest(supplied.encode('utf-8'), ('Bearer ' + token).encode('utf-8')):
                self.reply(401, {'error': 'unauthorized'})
                return
            try:
                url = urlsplit(self.path)
                gateway.tick()
                if self.command == 'GET' and url.path == '/v1/status':
                    result = gateway.status()
                elif self.command == 'GET' and url.path == '/v1/events':
                    result = gateway.events(int(parse_qs(url.query).get('after', ['0'])[0]))
                elif self.command == 'POST':
                    if self.headers.get('Transfer-Encoding') or self.headers.get('Content-Type') != 'application/json':
                        raise ValueError('Invalid content type')
                    length = int(self.headers.get('Content-Length', '0'))
                    if not 0 < length <= MAX_FRAME:
                        self.reply(413, {'error': 'body_limit'})
                        return
                    body = self.rfile.read(length)
                    if len(body) != length:
                        raise ValueError('Truncated body')
                    if url.path == '/v1/commands':
                        result = gateway.command(json.loads(body.decode('utf-8'), object_pairs_hook=_pairs))
                    elif url.path.startswith('/v1/mock/') and config.mock_injection:
                        if url.path == '/v1/mock/messages':
                            result = gateway.receive(decode(body))
                        elif url.path == '/v1/mock/disconnect':
                            gateway.disconnect()
                            result = gateway.status()
                        elif url.path == '/v1/mock/heartbeat':
                            value = json.loads(body)
                            if set(value) != {'enabled'} or type(value['enabled']) is not bool:
                                raise ValueError('Boolean required')
                            gateway.transport.heartbeat_enabled = value['enabled']
                            result = gateway.status()
                        else:
                            self.reply(404, {'error': 'not_found'})
                            return
                    else:
                        self.reply(403, {'error': 'disabled_or_unknown'})
                        return
                else:
                    self.reply(404, {'error': 'not_found'})
                    return
                self.reply(200, result)
            except (ValueError, UnicodeError, KeyError, IndexError):
                self.reply(422, {'error': 'invalid_or_unsafe_message'})
            except Exception:
                log.exception('Gateway request failed')
                self.reply(503, {'error': 'gateway_unavailable'})

        def do_GET(self):
            self.dispatch()

        def do_POST(self):
            self.dispatch()

    class LocalServer(HTTPServer):

        def get_request(self):
            conn, address = super().get_request()
            conn.settimeout(2)
            return (conn, address)
    return LocalServer((config.host, config.listen_port), Handler)

def serve(config, stop):
    gateway = Gateway(config)
    try:
        with create_server(config, gateway) as server:
            server.timeout = config.poll_seconds
            log.info('Gateway API started: loopback mock-only; serial locked')
            while not stop.is_set():
                gateway.tick()
                server.handle_request()
    finally:
        gateway.close()
