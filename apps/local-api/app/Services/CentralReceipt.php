<?php

namespace App\Services;

final readonly class CentralReceipt
{
    public function __construct(public string $id, public bool $accepted, public ?int $points) {}

    public static function parse(array $value, array $submission): self
    {
        $physical = ($submission['source'] ?? null) === 'usb-serial';
        $pointsValid = array_key_exists('confirmedPoints', $value) && (($physical && ($value['accepted'] ?? false) && $value['confirmedPoints'] === null)
            || (is_int($value['confirmedPoints']) && $value['confirmedPoints'] >= 0 && $value['confirmedPoints'] <= 1000000));
        if (count($value) !== 8 || ($value['schemaVersion'] ?? null) !== 'central-proposal-1' || ($value['source'] ?? null) !== ($physical ? 'central' : 'mock-central')
            || ($value['transactionId'] ?? null) !== $submission['transactionId'] || ($value['deviceId'] ?? null) !== $submission['deviceId']
            || ($value['residentRef'] ?? null) !== $submission['residentRef'] || ! is_bool($value['accepted'] ?? null)
            || ! $pointsValid
            || (! $value['accepted'] && $value['confirmedPoints'] !== 0) || ! is_string($value['receiptId'] ?? null)
            || ! preg_match($physical ? '/\Ausb-[a-f0-9]{64}\z/' : '/\Amock-[a-f0-9]{64}\z/', $value['receiptId'])) {
            throw new CentralFailure('invalid_receipt', false, 502);
        }

        return new self($value['receiptId'], $value['accepted'], $value['confirmedPoints']);
    }
}
