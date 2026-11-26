<?php

return [
    'simulation_enabled' => (bool) env('KIOSK_SIMULATION_ENABLED', false),
    // No approved rate. A configured integer is a demonstration-only per-bottle rate.
    'demo_points_per_bottle' => env('DEMO_POINTS_PER_BOTTLE'),
    'mock_central_mode' => env('MOCK_CENTRAL_MODE', 'pending'),
    'event_timeout_ms' => 30000,
];
