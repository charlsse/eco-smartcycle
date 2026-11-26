<?php

namespace App\Http\Controllers;

use App\Services\CentralClient;
use App\Services\CentralFailure;
use App\Services\KioskRegistration;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class KioskRegistrationController extends Controller
{
    public function handle(Request $r, string $action)
    {
        $device = $r->attributes->get('device')->id;
        $body = KioskRegistration::validated($action, $r->all());
        if ((! config('central.enabled') && ! config('central.registration_enabled')) || ! in_array(config('central.driver'), ['resident-mock', 'resident-https-mock', 'resident-loopback'], true)) {
            throw new HttpResponseException(response()->json(['error' => ['code' => 'registration_not_configured', 'message' => 'Account registration is temporarily unavailable. Please ask a staff member.']], 503));
        }
        abort_if(DB::table('kiosk_sessions')->where('active_device_id', $device)->exists(), 409, 'End the recycling session safely before creating an account.');
        try {
            return app(CentralClient::class)->request($device, '/registration/otp/'.$action, $body, $r->header('Idempotency-Key'));
        } catch (CentralFailure $e) {
            if ($e->httpStatus === 429) {
                return response()->json(['error' => ['code' => 'rate_limited', 'message' => 'Verification request limit reached.']], 429, $e->retryAfter ? ['Retry-After' => (string) $e->retryAfter] : []);
            }
            if ($e->reason === 'mobile_already_registered') {
                return response()->json(['error' => ['code' => 'mobile_already_registered', 'message' => 'This mobile number is already registered. Please sign in.']], 409);
            }
            $status = $e->httpStatus >= 400 ? $e->httpStatus : 503;
            abort($status, match ($status) {
                422 => 'Check your details or verification code. The code may be invalid or expired.',
                429 => 'Please wait before requesting another code.',
                default => 'Registration could not be confirmed. Do not resend automatically; check connectivity or ask an operator.',
            });
        }
    }
}
