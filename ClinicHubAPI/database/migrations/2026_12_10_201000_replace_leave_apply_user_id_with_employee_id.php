<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $unlinkedApplications = DB::table('leave_applies')
            ->whereNotNull('user_id')
            ->whereNotIn('user_id', DB::table('employees')->select('user_id')->whereNotNull('user_id'))
            ->count();

        if ($unlinkedApplications > 0) {
            throw new RuntimeException(
                "Cannot replace leave_applies.user_id: {$unlinkedApplications} application(s) belong to users without an employee record. Link those users to employees, then rerun the migration."
            );
        }

        Schema::table('leave_applies', function (Blueprint $table) {
            $table->foreignId('employee_id')
                ->nullable()
                ->after('application_id')
                ->constrained('employees')
                ->nullOnDelete();
        });

        DB::statement(
            'UPDATE leave_applies
            SET employee_id = (
                SELECT employees.id
                FROM employees
                WHERE employees.user_id = leave_applies.user_id
                LIMIT 1
            )
            WHERE user_id IS NOT NULL'
        );

        Schema::table('leave_applies', function (Blueprint $table) {
            $table->dropConstrainedForeignId('user_id');
        });
    }

    public function down(): void
    {
        $unmappedApplications = DB::table('leave_applies')
            ->whereNotNull('employee_id')
            ->whereNotIn('employee_id', DB::table('employees')->whereNotNull('user_id')->select('id'))
            ->count();

        if ($unmappedApplications > 0) {
            throw new RuntimeException(
                "Cannot restore leave_applies.user_id: {$unmappedApplications} application(s) belong to employees without a linked user."
            );
        }

        Schema::table('leave_applies', function (Blueprint $table) {
            $table->foreignId('user_id')
                ->nullable()
                ->after('application_id')
                ->constrained('users')
                ->nullOnDelete();
        });

        DB::statement(
            'UPDATE leave_applies
            SET user_id = (
                SELECT employees.user_id
                FROM employees
                WHERE employees.id = leave_applies.employee_id
                LIMIT 1
            )
            WHERE employee_id IS NOT NULL'
        );

        Schema::table('leave_applies', function (Blueprint $table) {
            $table->dropConstrainedForeignId('employee_id');
        });
    }
};
