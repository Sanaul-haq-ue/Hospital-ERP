<?php

namespace Tests\Feature;

use App\Models\administration\Role;
use App\Models\hr\Employee;
use App\Models\leave\LeaveApply;
use App\Models\leave\LeaveApplyStatusHistory;
use App\Models\leave\LeaveType;
use App\Models\User;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Mockery;
use Tests\TestCase;

class LeaveApplyStoreTest extends TestCase
{
    use RefreshDatabase;

    public function test_index_returns_only_the_authenticated_users_leave_applications(): void
    {
        [$user, $leaveType] = $this->createUserWithLeaveType();
        $otherUser = User::create([
            'first_name' => 'Other',
            'last_name' => 'Doctor',
            'email' => 'other-doctor@example.test',
            'role_id' => $user->role_id,
            'username' => 'other-doctor',
            'password' => 'password',
        ]);
        $otherEmployee = $this->createEmployeeForUser($otherUser);

        $application = LeaveApply::create([
            'submission_key' => '10000000-0000-4000-8000-000000000009',
            'submission_fingerprint' => str_repeat('a', 64),
            'application_id' => '2026-01',
            'employee_id' => $this->employeeIdForUser($user),
            'leave_type_id' => $leaveType->id,
            'duration_scheme' => 'multiple-days',
            'start_date' => '2026-12-10',
            'end_date' => '2026-12-12',
            'reason' => 'Family commitment.',
            'acknowledged_at' => now(),
            'created_by' => $user->id,
            'status' => 'approved',
        ]);

        LeaveApplyStatusHistory::create([
            'leave_apply_id' => $application->id,
            'status' => 'pending',
            'changed_by' => $user->id,
            'changed_at' => '2026-12-12 08:00:00',
            'note' => 'Application submitted',
        ]);
        LeaveApplyStatusHistory::create([
            'leave_apply_id' => $application->id,
            'status' => 'approved',
            'changed_by' => $otherUser->id,
            'changed_at' => '2026-12-10 08:00:00',
            'note' => 'Approved by department head',
        ]);

        LeaveApply::create([
            'submission_key' => '10000000-0000-4000-8000-000000000010',
            'submission_fingerprint' => str_repeat('b', 64),
            'application_id' => '2026-02',
            'employee_id' => $otherEmployee->id,
            'leave_type_id' => $leaveType->id,
            'duration_scheme' => 'single-day',
            'start_date' => '2026-12-15',
            'end_date' => '2026-12-15',
            'reason' => 'Personal appointment.',
            'acknowledged_at' => now(),
            'created_by' => $otherUser->id,
        ]);

        Sanctum::actingAs($user);

        $this->getJson('/api/leave-apply')
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.id', $application->id)
            ->assertJsonPath('0.application_id', '2026-01')
            ->assertJsonPath('0.reason', 'Family commitment.')
            ->assertJsonPath('0.attachment_count', 0)
            ->assertJsonPath('0.employee.full_name', 'Test Doctor')
            ->assertJsonPath('0.employee.phone', '01000000000')
            ->assertJsonPath('0.user.first_name', 'Test')
            ->assertJsonPath('0.user.email', 'doctor@example.test')
            ->assertJsonPath('0.leave_type.name', 'Annual Leave')
            ->assertJsonPath('0.status_histories.0.status', 'pending')
            ->assertJsonPath('0.status_histories.0.actor.first_name', 'Test')
            ->assertJsonPath('0.status_histories.1.status', 'approved')
            ->assertJsonPath('0.status_histories.1.actor.first_name', 'Other');
    }

    public function test_years_returns_application_sequence_years_in_descending_order(): void
    {
        [$user] = $this->createUserWithLeaveType();
        DB::table('leave_application_sequences')->insert([
            ['year' => 2024, 'last_number' => 3],
            ['year' => 2026, 'last_number' => 1],
            ['year' => 2025, 'last_number' => 8],
        ]);
        Sanctum::actingAs($user);

        $this->getJson('/api/leave-apply/years')
            ->assertOk()
            ->assertExactJson([2026, 2025, 2024]);
    }

    public function test_authenticated_user_can_store_a_leave_application_with_attachments(): void
    {
        Storage::fake('local');
        [$user, $leaveType] = $this->createUserWithLeaveType();
        $employeeId = $this->employeeIdForUser($user);
        Sanctum::actingAs($user);

        $response = $this->postJson('/api/leave-apply/store', [
            'submission_key' => '10000000-0000-4000-8000-000000000001',
            'leave_type_id' => $leaveType->id,
            'duration_scheme' => 'multiple-days',
            'start_date' => '2026-12-10',
            'end_date' => '2026-12-12',
            'reason' => 'Family commitment.',
            'contact_phone' => '01000000000',
            'alternate_address' => 'Dhaka',
            'acknowledged' => '1',
            'attachments' => [
                UploadedFile::fake()->create('supporting-document.pdf', 100, 'application/pdf'),
                UploadedFile::fake()->image('supporting-image.jpg'),
            ],
        ]);

        $response->assertCreated()
            ->assertJsonPath('employee_id', $employeeId)
            ->assertJsonPath('employee.full_name', 'Test Doctor')
            ->assertJsonPath('employee.phone', '01000000000')
            ->assertJsonPath('user.email', 'doctor@example.test')
            ->assertJsonPath('application_id', now()->year.'-01')
            ->assertJsonPath('attachment_count', 2)
            ->assertJsonPath('status', 'pending')
            ->assertJsonPath('status_histories.0.status', 'pending')
            ->assertJsonPath('status_histories.0.changed_by', $user->id)
            ->assertJsonPath('status_histories.0.actor.id', $user->id);

        $application = LeaveApply::firstOrFail();
        $this->assertDatabaseHas('leave_applies', [
            'id' => $application->id,
            'employee_id' => $employeeId,
        ]);
        $this->assertFalse(Schema::hasColumn('leave_applies', 'user_id'));
        $this->assertSame('multiple-days', $application->duration_scheme);
        $this->assertSame('2026-12-10', $application->start_date->format('Y-m-d'));
        $this->assertSame('2026-12-12', $application->end_date->format('Y-m-d'));
        $this->assertNotNull($application->acknowledged_at);
        $this->assertCount(2, $application->attachments);
        $this->assertSame(now()->year.'-01-01.pdf', basename($application->attachments[0]));
        $this->assertSame(now()->year.'-01-02.jpg', basename($application->attachments[1]));
        $this->assertStringContainsString(
            'assets/user/leave doucument/'.$user->id.'/',
            $application->attachments[0]
        );
        Storage::disk('local')->assertExists($application->attachments[0]);
        Storage::disk('local')->assertExists($application->attachments[1]);

        $this->get('/api/leave-apply/'.$application->application_id.'/attachments/1')
            ->assertOk();

        $otherUser = User::create([
            'first_name' => 'Other',
            'last_name' => 'Doctor',
            'email' => 'other-doctor@example.test',
            'role_id' => $user->role_id,
            'username' => 'other-doctor',
            'password' => 'password',
        ]);
        $this->createEmployeeForUser($otherUser);
        Sanctum::actingAs($otherUser);

        $this->get('/api/leave-apply/'.$application->application_id.'/attachments/1')
            ->assertNotFound();
    }

    public function test_store_rejects_accounts_without_a_linked_employee(): void
    {
        [$user] = $this->createUserWithLeaveType();
        Employee::query()
            ->where('user_id', $user->id)
            ->firstOrFail()
            ->delete();
        Sanctum::actingAs($user);

        $this->postJson('/api/leave-apply/store', [])
            ->assertForbidden()
            ->assertJsonPath('message', 'Your account is not linked to an employee record.');

        $this->assertDatabaseCount('leave_applies', 0);
    }

    public function test_non_multiple_day_application_requires_matching_dates(): void
    {
        Storage::fake('local');
        [$user, $leaveType] = $this->createUserWithLeaveType();
        Sanctum::actingAs($user);

        $response = $this->postJson('/api/leave-apply/store', [
            'submission_key' => '10000000-0000-4000-8000-000000000002',
            'leave_type_id' => $leaveType->id,
            'duration_scheme' => 'single-day',
            'start_date' => '2026-12-10',
            'end_date' => '2026-12-11',
            'reason' => 'Family commitment.',
            'acknowledged' => '1',
            'attachments' => [
                UploadedFile::fake()->create('supporting-document.pdf', 100, 'application/pdf'),
            ],
        ]);

        $response->assertUnprocessable()
            ->assertJsonValidationErrors('end_date');
        $this->assertDatabaseCount('leave_applies', 0);
        $this->assertDatabaseCount('leave_application_sequences', 0);
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    public function test_application_id_counter_zero_prefixes_and_restarts_each_year(): void
    {
        Carbon::setTestNow('2026-12-31 23:59:00');

        try {
            [$user, $leaveType] = $this->createUserWithLeaveType();
            Sanctum::actingAs($user);
            $payload = [
                'leave_type_id' => $leaveType->id,
                'duration_scheme' => 'single-day',
                'start_date' => '2026-12-31',
                'end_date' => '2026-12-31',
                'reason' => 'Family commitment.',
                'acknowledged' => '1',
            ];

            $this->postJson('/api/leave-apply/store', [
                ...$payload,
                'submission_key' => '10000000-0000-4000-8000-000000000003',
            ])
                ->assertCreated()
                ->assertJsonPath('application_id', '2026-01');

            DB::table('leave_application_sequences')
                ->where('year', 2026)
                ->update(['last_number' => 98]);

            $this->postJson('/api/leave-apply/store', [
                ...$payload,
                'submission_key' => '10000000-0000-4000-8000-000000000004',
            ])
                ->assertCreated()
                ->assertJsonPath('application_id', '2026-099');

            $this->postJson('/api/leave-apply/store', [
                ...$payload,
                'submission_key' => '10000000-0000-4000-8000-000000000005',
            ])
                ->assertCreated()
                ->assertJsonPath('application_id', '2026-0100');

            Carbon::setTestNow('2027-01-01 00:01:00');
            $this->postJson('/api/leave-apply/store', [
                ...$payload,
                'submission_key' => '10000000-0000-4000-8000-000000000006',
            ])
                ->assertCreated()
                ->assertJsonPath('application_id', '2027-01');
        } finally {
            Carbon::setTestNow();
        }
    }

    public function test_retry_returns_the_existing_application_instead_of_creating_a_duplicate(): void
    {
        [$user, $leaveType] = $this->createUserWithLeaveType();
        Sanctum::actingAs($user);

        $payload = [
            'submission_key' => '10000000-0000-4000-8000-000000000007',
            'leave_type_id' => $leaveType->id,
            'duration_scheme' => 'single-day',
            'start_date' => '2026-12-10',
            'end_date' => '2026-12-10',
            'reason' => 'Family commitment.',
            'acknowledged' => '1',
        ];

        $firstResponse = $this->postJson('/api/leave-apply/store', $payload);
        $firstResponse->assertCreated();

        $this->postJson('/api/leave-apply/store', $payload)
            ->assertOk()
            ->assertJsonPath('id', $firstResponse->json('id'))
            ->assertJsonPath('application_id', $firstResponse->json('application_id'));

        $this->postJson('/api/leave-apply/store', [
            ...$payload,
            'reason' => 'Changed after the original request.',
        ])->assertConflict();

        $this->assertDatabaseCount('leave_applies', 1);
    }

    public function test_owner_can_request_cancellation_for_an_approved_application(): void
    {
        [$user, $leaveType] = $this->createUserWithLeaveType();
        $application = LeaveApply::create([
            'submission_key' => '20000000-0000-4000-8000-000000000001',
            'submission_fingerprint' => str_repeat('c', 64),
            'application_id' => '2026-03',
            'employee_id' => $this->employeeIdForUser($user),
            'leave_type_id' => $leaveType->id,
            'duration_scheme' => 'single-day',
            'start_date' => '2026-12-10',
            'end_date' => '2026-12-10',
            'reason' => 'Family commitment.',
            'acknowledged_at' => now(),
            'status' => 'approved',
        ]);
        LeaveApplyStatusHistory::create([
            'leave_apply_id' => $application->id,
            'status' => 'approved',
            'changed_by' => $user->id,
            'changed_at' => now()->subMinute(),
            'note' => 'Application approved',
        ]);
        Sanctum::actingAs($user);

        $this->postJson('/api/leave-apply/'.$application->application_id.'/cancel-request', [
            'reason' => '   ',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('reason');

        $this->postJson('/api/leave-apply/'.$application->application_id.'/cancel-request', [
            'reason' => 'My plans have changed.',
        ])
            ->assertOk()
            ->assertJsonPath('status', 'cancel request')
            ->assertJsonPath('status_histories.1.status', 'cancel request')
            ->assertJsonPath('status_histories.1.note', 'My plans have changed.');

        $this->assertDatabaseHas('leave_applies', [
            'id' => $application->id,
            'status' => 'cancel request',
        ]);
    }

    public function test_cancellation_request_is_rejected_while_approved_leave_is_ongoing(): void
    {
        Carbon::setTestNow('2026-12-10 09:00:00');

        try {
            [$user, $leaveType] = $this->createUserWithLeaveType();
            $application = LeaveApply::create([
                'submission_key' => '20000000-0000-4000-8000-000000000004',
                'submission_fingerprint' => str_repeat('f', 64),
                'application_id' => '2026-06',
                'employee_id' => $this->employeeIdForUser($user),
                'leave_type_id' => $leaveType->id,
                'duration_scheme' => 'multiple-days',
                'start_date' => '2026-12-10',
                'end_date' => '2026-12-12',
                'reason' => 'Family commitment.',
                'acknowledged_at' => now(),
                'status' => 'approved',
            ]);
            LeaveApplyStatusHistory::create([
                'leave_apply_id' => $application->id,
                'status' => 'approved',
                'changed_by' => $user->id,
                'changed_at' => now()->subMinute(),
                'note' => 'Application approved',
            ]);
            Sanctum::actingAs($user);

            $this->postJson('/api/leave-apply/'.$application->application_id.'/cancel-request', [
                'reason' => 'My plans have changed.',
            ])
                ->assertUnprocessable()
                ->assertJsonPath('message', 'This approved leave is currently ongoing and cannot be cancelled.');

            $this->assertDatabaseHas('leave_applies', [
                'id' => $application->id,
                'status' => 'approved',
            ]);
            $this->assertDatabaseCount('leave_apply_status_histories', 1);
        } finally {
            Carbon::setTestNow();
        }
    }

    public function test_owner_can_cancel_a_pending_application_without_a_reason(): void
    {
        [$user, $leaveType] = $this->createUserWithLeaveType();
        $application = LeaveApply::create([
            'submission_key' => '20000000-0000-4000-8000-000000000002',
            'submission_fingerprint' => str_repeat('d', 64),
            'application_id' => '2026-04',
            'employee_id' => $this->employeeIdForUser($user),
            'leave_type_id' => $leaveType->id,
            'duration_scheme' => 'single-day',
            'start_date' => '2026-12-10',
            'end_date' => '2026-12-10',
            'reason' => 'Family commitment.',
            'acknowledged_at' => now(),
            'status' => 'pending',
        ]);
        Sanctum::actingAs($user);

        $this->postJson('/api/leave-apply/'.$application->application_id.'/cancel-request')
            ->assertOk()
            ->assertJsonPath('status', 'cancelled')
            ->assertJsonPath('status_histories.0.status', 'cancelled')
            ->assertJsonPath('status_histories.0.note', 'Application cancelled by applicant');

        $this->assertDatabaseHas('leave_applies', [
            'id' => $application->id,
            'status' => 'cancelled',
        ]);
        $this->assertDatabaseCount('leave_apply_status_histories', 1);
    }

    public function test_user_cannot_request_cancellation_for_another_users_application(): void
    {
        [$owner, $leaveType] = $this->createUserWithLeaveType();
        $otherUser = User::create([
            'first_name' => 'Other',
            'last_name' => 'Doctor',
            'email' => 'other-doctor@example.test',
            'role_id' => $owner->role_id,
            'username' => 'other-doctor',
            'password' => 'password',
        ]);
        $this->createEmployeeForUser($otherUser);
        $application = LeaveApply::create([
            'submission_key' => '20000000-0000-4000-8000-000000000003',
            'submission_fingerprint' => str_repeat('e', 64),
            'application_id' => '2026-05',
            'employee_id' => $this->employeeIdForUser($owner),
            'leave_type_id' => $leaveType->id,
            'duration_scheme' => 'single-day',
            'start_date' => '2026-12-10',
            'end_date' => '2026-12-10',
            'reason' => 'Family commitment.',
            'acknowledged_at' => now(),
            'status' => 'approved',
        ]);
        Sanctum::actingAs($otherUser);

        $this->postJson('/api/leave-apply/'.$application->application_id.'/cancel-request', [
            'reason' => 'Trying to access another application.',
        ])->assertNotFound();

        $this->assertDatabaseHas('leave_applies', [
            'id' => $application->id,
            'status' => 'approved',
        ]);
    }

    public function test_failed_attachment_write_rolls_back_record_and_removes_partial_files(): void
    {
        [$user, $leaveType] = $this->createUserWithLeaveType();
        Sanctum::actingAs($user);

        $firstPath = 'assets/user/leave doucument/'.$user->id.'/'.now()->year.'-01-01.pdf';
        $secondPath = 'assets/user/leave doucument/'.$user->id.'/'.now()->year.'-01-02.jpg';
        $disk = Mockery::mock(FilesystemAdapter::class);
        $disk->shouldReceive('putFileAs')
            ->twice()
            ->andReturn($firstPath, false);
        $disk->shouldReceive('delete')
            ->once()
            ->with([$firstPath, $secondPath])
            ->andReturn(true);
        Storage::shouldReceive('disk')
            ->with('local')
            ->andReturn($disk);

        $response = $this->postJson('/api/leave-apply/store', [
            'submission_key' => '10000000-0000-4000-8000-000000000008',
            'leave_type_id' => $leaveType->id,
            'duration_scheme' => 'single-day',
            'start_date' => '2026-12-10',
            'end_date' => '2026-12-10',
            'reason' => 'Family commitment.',
            'acknowledged' => '1',
            'attachments' => [
                UploadedFile::fake()->create('supporting-document.pdf', 100, 'application/pdf'),
                UploadedFile::fake()->create('supporting-image.jpg', 100, 'image/jpeg'),
            ],
        ]);

        $response->assertInternalServerError();
        $this->assertDatabaseCount('leave_applies', 0);
        $this->assertDatabaseCount('leave_application_sequences', 0);
    }

    public function test_pending_application_can_be_updated_while_retaining_and_replacing_attachments(): void
    {
        Storage::fake('local');
        [$user, $leaveType] = $this->createUserWithLeaveType();
        $directory = 'assets/user/leave doucument/'.$user->id;
        $applicationId = now()->year.'-11';
        $removedPath = $directory.'/'.$applicationId.'-01.pdf';
        $retainedPath = $directory.'/'.$applicationId.'-02.jpg';
        Storage::disk('local')->put($removedPath, 'old document');
        Storage::disk('local')->put($retainedPath, 'retained document');

        $application = LeaveApply::create([
            'submission_key' => '10000000-0000-4000-8000-000000000011',
            'submission_fingerprint' => str_repeat('c', 64),
            'application_id' => $applicationId,
            'employee_id' => $this->employeeIdForUser($user),
            'leave_type_id' => $leaveType->id,
            'duration_scheme' => 'single-day',
            'start_date' => '2026-12-10',
            'end_date' => '2026-12-10',
            'reason' => 'Original reason.',
            'attachments' => [$removedPath, $retainedPath],
            'acknowledged_at' => now(),
            'created_by' => $user->id,
            'status' => 'pending',
        ]);
        Sanctum::actingAs($user);

        $this->postJson('/api/leave-apply/'.$application->application_id.'/update', [
            'leave_type_id' => $leaveType->id,
            'duration_scheme' => 'multiple-days',
            'start_date' => '2026-12-12',
            'end_date' => '2026-12-13',
            'reason' => 'Updated reason.',
            'contact_phone' => '01012345678',
            'alternate_address' => 'Updated address',
            'remove_attachments' => [basename($removedPath)],
            'attachments' => [
                UploadedFile::fake()->create('new-support.pdf', 100, 'application/pdf'),
            ],
        ])
            ->assertOk()
            ->assertJsonPath('duration_scheme', 'multiple-days')
            ->assertJsonPath('start_date', '2026-12-12')
            ->assertJsonPath('reason', 'Updated reason.')
            ->assertJsonPath('contact_phone', '01012345678')
            ->assertJsonPath('alternate_address', 'Updated address')
            ->assertJsonPath('attachment_count', 2)
            ->assertJsonPath('attachment_files.0.name', basename($retainedPath))
            ->assertJsonPath('attachment_files.1.name', $applicationId.'-03.pdf');

        $updatedApplication = $application->fresh();
        $this->assertSame('pending', $updatedApplication->status);
        $this->assertSame($user->id, $updatedApplication->edited_by);
        $this->assertNotNull($updatedApplication->edited_at);
        $this->assertCount(2, $updatedApplication->attachments);
        $this->assertSame($retainedPath, $updatedApplication->attachments[0]);
        Storage::disk('local')->assertMissing($removedPath);
        Storage::disk('local')->assertExists($retainedPath);
        Storage::disk('local')->assertExists($updatedApplication->attachments[1]);
        $this->assertSame($directory.'/'.$applicationId.'-03.pdf', $updatedApplication->attachments[1]);
        $this->assertCount(2, Storage::disk('local')->allFiles());
    }

    public function test_non_pending_application_cannot_be_updated(): void
    {
        Storage::fake('local');
        [$user, $leaveType] = $this->createUserWithLeaveType();
        $application = LeaveApply::create([
            'submission_key' => '10000000-0000-4000-8000-000000000012',
            'submission_fingerprint' => str_repeat('d', 64),
            'application_id' => now()->year.'-12',
            'employee_id' => $this->employeeIdForUser($user),
            'leave_type_id' => $leaveType->id,
            'duration_scheme' => 'single-day',
            'start_date' => '2026-12-10',
            'end_date' => '2026-12-10',
            'reason' => 'Original reason.',
            'acknowledged_at' => now(),
            'created_by' => $user->id,
            'status' => 'approved',
        ]);
        Sanctum::actingAs($user);

        $this->postJson('/api/leave-apply/'.$application->application_id.'/update', [
            'leave_type_id' => $leaveType->id,
            'duration_scheme' => 'single-day',
            'start_date' => '2026-12-11',
            'end_date' => '2026-12-11',
            'reason' => 'Attempted update.',
            'attachments' => [
                UploadedFile::fake()->create('new-support.pdf', 100, 'application/pdf'),
            ],
        ])
            ->assertUnprocessable()
            ->assertJsonPath('message', 'Only pending leave applications can be updated.');

        $this->assertSame('2026-12-10', $application->fresh()->start_date->format('Y-m-d'));
        $this->assertSame('Original reason.', $application->fresh()->reason);
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    public function test_update_rejects_invalid_leave_application_data(): void
    {
        Storage::fake('local');
        [$user, $leaveType] = $this->createUserWithLeaveType();
        $application = LeaveApply::create([
            'submission_key' => '10000000-0000-4000-8000-000000000014',
            'submission_fingerprint' => str_repeat('f', 64),
            'application_id' => now()->year.'-14',
            'employee_id' => $this->employeeIdForUser($user),
            'leave_type_id' => $leaveType->id,
            'duration_scheme' => 'single-day',
            'start_date' => '2026-12-10',
            'end_date' => '2026-12-10',
            'reason' => 'Original reason.',
            'acknowledged_at' => now(),
            'created_by' => $user->id,
            'status' => 'pending',
        ]);
        Sanctum::actingAs($user);

        $this->postJson('/api/leave-apply/'.$application->application_id.'/update', [
            'leave_type_id' => 999999,
            'duration_scheme' => 'invalid-scheme',
            'start_date' => '2026-12-11',
            'end_date' => '2026-12-10',
            'reason' => str_repeat('r', 501),
            'contact_phone' => str_repeat('1', 31),
            'alternate_address' => str_repeat('a', 1001),
            'attachments' => [
                UploadedFile::fake()->create('invalid-file.exe', 100, 'application/octet-stream'),
            ],
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors([
                'leave_type_id',
                'duration_scheme',
                'end_date',
                'reason',
                'contact_phone',
                'alternate_address',
                'attachments.0',
            ]);

        $this->assertSame('Original reason.', $application->fresh()->reason);
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    public function test_update_cannot_exceed_four_retained_and_new_attachments(): void
    {
        Storage::fake('local');
        [$user, $leaveType] = $this->createUserWithLeaveType();
        $paths = [];
        for ($number = 1; $number <= 4; $number++) {
            $path = 'assets/user/leave doucument/'.$user->id.'/existing-'.$number.'.pdf';
            Storage::disk('local')->put($path, 'existing document');
            $paths[] = $path;
        }

        $application = LeaveApply::create([
            'submission_key' => '10000000-0000-4000-8000-000000000013',
            'submission_fingerprint' => str_repeat('e', 64),
            'application_id' => now()->year.'-13',
            'employee_id' => $this->employeeIdForUser($user),
            'leave_type_id' => $leaveType->id,
            'duration_scheme' => 'single-day',
            'start_date' => '2026-12-10',
            'end_date' => '2026-12-10',
            'reason' => 'Original reason.',
            'attachments' => $paths,
            'acknowledged_at' => now(),
            'created_by' => $user->id,
            'status' => 'pending',
        ]);
        Sanctum::actingAs($user);

        $this->postJson('/api/leave-apply/'.$application->application_id.'/update', [
            'leave_type_id' => $leaveType->id,
            'duration_scheme' => 'single-day',
            'start_date' => '2026-12-11',
            'end_date' => '2026-12-11',
            'reason' => 'Attempted update.',
            'attachments' => [
                UploadedFile::fake()->create('extra-support.pdf', 100, 'application/pdf'),
            ],
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('attachments');

        $this->assertSame('2026-12-10', $application->fresh()->start_date->format('Y-m-d'));
        $this->assertSame('Original reason.', $application->fresh()->reason);
        $this->assertCount(4, $application->fresh()->attachments);
        $this->assertCount(4, Storage::disk('local')->allFiles());
    }

    /**
     * @return array{0: User, 1: LeaveType}
     */
    private function createUserWithLeaveType(): array
    {
        $role = Role::create([
            'name' => 'Doctor',
            'dashboard_route' => '/',
        ]);

        $user = User::create([
            'first_name' => 'Test',
            'last_name' => 'Doctor',
            'email' => 'doctor@example.test',
            'role_id' => $role->id,
            'username' => 'test-doctor',
            'password' => 'password',
        ]);
        $this->createEmployeeForUser($user);

        $leaveType = LeaveType::create([
            'name' => 'Annual Leave',
            'code' => 'ANNUAL',
            'status' => true,
            'paid_type' => 'paid',
            'carry_forward_allowed' => false,
            'create_by' => $user->id,
        ]);

        return [$user, $leaveType];
    }

    private function createEmployeeForUser(User $user): Employee
    {
        return Employee::create([
            'employee_code' => 'EMP-LEAVE-'.$user->id,
            'full_name' => trim($user->first_name.' '.$user->last_name),
            'gender' => 'other',
            'phone' => '01000000000',
            'email' => $user->email,
            'user_id' => $user->id,
            'designation' => 'Doctor',
        ]);
    }

    private function employeeIdForUser(User $user): int
    {
        return (int) Employee::query()
            ->where('user_id', $user->id)
            ->value('id');
    }
}
