<?php

namespace App\Models\appointment;

use Illuminate\Database\Eloquent\Model;

class Patient extends Model
{
    protected $fillable = [
        'name',
        'phone',
        'gender',
        'date_of_birth',
        'email',
    ];
}
