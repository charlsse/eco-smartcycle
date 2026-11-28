<?php

namespace App\Services;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class GatewayBridge
{
    public function __construct(private GatewayClient $client, private KioskOperations $operations, private GatewayProtocol $protocol) {}

    private function active(string $device): ?object
    {
        return DB::table('kiosk_sessions')->where('active_device_id', $device)->first();
    }

    public function failure(string $device): void
    {
        DB::transaction(function () use ($device) {
            DB::table('devices')->where('id', $device)->update(['updated_at' => now()]);
            if ($s = $this->active($device)) {
                $this->operations->patch($s->active_operation_id, ['state' => 'ERROR', 'failure' => 'disconnected', 'connected' => false, 'gate_state' => 'unknown', 'deadline_ms' => null, 'recovery_id' => null]);
            }
            DB::table('gateway_links')->where('device_id', $device)->update(['connection' => 'disconnected', 'last_error' => 'gateway_unavailable', 'updated_at' => now()]);
            DB::table('gateway_commands')->where('device_id', $device)->whereIn('status', ['dispatching', 'sent'])->update(['status' => 'unknown', 'updated_at' => now()]);
        });
    }

    public function poll(string $device): int
    {
        return Cache::lock('hardware:'.$device, 30)->block(5, fn () => $this->pollLocked($device));
    }

    private function pollLocked(string $device): int
    {
        abort_unless(config('gateway.enabled'), 403, 'Gateway disabled.');
        try {
            $status = $this->client->request('/v1/status');
            if (($status['mode'] ?? null) !== (SerialEvidence::enabled() ? 'usb-serial-1' : 'mock-only') || ($status['protocolVersion'] ?? null) !== (SerialEvidence::enabled() ? 'esp32-usb-events-1' : 'esp32-proposal-1') || ! Str::isUuid($status['journalId'] ?? '') || ! is_int($status['cursor'] ?? null)) {
                throw new \RuntimeException('Unsupported gateway status');
            }
            $link = DB::table('gateway_links')->where('device_id', $device)->first();
            if (! $link) {
                DB::table('gateway_links')->insertOrIgnore(['device_id' => $device, 'journal_id' => $status['journalId'], 'cursor' => 0, 'created_at' => now(), 'updated_at' => now()]);
                $link = DB::table('gateway_links')->where('device_id', $device)->first();
            }
            if ($link->journal_id !== $status['journalId'] || $status['cursor'] < $link->cursor) {
                throw new \RuntimeException('Gateway journal changed or rewound');
            }
            if (($status['connection'] ?? null) !== 'connected') {
                $this->failure($device);

                return 0;
            }
            DB::table('gateway_links')->where('device_id', $device)->update(['connection' => 'connected', 'last_seen_at' => now(), 'updated_at' => now()]);
            $session = $this->active($device);
            // Binding/releasing operation metadata never actuates hardware. Motor proposals are CLI-only below.
            if (($status['operationId'] ?? null) && (! $session || $session->active_operation_id !== $status['operationId'])) {
                if (! in_array($status['phase'], ['SAFE', 'WAITING'])) {
                    throw new \RuntimeException('Unresolved foreign operation');
                }
                $this->client->request('/v1/commands', ['commandId' => (string) Str::uuid(), 'operationId' => $status['operationId'], 'action' => 'release_operation', 'payload' => (object) []]);
                $status['operationId'] = null;
            }
            if ($session && ! $status['operationId']) {
                $op = $this->operations->operation($session->active_operation_id, $device);
                $this->client->request('/v1/commands', ['commandId' => (string) Str::uuid(), 'operationId' => $op->id, 'action' => 'begin_operation', 'payload' => ['initialSequence' => $op->last_sequence, 'recoveryRequired' => $op->state !== 'WAITING']]);
            } elseif ($session) {
                $op = $this->operations->operation($session->active_operation_id, $device);
                if ($op->state === 'ERROR' && ! in_array($status['phase'], ['ERROR', 'SAFE'])) {
                    $this->client->request('/v1/commands', ['commandId' => (string) Str::uuid(), 'operationId' => $op->id, 'action' => 'inhibit_operation', 'payload' => (object) []]);
                }
            }
            if ($session && SerialEvidence::enabled() && $session->resident_ref !== 'unidentified' && $session->status === 'active') {
                $lease = app(SerialEvidence::class)->authorized($session);
                $this->client->request('/v1/commands', ['commandId' => (string) Str::uuid(), 'operationId' => $session->active_operation_id, 'action' => 'authorize_session', 'payload' => ['authorizedUntil' => $lease]]);
            }
            if ($session) {
                $this->operations->patch($session->active_operation_id, ['connected' => true]);
                if ($session->resident_ref === 'unidentified' && ! SerialEvidence::enabled()) {
                    $op = $this->operations->operation($session->active_operation_id, $device);
                    if ($op->state === 'WAITING' && $op->gate_state === 'unknown') {
                        $bound = $this->client->request('/v1/status');
                        if (($bound['operationId'] ?? null) === $op->id && ($bound['gateState'] ?? null) === 'closed') {
                            $this->operations->patch($op->id, ['gate_state' => 'closed']);
                        } else {
                            $this->operations->patch($op->id, ['state' => 'ERROR', 'failure' => 'device_failure', 'gate_state' => 'unknown']);
                        }
                    }
                }
            }
            $page = $this->client->request('/v1/events?after='.$link->cursor);
            if (! is_array($page['events'] ?? null) || count($page['events']) > 100) {
                throw new \RuntimeException('Invalid gateway page');
            }
            $count = 0;
            foreach ($page['events'] as $entry) {
                $this->ingest($device, $entry);
                $count++;
            }
            DB::table('gateway_links')->where('device_id', $device)->update(['connection' => 'connected', 'last_seen_at' => now(), 'updated_at' => now()]);

            return $count;
        } catch (\Throwable $e) {
            $this->failure($device);
            Log::warning('gateway_poll_failed', ['device_id' => $device, 'exception_type' => get_class($e)]);
            throw new \RuntimeException('Gateway unavailable or journal requires reconciliation. No commands replayed.');
        }
    }

    private function ingest(string $device, array $entry): void
    {
        $m = $entry['message'] ?? null;
        $cursor = $entry['cursor'] ?? null;
        if (! is_array($m) || ! is_int($cursor) || ! Str::isUuid($m['messageId'] ?? '') || ! Str::isUuid($m['operationId'] ?? '')) {
            throw new \RuntimeException('Invalid journal entry');
        }
        DB::transaction(function () use ($device, $m, $cursor) {
            DB::table('devices')->where('id', $device)->update(['updated_at' => now()]);
            $link = DB::table('gateway_links')->where('device_id', $device)->first();
            if ($cursor <= $link->cursor) {
                return;
            }
            if ($cursor !== $link->cursor + 1) {
                throw new \RuntimeException('Journal gap');
            }
            $outcome = 'applied';
            try {
                DB::transaction(function () use ($device, $m) {
                    $op = $this->operations->operation($m['operationId'], $device);
                    $event = $this->protocol->event($m, $op->session_id);
                    abort_unless($m['sequence'] > $op->last_sequence && $m['timestamp'] >= $op->started_ms && $m['timestamp'] >= $this->operations->ms() - 15000 && $m['timestamp'] <= $this->operations->ms() + 2000, 409, 'Stale gateway event.');
                    if (in_array($m['eventType'], ['command_ack', 'reset_complete'])) {
                        $cmd = DB::table('gateway_commands')->where('id', $m['payload']['commandId'])->where('device_id', $device)->where('submission_id', $op->id)->first();
                        abort_unless($cmd, 409, 'Uncorrelated gateway command');
                        if ($m['eventType'] === 'command_ack') {
                            abort_unless($cmd->action === $m['payload']['commandType'] && $cmd->status === 'sent', 409, 'Unexpected acknowledgment');
                            DB::table('gateway_commands')->where('id', $cmd->id)->update(['status' => 'acknowledged', 'updated_at' => now()]);
                        } else {
                            abort_unless($cmd->action === 'request_reset' && $cmd->status === 'acknowledged', 409, 'Reset acknowledgment required');
                        }
                    }
                    if ($event) {
                        $this->operations->event($event, $device);
                    } else {
                        $this->operations->patch($op->id, ['last_sequence' => $m['sequence']]);
                    }
                    if ($m['eventType'] === 'device_error') {
                        DB::table('gateway_commands')->where('device_id', $device)->whereIn('status', ['sent', 'dispatching'])->update(['status' => 'unknown', 'updated_at' => now()]);
                    }
                });
            } catch (ValidationException|HttpExceptionInterface $e) {
                $outcome = 'rejected';
                DB::table('gateway_commands')->where('device_id', $device)->whereIn('status', ['sent', 'dispatching'])->update(['status' => 'unknown', 'updated_at' => now()]);
                if ($s = $this->active($device)) {
                    $this->operations->patch($s->active_operation_id, ['state' => 'ERROR', 'failure' => 'device_failure', 'gate_state' => 'unknown', 'deadline_ms' => null, 'recovery_id' => null]);
                }
                Log::warning('gateway_event_rejected', ['message_id' => $m['messageId'], 'device_id' => $device]);
            }
            DB::table('gateway_receipts')->insert(['message_id' => $m['messageId'], 'device_id' => $device, 'cursor' => $cursor, 'operation_id' => $m['operationId'], 'payload_hash' => hash('sha256', json_encode($m)), 'payload' => json_encode($m), 'status' => $outcome, 'created_at' => now(), 'updated_at' => now()]);
            DB::table('gateway_links')->where('device_id', $device)->update(['cursor' => $cursor, 'last_error' => $outcome === 'rejected' ? 'event_rejected' : null, 'updated_at' => now()]);
        }, 3);
    }

    public function command(string $device, string $action): array
    {
        abort_if(SerialEvidence::enabled(), 403, 'Servo and gate recovery are not commissioned.');
        abort_unless(in_array($action, ['request_accept', 'request_reset']), 422, 'Unsupported command.');
        $this->poll($device);
        $command = DB::transaction(function () use ($device, $action) {
            DB::table('devices')->where('id', $device)->update(['updated_at' => now()]);
            $session = $this->active($device) ?? abort(409, 'No active session');
            $op = $this->operations->operation($session->active_operation_id, $device);
            abort_unless($op->connected, 409, 'Gateway is disconnected');
            abort_if(DB::table('gateway_commands')->where('submission_id', $op->id)->whereIn('status', ['sent', 'dispatching'])->exists(), 409, 'Command outstanding; reconcile before issuing another');
            $payload = [];
            if ($action === 'request_accept') {
                abort_if($session->resident_ref === 'unidentified', 403, 'Resident authentication is required.');
                abort_unless($op->state === 'ELIGIBLE' && $session->status === 'active', 409, 'Eligible active operation required');
                abort_if(DB::table('gateway_commands')->where('submission_id', $op->id)->where('action', $action)->exists(), 409, 'Acceptance command may not be replayed');
            } else {
                abort_if($op->recovery_id, 409, 'Recovery already pending');
                $snapshot = $this->operations->recovery($op->id, $device);
                $payload = ['recoveryId' => $snapshot['bottle']['recoveryId']];
            }
            $id = (string) Str::uuid();
            DB::table('gateway_commands')->insert(['id' => $id, 'device_id' => $device, 'submission_id' => $op->id, 'action' => $action, 'payload' => json_encode($payload), 'status' => 'dispatching', 'created_at' => now(), 'updated_at' => now()]);

            return ['commandId' => $id, 'operationId' => $op->id, 'action' => $action, 'payload' => $payload ?: (object) []];
        }, 3);
        try {
            $result = $this->client->request('/v1/commands', $command);
            if (($result['commandId'] ?? null) !== $command['commandId'] || ($result['status'] ?? null) !== 'sent') {
                throw new \RuntimeException('Unknown command outcome');
            }
            DB::table('gateway_commands')->where('id', $command['commandId'])->update(['status' => 'sent', 'updated_at' => now()]);

            return [...$result, 'recoveryId' => $action === 'request_reset' ? $command['payload']['recoveryId'] : null];
        } catch (\Throwable $e) {
            $this->failure($device);
            throw new \RuntimeException('Command outcome is unknown. Do not resend; inspect and recover explicitly.');
        }
    }
}
