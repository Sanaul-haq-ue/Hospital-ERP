<?php

namespace Tests\Feature;

use App\Models\administration\Role;
use App\Models\hr\Dept;
use App\Models\hr\Shift;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class EmployeeEmploymentStatusTest extends TestCase
{
    use RefreshDatabase;

    public function test_store_requires_a_supported_employment_status(): void
    {
        [$admin, $department, $shift] = $this->createDependencies();
        Sanctum::actingAs($admin);
        $data = $this->employeeData($department, $shift);

        $this->postJson('/api/employees/store', $data)
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['employment_status']);

        $data['employment_status'] = 8;
        $this->postJson('/api/employees/store', $data)
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['employment_status']);
    }

    public function test_store_persists_the_selected_employment_status(): void
    {
        [$admin, $department, $shift] = $this->createDependencies();
        Sanctum::actingAs($admin);

        $response = $this->postJson('/api/employees/store', $this->employeeData($department, $shift, [
            'employment_status' => 2,
        ]))
            ->assertCreated()
            ->assertJsonPath('employee.employment_status', 2);

        $this->assertDatabaseHas('employees', [
            'id' => $response->json('employee.id'),
            'employment_status' => 2,
        ]);
    }

    public function test_update_requires_a_supported_employment_status(): void
    {
        [$admin, $department, $shift] = $this->createDependencies();
        Sanctum::actingAs($admin);
        $data = $this->employeeData($department, $shift, [
            'employment_status' => 2,
        ]);
        $employeeId = $this->postJson('/api/employees/store', $data)
            ->assertCreated()
            ->json('employee.id');

        unset($data['employment_status']);
        $this->postJson("/api/employees/update/{$employeeId}", $data)
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['employment_status']);

        $data['employment_status'] = 8;
        $this->postJson("/api/employees/update/{$employeeId}", $data)
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['employment_status']);
    }

    public function test_update_persists_the_selected_employment_status(): void
    {
        [$admin, $department, $shift] = $this->createDependencies();
        Sanctum::actingAs($admin);
        $employeeData = $this->employeeData($department, $shift, [
            'employment_status' => 2,
        ]);
        $employeeId = $this->postJson('/api/employees/store', $employeeData)
            ->assertCreated()
            ->json('employee.id');

        $employeeData['employment_status'] = 5;
        $this->postJson("/api/employees/update/{$employeeId}", $employeeData)
            ->assertOk();

        $this->assertDatabaseHas('employees', [
            'id' => $employeeId,
            'employment_status' => 5,
        ]);
    }

    private function createDependencies(): array
    {
        $role = Role::create([
            'name' => 'Administrator',
            'dashboard_route' => '/',
        ]);
        $admin = User::create([
            'first_name' => 'Admin',
            'last_name' => 'User',
            'email' => 'admin@example.test',
            'role_id' => $role->id,
            'username' => 'admin-user',
            'password' => 'password',
        ]);
        $department = Dept::create([
            'department_code' => '1',
            'name' => 'Clinical',
            'is_active' => true,
        ]);
        $shift = Shift::create([
            'shift_name' => 'Day Shift',
            'is_active' => true,
        ]);

        return [$admin, $department, $shift];
    }

    private function employeeData(Dept $department, Shift $shift, array $overrides = []): array
    {
        return array_merge([
            'name' => 'Employee Person',
            'gender' => 'male',
            'phone' => '01311111111',
            'email' => 'employee@example.test',
            'dept_id' => $department->id,
            'shift_id' => $shift->id,
            'designation' => 'Clinician',
            'experience_years' => 3,
        ], $overrides);
    }
}
