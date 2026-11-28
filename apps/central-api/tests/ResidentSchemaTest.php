<?php

use PHPUnit\Framework\TestCase;
use SmartCycle\Deployment\ResidentSchema;

require_once __DIR__.'/../ResidentSchema.php';

class ResidentSchemaTest extends TestCase
{
    public function test_legacy_upgrade_is_additive_repeatable_and_keeps_ledger_bytes(): void
    {
        $db = new PDO('sqlite::memory:', options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $db->exec("CREATE TABLE residents(id TEXT PRIMARY KEY,name TEXT,email TEXT,password TEXT,status TEXT,created_at TEXT); INSERT INTO residents VALUES('old','Existing','existing@example.test','unchanged-hash','pending','2026');");
        ResidentSchema::upgrade($db, __DIR__.'/..');
        $before = $db->query('SELECT * FROM residents')->fetchAll(PDO::FETCH_ASSOC);
        ResidentSchema::upgrade($db, __DIR__.'/..');
        $this->assertSame($before, $db->query('SELECT * FROM residents')->fetchAll(PDO::FETCH_ASSOC));
        $this->assertSame('unchanged-hash', $before[0]['password']);
        $this->assertSame('ok', $db->query('PRAGMA integrity_check')->fetchColumn());
        $this->assertNotFalse($db->query('SELECT id FROM resident_auth LIMIT 0'));
    }

    public function test_incompatible_existing_schema_fails_without_replacing_data(): void
    {
        $db = new PDO('sqlite::memory:', options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $db->exec("CREATE TABLE residents(id TEXT PRIMARY KEY); INSERT INTO residents VALUES('keep');");
        try {
            ResidentSchema::upgrade($db, __DIR__.'/..');
            $this->fail('Expected incompatible schema rejection');
        } catch (PDOException) {
            $this->assertSame('keep', $db->query('SELECT id FROM residents')->fetchColumn());
        }
    }
}
