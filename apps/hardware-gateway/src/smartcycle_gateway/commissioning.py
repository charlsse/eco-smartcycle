"""Receive-only commissioning, deliberately separate from business events and motor commands."""
import argparse
import json
import math
import re
import time
from pathlib import Path


def ports():
    try:
        from serial.tools.list_ports import comports
        return [{"port": p.device, "vid": p.vid, "pid": p.pid, "serial": p.serial_number} for p in comports()]
    except ImportError:
        import sys
        if sys.platform != "win32":
            return []
        import winreg
        result = []
        try:
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DEVICEMAP\SERIALCOMM") as key:
                for i in range(winreg.QueryInfoKey(key)[1]):
                    result.append({"port": winreg.EnumValue(key, i)[1], "serial": None})
        except FileNotFoundError:
            pass
        return result


def pairs(items):
    result = {}
    for key, value in items:
        if key in result:
            raise ValueError("Duplicate key")
        result[key] = value
    return result


class Telemetry:
    def __init__(self):
        self.boot = None
        self.sequence = -1
        self.uptime = -1

    def accept(self, line):
        if len(line) > 2048 or not line.endswith(b'\n'):
            raise ValueError("Invalid or incomplete telemetry frame")
        m = json.loads(line.decode('utf-8'), object_pairs_hook=pairs,
                       parse_constant=lambda _: (_ for _ in ()).throw(ValueError('Nonfinite value')))
        if set(m) != {'protocol', 'bootId', 'sequence', 'uptimeMs', 'sensors'} or m['protocol'] != 'smartcycle-telemetry-1':
            raise ValueError('Unsupported diagnostic protocol')
        if not isinstance(m['bootId'], str) or not re.fullmatch('[0-9a-f]{32}', m['bootId']):
            raise ValueError('Invalid boot identity')
        for k in ('sequence', 'uptimeMs'):
            if type(m[k]) is not int or not 0 <= m[k] <= 0xffffffff:
                raise ValueError('Invalid counter')
        if self.boot is not None and m['bootId'] != self.boot:
            raise ValueError('Device reboot: stop and review; no automatic recovery')
        if m['sequence'] <= self.sequence or m['uptimeMs'] < self.uptime:
            raise ValueError('Duplicate or out-of-order telemetry')
        s = m['sensors']
        if not isinstance(s, dict) or set(s) != {'presence', 'hx711Raw', 'grams', 'distanceCm', 'binFull'}:
            raise ValueError('Invalid sensor payload')
        for k in ('presence', 'binFull'):
            if s[k] is not None and type(s[k]) is not bool:
                raise ValueError('Invalid boolean')
        if s['hx711Raw'] is not None and (type(s['hx711Raw']) is not int or not -8388608 <= s['hx711Raw'] <= 8388607):
            raise ValueError('Invalid HX711 sample')
        for k in ('grams', 'distanceCm'):
            if s[k] is not None and (type(s[k]) not in (int, float) or not math.isfinite(s[k])):
                raise ValueError('Invalid measurement')
        if s['distanceCm'] is not None and s['distanceCm'] < 0:
            raise ValueError('Invalid distance')
        if s['grams'] is not None and s['hx711Raw'] is None:
            raise ValueError('Calibrated value without raw evidence')
        self.boot, self.sequence, self.uptime = m['bootId'], m['sequence'], m['uptimeMs']
        return m


class ReceiveOnlySerial:
    def __init__(self, port, baud, usb_serial, approved_open=False):
        if not approved_open or not usb_serial or not 1200 <= baud <= 1000000:
            raise ValueError('Explicit port-opening approval and USB identity required')
        matches = [p for p in ports() if p['port'] == port and p['serial'] == usb_serial]
        if len(matches) != 1:
            raise ValueError('Selected port does not match the approved USB serial identity')
        import serial
        self.serial = serial.Serial(port=None, baudrate=baud, timeout=1, write_timeout=1)
        self.serial.dtr = False
        self.serial.rts = False
        self.serial.port = port
        # Some drivers may still toggle lines on open: approval is required even for reads.
        self.serial.open()

    def write(self, _):
        raise PermissionError('All writes and actuator commands are locked during commissioning')

    def close(self):
        self.serial.close()


def calibration(samples, max_error):
    if len(samples) < 6 or not math.isfinite(max_error) or max_error <= 0:
        raise ValueError('At least six measured pairs and a positive approved error limit are required')
    for s in samples:
        if set(s) != {'knownMassGrams', 'raw'} or any(type(v) not in (int, float) or not math.isfinite(v) for v in s.values()) or s['knownMassGrams'] < 0 or not -8388608 <= s['raw'] <= 8388607:
            raise ValueError('Invalid measured calibration pair')
    x = [s['knownMassGrams'] for s in samples]
    y = [s['raw'] for s in samples]
    if len(set(x)) < 3 or min(x) != 0:
        raise ValueError('Include unloaded and at least two distinct known masses with repeats')
    xm, ym = sum(x)/len(x), sum(y)/len(y)
    slope = sum((a-xm)*(b-ym) for a,b in zip(x,y))/sum((a-xm)**2 for a in x)
    if abs(slope) < 1e-9:
        raise ValueError('No usable load-cell response')
    offset = ym-slope*xm
    error = max(abs((b-offset)/slope-a) for a,b in zip(x,y))
    return {'source': 'operator-supplied-measurements', 'countsPerGram': slope, 'tareRaw': offset,
            'maxResidualGrams': error, 'withinRequestedTolerance': error <= max_error,
            'physicalVerification': 'requires independent holdout masses and operator review'}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest='action', required=True)
    sub.add_parser('list')
    c = sub.add_parser('capture')
    c.add_argument('--port', required=True); c.add_argument('--usb-serial', required=True)
    c.add_argument('--baud', type=int, default=115200); c.add_argument('--seconds', type=int, default=30)
    c.add_argument('--approved-open', action='store_true'); c.add_argument('--output', type=Path, required=True)
    k = sub.add_parser('calibrate'); k.add_argument('--samples', type=Path, required=True)
    k.add_argument('--max-error-grams', type=float, required=True)
    a = p.parse_args()
    if a.action == 'list':
        print(json.dumps({'ports': ports(), 'openedAnyPort': False})); return
    if a.action == 'calibrate':
        print(json.dumps(calibration(json.loads(a.samples.read_text()), a.max_error_grams), indent=2)); return
    if not 1 <= a.seconds <= 60:
        p.error('Capture duration must be 1–60 seconds')
    # Exclusive file creation prevents overwriting physical evidence.
    with a.output.open('x', encoding='utf-8') as out:
        source = ReceiveOnlySerial(a.port, a.baud, a.usb_serial, a.approved_open)
        validator, deadline, count = Telemetry(), time.monotonic()+a.seconds, 0
        try:
            while time.monotonic() < deadline:
                line = source.serial.read_until(b'\n', 2049)
                if not line:
                    raise RuntimeError('Telemetry deadline missed; capture stopped')
                message = validator.accept(line)
                out.write(json.dumps({'receivedAtUnixMs': int(time.time()*1000), 'telemetry': message})+'\n'); out.flush(); count += 1
        finally:
            source.close()
    print(json.dumps({'capturedFrames': count, 'businessEventsSubmitted': 0, 'actuationEnabled': False}))


if __name__ == '__main__':
    main()
