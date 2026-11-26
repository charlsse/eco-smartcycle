"""Proposed ESP32 protocol. Not a claim about existing firmware."""
import json
import math
from uuid import UUID
VERSION = 'esp32-proposal-1'
MAX_FRAME = 4096
EVENTS = {'heartbeat', 'command_ack', 'bottle_detected', 'measurement_received', 'validation_accepted', 'validation_rejected', 'gate_open_confirmed', 'deposit_confirmed', 'bottle_removed', 'reset_complete', 'bin_full', 'device_error'}
COMMANDS = {'request_accept', 'request_reset'}

def uuid(value):
    if not isinstance(value, str):
        return False
    try:
        return str(UUID(value)) == value.lower()
    except ValueError:
        return False

def validate(message):
    if not isinstance(message, dict) or set(message) != {'protocolVersion', 'messageId', 'operationId', 'eventType', 'timestamp', 'sequence', 'payload'}:
        raise ValueError('Invalid envelope fields')
    if message['protocolVersion'] != VERSION or not uuid(message['messageId']):
        raise ValueError('Unsupported protocol or message ID')
    event, p = (message['eventType'], message['payload'])
    if not isinstance(event, str) or event not in EVENTS or (not isinstance(p, dict)):
        raise ValueError('Unsupported event')
    if event == 'heartbeat' and message['operationId'] is not None:
        raise ValueError('Heartbeat is connection-scoped')
    if not (message['operationId'] is None and event == 'heartbeat') and (not uuid(message['operationId'])):
        raise ValueError('Operation ID required')
    for key in ('timestamp', 'sequence'):
        if type(message[key]) is not int or not 0 <= message[key] <= 2 ** 53 - 1:
            raise ValueError('Invalid integer')
    required = {'measurement_received': {'weightGrams'}, 'validation_rejected': {'reason'}, 'device_error': {'reason'}, 'command_ack': {'commandId', 'commandType'}, 'reset_complete': {'commandId', 'recoveryId', 'openingClear', 'gateClosed', 'mechanismIdle', 'binAvailable'}}.get(event, set())
    if set(p) != required:
        raise ValueError('Invalid payload fields')
    if event == 'measurement_received' and (type(p['weightGrams']) not in (int, float) or not math.isfinite(p['weightGrams']) or (not 0 <= p['weightGrams'] <= 1000000)):
        raise ValueError('Invalid grams')
    if event == 'validation_rejected' and p['reason'] not in ('ineligible', 'inspection_failed'):
        raise ValueError('Invalid rejection')
    if event == 'device_error' and p['reason'] not in ('device_failure', 'disconnected'):
        raise ValueError('Invalid fault')
    if event in ('command_ack', 'reset_complete') and (not uuid(p['commandId'])):
        raise ValueError('Invalid command correlation')
    if event == 'command_ack' and p['commandType'] not in COMMANDS:
        raise ValueError('Unknown command')
    if event == 'reset_complete' and (not uuid(p['recoveryId']) or any((p[k] is not True for k in ('openingClear', 'gateClosed', 'mechanismIdle', 'binAvailable')))):
        raise ValueError('Explicit safety confirmation required')
    return message

def _pairs(items):
    result = {}
    for k, v in items:
        if k in result:
            raise ValueError('Duplicate JSON key')
        result[k] = v
    return result

def decode(data: bytes):
    return validate(json.loads(data.decode('utf-8', errors='strict'), object_pairs_hook=_pairs, parse_constant=lambda _: (_ for _ in ()).throw(ValueError('Nonfinite JSON'))))

def encode(message):
    data = json.dumps(validate(message), separators=(',', ':'), allow_nan=False).encode('utf-8')
    if len(data) > MAX_FRAME:
        raise ValueError('Frame too large')
    return data + b'\n'

class Framer:
    """UTF-8 NDJSON, LF termination, no partial-frame interpretation."""

    def __init__(self):
        self.buffer = bytearray()

    def feed(self, chunk: bytes):
        self.buffer.extend(chunk)
        lines = []
        while b'\n' in self.buffer:
            raw, _, remainder = self.buffer.partition(b'\n')
            self.buffer = bytearray(remainder)
            if not raw or len(raw) > MAX_FRAME:
                self.buffer.clear()
                raise ValueError('Invalid frame length')
            lines.append(decode(bytes(raw)))
        if len(self.buffer) > MAX_FRAME:
            self.buffer.clear()
            raise ValueError('Unterminated oversized frame')
        return lines
