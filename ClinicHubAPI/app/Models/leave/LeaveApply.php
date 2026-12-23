<?php

namespace App\Models\leave;

use App\Models\hr\Employee;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class LeaveApply extends Model
{
    protected $hidden = [
        'submission_key',
        'submission_fingerprint',
    ];

    protected $fillable = [
        'submission_key',
        'submission_fingerprint',
        'application_id',
        'employee_id',
        'leave_type_id',
        'duration_scheme',
        'start_date',
        'end_date',
        'reason',
        'contact_phone',
        'alternate_address',
        'attachments',
        'acknowledged_at',
        'status',
        'created_by',
        'edited_by',
        'edited_at',
        'deleted_by',
    ];

    protected function casts(): array
    {
        return [
            'start_date' => 'date:Y-m-d',
            'end_date' => 'date:Y-m-d',
            'attachments' => 'array',
            'acknowledged_at' => 'datetime',
            'edited_at' => 'datetime',
        ];
    }

    public function employee(): BelongsTo
    {
        return $this->belongsTo(Employee::class);
    }

    public function leaveType(): BelongsTo
    {
        return $this->belongsTo(LeaveType::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function editor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'edited_by');
    }

    public function deleter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'deleted_by');
    }

    public function statusHistories(): HasMany
    {
        return $this->hasMany(LeaveApplyStatusHistory::class)
            ->orderBy('id');
    }
}
