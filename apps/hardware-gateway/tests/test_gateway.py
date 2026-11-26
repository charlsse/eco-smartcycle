import pytest

from smartcycle_gateway.config import Config
from smartcycle_gateway.service import run
from smartcycle_gateway.transport import MockTransport


def test_mock_runs_once_and_closes(caplog):
    adapter = MockTransport()
    with caplog.at_level("INFO"):
        run(Config(), once=True, transport=adapter)
    assert not adapter.is_open
    assert "mock-only; no hardware connected" in caplog.text


@pytest.mark.parametrize("values", [
    {"SMARTCYCLE_GATEWAY_TRANSPORT": "serial"},
    {"SMARTCYCLE_GATEWAY_POLL_SECONDS": "0"},
    {"SMARTCYCLE_GATEWAY_POLL_SECONDS": "nan"},
    {"SMARTCYCLE_GATEWAY_POLL_SECONDS": "inf"},
    {"SMARTCYCLE_GATEWAY_LOG_LEVEL": "invalid"},
])
def test_rejects_invalid_or_real_transport_config(values):
    with pytest.raises(ValueError):
        Config.from_env(values)


def test_closes_transport_after_poll_error():
    class BrokenMock(MockTransport):
        def poll(self):
            raise RuntimeError("mock failure")

    adapter = BrokenMock()
    with pytest.raises(RuntimeError, match="mock failure"):
        run(Config(), once=True, transport=adapter)
    assert not adapter.is_open


def test_poll_requires_open_transport():
    with pytest.raises(RuntimeError, match="not open"):
        MockTransport().poll()
