<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(file_get_contents(__DIR__.'/004_ticket_search_vector.sql'));
    }

    public function down(): void
    {
        throw new RuntimeException('Use a reviewed forward migration for ticket search storage.');
    }
};
