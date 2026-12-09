<?php

namespace App\Http\Controllers;

use App\Actions\Tenants\OwnerAccess;
use App\Auth\PlatformOwner;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;

class PlatformTenantsController extends EndpointController
{
    public function index(Request $request, OwnerAccess $access)
    {
        $this->owner($request);
        $data = $this->input($request, ['page' => ['sometimes', 'integer'], 'per_page' => ['sometimes', 'integer'], 'q' => ['sometimes', 'string', 'max:255']]);
        $query = $access->tenants();
        if (isset($data['q'])) {
            $query->where(fn ($q) => $q->whereRaw('strpos(lower(name), lower(?)) > 0', [$data['q']])->orWhereRaw('strpos(lower(slug), lower(?)) > 0', [$data['q']]));
        }
        $response = $this->collection($request, $query->orderBy('name')->orderBy('id'), ['id', 'name', 'slug', 'active']);
        $body = $response->getData(true);
        $selected = $access->target((string) $request->attributes->get('tenant_id'));
        $body['selected'] = $this->resource($selected, ['id', 'name', 'slug', 'active']);
        $body['home_tenant_id'] = (string) config('platform.owner_tenant_id');

        return response()->json($body);
    }

    public function users(Request $request, OwnerAccess $access)
    {
        $this->owner($request);
        $data = $this->input($request, ['tenant_id' => ['required', 'integer', 'min:1', 'max:9223372036854775807'], 'page' => ['sometimes', 'integer'], 'per_page' => ['sometimes', 'integer'], 'q' => ['sometimes', 'string', 'max:255']]);
        $target = $access->target((string) $data['tenant_id']);
        $previous = (string) $request->attributes->get('tenant_id');
        try {
            DB::selectOne("SELECT set_config('app.tenant_id', ?, true)", [(string) $target->id]);
            $query = DB::table('users')->where('tenant_id', $target->id)->whereNull('platform_owner_id')->where('id', '<>', config('platform.owner_user_id'))->where('active', true)->whereNull('deleted_at');
            if (isset($data['q'])) {
                $query->whereRaw('strpos(lower(name), lower(?)) > 0', [$data['q']]);
            }

            return $this->collection($request, $query->orderBy('name')->orderBy('id'), ['id', 'name', 'role']);
        } finally {
            DB::selectOne("SELECT set_config('app.tenant_id', ?, true)", [$previous]);
        }
    }

    public function access(Request $request, OwnerAccess $access)
    {
        $this->owner($request);
        $data = $this->input($request, ['tenant_id' => ['required', 'integer', 'min:1', 'max:9223372036854775807']]);
        $access->prepare($request->user('api'), (string) $data['tenant_id']);

        return response()->noContent();
    }

    private function owner(Request $request): void
    {
        abort_unless(PlatformOwner::allows($request->user('api')), 403, 'Platform-owner access is required.');
    }

    public function configuration(Request $request)
    {
        $this->owner($request);
        $this->input($request, []);

        return response()->json(['data' => ['base_domain' => config('tenancy.base_domain')]]);
    }

    public function store(Request $request)
    {
        $this->owner($request);
        $data = $this->input($request, [
            'name' => ['required', 'string', 'max:255'],
            'slug' => ['required', 'string', 'max:63', 'regex:/\A[a-z0-9]+(?:-[a-z0-9]+)*\z/', Rule::notIn(['www', 'api', 'admin', 'platform', 'mail', 'localhost'])],
            'admin_name' => ['required', 'string', 'max:255'],
            'admin_email' => ['required', 'string', 'email:rfc', 'max:254'],
            'password' => ['bail', 'required', 'string', 'min:12', 'confirmed', function ($field, $value, $fail) {
                if (strlen($value) > 72) {
                    $fail('Password must not exceed 72 UTF-8 bytes.');
                }
            }],
            'password_confirmation' => ['required', 'string'],
        ]);
        abort_unless(config('database.connections.pgsql_provisioner.username') === 'caselantern_provisioner'
            && config('database.connections.pgsql_provisioner.password'), 503, 'Tenant provisioning is not configured.');
        try {
            // Independent, execute-only connection. Never borrow the migration identity
            // or change the signed-in tenant's transaction context.
            $created = DB::connection('pgsql_provisioner')->selectOne(
                'SELECT * FROM public.provision_platform_tenant(?, ?, ?, ?, ?)',
                [$data['name'], $data['slug'], $data['admin_name'], strtolower($data['admin_email']), Hash::driver('bcrypt')->make($data['password'])],
            );
        } catch (QueryException $exception) {
            abort_if((string) $exception->getCode() === '23505', 409, 'That subdomain already exists. No existing account was changed.');
            // Do not report SQL bindings, password hashes or connection credentials.
            Log::warning('Platform tenant provisioning failed.', ['owner_id' => (string) $request->user('api')->id]);
            abort(503, 'Tenant provisioning is unavailable.');
        }
        Log::info('Platform tenant created.', ['owner_id' => (string) $request->user('api')->id,
            'owner_tenant_id' => (string) $request->user('api')->tenant_id, 'tenant_id' => (string) $created->tenant_id]);

        return response()->json(['data' => ['tenant_id' => (string) $created->tenant_id,
            'user_id' => (string) $created->user_id, 'name' => $data['name'], 'slug' => $data['slug'],
            'login_url' => 'https://'.$data['slug'].'.'.config('tenancy.base_domain').'/']], 201);
    }
}
