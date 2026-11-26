import json
import pytest
from smartcycle_gateway.commissioning import Telemetry, ReceiveOnlySerial, calibration

def frame(seq=0, **fields):
    return (json.dumps({'protocol':'smartcycle-telemetry-1','bootId':'a'*32,'sequence':seq,'uptimeMs':seq*100,'sensors':{'presence':None,'hx711Raw':None,'grams':None,'distanceCm':None,'binFull':None},**fields})+'\n').encode()

def test_unconfigured_sensors_remain_unknown_and_duplicates_reboots_fail():
    t=Telemetry(); assert t.accept(frame())['sensors']['grams'] is None
    for f in [frame(),frame(1,bootId='b'*32),frame(1,protocol='esp32-proposal-1'),frame(1)[:-1]]:
        with pytest.raises(ValueError): t.accept(f)
    assert t.accept(frame(1))['sequence']==1

def test_bad_frames_do_not_enter_business_workflow():
    for f in [b'{}\n',b'{"x":1,"x":2}\n',b'x'*2049+b'\n',frame(sensors={'grams':float('nan')})]:
        with pytest.raises(ValueError):Telemetry().accept(f)

def test_serial_cannot_open_without_explicit_approval_and_writes_always_fail():
    with pytest.raises(ValueError):ReceiveOnlySerial('COM1',115200,'unverified')
    with pytest.raises(PermissionError):ReceiveOnlySerial.__new__(ReceiveOnlySerial).write(b'command')

def test_calibration_math_only_not_physical_evidence():
    samples=[{'knownMassGrams':x,'raw':100+20*x} for x in [0,0,10,10,20,20]]
    r=calibration(samples,0.5);assert r['countsPerGram']==20;assert r['tareRaw']==100;assert r['withinRequestedTolerance']
    with pytest.raises(ValueError):calibration(samples[:2],0.5)
    with pytest.raises(ValueError):calibration([{'knownMassGrams':0,'raw':100}]*6,0.5)
