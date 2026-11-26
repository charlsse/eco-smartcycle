<?php

namespace App\Services;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class CentralSyncWorker
{
    public function __construct(private CentralClient $client) {}

    public function connectivity(string $device, string $status, ?string $error = null): void
    {
        DB::table('central_connectivity')->updateOrInsert(['device_id' => $device], ['status' => $status, 'error_code' => $error, 'checked_at' => now()]);
    }

    public function status(string $device): array
    {
        $s = DB::table('central_connectivity')->where('device_id', $device)->first();

        return ['source' => 'mock-central', 'status' => ! config('central.enabled') ? 'disabled' : (! $s || Carbon::parse($s->checked_at)->lt(now()->subSeconds(15)) ? 'unknown' : $s->status), 'errorCode' => $s?->error_code];
    }

    private function payload(object $tx, string $device): array
    {
        $b = DB::table('bottle_submissions')->where('id', $tx->submission_id)->first();
        $s = DB::table('kiosk_sessions')->where('id', $b->session_id)->first();
        $m = DB::table('sensor_measurements')->where('id', $tx->measurement_id)->first();
        $e = DB::table('operation_events')->where('id', $tx->event_correlation_id)->first();
        if ($s->device_id !== $device || ! $b->physical_confirmed || $b->eligibility !== 'accepted' || $e->type !== 'deposit_confirmed' || $tx->status !== 'pending_confirmation') {
            throw new CentralFailure('invalid_local_transaction', false, 422);
        }

        $physical = (json_decode($m->measurement_data, true)['source'] ?? null) === 'usb-serial';

        return ['schemaVersion' => 'central-proposal-1', 'source' => $physical ? 'usb-serial' : 'mock-kiosk', 'transactionId' => $tx->id, 'deviceId' => $device, 'sessionId' => $s->id, 'operationId' => $b->id, 'residentRef' => $s->resident_ref, 'eventId' => $e->id, 'weightGrams' => $m->weight_grams, 'eligibility' => 'accepted', 'physicalConfirmed' => true, 'occurredAt' => $e->occurred_ms];
    }

    public function run(string $device): int
    {
        if (! config('central.enabled') || ! DB::table('devices')->where('id', $device)->where('enabled', true)->exists()) {
            throw new CentralFailure('central_disabled', false);
        }
        try {
            $this->client->ready($device);
            $this->connectivity($device, 'online');
        } catch (CentralFailure $e) {
            $this->connectivity($device, $e->retryable ? 'offline' : 'error', $e->reason);
        }
        $ids = DB::table('sync_outbox as o')->join('local_transactions as t', 't.id', '=', 'o.transaction_id')->join('bottle_submissions as b', 'b.id', '=', 't.submission_id')->join('kiosk_sessions as s', 's.id', '=', 'b.session_id')->where('s.device_id', $device)->whereIn('o.status', ['pending', 'processing'])->where(fn ($q) => $q->whereNull('o.next_attempt_at')->orWhere('o.next_attempt_at', '<=', now()))->where(fn ($q) => $q->whereNull('o.lease_until')->orWhere('o.lease_until', '<=', now()))->orderBy('o.created_at')->limit(50)->pluck('o.id');
        $done = 0;
        foreach ($ids as $id) {
            $lease = (string) Str::uuid();
            $claimed = DB::table('sync_outbox')->where('id', $id)->whereIn('status', ['pending', 'processing'])->where(fn ($q) => $q->whereNull('next_attempt_at')->orWhere('next_attempt_at', '<=', now()))->where(fn ($q) => $q->whereNull('lease_until')->orWhere('lease_until', '<=', now()))->update(['status' => 'processing', 'lease_token' => $lease, 'lease_until' => now()->addSeconds(30), 'updated_at' => now()]);
            if (! $claimed) {
                continue;
            }
            try {
                $body = DB::transaction(function () use ($id, $device) {
                    $o = DB::table('sync_outbox')->where('id', $id)->first();
                    $tx = DB::table('local_transactions')->where('id', $o->transaction_id)->first();
                    $validated = $this->payload($tx, $device);
                    $body = $o->payload_frozen ? json_decode($o->payload, true, flags: JSON_THROW_ON_ERROR) : $validated;
                    if ($body != $validated) {
                        throw new CentralFailure('local_payload_conflict', false, 409);
                    }
                    DB::table('sync_outbox')->where('id', $id)->update(['payload' => json_encode($body), 'payload_frozen' => true, 'attempts' => $o->attempts + 1]);

                    return $body;
                });
                // No local database write lock is held across a remote request.
                $receipt = $this->client->submit($device, $body);
                $done += DB::transaction(function () use ($id, $lease, $receipt, $body) {
                    $o = DB::table('sync_outbox')->where('id', $id)->first();
                    if ($o->lease_token !== $lease || $o->status !== 'processing') {
                        return 0;
                    }
                    $physical = $body['source'] === 'usb-serial';
                    $status = $physical ? ($receipt->accepted ? ($receipt->points === null ? 'recorded' : 'confirmed') : 'rejected') : ($receipt->accepted ? 'mock_confirmed' : 'mock_rejected');
                    DB::table('local_transactions')->where('id', $body['transactionId'])->update(['status' => $status, 'sync_status' => $status, 'sync_error' => null, 'confirmed_points' => $receipt->accepted ? $receipt->points : null, 'central_receipt_id' => $receipt->id, 'confirmation_source' => $physical ? 'central' : 'mock-central', 'confirmed_at' => $receipt->accepted ? now() : null, 'updated_at' => now()]);
                    DB::table('sync_outbox')->where('id', $id)->update(['status' => 'processed', 'processed_at' => now(), 'lease_token' => null, 'lease_until' => null, 'last_error' => null, 'next_attempt_at' => null, 'updated_at' => now()]);

                    return 1;
                });
                $this->connectivity($device, 'online');
            } catch (CentralFailure $e) {
                $this->failed($id, $lease, $device, $e);
            } catch (\Throwable $e) {
                $this->failed($id, $lease, $device, new CentralFailure('local_reconciliation_required', false));
                report($e);
            }
        }

        return $done;
    }

    private function failed(string $id, string $lease, string $device, CentralFailure $e): void
    {
        DB::transaction(function () use ($id, $lease, $e) {
            $o = DB::table('sync_outbox')->where('id', $id)->first();
            if ($o->lease_token !== $lease) {
                return;
            }
            $retry = $e->retryable && $o->attempts < config('central.max_attempts');
            $delay = min(config('central.backoff_max_seconds'), 5 * (2 ** min(10, max(0, $o->attempts - 1))));
            DB::table('sync_outbox')->where('id', $id)->update(['status' => $retry ? 'pending' : 'blocked', 'last_error' => $e->reason, 'lease_token' => null, 'lease_until' => null, 'next_attempt_at' => $retry ? now()->addSeconds($delay) : null, 'updated_at' => now()]);
            DB::table('local_transactions')->where('id', $o->transaction_id)->update(['sync_status' => $retry ? 'retrying' : 'blocked', 'sync_error' => $e->reason, 'updated_at' => now()]);
        });
        $this->connectivity($device, match ($e->reason) {
            'central_pending' => 'online', 'central_offline' => 'offline', default => 'error'
        }, $e->reason);
    }
}
