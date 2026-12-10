<?php

namespace Tests\Feature;

use App\Models\administration\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class EmployeeUserOptionsTest extends TestCase
{
    use RefreshDatabase;

    public function test_employee_user_options_returns_only_active_users_with_display_fields(): void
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
        $activeUser = User::create([
            'first_name' => 'Active',
            'last_name' => 'Person',
            'email' => 'active@example.test',
            'role_id' => $role->id,
            'username' => 'active-person',
            'password' => 'password',
            'is_active' => true,
        ]);
        User::create([
            'first_name' => 'Inactive',
            'last_name' => 'Person',
            'email' => 'inactive@example.test',
            'role_id' => $role->id,
            'username' => 'inactive-person',
            'password' => 'password',
            'is_active' => false,
        ]);
        Sanctum::actingAs($admin);

        $this->getJson('/api/employees/user-options')
            ->assertOk()
            ->assertExactJson([
                [
                    'id' => $activeUser->id,
                    'first_name' => 'Active',
                    'last_name' => 'Person',
                    'email' => 'active@example.test',
                ],
                [
                    'id' => $admin->id,
                    'first_name' => 'Admin',
                    'last_name' => 'User',
                    'email' => 'admin@example.test',
                ],
            ]);
    }
}
