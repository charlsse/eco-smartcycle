"""Transport boundary. Real port opening and motor writes are deliberately absent."""
from typing import Protocol
from uuid import uuid4
import time
from .protocol import VERSION, encode

class Transport(Protocol):

    def open(self) -> None:
        ...

    def poll(self) -> bytes:
        ...

    def write(self, data: bytes) -> None:
        ...

    def close(self) -> None:
        ...

class SerialTransport:

    def __init__(self, device_port: str, baud_rate: int):
        self.device_port, self.baud_rate = (device_port, baud_rate)

    def open(self):
        raise RuntimeError('Serial activation locked: wiring, sensors, firmware and testing approval unverified')

    def poll(self):
        raise RuntimeError('Serial activation locked')

    def write(self, data):
        raise RuntimeError('Serial activation locked')

    def close(self):
        pass

class MockTransport:

    def __init__(self):
        self.is_open = False
        self.heartbeat_enabled = True
        self.writes = []

    def open(self):
        self.is_open = True

    def poll(self):
        if not self.is_open:
            raise RuntimeError('Transport is not open')
        if not self.heartbeat_enabled:
            return b''
        return encode({'protocolVersion': VERSION, 'messageId': str(uuid4()), 'operationId': None, 'eventType': 'heartbeat', 'timestamp': int(time.time() * 1000), 'sequence': 0, 'payload': {}})

    def write(self, data):
        if not self.is_open:
            raise RuntimeError('Transport is not open')
        self.writes.append(data)

    def close(self):
        self.is_open = False
