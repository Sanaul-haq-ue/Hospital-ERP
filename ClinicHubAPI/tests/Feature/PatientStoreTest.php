<?php

namespace Tests\Feature;

use App\Models\appointment\Patient;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PatientStoreTest extends TestCase
{
    use RefreshDatabase;

    public function test_store_persists_a_patient_and_rejects_duplicate_contact_details(): void
    {
        $this->withoutMiddleware();

        $patientData = [
            'name' => 'Patient Example',
            'phone' => '01311111111',
            'gender' => 'female',
            'date_of_birth' => '1990-04-15',
            'email' => 'patient@example.test',
        ];

        $response = $this->postJson('/api/appointment/patient-store', $patientData)
            ->assertCreated()
            ->assertJsonPath('patient.name', 'Patient Example')
            ->assertJsonPath('patient.phone', '01311111111');

        $this->assertDatabaseHas('patients', [
            'id' => $response->json('patient.id'),
            'email' => 'patient@example.test',
        ]);

        $this->postJson('/api/appointment/patient-store', array_merge($patientData, [
            'email' => 'another@example.test',
        ]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['phone']);

        $this->postJson('/api/appointment/patient-store', array_merge($patientData, [
            'phone' => '01322222222',
        ]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['email']);
    }

    public function test_store_validates_phone_format_and_optional_email(): void
    {
        $this->withoutMiddleware();

        $this->postJson('/api/appointment/patient-store', [
            'name' => 'Patient Example',
            'phone' => '01123456789',
            'email' => 'not-an-email',
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['phone', 'email']);

        $this->assertDatabaseCount('patients', 0);
    }

    public function test_search_finds_patients_by_name_phone_and_formatted_id(): void
    {
        $this->withoutMiddleware();
        $patient = Patient::create([
            'name' => 'Saima Rahman',
            'phone' => '01712345678',
            'gender' => 'female',
        ]);

        foreach (['Saima', '712345', 'P-' . str_pad((string) $patient->id, 6, '0', STR_PAD_LEFT)] as $query) {
            $this->getJson('/api/appointment/patients/search?' . http_build_query(['query' => $query]))
                ->assertOk()
                ->assertJsonCount(1, 'patients')
                ->assertJsonPath('patients.0.id', $patient->id)
                ->assertJsonMissingPath('patients.0.email');
        }
    }

    public function test_search_requires_at_least_two_characters(): void
    {
        $this->withoutMiddleware();

        $this->getJson('/api/appointment/patients/search?query=a')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['query']);
    }
}
