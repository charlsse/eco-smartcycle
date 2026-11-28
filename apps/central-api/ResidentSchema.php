<?php

namespace SmartCycle\Deployment;

use PDO;
use RuntimeException;
use Throwable;

/** Additive upgrade only; caller must retain a consistent backup before deployment. */
final class ResidentSchema
{
    public static function upgrade(PDO $db, string $directory): void
    {
        if ($db->query('PRAGMA integrity_check')->fetchColumn() !== 'ok') {
            throw new RuntimeException('Resident database integrity check failed.');
        }
        $db->exec('BEGIN IMMEDIATE');
        try {
            $exists = $db->query("SELECT name FROM sqlite_master WHERE type='table' AND name='residents'")->fetchColumn();
            if ($exists) {
                $db->query('SELECT id,name,email,password,status,created_at FROM residents LIMIT 0');
                $columns = array_column($db->query('PRAGMA table_info(residents)')->fetchAll(PDO::FETCH_ASSOC), 'name');
                foreach (['mobile', 'mobile_verified_at'] as $column) {
                    if (! in_array($column, $columns, true)) {
                        $db->exec('ALTER TABLE residents ADD COLUMN '.$column.' TEXT');
                    }
                }
            }
            foreach (['schema.sql', 'mobile-schema.sql', 'textbee-schema.sql', 'admin-schema.sql'] as $file) {
                $sql = file_get_contents($directory.'/'.$file);
                $db->exec(str_replace(['PRAGMA journal_mode=WAL;', 'PRAGMA synchronous=FULL;'], '', $sql));
            }
            foreach ([
                'residents' => 'id,mobile,mobile_verified_at,password,status',
                'links' => 'id,device_id,session_id,token_hash,status,activated_at,admission_until',
                'transactions' => 'id,device_id,resident_id,operation_id,event_id,fingerprint,status,points,receipt',
                'resident_auth' => 'id,resident_id,token_hash,expires_at',
                'resident_passwords' => 'resident_id,enrolled_at',
                'otp_challenges' => 'id,phone,code_hash,state,expires_at',
                'administrators' => 'id,email,password,enabled',
            ] as $table => $columns) {
                $db->query('SELECT '.$columns.' FROM '.$table.' LIMIT 0');
            }
            $db->exec('COMMIT');
        } catch (Throwable $e) {
            $db->exec('ROLLBACK');
            throw $e;
        }
    }
}
