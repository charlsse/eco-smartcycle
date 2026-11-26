<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;

class GatewayClient
{
    public function request(string $path, ?array $body = null): array
    {
        abort_unless(config('gateway.enabled') && app()->environment(['local', 'testing']), 403, 'Private gateway bridge is disabled.');
        $url = config('gateway.url');
        if (! preg_match('#\Ahttp://127\.0\.0\.1:[0-9]{4,5}\z#', $url)) {
            throw new \RuntimeException('Gateway must use IPv4 loopback.');
        }
        $file = config('gateway.token_file');
        $token = is_file($file) ? trim(file_get_contents($file)) : '';
        if (strlen($token) < 32) {
            throw new \RuntimeException('Gateway credential is not configured.');
        }
        // Never automatically retry commands. An uncertain result requires reconciliation.
        $client = Http::withToken($token)->acceptJson()->timeout(2)->connectTimeout(1)->withoutRedirecting();
        $response = $body === null ? $client->get($url.$path) : $client->post($url.$path, $body);
        if (! $response->successful() || ! is_array($response->json())) {
            throw new \RuntimeException('Gateway request failed.');
        }

        return $response->json();
    }
}
