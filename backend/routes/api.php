<?php

use App\Http\Controllers\Api\AssemblyPointController;
use App\Http\Controllers\Api\AuditLogController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CareEventController;
use App\Http\Controllers\Api\CheckInController;
use App\Http\Controllers\Api\CitizenController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\EvacuationEventController;
use App\Http\Controllers\Api\ExportController;
use App\Http\Controllers\Api\FamilyController;
use App\Http\Controllers\Api\IncidentController;
use App\Http\Controllers\Api\MunicipalityController;
use App\Http\Controllers\Api\PersonController;
use App\Http\Controllers\Api\QrController;
use App\Http\Controllers\Api\RegistrationController;
use App\Http\Controllers\Api\RepatriationController;
use App\Http\Controllers\Api\SelfServiceController;
use App\Http\Controllers\Api\ShelterController;
use App\Http\Controllers\Api\TransportController;
use App\Http\Controllers\Api\UserController;
use App\Http\Controllers\Api\VehicleController;
use Illuminate\Support\Facades\Route;

// Két szintű brute-force védelem: (1) ez az IP-alapú háló az összes fiókra
// együtt (credential stuffing / password spraying ellen), (2) az
// AuthController::login()-ban e-mail+IP páronkénti limit (5 hiba / perc).
Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:20,1');

// A tényleges brute-force elleni védelem az AuthController-ben van (max.
// 5 hibás kód után a pending belépés lezárul); ez a throttle csak egy
// tágabb, IP-alapú biztonsági háló mindkét végpontra összesítve.
Route::middleware('throttle:20,1')->group(function () {
    Route::post('/login/two-factor/verify', [AuthController::class, 'verifyTwoFactor']);
    Route::post('/login/two-factor/resend', [AuthController::class, 'resendTwoFactor']);
});

// Bejelentkezés nélkül elérhető lakossági önkiszolgáló előregisztráció
// (Interreg tanulmány "1. fázis"). Rate-limitelve a visszaélések ellen.
Route::middleware('throttle:20,1')->group(function () {
    Route::get('/public/events/{code}', [SelfServiceController::class, 'showEvent']);
    Route::get('/public/events/{code}/assembly-points', [SelfServiceController::class, 'assemblyPoints']);
    Route::post('/public/events/{code}/self-register', [SelfServiceController::class, 'selfRegister']);
    Route::post('/public/events/{code}/self-register-family', [SelfServiceController::class, 'selfRegisterFamily']);
    Route::get('/public/municipalities', [MunicipalityController::class, 'index']);
    Route::get('/public/self-profile/{publicId}', [SelfServiceController::class, 'showProfile']);
    Route::put('/public/self-profile/{publicId}', [SelfServiceController::class, 'updateProfile']);
    Route::post('/public/self-profile/{publicId}/confirm-arrival', [SelfServiceController::class, 'confirmArrival']);
    Route::post('/public/self-profile/{publicId}/confirm-return', [SelfServiceController::class, 'confirmReturn']);
});

// Okmányfotó kiszolgálása: nem session-, hanem aláírás-alapú (a
// PersonResource csak jogosult szerepkörnek generál ilyen URL-t, 15 perces
// lejárattal) — így <img src>-ként is működik, de az URL lejárat után vagy
// manipulált paraméterekkel 403-at ad.
Route::get('/persons/{person}/document-photo/{side}', [PersonController::class, 'showDocumentPhoto'])
    ->whereIn('side', ['front', 'back'])
    ->middleware(['signed', 'throttle:120,1'])
    ->name('persons.document-photo.show');

Route::middleware('auth:sanctum')->group(function () {
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/me', [AuthController::class, 'me']);
    Route::put('/me', [AuthController::class, 'updateProfile']);
    Route::get('/me/login-history', [AuthController::class, 'loginHistory']);
    Route::put('/me/two-factor', [AuthController::class, 'updateTwoFactorPreference']);

    Route::get('/events', [EvacuationEventController::class, 'index']);
    Route::post('/events', [EvacuationEventController::class, 'store']);
    Route::get('/events/{event}', [EvacuationEventController::class, 'show']);
    Route::put('/events/{event}', [EvacuationEventController::class, 'update']);
    Route::delete('/events/{event}', [EvacuationEventController::class, 'destroy']);
    Route::get('/events/{event}/dashboard', [DashboardController::class, 'show']);
    Route::get('/events/{event}/registrations-timeline', [DashboardController::class, 'timeline']);
    Route::get('/events/{event}/stock-forecast', [DashboardController::class, 'stockForecast']);
    Route::get('/events/{event}/persons/export', [ExportController::class, 'personsCsv']);
    Route::get('/events/{event}/families/export', [ExportController::class, 'familiesCsv']);
    Route::get('/events/{event}/shelters/{shelter}/roster-export', [ExportController::class, 'shelterRosterCsv']);
    Route::get('/events/{event}/report-export', [ExportController::class, 'summaryReportCsv']);

    Route::get('/events/{event}/persons', [PersonController::class, 'index']);
    Route::post('/events/{event}/persons', [PersonController::class, 'store']);
    Route::post('/events/{event}/persons/family', [PersonController::class, 'storeFamily']);
    Route::post('/events/{event}/persons/bulk-import', [PersonController::class, 'bulkImport']);
    Route::get('/persons/{person}', [PersonController::class, 'show']);
    Route::put('/persons/{person}', [PersonController::class, 'update']);
    Route::get('/persons/{person}/status-history', [PersonController::class, 'statusHistory']);
    Route::post('/persons/{person}/document-photo', [PersonController::class, 'uploadDocumentPhoto']);
    Route::delete('/persons/{person}/document-photo', [PersonController::class, 'deleteDocumentPhoto']);
    Route::get('/persons/{person}/care-events', [CareEventController::class, 'index']);
    Route::post('/persons/{person}/care-events', [CareEventController::class, 'store']);
    Route::post('/persons/{person}/qr', [QrController::class, 'issue']);

    Route::put('/registrations/{registration}/status', [RegistrationController::class, 'updateStatus']);
    Route::put('/events/{event}/registrations/bulk-status', [RegistrationController::class, 'bulkUpdateStatus']);

    Route::get('/events/{event}/families', [FamilyController::class, 'index']);
    Route::get('/families/{family}', [FamilyController::class, 'show']);
    Route::get('/events/{event}/families/reunification-worklist', [FamilyController::class, 'reunificationWorklist']);
    Route::get('/families/{family}/reunification-notes', [FamilyController::class, 'reunificationNotes']);
    Route::post('/families/{family}/reunification-notes', [FamilyController::class, 'addReunificationNote']);

    Route::get('/events/{event}/incidents', [IncidentController::class, 'index']);
    Route::post('/events/{event}/incidents', [IncidentController::class, 'store']);
    Route::post('/incidents/{incident}/resolve', [IncidentController::class, 'resolve']);

    Route::get('/events/{event}/assembly-points', [AssemblyPointController::class, 'index']);
    Route::post('/events/{event}/assembly-points', [AssemblyPointController::class, 'store']);
    Route::put('/assembly-points/{assemblyPoint}', [AssemblyPointController::class, 'update']);
    Route::delete('/assembly-points/{assemblyPoint}', [AssemblyPointController::class, 'destroy']);

    Route::get('/events/{event}/repatriation-authorizations', [RepatriationController::class, 'index']);
    Route::put('/events/{event}/repatriation-authorizations', [RepatriationController::class, 'upsert']);

    Route::get('/citizens/{citizen}/history', [CitizenController::class, 'history']);

    Route::get('/events/{event}/persons/municipality-summary', [PersonController::class, 'municipalitySummary']);

    Route::get('/municipalities', [MunicipalityController::class, 'index']);
    Route::post('/municipalities', [MunicipalityController::class, 'store']);
    Route::put('/municipalities/{municipality}', [MunicipalityController::class, 'update']);
    Route::delete('/municipalities/{municipality}', [MunicipalityController::class, 'destroy']);
    Route::get('/shelters', [ShelterController::class, 'all']);
    Route::post('/shelters', [ShelterController::class, 'store']);
    Route::put('/shelters/{shelter}', [ShelterController::class, 'update']);
    Route::delete('/shelters/{shelter}', [ShelterController::class, 'destroy']);

    Route::post('/qr/resolve', [QrController::class, 'resolve']);
    Route::post('/qr-tokens/{qrToken}/deliver', [QrController::class, 'deliver']);

    Route::get('/events/{event}/shelters', [ShelterController::class, 'index']);
    Route::post('/shelters/{shelter}/checkins', [CheckInController::class, 'store']);
    Route::post('/persons/{person}/transfer', [CheckInController::class, 'transfer']);
    Route::post('/persons/{person}/temporary-leave', [CheckInController::class, 'temporaryLeave']);
    Route::post('/persons/{person}/temporary-return', [CheckInController::class, 'temporaryReturn']);
    Route::patch('/persons/{person}/bed-assignment', [CheckInController::class, 'updateBedAssignment']);

    Route::get('/events/{event}/transports', [TransportController::class, 'index']);
    Route::post('/events/{event}/transports', [TransportController::class, 'store']);
    Route::put('/transports/{transport}', [TransportController::class, 'update']);
    Route::delete('/transports/{transport}', [TransportController::class, 'destroy']);
    Route::post('/transports/{transport}/board', [TransportController::class, 'board']);
    Route::post('/transports/{transport}/alight', [TransportController::class, 'alight']);
    Route::post('/transports/{transport}/simulate-position', [TransportController::class, 'simulatePosition']);
    Route::post('/transports/{transport}/import-manifest', [TransportController::class, 'importManifest']);
    Route::get('/transports/{transport}/passengers', [TransportController::class, 'passengers']);

    Route::get('/vehicles', [VehicleController::class, 'index']);
    Route::post('/vehicles', [VehicleController::class, 'store']);
    Route::put('/vehicles/{vehicle}', [VehicleController::class, 'update']);
    Route::delete('/vehicles/{vehicle}', [VehicleController::class, 'destroy']);

    Route::get('/audit-logs', [AuditLogController::class, 'index']);
    Route::get('/audit-logs/filter-options', [AuditLogController::class, 'filterOptions']);
    Route::get('/audit-logs/export', [AuditLogController::class, 'exportCsv']);

    Route::get('/users', [UserController::class, 'index']);
    Route::post('/users', [UserController::class, 'store']);
    Route::put('/users/{targetUser}', [UserController::class, 'update']);
    Route::post('/users/{targetUser}/avatar', [UserController::class, 'uploadAvatar']);
    Route::delete('/users/{targetUser}/avatar', [UserController::class, 'deleteAvatar']);
    Route::get('/roles', [UserController::class, 'roles']);
});
