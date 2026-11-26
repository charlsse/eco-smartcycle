<?php

namespace App\Services;

use Illuminate\Support\Facades\Validator;

/** Device-bound registration adapter for the existing resident OTP service. No kiosk login cookie. */
class KioskRegistration
{
    public static function validated(string $action, array $body): array
    {
        if (isset($body['name']) && is_string($body['name'])) {
            $body['name'] = trim($body['name']);
        }
        $rules = ['registrationId' => 'required|uuid'];
        $rules += $action === 'request'
            ? ['name' => 'required|string|min:2|max:80', 'mobile' => 'required|string|max:20', 'password' => 'required|string|min:12|max:1024|confirmed', 'password_confirmation' => 'required|string|max:1024']
            : ['challengeId' => 'required|uuid', 'code' => 'required|string|regex:/^[0-9]{6}$/D'];
        abort_unless(in_array($action, ['request', 'verify'], true) && ! array_diff(array_keys($body), array_keys($rules)), 422, 'Unexpected registration fields.');
        $data = Validator::make($body, $rules)->validate();
        if ($action === 'request') {
            $data['mobile'] = ResidentOtp::phone($data['mobile']);
        }

        return $data;
    }

    public function handle(string $device, string $action, array $body): array
    {
        $data = self::validated($action, $body);
        $binding = 'kiosk:'.$device.':'.$data['registrationId'];
        $otp = app(ResidentOtp::class);
        if ($action === 'request') {
            return $otp->request(['purpose' => 'register', 'name' => trim($data['name']), 'mobile' => $data['mobile'], 'password' => $data['password'], 'password_confirmation' => $data['password_confirmation']], $binding, 'kiosk:'.$device, null);
        }
        $result = $otp->verify($data['challengeId'], $data['code'], $binding, null);
        abort_unless($result['purpose'] === 'register', 422);

        // Do not return an access token, session cookie or the account's personal data.
        return ['created' => true, 'status' => 'pending'];
    }
}
