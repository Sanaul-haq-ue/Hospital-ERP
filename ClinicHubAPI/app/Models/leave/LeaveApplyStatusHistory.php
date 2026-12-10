<?php

namespace App\Models\leave;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LeaveApplyStatusHistory extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'leave_apply_id',
        'status',
        'changed_by',
        'changed_at',
        'note',
    ];

    protected function casts(): array
    {
        return [
            'changed_at' => 'datetime',
        ];
    }

    public function leaveApply(): BelongsTo
    {
        return $this->belongsTo(LeaveApply::class);
    }

    public function actor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'changed_by');
    }
}
