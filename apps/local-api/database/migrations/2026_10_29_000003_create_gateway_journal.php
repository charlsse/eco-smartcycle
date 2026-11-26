<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('gateway_links', function (Blueprint $t) {
            $t->foreignUuid('device_id')->primary()->constrained('devices')->restrictOnDelete();
            $t->uuid('journal_id');
            $t->unsignedBigInteger('cursor')->default(0);
            $t->string('connection')->default('disconnected');
            $t->string('last_error')->nullable();
            $t->timestamp('last_seen_at')->nullable();
            $t->timestamps();
        });
        Schema::create('gateway_commands', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('device_id')->constrained('devices')->restrictOnDelete();
            $t->foreignUuid('submission_id')->constrained('bottle_submissions')->restrictOnDelete();
            $t->string('action');
            $t->json('payload');
            $t->string('status');
            $t->timestamps();
        });
        Schema::create('gateway_receipts', function (Blueprint $t) {
            $t->uuid('message_id')->primary();
            $t->foreignUuid('device_id')->constrained('devices')->restrictOnDelete();
            $t->unsignedBigInteger('cursor');
            $t->uuid('operation_id');
            $t->string('payload_hash', 64);
            $t->json('payload');
            $t->string('status');
            $t->timestamps();
            $t->unique(['device_id', 'cursor']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('gateway_receipts');
        Schema::dropIfExists('gateway_commands');
        Schema::dropIfExists('gateway_links');
    }
};
