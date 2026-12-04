<?php

namespace Tests\Feature;

use App\Enums\RoleCode;
use App\Mail\TwoFactorCodeMail;
use App\Models\AuditLog;
use App\Models\Municipality;
use App\Models\QrToken;
use App\Models\Role;
use App\Models\User;
use App\Support\CsvWriter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * A 2026-11-es biztonsági átnézés során javított hibák regressziós tesztjei.
 * Minden teszt egy konkrét, korábban kihasználható viselkedést zár ki —
 * a részletes indoklás a "Biztonsági átnézés és javítások" dokumentumban.
 */
class SecurityHardeningTest extends TestCase
{
    use RefreshDatabase;

    private const SPA = 'http://localhost:5173';

    private function createAdminUser(string $email = 'admin@example.com'): User
    {
        $role = Role::firstOrCreate(['code' => RoleCode::Admin->value], ['name' => 'Admin']);

        return User::factory()->create([
            'email' => $email,
            'password' => bcrypt('password'),
            'role_id' => $role->id,
        ]);
    }

    private function createEventAndPerson(array $personData = []): array
    {
        $this->actingAsRole(RoleCode::Admin);
        $municipality = Municipality::factory()->create();

        $eventId = $this->postJson('/api/events', [
            'code' => 'EVT-SEC-'.uniqid(),
            'name' => 'Biztonsági teszt',
            'status' => 'active',
        ])->assertCreated()->json('data.id');

        $this->actingAsRole(RoleCode::Registrar);
        $personId = $this->postJson("/api/events/{$eventId}/persons", array_merge([
            'last_name' => 'Teszt',
            'first_name' => 'Elek',
            'municipality_id' => $municipality->id,
        ], $personData))->assertCreated()->json('data.id');

        return [$eventId, $personId];
    }

    // --- 1. Bejelentkezési rate limit -------------------------------------

    // 5 hibás jelszó után a 6. kísérlet 429-et ad — még HELYES jelszóval
    // is, tehát a brute-force nem tud "átcsúszni" a limiten.
    public function test_login_is_rate_limited_after_five_failed_attempts(): void
    {
        Mail::fake();
        $this->createAdminUser();

        for ($i = 0; $i < 5; $i++) {
            $this->withHeader('Referer', self::SPA)->postJson('/api/login', [
                'email' => 'admin@example.com',
                'password' => 'rossz-jelszo-'.$i,
            ])->assertUnprocessable();
        }

        $this->withHeader('Referer', self::SPA)->postJson('/api/login', [
            'email' => 'admin@example.com',
            'password' => 'password',
        ])->assertStatus(429)->assertJsonValidationErrors('email');

        Mail::assertNothingSent();
    }

    // A limit e-mail címenként számol: egy fiók elleni támadás nem zárja
    // ki ugyanarról az IP-ről a többi felhasználót.
    public function test_login_rate_limit_is_per_account(): void
    {
        Mail::fake();
        $this->createAdminUser('admin@example.com');
        $this->createAdminUser('masik@example.com');

        for ($i = 0; $i < 5; $i++) {
            $this->withHeader('Referer', self::SPA)->postJson('/api/login', [
                'email' => 'admin@example.com',
                'password' => 'rossz',
            ]);
        }

        $this->withHeader('Referer', self::SPA)->postJson('/api/login', [
            'email' => 'masik@example.com',
            'password' => 'password',
        ])->assertOk();
    }

    // --- 2. 2FA megerősítések ---------------------------------------------

    // Az újraküldés NEM nullázza a hibás próbálkozások számát.
    public function test_two_factor_resend_does_not_reset_attempt_counter(): void
    {
        Mail::fake();
        $user = $this->createAdminUser();

        $this->withHeader('Referer', self::SPA)->postJson('/api/login', [
            'email' => 'admin@example.com',
            'password' => 'password',
        ])->assertOk();

        $user->forceFill(['two_factor_attempts' => 3])->save();

        $this->withSession(['2fa_user_id' => $user->id, '2fa_resends' => 0])
            ->withHeader('Referer', self::SPA)
            ->postJson('/api/login/two-factor/resend')
            ->assertOk();

        $this->assertSame(3, $user->fresh()->two_factor_attempts);
    }

    // A 3. újraküldés után a pending belépés lezárul.
    public function test_two_factor_resend_is_capped(): void
    {
        Mail::fake();
        $user = $this->createAdminUser();

        $this->withHeader('Referer', self::SPA)->postJson('/api/login', [
            'email' => 'admin@example.com',
            'password' => 'password',
        ])->assertOk();

        $this->withSession(['2fa_user_id' => $user->id, '2fa_resends' => 3])
            ->withHeader('Referer', self::SPA)
            ->postJson('/api/login/two-factor/resend')
            ->assertUnprocessable();

        $this->assertNull($user->fresh()->two_factor_code);
        Mail::assertSent(TwoFactorCodeMail::class, 1);
    }

    // A 2FA kikapcsolásához a jelenlegi jelszó kell; bekapcsoláshoz nem.
    public function test_disabling_two_factor_requires_current_password(): void
    {
        $user = $this->actingAsRole(RoleCode::Registrar, ['password' => bcrypt('password')]);

        $this->putJson('/api/me/two-factor', ['enabled' => false])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('current_password');
        $this->assertTrue((bool) $user->fresh()->two_factor_enabled);

        $this->putJson('/api/me/two-factor', ['enabled' => false, 'current_password' => 'rossz'])
            ->assertUnprocessable();

        $this->putJson('/api/me/two-factor', ['enabled' => false, 'current_password' => 'password'])
            ->assertOk();
        $this->assertFalse((bool) $user->fresh()->two_factor_enabled);

        $this->putJson('/api/me/two-factor', ['enabled' => true])->assertOk();
        $this->assertTrue((bool) $user->fresh()->two_factor_enabled);
    }

    // --- 3. QR public_id nem szivároghat az auditnaplóba ------------------

    public function test_qr_public_id_never_reaches_the_audit_log(): void
    {
        [, $personId] = $this->createEventAndPerson();

        $this->actingAsRole(RoleCode::Registrar);
        $first = $this->postJson("/api/persons/{$personId}/qr")->assertCreated();
        $second = $this->postJson("/api/persons/{$personId}/qr", ['reason' => 'lost'])->assertCreated();
        $this->postJson('/api/qr-tokens/'.$second->json('data.id').'/deliver', ['delivery_method' => 'card'])->assertOk();

        $publicIds = [$first->json('data.public_id'), $second->json('data.public_id')];

        // Nyers adatbázis-szinten sem szerepel sehol.
        foreach (AuditLog::all() as $log) {
            $raw = json_encode([$log->before_json, $log->after_json]);
            foreach ($publicIds as $publicId) {
                $this->assertStringNotContainsString($publicId, $raw, "A(z) {$log->action} naplóbejegyzés tartalmazza a public_id-t.");
            }
        }

        // És az auditor felületén sem.
        $this->actingAsRole(RoleCode::Auditor);
        $body = $this->getJson('/api/audit-logs')->assertOk()->getContent();
        foreach ($publicIds as $publicId) {
            $this->assertStringNotContainsString($publicId, $body);
        }
    }

    public function test_qr_token_model_serialization_hides_public_id(): void
    {
        [, $personId] = $this->createEventAndPerson();
        $this->actingAsRole(RoleCode::Registrar);
        $tokenId = $this->postJson("/api/persons/{$personId}/qr")->assertCreated()->json('data.id');

        $array = QrToken::findOrFail($tokenId)->toArray();

        $this->assertArrayNotHasKey('public_id', $array);
        $this->assertArrayNotHasKey('token_hash', $array);
    }

    // Régi (javítás előtti) naplósorokban maradt public_id-t a resource
    // szerepkörtől függetlenül kitakarja.
    public function test_legacy_audit_rows_with_public_id_are_redacted_for_everyone(): void
    {
        AuditLog::create([
            'action' => 'qr_issue',
            'entity_type' => 'QrToken',
            'entity_id' => '1',
            'before_json' => ['previous_public_id' => 'regi-titok-1'],
            'after_json' => ['public_id' => 'regi-titok-2'],
            'significant' => false,
        ]);

        $this->actingAsRole(RoleCode::Admin);
        $body = $this->getJson('/api/audit-logs')->assertOk()->getContent();

        $this->assertStringNotContainsString('regi-titok-1', $body);
        $this->assertStringNotContainsString('regi-titok-2', $body);
    }

    // --- 4. Okmányfotók privát tárolása ------------------------------------

    public function test_document_photo_is_private_and_served_only_via_signed_url(): void
    {
        Storage::fake('local');
        Storage::fake('public');

        [, $personId] = $this->createEventAndPerson();

        $this->actingAsRole(RoleCode::Registrar);
        $url = $this->post("/api/persons/{$personId}/document-photo", [
            'photo' => UploadedFile::fake()->image('okmany.jpg'),
            'side' => 'front',
        ])->assertOk()->json('data.document_photo_front_url');

        // A fájl a privát diszkre került, a nyilvánosra nem.
        $path = \App\Models\Person::findOrFail($personId)->document_photo_front_path;
        Storage::disk('local')->assertExists($path);
        Storage::disk('public')->assertMissing($path);

        // Aláírt URL működik...
        $this->assertStringContainsString('signature=', $url);
        $this->get($url)->assertOk();

        // ...aláírás nélkül vagy manipulált URL-lel nem.
        $this->get(strtok($url, '?'))->assertForbidden();
        $this->get(str_replace('/front', '/back', $url))->assertForbidden();

        // Lejárat után sem.
        $this->travel(16)->minutes();
        $this->get($url)->assertForbidden();
    }

    public function test_document_photo_url_is_not_issued_to_unauthorized_roles_or_self_service(): void
    {
        Storage::fake('local');

        [, $personId] = $this->createEventAndPerson();

        $this->actingAsRole(RoleCode::Registrar);
        $this->post("/api/persons/{$personId}/document-photo", [
            'photo' => UploadedFile::fake()->image('okmany.jpg'),
            'side' => 'front',
        ])->assertOk();
        $publicId = $this->postJson("/api/persons/{$personId}/qr")->json('data.public_id');

        foreach ([RoleCode::Auditor, RoleCode::ShelterOperator] as $role) {
            $this->actingAsRole($role);
            $this->getJson("/api/persons/{$personId}")
                ->assertOk()
                ->assertJsonPath('data.document_photo_front_url', null);
        }

        // A public_id-val elérhető önkiszolgáló profil sem ad ki fotó-URL-t.
        $this->app['auth']->forgetGuards();
        $this->getJson("/api/public/self-profile/{$publicId}")
            ->assertOk()
            ->assertJsonPath('data.document_photo_front_url', null);
    }

    // --- 5. CSV/formula injection ------------------------------------------

    public function test_csv_writer_neutralizes_formula_cells(): void
    {
        $this->assertSame("'=HYPERLINK(\"http://x\")", CsvWriter::sanitize('=HYPERLINK("http://x")'));
        $this->assertSame("'+cmd|' /C calc'!A0", CsvWriter::sanitize("+cmd|' /C calc'!A0"));
        $this->assertSame("'@SUM(1)", CsvWriter::sanitize('@SUM(1)'));
        $this->assertSame("' =1+1", CsvWriter::sanitize(' =1+1'));
        $this->assertSame("'-2+3+cmd|' /C calc'!A0", CsvWriter::sanitize("-2+3+cmd|' /C calc'!A0"));

        // Ártalmatlan értékek változatlanok maradnak.
        $this->assertSame('Kovács', CsvWriter::sanitize('Kovács'));
        $this->assertSame('+36 30 123 4567', CsvWriter::sanitize('+36 30 123 4567'));
        $this->assertSame('-3', CsvWriter::sanitize('-3'));
        $this->assertSame(-3, CsvWriter::sanitize(-3));
        $this->assertNull(CsvWriter::sanitize(null));
    }

    public function test_persons_export_neutralizes_formula_in_names(): void
    {
        [$eventId] = $this->createEventAndPerson(['last_name' => '=HYPERLINK("http://tamado.example")', 'phone' => '+36301234567']);

        $this->actingAsRole(RoleCode::Admin);
        $csv = $this->get("/api/events/{$eventId}/persons/export")->assertOk()->streamedContent();

        $this->assertStringContainsString("'=HYPERLINK", $csv);
        // Sehol nem kezdődik cella (sor elején vagy ; után, idézőjellel vagy anélkül) "="-lel.
        $this->assertDoesNotMatchRegularExpression('/(^|;)"?=/m', $csv);
        $this->assertStringContainsString('+36301234567', $csv);
    }

    // --- 6. Swagger UI élesben kikapcsolható -------------------------------

    public function test_api_documentation_returns_404_when_disabled(): void
    {
        config(['l5-swagger.enabled' => false]);

        $this->get('/api/documentation')->assertNotFound();
    }
}
