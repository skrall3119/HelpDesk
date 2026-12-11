<?php

// Private CLI profiling helper: GET requests only, read-only runtime connection.
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

// php profile-queries.php <app-root> <config.json> <session.json> <http-results.json> <output.json>
if ($argc !== 6) {
    throw new RuntimeException('Expected app root, config, session, HTTP results and output paths.');
}
[$script, $root, $configPath, $sessionPath, $resultsPath, $outputPath] = $argv;
require $root.'/vendor/autoload.php';
$app = require $root.'/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();
DB::statement('SET default_transaction_read_only = on');
DB::statement("SET statement_timeout = '5s'");
$session = json_decode(file_get_contents($sessionPath), true, flags: JSON_THROW_ON_ERROR);
$bench = json_decode(file_get_contents($resultsPath), true, flags: JSON_THROW_ON_ERROR);
$config = json_decode(file_get_contents($configPath), true, flags: JSON_THROW_ON_ERROR);
$inventory = [];
foreach ($config['tenants'] as $tenant) {
    $inventory[] = DB::transaction(function () use ($tenant) {
        DB::selectOne("SELECT set_config('app.tenant_id', ?, true)", [(string) $tenant['id']]);

        return ['tenant' => $tenant['name'], 'contacts' => DB::table('contacts')->count(), 'employees' => DB::table('users')->whereNull('platform_owner_id')->count(), 'comments' => DB::table('ticket_comments')->count(), 'activities' => DB::table('ticket_activities')->count(), 'states' => DB::table('tickets')->selectRaw('status,count(*) as count')->groupBy('status')->get()->toArray(), 'contacts_per_client' => DB::selectOne('SELECT min(n) AS minimum,max(n) AS maximum FROM (SELECT count(*) n FROM contacts GROUP BY client_id) c'), 'tickets_per_client' => DB::selectOne('SELECT min(n) AS minimum,max(n) AS maximum FROM (SELECT count(*) n FROM tickets GROUP BY client_id) c')];
    });
}
$queries = [];
$plans = [];
$explaining = false;
DB::listen(function ($event) use (&$queries, &$plans, &$explaining) {
    if ($explaining) {
        return;
    }
    $queries[] = ['ms' => $event->time, 'kind' => str_starts_with(strtolower($event->sql), 'select') ? 'select' : 'other'];
    if (str_starts_with(strtolower($event->sql), 'select') && str_contains($event->sql, '"tickets"')) {
        $explaining = true;
        try {
            $raw = $event->connection->select('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) '.$event->sql, $event->bindings);
            $plan = json_decode($raw[0]->{'QUERY PLAN'}, true, flags: JSON_THROW_ON_ERROR)[0];
            $plans[] = $plan;
        } finally {
            $explaining = false;
        }
    }
});
$output = ['inventory' => $inventory, 'profiles' => []];
foreach ($bench['profileCases'] as $case) {
    $queries = [];
    $plans = [];
    $server = ['HTTP_ACCEPT' => 'application/json', 'HTTP_AUTHORIZATION' => 'Bearer '.$session['access_token'], 'HTTP_X_CASELANTERN_TENANT' => $case['tenant']];
    if (isset($case['user'])) {
        $server['HTTP_X_CASELANTERN_USER'] = $case['user'];
    }
    $request = Request::create(rtrim($config['base'], '/').'/api/v1'.$case['path'], 'GET', [], [], [], $server);
    $response = $app->make(Illuminate\Contracts\Http\Kernel::class)->handle($request);
    if ($response->getStatusCode() !== 200) {
        throw new RuntimeException('GET profile failed: '.$case['name'].' '.$response->getStatusCode());
    }
    $output['profiles'][] = ['name' => $case['name'], 'queryCount' => count($queries), 'sqlMs' => round(array_sum(array_column($queries, 'ms')), 2), 'maxSqlMs' => max(array_column($queries, 'ms')), 'plans' => $plans];
}
file_put_contents($outputPath, json_encode($output,JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR));
chmod($outputPath,0600);
echo "Read-only runtime query profiling complete.\n";
