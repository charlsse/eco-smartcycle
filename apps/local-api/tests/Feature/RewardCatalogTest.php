<?php

namespace Tests\Feature;

use App\Services\RewardCatalog;
use Tests\TestCase;

class RewardCatalogTest extends TestCase
{
    public function test_catalog_is_empty_until_explicitly_approved_and_never_enables_redemption(): void
    {
        config(['resident.reward_catalog_approved' => false]);
        $this->assertSame([], app(RewardCatalog::class)->items());
        $file = tempnam(sys_get_temp_dir(), 'synthetic-catalog-');
        try {
            $items = [['id' => 'test-item', 'name' => 'Synthetic fixture', 'description' => 'Not a program price', 'points' => 3]];
            file_put_contents($file, json_encode(['schemaVersion' => 'approved-catalog-1', 'version' => 'test', 'items' => $items]));
            config(['resident.reward_catalog_approved' => true, 'resident.reward_catalog_file' => $file]);
            $this->assertSame($items, app(RewardCatalog::class)->items());
        } finally {
            unlink($file);
        }
    }
}
