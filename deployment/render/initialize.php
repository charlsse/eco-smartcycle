<?php

// First boot only: never replace or reseed an existing resident database.
$path = getenv('RESIDENT_DATABASE');
if (! $path || ! str_starts_with($path, '/var/data/')) {
    throw new RuntimeException('Resident database must use the persistent disk.');
}
$fresh = ! file_exists($path);
$db = new PDO('sqlite:'.$path, options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$db->exec('PRAGMA busy_timeout=5000');
if ($fresh) {
    foreach (['schema.sql', 'mobile-schema.sql', 'textbee-schema.sql', 'admin-schema.sql'] as $schema) {
        $db->exec(file_get_contents(__DIR__.'/apps/central-api/'.$schema));
    }
    echo "Initialized empty resident database. Existing laptop accounts were not uploaded.\n";
}
// A non-secret structural check also catches accidental empty/corrupt imports.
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
