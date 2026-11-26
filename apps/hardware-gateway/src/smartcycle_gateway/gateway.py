"""Durable mock gateway state, command journal and ordered replayable event journal."""
import hashlib
import json
import logging
import sqlite3
import time
from collections import deque
from uuid import uuid4
from .protocol import VERSION, Framer, validate, uuid
from .transport import MockTransport
from .journal import JournalLease
log = logging.getLogger(__name__)

class Gateway:

    def __init__(self, config, transport=None, clock=time.monotonic, wall=time.time):
        self.config, self.clock, self.wall = (config, clock, wall)
        self.transport = transport or MockTransport()
        self.lease = JournalLease(config.state_file)
        try:
            self.db = sqlite3.connect(config.state_file)
        except Exception:
            self.lease.close()
            raise
        self.db.row_factory = sqlite3.Row
        self.db.executescript('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;\n            CREATE TABLE IF NOT EXISTS state(id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL);\n            CREATE TABLE IF NOT EXISTS messages(cursor INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, hash TEXT NOT NULL, body TEXT NOT NULL);\n            CREATE TABLE IF NOT EXISTS commands(id TEXT PRIMARY KEY, hash TEXT NOT NULL, operation_id TEXT NOT NULL, action TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL);')
        row = self.db.execute('SELECT value FROM state WHERE id=1').fetchone()
        self.s = json.loads(row['value']) if row else {'operationId': None, 'phase': 'IDLE', 'sequence': 0, 'fault': None}
        self.s['connection'] = 'disconnected'
        self.s.setdefault('journalId', str(uuid4()))
        self.s['gateState'] = 'unknown'
        self.last_heartbeat = None
        self.deadline = None
        self.retry_at, self.backoff = (0, 1)
        self.framer = Framer()
        self.heartbeats = deque(maxlen=1024)
        with self.db:
            self.db.execute("UPDATE commands SET status='unknown' WHERE status IN ('dispatching','sent')")
            if self.s['operationId']:
                self._fault('disconnected')
            self._save()

    def _save(self):
        self.db.execute('INSERT OR REPLACE INTO state VALUES(1,?)', (json.dumps(self.s),))

    def status(self):
        return {**self.s, 'mode': 'mock-only', 'protocolVersion': VERSION, 'cursor': self.db.execute('SELECT COALESCE(MAX(cursor),0) FROM messages').fetchone()[0], 'commands': [dict(r) for r in self.db.execute('SELECT id, action, status FROM commands WHERE operation_id=?', (self.s['operationId'],))]}

    def events(self, after):
        if type(after) is not int or after < 0:
            raise ValueError('Invalid cursor')
        rows = self.db.execute('SELECT cursor,body FROM messages WHERE cursor>? ORDER BY cursor LIMIT 100', (after,)).fetchall()
        return {'events': [{'cursor': r['cursor'], 'message': json.loads(r['body'])} for r in rows]}

    def _record(self, m):
        body = json.dumps(m, sort_keys=True, separators=(',', ':'), allow_nan=False)
        digest = hashlib.sha256(body.encode()).hexdigest()
        old = self.db.execute('SELECT cursor,hash FROM messages WHERE id=?', (m['messageId'],)).fetchone()
        if old:
            if old['hash'] != digest:
                raise ValueError('Conflicting message ID')
            return old['cursor']
        return self.db.execute('INSERT INTO messages(id,hash,body) VALUES(?,?,?)', (m['messageId'], digest, body)).lastrowid

    def _fault(self, reason):
        self.s.update(phase='ERROR', fault=reason, gateState='unknown')
        self.deadline = None
        self.db.execute("UPDATE commands SET status='unknown' WHERE status IN ('sent','dispatching')")
        if self.s['operationId']:
            self.s['sequence'] += 1
            self._record({'protocolVersion': VERSION, 'messageId': str(uuid4()), 'operationId': self.s['operationId'], 'eventType': 'device_error', 'timestamp': int(self.wall() * 1000), 'sequence': self.s['sequence'], 'payload': {'reason': 'disconnected' if reason == 'disconnected' else 'device_failure'}})
        self._save()
        log.warning('gateway_fault reason=%s operation=%s', reason, self.s['operationId'])

    def tick(self):
        now = self.clock()
        if self.s['connection'] == 'disconnected' and now >= self.retry_at:
            try:
                self.transport.open()
                self.s['connection'] = 'awaiting_heartbeat'
                self.last_heartbeat = now
                self.framer = Framer()
            except (OSError, RuntimeError):
                self.retry_at = now + self.backoff
                self.backoff = min(self.backoff * 2, self.config.reconnect_max)
        if self.s['connection'] != 'disconnected':
            try:
                for message in self.framer.feed(self.transport.poll()):
                    self.receive(message)
            except (OSError, RuntimeError, ValueError, UnicodeError):
                self.disconnect()
            if self.last_heartbeat is not None and now - self.last_heartbeat >= self.config.heartbeat_timeout:
                self.disconnect()
        if self.deadline is not None and now >= self.deadline:
            with self.db:
                self._fault('timeout')

    def disconnect(self):
        self.transport.close()
        with self.db:
            self.s['connection'] = 'disconnected'
            self._fault('disconnected')
        self.retry_at = self.clock() + self.backoff
        self.backoff = min(self.backoff * 2, self.config.reconnect_max)
        self.last_heartbeat = None

    def receive(self, raw):
        m = validate(raw)
        age = int(self.wall() * 1000) - m['timestamp']
        if age > 15000 or age < -2000:
            raise ValueError('Stale message timestamp')
        if m['eventType'] == 'heartbeat':
            if self.s['connection'] == 'disconnected':
                raise ValueError('Heartbeat without transport handshake')
            if m['messageId'] in self.heartbeats:
                return {'heartbeat': False, 'duplicate': True}
            self.heartbeats.append(m['messageId'])
            self.last_heartbeat = self.clock()
            self.backoff = 1
            with self.db:
                self.s['connection'] = 'connected'
                self._save()
            return {'heartbeat': True}
        existing = self.db.execute('SELECT id FROM messages WHERE id=?', (m['messageId'],)).fetchone()
        if existing:
            return {'cursor': self._record(m), 'duplicate': True}
        if self.s['connection'] != 'connected' or m['operationId'] != self.s['operationId'] or m['sequence'] <= self.s['sequence']:
            raise ValueError('Disconnected, stale or wrong operation')
        p, event, phase = (m['payload'], m['eventType'], self.s['phase'])
        target = None
        if event == 'bottle_detected' and phase == 'WAITING':
            target = 'DETECTED'
        elif event == 'measurement_received' and phase in ('DETECTED', 'INSPECTING'):
            target = 'INSPECTING'
        elif event == 'validation_accepted' and phase == 'INSPECTING':
            target = 'ELIGIBLE'
        elif event == 'validation_rejected' and phase in ('DETECTED', 'INSPECTING'):
            target = 'REJECTED'
        elif event == 'gate_open_confirmed' and phase == 'GATE_ACKNOWLEDGED':
            target = 'GATE_OPEN'
        elif event == 'deposit_confirmed' and phase == 'GATE_OPEN':
            target = 'DEPOSIT_CONFIRMED'
        elif event == 'bottle_removed' and phase == 'REJECTED':
            target = 'REMOVED'
        elif event in ('device_error', 'bin_full'):
            target = 'ERROR'
        elif event == 'command_ack':
            cmd = self.db.execute('SELECT * FROM commands WHERE id=?', (p['commandId'],)).fetchone()
            if not cmd or cmd['operation_id'] != m['operationId'] or cmd['status'] != 'sent' or (cmd['action'] != p['commandType']):
                raise ValueError('Uncorrelated ACK')
            if p['commandType'] == 'request_accept' and phase == 'ELIGIBLE':
                target = 'GATE_ACKNOWLEDGED'
            elif p['commandType'] == 'request_reset' and phase in ('ERROR', 'REMOVED', 'DEPOSIT_CONFIRMED'):
                target = phase
        elif event == 'reset_complete' and phase in ('ERROR', 'REMOVED', 'DEPOSIT_CONFIRMED'):
            cmd = self.db.execute('SELECT * FROM commands WHERE id=?', (p['commandId'],)).fetchone()
            if cmd and cmd['operation_id'] == m['operationId'] and (cmd['action'] == 'request_reset') and (cmd['status'] == 'acknowledged') and (json.loads(cmd['payload'])['recoveryId'] == p['recoveryId']):
                target = 'SAFE'
        if target is None:
            raise ValueError('Unsafe event transition')
        before = dict(self.s)
        try:
            with self.db:
                cursor = self._record(m)
                if event == 'command_ack':
                    self.db.execute("UPDATE commands SET status='acknowledged' WHERE id=?", (p['commandId'],))
                self.s.update(phase=target, sequence=m['sequence'])
                if event == 'gate_open_confirmed':
                    self.s['gateState'] = 'open'
                elif event == 'reset_complete':
                    self.s['gateState'] = 'closed'
                if target == 'ERROR':
                    self.s['fault'] = p.get('reason', 'bin_full')
                    self.s['gateState'] = 'unknown'
                    self.db.execute("UPDATE commands SET status='unknown' WHERE status='sent'")
                if target == 'SAFE':
                    self.s['fault'] = None
                # The closed, eligible bottle waits for the existing two-minute phone QR lease.
                # Heartbeat loss still faults independently; this never authorizes a motor.
                self.deadline = None if target in ('SAFE', 'ERROR') else self.clock() + (180 if target == 'ELIGIBLE' else self.config.operation_timeout)
                self._save()
        except Exception:
            self.s = before
            raise
        log.info('gateway_event type=%s id=%s operation=%s', event, m['messageId'], m['operationId'])
        return {'cursor': cursor, 'duplicate': False}

    def command(self, c):
        if not isinstance(c, dict) or set(c) != {'commandId', 'operationId', 'action', 'payload'} or (not uuid(c['commandId'])) or (not uuid(c['operationId'])) or (not isinstance(c['payload'], dict)):
            raise ValueError('Invalid command')
        action, p = (c['action'], c['payload'])
        if action not in ('begin_operation', 'release_operation', 'inhibit_operation', 'request_accept', 'request_reset'):
            raise ValueError('Unauthorized command type')
        fields = {'recoveryId'} if action == 'request_reset' else {'initialSequence', 'recoveryRequired'} if action == 'begin_operation' else set()
        if set(p) != fields or (action == 'request_reset' and (not uuid(p['recoveryId']))):
            raise ValueError('Invalid command payload')
        if action == 'begin_operation' and (type(p['initialSequence']) is not int or not 0 <= p['initialSequence'] < 2 ** 31 or type(p['recoveryRequired']) is not bool):
            raise ValueError('Invalid binding state')
        digest = hashlib.sha256(json.dumps(c, sort_keys=True).encode()).hexdigest()
        old = self.db.execute('SELECT hash,status FROM commands WHERE id=?', (c['commandId'],)).fetchone()
        if old:
            if old['hash'] != digest:
                raise ValueError('Conflicting command ID')
            return {'commandId': c['commandId'], 'status': old['status'], 'replayed': False}
        if self.s['connection'] != 'connected':
            raise ValueError('Connection not healthy')
        if action == 'begin_operation':
            if self.s['operationId'] is not None:
                raise ValueError('Concurrent operation prohibited')
        elif self.s['operationId'] != c['operationId']:
            raise ValueError('Wrong operation')
        if action == 'release_operation' and self.s['phase'] not in ('SAFE', 'WAITING'):
            raise ValueError('Unresolved operation cannot be released')
        if action == 'request_accept' and self.s['phase'] != 'ELIGIBLE':
            raise ValueError('Eligibility required')
        if action == 'request_reset' and self.s['phase'] not in ('ERROR', 'REMOVED', 'DEPOSIT_CONFIRMED'):
            raise ValueError('Recovery not permitted')
        if action != 'inhibit_operation' and self.db.execute("SELECT 1 FROM commands WHERE status IN ('sent','dispatching')").fetchone():
            raise ValueError('Command already outstanding')
        local = action in ('begin_operation', 'release_operation', 'inhibit_operation')
        with self.db:
            self.db.execute('INSERT INTO commands VALUES(?,?,?,?,?,?)', (c['commandId'], digest, c['operationId'], action, json.dumps(p), 'acknowledged' if local else 'dispatching'))
            if action == 'begin_operation':
                self.s.update(operationId=c['operationId'], phase='ERROR' if p['recoveryRequired'] else 'WAITING', sequence=p['initialSequence'], fault='recovery_required' if p['recoveryRequired'] else None)
            elif action == 'release_operation':
                self.s.update(operationId=None, phase='IDLE', sequence=0, fault=None)
            elif action == 'inhibit_operation':
                self._fault('device_failure')
            self._save()
        if not local:
            try:
                self.transport.write((json.dumps({'protocolVersion': VERSION, **c}) + '\n').encode())
                with self.db:
                    self.db.execute("UPDATE commands SET status='sent' WHERE id=?", (c['commandId'],))
                self.deadline = self.clock() + self.config.operation_timeout
            except (OSError, RuntimeError):
                self.disconnect()
        return {'commandId': c['commandId'], 'status': 'acknowledged' if local else self.db.execute('SELECT status FROM commands WHERE id=?', (c['commandId'],)).fetchone()[0], 'replayed': False}

    def close(self):
        try:
            self.transport.close()
            self.db.close()
        finally:
            self.lease.close()
