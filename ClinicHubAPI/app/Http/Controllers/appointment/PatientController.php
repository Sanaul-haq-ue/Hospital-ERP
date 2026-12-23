<?php

namespace App\Http\Controllers\appointment;

use App\Http\Controllers\Controller;
use App\Models\appointment\Patient;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;

class PatientController extends Controller
{
    public function search(Request $request)
    {
        $validated = $request->validate([
            'query' => 'required|string|min:2|max:100',
        ]);

        $term = trim($validated['query']);
        $patientId = preg_replace('/^P-/i', '', $term);

        $patients = Patient::query()
            ->select(['id', 'name', 'phone', 'gender'])
            ->where(function ($query) use ($term, $patientId) {
                $query->where('name', 'like', "%{$term}%")
                    ->orWhere('phone', 'like', "%{$term}%");

                if (ctype_digit($patientId)) {
                    $query->orWhere('id', (int) $patientId);
                }
            })
            ->orderBy('name')
            ->limit(10)
            ->get();

        return response()->json([
            'patients' => $patients,
        ]);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'phone' => ['required', 'string', 'size:11', 'regex:/^01[3-9]\d{8}$/', 'unique:patients,phone'],
            'gender' => 'nullable|in:male,female,other',
            'date_of_birth' => 'nullable|date',
            'email' => 'nullable|email|max:255|unique:patients,email',
        ]);

        try {
            $patient = Patient::create($validated);
        } catch (QueryException $exception) {
            report($exception);

            return response()->json([
                'message' => 'The patient could not be saved. Please try again.',
            ], 500);
        }

        return response()->json([
            'message' => 'Patient saved successfully.',
            'patient' => $patient,
        ], 201);
    }
}
