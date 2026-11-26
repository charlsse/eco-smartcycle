<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('devices', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->string('name');
            $t->string('token_hash', 64)->unique();
            $t->boolean('enabled')->default(true);
            $t->timestamps();
        });
        Schema::create('kiosk_sessions', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('device_id')->constrained('devices')->restrictOnDelete();
            $t->foreignUuid('active_device_id')->nullable()->unique()->constrained('devices')->restrictOnDelete();
            $t->uuid('active_operation_id')->nullable();
            $t->string('resident_ref');
            $t->string('status')->default('active');
            $t->timestamp('completed_at')->nullable();
            $t->timestamps();
        });
        Schema::create('bottle_submissions', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('session_id')->constrained('kiosk_sessions')->restrictOnDelete();
            $t->string('state')->default('WAITING');
            $t->string('gate_state')->default('closed');
            $t->string('eligibility')->default('unknown');
            $t->string('rejection_reason')->nullable();
            $t->boolean('physical_confirmed')->default(false);
            $t->boolean('removal_confirmed')->default(false);
            $t->boolean('safe_reset_confirmed')->default(false);
            $t->boolean('connected')->default(true);
            $t->string('failure')->nullable();
            $t->uuid('recovery_id')->nullable();
            $t->unsignedInteger('last_sequence')->default(0);
            $t->unsignedBigInteger('started_ms');
            $t->unsignedBigInteger('deadline_ms')->nullable();
            $t->timestamps();
        });
        Schema::create('sensor_measurements', function (Blueprint $t) {
            $t->id();
            $t->foreignUuid('submission_id')->constrained('bottle_submissions')->restrictOnDelete();
            $t->uuid('event_id')->unique();
            $t->double('weight_grams');
            $t->string('unit')->default('g');
            $t->json('measurement_data');
            $t->timestamps();
        });
        Schema::create('operation_events', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('submission_id')->constrained('bottle_submissions')->restrictOnDelete();
            $t->unsignedInteger('sequence');
            $t->string('type');
            $t->string('payload_hash', 64);
            $t->json('payload');
            $t->unsignedBigInteger('occurred_ms');
            $t->timestamps();
            $t->unique(['submission_id', 'sequence']);
        });
        Schema::create('local_transactions', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('submission_id')->unique()->constrained('bottle_submissions')->restrictOnDelete();
            $t->foreignId('measurement_id')->constrained('sensor_measurements')->restrictOnDelete();
            $t->foreignUuid('event_correlation_id')->unique()->constrained('operation_events')->restrictOnDelete();
            $t->unsignedInteger('proposed_points')->nullable();
            $t->unsignedInteger('confirmed_points')->nullable();
            $t->string('rate_label');
            $t->string('status');
            $t->string('sync_status')->default('pending');
            $t->string('confirmation_source')->nullable();
            $t->string('central_receipt_id')->nullable()->unique();
            $t->timestamp('confirmed_at')->nullable();
            $t->timestamps();
        });
        Schema::create('sync_outbox', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('transaction_id')->unique()->constrained('local_transactions')->restrictOnDelete();
            $t->string('status')->default('pending');
            $t->json('payload');
            $t->unsignedInteger('attempts')->default(0);
            $t->timestamp('processed_at')->nullable();
            $t->timestamps();
        });
        Schema::create('api_requests', function (Blueprint $t) {
            $t->id();
            $t->foreignUuid('device_id')->constrained('devices')->restrictOnDelete();
            $t->string('key', 100);
            $t->string('fingerprint', 64);
            $t->json('response');
            $t->unsignedSmallInteger('http_status');
            $t->timestamps();
            $t->unique(['device_id', 'key']);
        });
    }

    public function down(): void
    {
        foreach (['api_requests', 'sync_outbox', 'local_transactions', 'operation_events', 'sensor_measurements', 'bottle_submissions', 'kiosk_sessions', 'devices'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
