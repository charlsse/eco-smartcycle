import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

/** A test-only router keeps FileStore counters/sessions/logs out of live development storage. */
export function isolatedLaravelRouter(run, bootstrap, smsDouble = false) {
  for (const folder of ['cache', 'locks', 'sessions', 'logs']) mkdirSync(resolve(run, folder), { recursive: true })
  const literal = value => "'" + value.replaceAll('\\', '/').replaceAll("'", "\\'") + "'"
  const router = resolve(run, 'test-router.php')
  writeFileSync(router, `<?php
define('LARAVEL_START', microtime(true));
require_once ${literal(resolve('apps/local-api/vendor/autoload.php'))};
$app = require ${literal(bootstrap)};
$app->make(\\Illuminate\\Contracts\\Console\\Kernel::class)->bootstrap();
config(['cache.stores.file.path' => ${literal(resolve(run, 'cache'))}, 'cache.stores.file.lock_path' => ${literal(resolve(run, 'locks'))}, 'session.files' => ${literal(resolve(run, 'sessions'))}, 'logging.channels.single.path' => ${literal(resolve(run, 'logs/laravel.log'))}]);
${smsDouble ? `
config(['resident.sms_driver'=>'textbee', 'resident.sms_real_enabled'=>true, 'resident.sms_require_real'=>false, 'resident.check_breaches'=>false]);
$app->instance(\\App\\Services\\ResidentSms::class, new class extends \\App\\Services\\ResidentSms {
    public function send(\\PDO $db, string $challenge, string $phone, string $code): void {
        $db->prepare('INSERT INTO otp_mailbox VALUES(?,?)')->execute([$challenge, \\Illuminate\\Support\\Facades\\Crypt::encryptString($code)]);
    }
});
` : ''}
$app->handleRequest(\\Illuminate\\Http\\Request::capture());
`)
  return router
}
