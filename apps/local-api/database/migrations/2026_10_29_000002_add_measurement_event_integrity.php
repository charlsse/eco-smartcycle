<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sensor_measurements', function (Blueprint $table) {
            $table->foreign('event_id')->references('id')->on('operation_events')->restrictOnDelete();
            $table->index('submission_id');
        });
        Schema::table('bottle_submissions', fn (Blueprint $table) => $table->index('session_id'));
        Schema::table('sync_outbox', fn (Blueprint $table) => $table->index('status'));
    }

    public function down(): void
    {
        Schema::table('sensor_measurements', function (Blueprint $table) {
            $table->dropForeign(['event_id']);
            $table->dropIndex(['submission_id']);
        });
        Schema::table('bottle_submissions', fn (Blueprint $table) => $table->dropIndex(['session_id']));
        Schema::table('sync_outbox', fn (Blueprint $table) => $table->dropIndex(['status']));
    }
};
