import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import time
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
import pytest

@pytest.fixture
def api(tmp_path):
    with socket.socket() as s: s.bind(('127.0.0.1',0)); port=s.getsockname()[1]
    token=secrets.token_hex(32); token_file=tmp_path/'token'; token_file.write_text(token)
    env={**os.environ,'SMARTCYCLE_GATEWAY_TOKEN_FILE':str(token_file),'SMARTCYCLE_GATEWAY_STATE_FILE':str(tmp_path/'state.sqlite'),'SMARTCYCLE_GATEWAY_PORT':str(port),'SMARTCYCLE_MOCK_INJECTION':'true'}
    process=subprocess.Popen([sys.executable,'-m','smartcycle_gateway','--serve'],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
    def call(path,body=None,authorization=True,headers=None):
        h={'Authorization':'Bearer '+token} if authorization else {}
        if body is not None: h['Content-Type']='application/json'
        h.update(headers or {})
        r=Request(f'http://127.0.0.1:{port}'+path,data=json.dumps(body).encode() if body is not None else None,headers=h)
        try:
            with urlopen(r,timeout=3) as response: return response.status,json.load(response)
        except HTTPError as e: return e.code,json.load(e)
    try:
        for _ in range(50):
            try:
                if call('/v1/status')[0]==200: break
            except (URLError,TimeoutError): time.sleep(.05)
        else: pytest.fail('Mock gateway did not start')
        yield call
    finally:
        process.terminate(); process.wait(timeout=5)

def test_http_auth_origin_host_and_body_limits(api):
    assert api('/v1/status',authorization=False)[0]==401
    assert api('/v1/status',headers={'Origin':'http://127.0.0.1:5173'})[0]==403
    assert api('/v1/status',headers={'Host':'example.invalid'})[0]==403
    assert api('/v1/commands',{'oversized':'x'*5000})[0]==413
    assert api('/v1/commands',{'action':'servo_angle'})[0]==422
    status=api('/v1/status')[1]
    assert status['mode']=='mock-only' and status['connection']=='connected'

def test_unsupported_protocol_is_rejected_without_journal_entry(api):
    assert api('/v1/mock/messages',{'protocolVersion':'invented'})[0]==422
    assert api('/v1/events?after=0')[1]['events']==[]
