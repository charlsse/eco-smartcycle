<?php

namespace App\Http\Controllers;

use App\Services\ResidentAuthority;
use App\Services\ResidentOtp;
use App\Services\ResidentPasswords;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;

class ResidentController extends Controller
{
    public function __construct(private ResidentAuthority $authority) {}

    private function id(Request $r): string
    {
        $id = app(ResidentPasswords::class)->current($r);
        abort_unless(is_string($id), 401, 'Please sign in.');
        abort_if($this->authority->resident($id)['status'] === 'suspended', 403, 'Account is unavailable.');

        return $id;
    }

    private function exact(Request $r, array $fields): void
    {
        abort_if(array_diff(array_keys($r->all()), $fields), 422, 'Unexpected fields.');
    }

    public function session(Request $r)
    {
        $id = app(ResidentPasswords::class)->current($r);

        return ['csrfToken' => $r->session()->token(), 'resident' => $id ? $this->authority->resident($id) : null, 'source' => 'mock-central'];
    }

    public function requestOtp(Request $r, ResidentOtp $otp)
    {
        $this->exact($r, ['purpose', 'mobile', 'name', 'email', 'password', 'password_confirmation']);
        $d = $r->validate(['purpose' => 'required|in:register,enroll,reset,reauth,change,migrate', 'mobile' => 'required|string|max:20', 'name' => 'required_if:purpose,register|string|min:2|max:80', 'email' => 'required_if:purpose,migrate|string|max:254', 'password' => 'required_if:purpose,migrate,register|string|max:1024', 'password_confirmation' => 'required_if:purpose,register|string|max:1024']);
        $actor = app(ResidentPasswords::class)->current($r);
        if ($d['purpose'] === 'migrate') {
            $key = 'resident-migration:'.hash_hmac('sha256', strtolower(trim($d['email'])), config('app.key'));
            abort_if(RateLimiter::tooManyAttempts($key, 5), 429, 'Too many requests. Please try again later.');
            RateLimiter::hit($key, 3600);
        }
        if (in_array($d['purpose'], ['reauth', 'change'])) {
            $actor = $this->id($r);
            if ($d['purpose'] === 'change') {
                abort_unless($r->session()->get('mobile_reauth_at', 0) > time() - 300, 403, 'Verify your current number first.');
            }
        } else {
            abort_if($actor, 409, 'Sign out before starting another account request.');
        }

        return $otp->request($d, $r->session()->getId(), $r->ip(), $actor);
    }

    public function verifyOtp(Request $r, ResidentOtp $otp)
    {
        $this->exact($r, ['challengeId', 'code']);
        $d = $r->validate(['challengeId' => 'required|uuid', 'code' => 'required|string|regex:/^[0-9]{6}$/D']);
        $result = $otp->verify($d['challengeId'], $d['code'], $r->session()->getId(), $r->session()->get('resident_id'));
        $r->session()->regenerate(true);
        if (in_array($result['purpose'], ['enroll', 'reset'])) {
            $r->session()->put('password_grant', ['id' => $result['id'], 'challenge' => $d['challengeId'], 'expires' => time() + 300]);

            return ['passwordRequired' => true, 'csrfToken' => $r->session()->token()];
        }
        if (in_array($result['purpose'], ['register', 'migrate'])) {
            return ['registered' => true, 'csrfToken' => $r->session()->token()];
        }
        $r->session()->put('resident_id', $result['id']);
        if ($result['purpose'] === 'reauth') {
            $r->session()->put('mobile_reauth_at', time());
        } else {
            $r->session()->forget('mobile_reauth_at');
        }

        return ['resident' => $this->authority->resident($result['id']), 'csrfToken' => $r->session()->token()];
    }

    public function logout(Request $r)
    {
        app(ResidentPasswords::class)->revoke($r);
        $r->session()->invalidate();
        $r->session()->regenerateToken();

        return ['csrfToken' => $r->session()->token()];
    }

    public function login(Request $r, ResidentPasswords $passwords)
    {
        $this->exact($r, ['mobile', 'password', 'remember']);
        $r->validate(['mobile' => 'required|string|max:20', 'password' => 'required|string|max:1024', 'remember' => 'sometimes|boolean']);
        $key = 'resident-password:'.hash_hmac('sha256', ResidentOtp::phone($r->input('mobile')), config('app.key'));
        abort_if(RateLimiter::tooManyAttempts($key, 5), 429, 'Too many attempts. Please try again later.');
        RateLimiter::hit($key, 900);
        $id = $passwords->login($r);
        RateLimiter::clear($key);

        return ['resident' => $this->authority->resident($id), 'csrfToken' => $r->session()->token()];
    }

    public function password(Request $r, ResidentPasswords $passwords)
    {
        $this->exact($r, ['password', 'password_confirmation']);
        $passwords->complete($r);

        return ['updated' => true, 'csrfToken' => $r->session()->token()];
    }

    public function dashboard(Request $r)
    {
        return $this->authority->dashboard($this->id($r));
    }

    public function transaction(Request $r, string $id)
    {
        return $this->authority->transaction($this->id($r), $id);
    }

    public function profile(Request $r)
    {
        $id = $this->id($r);
        $this->exact($r, ['name']);
        $d = $r->validate(['name' => 'required|string|min:2|max:80']);

        return ['resident' => $this->authority->profile($id, trim($d['name']))];
    }

    public function claim(Request $r)
    {
        $id = $this->id($r);
        $this->exact($r, ['token']);
        $d = $r->validate(['token' => 'required|string|regex:/\A[a-f0-9]{64}\z/']);

        return $this->authority->claim($id, $d['token']);
    }

    public function redeem(Request $r)
    {
        $this->id($r);
        // No invented inventory, debits, or fallback success; closed server-side for every request.
        abort(409, 'Redemption is not available until the reward catalog and program rules are approved.');
    }
}
