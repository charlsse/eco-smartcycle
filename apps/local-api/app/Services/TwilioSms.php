<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/** Provider adapter only. No automatic retries and no claim that acceptance is delivery. */
class TwilioSms
{
    public function readiness(): array
    {
        return [
            'enabled' => config('resident.sms_real_enabled') === true,
            'accountConfigured' => (bool) preg_match('/^AC[0-9a-f]{32}$/i', config('resident.twilio_account', '')),
            'credentialConfigured' => strlen(config('resident.twilio_token', '')) >= 20,
            'messagingServiceConfigured' => (bool) preg_match('/^MG[0-9a-f]{32}$/i', config('resident.twilio_service', '')),
            'approvedRecipientConfigured' => (bool) preg_match('/^\+639[0-9]{9}$/D', config('resident.sms_test_recipient', '')),
            'operatorApproved' => config('resident.sms_operator_approved') === true,
        ];
    }

    public function send(string $challenge, string $phone, string $code): void
    {
        abort_unless(! in_array(false, $this->readiness(), true), 503);
        abort_unless(in_array(app()->environment(), ['local', 'production'], true), 503);
        // Capstone activation is restricted to the explicitly approved test recipient.
        abort_unless(hash_equals(config('resident.sms_test_recipient'), $phone), 503);
        $account = config('resident.twilio_account');
        try {
            $r = Http::asForm()->withBasicAuth($account, config('resident.twilio_token'))
                ->acceptJson()->connectTimeout(2)->timeout(5)->withoutRedirecting()
                ->post('https://api.twilio.com/2010-04-01/Accounts/'.$account.'/Messages.json', [
                    'To' => $phone, 'MessagingServiceSid' => config('resident.twilio_service'),
                    'Body' => 'Your E.CO SmartCycle code is '.$code.'. It expires in 5 minutes. Do not share it.',
                    'ValidityPeriod' => 300,
                ]);
        } catch (\Throwable) {
            Log::warning('SMS submission outcome unknown', ['provider' => 'twilio', 'challengeId' => $challenge]);
            abort(503);
        }
        $status = $r->json('status');
        $sid = $r->json('sid');
        $accepted = $r->status() === 201 && is_string($sid) && preg_match('/^SM[0-9a-f]{32}$/i', $sid)
            && in_array($status, ['accepted', 'queued', 'sending', 'sent', 'delivered'], true) && ! $r->json('error_code');
        Log::info('SMS submission result', ['provider' => 'twilio', 'challengeId' => $challenge, 'accepted' => (bool) $accepted, 'httpStatus' => $r->status(), 'providerStatus' => in_array($status, ['accepted', 'queued', 'sending', 'sent', 'delivered', 'failed', 'undelivered'], true) ? $status : 'unknown', 'messageId' => is_string($sid) && preg_match('/^SM[0-9a-f]{32}$/i', $sid) ? $sid : null]);
        abort_unless($accepted, 503);
        // Correct OTP possession remains necessary; a queued message cannot authenticate anyone.
    }
}
