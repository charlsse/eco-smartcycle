<?php

return [
    'resident_loopback_enabled' => (bool) env('CENTRAL_RESIDENT_LOOPBACK_ENABLED', false),
    // Registration can use a private same-machine transport without enabling reward sync.
    'registration_enabled' => (bool) env('KIOSK_REGISTRATION_ENABLED', false),
    'enabled' => (bool) env('CENTRAL_SYNC_ENABLED', false),
    'driver' => env('CENTRAL_DRIVER', 'mock'),
    'url' => env('CENTRAL_API_URL', ''),
    'token_file' => env('CENTRAL_DEVICE_TOKEN_FILE', ''),
    'device_id' => env('CENTRAL_DEVICE_ID', ''),
    'mock_database' => env('MOCK_AUTHORITY_DATABASE') ?: database_path('mock-central.sqlite'),
    'mock_mode' => env('MOCK_AUTHORITY_MODE', 'confirm'),
    'demo_points' => env('MOCK_AUTHORITY_POINTS_PER_BOTTLE'),
    'max_attempts' => 8,
    'backoff_max_seconds' => 300,
];
