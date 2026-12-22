<?php

namespace Tests\Feature;

use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Log;
use PDOException;
use Tests\TestCase;

class DatabaseLoggingTest extends TestCase
{
    public function test_database_failure_reports_only_safe_metadata(): void
    {
        Log::shouldReceive('error')->once()->with('Database query failed.', [
            'connection' => 'pgsql', 'sqlstate' => 23505,
        ]);
        report(new QueryException('pgsql', 'insert into tickets values (?)', ['private text'], new PDOException('sensitive detail', 23505)));
    }
}
