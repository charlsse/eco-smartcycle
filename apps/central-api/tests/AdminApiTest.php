<?php

use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Testing\TestCase;
use Illuminate\Support\Facades\Hash;

class AdminApiTest extends TestCase
{
    private PDO $db;

    public function createApplication()
    {
        $app = require __DIR__.'/../bootstrap.php';
        $app->make(Kernel::class)->bootstrap();

        return $app;
    }

    protected function setUp(): void
    {
        parent::setUp();
        $path = tempnam(sys_get_temp_dir(), 'admin-test-');
        $this->db = new PDO('sqlite:'.$path);
        $this->db->exec(file_get_contents(__DIR__.'/../schema.sql').file_get_contents(__DIR__.'/../mobile-schema.sql').file_get_contents(__DIR__.'/../admin-schema.sql'));
        config(['resident.enabled' => true, 'resident.database' => $path, 'session.driver' => 'array', 'cache.default' => 'array']);
        $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1']);
        $this->withHeader('Origin', 'http://127.0.0.1:8002');
        $this->db->prepare('INSERT INTO administrators VALUES(?,?,?,?,?)')->execute(['admin-1', 'admin@example.test', Hash::make('Strong private password 123'), 1, gmdate('c')]);
        $this->db->prepare('INSERT INTO residents(id,name,email,password,status,created_at,mobile,mobile_verified_at) VALUES(?,?,?,?,?,?,?,?)')->execute(['resident-1', 'Community Resident', 'resident@example.test', 'hidden-hash', 'pending', gmdate('c'), '09170000001', gmdate('c')]);
        $this->db->exec("INSERT INTO devices VALUES('device-1','private-device-hash',1)");
    }

    public function test_hosted_admin_requires_explicit_origin_https_and_admin_authentication(): void
    {
        config(['resident.capstone_hosting' => true, 'resident.hosted_admin_enabled' => true, 'resident.origin' => 'https://portal.example.org']);
        $this->withServerVariables(['REMOTE_ADDR' => '10.1.2.3']);
        $this->getJson('https://portal.example.org/admin-api/data')->assertUnauthorized();
        $this->getJson('https://other.example.org/admin-api/data')->assertForbidden();
        $this->getJson('http://portal.example.org/admin-api/data')->assertForbidden();
        $this->signIn();
        $this->getJson('https://portal.example.org/admin-api/data?tab=residents')->assertOk();
        config(['resident.hosted_admin_enabled' => false]);
        $this->getJson('https://portal.example.org/admin-api/data')->assertForbidden();
    }

    private function signIn(): void
    {
        $this->withSession(['admin_id' => 'admin-1', 'admin_expires' => time() + 3600]);
    }

    public function test_maintenance_requires_administrator_and_local_access(): void
    {
        $this->getJson('/admin-api/maintenance')->assertUnauthorized();
        $this->signIn();
        $this->withServerVariables(['REMOTE_ADDR' => '10.1.2.3']);
        $this->getJson('http://127.0.0.1:8002/admin-api/maintenance')->assertForbidden();
    }

    public function test_admin_login_and_resident_sessions_are_separate(): void
    {
        $this->withSession(['resident_id' => 'resident-1'])->getJson('/admin-api/data')->assertUnauthorized();
        $this->postJson('/admin-api/login', ['email' => 'admin@example.test', 'password' => 'wrong'])->assertStatus(422);
        $this->postJson('/admin-api/login', ['email' => 'admin@example.test', 'password' => 'Strong private password 123'])->assertOk()->assertJsonPath('admin.email', 'admin@example.test');
        $this->getJson('/admin-api/data?tab=residents')->assertOk()->assertJsonMissing(['password' => 'hidden-hash']);
        $this->postJson('/admin-api/logout')->assertOk();
        $this->getJson('/admin-api/data')->assertUnauthorized();
    }

    public function test_approval_suspension_and_device_disable_are_audited_and_cancel_links(): void
    {
        $this->signIn();
        $this->db->exec("INSERT INTO links(id,device_id,session_id,token_hash,resident_id,status,expires_at) VALUES('link-1','device-1','session-1','secret-hash','resident-1','active',9999999999)");
        $this->patchJson('/admin-api/residents/resident-1', ['status' => 'active', 'reason' => 'Reviewed registration'])->assertOk();
        $this->assertSame('active', $this->db->query('SELECT status FROM residents')->fetchColumn());
        $this->patchJson('/admin-api/residents/resident-1', ['status' => 'suspended', 'reason' => 'Account review required'])->assertOk();
        $this->assertSame('cancelled', $this->db->query('SELECT status FROM links')->fetchColumn());
        $this->patchJson('/admin-api/devices/device-1', ['enabled' => false, 'reason' => 'Machine maintenance'])->assertOk();
        $this->assertEquals(0, $this->db->query('SELECT enabled FROM devices')->fetchColumn());
        $this->assertEquals(3, $this->db->query("SELECT COUNT(*) FROM audit WHERE action LIKE 'admin_%_updated:%'")->fetchColumn());
        $this->getJson('/admin-api/data?tab=devices')->assertOk()->assertDontSee('private-device-hash');
    }

    public function test_admin_rejects_remote_requests_invalid_origin_and_unverified_approval(): void
    {
        $this->signIn();
        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.5'])->getJson('/admin-api/data')->assertForbidden();
        $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1']);
        $this->withHeader('Origin', 'https://foreign.example')->patchJson('/admin-api/devices/device-1', ['enabled' => false, 'reason' => 'Change access'])->assertForbidden();
        $this->withHeader('Origin', 'http://127.0.0.1:8002');
        $this->db->exec('UPDATE residents SET mobile_verified_at=NULL');
        $this->patchJson('/admin-api/residents/resident-1', ['status' => 'active', 'reason' => 'Review approval'])->assertStatus(409);
        $this->assertSame('pending', $this->db->query('SELECT status FROM residents')->fetchColumn());
    }

    public function test_search_pagination_export_and_millisecond_dates(): void
    {
        $this->signIn();
        $this->db->prepare('INSERT INTO transactions VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')->execute(['=unsafe', 'device-1', 'session-1', 'resident-1', 'op-1', 'event-1', 'fp', 1250, 1794441600000, 'confirmed', 10, null]);
        $this->getJson('/admin-api/data?tab=overview')->assertOk()->assertJsonPath('trend.0.day', '2026-11-12');
        $this->getJson('/admin-api/data?tab=residents&search=missing')->assertOk()->assertJsonPath('total', 0);
        $this->getJson('/admin-api/data?tab=residents&page=2')->assertOk()->assertJsonPath('rows', []);
        $this->getJson('/admin-api/data?tab=unknown')->assertStatus(422);
        $csv = $this->get('/admin-api/export')->assertOk()->streamedContent();
        $this->assertStringContainsString("'=unsafe", $csv);
        $this->assertStringContainsString('2026-11-12', $csv);
        $this->withSession(['admin_expires' => time() - 1])->getJson('/admin-api/data')->assertUnauthorized();
    }
}
