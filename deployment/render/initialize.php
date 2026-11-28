<?php

use SmartCycle\Deployment\ResidentSchema;

// First boot only: never replace or reseed an existing resident database.
$path = getenv('RESIDENT_DATABASE');
if (! $path || ! str_starts_with($path, '/var/data/')) {
    throw new RuntimeException('Resident database must use the persistent disk.');
}
$fresh = ! file_exists($path);
$import = getenv('RESIDENT_IMPORT_FILE') ?: '/etc/secrets/resident-backup.b64';
if ($fresh && is_file($import)) {
    $bytes = base64_decode(trim(file_get_contents($import)), true);
    if (! is_string($bytes) || ! str_starts_with($bytes, "SQLite format 3\0")) {
        throw new RuntimeException('Resident backup must be a base64-encoded consistent SQLite backup.');
    }
    $temporary = $path.'.import';
    file_put_contents($temporary, $bytes, LOCK_EX);
    $check = new PDO('sqlite:'.$temporary, options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    if ($check->query('PRAGMA integrity_check')->fetchColumn() !== 'ok') {
        throw new RuntimeException('Resident backup integrity check failed.');
    }
    $check->query('SELECT id FROM residents LIMIT 1');
    $check = null;
    rename($temporary, $path);
    $fresh = false;
    echo "Imported existing resident records onto the persistent disk.\n";
}
if ($fresh && getenv('RESIDENT_ALLOW_EMPTY_DATABASE') !== 'true') {
    throw new RuntimeException('Provide the resident-backup.b64 secret file to preserve existing accounts. Empty initialization requires explicit RESIDENT_ALLOW_EMPTY_DATABASE=true.');
}
$db = new PDO('sqlite:'.$path, options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$db->exec('PRAGMA busy_timeout=5000');
if ($fresh) {
    $db->exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');
    $db->beginTransaction();
    foreach (['schema.sql', 'mobile-schema.sql', 'textbee-schema.sql', 'admin-schema.sql'] as $schema) {
        $sql = file_get_contents(__DIR__.'/apps/central-api/'.$schema);
        $db->exec(str_replace(['PRAGMA journal_mode=WAL;', 'PRAGMA synchronous=FULL;'], '', $sql));
    }
    $db->commit();
    echo "Initialized empty resident database. Existing laptop accounts were not uploaded.\n";
}
// A non-secret structural check also catches accidental empty/corrupt imports.
require_once __DIR__.'/apps/central-api/ResidentSchema.php';
ResidentSchema::upgrade($db, __DIR__.'/apps/central-api');
$db->query('SELECT id FROM residents LIMIT 1');
$device = getenv('KIOSK_DEVICE_ID');
$token = getenv('KIOSK_DEVICE_TOKEN');
if (! is_string($device) || ! preg_match('/^[a-f0-9-]{36}$/i', $device) || ! is_string($token) || strlen($token) < 32 || preg_match('/\s/', $token)) {
    throw new RuntimeException('Set KIOSK_DEVICE_ID and KIOSK_DEVICE_TOKEN privately in Render.');
}
$query = $db->prepare('SELECT token_hash FROM devices WHERE id=?');
$query->execute([$device]);
$existing = $query->fetchColumn();
$hash = hash('sha256', $token);
if ($existing !== false && ! hash_equals($existing, $hash)) {
    throw new RuntimeException('Kiosk credential differs from the stored credential; explicit reconciliation is required.');
}
if ($existing === false) {
    $db->prepare('INSERT INTO devices(id,token_hash,enabled) VALUES(?,?,1)')->execute([$device, $hash]);
}
$db = null;
