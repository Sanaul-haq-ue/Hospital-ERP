<?php

namespace App\Http\Controllers\leave;

use App\Http\Controllers\Controller;
use App\Models\hr\Employee;
use App\Models\leave\LeaveApply;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Throwable;

class LeaveApplyController extends Controller
{
    private function checkPermission(User $user, string $permission): void
    {
        if ($user->role_id === 1) {
            return;
        }

        $hasPermission = $user->role
            && $user->role->permissions()
                ->where('name', $permission)
                ->exists();

        if (! $hasPermission) {
            abort(403, 'You do not have permission to perform this action.');
        }
    }

    public function employeeLinkStatus(Request $request): JsonResponse
    {
        $employeeCount = Employee::query()
            ->where('user_id', $request->user()->id)
            ->count();

        return response()->json([
            'status' => match ($employeeCount) {
                0 => 'not_linked',
                1 => 'linked',
                default => 'multiple_employees',
            },
            'employee_count' => $employeeCount,
        ]);
    }

    private function employeeForUser(User $user): Employee
    {
        $employees = Employee::query()
            ->where('user_id', $user->id)
            ->limit(2)
            ->get();

        abort_if($employees->isEmpty(), 403, 'Your account is not linked to an employee record.');
        abort_if($employees->count() > 1, 409, 'More than one employee record is linked to your account.');

        return $employees->first();
    }

    public function index(Request $request)
    {
        $this->checkPermission($request->user(), 'leaveApply.view');
        $employee = $this->employeeForUser($request->user());

        return LeaveApply::query()
            ->with([
                'leaveType:id,name',
                'employee:id,full_name,phone,user_id',
                'employee.user:id,first_name,last_name,email',
                'statusHistories.actor:id,first_name,last_name,email',
            ])
            ->where('employee_id', $employee->id)
            ->whereNull('deleted_by')
            ->orderByDesc('created_at')
            ->get([
                'id',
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
                'created_at',
                'edited_at',
            ])
            ->map(fn (LeaveApply $application) => $this->prepareApplicationForResponse($application));
    }

    public function years(): JsonResponse
    {
        return response()->json(
            DB::table('leave_application_sequences')
                ->orderByDesc('year')
                ->pluck('year')
        );
    }

    public function requestCancellation(Request $request, string $applicationId): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'reason' => ['sometimes', 'nullable', 'string', 'max:1000'],
        ]);
        $validated = $validator->validate();
        $employee = $this->employeeForUser($request->user());

        $application = DB::transaction(function () use ($applicationId, $request, $validated, $employee) {
            $application = LeaveApply::query()
                ->where('application_id', $applicationId)
                ->where('employee_id', $employee->id)
                ->whereNull('deleted_by')
                ->lockForUpdate()
                ->firstOrFail();

            if ($application->status === 'pending') {
                $application->status = 'cancelled';
                $historyNote = 'Application cancelled by applicant';
            } elseif ($application->status === 'approved') {
                $today = now()->toDateString();
                if (
                    $application->start_date->toDateString() <= $today
                    && $application->end_date->toDateString() >= $today
                ) {
                    abort(422, 'This approved leave is currently ongoing and cannot be cancelled.');
                }

                $reason = trim((string) ($validated['reason'] ?? ''));
                if ($reason === '') {
                    throw ValidationException::withMessages([
                        'reason' => 'A cancellation reason is required.',
                    ]);
                }

                $application->status = 'cancel request';
                $historyNote = $reason;
            } else {
                abort(422, 'This leave application cannot be cancelled in its current status.');
            }

            $application->save();
            $application->statusHistories()->create([
                'status' => $application->status,
                'changed_by' => $request->user()->id,
                'changed_at' => now(),
                'note' => $historyNote,
            ]);

            return $application->fresh();
        });

        return response()->json($this->prepareApplicationForResponse($application));
    }

    public function update(Request $request, string $applicationId): JsonResponse
    {
        $this->checkPermission($request->user(), 'leaveApply.edit');
        $employee = $this->employeeForUser($request->user());

        $validator = Validator::make($request->all(), [
            'leave_type_id' => [
                'required',
                'integer',
                Rule::exists('leave_types', 'id')->where('status', true),
            ],
            'duration_scheme' => ['required', Rule::in(['single-day', 'first-half', 'last-half', 'multiple-days'])],
            'start_date' => ['required', 'date_format:Y-m-d'],
            'end_date' => ['required', 'date_format:Y-m-d', 'after_or_equal:start_date'],
            'reason' => ['required', 'string', 'max:500'],
            'contact_phone' => ['nullable', 'string', 'max:30'],
            'alternate_address' => ['nullable', 'string', 'max:1000'],
            'remove_attachments' => ['sometimes', 'array', 'max:4'],
            'remove_attachments.*' => ['required', 'string', 'distinct', 'max:255'],
            'attachments' => ['nullable', 'array', 'max:4'],
            'attachments.*' => ['file', 'mimes:pdf,jpg,jpeg,png', 'max:2048'],
        ]);

        $validator->after(function ($validator) use ($request) {
            if (
                $request->input('duration_scheme') !== 'multiple-days'
                && $request->input('start_date') !== $request->input('end_date')
            ) {
                $validator->errors()->add('end_date', 'End date must match the selected date for this duration scheme.');
            }
        });

        $validated = $validator->validate();
        $user = $request->user();
        $newFiles = $request->file('attachments', []);
        $storedFiles = [];
        $removedFiles = [];

        try {
            $application = DB::transaction(function () use (
                $applicationId,
                $newFiles,
                $user,
                $employee,
                $validated,
                &$storedFiles,
                &$removedFiles
            ) {
                $application = LeaveApply::query()
                    ->where('application_id', $applicationId)
                    ->where('employee_id', $employee->id)
                    ->whereNull('deleted_by')
                    ->lockForUpdate()
                    ->firstOrFail();

                if ($application->status !== 'pending') {
                    abort(422, 'Only pending leave applications can be updated.');
                }

                $existingFiles = array_values($application->attachments ?? []);
                $removeNames = $validated['remove_attachments'] ?? [];
                $existingNames = array_map('basename', $existingFiles);
                foreach ($removeNames as $name) {
                    if (! in_array($name, $existingNames, true)) {
                        throw ValidationException::withMessages([
                            'remove_attachments' => 'A selected supporting document no longer exists.',
                        ]);
                    }
                }

                $removeLookup = array_fill_keys($removeNames, true);
                $retainedFiles = [];
                foreach ($existingFiles as $path) {
                    if (isset($removeLookup[basename($path)])) {
                        $removedFiles[] = $path;
                    } else {
                        $retainedFiles[] = $path;
                    }
                }

                if (count($retainedFiles) + count($newFiles) > 4) {
                    throw ValidationException::withMessages([
                        'attachments' => 'You can attach up to 4 supporting documents.',
                    ]);
                }

                $newPaths = [];
                $directory = 'assets/user/leave doucument/'.$user->id;
                $usedAttachmentNumbers = [];
                foreach ($existingFiles as $existingPath) {
                    if (preg_match(
                        '/^'.preg_quote($application->application_id, '/').'-(\d+)\./',
                        basename($existingPath),
                        $matches
                    )) {
                        $usedAttachmentNumbers[] = (int) $matches[1];
                    }
                }

                $fileNumber = 1;
                foreach ($newFiles as $file) {
                    do {
                        $currentFileNumber = $fileNumber++;
                        $filename = sprintf(
                            '%s-%02d.%s',
                            $application->application_id,
                            $currentFileNumber,
                            $file->extension()
                        );
                        $path = $directory.'/'.$filename;
                    } while (
                        in_array($currentFileNumber, $usedAttachmentNumbers, true)
                        || in_array($path, $retainedFiles, true)
                        || Storage::disk('local')->exists($path)
                    );

                    $usedAttachmentNumbers[] = $currentFileNumber;
                    $storedFiles[] = $path;
                    $storedPath = $file->storeAs($directory, $filename, 'local');
                    if ($storedPath === false || $storedPath !== $path) {
                        throw new RuntimeException('Could not store a supporting document.');
                    }
                    $newPaths[] = $storedPath;
                }

                $application->fill([
                    'leave_type_id' => $validated['leave_type_id'],
                    'duration_scheme' => $validated['duration_scheme'],
                    'start_date' => $validated['start_date'],
                    'end_date' => $validated['end_date'],
                    'reason' => $validated['reason'],
                    'contact_phone' => $validated['contact_phone'] ?? null,
                    'alternate_address' => $validated['alternate_address'] ?? null,
                    'attachments' => [...$retainedFiles, ...$newPaths],
                    'edited_by' => $user->id,
                    'edited_at' => now(),
                ])->save();

                return $application->fresh();
            });
        } catch (Throwable $exception) {
            $cleanupSucceeded = $storedFiles === [] || Storage::disk('local')->delete($storedFiles);
            if (! $cleanupSucceeded) {
                $cleanupException = new RuntimeException(
                    'The failed update left supporting documents that could not be removed.',
                    0,
                    $exception
                );
                report($cleanupException);
                throw $cleanupException;
            }

            throw $exception;
        }

        if ($removedFiles !== [] && ! Storage::disk('local')->delete($removedFiles)) {
            $cleanupException = new RuntimeException(
                'The application was updated, but removed supporting documents could not be deleted.'
            );
            report($cleanupException);
            throw $cleanupException;
        }

        return response()->json($this->prepareApplicationForResponse($application));
    }

    public function downloadAttachment(Request $request, string $applicationId, int $attachmentNumber)
    {
        abort_if($attachmentNumber < 1 || $attachmentNumber > 4, 404);
        $employee = $this->employeeForUser($request->user());

        $leaveApply = LeaveApply::query()
            ->where('application_id', $applicationId)
            ->where('employee_id', $employee->id)
            ->firstOrFail();

        $attachmentPath = $leaveApply->attachments[$attachmentNumber - 1] ?? null;
        abort_if(
            ! $attachmentPath || ! Storage::disk('local')->exists($attachmentPath),
            404
        );

        return Storage::disk('local')->download($attachmentPath, basename($attachmentPath));
    }

    public function store(Request $request)
    {
        $this->checkPermission($request->user(), 'leaveApply.create');
        $user = $request->user();
        $employee = $this->employeeForUser($user);

        $validator = Validator::make($request->all(), [
            'submission_key' => ['required', 'uuid'],
            'leave_type_id' => [
                'required',
                'integer',
                Rule::exists('leave_types', 'id')->where('status', true),
            ],
            'duration_scheme' => ['required', Rule::in(['single-day', 'first-half', 'last-half', 'multiple-days'])],
            'start_date' => ['required', 'date_format:Y-m-d'],
            'end_date' => ['required', 'date_format:Y-m-d', 'after_or_equal:start_date'],
            'reason' => ['required', 'string', 'max:500'],
            'contact_phone' => ['nullable', 'string', 'max:30'],
            'alternate_address' => ['nullable', 'string', 'max:1000'],
            'acknowledged' => ['accepted'],
            'attachments' => ['nullable', 'array', 'max:4'],
            'attachments.*' => ['file', 'mimes:pdf,jpg,jpeg,png', 'max:2048'],
        ]);

        $validator->after(function ($validator) use ($request) {
            if (
                $request->input('duration_scheme') !== 'multiple-days'
                && $request->input('start_date') !== $request->input('end_date')
            ) {
                $validator->errors()->add('end_date', 'End date must match the selected date for this duration scheme.');
            }
        });

        $validated = $validator->validate();
        $files = $request->file('attachments', []);
        $submissionKey = $validated['submission_key'];
        $submissionFingerprint = $this->submissionFingerprint($validated, $files, $user->id);
        $existingSubmission = LeaveApply::query()
            ->where('submission_key', $submissionKey)
            ->first();

        if ($existingSubmission) {
            return $this->respondToExistingSubmission(
                $existingSubmission,
                $employee->id,
                $submissionFingerprint
            );
        }

        $applicationYear = now()->year;
        $storedFiles = [];

        try {
            $leaveApply = DB::transaction(function () use (
                $applicationYear,
                $files,
                $submissionFingerprint,
                $submissionKey,
                $user,
                $employee,
                $validated,
                &$storedFiles
            ) {
                DB::table('leave_application_sequences')->insertOrIgnore([
                    'year' => $applicationYear,
                    'last_number' => 0,
                ]);

                $sequence = DB::table('leave_application_sequences')
                    ->where('year', $applicationYear)
                    ->lockForUpdate()
                    ->first();

                $nextNumber = $sequence->last_number + 1;
                DB::table('leave_application_sequences')
                    ->where('year', $applicationYear)
                    ->update(['last_number' => $nextNumber]);

                $applicationId = sprintf('%d-0%d', $applicationYear, $nextNumber);
                $attachments = [];

                foreach ($files as $index => $file) {
                    $filename = sprintf('%s-%02d.%s', $applicationId, $index + 1, $file->extension());
                    $directory = 'assets/user/leave doucument/'.$user->id;
                    $expectedPath = $directory.'/'.$filename;
                    $storedFiles[] = $expectedPath;
                    $path = $file->storeAs($directory, $filename, 'local');

                    if ($path === false || $path !== $expectedPath) {
                        throw new RuntimeException('Could not store a supporting document.');
                    }

                    $attachments[] = $path;
                }

                $application = LeaveApply::create([
                    'submission_key' => $submissionKey,
                    'submission_fingerprint' => $submissionFingerprint,
                    'application_id' => $applicationId,
                    'employee_id' => $employee->id,
                    'leave_type_id' => $validated['leave_type_id'],
                    'duration_scheme' => $validated['duration_scheme'],
                    'start_date' => $validated['start_date'],
                    'end_date' => $validated['end_date'],
                    'reason' => $validated['reason'],
                    'contact_phone' => $validated['contact_phone'] ?? null,
                    'alternate_address' => $validated['alternate_address'] ?? null,
                    'attachments' => $attachments,
                    'acknowledged_at' => now(),
                    'status' => 'pending',
                ]);

                $application->statusHistories()->create([
                    'status' => $application->status,
                    'changed_by' => $user->id,
                    'changed_at' => now(),
                    'note' => 'Application submitted',
                ]);

                return $application;
            });
        } catch (Throwable $exception) {
            $cleanupSucceeded = $storedFiles === [] || Storage::disk('local')->delete($storedFiles);
            if (! $cleanupSucceeded) {
                $cleanupException = new RuntimeException(
                    'The failed submission left supporting documents that could not be removed.',
                    0,
                    $exception
                );
                report($cleanupException);
                throw $cleanupException;
            }

            if ($exception instanceof QueryException && $this->isUniqueConstraintViolation($exception)) {
                $existingSubmission = LeaveApply::query()
                    ->where('submission_key', $submissionKey)
                    ->first();

                if ($existingSubmission) {
                    return $this->respondToExistingSubmission(
                        $existingSubmission,
                        $employee->id,
                        $submissionFingerprint
                    );
                }
            }

            throw $exception;
        }

        return response()->json($this->prepareApplicationForResponse($leaveApply), 201);
    }

    private function prepareApplicationForResponse(LeaveApply $application): LeaveApply
    {
        $application->loadMissing([
            'leaveType:id,name',
            'employee:id,full_name,phone,user_id',
            'employee.user:id,first_name,last_name,email',
            'statusHistories.actor:id,first_name,last_name,email',
        ]);
        $employee = $application->employee;
        $application->setRelation('user', $employee?->user);
        $employee?->setVisible(['full_name', 'phone']);
        $attachments = array_values($application->attachments ?? []);
        $application->setAttribute('attachment_count', count($attachments));
        $application->setAttribute('attachment_files', array_map(
            fn (string $path, int $index) => [
                'number' => $index + 1,
                'name' => basename($path),
            ],
            $attachments,
            array_keys($attachments)
        ));
        $application->makeHidden('attachments');

        return $application;
    }

    private function submissionFingerprint(array $validated, array $files, int $userId): string
    {
        $attachmentHashes = [];

        foreach ($files as $file) {
            $hash = hash_file('sha256', $file->getRealPath());

            if ($hash === false) {
                throw new RuntimeException('Could not read a supporting document for submission.');
            }

            $attachmentHashes[] = $hash;
        }

        return hash('sha256', json_encode([
            'user_id' => $userId,
            'leave_type_id' => (int) $validated['leave_type_id'],
            'duration_scheme' => $validated['duration_scheme'],
            'start_date' => $validated['start_date'],
            'end_date' => $validated['end_date'],
            'reason' => $validated['reason'],
            'contact_phone' => $validated['contact_phone'] ?? null,
            'alternate_address' => $validated['alternate_address'] ?? null,
            'acknowledged' => $validated['acknowledged'],
            'attachments' => $attachmentHashes,
        ], JSON_THROW_ON_ERROR));
    }

    private function respondToExistingSubmission(
        LeaveApply $existingSubmission,
        int $employeeId,
        string $submissionFingerprint
    ): JsonResponse {
        if (
            (int) $existingSubmission->employee_id !== $employeeId
            || ! hash_equals($existingSubmission->submission_fingerprint, $submissionFingerprint)
        ) {
            return response()->json([
                'message' => 'This submission key was already used for different application data.',
            ], 409);
        }

        return response()->json($this->prepareApplicationForResponse($existingSubmission));
    }

    private function isUniqueConstraintViolation(QueryException $exception): bool
    {
        $sqlState = $exception->errorInfo[0] ?? null;
        $driverCode = (int) ($exception->errorInfo[1] ?? 0);

        return $sqlState === '23505'
            || ($sqlState === '23000' && in_array($driverCode, [19, 1062], true));
    }
}
