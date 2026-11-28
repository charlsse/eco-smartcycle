<?php

namespace App\Services;

/** Read-only foundation: redemption stays closed until debit/fulfillment policy exists. */
final class RewardCatalog
{
    public function items(): array
    {
        if (! config('resident.reward_catalog_approved')) {
            return [];
        }
        $path = config('resident.reward_catalog_file');
        abort_unless(is_string($path) && is_file($path), 503, 'Approved reward catalog is unavailable.');
        $catalog = json_decode(file_get_contents($path), true, 32, JSON_THROW_ON_ERROR);
        abort_unless(($catalog['schemaVersion'] ?? null) === 'approved-catalog-1' && is_string($catalog['version'] ?? null) && is_array($catalog['items'] ?? null), 503, 'Invalid reward catalog.');
        $ids = [];
        foreach ($catalog['items'] as $item) {
            abort_unless(is_array($item) && count($item) === 4 && is_string($item['id'] ?? null) && preg_match('/\A[a-zA-Z0-9-]{1,64}\z/', $item['id']) && ! isset($ids[$item['id']]) && is_string($item['name'] ?? null) && strlen($item['name']) <= 120 && is_string($item['description'] ?? null) && strlen($item['description']) <= 1000 && is_int($item['points'] ?? null) && $item['points'] > 0, 503, 'Invalid reward catalog item.');
            $ids[$item['id']] = true;
        }

        return $catalog['items'];
    }
}
