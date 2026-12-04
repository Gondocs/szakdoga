<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

/**
 * Biztonsági javítás (2026-11): az okmányfotók korábban a nyilvános
 * ("public") diszkre kerültek, így a /storage/document-photos/... URL-en
 * bárki — bejelentkezés nélkül — letölthette őket, aki az URL-t ismerte.
 * Ez a migráció a már meglévő fájlokat átmozgatja a privát ("local")
 * diszkre; az útvonal (pl. document-photos/abc.jpg) változatlan marad, így
 * az adatbázist nem kell módosítani.
 */
return new class extends Migration
{
    public function up(): void
    {
        $this->move('public', 'local');
    }

    public function down(): void
    {
        $this->move('local', 'public');
    }

    private function move(string $from, string $to): void
    {
        $source = Storage::disk($from);
        $target = Storage::disk($to);

        DB::table('persons')
            ->whereNotNull('document_photo_front_path')
            ->orWhereNotNull('document_photo_back_path')
            ->select(['id', 'document_photo_front_path', 'document_photo_back_path'])
            ->chunkById(200, function ($rows) use ($source, $target) {
                foreach ($rows as $row) {
                    foreach ([$row->document_photo_front_path, $row->document_photo_back_path] as $path) {
                        if (! $path || ! $source->exists($path)) {
                            continue;
                        }

                        $target->writeStream($path, $source->readStream($path));
                        $source->delete($path);
                    }
                }
            });
    }
};
