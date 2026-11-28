<?php

use App\Services\ResidentAuthority;
use App\Services\ResidentOtp;
use App\Services\TextBeeDiagnostics;
use App\Services\TextBeeSms;
use App\Services\TwilioSms;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use SmartCycle\Admin\AdminController;
use SmartCycle\Deployment\ResidentSchema;

Artisan::command('resident:preflight', function () {
    require_once __DIR__.'/ResidentSchema.php';
    $path = config('resident.database');
    if (! is_string($path) || ! is_file($path)) {
        $this->error('An existing resident database is required. Back it up before upgrading.');

        return 1;
    }
    $db = new PDO('sqlite:'.$path, options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    ResidentSchema::upgrade($db, __DIR__);
    $this->info('Additive schema upgrade and integrity preflight passed. Existing records preserved.');
});

Artisan::command('resident:review-usb-history', function () {
    $path = config('resident.database');
    abort_unless(is_string($path) && is_file($path), 503);
    $db = new PDO('sqlite:'.$path, options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $db->exec('PRAGMA query_only=ON');
    $summary = $db->query("SELECT status,COUNT(*) records,COALESCE(SUM(points),0) points FROM transactions WHERE receipt LIKE '%usb-%' GROUP BY status")->fetchAll(PDO::FETCH_ASSOC);
    $this->line(json_encode(['requiresReview' => $summary, 'balancesChanged' => false]));
});

Artisan::command('admin:create {email?} {--generate : Generate a strong password}', function () {
    require_once __DIR__.'/AdminController.php';
    $email = strtolower(trim($this->argument('email') ?? $this->ask('Administrator email')));
    if (! filter_var($email, FILTER_VALIDATE_EMAIL)) {
        $this->error('A valid email is required.');

        return 1;
    }
    $password = $this->option('generate') ? bin2hex(random_bytes(12)) : $this->secret('Password (at least 12 characters)');
    if (! is_string($password) || strlen($password) < 12) {
        $this->error('Use at least 12 characters.');

        return 1;
    }
    $db = AdminController::database();
    $db->exec(file_get_contents(__DIR__.'/admin-schema.sql'));
    $q = $db->prepare('SELECT id FROM administrators WHERE email=?');
    $q->execute([$email]);
    if ($q->fetch()) {
        $this->error('Administrator already exists.');

        return 1;
    }
    $id = (string) Str::uuid();
    $db->beginTransaction();
    try {
        $db->prepare('INSERT INTO administrators(id,email,password,created_at) VALUES(?,?,?,?)')->execute([$id, $email, Hash::make($password), gmdate('c')]);
        $db->prepare('INSERT INTO audit(actor,action,subject,created_at) VALUES(?,?,?,?)')->execute(['console', 'admin_created', $id, gmdate('c')]);
        $db->commit();
    } catch (Throwable $e) {
        $db->rollBack();
        throw $e;
    }
    $this->info('Administrator created. Open http://127.0.0.1:8002/admin');
    if ($this->option('generate')) {
        $this->line('Generated password: '.$password);
    }
});

Artisan::command('resident:upgrade-links', function () {
    abort_unless(app()->environment(['local', 'testing']) && config('resident.enabled'), 403);
    $path = realpath(config('resident.database', ''));
    abort_unless($path && is_file($path), 503, 'Existing resident database required.');
    $db = new PDO('sqlite:'.$path, options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $db->exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE');
    try {
        $definition = $db->query("SELECT sql FROM sqlite_master WHERE type='table' AND name='links'")->fetchColumn();
        abort_unless(is_string($definition), 503, 'Links schema is missing.');
        if (preg_match('/session_id\s+TEXT\s+UNIQUE\s+NOT\s+NULL/i', $definition)) {
            // Preserve every token hash, status and audit reference. Only remove session uniqueness.
            $db->exec('ALTER TABLE links RENAME TO links_before_regeneration');
            $db->exec('CREATE TABLE links (id TEXT PRIMARY KEY, device_id TEXT NOT NULL, session_id TEXT NOT NULL, token_hash TEXT UNIQUE NOT NULL, resident_id TEXT, status TEXT NOT NULL, expires_at INTEGER NOT NULL, activated_at INTEGER, admission_until INTEGER)');
            $db->exec('INSERT INTO links SELECT * FROM links_before_regeneration');
            $db->exec('DROP TABLE links_before_regeneration');
        }
        $db->exec("CREATE INDEX IF NOT EXISTS links_session ON links(device_id,session_id,status); CREATE UNIQUE INDEX IF NOT EXISTS links_active_session ON links(session_id) WHERE status='active'");
        $db->exec('COMMIT');
    } catch (Throwable $e) {
        $db->exec('ROLLBACK');
        throw $e;
    }
    $this->info('QR regeneration schema ready. Accounts, points, transactions and link records preserved.');
});

Artisan::command('resident:textbee-status {--reference= : Existing attempt UUID; defaults to latest} {--connect : Query existing batch and device using GET only}', function () {
    try {
        abort_unless(app()->runningInConsole() && app()->environment('local'), 403);
        $path = realpath(config('resident.database', ''));
        abort_unless($path && is_file($path), 503);
        $uri = str_replace(['%2F', '%3A'], ['/', ':'], rawurlencode(str_replace('\\', '/', $path)));
        $db = new PDO('sqlite:file:'.$uri.'?mode=ro', options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $db->exec('PRAGMA query_only=ON; PRAGMA busy_timeout=5000');
        $result = app(TextBeeDiagnostics::class)->inspect($db, $this->option('reference'), (bool) $this->option('connect'));
        $this->line(json_encode($result, JSON_PRETTY_PRINT));
        $this->info('Read-only diagnostics. No SMS, retry, budget reset or OTP reactivation performed. Queued/dispatched is not delivered.');

        return $this->option('connect') && $result['providerStatus'] !== 'queried' ? 1 : 0;
    } catch (Throwable) {
        $this->error('Status unavailable. Check the local attempt, read access and private configuration. No SMS was sent.');

        return 1;
    }
});

Artisan::command('resident:textbee-check {--connect : Perform one read-only device API request}', function () {
    abort_unless(app()->runningInConsole(), 403);
    $sms = app(TextBeeSms::class);
    $this->line(json_encode($sms->readiness(), JSON_PRETTY_PRINT));
    if (! $this->option('connect')) {
        $this->info('Configuration only. No network request, database write or SMS. Storage and credentials are not verified.');

        return 0;
    }
    try {
        $result = $sms->connectivity();
        $this->line(json_encode($result, JSON_PRETTY_PRINT));
        $this->info('GET only; no SMS. A recent heartbeat does not prove SIM service or delivery.');

        return $result['ready'] ? 0 : 1;
    } catch (Throwable) {
        $this->error('TextBee connectivity check unavailable. Check private configuration. No SMS was sent.');

        return 1;
    }
});

Artisan::command('resident:textbee-test {recipient} {--send : Authorize one real fixed test message} {--operator-confirmed : Confirm API key, registered device, SIM and intended recipient}', function () {
    abort_unless(app()->runningInConsole(), 403);
    $sms = app(TextBeeSms::class);
    if (! $this->option('send')) {
        $this->line(json_encode($sms->readiness(), JSON_PRETTY_PRINT));
        $this->info('Dry run only. No network request, database write or SMS. Actual sending also requires --send --operator-confirmed and all server gates.');

        return 0;
    }
    if (! $this->option('operator-confirmed')) {
        $this->error('Operator confirmation is required; no SMS was sent.');

        return 1;
    }
    try {
        // Keep the existing development authority boundary; no account/ledger mutations.
        app(ResidentAuthority::class);
        $db = new PDO('sqlite:'.config('resident.database'), options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $batch = $sms->testSend($db, ResidentOtp::phone($this->argument('recipient')));
        $this->info('Accepted by TextBee; delivery is not verified.'.($batch ? ' Batch ID: '.$batch : ''));

        return 0;
    } catch (Throwable) {
        $this->error('TextBee test did not confirm acceptance. Inspect sanitized attempt metadata and the provider dashboard before another attempt.');

        return 1;
    }
});

Artisan::command('resident:migrate-textbee', function () {
    abort_unless(app()->runningInConsole(), 403);
    app(ResidentAuthority::class);
    $db = new PDO('sqlite:'.config('resident.database'), options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $db->exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE');
    try {
        $db->exec(file_get_contents(__DIR__.'/textbee-schema.sql'));
        $db->exec('COMMIT');
    } catch (Throwable $e) {
        $db->exec('ROLLBACK');
        throw $e;
    }
    $this->info('Additive TextBee budget/metadata storage ready. Existing identities, challenges and ledgers preserved. No SMS sent.');
});

Artisan::command('resident:sms-preflight', function () {
    $this->line(json_encode(app(TwilioSms::class)->readiness(), JSON_PRETTY_PRINT));
    $this->info('Configuration-only check. No network request or SMS sent; credentials and recipient ownership are not verified.');
});
Artisan::command('resident:migrate-prototype', function () {
    app(ResidentAuthority::class);
    $db = new PDO('sqlite:'.config('resident.database'));
    $db->exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS device_link_requests (device_id TEXT NOT NULL, request_id TEXT NOT NULL, response TEXT NOT NULL, PRIMARY KEY(device_id,request_id))');
    $this->info('Prototype link idempotency storage ready. No accounts, points or device permissions changed.');
});

Artisan::command('resident:install', function () {
    abort_unless(app()->environment(['local', 'testing']) && config('resident.enabled'), 403);
    $path = config('resident.database');
    if (! $path || ! is_dir(dirname($path)) || file_exists($path)) {
        $this->error('Set RESIDENT_DATABASE to a new absolute private database file.');

        return 1;
    }
    $db = new PDO('sqlite:'.$path);
    $db->exec(file_get_contents(__DIR__.'/schema.sql'));
    $db->exec(file_get_contents(__DIR__.'/mobile-schema.sql'));
    $db->exec(file_get_contents(__DIR__.'/textbee-schema.sql'));
    $this->info('Isolated development resident database created. No accounts or reward inventory were seeded.');
});
Artisan::command('resident:approve-development {identity}', function () {
    app(ResidentAuthority::class)->approve(strtolower($this->argument('identity')));
    $this->info('Development-only account approved. This is not identity verification.');
});
Artisan::command('resident:migrate-mobile', function () {
    app(ResidentAuthority::class);
    $db = new PDO('sqlite:'.config('resident.database'), options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $db->exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE');
    try {
        $columns = $db->query('PRAGMA table_info(residents)')->fetchAll(PDO::FETCH_COLUMN, 1);
        foreach (['mobile', 'mobile_verified_at'] as $column) {
            if (! in_array($column, $columns)) {
                $db->exec("ALTER TABLE residents ADD COLUMN $column TEXT");
            }
        }
        $db->exec(file_get_contents(__DIR__.'/mobile-schema.sql'));
        $db->exec('COMMIT');
    } catch (Throwable $e) {
        $db->exec('ROLLBACK');
        throw $e;
    }
    $this->info('Mobile schema ready. Existing identities and transaction records preserved.');
});
Artisan::command('resident:mock-otp {challenge}', function () {
    $this->line(app(ResidentOtp::class)->mockCode($this->argument('challenge')));
});
Artisan::command('resident:register-device {id} {--token-file=}', function () {
    $file = $this->option('token-file');
    if (! $file || file_exists($file) || ! is_dir(dirname($file))) {
        $this->error('Choose a new private token file.');

        return 1;
    }
    $token = bin2hex(random_bytes(32));
    app(ResidentAuthority::class)->registerDevice($this->argument('id'), $token);
    file_put_contents($file, $token, LOCK_EX);
    @chmod($file, 0600);
    $this->info('Development device enrolled. Credential saved without printing it.');
});

Artisan::command('resident:sms-config', function () {
    $ready = app(TextBeeSms::class)->readiness();
    $valid = config('resident.sms_driver') === 'textbee'
        && config('resident.sms_require_real')
        && ! in_array(false, $ready, true);
    $this->line(json_encode(['ready' => $valid, 'configurationCached' => app()->configurationIsCached(), 'checks' => $ready]));

    return $valid ? 0 : 1;
});

Artisan::command('resident:migrate-passwords', function () {
    app(ResidentAuthority::class);
    $db = new PDO('sqlite:'.config('resident.database'), options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $db->exec(file_get_contents(__DIR__.'/mobile-schema.sql'));
    $this->info('Additive authentication tables ready. Existing residents enroll using SMS.');
});
