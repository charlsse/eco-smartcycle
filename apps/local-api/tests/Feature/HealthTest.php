<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use RuntimeException;
use Tests\TestCase;

class HealthTest extends TestCase
{
    public function test_health_connects_to_sqlite_and_matches_shared_contract(): void
    {
        $this->assertSame('sqlite', DB::connection()->getDriverName());
        $response = $this->getJson('/api/health')->assertOk()->assertExactJson([
            'schemaVersion' => '1',
            'service' => 'smartcycle-local-api',
            'status' => 'ok',
            'database' => 'connected',
        ]);
        $schema = json_decode(file_get_contents(base_path('../../packages/contracts/schemas/v1/health.schema.json')), true, flags: JSON_THROW_ON_ERROR);
        $this->assertEqualsCanonicalizing($schema['required'], array_keys($response->json()));
        foreach ($schema['properties'] as $key => $rule) {
            if (isset($rule['const'])) {
                $this->assertSame($rule['const'], $response->json($key));
            } else {
                $this->assertContains($response->json($key), $rule['enum']);
            }
        }
        $this->assertStringContainsString('no-store', $response->headers->get('Cache-Control'));
    }

    public function test_database_failure_returns_safe_degraded_response_and_logs(): void
    {
        DB::shouldReceive('connection')->once()->andThrow(new RuntimeException('sensitive database path'));
        Log::shouldReceive('warning')->once()->with('Local health check: database unavailable');
        $this->getJson('/api/health')->assertStatus(503)->assertExactJson([
            'schemaVersion' => '1',
            'service' => 'smartcycle-local-api',
            'status' => 'degraded',
            'database' => 'unavailable',
        ]);
    }

    public function test_intended_origin_can_read_health(): void
    {
        $this->withHeader('Origin', 'http://127.0.0.1:5173')->getJson('/api/health')
            ->assertOk()->assertHeader('Access-Control-Allow-Origin', 'http://127.0.0.1:5173')
            ->assertHeaderMissing('Access-Control-Allow-Credentials');
    }

    public function test_other_origin_does_not_receive_cors_permission(): void
    {
        $this->withHeader('Origin', 'https://untrusted.example')->getJson('/api/health')
            ->assertOk()->assertHeader('Access-Control-Allow-Origin', 'http://127.0.0.1:5173');
    }

    public function test_preflight_only_advertises_read_methods(): void
    {
        $response = $this->withHeaders([
            'Origin' => 'http://127.0.0.1:5173',
            'Access-Control-Request-Method' => 'GET',
        ])->options('/api/health')->assertSuccessful();
        $response->assertHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    }

    public function test_health_has_no_write_method(): void
    {
        $this->postJson('/api/health')->assertStatus(405);
    }
}
