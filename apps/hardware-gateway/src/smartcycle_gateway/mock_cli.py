"""Explicit local mock injection utility. No serial or physical device access."""
import argparse
import json
from pathlib import Path
import time
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
from uuid import uuid4
from .config import Config
from .protocol import VERSION

def main():
    parser=argparse.ArgumentParser(description='Authenticated mock gateway developer control')
    parser.add_argument('action',choices=['status','inject','inject-file','disconnect','heartbeat-on','heartbeat-off'])
    parser.add_argument('event_or_file',nargs='?')
    parser.add_argument('--payload',default='{}',help='Explicit JSON event payload (no defaults for safety assertions)')
    parser.add_argument('--payload-file',help='Read an event payload from UTF-8 JSON, avoiding shell quoting')
    args=parser.parse_args()
    try:
        config=Config.from_env()
        token=Path(config.token_file).read_text(encoding='utf-8').strip()
        def call(path,body=None):
            headers={'Authorization':'Bearer '+token}
            if body is not None: headers['Content-Type']='application/json'
            request=Request(f'http://127.0.0.1:{config.listen_port}/v1'+path,data=json.dumps(body).encode() if body is not None else None,headers=headers)
            with urlopen(request,timeout=3) as response: return json.load(response)
        if args.action=='status': result=call('/status')
        elif args.action=='disconnect': result=call('/mock/disconnect',{})
        elif args.action.startswith('heartbeat-'): result=call('/mock/heartbeat',{'enabled':args.action=='heartbeat-on'})
        elif args.action=='inject-file': result=call('/mock/messages',json.loads(Path(args.event_or_file).read_text(encoding='utf-8-sig')))
        else:
            if not args.event_or_file: parser.error('Specify an event type')
            state=call('/status')
            payload_text = Path(args.payload_file).read_text(encoding='utf-8-sig') if args.payload_file else args.payload
            result=call('/mock/messages',{'protocolVersion':VERSION,'messageId':str(uuid4()),'operationId':state['operationId'],'eventType':args.event_or_file,'timestamp':int(time.time()*1000),'sequence':state['sequence']+1,'payload':json.loads(payload_text)})
        print(json.dumps(result,indent=2))
    except (OSError,ValueError,TypeError,HTTPError,URLError):
        parser.error('Local mock request failed; check credentials, connection, payload and operation state. No retry was performed.')

if __name__=='__main__': main()
