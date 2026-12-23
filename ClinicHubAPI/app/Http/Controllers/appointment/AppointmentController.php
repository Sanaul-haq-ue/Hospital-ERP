<?php

namespace App\Http\Controllers\appointment;

use App\Http\Controllers\Controller;
use App\Models\appointment\AppointmentType;
use App\Models\appointment\Configuration;
use App\Models\hr\Employee;
use App\Models\hr\Shift;
use App\Models\hr\ShiftDay;
use App\Models\leave\LeaveApply;
use Illuminate\Http\Request;

class AppointmentController extends Controller
{
    public function getInformation()
    {
        return response()->json([
            'appointment_types' => AppointmentType::query()
                ->where('is_active', 1)
                ->orderBy('name')
                ->get(['id', 'name']),
            'configurations' => Configuration::query()
                ->where('status', 1)
                ->get(['doctor_id', 'appointment_type_id', 'duration', 'price', 'status']),
            'leave_applications' => LeaveApply::query()
                ->whereNull('deleted_by')
                ->where('status', 'approved')
                ->whereHas('employee', fn ($query) => $query
                    ->where('is_doctor', 1)
                    ->whereIn('employment_status', [1, 2, 3]))
                ->get(['employee_id', 'start_date', 'end_date', 'status']),
            'employees' => Employee::query()
                ->where('is_doctor', 1)
                ->whereIn('employment_status', [1, 2, 3])
                ->get(['id', 'shift_id', 'employment_status']),
            'shifts' => Shift::query()
                ->whereNull('deleted_by')
                ->where('is_active', 1)
                ->get(['id', 'shift_name']),
            'shift_days' => ShiftDay::query()
                ->whereHas('shift', fn ($query) => $query
                    ->whereNull('deleted_by')
                    ->where('is_active', 1))
                ->get(['shift_id', 'day', 'start_time', 'end_time', 'is_work_day']),
        ]);
    }

    public function getDoctors()
    {
        $doctors = Employee::query()
            ->where('is_doctor', true)
            ->whereIn('employment_status', [1, 2, 3])
            ->with([
                'department:id,name',
                'shift:id,shift_name',
            ])
            ->orderBy('full_name')
            ->get([
                'id',
                'full_name',
                'qualification',
                'dept_id',
                'shift_id',
                'designation',
                'employment_status',
            ])
            ->map(fn (Employee $employee) => [
                'employee_id' => $employee->id,
                'name' => $employee->full_name,
                'qualification' => $employee->qualification,
                'department' => $employee->department?->name,
                'shift' => $employee->shift?->shift_name,
                'designation' => $employee->designation,
                'employment_status' => $employee->employment_status,
            ])
            ->values();

        return response()->json([
            'doctors' => $doctors,
        ]);
    }
}
