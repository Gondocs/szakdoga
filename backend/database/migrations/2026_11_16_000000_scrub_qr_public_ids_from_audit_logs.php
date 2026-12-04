<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Biztonsági javítás (2026-11): a QR public_id korábban bekerült az
 * auditnapló before/after pillanatképeibe (qr_issue, qr_reissue_lost,
 * qr_deliver). Mivel a public_id hitelesítés nélkül nyitja a lakos
 * önkiszolgáló profilját, a naplót olvasó szerepkörök (pl. auditor) ezzel
 * jogosultságon felüli hozzáférést szerezhettek. Ez a migráció a már
 * meglévő sorokból eltávolítja ezeket a kulcsokat.
 *
 * Visszafordíthatatlan (a down() szándékosan üres): a kitörölt titkokat nem
 * állítjuk vissza.
 */
return new class extends Migration
{
    private const KEYS = ['public_id', 'previous_public_id', 'token_hash'];

    public function up(): void
    {
        DB::table('audit_logs')
            ->where(function ($q) {
                foreach (self::KEYS as $key) {
                    $q->orWhere('before_json', 'like', "%\"{$key}\"%")
                        ->orWhere('after_json', 'like', "%\"{$key}\"%");
                }
            })
            ->chunkById(500, function ($rows) {
                foreach ($rows as $row) {
                    DB::table('audit_logs')->where('id', $row->id)->update([
                        'before_json' => $this->scrub($row->before_json),
                        'after_json' => $this->scrub($row->after_json),
                    ]);
                }
            });
    }

    public function down(): void
    {
        // Szándékosan nincs visszaállítás.
    }

    private function scrub(?string $json): ?string
    {
        if ($json === null) {
            return null;
        }

        $data = json_decode($json, true);

        if (! is_array($data)) {
            return $json;
        }

        foreach (self::KEYS as $key) {
            unset($data[$key]);
        }

        return json_encode($data, JSON_UNESCAPED_UNICODE);
    }
};
