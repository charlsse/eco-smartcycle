<?php

namespace SmartCycle\Admin;

use App\Services\ResidentAuthority;
use App\Services\SerialEvidence;
use Dotenv\Dotenv;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use PDO;
use Symfony\Component\HttpKernel\Exception\HttpException;

class AdminController
{
    public function maintenance(Request $request)
    {
        $this->actor($request);
        abort_unless(in_array($request->server('REMOTE_ADDR'), ['127.0.0.1', '::1'], true)
            && in_array($request->getHost(), ['127.0.0.1', 'localhost', '[::1]'], true), 403);
        $values = Dotenv::parse(file_get_contents(__DIR__.'/../local-api/.env'));
        $previous = config('gateway');
        try {
            $url = $values['GATEWAY_URL'] ?? '';
            abort_unless(preg_match('~\Ahttp://127\.0\.0\.1:[0-9]{4,5}\z~', $url), 503);
            config(['gateway.url' => $url, 'gateway.token_file' => $values['GATEWAY_TOKEN_FILE'] ?? '']);

            return response()->json(['hardware' => app(SerialEvidence::class)->diagnostics()]);
        } finally {
            config(['gateway' => $previous]);
        }
    }

    public static function database(): PDO
    {
        abort_unless(ResidentAuthority::environmentAllowed() && config('resident.enabled'), 503);
        $path = config('resident.database');
        abort_unless($path && is_file($path) && realpath($path) !== realpath(config('database.connections.sqlite.database', '')), 503, 'Separate resident database required.');
        $db = new PDO('sqlite:'.$path, options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
        $db->exec('PRAGMA busy_timeout=5000');

        return $db;
    }

    private function actor(Request $request): array
    {
        $id = $request->session()->get('admin_id');
        abort_unless($id && $request->session()->get('admin_expires', 0) > time(), 401, 'Please sign in as an administrator.');
        $q = self::database()->prepare('SELECT id,email FROM administrators WHERE id=? AND enabled=1');
        $q->execute([$id]);
        $actor = $q->fetch();
        abort_unless($actor, 401, 'Administrator access is unavailable.');

        return $actor;
    }

    public function session(Request $request)
    {
        $actor = null;
        if ($request->session()->has('admin_id')) {
            try {
                $actor = $this->actor($request);
            } catch (HttpException $e) {
                if ($e->getStatusCode() !== 401) {
                    throw $e;
                }
            }
        }

        return response()->json(['admin' => $actor, 'csrfToken' => csrf_token()]);
    }

    public function login(Request $request)
    {
        $data = $request->validate(['email' => 'required|email|max:254', 'password' => 'required|string|max:512']);
        $db = self::database();
        $exists = $db->query("SELECT name FROM sqlite_master WHERE type='table' AND name='administrators'")->fetchColumn();
        abort_unless($exists, 503, 'Run php artisan admin:create to create the first administrator.');
        $q = $db->prepare('SELECT * FROM administrators WHERE email=? AND enabled=1');
        $q->execute([strtolower($data['email'])]);
        $actor = $q->fetch();
        $valid = Hash::check($data['password'], $actor['password'] ?? '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi.');
        abort_unless($actor && $valid, 422, 'Email or password is incorrect.');
        $request->session()->regenerate();
        $request->session()->put(['admin_id' => $actor['id'], 'admin_expires' => time() + 7200]);
        $this->audit($db, $actor['id'], 'admin_login', $actor['id']);

        return $this->session($request);
    }

    public function logout(Request $request)
    {
        $request->session()->forget(['admin_id', 'admin_expires']);
        $request->session()->regenerate();
        $request->session()->regenerateToken();

        return response()->json(['csrfToken' => csrf_token()]);
    }

    public function data(Request $request)
    {
        $this->actor($request);
        $db = self::database();
        $tab = $request->query('tab', 'overview');
        abort_unless(in_array($tab, ['overview', 'residents', 'devices', 'transactions', 'audit'], true), 422);
        $search = trim((string) $request->query('search', ''));
        abort_if(strlen($search) > 150, 422);
        $page = max(1, min(100000, (int) $request->query('page', 1)));
        $stats = $db->query("SELECT (SELECT COUNT(*) FROM residents) residents, (SELECT COUNT(*) FROM residents WHERE status='pending') pending, (SELECT COUNT(*) FROM devices WHERE enabled=1) devices, COUNT(*) deposits, COALESCE(SUM(weight_grams),0) grams, COALESCE(SUM(CASE WHEN status='confirmed' THEN points ELSE 0 END),0) points FROM transactions")->fetch();
        $queries = [
            'residents' => ["SELECT r.id,r.name,r.email,r.mobile,r.mobile_verified_at,r.status,r.created_at, (SELECT COALESCE(SUM(t.points),0) FROM transactions t WHERE t.resident_id=r.id AND t.status='confirmed') points FROM residents r", 'r.name LIKE ? OR r.email LIKE ? OR r.mobile LIKE ?', 3, 'r.created_at DESC,r.id'],
            'devices' => ['SELECT id,enabled FROM devices', 'id LIKE ?', 1, 'id'],
            'transactions' => ['SELECT t.id,t.device_id,t.resident_id,r.name resident,t.weight_grams,t.occurred_at,t.status,t.points FROM transactions t LEFT JOIN residents r ON r.id=t.resident_id', 't.id LIKE ? OR r.name LIKE ? OR t.device_id LIKE ?', 3, 't.occurred_at DESC,t.id'],
            'audit' => ['SELECT id,actor,action,subject,created_at FROM audit', 'actor LIKE ? OR action LIKE ? OR subject LIKE ?', 3, 'id DESC'],
        ];
        if ($tab === 'overview') {
            $trend = $db->query("SELECT date(occurred_at/1000,'unixepoch') day,COUNT(*) deposits,ROUND(SUM(weight_grams)/1000.0,2) kg FROM transactions GROUP BY day ORDER BY day DESC LIMIT 7")->fetchAll();

            return response()->json(['stats' => $stats, 'trend' => array_reverse($trend), 'source' => 'E.CO SmartCycle central administration.']);
        }
        [$sql, $where, $count, $order] = $queries[$tab];
        $args = $search === '' ? [] : array_fill(0, $count, '%'.$search.'%');
        $filtered = $sql.($search === '' ? '' : ' WHERE ('.$where.')');
        $q = $db->prepare('SELECT COUNT(*) FROM ('.$filtered.')');
        $q->execute($args);
        $total = (int) $q->fetchColumn();
        $q = $db->prepare($filtered.' ORDER BY '.$order.' LIMIT 25 OFFSET '.(($page - 1) * 25));
        $q->execute($args);

        return response()->json(['stats' => $stats, 'rows' => $q->fetchAll(), 'total' => $total, 'page' => $page]);
    }

    public function update(Request $request, string $kind, string $id)
    {
        $actor = $this->actor($request);
        abort_unless(in_array($kind, ['residents', 'devices'], true), 404);
        $data = $kind === 'residents'
            ? $request->validate(['status' => 'required|in:pending,active,suspended', 'reason' => 'required|string|min:3|max:200'])
            : $request->validate(['enabled' => 'required|boolean', 'reason' => 'required|string|min:3|max:200']);
        $db = self::database();
        $db->exec('BEGIN IMMEDIATE');
        try {
            $q = $db->prepare('SELECT * FROM '.$kind.' WHERE id=?');
            $q->execute([$id]);
            $row = $q->fetch();
            abort_unless($row, 404, 'Record not found.');
            if ($kind === 'residents') {
                // Preserve mobile verification: approval does not invent proof of identity.
                abort_if($data['status'] === 'active' && empty($row['mobile_verified_at']), 409, 'Mobile verification is required before approval.');
                $q = $db->prepare('UPDATE residents SET status=? WHERE id=?');
                $q->execute([$data['status'], $id]);
                if ($data['status'] !== 'active') {
                    $db->prepare("UPDATE links SET status='cancelled' WHERE resident_id=? AND status IN ('pending','linked','active')")->execute([$id]);
                    $db->prepare('DELETE FROM resident_auth WHERE resident_id=?')->execute([$id]);
                }
            } else {
                $db->prepare('UPDATE devices SET enabled=? WHERE id=?')->execute([(int) $data['enabled'], $id]);
                if (! $data['enabled']) {
                    $db->prepare("UPDATE links SET status='cancelled' WHERE device_id=? AND status IN ('pending','linked','active')")->execute([$id]);
                }
            }
            $this->audit($db, $actor['id'], 'admin_'.$kind.'_updated:'.json_encode($data), $id);
            $db->exec('COMMIT');
        } catch (\Throwable $e) {
            $db->exec('ROLLBACK');
            throw $e;
        }

        return response()->json(['saved' => true]);
    }

    public function export(Request $request)
    {
        $actor = $this->actor($request);
        $db = self::database();
        $this->audit($db, $actor['id'], 'admin_transactions_exported', 'transactions');

        return response()->streamDownload(function () use ($db) {
            $out = fopen('php://output', 'w');
            fputcsv($out, ['Transaction ID', 'Device ID', 'Resident ID', 'Weight (g)', 'Occurred at (UTC)', 'Status', 'Points'], ',', '"', '');
            foreach ($db->query('SELECT id,device_id,resident_id,weight_grams,occurred_at,status,points FROM transactions ORDER BY occurred_at DESC') as $row) {
                $row['occurred_at'] = gmdate('c', (int) ($row['occurred_at'] / 1000));
                fputcsv($out, array_map(fn ($v) => preg_match('/^[=+@\-\t\r\n]/', (string) $v) ? "'".$v : $v, array_values($row)), ',', '"', '');
            }
            fclose($out);
        }, 'smartcycle-transactions-'.gmdate('Y-m-d').'.csv', ['Content-Type' => 'text/csv']);
    }

    private function audit(PDO $db, string $actor, string $action, string $subject): void
    {
        $db->prepare('INSERT INTO audit(actor,action,subject,created_at) VALUES(?,?,?,?)')->execute([$actor, $action, $subject, gmdate('c')]);
    }
}
