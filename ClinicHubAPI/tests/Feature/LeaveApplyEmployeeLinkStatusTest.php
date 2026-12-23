<?php

namespace Tests\Feature;

use App\Models\administration\Role;
use App\Models\hr\Employee;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class LeaveApplyEmployeeLinkStatusTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_reports_when_the_authenticated_user_has_no_employee_link(): void
    {
        $user = $this->createUser();
        Sanctum::actingAs($user);

        $this->getJson('/api/leave-apply/employee-link-status')
            ->assertOk()
            ->assertExactJson([
                'status' => 'not_linked',
                'employee_count' => 0,
            ]);
    }

    public function test_it_reports_a_single_employee_link(): void
    {
        $user = $this->createUser();
        $this->createEmployee($user, 'EMP-000001');
        Sanctum::actingAs($user);

        $this->getJson('/api/leave-apply/employee-link-status')
            ->assertOk()
            ->assertExactJson([
                'status' => 'linked',
                'employee_count' => 1,
            ]);
    }

    public function test_it_reports_duplicate_employee_links(): void
    {
        Schema::table('employees', function (Blueprint $table) {
            $table->dropUnique(['user_id']);
        });

        $user = $this->createUser();
        $this->createEmployee($user, 'EMP-000001');
        $this->createEmployee($user, 'EMP-000002');
        Sanctum::actingAs($user);

        $this->getJson('/api/leave-apply/employee-link-status')
            ->assertOk()
            ->assertExactJson([
                'status' => 'multiple_employees',
                'employee_count' => 2,
            ]);
    }

    private function createUser(): User
    {
        $role = Role::create([
            'name' => 'Employee',
            'dashboard_route' => '/',
        ]);

        return User::create([
            'first_name' => 'Test',
            'last_name' => 'Employee',
            'email' => 'employee@example.test',
            'role_id' => $role->id,
            'username' => 'test-employee',
            'password' => 'password',
        ]);
    }

    private function createEmployee(User $user, string $employeeCode): Employee
    {
        return Employee::create([
            'employee_code' => $employeeCode,
            'full_name' => $employeeCode,
            'gender' => 'other',
            'phone' => $employeeCode === 'EMP-000001' ? '01311111111' : '01322222222',
            'email' => strtolower($employeeCode) . '@example.test',
            'user_id' => $user->id,
            'designation' => 'Clinician',
            'experience_years' => 1,
        ]);
    }
}
