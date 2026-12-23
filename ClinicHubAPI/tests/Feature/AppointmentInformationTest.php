<?php

namespace Tests\Feature;

use App\Models\appointment\AppointmentType;
use App\Models\appointment\Configuration;
use App\Models\administration\Role;
use App\Models\hr\Dept;
use App\Models\hr\Employee;
use App\Models\hr\Shift;
use App\Models\hr\ShiftDay;
use App\Models\leave\LeaveApply;
use App\Models\leave\LeaveType;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AppointmentInformationTest extends TestCase
{
    use RefreshDatabase;

    public function test_information_returns_appointment_types_configurations_and_non_deleted_leave_dates(): void
    {
        $this->withoutMiddleware();

        $role = Role::create(['name' => 'Test role']);
        $user = User::create([
            'first_name' => 'Test',
            'email' => 'appointment-info@example.test',
            'role_id' => $role->id,
            'username' => 'appointment-info-test',
            'password' => 'password',
        ]);
        $department = Dept::create([
            'department_code' => 'INFO',
            'name' => 'Information',
        ]);
        $shift = Shift::create(['shift_name' => 'Day Shift']);
        ShiftDay::create([
            'shift_id' => $shift->id,
            'day' => 'Monday',
            'start_time' => '08:00:00',
            'end_time' => '16:00:00',
            'is_work_day' => true,
        ]);
        $employee = Employee::create([
            'employee_code' => 'INFO-001',
            'full_name' => 'Information Doctor',
            'gender' => 'other',
            'phone' => '01712345678',
            'email' => 'information-doctor@example.test',
            'dept_id' => $department->id,
            'shift_id' => $shift->id,
            'designation' => 'Consultant',
            'qualification' => 'MBBS',
            'is_doctor' => true,
            'employment_status' => 1,
        ]);
        $nonDoctor = Employee::create([
            'employee_code' => 'INFO-002',
            'full_name' => 'Information Employee',
            'gender' => 'other',
            'phone' => '01712345679',
            'email' => 'information-employee@example.test',
            'dept_id' => $department->id,
            'shift_id' => $shift->id,
            'designation' => 'Nurse',
            'qualification' => 'RN',
            'is_doctor' => false,
            'employment_status' => 1,
        ]);
        $appointmentType = AppointmentType::create([
            'name' => 'Consultation',
            'is_active' => true,
        ]);
        AppointmentType::create([
            'name' => 'Inactive consultation',
            'is_active' => false,
        ]);
        Configuration::create([
            'doctor_id' => $employee->id,
            'appointment_type_id' => $appointmentType->id,
            'duration' => 30,
            'price' => 125,
            'status' => true,
        ]);
        $leaveType = LeaveType::create([
            'name' => 'Annual leave',
            'code' => 'ANNUAL',
            'paid_type' => 'paid',
            'create_by' => $user->id,
        ]);
        $leaveApplication = [
            'submission_key' => 'a9a0e938-c702-4b6d-8d7f-97b0214489ef',
            'submission_fingerprint' => str_repeat('a', 64),
            'application_id' => 'LV-2026-0001',
            'employee_id' => $employee->id,
            'leave_type_id' => $leaveType->id,
            'duration_scheme' => 'full_day',
            'start_date' => '2026-12-24',
            'end_date' => '2026-12-26',
            'reason' => 'Scheduled leave',
            'acknowledged_at' => now(),
            'status' => 'approved',
        ];
        LeaveApply::create($leaveApplication);
        LeaveApply::create(array_merge($leaveApplication, [
            'submission_key' => 'a9a0e938-c702-4b6d-8d7f-97b0214489ed',
            'submission_fingerprint' => str_repeat('b', 64),
            'application_id' => 'LV-2026-0002',
            'deleted_by' => $user->id,
        ]));
        LeaveApply::create(array_merge($leaveApplication, [
            'submission_key' => 'a9a0e938-c702-4b6d-8d7f-97b0214489ee',
            'submission_fingerprint' => str_repeat('c', 64),
            'application_id' => 'LV-2026-0003',
            'employee_id' => $nonDoctor->id,
        ]));

        $response = $this->getJson('/api/appointment/information')
            ->assertOk()
            ->assertJsonCount(1, 'appointment_types')
            ->assertJsonCount(1, 'configurations')
            ->assertJsonCount(1, 'leave_applications')
            ->assertJsonCount(1, 'employees')
            ->assertJsonCount(1, 'shifts')
            ->assertJsonCount(1, 'shift_days');

        $this->assertSame(['id', 'name'], array_keys($response->json('appointment_types.0')));
        $this->assertSame(['doctor_id', 'appointment_type_id', 'duration', 'price', 'status'], array_keys($response->json('configurations.0')));
        $this->assertSame(['employee_id', 'start_date', 'end_date', 'status'], array_keys($response->json('leave_applications.0')));
        $this->assertSame($appointmentType->id, $response->json('appointment_types.0.id'));
        $this->assertSame('Consultation', $response->json('appointment_types.0.name'));
        $this->assertSame($employee->id, $response->json('configurations.0.doctor_id'));
        $this->assertSame($appointmentType->id, $response->json('configurations.0.appointment_type_id'));
        $this->assertSame(30, $response->json('configurations.0.duration'));
        $this->assertEquals('125.00', $response->json('configurations.0.price'));
        $this->assertTrue($response->json('configurations.0.status'));
        $this->assertSame($employee->id, $response->json('leave_applications.0.employee_id'));
        $this->assertSame('2026-12-24', $response->json('leave_applications.0.start_date'));
        $this->assertSame('2026-12-26', $response->json('leave_applications.0.end_date'));
        $this->assertSame('approved', $response->json('leave_applications.0.status'));
    }
}
