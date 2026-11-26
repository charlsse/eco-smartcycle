<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;

class MockOutboxProcessor
{
    public function run(): int
    {
        if (config('central.enabled')) {
            throw new \RuntimeException('Use smartcycle:sync in central sync mode; legacy confirmation is disabled.');
        }
        $processed = 0;
        foreach (DB::table('sync_outbox')->where('status', 'pending')->pluck('id') as $id) {
            $processed += DB::transaction(function () use ($id) {
                DB::table('sync_outbox')->where('id', $id)->increment('attempts');
                $outbox = DB::table('sync_outbox')->where('id', $id)->first();
                if ($outbox->status !== 'pending') {
                    return 0;
                }
                $tx = DB::table('local_transactions')->where('id', $outbox->transaction_id)->first();
                $bottle = DB::table('bottle_submissions')->where('id', $tx->submission_id)->first();
                if ($tx->status !== 'pending_confirmation' || ! $bottle->physical_confirmed || $bottle->eligibility !== 'accepted' || $tx->proposed_points === null) {
                    throw new \RuntimeException('Invalid outbox transaction');
                }
                $result = app(MockCentralService::class)->confirm($tx);
                if ($result === null) {
                    return 0;
                }
                if (($result['source'] ?? null) !== 'mock-central' || ! is_bool($result['accepted'] ?? null) || ! is_string($result['receipt_id'] ?? null) || ! str_starts_with($result['receipt_id'], 'mock-') || ! is_int($result['points'] ?? null) || $result['points'] < 0) {
                    throw new \RuntimeException('Invalid central response');
                }
                $status = $result['accepted'] ? 'mock_confirmed' : 'mock_rejected';
                DB::table('local_transactions')->where('id', $tx->id)->update([
                    'status' => $status, 'sync_status' => $status, 'confirmed_points' => $result['accepted'] ? $result['points'] : null,
                    'central_receipt_id' => $result['receipt_id'], 'confirmation_source' => $result['source'], 'confirmed_at' => now(), 'updated_at' => now(),
                ]);
                DB::table('sync_outbox')->where('id', $id)->update(['status' => 'processed', 'processed_at' => now(), 'updated_at' => now()]);

                return 1;
            }, 3);
        }

        return $processed;
    }
}
