<?php

namespace App\Services;

use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use PDO;

/** Transport boundary. Never logs messages, credentials, phone numbers or codes. */
class ResidentSms
{
    public function send(PDO $db, string $challenge, string $phone, string $code): void
    {
        abort_if(config('resident.sms_require_real') && config('resident.sms_driver') !== 'textbee', 503);
        if (config('resident.sms_driver') === 'textbee') {
            app(TextBeeSms::class)->send($db, $challenge, $phone, $code);

            return;
        }
        if (config('resident.sms_driver') === 'twilio') {
            app(TwilioSms::class)->send($challenge, $phone, $code);

            return;
        }
        if (config('resident.sms_driver') === 'mock') {
            abort_unless(app()->environment(['local', 'testing']), 503);
            $db->prepare('INSERT INTO otp_mailbox(challenge_id,payload) VALUES(?,?)')->execute([$challenge, Crypt::encryptString($code)]);

            return;
        }
        // A reviewed provider adapter must implement this documented HTTPS gateway contract.
        abort_unless(config('resident.sms_driver') === 'https' && config('resident.sms_real_enabled') && app()->environment('production'), 503);
        $url = config('resident.sms_url');
        abort_unless(is_string($url) && str_starts_with($url, 'https://') && config('resident.sms_token'), 503);
        $response = Http::withToken(config('resident.sms_token'))->acceptJson()->connectTimeout(2)->timeout(5)
            ->withoutRedirecting()->post($url, ['to' => $phone, 'message' => 'Your E.CO SmartCycle code is '.$code.'. It expires in 5 minutes. Do not share it.', 'reference' => $challenge]);
        abort_unless($response->successful() && $response->json('accepted') === true, 503);
    }
}
