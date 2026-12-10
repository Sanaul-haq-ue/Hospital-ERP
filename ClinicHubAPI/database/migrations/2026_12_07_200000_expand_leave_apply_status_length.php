<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('leave_applies', function (Blueprint $table) {
            $table->string('status', 20)->default('pending')->change();
        });
    }

    public function down(): void
    {
        DB::table('leave_apply_status_histories')
            ->whereIn('status', ['cancel-requested', 'cancel request'])
            ->update(['status' => 'approved']);

        DB::table('leave_applies')
            ->whereIn('status', ['cancel-requested', 'cancel request'])
            ->update(['status' => 'approved']);

        Schema::table('leave_applies', function (Blueprint $table) {
            $table->string('status', 10)->default('pending')->change();
        });
    }
};
