<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sync_outbox', function (Blueprint $t) {
            $t->timestamp('next_attempt_at')->nullable()->index();
            $t->timestamp('lease_until')->nullable();
            $t->uuid('lease_token')->nullable();
            $t->string('last_error')->nullable();
            $t->boolean('payload_frozen')->default(false);
        });
        Schema::table('local_transactions', function (Blueprint $t) {
            $t->string('sync_error')->nullable();
        });
        Schema::create('central_connectivity', function (Blueprint $t) {
            $t->foreignUuid('device_id')->primary()->constrained('devices')->restrictOnDelete();
            $t->string('status');
            $t->string('error_code')->nullable();
            $t->timestamp('checked_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('central_connectivity');
        Schema::table('local_transactions', fn (Blueprint $t) => $t->dropColumn('sync_error'));
        Schema::table('sync_outbox', function (Blueprint $t) {
            $t->dropIndex(['next_attempt_at']);
            $t->dropColumn(['next_attempt_at', 'lease_until', 'lease_token', 'last_error', 'payload_frozen']);
        });
    }
};
