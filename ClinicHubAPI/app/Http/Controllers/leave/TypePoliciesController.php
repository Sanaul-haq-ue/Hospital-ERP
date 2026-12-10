<?php

namespace App\Http\Controllers\leave;

use App\Http\Controllers\Controller;
use App\Models\leave\LeaveType;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class TypePoliciesController extends Controller
{

    public function index(Request $request)
    {
        $this->checkPermission($request->user(), 'leaveType.view');

        return LeaveType::query()
            ->with(['creator:id,first_name,last_name', 'editor:id,first_name,last_name'])
            ->latest()
            ->get();
    }

    private function checkPermission(User $user, string $permission): void
    {
        if ($user->role_id === 1) {
            return;
        }

        $hasPermission = $user->role
            && $user->role->permissions()
                ->where('name', $permission)
                ->exists();

        if (!$hasPermission) {
            abort(403, 'You do not have permission to perform this action.');
        }
    }

    public function store(Request $request)
    {
        $this->checkPermission($request->user(), 'leaveType.create');
        
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'code' => ['required', 'string', 'max:20', 'alpha_dash', Rule::unique('leave_types', 'code')],
            'status' => ['required', 'boolean'],
            'description' => ['nullable', 'string', 'max:1000'],
            'paid_type' => ['required', Rule::in(['paid', 'unpaid'])],
            'annual_entitlement' => ['nullable', 'numeric', 'min:0'],
            'max_consecutive_days' => ['nullable', 'integer', 'min:1'],
            'min_advance_notice_days' => ['nullable', 'integer', 'min:0'],
            'carry_forward_allowed' => ['required', 'boolean'],
            'max_carry_forward_days' => ['nullable', 'integer', 'min:0'],
            'expiry_period' => ['nullable', 'string', 'max:100'],
        ]);

        $leaveType = LeaveType::create([
            ...$validated,
            'create_by' => $request->user()->id,
        ]);

        return response()->json(
            $leaveType->load(['creator:id,first_name,last_name', 'editor:id,first_name,last_name']),
            201
        );
    }

    public function update(Request $request, int $id)
    {
        $this->checkPermission($request->user(), 'leaveType.edit');

        $leaveType = LeaveType::findOrFail($id);
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'code' => ['required', 'string', 'max:20', 'alpha_dash', Rule::unique('leave_types', 'code')->ignore($leaveType->id)],
            'status' => ['required', 'boolean'],
            'description' => ['nullable', 'string', 'max:1000'],
            'paid_type' => ['required', Rule::in(['paid', 'unpaid'])],
            'annual_entitlement' => ['nullable', 'numeric', 'min:0'],
            'max_consecutive_days' => ['nullable', 'integer', 'min:1'],
            'min_advance_notice_days' => ['nullable', 'integer', 'min:0'],
            'carry_forward_allowed' => ['required', 'boolean'],
            'max_carry_forward_days' => ['nullable', 'integer', 'min:0'],
            'expiry_period' => ['nullable', 'string', 'max:100'],
        ]);

        $leaveType->update([
            ...$validated,
            'edited_by' => $request->user()->id,
            'edited_at' => now(),
        ]);

        return response()->json(
            $leaveType->load(['creator:id,first_name,last_name', 'editor:id,first_name,last_name'])
        );
    }
}
