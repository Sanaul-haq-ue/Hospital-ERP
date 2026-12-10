<?php

namespace App\Models\leave;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use App\Models\User;

class LeaveType extends Model
{
    protected $table = 'leave_types';

    protected $fillable = [
        'name',
        'code',
        'status',
        'description',
        'paid_type',
        'annual_entitlement',
        'max_consecutive_days',
        'min_advance_notice_days',
        'carry_forward_allowed',
        'max_carry_forward_days',
        'expiry_period',
        'create_by',
        'edited_by',
        'edited_at',
    ];

    protected function casts(): array
    {
        return [
            'status' => 'boolean',
            'annual_entitlement' => 'decimal:2',
            'max_consecutive_days' => 'integer',
            'min_advance_notice_days' => 'integer',
            'carry_forward_allowed' => 'boolean',
            'max_carry_forward_days' => 'integer',
            'edited_at' => 'datetime',
        ];
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'create_by');
    }

    public function editor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'edited_by');
    }
}
