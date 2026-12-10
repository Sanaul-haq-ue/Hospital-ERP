<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('leave_apply_status_histories', function (Blueprint $table) {
            $table->id();
            $table->foreignId('leave_apply_id')->constrained('leave_applies')->cascadeOnDelete();
            $table->string('status', 20);
            $table->foreignId('changed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('changed_at')->useCurrent();
            $table->text('note')->nullable();

            $table->index(['leave_apply_id', 'changed_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('leave_apply_status_histories');
    }
};
