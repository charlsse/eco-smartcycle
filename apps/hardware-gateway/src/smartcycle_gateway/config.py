"""Typed configuration; selecting a real transport cannot activate hardware."""
from dataclasses import dataclass
import math
import os
from collections.abc import Mapping

@dataclass(frozen=True)
class Config:
    transport: str = 'mock'
    log_level: str = 'INFO'
    poll_seconds: float = 1.0
    host: str = '127.0.0.1'
    listen_port: int = 8765
    device_port: str = ''
    baud_rate: int = 115200
    token_file: str = ''
    state_file: str = 'gateway.sqlite'
    heartbeat_timeout: float = 5.0
    operation_timeout: float = 30.0
    reconnect_max: float = 8.0
    mock_injection: bool = False

    def __post_init__(self):
        if self.transport != 'mock':
            raise ValueError('Real serial transport is locked pending physical verification and explicit approval')
        if self.host != '127.0.0.1':
            raise ValueError('Gateway must bind IPv4 loopback only')
        if self.log_level not in {'DEBUG', 'INFO', 'WARNING', 'ERROR', 'CRITICAL'}:
            raise ValueError('Invalid gateway log level')
        for value, low, high in [(self.poll_seconds, 0.1, 2), (self.heartbeat_timeout, 3, 60), (self.operation_timeout, 5, 300), (self.reconnect_max, 1, 60)]:
            if not math.isfinite(value) or not low <= value <= high:
                raise ValueError('Invalid gateway timing configuration')
        if not 1024 <= self.listen_port <= 65535 or not 1200 <= self.baud_rate <= 4000000:
            raise ValueError('Invalid port or candidate baud rate')

    @classmethod
    def from_env(cls, environ: Mapping[str, str] | None=None):
        e = os.environ if environ is None else environ
        return cls(transport=e.get('SMARTCYCLE_GATEWAY_TRANSPORT', 'mock'), log_level=e.get('SMARTCYCLE_GATEWAY_LOG_LEVEL', 'INFO').upper(), poll_seconds=float(e.get('SMARTCYCLE_GATEWAY_POLL_SECONDS', '1')), host=e.get('SMARTCYCLE_GATEWAY_HOST', '127.0.0.1'), listen_port=int(e.get('SMARTCYCLE_GATEWAY_PORT', '8765')), device_port=e.get('SMARTCYCLE_DEVICE_PORT', ''), baud_rate=int(e.get('SMARTCYCLE_BAUD_RATE', '115200')), token_file=e.get('SMARTCYCLE_GATEWAY_TOKEN_FILE', ''), state_file=e.get('SMARTCYCLE_GATEWAY_STATE_FILE', 'gateway.sqlite'), heartbeat_timeout=float(e.get('SMARTCYCLE_HEARTBEAT_TIMEOUT', '5')), operation_timeout=float(e.get('SMARTCYCLE_OPERATION_TIMEOUT', '30')), reconnect_max=float(e.get('SMARTCYCLE_RECONNECT_MAX', '8')), mock_injection=e.get('SMARTCYCLE_MOCK_INJECTION', 'false') == 'true')
