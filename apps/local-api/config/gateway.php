<?php

return [
    'manual_passage' => (bool) env('GATEWAY_MANUAL_PASSAGE_ENABLED', false),
    'driver' => env('GATEWAY_DRIVER', 'mock'),
    'calibration_file' => env('GATEWAY_CALIBRATION_FILE', ''),
    'enabled' => (bool) env('GATEWAY_ENABLED', false),
    'url' => env('GATEWAY_URL', 'http://127.0.0.1:8765'),
    'token_file' => env('GATEWAY_TOKEN_FILE', ''),
];
