<?php

use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;
use Tests\Support\TenantFixtures;

require __DIR__.'/../../vendor/autoload.php';
$app = require __DIR__.'/../../bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

$owner = DB::connection('pgsql_migrator');
if (! $app->environment('testing') || $app->configurationIsCached()
    || ! in_array($owner->getConfig('host'), ['127.0.0.1', 'localhost'], true)
    || $owner->getDatabaseName() !== 'caselantern_provisioning_test'
    || $owner->selectOne('select current_database() as db')->db !== getenv('CASELANTERN_TEST_DATABASE')) {
    throw new RuntimeException('Disposable local CI database required.');
}

// History is append-only. Discard the CI database after the run.
$fixtures = new TenantFixtures($owner);
$pair = $fixtures->createPair();
if (getenv('LIVE_LOAD') === '1') {
    foreach ($pair as $tenant) {
        $fixtures->inTenant(DB::connection(), $tenant, function ($db) use ($tenant): void {
            $id = $tenant['tenant_id'];
            $client = $db->table('clients')->insertGetId(['tenant_id' => $id, 'client_type' => 'business', 'name' => 'Synthetic load client']);
            $contact = $db->table('contacts')->insertGetId(['tenant_id' => $id, 'client_id' => $client, 'name' => 'Load contact', 'phone' => '555-0100', 'is_primary' => true]);
            $db->insert("INSERT INTO tickets (tenant_id, client_id, contact_id, created_by_user_id, subject, description)
                SELECT ?, ?, ?, ?, 'Router ' || n, repeat('Network connectivity issue ', 12)
                FROM generate_series(1, 9500) n", [$id, $client, $contact, $tenant['user_id']]);
            $ticket = $db->table('tickets')->where('tenant_id', $id)->min('id');
            for ($i = 1; $i <= 100; $i++) {
                $db->table('tickets')->where('id', $ticket)->update(['subject' => 'Router repair '.$i]);
            }
            $db->insert("INSERT INTO ticket_comments (tenant_id, ticket_id, user_id, body)
                SELECT ?, ?, ?, 'Update ' || n FROM generate_series(1, 100) n", [$id, $ticket, $tenant['user_id']]);
        });
    }
}
echo json_encode($pair, JSON_THROW_ON_ERROR);
