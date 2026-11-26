import json
import time
from dataclasses import replace
from uuid import uuid4
import pytest
from smartcycle_gateway.config import Config
from smartcycle_gateway.gateway import Gateway
from smartcycle_gateway.protocol import VERSION, Framer, encode, validate, MAX_FRAME
from smartcycle_gateway.transport import MockTransport, SerialTransport

@pytest.fixture
def g():
    gateway=Gateway(Config(state_file=':memory:',mock_injection=True))
    gateway.tick()
    op=str(uuid4())
    gateway.command({'commandId':str(uuid4()),'operationId':op,'action':'begin_operation','payload':{'initialSequence':0,'recoveryRequired':False}})
    yield gateway
    gateway.close()

def message(g,event,payload=None):
    return {'protocolVersion':VERSION,'messageId':str(uuid4()),'operationId':g.s['operationId'],'eventType':event,'timestamp':int(time.time()*1000),'sequence':g.s['sequence']+1,'payload':payload or {}}
def send(g,event,payload=None): return g.receive(message(g,event,payload))
def command(g,action,payload=None):
    c={'commandId':str(uuid4()),'operationId':g.s['operationId'],'action':action,'payload':payload or {}}
    result=g.command(c)
    return c,result

def eligible(g):
    send(g,'bottle_detected'); send(g,'measurement_received',{'weightGrams':20.5}); send(g,'validation_accepted')

def test_framing_split_multiple_invalid_and_oversized(g):
    m=message(g,'bottle_detected'); wire=encode(m); f=Framer()
    assert f.feed(wire[:15])==[]
    assert f.feed(wire[15:]+wire)==[m,m]
    for raw in (b'\xff\n',b'{}\n',b'x'*(MAX_FRAME+1),b'\n'):
        with pytest.raises((ValueError,UnicodeError)): Framer().feed(raw)
    with pytest.raises(ValueError): Framer().feed(b'{"protocolVersion":"x","protocolVersion":"y"}\n')

@pytest.mark.parametrize('patch',[{'protocolVersion':'real-v1'},{'messageId':'bad'},{'sequence':True},{'timestamp':-1},{'eventType':'servo_angle'},{'payload':{'weightGrams':True}},{'payload':{'weightGrams':float('nan')}},{'payload':{'weightGrams':-1}},{'payload':{'weightGrams':1,'confirmedPoints':100}}])
def test_schema_rejects_malformed(g,patch):
    m=message(g,'measurement_received',{'weightGrams':20}); m.update(patch)
    with pytest.raises(ValueError): validate(m)

def test_ack_is_correlated_not_physical_confirmation(g):
    eligible(g)
    with pytest.raises(ValueError): send(g,'deposit_confirmed')
    c,r=command(g,'request_accept'); assert r['status']=='sent'
    assert g.s['phase']=='ELIGIBLE' and len(g.transport.writes)==1
    with pytest.raises(ValueError): send(g,'command_ack',{'commandId':str(uuid4()),'commandType':'request_accept'})
    send(g,'command_ack',{'commandId':c['commandId'],'commandType':'request_accept'})
    assert g.s['phase']=='GATE_ACKNOWLEDGED'
    with pytest.raises(ValueError): send(g,'deposit_confirmed')
    send(g,'gate_open_confirmed'); send(g,'deposit_confirmed')
    assert g.s['phase']=='DEPOSIT_CONFIRMED'
    assert g.command(c)['status']=='acknowledged' and len(g.transport.writes)==1

def test_rejection_removal_and_explicit_acknowledged_reset(g):
    send(g,'bottle_detected'); send(g,'validation_rejected',{'reason':'ineligible'})
    with pytest.raises(ValueError): command(g,'request_reset',{'recoveryId':str(uuid4())})
    with pytest.raises(ValueError): send(g,'bottle_detected')
    send(g,'bottle_removed'); recovery=str(uuid4()); c,_=command(g,'request_reset',{'recoveryId':recovery})
    payload={'commandId':c['commandId'],'recoveryId':recovery,'openingClear':True,'gateClosed':True,'mechanismIdle':True,'binAvailable':True}
    with pytest.raises(ValueError): send(g,'reset_complete',payload)
    send(g,'command_ack',{'commandId':c['commandId'],'commandType':'request_reset'}); send(g,'reset_complete',payload)
    assert g.s['phase']=='SAFE'

def test_duplicates_sequences_wrong_operation_and_concurrency(g):
    m=message(g,'bottle_detected'); g.receive(m)
    assert g.receive(m)['duplicate'] is True
    assert len(g.events(0)['events'])==1
    bad=dict(m,eventType='bin_full')
    with pytest.raises(ValueError): g.receive(bad)
    with pytest.raises(ValueError): g.receive(dict(m,messageId=str(uuid4())))
    with pytest.raises(ValueError): g.receive(dict(message(g,'measurement_received',{'weightGrams':20}),operationId=str(uuid4())))
    with pytest.raises(ValueError): g.command({'commandId':str(uuid4()),'operationId':str(uuid4()),'action':'begin_operation','payload':{'initialSequence':0,'recoveryRequired':False}})

def test_heartbeat_loss_reconnect_does_not_clear_error_or_replay(g):
    clock=[0.0]; g.clock=lambda:clock[0]; g.last_heartbeat=0
    eligible(g); command(g,'request_accept'); writes=len(g.transport.writes)
    g.transport.heartbeat_enabled=False; clock[0]=6; g.tick()
    assert g.s['phase']=='ERROR' and g.s['connection']=='disconnected'
    g.transport.heartbeat_enabled=True; clock[0]=8; g.tick()
    assert g.s['connection']=='connected' and g.s['phase']=='ERROR'
    assert len(g.transport.writes)==writes
    assert g.status()['commands'][-1]['status']=='unknown'

def test_operation_timeout_not_extended_by_heartbeat(g):
    clock=[0.0]; g.clock=lambda:clock[0]; send(g,'bottle_detected')
    clock[0]=31; g.tick()
    assert g.s['phase']=='ERROR' and g.s['fault']=='timeout'

def test_eligible_bottle_has_bounded_phone_authentication_window(g):
    clock=[0.0]; g.clock=lambda:clock[0]
    eligible(g)
    clock[0]=31; g.tick()
    assert g.s['phase']=='ELIGIBLE' and not g.transport.writes
    clock[0]=181; g.tick()
    assert g.s['phase']=='ERROR' and g.s['fault']=='timeout'

def test_serial_and_public_binding_are_locked():
    with pytest.raises(ValueError): Config(host='0.0.0.0')
    for action in (lambda:SerialTransport('UNVERIFIED',115200).open(),lambda:SerialTransport('',115200).write(b'x')):
        with pytest.raises(RuntimeError,match='locked'): action()

def test_restart_preserves_journal_and_unknown_command(tmp_path):
    config=Config(state_file=str(tmp_path/'gateway.sqlite'))
    first=Gateway(config); first.tick(); op=str(uuid4())
    first.command({'commandId':str(uuid4()),'operationId':op,'action':'begin_operation','payload':{'initialSequence':0,'recoveryRequired':False}})
    eligible(first); c,_=command(first,'request_accept'); journal=first.s['journalId']; first.close()
    second=Gateway(config); second.tick()
    assert second.s['operationId']==op and second.s['phase']=='ERROR' and second.s['journalId']==journal
    assert second.command(c)['status']=='unknown'
    assert second.transport.writes==[]
    events=second.events(0)['events']; assert len(events)==4 and events[-1]['message']['eventType']=='device_error'
    second.close()

def test_second_process_cannot_own_the_same_journal(tmp_path):
    config=Config(state_file=str(tmp_path/'single.sqlite'))
    first=Gateway(config)
    try:
        with pytest.raises(RuntimeError,match='concurrent'): Gateway(config)
    finally: first.close()
    second=Gateway(config); second.close()

def test_published_contract_matches_supported_version_and_events():
    from pathlib import Path
    from smartcycle_gateway.protocol import EVENTS
    schema=json.loads((Path(__file__).resolve().parents[3]/'packages/contracts/schemas/v1/esp32-message-proposal.schema.json').read_text())
    assert schema['properties']['protocolVersion']['const']==VERSION
    assert set(schema['properties']['eventType']['enum'])==EVENTS
    assert set(schema['required'])=={'protocolVersion','messageId','operationId','eventType','timestamp','sequence','payload'}
