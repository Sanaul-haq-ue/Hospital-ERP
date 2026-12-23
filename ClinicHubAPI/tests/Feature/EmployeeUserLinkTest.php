<?php

namespace Tests\Feature;

use App\Models\administration\Role;
use App\Models\hr\Dept;
use App\Models\hr\Shift;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class EmployeeUserLinkTest extends TestCase
{
    use RefreshDatabase;

    public function test_employee_can_be_saved_without_the_optional_user_link(): void
    {
        [$admin, $department, $shift] = $this->createEmployeeDependencies();
        Sanctum::actingAs($admin);

        $this->postJson('/api/employees/store', $this->employeeData($department, $shift, [
            'user_id' => '',
        ]))
            ->assertCreated()
            ->assertJsonPath('employee.user_id', null);
    }

    public function test_selected_user_is_saved_when_email_and_phone_match(): void
    {
        [$admin, $department, $shift] = $this->createEmployeeDependencies();
        $user = $this->createUser($admin->role_id, 'linked@example.test', '01312345678', 'linked-user');
        Sanctum::actingAs($admin);

        $response = $this->postJson('/api/employees/store', $this->employeeData($department, $shift, [
            'email' => $user->email,
            'phone' => $user->phone,
            'user_id' => $user->id,
        ]))
            ->assertCreated()
            ->assertJsonPath('employee.user_id', $user->id);

        $this->assertDatabaseHas('employees', [
            'id' => $response->json('employee.id'),
            'user_id' => $user->id,
        ]);
    }

    public function test_selected_user_requires_matching_email_and_phone(): void
    {
        [$admin, $department, $shift] = $this->createEmployeeDependencies();
        $user = $this->createUser($admin->role_id, 'linked@example.test', '01312345678', 'linked-user');
        Sanctum::actingAs($admin);

        $this->postJson('/api/employees/store', $this->employeeData($department, $shift, [
            'email' => 'different@example.test',
            'phone' => '01387654321',
            'user_id' => $user->id,
        ]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['email', 'phone']);
    }

    public function test_user_can_only_be_linked_to_one_employee(): void
    {
        [$admin, $department, $shift] = $this->createEmployeeDependencies();
        $user = $this->createUser($admin->role_id, 'linked@example.test', '01312345678', 'linked-user');
        Sanctum::actingAs($admin);

        $this->postJson('/api/employees/store', $this->employeeData($department, $shift, [
            'email' => $user->email,
            'phone' => $user->phone,
            'user_id' => $user->id,
        ]))->assertCreated();

        $user->update([
            'email' => 'updated-linked@example.test',
            'phone' => '01387654321',
        ]);

        $this->postJson('/api/employees/store', $this->employeeData($department, $shift, [
            'email' => $user->email,
            'phone' => $user->phone,
            'user_id' => $user->id,
        ]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['user_id']);
    }

    public function test_update_accepts_the_current_employee_user_link(): void
    {
        [$admin, $department, $shift] = $this->createEmployeeDependencies();
        $user = $this->createUser($admin->role_id, 'linked@example.test', '01312345678', 'linked-user');
        Sanctum::actingAs($admin);

        $employeeId = $this->postJson('/api/employees/store', $this->employeeData($department, $shift, [
            'email' => $user->email,
            'phone' => $user->phone,
            'user_id' => $user->id,
        ]))->assertCreated()->json('employee.id');

        $this->postJson("/api/employees/update/{$employeeId}", $this->employeeData($department, $shift, [
            'name' => 'Updated Employee',
            'email' => $user->email,
            'phone' => $user->phone,
            'user_id' => $user->id,
        ]))
            ->assertOk()
            ->assertJsonPath('message', 'Employee updated successfully.');

        $this->assertDatabaseHas('employees', [
            'id' => $employeeId,
            'user_id' => $user->id,
            'full_name' => 'Updated Employee',
        ]);
    }

    public function test_update_rejects_mismatched_user_email_and_phone(): void
    {
        [$admin, $department, $shift] = $this->createEmployeeDependencies();
        $user = $this->createUser($admin->role_id, 'linked@example.test', '01312345678', 'linked-user');
        Sanctum::actingAs($admin);

        $employeeId = $this->postJson('/api/employees/store', $this->employeeData($department, $shift, [
            'email' => $user->email,
            'phone' => $user->phone,
            'user_id' => $user->id,
        ]))->assertCreated()->json('employee.id');

        $this->postJson("/api/employees/update/{$employeeId}", $this->employeeData($department, $shift, [
            'email' => 'different@example.test',
            'phone' => '01387654321',
            'user_id' => $user->id,
        ]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['email', 'phone']);
    }

    public function test_update_rejects_a_user_linked_to_another_employee(): void
    {
        [$admin, $department, $shift] = $this->createEmployeeDependencies();
        $user = $this->createUser($admin->role_id, 'linked@example.test', '01312345678', 'linked-user');
        Sanctum::actingAs($admin);

        $this->postJson('/api/employees/store', $this->employeeData($department, $shift, [
            'email' => $user->email,
            'phone' => $user->phone,
            'user_id' => $user->id,
        ]))->assertCreated();

        $user->update([
            'email' => 'updated-linked@example.test',
            'phone' => '01387654321',
        ]);
        $employeeId = $this->postJson('/api/employees/store', $this->employeeData($department, $shift))
            ->assertCreated()
            ->json('employee.id');

        $this->postJson("/api/employees/update/{$employeeId}", $this->employeeData($department, $shift, [
            'email' => $user->email,
            'phone' => $user->phone,
            'user_id' => $user->id,
        ]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['user_id']);
    }

    private function createEmployeeDependencies(): array
    {
        $role = Role::create([
            'name' => 'Administrator',
            'dashboard_route' => '/',
        ]);
        $admin = $this->createUser($role->id, 'admin@example.test', '01300000000', 'admin-user');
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

    private function createUser(int $roleId, string $email, string $phone, string $username): User
    {
        return User::create([
            'first_name' => 'Test',
            'last_name' => 'User',
            'email' => $email,
            'phone' => $phone,
            'role_id' => $roleId,
            'username' => $username,
            'password' => 'password',
        ]);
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
            'employment_status' => 1,
        ], $overrides);
    }
}
