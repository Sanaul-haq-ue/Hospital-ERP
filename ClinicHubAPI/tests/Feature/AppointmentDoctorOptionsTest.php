<?php

namespace Tests\Feature;

use App\Models\hr\Dept;
use App\Models\hr\Employee;
use App\Models\hr\Shift;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AppointmentDoctorOptionsTest extends TestCase
{
    use RefreshDatabase;

    public function test_doctor_options_include_only_doctors_with_supported_employment_statuses(): void
    {
        $this->withoutMiddleware();

        $department = Dept::create([
            'department_code' => 'CARD',
            'name' => 'Cardiology',
        ]);
        $shift = Shift::create(['shift_name' => 'Day Shift']);

        foreach ([1, 2, 3] as $status) {
            $this->createEmployee($department, $shift, [
                'employee_code' => "DOC-{$status}",
                'full_name' => "Doctor {$status}",
                'employment_status' => $status,
            ]);
        }

        $this->createEmployee($department, $shift, [
            'employee_code' => 'DOC-INACTIVE',
            'full_name' => 'Inactive Doctor',
            'employment_status' => 4,
        ]);
        $this->createEmployee($department, $shift, [
            'employee_code' => 'EMP-OTHER',
            'full_name' => 'Other Employee',
            'is_doctor' => false,
        ]);
        $deletedDoctor = $this->createEmployee($department, $shift, [
            'employee_code' => 'DOC-DELETED',
            'full_name' => 'Deleted Doctor',
        ]);
        $deletedDoctor->delete();

        $response = $this->getJson('/api/appointment/doctor/get')
            ->assertOk()
            ->assertJsonCount(3, 'doctors')
            ->assertJsonPath('doctors.0.name', 'Doctor 1')
            ->assertJsonPath('doctors.0.qualification', 'MBBS')
            ->assertJsonPath('doctors.0.department', 'Cardiology')
            ->assertJsonPath('doctors.0.shift', 'Day Shift')
            ->assertJsonPath('doctors.0.designation', 'Consultant')
            ->assertJsonPath('doctors.0.employment_status', 1);

        $this->assertSame(
            ['Doctor 1', 'Doctor 2', 'Doctor 3'],
            array_column($response->json('doctors'), 'name')
        );
        $this->assertSame([
            'employee_id',
            'name',
            'qualification',
            'department',
            'shift',
            'designation',
            'employment_status',
        ], array_keys($response->json('doctors.0')));
    }

    private function createEmployee(Dept $department, Shift $shift, array $attributes = []): Employee
    {
        $employeeCode = $attributes['employee_code'] ?? 'DOC-DEFAULT';

        return Employee::create(array_merge([
            'employee_code' => $employeeCode,
            'full_name' => 'Doctor',
            'gender' => 'other',
            'phone' => '01712345678',
            'email' => strtolower($employeeCode) . '@example.test',
            'dept_id' => $department->id,
            'shift_id' => $shift->id,
            'designation' => 'Consultant',
            'qualification' => 'MBBS',
            'is_doctor' => true,
            'employment_status' => 1,
        ], $attributes));
    }
}
