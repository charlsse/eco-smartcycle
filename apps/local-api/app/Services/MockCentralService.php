<?php

namespace App\Services;

/** In-process authoritative mock only. No actual central backend or remote network exists. */
class MockCentralService
{
    public function identify(string $qr): ?array
    {
        return $qr === 'DEMO-001' ? ['resident_ref' => 'mock:DEMO-001', 'first_name' => 'Demo'] : null;
    }

    public function confirm(object $transaction): ?array
    {
        $mode = config('kiosk.mock_central_mode');
        if ($mode === 'pending') {
            return null;
        }
        if (! in_array($mode, ['confirm', 'reject'], true)) {
            throw new \RuntimeException('Invalid mock central mode');
        }

        return ['source' => 'mock-central', 'receipt_id' => 'mock-'.hash('sha256', $transaction->id),
            'accepted' => $mode === 'confirm', 'points' => $mode === 'confirm' ? $transaction->proposed_points : 0];
    }
}
