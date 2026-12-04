<?php

namespace App\Http\Resources;

use App\Enums\RoleCode;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class AuditLogResource extends JsonResource
{
    /**
     * Ugyanazok a mezők, amelyeket a PersonResource is maszkol — a nyers
     * before/after modell-pillanatkép ugyanígy tartalmazhatja őket, így az
     * adatmaszkolás elve (18. fejezet) a napló megtekintésekor sem sérülhet.
     */
    private const SENSITIVE_KEYS = [
        'id_document_number',
        'document_photo_front_path',
        'document_photo_back_path',
        'birth_place',
        'mother_birth_name',
        'phone',
        'email',
        'address_street',
        'address_house_number',
        'password',
    ];

    /**
     * Ezek a kulcsok szerepkörtől függetlenül SOHA nem jelennek meg a
     * naplóban (adminnak sem): a QR public_id "bearer" titok, ami
     * hitelesítés nélkül nyitja a lakos önkiszolgáló profilját. Az új
     * bejegyzésekbe már nem is kerül be (IssueQrTokenAction, QrToken::$hidden),
     * ez a mélységi védelem a régi, migráció előtti sorokra.
     */
    private const ALWAYS_REDACTED_KEYS = [
        'public_id',
        'previous_public_id',
        'token_hash',
        'two_factor_code',
    ];

    public function toArray(Request $request): array
    {
        $user = $request->user();
        $canViewSensitive = (bool) $user?->hasRole(RoleCode::Admin, RoleCode::Manager);

        return [
            'id' => $this->id,
            'user_id' => $this->user_id,
            'user' => $this->whenLoaded('user', fn () => $this->user?->name),
            'event_id' => $this->event_id,
            'event' => $this->whenLoaded('event', fn () => $this->event ? [
                'id' => $this->event->id,
                'code' => $this->event->code,
                'name' => $this->event->name,
            ] : null),
            'action' => $this->action,
            'entity_type' => $this->entity_type,
            'entity_id' => $this->entity_id,
            'significant' => (bool) $this->significant,
            'before' => $this->maskSensitiveFields($this->before_json, $canViewSensitive),
            'after' => $this->maskSensitiveFields($this->after_json, $canViewSensitive),
            'data_masked' => ! $canViewSensitive && $this->containsSensitiveFields(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }

    /**
     * Megvizsgálja, hogy a napló előtte/utána állapota tartalmaz-e legalább
     * egy érzékeny mezőt — ez alapján jelzi a kliens felé a "data_masked"
     * jelzőt, hogy a felület mutathasson egy figyelmeztetést a maszkolt
     * adatokról.
     */
    private function containsSensitiveFields(): bool
    {
        foreach (self::SENSITIVE_KEYS as $key) {
            if (array_key_exists($key, $this->before_json ?? []) || array_key_exists($key, $this->after_json ?? [])) {
                return true;
            }
        }

        return false;
    }

    /**
     * Ha a felhasználó nem jogosult érzékeny adatok megtekintésére, az
     * érzékeny mezők értékét null-ra cseréli, de a mező kulcsát (és így a
     * "mi változott" tényét) megtartja a naplóban.
     */
    private function maskSensitiveFields(?array $data, bool $canViewSensitive): ?array
    {
        if (! $data) {
            return $data;
        }

        foreach (self::ALWAYS_REDACTED_KEYS as $key) {
            if (array_key_exists($key, $data)) {
                $data[$key] = null;
            }
        }

        if ($canViewSensitive) {
            return $data;
        }

        foreach (self::SENSITIVE_KEYS as $key) {
            if (array_key_exists($key, $data)) {
                $data[$key] = null;
            }
        }

        return $data;
    }
}
