<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('leave_types', function (Blueprint $table) {
            $table->id();
            $table->string('name', 100);
            $table->string('code', 20)->unique();
            $table->boolean('status')->default(true);
            $table->text('description')->nullable();
            $table->string('paid_type', 10);
            $table->decimal('annual_entitlement', 8, 2)->nullable();
            $table->unsignedInteger('max_consecutive_days')->nullable();
            $table->unsignedInteger('min_advance_notice_days')->nullable();
            $table->boolean('carry_forward_allowed')->default(false);
            $table->unsignedInteger('max_carry_forward_days')->nullable();
            $table->string('expiry_period', 100)->nullable();
            $table->foreignId('create_by')->constrained('users')->restrictOnDelete();
            $table->foreignId('edited_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('edited_at')->nullable();
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('leave_types');
    }
};
